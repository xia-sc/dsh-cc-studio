/**
 * 宿主半的草稿域（0.36.0 第 2 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * 一个草稿槽在盘上其实是**三个文件**，都从 safeDraftFile(key) 派生：
 *   · `<safe>.json`        —— 草稿本体 + rev（跨进程唯一真相）；
 *   · `<safe>.origin.json` —— 「这份草稿从哪张库卡载入的」sidecar（刷新页面会丢内存里的 id，只能落盘）；
 *   · `<safe>.lock.json`   —— LLM 创作锁（30 分钟无写入失效）。
 * 另有 `backups/`：覆盖型动作前的快照，保留最近 DRAFT_BACKUP_KEEP 份。
 *
 * ⚠️ 这些路径与工具半（`lib/agent-runtime.js`）**逐字同构**：同一个会话 key 两边必须算出同一个文件，
 * 否则「LLM 锁了、宿主看不见」（`tests/data-root.test.mjs` 用逐字表达式钉住）。搬动时不要「顺手优化」。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { nowSec, dataRoots, writeFileAtomicSync, cardFingerprint } from "./shared.js";
import { normalizeLock, lockSummary, lockBlocksDraftWrite } from "../draft-lock.js";
import { pruneWorldMirror } from "../group-layer.js";

function makeDefaultDraft(){
  return {
    spec:"chara_card_v3", spec_version:"3.0",
    data:{
      name:"", nickname:"", tags:[], creator:"", character_version:"0.1",
      description:"", personality:"", scenario:"",
      system_prompt:"", post_history_instructions:"",
      first_mes:"", alternate_greetings:[], group_only_greetings:[],
      mes_example:"", creator_notes:"", creator_notes_multilingual:{}, source:[], assets:[{type:"icon", uri:"ccdefault:", name:"main", ext:"png"}],
      creation_date: nowSec(), modification_date: nowSec(),
      character_book:{ name:"", description:"", scan_depth:4, token_budget:2400, recursive_scanning:false, extensions:{}, entries:[] }
    }
  };
}
/**
 * 草稿形状规范化（0.7.1，B1，与 lib/agent.js 同构）。
 *
 * DSH 对工具/远端返回值做 lossless-JSON 校验：**任何嵌套 `undefined` 都会让整次调用报错**。
 * 外部导入的卡（PNG / CHARX）或早期版本写下的草稿可能缺 `spec_version` / `creation_date` 这类字段，
 * 前端直接读它就会渲染出 `undefined`、导出的卡也缺字段。所以读盘恢复时按空卡模板补齐缺失键：
 * 只补 `undefined`，不覆盖已有值、不改类型（类型问题交给校验报）。
 */
