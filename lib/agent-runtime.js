/**
 * 工具半的草稿运行时（0.34.0 从 lib/agent.js 拆出）。
 *
 * 放什么：落盘根（dataRoots / draftDirs / safeDraftFile）、草稿读写与 rev、备份、来源 id、草稿锁、
 * 草稿状态（draftStatusFor）、卡片形状归一（makeEmptyCard / normalizeCardShape）、JSON 卫生辅助、
 * 以及两半对称的 `getDraft` / `setDraft`。
 *
 * 硬约束：**这里与宿主半 lib/index.js 的同名实现必须行为一致**（同一套根、同一套文件名、同一把锁）。
 */

import { writeFile, unlink, rename } from "node:fs/promises";
import { mkdirSync, existsSync, readFileSync, writeFileSync, unlinkSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
// 保存自愈（0.31.0）：草稿落盘的单点会调它 —— 与宿主半 setDraftFor 里的调用同义
import { pruneWorldMirror } from "./group-layer.js";
import { LOCK_OWNER_LLM, normalizeLock, lockSummary } from "./draft-lock.js";

function nowSec(){ return Math.floor(Date.now()/1000); }

// ── 字面转义解码（0.10.3，用户实机报告 P1）──────────────────────────────────────────
// 模型在 tool call 的 JSON 里经常把换行写成**字面** `\n`（JSON 层多转义一层：`"A\\nB"`），
// JSON.parse 之后字符串里就是「反斜杠 + n」两个字符。以前这些工具原样落盘，导出的卡在
// SillyTavern 里就显示「说完这句话。\n\n下一段」——同一张卡里有的字段正常、有的不正常
// （模型这次写对了），肉眼极难发现（用户实测 18 次调用里 6 次中招）。
// 卡内文本没有「字面反斜杠 n」的正当用途，所以写类工具统一把字面 `\n` / `\r` / `\t` 解成
// 真字符；多层转义（`A\\\\nB`）逐层收敛（最多 4 轮）。只作用于**模型输入的工具参数**，
// 不动工坊保存与导入路径（那两条链路本来就是真换行）。
function decodeEscapedText(v){
  if(typeof v !== "string" || v.indexOf("\\") < 0) return v;
  var s = v;
  for(var round = 0; round < 4; round++){
    var next = s
      .replace(/\\\\/g, "\u0000")   // 成对反斜杠先占位，避免被下面的 \n 规则重复匹配
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .replace(/\u0000/g, "\\");
    if(next === s) break;
    s = next;
  }
  return s;
}
/** 工具参数里的文本字段：先解码字面转义，再按旧规则 String()。 */
function textArg(v){ return decodeEscapedText(String(v == null ? "" : v)); }

function draftsMap(){ if(!globalThis.__CC_DRAFTS__) globalThis.__CC_DRAFTS__ = new Map(); return globalThis.__CC_DRAFTS__; }
// —— 落盘根（0.3.6 起统一，与 lib/index.js 是同一套）：DSH_HOME 优先，homedir()/.dsh 兜底 ——
// 草稿与角色库都必须与宿主半算出**同一个路径**，否则又会退化成 issue #5 那种「两边互相看不见」。
// 读盘回退旧根（0.3.6 之前写死 homedir()/.dsh），写在主根。
function legacyDshHomeDir(){
  try{ return join(homedir(), ".dsh"); }catch{ return join(process.cwd(), ".dsh"); }
}
function dshHomeDir(){
  const env = process.env.DSH_HOME;
  if(typeof env === "string" && env.trim().length > 0) return env.trim();
  return legacyDshHomeDir();
}
function dataRoots(sub){
  const primary = join(dshHomeDir(), sub);
  if(process.env.CC_NO_LEGACY_ROOTS === "1") return [primary];   // 严格隔离：不回退旧根
  const legacy = join(legacyDshHomeDir(), sub);
  return primary === legacy ? [primary] : [primary, legacy];
}
// —— 草稿持久化（fix #2）：与 host 半共享 <主根>/cc-drafts，变更即落盘，重启后恢复 ——
if(!globalThis.__CC_DRAFT_META__) globalThis.__CC_DRAFT_META__ = new Map();
function draftDirs(){ return dataRoots("cc-drafts"); }
function draftDir(){ return draftDirs()[0]; }
function safeDraftFile(key){
  const raw = String(key || "default");
  let h = 0;
  for(let i=0;i<raw.length;i++){ h = (Math.imul(h, 31) + raw.charCodeAt(i)) | 0; }
  const hex = (h >>> 0).toString(16).padStart(8, "0");
  const safe = (raw.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 48)) || "default";
  return safe + "-" + hex + ".json";
}
function draftPath(key){ return join(draftDir(), safeDraftFile(key)); }
/** 读盘用：主根没有就回退旧根（0.3.6 之前草稿写死的地方）。找不到返回 null。 */
function findDraftPath(key){
  const file = safeDraftFile(key);
  for(const dir of draftDirs()){
    const p = join(dir, file);
    try{ if(existsSync(p)) return p; }catch{}
  }
  return null;
}
function loadPersistedDraftSync(key){
  try{
    const p = findDraftPath(key);
    if(!p) return null;
    const raw = readFileSync(p, "utf8");
    const obj = JSON.parse(raw);
    const d = obj && obj.draft ? obj.draft : null;
    if(d && typeof d === "object" && d.spec === "chara_card_v3" && d.data && typeof d.data === "object") return d;
  }catch{}
  return null;
}
/**
 * 原子写（0.29.5，审计 P1）：先写 `<file>.tmp` 再 rename 覆盖。
 *
 * 为什么必须：直接 writeFileSync 在磁盘满 / 进程中途被杀时留下**半截 JSON**，而读盘侧的
 * `catch{}` 会把它静默跳过 —— 用户看到的是「那张卡从侧栏消失了」，且没有 .bak 可捞。
 * Windows 上 rename 覆盖已存在文件是允许的（libuv 用 MoveFileEx REPLACE_EXISTING），
 * 所以不需要先 unlink（那反而制造一个「目标不存在」的窗口）。
 * 写失败时清掉 tmp 再抛 —— 目录里不留垃圾文件（`.json.tmp` 本来也不会被列表扫到）。
 */
