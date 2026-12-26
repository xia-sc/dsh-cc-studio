/**
 * 宿主半的 RPC 端点表（0.36.0 第 3 批，MODULARIZATION M1 从 lib/index.js 的 switch 拆出）。
 *
 * 为什么改成映射表而不是保留 switch：switch 的 44 个分支共享同一个闭包，谁也说不清「入口有多少个端点」；
 * 映射表让清单可以被**枚举**（`ENDPOINT_NAMES`），守卫与测试据此断言「某个端点还在」，
 * 而不是正则匹配 `case "x":{` 这种写法（改写法就会失效）。
 *
 * 契约（`tests/rpc-channel.test.mjs` 钉住）：
 *   · handler 签名 `(ctx, args, signal) => result`；
 *   · 未知端点回 `details.code = "unknown-endpoint"` 的失败帧（不是 404）；
 *   · handler 抛错 → `internal-error` 失败帧（不外泄堆栈）。
 *
 * ⚠️ 本文件在 `lib/host/` 下，相对路径基准变了（动态 import 与 package.json 都是 `../`）。
 */
import { readFileSync, statSync } from "node:fs";
// 共享底座与各域模块（依赖方向：本文件 → 各域 → shared，无反向）
import { fail, nowSec, ok, writeFileAtomic, readInstalledVersion, buildInfoPayload } from "./shared.js";
import { appendLog, currentLogLevel, logBuffer, logDir, logFilePath, writeLogLevel } from "./log-io.js";
import { validateCard, validateStructure } from "./validate.js";
import { backupDraftSync, clearDraftLockSync, draftKeyFrom, draftKeyPartsFrom, draftLockBlockFor,
  draftMeta, draftStatusFor, getDraftFor, listDraftSlotsOnDisk, loadPersistedDraftSync, makeDefaultDraft,
  migrateDraftDecision, normalizeCardShape, readDraftOrigin, setDraftFor, writeDraftOrigin } from "./drafts.js";
import { invalidateLibraryFingerprint, libraryContentFingerprint, listLibraryEntries,
  libDir, safeLibraryId, loadLibraryEntry, readLibraryRaw, saveLibraryEntry } from "./library.js";
import { applyGroupOps, checkGroup, deleteGroupFile, estimateTokensLite, listGroups, newGroupId,
  normalizeGroup, readGroupRaw, strictGroupId, writeGroup } from "./groups.js";
import { BOOK_MAX_ENTRIES, applyBookPromotion, bookCardsFor, bookRevOf, deleteBook, makeBookEntry,
  mergeBookEntries, newBookFor, normalizeBook, readBookRaw, writeBook } from "./books.js";
import { IMPORT_MAX_ENTRIES, IMPORT_MAX_JSON_CHARS, cardChunksFor, exportDraftFor, normalizeDraft,
  sameEntryContent, targetIdFromArgs } from "./containers.js";
import { remoteImport, remoteProbe } from "./st.js";
import { assignCardToGroup, deleteLibraryEntry, findGroupByName, groupMemberIds, groupScope,
  libraryCardsFor, metricsForGroup, orphanCardNodes, patchLibraryMeta, renameLibraryEntry,
  syncCardNodeName } from "./store-ops.js";
import { isCcPreset } from "./mode.js";
// 两半共用的纯函数层
import { normalizeLogLevel, shouldLog } from "../log.js";
import { contentKeyOf, newEntryId, pruneWorldMirror, scanSharedEntries, setWorldDim } from "../group-layer.js";
import { renderRelationsSection, spliceRelations } from "../relations.js";
import { DEFAULT_TARGET_ID, b64DecodeBytes, buildPngWithCard, buildZipCharx, bytesToStr,
  embedCardIntoPngBytes, extractCardFromPngBytes, getTarget, listTargets, parseZipEntries,
  renderBook, renderCard, upgradeCardToV3 } from "../compat/index.js";
import { deleteCardCascade } from "../card-deletion.js";
import { buildDeletionSnapshot, writeDeletedSnapshot, removeDeletedSnapshot } from "../deleted-cards.js";
import { deletedEndpoints } from "./deleted-endpoints.js";
import { loreEndpoints } from "./lore-preview.js";

/** 「让模型修」一条消息的长度上限（从 lib/index.js 移入：只有 \`cc_promptSession\` 用它）。 */
const PROMPT_MAX_CHARS = 4000;

/**
 * 宿主权威草稿快照（0.42.3）：cc_getDraft 与删卡回包共用这一份，客户端只消费服务端快照。
 */
async function draftStatePayload(ctx, k, source){
  const d = getDraftFor(k);
  const status = draftStatusFor(k, d);
  const origin = readDraftOrigin(k);
  const originId = origin ? origin.libraryId : null;
  let originFingerprint = null;
  if(originId){ try{ originFingerprint = await libraryContentFingerprint(originId); }catch{ originFingerprint = null; } }
  return { draft: d, key: k, keySource: source,
    isCc: isCcPreset(ctx, (source === "arg" || source === "arg-snapshot") ? k : null),
    draftStatus: status, originId: originId, originFingerprint: originFingerprint };
}