function normalizeCardShape(draft){
  const tpl = makeDefaultDraft();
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
if(!globalThis.__CC_DRAFTS__) globalThis.__CC_DRAFTS__ = new Map();

// —— 草稿持久化（fix #2）：<主根>/cc-drafts/<session>.json，变更即落盘，重启后按会话 id 恢复 ——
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
// —— 草稿的「来源 id」sidecar（0.5.0，与 lib/agent.js 同构）——
// 记「这份草稿是从哪张已存卡载入的」，让「载入 → 改 → 保存」更新原卡而不是新建一张同名重复卡。
// 浏览器侧刷新页面会丢掉内存里的 currentLibraryId，所以这份关联必须落盘；存 sidecar 而不是塞进
// draft.extensions，是因为后者会跟着导出进用户的卡里。
function originFilePath(key){ return join(draftDir(), safeDraftFile(key).replace(/\.json$/, ".origin.json")); }
function readDraftOrigin(key){
  try{
    const p = originFilePath(key);
    if(!existsSync(p)) return null;
    const obj = JSON.parse(readFileSync(p, "utf8"));
    if(obj && typeof obj.libraryId === "string" && obj.libraryId) return obj;
  }catch{}
  return null;
}
function writeDraftOrigin(key, libraryId, name){
  try{
    if(!libraryId){ try{ unlinkSync(originFilePath(key)); }catch{} return; }
    mkdirSync(draftDir(), { recursive: true });
    writeFileSync(originFilePath(key), JSON.stringify({ key: String(key), libraryId: String(libraryId), name: String(name||""), savedAt: nowSec() }, null, 2), "utf8");
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft origin failed:", (e && e.message) || e); }catch{} }
}
// —— 草稿锁的 IO（0.11.0，与 lib/agent.js 同构）——
// 锁文件 = <主根>/cc-drafts/<safe 去掉 .json>.lock.json（与 .origin.json 同模式；锁**不写进草稿 JSON**，
// 用户只读/LLM 交还不重写草稿，草稿的 rev 仍然只反映内容变化）。
// 路径规则与工具半必须逐字同构：同一个会话 key 两边必须算出同一个锁文件，否则 LLM 锁一把、用户写另一把。
//   · 写只写主根（dataRoots()[0]）；
//   · 读回退旧根（升级后 LLM 写在旧根目录的锁仍然有效）；
//   · 清两个根都删（否则回退读会把刚交还的锁「复活」—— 与 deleteLibraryEntry 同一教训）。
function draftLockPath(key){ return join(draftDir(), safeDraftFile(key).replace(/\.json$/, ".lock.json")); }
function readDraftLockSync(key){
  const file = safeDraftFile(key).replace(/\.json$/, ".lock.json");
  for(const dir of draftDirs()){
    const p = join(dir, file);
    try{
      if(!existsSync(p)) continue;
      // 与工具半逐字同构：主根有锁就只认主根那份；坏文件/key 不符 → null（= 无锁，降级方向必须是放行）
      return normalizeLock(JSON.parse(readFileSync(p, "utf8")), String(key));
    }catch{}
  }
  return null;
}
function writeDraftLockSync(key, lock){
  try{
    mkdirSync(draftDir(), { recursive: true });
    writeFileSync(draftLockPath(key), JSON.stringify(lock, null, 2), "utf8");
    return true;
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft lock failed:", (e && e.message) || e); }catch{} return false; }
}
function clearDraftLockSync(key){
  const file = safeDraftFile(key).replace(/\.json$/, ".lock.json");
  let removed = 0;
  for(const dir of draftDirs()){
    try{ unlinkSync(join(dir, file)); removed += 1; }catch{}
  }
  return removed > 0;
}
/** 给界面/返回值用的锁摘要：无锁显式 null（B1：不能漏成 undefined）。 */
function draftLockSummaryFor(key){ return lockSummary(readDraftLockSync(key), nowSec()); }
/**
 * 「用户侧现在能不能写这把草稿槽」的唯一入口：锁 active 且没带 force 时给出拦截信息，
 * 否则返回 null。判定委托 lib/draft-lock.js 的 lockBlocksDraftWrite（无锁/超时/force 都放行）。
 * `action` 只用来拼中文提示（「载入」「导入」「本次修改」…）。
 */
function draftLockBlockFor(key, args, action){
  const lock = readDraftLockSync(key);
  const verdict = lockBlocksDraftWrite(lock, nowSec(), args && args.force === true);
  if(!verdict.blocked) return null;
  const summary = lockSummary(lock, nowSec());
  const who = (summary && summary.cardName) ? ("「" + summary.cardName + "」") : "这张卡";
  const ageMin = Math.max(1, Math.round(((summary && summary.ageSec) || 0) / 60));
  return {
    lock: summary,
    message: "LLM 正在创作" + who + "（最后写入约 " + ageMin + " 分钟前），" + (action || "本次修改") +
      "未写入：工坊对这张草稿只读。等 LLM 创作完成、调用 cc_release_draft 释放草稿锁后再试；" +
      "若确认放弃它这一轮的草稿，可带 force:true 直接覆盖。",
  };
}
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
function persistDraftSync(key, draft){
  try{
    mkdirSync(draftDir(), { recursive: true });
    // revision（0.6.0，P0-6）：与 lib/agent.js 同构 —— 工具半与宿主半各写各的文件、各持各的内存，
    // **只有草稿文件里的 rev 是共同真相**。工坊这边每写一次盘就 +1，工具侧下次调用读到新 rev 就知道
    // 「草稿被外部换过了」，从而重载而不是拿过期前提去写（否则会静默覆盖用户在工坊里的修改）。
    let rev = 1;
    try{
      const prev = JSON.parse(readFileSync(draftPath(key), "utf8"));
      if(prev && typeof prev.rev === "number" && prev.rev > 0) rev = prev.rev + 1;
    }catch{}
    writeFileAtomicSync(draftPath(key), JSON.stringify({ key: String(key), updatedAt: nowSec(), rev, draft }, null, 2));
    return rev;
  }catch(e){ try{ console.error("[dsh-cc-studio] persist draft failed:", (e && e.message) || e); }catch{} return null; }
}
function draftMeta(key){
  const k = key || "default";
  if(!globalThis.__CC_DRAFT_META__.has(k)) globalThis.__CC_DRAFT_META__.set(k, { isNew: false, recovered: false, newReason: null });
  return globalThis.__CC_DRAFT_META__.get(k);
}
function draftStatusFor(key, draft){
  const m = draftMeta(key);
  // B1（0.7.1）：缺 `creation_date` 的外部导入卡不能再漏出 `undefined`（工具侧会因此整次调用失败，
  // 前端也会把 undefined 渲染成字面量）。
  // 0.11.0：把锁摘要塞进 draftStatus —— 前端只认这一条路径（cc_getDraft 不另开顶层 lock 字段），
  // 无锁时显式 null（不是「省略字段」），否则客户端要分 undefined / null 两种没锁。
  // 0.29.5（审计 P1）：补 `rev` —— 客户端的体检报告 key 是「卡 id#rev」，靠它判断「这张卡改过了、
  // 旧的体检结论作废」。宿主此前不返回 rev，key 恒为 `id#0`，于是模型用 cc_* 改完草稿后总览
  // 还挂在改之前的「3 个必须修」上（N4 保证同内容不涨 rev，所以这里不会因轮询而抖动）。
  return { isNew: !!m.isNew, recovered: !!m.recovered, creation_date: (draft && draft.data && draft.data.creation_date !== undefined) ? draft.data.creation_date : null,
    key: String(key), rev: draftRevOnDisk(key), lock: draftLockSummaryFor(key) };
}
/**
 * 解析「这次调用读写哪把草稿槽」，并把来源一并带出来（诊断用）。
 *
 * 槽 key 的不变量：**同一会话里，Tools 与浏览器必须算出同一个 key**。
 * Tools 侧（lib/agent.js 的 keyFor）拿的是 `exec.agent.session.id`；浏览器侧要么把会话 id
 * 明确传过来，要么这里回退到 `agents.currentInitiator()` —— 但 RPC 是 HTTP 处理函数，
 * 没有 agent 上下文，currentInitiator() 恒为空，于是旧逻辑回退到 "default"。
 * 结果就是 issue #5：模型写 `session-<id>`、前端读 `default`，两槽并存、互相"看不见"。
 * 所以这里做两件事：① 把前端可能误传的会话快照对象认出来；② 回传 source 让上层能把
 * 「这次是回退到 default 了」这件事报给前端，而不是静默建一个空槽。
 */
function draftKeyPartsFrom(ctx, args){
  const raw = args ? args.sessionId : null;
  if(typeof raw === "string" && raw) return { key: raw, source: "arg" };
  // 前端历史上可能把整个会话快照对象传进来（SessionSnapshot 的 id 在 .sessionId 上）。
  // 旧逻辑 `typeof args.sessionId==="string"` 直接把它当「没传」丢弃 → 回退 default 槽；
  // 若改成 String(object) 又会得到 "[object Object]" 这把假 key。两种都不对，认它的 .sessionId。
  if(raw && typeof raw === "object" && typeof raw.sessionId === "string" && raw.sessionId)
    return { key: raw.sessionId, source: "arg-snapshot" };
  try{
    const agents = ctx.get("agents");
    const ag = agents && agents.currentInitiator && agents.currentInitiator();
    if(ag){
      if(ag.session && ag.session.id) return { key: String(ag.session.id), source: "initiator" };
      if(ag.id) return { key: String(ag.id), source: "initiator" };
      if(ag.sessionId) return { key: String(ag.sessionId), source: "initiator" };
    }
  }catch{}
  return { key: "default", source: "fallback" };
}
function draftKeyFrom(ctx, args){ return draftKeyPartsFrom(ctx, args).key; }
/**
 * 草稿「有没有内容」的判定（不追求 validateCard 那么严：迁移是自家两个槽之间搬东西，
 * name 为空但 lore 写满了的草稿也算有内容，不能因此拒绝迁移）。
 */
function draftContentSummary(draft){
  const d = (draft && draft.data && typeof draft.data === "object") ? draft.data : {};
  const entries = (d.character_book && Array.isArray(d.character_book.entries)) ? d.character_book.entries.length : 0;
  let filled = 0;
  ["name","description","personality","scenario","system_prompt","post_history_instructions","first_mes","mes_example","creator_notes"].forEach(function(k){
    if(String(d[k]==null ? "" : d[k]).trim()) filled += 1;
  });
  if(Array.isArray(d.alternate_greetings) && d.alternate_greetings.length) filled += 1;
  if(entries) filled += 1;
  return { name: String(d.name==null ? "" : d.name), entries: entries, filled: filled };
}
// —— 覆盖型动作前的草稿备份（0.11.0）——
// 为什么备份不放进草稿锁的判定层：锁保护的是「LLM 正在写的这一轮」，而备份保护的是
// 「用户/LLM 谁覆盖谁都别丢内容」—— 载入 B 卡、导入、force 覆盖都会整份替换同一把槽的草稿。
// 备份放在 <draftDir>/backups/ 子目录：listDraftSlotsOnDisk 只扫顶层，不会把备份误当成草稿槽。
// 文件名 `<safe 去 .json>-<毫秒时间戳>.json`；同一把槽最多留 20 份，空壳与「和最近一份内容相同」不备份
// （否则每次载入同一张卡都白写一份，备份目录很快就全是重复内容）。
const DRAFT_BACKUP_KEEP = 20;
function draftBackupDir(){ return join(draftDir(), "backups"); }
/** 盘上草稿当前的 rev（备份里记一份，方便知道备份对应哪个版本）；没有文件 → 0。 */
function draftRevOnDisk(key){
  try{
    const p = findDraftPath(key);
    if(!p) return 0;
    const obj = JSON.parse(readFileSync(p, "utf8"));
    const rev = Number(obj && obj.rev);
    return Number.isFinite(rev) && rev > 0 ? Math.round(rev) : 0;
  }catch{ return 0; }
}
/** 同槽备份文件名（不含目录）→ 时间戳；不是这把槽的备份返回 null。 */
function draftBackupStamp(file, base){
  const prefix = base + "-";
  if(String(file).indexOf(prefix) !== 0) return null;
  const tail = String(file).slice(prefix.length);
  if(!/^\d+\.json$/.test(tail)) return null;
  return Number(tail.slice(0, -5));
}
/** 最近一份同槽备份的内容对象（解析失败当作没有）；没有备份返回 null。 */
function latestDraftBackup(base){
  const dir = draftBackupDir();
  let names = [];
  try{ names = readdirSync(dir); }catch{ return null; }
  let latest = null;
  for(const f of names){
    const ts = draftBackupStamp(f, base);
    if(ts === null) continue;
    if(latest === null || ts > latest.ts) latest = { file: String(f), ts };
  }
  if(!latest) return null;
  try{ return JSON.parse(readFileSync(join(dir, latest.file), "utf8")); }catch{ return null; }
}
/** 同槽备份只留最近 20 份（超过的按时间从旧到新删）。失败不抛。 */
function pruneDraftBackups(base){
  const dir = draftBackupDir();
  let names = [];
  try{ names = readdirSync(dir); }catch{ return; }
  const rows = [];
  for(const f of names){
    const ts = draftBackupStamp(f, base);
    if(ts === null) continue;
    rows.push({ file: String(f), ts });
  }
  rows.sort(function(a, b){ return b.ts - a.ts; });
  for(let i = DRAFT_BACKUP_KEEP; i < rows.length; i++){
    try{ unlinkSync(join(dir, rows[i].file)); }catch{}
  }
}
/**
 * 覆盖前把当前草稿留一份到 <draftDir>/backups/。返回 `{file, path, at}`；没备份返回 null。
 * 不备份的三种情况：① 当前是空壳（盖掉也没损失，别制造噪音）；② 与最近一份备份内容指纹相同
 * （cardFingerprint 忽略 modification_date，同内容重复载入不会叠出十几份）；③ 写失败（吞掉，
 * 备份只是保险丝，绝不能因为备份写不进去而让用户连编辑都做不了）。
 */
function backupDraftSync(key, reason){
  const k = key || "default";
  try{
    const draft = globalThis.__CC_DRAFTS__.has(k) ? globalThis.__CC_DRAFTS__.get(k) : loadPersistedDraftSync(k);
    if(!draft || typeof draft !== "object") return null;
    if(draftContentSummary(draft).filled === 0) return null;
    const base = safeDraftFile(k).replace(/\.json$/, "");
    const prev = latestDraftBackup(base);
    if(prev && prev.draft && typeof prev.draft === "object" && cardFingerprint(prev.draft) === cardFingerprint(draft)) return null;
    const dir = draftBackupDir();
    mkdirSync(dir, { recursive: true });
    // 时间戳用毫秒：同一秒内连续两次覆盖（脚本/测试）不会互相盖掉同一份文件名
    const atMs = Date.now();
    const file = base + "-" + atMs + ".json";
    const path = join(dir, file);
    writeFileSync(path, JSON.stringify({ key: k, updatedAt: nowSec(), rev: draftRevOnDisk(k), reason: String(reason || ""), draft }, null, 2), "utf8");
    pruneDraftBackups(base);
    return { file: file, path: path, at: Math.floor(atMs / 1000) };
  }catch(e){
    try{ console.error("[dsh-cc-studio] backup draft failed:", (e && e.message) || e); }catch{}
    return null;
  }
}
/**
 * 盘上还有哪些草稿槽（按写入时间倒序）。只用于「当前槽是空壳」时的救回提示 ——
 * 这是 issue #5 里用户唯一能自救的入口：内容没丢，只是被写进了另一把 key。
 * 两个根都扫：主根优先，同一把槽只报一次（主根那份解析失败时才让旧根补位）。
 */
function listDraftSlotsOnDisk(){
  const out = [];
  const seen = new Set();
  for(const dir of draftDirs()){
    let names = [];
    try{ names = readdirSync(dir); }catch{ continue; }
    for(const f of names){
      if(!/\.json$/i.test(String(f))) continue;
      if(seen.has(String(f))) continue;
      let obj = null;
      try{ obj = JSON.parse(readFileSync(join(dir, String(f)), "utf8")); }catch{ continue; }
      const d = obj && obj.draft;
      if(!d || typeof d !== "object" || d.spec !== "chara_card_v3" || !d.data || typeof d.data !== "object") continue;
      const key = obj.key == null ? null : String(obj.key);
      if(!key) continue;
      seen.add(String(f));
      const sum = draftContentSummary(d);
      out.push({ key: key, updatedAt: Number(obj.updatedAt) || 0, name: sum.name, entries: sum.entries, hasContent: sum.filled > 0 });
    }
  }
  out.sort(function(a,b){ return b.updatedAt - a.updatedAt; });
  return out;
}
/**
 * 草稿槽迁移的纯决策函数（便于单测）。
 * @returns {ok:true, draft, summary} 或 {ok:false, code, message, details}
 */
function migrateDraftDecision(source, target, overwrite){
  if(!source || typeof source!=="object" || source.spec!=="chara_card_v3" || !source.data || typeof source.data!=="object")
    return { ok:false, code:"empty-source", message:"源槽没有草稿" };
  const srcSum = draftContentSummary(source);
  if(srcSum.filled === 0) return { ok:false, code:"empty-source", message:"源槽草稿是空壳，无需迁移" };
  const tgtSum = target ? draftContentSummary(target) : null;
  // 绝不静默覆盖：目标槽已有内容时必须显式 overwrite
  if(!overwrite && tgtSum && tgtSum.filled > 0)
    return { ok:false, code:"target-not-empty", message:"目标槽已有内容，需 overwrite: true", details:{ target: tgtSum } };
  return { ok:true, draft: JSON.parse(JSON.stringify(source)), summary: srcSum };
}
function getDraftFor(key){
  const k = key || "default";
  if(!globalThis.__CC_DRAFTS__.has(k)){
    // fix #2：内存 miss 时先尝试从磁盘恢复，而非静默建空
    const restored = loadPersistedDraftSync(k);
    if(restored){
      globalThis.__CC_DRAFTS__.set(k, normalizeCardShape(restored));   // B1：补齐外部导入卡缺失的字段
      const m = draftMeta(k); m.isNew = false; m.recovered = true; m.newReason = null;
    } else {
      globalThis.__CC_DRAFTS__.set(k, makeDefaultDraft());
      const m = draftMeta(k); m.isNew = true; m.recovered = false; m.newReason = "welcome";
    }
  }
  return globalThis.__CC_DRAFTS__.get(k);
}
function setDraftFor(key, draft){
  const k = key || "default";
  // 0.32.1（第 2 步收口）：保存自愈的**真正单点**。以前只挂在 `cc_setDraft` / `cc_saveToLibrary` /
  // `cc_patchDraft` 三个端点上，而槽迁移 / 载入库卡 / PNG·JSON·CHARX 导入 / 分组描述回写
  // 这五条路径都**直接调本函数**，于是「导入一张旧卡」不会迁移，卡里继续保持着两份。
  // 它与预设半的 `setDraft`（工具写草稿的单点）构成两半对称，别再往端点里加。
  pruneWorldMirror(draft.data);
  const prev = globalThis.__CC_DRAFTS__.get(k);
  // N4（0.7.0，与 lib/agent.js 同构）：内容一字未变时不写盘、不递增 rev。工坊侧每次编辑都调
  // cc_setDraft，同值覆盖（失焦、重复输入、只动了别的槽）不该白耗一个版本号 —— 否则模型手上的
  // rev 前提会被「其实没发生的变化」打掉一次，而它只能看到一句「草稿已被外部修改」。
  if(prev && cardFingerprint(prev) === cardFingerprint(draft)) return draft;
  draft.data.modification_date = nowSec();
  globalThis.__CC_DRAFTS__.set(k, draft);
  const m = draftMeta(k); m.isNew = false; m.recovered = false; m.newReason = null;
  persistDraftSync(k, draft);
  return draft;
}

export { makeDefaultDraft, normalizeCardShape, draftDirs, draftDir, safeDraftFile, draftPath, originFilePath, readDraftOrigin, writeDraftOrigin, draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, draftLockBlockFor, findDraftPath, loadPersistedDraftSync, persistDraftSync, draftMeta, draftStatusFor, draftKeyPartsFrom, draftKeyFrom, draftContentSummary, DRAFT_BACKUP_KEEP, draftBackupDir, draftRevOnDisk, draftBackupStamp, latestDraftBackup, pruneDraftBackups, backupDraftSync, listDraftSlotsOnDisk, migrateDraftDecision, getDraftFor, setDraftFor };