function writeFileAtomicSync(file, text){
  const tmp = file + ".tmp";
  writeFileSync(tmp, text, "utf8");
  try{ renameSync(tmp, file); }
  catch(e){ try{ unlinkSync(tmp); }catch{} throw e; }
}
async function writeFileAtomic(file, text){
  const tmp = file + ".tmp";
  await writeFile(tmp, text, "utf8");
  try{ await rename(tmp, file); }
  catch(e){ try{ await unlink(tmp); }catch{} throw e; }
}
function persistDraftSync(key, draft){
  try{
    mkdirSync(draftDir(), { recursive: true });
    // revision（0.6.0，P0-6）：工具半与宿主半各持各的内存、各写各的文件，**只有文件里的 rev 是共同真相**。
    // 每次落盘 +1；工具侧据此发现「草稿被外部（工坊界面操作 / host 恢复）换过了」——
    // 第二轮实测正是栽在这里：LLM 基于过期草稿 patch，把用户刚改好的 personality 静默清空了。
    let rev = 1;
    try{
      const prev = JSON.parse(readFileSync(draftPath(key), "utf8"));
      if(prev && typeof prev.rev === "number" && prev.rev > 0) rev = prev.rev + 1;
    }catch{}
    writeFileAtomicSync(draftPath(key), JSON.stringify({ key: String(key), updatedAt: nowSec(), rev, draft }, null, 2));
    return rev;
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft failed:", (e && e.message) || e); }catch{} return null; }
}
/** 盘上这份草稿的 rev（没有文件 / 0.5.x 及以前的旧格式 → null）。 */
function draftRevOnDisk(key){
  try{
    const p = findDraftPath(key);
    if(!p) return null;
    const obj = JSON.parse(readFileSync(p, "utf8"));
    return (obj && typeof obj.rev === "number") ? obj.rev : null;
  }catch{ return null; }
}
// —— 覆盖前备份（0.29.5，审计 P1）：与 lib/index.js 的 backupDraftSync **同构** ——
// 背景：宿主侧的载入/导入/force 覆盖前都会备份到 `<draftDir>/backups/`，而**工具侧**的
// `cc_load_from_library` 直接 setDraft —— 用户（或模型）一句「载入 X 卡」就把工坊里未保存的
// 内容整份盖掉，且没有 .bak 可捞。目录与命名必须与宿主一致，否则两边互相看不到对方的备份。
const DRAFT_BACKUP_KEEP = 20;
function draftBackupDir(){ return join(draftDir(), "backups"); }
function backupBaseOf(key){ return safeDraftFile(key).replace(/\.json$/, ""); }
/** 同槽备份文件名 → 时间戳；不是这把槽的备份返回 null（与宿主 draftBackupStamp 同判据）。 */
function backupStampOf(file, base){
  const prefix = base + "-";
  if(String(file).indexOf(prefix) !== 0) return null;
  const tail = String(file).slice(prefix.length);
  return /^\d+\.json$/.test(tail) ? Number(tail.slice(0, -5)) : null;
}
/** 同槽备份（新的在前）。目录不存在 / 读失败 → 空数组。 */
function backupRowsOf(base){
  let names = [];
  try{ names = readdirSync(draftBackupDir()); }catch{ return []; }
  const rows = [];
  for(const f of names){
    const ts = backupStampOf(f, base);
    if(ts !== null) rows.push({ file: String(f), ts });
  }
  rows.sort((a, b) => b.ts - a.ts);
  return rows;
}
/** 空壳（盖掉也没损失）判定 —— 与宿主 draftContentSummary().filled === 0 同义。 */
function backupHasContent(draft){
  const d = (draft && draft.data) || {};
  if(String(d.name || "").trim() || String(d.description || "").trim()
    || String(d.personality || "").trim() || String(d.first_mes || "").trim()) return true;
  const entries = (d.character_book && Array.isArray(d.character_book.entries)) ? d.character_book.entries : [];
  return entries.length > 0;
}
/**
 * 覆盖前留一份到 `<draftDir>/backups/`。返回 `{file, at}`；不备份返回 null。
 * 不备份的三种情况（与宿主一致）：空壳 / 与最近一份内容指纹相同 / 写失败（吞掉 ——
 * 备份只是保险丝，绝不能因为它写不进去而让用户连编辑都做不了）。
 */
function backupDraftSync(key, reason){
  const k = key || "default";
  try{
    const draft = draftsMap().has(k) ? draftsMap().get(k) : loadPersistedDraftSync(k);
    if(!draft || typeof draft !== "object") return null;
    if(!backupHasContent(draft)) return null;
    const base = backupBaseOf(k);
    const rows = backupRowsOf(base);
    if(rows.length){
      try{
        const prev = JSON.parse(readFileSync(join(draftBackupDir(), rows[0].file), "utf8"));
        if(prev && prev.draft && cardFingerprint(prev.draft) === cardFingerprint(draft)) return null;
      }catch{}
    }
    mkdirSync(draftBackupDir(), { recursive: true });
    const atMs = Date.now();
    const file = base + "-" + atMs + ".json";
    writeFileSync(join(draftBackupDir(), file),
      JSON.stringify({ key: k, updatedAt: nowSec(), rev: draftRevOnDisk(k), reason: String(reason || ""), draft }, null, 2), "utf8");
    for(let i = DRAFT_BACKUP_KEEP - 1; i < rows.length; i++){
      try{ unlinkSync(join(draftBackupDir(), rows[i].file)); }catch{}
    }
    return { file: file, at: Math.floor(atMs / 1000) };
  }catch{ return null; }
}
// —— 草稿的「来源 id」sidecar（0.5.0，修 P0-4）——
// `cc_load_from_library` 的工具文档承诺「载入后再次保存将按此 ID 更新」，但草稿里此前**没有任何地方
// 记住这个 id**，于是不传 id 保存就新建了一张同名重复卡 —— 用户载入自己的卡、改两笔、保存，侧边栏
// 就多一张重复，反复几次一地垃圾而用户毫无察觉（LLM 侧回环测试实测）。
// 存 sidecar 而不是塞进 draft.extensions：后者会跟着导出进用户的卡里。
function originPath(key){ return join(draftDir(), safeDraftFile(key).replace(/\.json$/, ".origin.json")); }
function readOriginSync(key){
  try{
    const p = originPath(key);
    if(!existsSync(p)) return null;
    const obj = JSON.parse(readFileSync(p, "utf8"));
    if(obj && typeof obj.libraryId === "string" && obj.libraryId) return obj;
  }catch{}
  return null;
}
function writeOriginSync(key, libraryId, name){
  try{
    if(!libraryId){ try{ unlinkSync(originPath(key)); }catch{} return; }
    mkdirSync(draftDir(), { recursive: true });
    writeFileSync(originPath(key), JSON.stringify({ key: String(key), libraryId: String(libraryId), name: String(name||""), savedAt: nowSec() }, null, 2), "utf8");
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft origin failed:", (e && e.message) || e); }catch{} }
}
// —— 草稿锁的 IO（0.11.0）——
// 背景：LLM 正在工坊草稿里创作 A 卡时，用户点「载入」B 卡会把同一会话槽的草稿整份替换，
// LLM 已写入但未保存的内容只能从历史对话里捞。现在工具半**每次写草稿**都给这把槽上一把创作锁，
// 用户侧（宿主 RPC）看到 active 锁就只读 / 进预览；交还由 LLM 调 `cc_release_draft` 完成，
// 另有 TTL 兜底（防 LLM 崩溃后把工坊永久锁死）。
//
// 判定（active / stale / 能不能写）全在 lib/draft-lock.js，两半共用 —— 这里只负责落盘，
// 与 .origin.json 同模式：<safeDraftFile 去 .json>.lock.json。**不写进草稿 JSON**：
// 用户只读与 LLM 交还都不重写草稿，草稿的 `rev` 仍然只反映内容变化。
function draftLockPath(key){ return join(draftDir(), safeDraftFile(key).replace(/\.json$/, ".lock.json")); }
/** 读锁：主根没有就回退旧根（与草稿/来源 sidecar 同一套规则）。损坏 / key 不符一律当「无锁」（见 normalizeLock）。 */
function readDraftLockSync(key){
  const file = safeDraftFile(key).replace(/\.json$/, ".lock.json");
  for(const dir of draftDirs()){
    const p = join(dir, file);
    try{
      if(!existsSync(p)) continue;
      return normalizeLock(JSON.parse(readFileSync(p, "utf8")), String(key));
    }catch(e){}
  }
  return null;
}
/** 写锁：失败只 console.error 不抛 —— 锁是保护用户数据的附加层，写锁失败不能反过来弄坏一次正常的工具调用。 */
function writeDraftLockSync(key, lock){
  try{
    mkdirSync(draftDir(), { recursive: true });
    writeFileSync(draftLockPath(key), JSON.stringify(lock, null, 2), "utf8");
    return true;
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft lock failed:", (e && e.message) || e); }catch{} return false; }
}
/** 清锁：两个根都删 —— 旧根若残留同一把锁，回退读会把它当成本槽的锁，LLM 的「交还」就不算数了。 */
function clearDraftLockSync(key){
  const file = safeDraftFile(key).replace(/\.json$/, ".lock.json");
  for(const dir of draftDirs()){
    try{ unlinkSync(join(dir, file)); }catch(e){}
  }
}
function draftLockSummaryFor(key){ return lockSummary(readDraftLockSync(key), nowSec()); }
/**
 * 上锁 / 续期：LLM 每次写草稿（含「内容无变化」的空写）都调这里。
 * `since` 只在第一次上锁时记下来 —— 它回答「从什么时候开始创作」，每次写都重置就没有意义了。
 * `rev` 取本次落盘后的版本（空写时取内存里记着 / 盘上实际那个），**绝不留 undefined**
 * （B1 的 lossless-JSON 教训：一个 undefined 就让整次工具调用报错）。
 */
function refreshDraftLock(key, draft, rev){
  const k = String(key);
  const prev = readDraftLockSync(k);
  const now = nowSec();
  const cardName = (draft && draft.data && String(draft.data.name || "").trim()) || "";
  const lock = {
    key: k,
    owner: LOCK_OWNER_LLM,
    since: (prev && prev.since > 0) ? prev.since : now,
    updatedAt: now,
    rev: (typeof rev === "number" && rev > 0) ? rev : ((prev && prev.rev) || 0),
    cardName: cardName.slice(0, 120),
  };
  writeDraftLockSync(k, lock);
  return lock;
}
function draftMeta(key){
  const k = String(key || "default");
  if(!globalThis.__CC_DRAFT_META__.has(k)) globalThis.__CC_DRAFT_META__.set(k, { isNew: false, recovered: false, rev: null, pendingFresh: null });
  return globalThis.__CC_DRAFT_META__.get(k);
}
/**
 * 草稿状态（0.6.0，P0-6）：**把「身份」和「会话槽」分开说清楚**。
 * 旧版只有 `key`，而它是会话槽标识（同一会话里恒定不变）+ `isNew`，两个看起来都能标识草稿的字段
 * 其实都不承载卡片身份 —— 第二轮实测中草稿被外部换成另一张卡后，LLM 完全无法察觉。
 * 现在：`sessionKey`（会话槽，明说它不是身份）、`cardId` / `cardName`（真正的身份）、`rev`（版本号）。
 */
function draftStatusFor(key, draft){
  const m = draftMeta(key);
  const k = String(key);
  const origin = readOriginSync(k);
  return {
    isNew: !!m.isNew,
    recovered: !!m.recovered,
    // B1（0.7.1）：`creation_date` 在外部导入的卡上可能整个缺失 —— 缺了就显式给 null，
    // 绝不让 `undefined` 漏进返回值（DSH 的 lossless-JSON 校验会因为一个 undefined 判整次调用失败）。
    creation_date: (draft && draft.data && draft.data.creation_date !== undefined) ? draft.data.creation_date : null,
    sessionKey: k,
    cardId: (origin && origin.libraryId) || null,
    cardName: (draft && draft.data && String(draft.data.name||"").trim()) || "",
    rev: (typeof m.rev === "number") ? m.rev : null,
    // 草稿锁摘要（0.11.0）：active=true 表示 LLM 正在创作，工坊只读 / 载入只预览。
    // 无锁时**显式 null**（不是省略）—— 客户端与测试都按「有值 = 摘要、null = 无锁」判断，
    // 而 undefined 还会踩 lossless-JSON（B1）。
    lock: draftLockSummaryFor(k),
    // watchedRev 由 tool() 包装在调用前捕获后注入：它 = 「本次调用开始前工具半记着的盘上版本」。
    watchedRev: null,
  };
}
/**
 * 取一次「草稿被外部改过」的提示（0.7.0：改由 `tool()` 包装按 rev 漂移驱动，不再靠 getDraft 的 flag）。
 *
 * 判据统一成一句话：**盘上的 rev 与本次调用开始前我记着的 rev 不一致** —— 也就是「在我上次动手之后、
 * 这次动手之前，有别人（工坊界面 / host 恢复 / 另一个会话）写过这份草稿」。自己写的那一次不算。
 * 这条同时兑现了 LLM 侧第四轮的 S1：**不传 expectedRev 的调用也会被提醒**（弱模型不会主动传乐观锁）。
 */
function externalChangeNotice(key, draft, fromRev, toRev){
  const name = (draft && draft.data && String(draft.data.name||"").trim()) || "（未命名）";
  const entries = (draft && draft.data && draft.data.character_book && draft.data.character_book.entries) ? draft.data.character_book.entries.length : 0;
  return "⚠️ 草稿已被外部修改（工坊界面操作或 host 恢复），已自动同步到最新版本（rev " + fromRev + " → " + toRev + "）—— 当前卡片「" + name + "」共 " + entries + " 条世界书。动手改字段前先确认卡片名对不对。";
}
/**
 * 新草稿提示（0.7.0 修 S2）。
 *
 * 原始警告说的是「此前的内容可能已丢失」，而它对**主动 cc_new_card 重置**是确凿的误报
 * （第四轮实测：刚重置完再写入，仍被吓一句）—— 误报会训练用户和模型忽略 warning。
 * 所以改成**待告知标记** `pendingFresh`：只有「内存与磁盘都没有草稿、这次调用才现建了一张空卡」
 * 时才是 `"welcome"`（真·host 重启后的新会话，提示有意义）；`cc_new_card` 主动重置则是 `null`。
 * 用标记而不是当场判断，是因为提示要由 `tool()` 包装在**调用之后**统一发出，那时 `setDraft`
 * 已经把 `isNew` 清掉了。
 */
function freshNotice(meta){
  if(!meta || !meta.pendingFresh) return "";
  return "⚠️ 当前会话此前无草稿（可能为 host 重启后的新会话，或全新会话 id），已新建空白草稿。若此前有未 ★ 保存到侧边栏的内容可能已丢失，请先确认；如需继续旧卡请调 cc_list_library/cc_load_from_library。";
}
/** 卡片内容指纹（忽略 modification_date）：用来判断「这次写入到底有没有真的改变内容」（N4）。 */
function cardFingerprint(draft){
  try{
    const d = JSON.parse(JSON.stringify((draft && draft.data) ? draft.data : {}));
    delete d.modification_date;
    return JSON.stringify(d);
  }catch{ return ""; }
}
function recoveredNotice(key, draft){
  const m = draftMeta(key);
  if(m && m.recovered) return "已从磁盘持久化恢复草稿（host 重启后自动恢复），creation_date=" + ((draft && draft.data && draft.data.creation_date) || "未知") + "。";
  return "";
}
function keyFor(ctx, exec){
  try{
    if(exec && exec.agent){
      const a=exec.agent;
      if(a.session && a.session.id) return String(a.session.id);
      if(a.id) return String(a.id);
      if(a.sessionId) return String(a.sessionId);
    }
  }catch{}
  try{
    const agents = ctx.get("agents");
    if(agents && agents.currentInitiator){
      const cur = agents.currentInitiator();
      if(cur){
        if(cur.session && cur.session.id) return String(cur.session.id);
        if(cur.id) return String(cur.id);
        if(cur.sessionId) return String(cur.sessionId);
      }
    }
  }catch{}
  return "default";
}
/** 空白卡（新草稿与 cc_new_card 共用一份定义，避免两处漂移） */
function makeEmptyCard(){
  return {
    spec:"chara_card_v3", spec_version:"3.0",
    data:{
      name:"", nickname:"", tags:[], creator:"", character_version:"0.1",
      description:"", personality:"", scenario:"", system_prompt:"", post_history_instructions:"",
      first_mes:"", alternate_greetings:[], group_only_greetings:[], mes_example:"",
      creator_notes:"", creator_notes_multilingual:{}, source:[], assets:[{type:"icon",uri:"ccdefault:",name:"main",ext:"png"}],
      creation_date: nowSec(), modification_date: nowSec(),
      character_book:{ name:"", description:"", scan_depth:4, token_budget:2400, recursive_scanning:false, extensions:{}, entries:[] }
    }
  };
}
/**
 * 草稿形状规范化（0.7.1，B1）。
 *
 * 背景：DSH 对工具返回值做 lossless-JSON 校验 —— **任何嵌套 `undefined` / `NaN` / `-0` 都会让整次
 * 工具调用直接报错**（用户看到的是「工具坏了」）。第五轮实测：重启后第一次
 * `cc_get_card({fields:[...]})` 就炸在这里，报 `value is not lossless JSON`。
 *
 * 根因是**外部来源的卡结构不完整**：PNG/CHARX 导入的卡、或早期版本写下的草稿可能没有
 * `spec_version` / `creation_date` 这类字段，而代码直接读它、原样输出 → `undefined` 泄漏。
 * 所以加载草稿时**按空卡模板补齐缺失键**：只补 `undefined`，不覆盖已有值、不改类型
 * （类型不对属于内容问题，交给 cc_validate 报），下游就永远拿到完整结构。
 */
function normalizeCardShape(draft){
  const tpl = makeEmptyCard();
  if(!draft || typeof draft !== "object") return tpl;
  const out = {
    spec: (draft.spec !== undefined && draft.spec !== null) ? draft.spec : tpl.spec,
    spec_version: (draft.spec_version !== undefined && draft.spec_version !== null) ? draft.spec_version : tpl.spec_version,
    data: {},
  };
  const src = (draft.data && typeof draft.data === "object") ? draft.data : {};
  for(const k of Object.keys(tpl.data)){
    out.data[k] = (src[k] !== undefined) ? src[k] : tpl.data[k];
  }
  // 模板之外的字段（用户扩展 / 未来版本新增）原样保留，别吃掉
  for(const k of Object.keys(src)){ if(!(k in out.data)) out.data[k] = src[k]; }
  const book = (out.data.character_book && typeof out.data.character_book === "object") ? out.data.character_book : {};
  const bTpl = tpl.data.character_book;
  const nb = {};
  for(const k of Object.keys(bTpl)){ nb[k] = (book[k] !== undefined) ? book[k] : bTpl[k]; }
  for(const k of Object.keys(book)){ if(!(k in nb)) nb[k] = book[k]; }
  if(!Array.isArray(nb.entries)) nb.entries = [];
  if(!nb.extensions || typeof nb.extensions !== "object") nb.extensions = {};
  out.data.character_book = nb;
  if(!out.data.extensions || typeof out.data.extensions !== "object") out.data.extensions = {};
  return out;
}
/** 输出卫生（0.7.1，B1 的第二道防线）：JSON 往返一趟，丢掉任何 `undefined` 属性。 */
function sanitizeJson(value){
  try{ return JSON.parse(JSON.stringify(value)); }catch{ return value; }
}
/** 值是否真的变了（B2：`changed` 与 `rev` 必须用同一套判据，别一个说改了、一个纹丝不动）。 */
function sameJsonValue(a, b){
  if(a === b) return true;
  try{ return JSON.stringify(a) === JSON.stringify(b); }catch{ return false; }
}
/** 赋值并只在「值真的变了」时记进 `changed`（B2，见上）。 */
function assignIfChanged(target, key, value, changed){
  const before = target[key];
  target[key] = value;
  if(sameJsonValue(before, value)) return false;
  if(changed) changed.push(key);
  return true;
}
function getDraft(ctx, exec){
  const m = draftsMap();
  const k = keyFor(ctx, exec);
  const meta = draftMeta(k);
  // —— P0-6：工坊界面 / host 恢复可能在两次工具调用之间把草稿整份换掉 ——
  // 盘上的 rev 一旦与本半上次见到的不一致，就**以盘为准重载**，绝不拿过期前提去写。
  // （第二轮实测：LLM 基于旧草稿 patch，把用户刚在工坊里改好的 personality 静默清空了。）
  const diskRev = draftRevOnDisk(k);
  if(m.has(k) && diskRev !== null && meta.rev !== null && diskRev !== meta.rev){
    const latest = loadPersistedDraftSync(k);
    if(latest){
      m.set(k, normalizeCardShape(latest));
      meta.isNew = false; meta.recovered = false; meta.pendingFresh = null;
    }
  }
  if(diskRev !== null) meta.rev = diskRev;
  if(!m.has(k)){
    // fix #2：内存 miss 时先尝试从磁盘恢复，而非静默建空
    const restored = loadPersistedDraftSync(k);
    if(restored){
      m.set(k, normalizeCardShape(restored));   // B1：外部来源的卡可能缺字段，恢复时就补齐
      meta.isNew = false; meta.recovered = true; meta.pendingFresh = null;
    } else {
      m.set(k, makeEmptyCard());
      // 内存与磁盘都没有草稿 → 真·新会话：这条提示值得发（可能真丢过内容）
      meta.isNew = true; meta.recovered = false; meta.pendingFresh = "welcome";
    }
  }
  return m.get(k);
}
function setDraft(ctx, draft, exec){
  const m = draftsMap();
  const k = keyFor(ctx, exec);
  const meta = draftMeta(k);
  const prev = m.get(k);
  // 0.31.0（双源合并第 2 步）：保存自愈 —— 某一维已经有承载条目、且两份逐字一致时，把
  // `extensions.cc_world` 里那一维摘掉。这里是**所有工具写草稿的单点**，放这里就不用每个工具
  // 各记一次「这次要不要清」；`cc_world` 只剩「没有承载条目」的维度（skip 场景）。
  // 必须在下面的指纹比较**之前**：自愈是一种内容变化，应当落盘并推进 rev。
  pruneWorldMirror(draft.data);
  // N4（0.7.0）：**内容一字未变时不落盘、不递增 rev**。空改动（传了不生效的参数、同值覆盖、
  // 删 0 条条目…）原来也会把 rev 推进一格，于是持有旧 rev 的调用方会无辜失败一次
  // （第四轮实测：`changed: []` 让 rev 7 → 8）。modification_date 也要跟着不动，否则指纹永远不等。
  if(prev && cardFingerprint(prev) === cardFingerprint(draft)){
    // 但「内容没变」不代表 LLM 停手了：锁必须**续期**。updatedAt 是「还在创作」的心跳，
    // 不是「内容变了」的记号 —— 否则 LLM 连着几轮只讨论不改稿，锁会提前超时，
    // 用户又能趁它还在创作时载入别的卡。rev 优先用内存里记着的（上次自己写下的），
    // 再退盘上实际那个，绝不留 undefined（B1）。
    const idleRev = (typeof meta.rev === "number" && meta.rev > 0) ? meta.rev : (draftRevOnDisk(k) || 0);
    refreshDraftLock(k, draft, idleRev);
    return draft;
  }
  draft.data.modification_date = nowSec();
  m.set(k, draft);
  // pendingFresh 刻意不在这里清：新草稿提示由 tool() 包装在**调用之后**统一发，这里清掉就发不出来了。
  meta.isNew = false; meta.recovered = false;
  const rev = persistDraftSync(k, draft);
  if(typeof rev === "number"){
    meta.rev = rev;   // 自己写的这一次不算「外部修改」
    // 写盘成功后上锁 / 续期（0.11.0）：从这一刻起，用户侧对这份草稿的写入一律被拦，
    // 载入/导入只进只读预览 —— 直到 LLM 自己调 cc_release_draft 或锁超时。
    refreshDraftLock(k, draft, rev);
  }
  return draft;
}

// ——————————————————————————————————————————————————————————————
// 人物关系图谱（0.8.0）：分组文件 + 三维关系（方向 × 类型 × 强度）
//
// 与 lib/index.js **同构实现**（与 dataRoots / safeDraftFile 同模式）：同样的常量、同样的纯函数、
// 同样的落盘规则（写主根、读回退旧根）。tests/relations.test.mjs 会逐字比对两半渲染输出 ——
// 改这里必须同步改 lib/index.js，反之亦然。
//
// 「卡属于哪个组」记在库条目 meta.groupId（单一真源），分组文件里刻意**不存成员列表**。
// 关系只活在插件侧；要让分享出去的卡自包含，用 cc_render_relations 渲染进 description 的固定标记区。
// ——————————————————————————————————————————————————————————————
// 关系图谱常量（0.10.0 起由 lib/group-layer.js 提供，两半共用一份）—— 这里不再重复定义。


export { nowSec, decodeEscapedText, textArg, draftsMap, legacyDshHomeDir, dshHomeDir, dataRoots, draftDirs, draftDir, safeDraftFile, draftPath, findDraftPath, loadPersistedDraftSync, writeFileAtomicSync, writeFileAtomic, persistDraftSync, draftRevOnDisk, DRAFT_BACKUP_KEEP, draftBackupDir, backupBaseOf, backupStampOf, backupRowsOf, backupHasContent, backupDraftSync, originPath, readOriginSync, writeOriginSync, draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, refreshDraftLock, draftMeta, draftStatusFor, externalChangeNotice, freshNotice, cardFingerprint, recoveredNotice, keyFor, makeEmptyCard, normalizeCardShape, sanitizeJson, sameJsonValue, assignIfChanged, getDraft, setDraft };