const ENDPOINTS = Object.freeze({
  ...deletedEndpoints,
  ...loreEndpoints,
  "validate": async (ctx, args, signal) => {
    const card=args.card || getDraftFor(draftKeyFrom(ctx, args));
    const res=validateCard(card);
    return ok(res);
  },
  "ping": async (ctx, args, signal) => {
    return ok({ ok:true, time: Date.now(), buildInfo: buildInfoPayload() });
  },
  "cc_log": async (ctx, args, signal) => {
    // 客户端上报（它自己已按等级过滤过一次；这里按宿主等级再过滤一次，防客户端等级偏高）。
    const entries = Array.isArray(args.entries) ? args.entries.slice(0, 200) : [];
    let written = 0;
    for(const e of entries){
      if(!e || typeof e !== "object") continue;
      const lv = normalizeLogLevel(e.level, "info");
      if(!shouldLog(currentLogLevel(), lv)) continue;
      appendLog(lv, "client", String(e.event || "client.event"), e.data);
      written += 1;
    }
    return ok({ written: written, level: currentLogLevel() });
  },
  "cc_setLogLevel": async (ctx, args, signal) => {
    const lv = normalizeLogLevel(args.level, "info");
    const saved = writeLogLevel(lv);
    appendLog("info", "host", "log.level.set", { level: lv, saved: saved });
    return ok({ level: lv, saved: saved, dir: logDir() });
  },
  "cc_getLogLevel": async (ctx, args, signal) => {
    let bytes = 0;
    try{ bytes = statSync(logFilePath()).size; }catch{}
    return ok({ level: currentLogLevel(), dir: logDir(), file: logFilePath(), bytes: bytes });
  },
  "cc_logDump": async (ctx, args, signal) => {
    // 「导出日志」用：与 cc_exportJson 同形的 {content,filename,mime}，客户端直接下载。
    const maxBytes = Math.max(4096, Math.min(1024 * 1024, Number(args.maxBytes) || 400 * 1024));
    let text = "";
    try{
      const raw = readFileSync(logFilePath(), "utf8");
      text = raw.length > maxBytes ? "…（日志较长，只导出末尾 " + maxBytes + " 字符）" + "\n" + raw.slice(-maxBytes) : raw;
    }catch{}
    if(!text){ const buf = logBuffer(); if(buf.length) text = buf.join("\n") + "\n"; }
    let pkgVersion = readInstalledVersion();
    const header = [
      "# dsh-cc-studio 诊断日志（不含卡名与卡内容）",
      "# 生成时间: " + new Date().toISOString(),
      "# 插件版本: " + (pkgVersion || "?"),
      "# 等级: " + currentLogLevel(),
      // 0.29.5（审计 P1）：只写文件名，不写绝对路径 —— 这个端点的用途就是「把日志贴给作者」，
      // 以前头部带 `C:\Users\<用户名>\…`，用户一贴就泄露本机用户名与目录。
      // 完整路径仍在返回的 `path` / `dir` 字段里（客户端显示用，不进下载内容）。
      "# 文件: " + String(logFilePath()).split(/[\\/]/).pop(),
      "# 平台: " + process.platform + " / node " + process.version,
      "",
    ].join("\n");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return ok({ content: header + text, filename: "cc-studio-log-" + stamp + ".log", mime: "text/plain", path: logFilePath(), dir: logDir(), bytes: text.length });
  },
  "cc_isCcMode": async (ctx, args, signal) => {
    const parts = draftKeyPartsFrom(ctx, args);
    return ok({ isCc: isCcPreset(ctx, (parts.source==="arg"||parts.source==="arg-snapshot") ? parts.key : null) });
  },
  "cc_getDraft": async (ctx, args, signal) => {
    const parts = draftKeyPartsFrom(ctx, args);
    const k = parts.key;
    const payload = await draftStatePayload(ctx, k, parts.source);
    const status = payload.draftStatus;
    // 只在当前槽是新空壳时翻另一把槽（issue #5）：会话槽 ↔ default 槽互查，其它会话槽与本会话无关不端出。
    if(status.isNew || k === "default"){
      try{
        const all = listDraftSlotsOnDisk().filter(s=> s.key!==k && s.hasContent);
        const alts = (k === "default") ? all.filter(s=> s.key !== "default") : all.filter(s=> s.key === "default");
        if(alts.length) payload.alternateSlots = alts.slice(0, 3);
      }catch{}
    }
    return ok(payload);
  },
  "cc_migrateDraft": async (ctx, args, signal) => {
    // 把别的草稿槽搬进本会话槽：args: { from, to?, overwrite? }
    // to 缺省 = 当前会话（走同一套 key 解析，前端不必自己拼 key）。
    const from = (typeof args.from==="string" && args.from) ? args.from : "default";
    const toParts = draftKeyPartsFrom(ctx, { sessionId: (typeof args.to==="string" && args.to) ? args.to : (args.sessionId||null) });
    const to = toParts.key;
    if(from === to) return fail("same-slot", "源槽与目标槽相同（" + from + "），无需迁移");
    // 0.11.0：被锁的是**目标槽**（迁移会整份覆盖它）；锁 active 时先别读源槽，整次动作都不做。
    const locked = draftLockBlockFor(to, args, "槽迁移");
    if(locked) return fail("draft-locked", locked.message, { lock: locked.lock });
    const src = loadPersistedDraftSync(from) || (globalThis.__CC_DRAFTS__.has(from) ? globalThis.__CC_DRAFTS__.get(from) : null);
    const tgt = loadPersistedDraftSync(to) || (globalThis.__CC_DRAFTS__.has(to) ? globalThis.__CC_DRAFTS__.get(to) : null);
    const decision = migrateDraftDecision(src, tgt, args.overwrite===true);
    if(!decision.ok) return fail(decision.code, decision.message, decision.details||{});
    // force = 用户明确抢走目标槽：先清锁，再把目标槽**将被覆盖的草稿**备份一份（LLM 那一轮的内容还能捞）
    if(args.force === true){
      clearDraftLockSync(to);
      backupDraftSync(to, "migrate");
    }
    setDraftFor(to, decision.draft);
    return ok({ draft: decision.draft, key: to, from: from, moved: decision.summary, draftStatus: draftStatusFor(to, decision.draft) });
  },
  "cc_setDraft": async (ctx, args, signal) => {
    const k = draftKeyFrom(ctx, args);
    const draft = args.draft;
    // 0.11.0：锁 active 时工坊的写草稿动作一律拦下（参数校验之前 —— 锁定期间连一次写尝试都不落盘）。
    const locked = draftLockBlockFor(k, args, "本次修改");
    if(locked) return fail("draft-locked", locked.message, { lock: locked.lock });
    if(!draft || typeof draft!=="object") return fail("invalid-draft","draft 必须为对象");
    // ⚠️ 只做结构校验（allowEmptyName）：浏览器每次编辑都会调，完整 validateCard 会拒掉自动保存；
    // name 必填由 validate 端点与保存到库把关（导出级要求）。
    const v = validateStructure(draft, { allowEmptyName: true });
    if(!v.valid) return fail("invalid-card","校验未通过: "+v.errors.join("; "), {errors:v.errors});
    // force 放行并不备份：这是「用户明确选择覆盖 LLM 的草稿」，与载入/导入那种「换一张卡」不同，
    // 备份只服务于后者（见 backupDraftSync 的注释）。
    if(args.force === true) clearDraftLockSync(k);
    // 保存自愈在 setDraftFor 里统一做（0.32.1）—— 这里不再单独调用。
    setDraftFor(k, draft);
    return ok({ draft, key:k, draftStatus: draftStatusFor(k, draft) });
  },
  "cc_patchDraft": async (ctx, args, signal) => {
    const k = draftKeyFrom(ctx, args);
    const locked = draftLockBlockFor(k, args, "本次修改");
    if(locked) return fail("draft-locked", locked.message, { lock: locked.lock });
    const patch = args.patch && typeof args.patch==="object" ? args.patch : {};
    const cur = JSON.parse(JSON.stringify(getDraftFor(k)));
    // 0.29.6（审计 P3）：标量字段只在**真的是字符串**时才写。以前是 `String(patch.x)`，
    // 客户端一旦传了对象/数组就会把 `"[object Object]"` 静默写进卡里（用户以为改名成功了）。
    const patchStr = (field, max) => { if(typeof patch[field] === "string") cur.data[field] = patch[field].slice(0, max); };
    patchStr("name",120); patchStr("nickname",120); patchStr("description",4000); patchStr("personality",4000);
    patchStr("scenario",4000); patchStr("system_prompt",2000); patchStr("post_history_instructions",2000);
    patchStr("first_mes",4000); patchStr("mes_example",4000); patchStr("creator_notes",2000); patchStr("creator",120);
    // 数组字段：只留字符串元素（对象会被 filter 掉，不再变成 "[object Object]"）
    if(Array.isArray(patch.alternate_greetings)) cur.data.alternate_greetings = patch.alternate_greetings.filter(function(x){ return typeof x === "string"; }).slice(0,10);
    if(Array.isArray(patch.group_only_greetings)) cur.data.group_only_greetings = patch.group_only_greetings.filter(function(x){ return typeof x === "string"; }).slice(0,10);
    if(Array.isArray(patch.tags)) cur.data.tags = patch.tags.filter(function(x){ return typeof x === "string"; }).slice(0,12);
    if(patch.world && typeof patch.world==="object" && !Array.isArray(patch.world)){
      // 0.30.0：不再是「只写 cc_world」—— 这一维若已有 cc_world_ref 承载条目，正文要落到条目上
      // （否则工坊面板改了、对话里插入的还是旧条目，正是 Issue #7 的那条路径）。
      Object.keys(patch.world).forEach(function(dim){
        if(typeof patch.world[dim] === "string") setWorldDim(cur.data, dim, patch.world[dim]);
      });
    }
    if(patch.lorebookEntry && typeof patch.lorebookEntry==="object"){
      const e = patch.lorebookEntry;
      const entry = {
        keys: Array.isArray(e.keys)? e.keys.map(String): [],
        content: String(e.content||"").slice(0,4000),
        enabled: e.enabled!==undefined? !!e.enabled : true,
        insertion_order: cur.data.character_book.entries.length,
        case_sensitive: !!e.case_sensitive,
        use_regex: !!e.use_regex,
        constant: !!e.constant,
        name: String(e.name||"未命名").slice(0,60),
        ...(typeof e.priority==="number" ? { priority: e.priority } : {}),
        // 0.30.1：与工具半同一个 newEntryId —— 旧的 `Date.now()+random(1000)` 随机范围更窄，
        // 同毫秒连点两次「＋条目」就可能撞 id（撞了之后按 id 的更新会改到另一条）。
        id: newEntryId(cur.data.character_book.entries),
      };
      cur.data.character_book.entries.push(entry);
    }
    if(patch.lorebookEntries && Array.isArray(patch.lorebookEntries)){
      patch.lorebookEntries.slice(0,20).forEach(function(e){
        const entry = {
          keys: Array.isArray(e.keys)? e.keys.filter(function(x){ return typeof x === "string"; }).slice(0,12): [],
          content: typeof e.content === "string" ? e.content.slice(0,4000) : "",
          enabled: e.enabled!==undefined? !!e.enabled : true,
          insertion_order: cur.data.character_book.entries.length,
          case_sensitive: !!e.case_sensitive,
          use_regex: !!e.use_regex,
          constant: !!e.constant,
          name: (typeof e.name === "string" && e.name.trim()) ? e.name.slice(0,60) : "未命名",
          ...(typeof e.priority==="number" ? { priority: e.priority } : {}),
          id: newEntryId(cur.data.character_book.entries),
        };
        cur.data.character_book.entries.push(entry);
      });
    }
    if(args.force === true) clearDraftLockSync(k);   // 同 cc_setDraft：force 才是用户明确抢权
    // 保存自愈在 setDraftFor 里统一做（0.32.1）。
    setDraftFor(k, cur);
    return ok({ draft: cur, key:k, draftStatus: draftStatusFor(k, cur) });
  },
  "cc_validateDraft": async (ctx, args, signal) => {
    const k = draftKeyFrom(ctx, args);
    const d = getDraftFor(k);
    const res = validateCard(d);
    res.draftStatus = draftStatusFor(k, d);
    return ok(res);
  },
  // —— 已存角色库 ——
  "cc_listLibrary": async (ctx, args, signal) => {
    const entries = await listLibraryEntries();
    return ok({ entries });
  },
  "cc_saveToLibrary": async (ctx, args, signal) => {
    // args: {draft?, id?, name?, sessionId?}  draft 缺省则取当前会话草稿
    const k = draftKeyFrom(ctx, args);
    let draft = args.draft;
    if(draft && typeof draft === "object"){
      // 0.29.6（审计 P2）：外部传进来的 draft 先补齐形状（normalizeCardShape 只补缺失键、
      // 不校验、不改已有值）。以前原样落库 —— 一份缺 character_book / 类型错的畸形卡会一直
      // 留在库里，之后每次载入都把 undefined 带给工坊与工具。
      draft = normalizeCardShape(draft);
    } else {
      draft = JSON.parse(JSON.stringify(getDraftFor(k)));
    }
    // 不传 id 时沿用草稿的**来源 id**：工坊里「载入 → 改 → 保存」应当是更新原卡，
    // 而不是新建一张同名重复卡（刷新页面会丢掉内存里的 currentLibraryId，所以来源落在盘上）。
    const explicitId = (typeof args.id==="string" && args.id) ? args.id : "";
    const origin = explicitId ? null : readDraftOrigin(k);
    const targetId = explicitId || (origin ? origin.libraryId : "");
    // 0.31.0（双源合并第 2 步）：入库前同样自愈。客户端保存前会先 cc_setDraft（那里已清过一次），
    // 但工具半的 cc_validate 自动落库、以及直接带 draft 调本端点的调用方都不经过它。
    pruneWorldMirror(draft.data);
    // 允许保存未完全校验的草稿，但至少需要 name？不强制，meta 会兜底“未命名角色”
    const res = await saveLibraryEntry(draft, { id: targetId || undefined, name: args.name });
    invalidateLibraryFingerprint(String(res.id));   // 库卡内容变了，指纹缓存立刻作废
    writeDraftOrigin(k, res.id, res.meta.name);
    // 0.8.0 修：action 用 saveLibraryEntry 的实测判定（它按「该 id 的文件是否已存在」算）。
    // 旧写法 `targetId ? "updated" : "created"` 在「传一个库里不存在的新 id」时会谎报 updated ——
    // 而那正是群聊场景「从母卡派生出一批角色卡」的唯一路径，模型会以为自己覆盖了别人。
    return ok({ id: res.id, meta: res.meta, action: res.action });
  },
  "cc_loadFromLibrary": async (ctx, args, signal) => {
    const id = args.id;
    if(typeof id!=="string" || !id) return fail("invalid-id","id 必填");
    const obj = await loadLibraryEntry(id);
    // 0.29.6（审计 P2）：载入的卡同样补齐形状（库文件可能来自旧版本或手工编辑）
    const loaded = normalizeCardShape(obj.draft);
    const k = draftKeyFrom(ctx, args);
    // 0.11.0：锁 active 时**只读预览** —— 不写草稿、不写 origin。否则用户只是点了一下「载入」，
    // LLM 这一轮写进草稿的内容和「保存时该更新哪张卡」都会被一起改掉。
    // 这里刻意回 ok 帧（不是 fail）：预览是正常交互，前端按 `locked:true` 切只读。
    const locked = draftLockBlockFor(k, args, "载入");
    if(locked) return ok({ locked: true, lock: locked.lock, preview: { id: obj.id, draft: loaded, meta: obj.meta }, key: k });
    // 覆盖前备份当前草稿（空壳 / 与最近一份同内容会自动跳过）
    const backup = backupDraftSync(k, "load");
    clearDraftLockSync(k);
    // 载入到当前会话草稿，并记下来源 id（sidecar）：之后不传 id 保存就是更新这一张
    // 0.32.1：回包与落盘必须是**同一份**（都自愈过）。以前深拷贝喂给 setDraftFor、却把
    // 原对象放进 out.draft —— 客户端内存里于是又拿着带 cc_world 的第二份，下一次保存写回来。
    const loadedCopy = JSON.parse(JSON.stringify(loaded));
    setDraftFor(k, loadedCopy);
    writeDraftOrigin(k, obj.id, obj.meta ? obj.meta.name : "");
    const out = { draft: loadedCopy, meta: obj.meta, key: k, originId: obj.id, draftStatus: draftStatusFor(k, loadedCopy) };
    if(backup) out.backup = backup;   // 没备份就别回一个 null 字段（前端/测试都按「有就是有」读）
    return ok(out);
  },
  "cc_deleteFromLibrary": async (ctx, args, signal) => {
    const id = args.id;
    if(typeof id!=="string" || !id) return fail("invalid-id","id 必填");
    const sid = safeLibraryId(id); if(!sid) return fail("invalid-id","无效的角色卡 id");
    const k = draftKeyFrom(ctx, args);
    // 0.46.0（Issue #22）：删除前先写可恢复快照（entry + 受影响卡节点）；快照写失败则取消删除，不无备份强删。
    let entry, snapshotInfo;
    try{ entry = await loadLibraryEntry(sid); }catch(e){ return fail("not-found", "找不到已存角色：" + sid); }
    try{ snapshotInfo = writeDeletedSnapshot(libDir(), buildDeletionSnapshot({ id: sid,
      name: (entry.meta && entry.meta.name) || (entry.draft && entry.draft.data && entry.draft.data.name) || "",
      entry: entry, groups: await listGroups() })); }catch(e){ return fail("snapshot-failed", "删除前快照写入失败，已取消删除：" + String(e && e.message ? e.message : e)); }
    // 0.42.3：删卡级联唯一编排在 lib/card-deletion.js；这里只注入宿主半的 IO / 内存适配器。
    let result;
    try{
      result = await deleteCardCascade({
        readOrigin: (key) => readDraftOrigin(key),
        deleteEntry: (cardId) => deleteLibraryEntry(cardId),
        invalidateFingerprint: (cardId) => invalidateLibraryFingerprint(String(cardId)),
        clearDraftForDeletedOrigin: (key) => {
          setDraftFor(key, makeDefaultDraft());
          clearDraftLockSync(key);
          writeDraftOrigin(key, null);
          const m = draftMeta(key);
          m.isNew = true; m.recovered = false; m.newReason = null;
          return true;
        },
        orphanCardNodes: (cardId, cardName) => orphanCardNodes(cardId, cardName),
        listEntries: () => listLibraryEntries(),
        draftSnapshot: (key) => draftStatePayload(ctx, key, "arg"),
      }, { sessionKey: k, id: sid });
    }catch(e){ try{ removeDeletedSnapshot(libDir(), snapshotInfo.snapshotId); }catch(err){} throw e; }
    result.snapshot = snapshotInfo;
    return ok(result);
  },
  "cc_setOrigin": async (ctx, args, signal) => {
    // 前端显式设/清「当前草稿的来源 id」：id 传 null/空 = 清（清空草稿、另存为新时用）
    const k = draftKeyFrom(ctx, args);
    // 0.11.0：锁 active 时不许改来源 —— 它决定 LLM 下一次保存更新哪张卡（错卡的后果比覆盖草稿还重）
    const locked = draftLockBlockFor(k, args, "修改草稿关联");
    if(locked) return fail("draft-locked", locked.message, { lock: locked.lock });
    const id = (typeof args.id === "string" && args.id) ? args.id : null;
    if(args.force === true) clearDraftLockSync(k);
    writeDraftOrigin(k, id, args.name);
    return ok({ key: k, originId: id });
  },
  "cc_renameInLibrary": async (ctx, args, signal) => {
    const id = args.id;
    const newName = args.name;
    if(typeof id!=="string" || !id) return fail("invalid-id","id 必填");
    if(typeof newName!=="string" || !newName.trim()) return fail("invalid-name","name 必填");
    const meta = await renameLibraryEntry(id, newName);
    invalidateLibraryFingerprint(String(id));   // 改名可能改到卡内 name，指纹同样要重算
    // 0.8.0：图谱节点名跟着改（按 cardId 匹配）——否则卡改名后关系里还挂着旧名
    const groupsTouched = await syncCardNodeName(id, newName);
    return ok({ meta, syncedDraftName: true, groupsTouched });
  },
  "cc_getLibraryEntry": async (ctx, args, signal) => {
    const id = args.id;
    if(typeof id!=="string" || !id) return fail("invalid-id","id 必填");
    const obj = await loadLibraryEntry(id);
    // 0.29.6（审计 P2）：回给调用方的卡也补齐形状（库文件可能来自旧版本 / 手工编辑）
    return ok(Object.assign({}, obj, { draft: normalizeCardShape(obj.draft) }));
  },
  // ———————————————— 人物关系图谱（0.8.0）————————————————
  "cc_listGroups": async (ctx, args, signal) => {
    const groups = await listGroups();
    const entries = await listLibraryEntries();
    const countOf = (gid) => entries.filter(e => String(e.groupId || "") === gid).length;
    const out = [];
    for(const g of groups){
      const b = await readBookRaw(g.id);   // 组级共享世界书摘要（UI 要在分组标题上显示「共享 N 条」）
      out.push({
        id: g.id, name: g.name, note: g.note,
        nodeCount: g.nodes.length, edgeCount: g.edges.length,
        memberCount: countOf(g.id), rev: g.rev, updatedAt: g.updatedAt,
        hasBook: !!b, bookEntries: b ? normalizeBook(b.obj, g.id).data.entries.length : 0,
      });
    }
    return ok({ groups: out });
  },
  "cc_createGroup": async (ctx, args, signal) => {
    const name = String(args.name || "").trim().slice(0, 60);
    if(!name) return fail("invalid-name", "分组名不能为空");
    // 0.8.0：同名分组默认拒绝 —— 否则侧栏里会出现两个「测试」，人和模型都分不清该往哪个放卡
    // （工具半 cc_create_group 是同一套规则，那边另有 allowDuplicate 逃生门）
    const dup = findGroupByName(await listGroups(), name, "");
    if(dup && args.allowDuplicate !== true) return fail("duplicate-name", "已有同名分组「" + dup.name + "」（id " + dup.id + "）", { existingGroupId: dup.id });
    const g = await writeGroup({ id: newGroupId(), name, note: String(args.note || "").slice(0, 200), nodes: [], edges: [] });
    return ok({ group: g });
  },
  "cc_renameGroup": async (ctx, args, signal) => {
    const found = await readGroupRaw(args.id);
    if(!found) return fail("not-found", "分组不存在: " + String(args.id));
    const g = normalizeGroup(found.obj);
    const changed = [];
    if(typeof args.name === "string" && args.name.trim()){
      const name = args.name.trim().slice(0, 60);
      const dup = findGroupByName(await listGroups(), name, g.id);
      if(dup && args.allowDuplicate !== true) return fail("duplicate-name", "已有同名分组「" + dup.name + "」（id " + dup.id + "）", { existingGroupId: dup.id });
      if(name !== g.name){ g.name = name; changed.push("name"); }
    }
    if(typeof args.note === "string" && args.note.slice(0, 200) !== g.note){ g.note = args.note.slice(0, 200); changed.push("note"); }
    // 无实际改动不写盘（同 N4 家规：空改动不该白涨 rev，否则别人手上的 rev 前提会被无变化打掉）
    if(!changed.length) return ok({ group: g, changed: [] });
    return ok({ group: await writeGroup(g), changed });
  },
  "cc_deleteGroup": async (ctx, args, signal) => {
    const gid = strictGroupId(args.id);
    if(!gid) return fail("invalid-group", "分组 id 不合法（只允许字母 / 数字 / _ / -）");
    const removed = await deleteGroupFile(gid);
    if(!removed) return fail("not-found", "分组不存在: " + gid);
    const entries = await listLibraryEntries();
    let memberCleared = 0;
    for(const e of entries){
      if(String(e.groupId || "") !== gid) continue;
      try{ await patchLibraryMeta(e.id, { groupId: null }); memberCleared += 1; }catch{}
    }
    // 0.9.0：组级共享世界书随组一起删（它属于这个组，留下就是孤儿文件）
    const bookDeleted = await deleteBook(gid);
    return ok({ deleted: removed, memberCleared, bookDeleted });
  },
  "cc_setCardGroup": async (ctx, args, signal) => {
    const cardId = String(args.cardId || "");
    if(!cardId) return fail("invalid-card", "需要 cardId");
    // 空 / null = 移出分组；非空则必须是**原样合法**的 id（不能清洗后撞进别人的组）
    let want = null;
    if(args.groupId !== null && args.groupId !== undefined && args.groupId !== ""){
      want = strictGroupId(args.groupId);
      if(!want) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId).slice(0, 40));
    }
    // 走与工具半**同一份** assignCardToGroup：自动补节点、复活同名 orphan 节点、移出时保留节点与边
    try{
      const r = await assignCardToGroup(cardId, want);
      return ok({ cardId: r.cardId, groupId: r.groupId, nodeId: r.nodeId, previousGroupId: r.previousGroupId, revived: r.revived === true });
    }catch(e){
      if(e && e.code === "ENOENT") return fail("not-found", "库里找不到这张卡: " + cardId);
      if(e && e.code === "not-found") return fail("not-found", "分组不存在: " + want);
      throw e;
    }
  },
  "cc_getGroup": async (ctx, args, signal) => {
    const gid = strictGroupId(args.id);
    if(!gid) return fail("invalid-group", "分组 id 不合法（只允许字母 / 数字 / _ / -）");
    const found = await readGroupRaw(gid);
    if(!found) return fail("not-found", "分组不存在: " + gid);
    const g = normalizeGroup(found.obj);
    const cards = await libraryCardsFor(await groupMemberIds(g.id));
    return ok({ group: g, members: cards.map(c => ({ id: c.id, name: c.name })), rev: g.rev });
  },
  "cc_patchGroup": async (ctx, args, signal) => {
    const pgid = strictGroupId(args.id);
    if(!pgid) return fail("invalid-group", "分组 id 不合法（只允许字母 / 数字 / _ / -）");
    const found = await readGroupRaw(pgid);
    if(!found) return fail("not-found", "分组不存在: " + pgid);
    const cur = normalizeGroup(found.obj);
    const applied = applyGroupOps(cur, args.ops);
    if(!applied.applied.length) return ok({ group: cur, applied: [], rejected: applied.rejected, changed: false });
    // 0.29.6（审计 P2）：CAS 交给 writeGroup —— 检查与写入必须基于**同一次**读盘，
    // 否则两个并发请求都能通过「我读到的 rev」。
    let saved;
    try{
      saved = await writeGroup(applied.group, typeof args.expectedRev === "number" ? args.expectedRev : null);
    }catch(e){
      if(e && e.code === "stale-rev"){
        return fail("stale-rev", e.message, { staleGroupRev: true, expectedRev: e.expectedRev, actualRev: e.actualRev });
      }
      throw e;
    }
    return ok({ group: saved, applied: applied.applied, rejected: applied.rejected, changed: true });
  },
  "cc_groupCheck": async (ctx, args, signal) => {
    // 0.10.0：组 / 成员 / 共享书都从卡组作用域取（与预设半同一个入口、同一次读盘）。
    const cgid = strictGroupId(args.id);
    if(!cgid) return fail("invalid-group", "分组 id 不合法（只允许字母 / 数字 / _ / -）");
    const scope = await groupScope({ groupId: cgid });
    if(!scope.ok || !scope.group) return fail("not-found", "分组不存在: " + String(args.id));
    const g = scope.group;
    const cards = await libraryCardsFor(scope.memberIds);
    // 0.9.0：把该组的共享世界书也端给体检 —— 它的 constant 条目在群聊里同样每轮插入
    // 0.10.0：检查项走卡组层的注册表（structure / relations / budget / lore-quality / cross-card），
    // 用 args.checks 可只跑指定类别；返回带 byCheck 便于界面分组显示。
    const res = checkGroup(g, scope.memberIds, cards, scope.book ? scope.book.entries : [],
      { checks: args.checks, metrics: metricsForGroup(scope), scope: scope });
    return ok(Object.assign({ groupId: g.id, rev: g.rev, name: g.name,
      checks: res.ran, byCheck: res.byCheck }, res));
  },
  "cc_renderRelations": async (ctx, args, signal) => {
    // 渲染进**当前草稿**（与工具半共用同一份草稿文件）；要落库仍需再存一次
    const k = draftKeyFrom(ctx, args);
    // 0.11.0：这是写草稿 description 的显式动作，锁 active 时整次拦下（dryRun 预览也一并拦，
    // 因为预览里看到的是 LLM 正在写的草稿，让用户以为能写反而更糟）。
    const locked = draftLockBlockFor(k, args, "渲染关系");
    if(locked) return fail("draft-locked", locked.message, { lock: locked.lock });
    const origin = readDraftOrigin(k);
    const cardId = args.cardId ? String(args.cardId) : ((origin && origin.libraryId) || "");
    if(!cardId) return fail("no-card", "这张草稿还没入库（没有来源卡 id）：先在工坊「保存当前」或显式传 cardId");
    const mine = (await listLibraryEntries()).find(e => e.id === cardId);
    const groupId = args.groupId ? strictGroupId(args.groupId) : ((mine && mine.groupId) ? String(mine.groupId) : "");
    if(args.groupId && !groupId) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId).slice(0, 40));
    if(!groupId) return fail("no-group", "这张卡还没有加入任何分组");
    const found = await readGroupRaw(groupId);
    if(!found) return fail("not-found", "分组不存在: " + groupId);
    const g = normalizeGroup(found.obj);
    const myNode = g.nodes.find(n => n.kind === "card" && n.cardId === cardId);
    if(!myNode) return fail("no-node", "分组里没有这张卡的节点：先在工坊关系视图里把它加入分组");
    const section = renderRelationsSection(myNode.id, g.nodes, g.edges, { includeIncoming: args.includeIncoming === true });
    const draft = getDraftFor(k);
    const before = String((draft.data && draft.data.description) || "");
    const after = spliceRelations(before, section, "rev=" + g.rev + " group=" + g.id);
    const changed = before !== after;
    if(args.dryRun === true) return ok({ changed, preview: after, section, groupId: g.id, rev: g.rev });
    if(changed){
      // 这段之前有 await（读库/读分组）：LLM 可能刚在这期间重新上锁，写入前再问一次，别让锁漏在竞态里。
      const recheck = draftLockBlockFor(k, args, "渲染关系");
      if(recheck) return fail("draft-locked", recheck.message, { lock: recheck.lock });
      // force 只在**确实要写入**时才清锁：dryRun / 无变化的调用不该把 LLM 的锁带走。
      if(args.force === true) clearDraftLockSync(k);
      const copy = JSON.parse(JSON.stringify(draft));
      copy.data.description = after;
      setDraftFor(k, copy);
    }
    return ok({ changed, groupId: g.id, rev: g.rev, description: after });
  },
  // ———————————————— 组级共享世界书（0.9.0）————————————————
  // 一本书对一个分组，存 <主根>/cc-books/<groupId>.json（本身就是可发布的 lorebook_v3 JSON）。
  "cc_getBook": async (ctx, args, signal) => {
    const gid = strictGroupId(args.groupId);
    if(!gid) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId == null ? "" : args.groupId).slice(0, 40));
    const found = await readBookRaw(gid);
    const cards = await bookCardsFor(await groupMemberIds(gid));
    const book = found ? normalizeBook(found.obj, gid) : null;
    // 把书一起交给 scan → 认得出「卡内条目与共享书逐字重复」那一类（报告 P1）
    const scan = scanSharedEntries(cards, book ? book.data.entries : []);
    const cardList = cards.map(c => ({ id: c.id, name: c.name, entries: (c.entries || []).length }));
    if(!found) return ok({ exists: false, groupId: gid, cards: cardList, scan });
    return ok({ exists: true, groupId: gid, book, rev: bookRevOf(book),
      tokens: estimateTokensLite(book.data.entries.map(e => e.content).join("\n")),
      cards: cardList, scan });
  },
  "cc_patchBook": async (ctx, args, signal) => {
    const gid = strictGroupId(args.groupId);
    if(!gid) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId == null ? "" : args.groupId).slice(0, 40));
    const found = await readBookRaw(gid);
    // 0.29.6（审计 P2）：共享世界书按组存放，**分组不存在时不许新建** ——
    // 以前会直接 newBookFor 落一本没人认领的孤儿书（侧栏按分组列书，它永远不出现，
    // 也不随任何分组删除而清理）。这里先确认分组真的存在。
    if(!found && !(await readGroupRaw(gid))){
      return fail("not-found", "分组不存在: " + gid + "（共享世界书按组存放，先建分组：cc_createGroup / 工坊关系视图）");
    }
    const cur = found ? normalizeBook(found.obj, gid) : await newBookFor(gid, args.name);
    const applied = [], rejected = [];
    if(args.name !== undefined) cur.data.name = String(args.name).slice(0, 80);
    if(args.description !== undefined) cur.data.description = String(args.description).slice(0, 300);
    if(args.scan_depth !== undefined) cur.data.scan_depth = Math.max(1, Math.round(Number(args.scan_depth) || 4));
    if(args.token_budget !== undefined) cur.data.token_budget = Math.max(100, Math.round(Number(args.token_budget) || 2000));
    if(args.recursive_scanning !== undefined) cur.data.recursive_scanning = args.recursive_scanning === true;
    ["name", "description", "scan_depth", "token_budget", "recursive_scanning"].forEach(k => { if(args[k] !== undefined) applied.push({ op: "setMeta", field: k }); });
    (Array.isArray(args.ops) ? args.ops : []).forEach(op => {
      const kind = String((op && op.op) || "");
      if(kind === "addEntry"){
        const e = makeBookEntry(op.entry);
        if(!e.content.trim()){ rejected.push({ op, error: "content 不能为空" }); return; }
        if(cur.data.entries.some(x => contentKeyOf(x) === contentKeyOf(e))){ rejected.push({ op, error: "同内容的条目已存在" }); return; }
        if(cur.data.entries.length >= BOOK_MAX_ENTRIES){ rejected.push({ op, error: "条目数已达上限 " + BOOK_MAX_ENTRIES }); return; }
        cur.data.entries.push(e);
        applied.push({ op: kind, key: contentKeyOf(e), name: e.name });
      } else if(kind === "updateEntry"){
        const idx = cur.data.entries.findIndex(x => contentKeyOf(x) === String(op.contentKey || ""));
        if(idx < 0){ rejected.push({ op, error: "找不到条目（contentKey 不匹配）" }); return; }
        const patch = (op.patch && typeof op.patch === "object") ? op.patch : {};
        cur.data.entries[idx] = makeBookEntry(Object.assign({}, cur.data.entries[idx], patch));
        applied.push({ op: kind, key: contentKeyOf(cur.data.entries[idx]) });
      } else if(kind === "removeEntry"){
        // 支持两种定位：`index`（UI 列表直接用它）或 `contentKey`（模型读到的签名）
        const byIndex = Number.isInteger(op.index) ? op.index : -1;
        if(byIndex >= 0 && byIndex < cur.data.entries.length){
          const gone = cur.data.entries.splice(byIndex, 1)[0];
          applied.push({ op: kind, index: byIndex, key: contentKeyOf(gone) });
          return;
        }
        const before = cur.data.entries.length;
        cur.data.entries = cur.data.entries.filter(x => contentKeyOf(x) !== String(op.contentKey || ""));
        if(cur.data.entries.length === before){ rejected.push({ op, error: "找不到条目（index / contentKey 都不匹配）" }); return; }
        applied.push({ op: kind, key: String(op.contentKey) });
      } else rejected.push({ op, error: "未知 op：" + kind });
    });
    if(!applied.length) return ok({ book: cur, rev: bookRevOf(cur), applied: [], rejected, changed: false });
    let saved;
    try{
      saved = await writeBook(gid, cur, typeof args.expectedBookRev === "number" ? args.expectedBookRev : null);
    }catch(e){
      if(e && e.code === "stale-rev"){
        return fail("stale-rev", e.message, { staleBookRev: true, expectedBookRev: e.expectedRev, actualBookRev: e.actualRev });
      }
      throw e;
    }
    return ok({ book: saved, rev: bookRevOf(saved), applied, rejected, changed: true });
  },
  "cc_promoteBook": async (ctx, args, signal) => {
    const gid = strictGroupId(args.groupId);
    if(!gid) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId == null ? "" : args.groupId).slice(0, 40));
    const found = await readBookRaw(gid);
    if(!found && !(await readGroupRaw(gid))){
      return fail("not-found", "分组不存在: " + gid + "（先去化共享书没有意义：组里没有卡）");
    }
    const cur = found ? normalizeBook(found.obj, gid) : await newBookFor(gid);   // 默认名 `<组名>·共享设定`（报告 4.2）
    const cards = await bookCardsFor(await groupMemberIds(gid));
    // 候选两类：卡间重复（提升进书）+ 卡内条目与共享书逐字重复（书里已有，只清卡内副本）—— 见 agent 半同一处注释
    const scan = scanSharedEntries(cards, cur.data.entries);
    const known = new Map(scan.candidates.concat(scan.bookDupes).map(c => [c.signature, c]));
    // 只认得扫描出来的候选：传了不存在的签名一律拒绝 —— 这是会**从多张卡里删条目**的操作，绝不猜
    const requested = (Array.isArray(args.keys) && args.keys.length) ? args.keys.map(String)
      : scan.candidates.map(c => c.signature).concat(scan.bookDupes.map(c => c.signature));
    const unknownKeys = requested.filter(s => !known.has(s));
    const use = requested.filter(s => known.has(s));
    const bookSigs = new Set(cur.data.entries.map(contentKeyOf));
    const promoteSigs = use.filter(s => !bookSigs.has(s));
    const cleanSigs = use.filter(s => bookSigs.has(s));
    const plan = applyBookPromotion(cards, cur.data.entries, use);
    const summary = (g) => ({ kind: g.kind || "card-vs-card", signature: g.signature, name: g.name, cards: g.cards.length, cardNames: g.cardNames,
      chars: g.chars, savedChars: g.savedChars, nameMismatch: g.nameMismatch === true, keysMismatch: g.keysMismatch === true, preview: g.preview });
    if(args.apply !== true){
      return ok({ dryRun: true, changed: false, wouldPromote: promoteSigs.length, wouldClean: cleanSigs.length, unknownKeys,
        removedTotal: plan.removedTotal, savedChars: plan.savedChars,
        perCard: plan.cards.map(c => ({ id: c.id, name: c.name, removed: c.removed, left: c.entries.length })),
        candidates: scan.candidates.map(summary), bookDuplicates: scan.bookDupes.map(summary), stats: scan.stats, rev: bookRevOf(cur) });
    }
    const bookNext = Object.assign({}, cur, { data: Object.assign({}, cur.data, { entries: plan.bookEntries }) });
    // 0.29.6（审计 P2）：先把要改的卡**全部预读一遍**（只读），读不到的记下来。
    // 顺序刻意保持「先书、后卡」：中途失败时是「书有 + 卡也还有副本」= 重复插入（可清理）；
    // 反过来是「卡删了、书没有」= 真丢数据。预检只是把可预见的失败提前，不改顺序。
    const preflightFailed = [];
    for(const c of plan.cards){
      if(!c.removed) continue;
      try{ await readLibraryRaw(c.id); }
      catch(e){ preflightFailed.push({ id: c.id, name: c.name, error: String((e && e.message) || e) }); }
    }
    const skipIds = new Set(preflightFailed.map(x => x.id));
    const saved = await writeBook(gid, bookNext);
    const touched = [];
    for(const c of plan.cards){
      if(!c.removed || skipIds.has(c.id)) continue;
      try{
        const rawOne = await readLibraryRaw(c.id);
        const obj = JSON.parse(rawOne.raw);
        obj.draft.data.character_book = Object.assign({}, obj.draft.data.character_book, { entries: c.entries });
        if(obj.meta){ obj.meta.loreCount = c.entries.length; obj.meta.updatedAt = nowSec(); }   // 只更新这两个字段，其余 meta 原样保留（B4 的教训：绝不重建 meta）
  await writeFileAtomic(rawOne.path, JSON.stringify(obj, null, 2));
        touched.push({ id: c.id, name: c.name, removed: c.removed, left: c.entries.length });
      }catch(e){ touched.push({ id: c.id, name: c.name, error: String(e && e.message || e) }); }
    }
    const promotedCopies = cards.reduce((n, c) => n + (Array.isArray(c.entries) ? c.entries.filter(e => promoteSigs.indexOf(contentKeyOf(e)) >= 0).length : 0), 0);
    const cleaned = Math.max(0, plan.removedTotal - promotedCopies);
    // 统一回执：书已写入，但有卡没改成功 → partial（调用方/模型必须知道「去重只做了一半」）
    const partial = preflightFailed.length > 0 || touched.some(t => !!t.error);
    return ok({ dryRun: false, changed: true, promoted: plan.promoted.length, cleaned, removedTotal: plan.removedTotal,
      partial, preflightFailed,
      retryHint: partial ? "共享书已更新，但上面列出的卡没改成功 —— 它们的副本还在（群聊里会双重插入）。修好（重新保存 / 恢复）那几张卡后，重新跑一次 cc_promoteBook 的 dryRun 再 apply 即可清掉。" : null,
      unknownKeys, bookRev: bookRevOf(saved), bookEntries: saved.data.entries.length, perCard: touched,
      candidates: scan.candidates.map(summary), bookDuplicates: scan.bookDupes.map(summary), stats: scan.stats });
  },
  "cc_applyBook": async (ctx, args, signal) => {
    const gid = strictGroupId(args.groupId);
    if(!gid) return fail("invalid-group", "groupId 不合法（只允许字母 / 数字 / _ / -）：" + String(args.groupId == null ? "" : args.groupId).slice(0, 40));
    const found = await readBookRaw(gid);
    if(!found) return fail("not-found", "这个分组还没有共享世界书");
    const cur = normalizeBook(found.obj, gid);
    const k = draftKeyFrom(ctx, args);
    const origin = readDraftOrigin(k);
    const cardId = args.cardId ? String(args.cardId) : ((origin && origin.libraryId) || "");
    if(!cardId) return fail("no-card", "没有指定 cardId，当前草稿也没有来源卡（先保存到侧边栏）");
    const rawOne = await readLibraryRaw(cardId);
    const obj = JSON.parse(rawOne.raw);
    const cardEntries = (obj.draft && obj.draft.data && obj.draft.data.character_book && Array.isArray(obj.draft.data.character_book.entries))
      ? obj.draft.data.character_book.entries : [];
    const merged = mergeBookEntries(cur.data.entries, cardEntries);
    if(args.dryRun === true){
      return ok({ dryRun: true, cardId, wouldAdd: merged.added.length, bookEntries: cur.data.entries.length, cardEntries: cardEntries.length });
    }
    if(!merged.added.length) return ok({ cardId, added: 0, changed: false, loreCount: cardEntries.length });
    obj.draft.data.character_book = Object.assign({}, obj.draft.data.character_book, { entries: merged.entries });
    if(obj.meta){ obj.meta.loreCount = merged.entries.length; obj.meta.updatedAt = nowSec(); }
  await writeFileAtomic(rawOne.path, JSON.stringify(obj, null, 2));
    return ok({ cardId, added: merged.added.length, changed: true, loreCount: merged.entries.length });
  },
  "cc_importFromPng": async (ctx, args, signal) => {
    const b64 = args.b64;
    if(typeof b64!=="string" || !b64) return fail("invalid-b64","b64 必填");
    if(b64.length > 20*1024*1024) return fail("too-large","PNG 过大（>20MB base64）");
    let draft, upgradedFrom = null;
    try{
      const bytes = b64DecodeBytes(b64);
      if(bytes.length > 15*1024*1024) return fail("too-large","PNG 过大（>15MB）");
      draft = extractCardFromPngBytes(bytes);
      // B2：只有 V2 块时也能进（升级而不是拒绝）—— upgradedFrom 让界面把这件事说出来
      upgradedFrom = upgradeCardToV3(draft).from;
      draft = normalizeDraft(draft);
    }catch(e){ return fail("parse-failed", String(e.message)); }
    const k = draftKeyFrom(ctx, args);
    // 0.11.0：解析可以先做（纯只读），但锁 active 时**不写草稿** —— 回 locked + preview 让界面进只读预览。
    const locked = draftLockBlockFor(k, args, "导入");
    if(locked) return ok({ locked: true, lock: locked.lock, preview: { draft, upgradedFrom }, key: k });
    const backup = backupDraftSync(k, "import");
    clearDraftLockSync(k);
    setDraftFor(k, draft);
    const out = { draft, key:k, draftStatus: draftStatusFor(k, draft), upgradedFrom };
    if(backup) out.backup = backup;
    return ok(out);
  },
  "cc_importFromJson": async (ctx, args, signal) => {
    // 工坊拖进来的 .json 走这里（0.9.1，B2）：V2/V1 卡**升级**成 CCv3，而不是让界面报「spec 不符」。
    // 客户端此前自己 parse + 只认 chara_card_v3 —— 于是 ST 里导出的卡一张都进不来。
    const raw = args.json;
    // 0.29.6（审计 P2）：JSON 导入以前没有任何上限 —— PNG 15MB / CHARX 22MB 都有，只有它只受
    // Connection 的 48MB 请求体兜底。一份几十 MB 的卡会让整份对象常驻内存、再原样写进草稿槽。
    if(typeof raw === "string" && raw.length > IMPORT_MAX_JSON_CHARS){
      return fail("too-large", "JSON 过大（" + raw.length + " 字符 > 上限 " + IMPORT_MAX_JSON_CHARS + "）：拒绝导入");
    }
    let obj = null;
    try{
      obj = (raw && typeof raw === "object")? raw : JSON.parse(String(raw==null? "" : raw));
    }catch(e){ return fail("parse-failed", "不是合法 JSON："+String(e.message)); }
    // 自家草稿文件 / 导出包是 `{key, updatedAt, rev, draft}`，先脱一层
    if(obj && typeof obj==="object" && obj.draft && typeof obj.draft==="object" && !obj.data) obj = obj.draft;
    let draft, upgradedFrom = null;
    try{
      upgradedFrom = upgradeCardToV3(obj).from;
      draft = normalizeDraft(obj);
    }catch(e){ return fail("invalid-card", String(e.message)); }
    {
      const entries = (draft.data && draft.data.character_book && Array.isArray(draft.data.character_book.entries))
        ? draft.data.character_book.entries : [];
      if(entries.length > IMPORT_MAX_ENTRIES){
        return fail("too-large", "卡内世界书 " + entries.length + " 条，超过导入上限 " + IMPORT_MAX_ENTRIES + " 条");
      }
    }
    const k = draftKeyFrom(ctx, args);
    const locked = draftLockBlockFor(k, args, "导入");
    if(locked) return ok({ locked: true, lock: locked.lock, preview: { draft, upgradedFrom }, key: k });
    const backup = backupDraftSync(k, "import");
    clearDraftLockSync(k);
    setDraftFor(k, draft);
    const out = { draft, key:k, draftStatus: draftStatusFor(k, draft), upgradedFrom };
    if(backup) out.backup = backup;
    return ok(out);
  },
  "cc_exportPng": async (ctx, args, signal) => {
    // 0.14.1：`cardId` 存在时导出**那张已存卡**（不要求先载入）；否则导出当前草稿。
    let exportSource;
    try{ exportSource = await exportDraftFor(ctx, args); }
    catch(e){ return fail("card-not-found", String(e && e.message ? e.message : e)); }
    const draft = exportSource.draft;
    draft.data.modification_date = nowSec();
    // 目标适配层（0.13.0）：PNG 卡块由 adapter 决定（ST = chara + ccv3 双块；原生 CCv3 = 只 ccv3）。
    // `stWorld`/`world` 非空时只在**导出副本**上写平台绑定（默认目标 ST 仍写 data.extensions.world）。
    // 返回给客户端的 draft 仍是「草稿本身」（不带平台专有字段），同「并入本卡」家规。
    const targetId = targetIdFromArgs(args);
    // 0.32.0（双源合并第 3 步的结论）：**导出副本刻意保留 `extensions.cc_world`**。
    // 0.31.0 的保存自愈之后，这个字段里只剩「没有承载条目」的维度（skip 场景），
    // 它们不重复、也不会变成世界书条目 —— 删掉才是真丢内容。别「顺手剔除」。
    const prepared = renderCard(targetId, draft, { world: args.stWorld || args.world });
    const exportCard = prepared.card;
    const builtChunks = cardChunksFor(targetId, exportCard);
    try{
      let pngBytes;
      if(args.imageB64 && typeof args.imageB64==="string" && args.imageB64.length>0){
        if(args.imageB64.length > 20*1024*1024) return fail("too-large","底图 PNG 过大（>20MB base64）");
        const baseBytes = b64DecodeBytes(args.imageB64);
        pngBytes = embedCardIntoPngBytes(baseBytes, exportCard, builtChunks);
      } else {
        pngBytes = buildPngWithCard(exportCard, builtChunks);
      }
      return ok({ b64: Buffer.from(pngBytes).toString("base64"), filename: (draft.data.name||"card")+".png", draft,
        source: exportSource.source, cardId: exportSource.cardId,
        target: (getTarget(targetId)||{}).id || DEFAULT_TARGET_ID, warnings: prepared.warnings || [] });
    }catch(e){ return fail("build-failed", String(e.message)); }
  },
  "cc_importFromCharx": async (ctx, args, signal) => {
    const b64 = args.b64;
    if(typeof b64!=="string" || !b64) return fail("invalid-b64","b64 必填");
    if(b64.length > 30*1024*1024) return fail("too-large","CHARX 过大（>30MB base64）");
    let draft, upgradedFrom = null;
    try{
      const bytes = b64DecodeBytes(b64);
      if(bytes.length > 22*1024*1024) return fail("too-large","CHARX 过大（>22MB）");
      const entries = parseZipEntries(bytes);
      let cardEntry = entries.find(e=> e.name==="card.json" || e.name.endsWith("/card.json"));
      if(!cardEntry) cardEntry = entries.find(e=> e.name.toLowerCase().endsWith(".json"));
      if(!cardEntry) return fail("parse-failed","CHARX 未找到 card.json");
      const jsonStr = bytesToStr(cardEntry.data);
      const obj = JSON.parse(jsonStr);
      upgradedFrom = upgradeCardToV3(obj).from;
      draft = normalizeDraft(obj);
    }catch(e){ return fail("parse-failed", String(e.message)); }
    const k = draftKeyFrom(ctx, args);
    const locked = draftLockBlockFor(k, args, "导入");
    if(locked) return ok({ locked: true, lock: locked.lock, preview: { draft, upgradedFrom }, key: k });
    const backup = backupDraftSync(k, "import");
    clearDraftLockSync(k);
    setDraftFor(k, draft);
    const out = { draft, key:k, draftStatus: draftStatusFor(k, draft), upgradedFrom };
    if(backup) out.backup = backup;
    return ok(out);
  },
  "cc_exportCharx": async (ctx, args, signal) => {
    let exportSource;
    try{ exportSource = await exportDraftFor(ctx, args); }
    catch(e){ return fail("card-not-found", String(e && e.message ? e.message : e)); }
    const draft = exportSource.draft;
    draft.data.modification_date = nowSec();
    // CHARX 是 CCv3 规范容器；平台差异只体现在导出副本的绑定/投影上（同 PNG 家规）。
    const targetId = targetIdFromArgs(args);
    const prepared = renderCard(targetId, draft, { world: args.stWorld || args.world });
    try{
      const zipBytes = buildZipCharx(prepared.card);
      return ok({ b64: Buffer.from(zipBytes).toString("base64"), filename: (draft.data.name||"card")+".charx", draft,
        source: exportSource.source, cardId: exportSource.cardId,
        target: (getTarget(targetId)||{}).id || DEFAULT_TARGET_ID, warnings: prepared.warnings || [] });
    }catch(e){ return fail("build-failed", String(e.message)); }
  },
  // 卡导出 JSON（0.13.0）：原来在客户端拼，现在收口到宿主 —— 目标适配层（绑定/投影）只在宿主一侧实现。
  "cc_exportJson": async (ctx, args, signal) => {
    let exportSource;
    try{ exportSource = await exportDraftFor(ctx, args); }
    catch(e){ return fail("card-not-found", String(e && e.message ? e.message : e)); }
    let draft = exportSource.draft;
    draft.data.modification_date = nowSec();
    // 可选：把该组共享书里卡内还没有的条目并进**导出副本**（客户端勾了「并入共享条目」时）。
    let merged = 0;
    if(args.bookMerge && args.groupId){
      try{
        const raw = await readBookRaw(String(args.groupId));
        if(raw){
          const book = normalizeBook(raw.obj, String(args.groupId));
          const ents = (draft.data.character_book && Array.isArray(draft.data.character_book.entries))? draft.data.character_book.entries : [];
          const add = [];
          (book.data.entries || []).forEach(function(e){ if(!ents.some(function(x){ return sameEntryContent(x, e); })) add.push(e); });
          if(add.length){
            draft.data.character_book = Object.assign({}, draft.data.character_book, { entries: ents.concat(add) });
            merged = add.length;
          }
        }
      }catch(e){ /* 合并失败不阻塞导出（与旧客户端逻辑一致：书读不到就当没勾） */ }
    }
    const targetId = targetIdFromArgs(args);
    const prepared = renderCard(targetId, draft, { world: args.stWorld || args.world });
    return ok({
      filename: (String(draft.data.name||"").trim() || "card") + ".json",
      mime: "application/json",
      content: JSON.stringify(prepared.card, null, 2),
      draft, merged,
      source: exportSource.source, cardId: exportSource.cardId,
      target: (getTarget(targetId)||{}).id || DEFAULT_TARGET_ID,
      warnings: prepared.warnings || [],
    });
  },
  // 共享世界书导出（0.13.0）：CCv3 独立 lorebook / ST 原生世界书都由 adapter 产出，客户端只负责下载。
  "cc_exportBook": async (ctx, args, signal) => {
    const gid = strictGroupId(args.groupId);
    if(!gid) return fail("invalid-group", "groupId 必填，且只允许字母 / 数字 / _ / -");
    let raw = null;
    try{ raw = await readBookRaw(gid); }catch{}
    if(!raw) return fail("book-not-found", "该分组还没有共享世界书");
    const book = normalizeBook(raw.obj, gid);
    const targetId = targetIdFromArgs(args);
    const out = renderBook(targetId, book, { worldName: args.worldName });
    return ok({ filename: out.filename, mime: out.mime, content: out.content, draft: book,
      target: (getTarget(targetId)||{}).id || DEFAULT_TARGET_ID,
      warnings: out.warnings || [] });
  },
  // 目标能力清单（0.13.0）：客户端共享书页按它渲染导出按钮；新增平台不用改客户端。
  "cc_listTargets": async (ctx, args, signal) => {
    return ok({ targets: listTargets(), defaultTarget: DEFAULT_TARGET_ID });
  },
  // 远程导入（0.15.0）：探测本机 SillyTavern 是否在线（总是 ok，离线由 online/error 表达）。
  "cc_stProbe": async (ctx, args, signal) => {
    return remoteProbe(args || {});
  },
  // 远程导入（0.15.0）：把当前导出对象直接推给本地 ST（先世界书、后角色卡）。
  "cc_stImport": async (ctx, args, signal) => {
    return remoteImport(ctx, args || {});
  },
  // 让模型修（0.24.0）：把体检问题/用户诉求作为用户消息发进当前会话（sessionController.prompt，
  // 与输入框等价）；不 import dsh 包，服务缺失时回明确错误码。
  "cc_promptSession": async (ctx, args, signal) => {
    const pt = String(args.text || "").trim();
    const psid = String(args.sessionId || "").trim();
    if(!psid) return fail("no-session", "缺少当前会话 id：这条消息没有可以发送的会话");
    if(!pt) return fail("empty-prompt", "消息内容为空");
    if(pt.length > PROMPT_MAX_CHARS) return fail("prompt-too-long", "消息超过 " + PROMPT_MAX_CHARS + " 字");
    const sc = ctx.get("sessionController");
    if(!sc || typeof sc.prompt !== "function") return fail("no-session-controller", "当前部署没有 sessionController，无法把消息发给模型");
    // requestId 是 prompt 的重试身份（同 id 重发不会插第二条）：一次点击一个新 id。
    const promptRequestId = "cc-studio-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
    try{
      // mode 是 SessionPromptRequest 必填字段：补 'queue' = 与用户在输入框打字同语义（不打断正在跑的步骤）。
      const res = await sc.prompt({ sessionId: psid, mode: "queue", content: [{ type: "text", text: pt }], requestId: promptRequestId }, new AbortController().signal);
      return ok({ accepted: !!(res && res.accepted), requestId: promptRequestId });
    }catch(e){
      // RemoteError 的真实 code 在 details 里：session/not-found、session/agent-busy、gateway/bad-request…
      return fail("prompt-failed", e && e.message ? String(e.message) : String(e), { remoteCode: String((e && e.code) || "gateway/internal") });
    }
  },
});

/** 端点名清单（只读）：守卫与测试据此断言「这个端点还在」。 */
const ENDPOINT_NAMES = Object.freeze(Object.keys(ENDPOINTS));

/** 信封解析 + 端点分发 + 失败收口。`payload.args` 是唯一入参来源。 */
async function dispatch(ctx, endpoint, payload, signal){
  const args = payload && typeof payload === "object" && payload.args && typeof payload.args === "object" ? payload.args : {};
  const handler = ENDPOINTS[endpoint];
  if(!handler) return fail("unknown-endpoint", `unknown endpoint ${JSON.stringify(endpoint)}`);
  try{
    return await handler(ctx, args, signal);
  }catch(e){
    return fail("internal-error", e && e.message ? String(e.message) : String(e));
  }
}

export { ENDPOINTS, ENDPOINT_NAMES, dispatch };
