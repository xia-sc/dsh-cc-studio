/**
 * 宿主半的角色库域（0.36.0 第 2 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * 只管**库文件本身的读写**：`<主根>/cc-library/<id>.json`，一份 {id, meta, draft}。
 * 写只写主根、读依次回退旧根（升级后老用户的卡还在旧目录）。
 *
 * 交叉业务（`groupScope` / `libraryCardsFor` / 删除时降级孤儿节点 / 改名同步分组节点）
 * **仍在 lib/index.js**：它们同时要碰分组与草稿，搬进来会让本文件反向依赖上层。
 *
 * 指纹缓存（ORIGIN_FP_TTL_MS）是「未保存」判定的基线：库卡内容变了必须调
 * `invalidateLibraryFingerprint` 作废那一项 —— 端点不要直接摸内部 Map（0.36.0 搬迁时踩过：
 * 端点还在引用它，import 之后变 ReferenceError，cc_saveToLibrary 整个端点回 internal-error）。
 */


import { mkdir, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { nowSec, dataRoots, writeFileAtomic, draftContentFingerprint } from "./shared.js";

function libDirs(){ return dataRoots("cc-library"); }
function libDir(){ return libDirs()[0]; }
/** 库条目 id 的白名单 —— 与 lib/agent.js 的 `safeLibraryId` **逐字同构**（tests/library-id.test.mjs 钉住）。
 *  见那边的注释：id 直接进文件名，此前只做 String() 就能用 `"../cc-drafts/x"` 读到/删掉别的草稿槽。 */
function safeLibraryId(id){
  const s = String(id == null ? "" : id);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}
function invalidLibraryId(id){
  return Object.assign(new Error("无效的角色卡 id"), { code: "invalid-id", id: String(id == null ? "" : id).slice(0, 80) });
}
async function ensureLibDir(){
  const dir = libDir();
  await mkdir(dir, { recursive: true });
  return dir;
}
/** 读盘用：主根没有就回退旧根。返回 `{path, raw}`；两边都没有时抛最后一个错误（与原 readFile 语义一致）。 */
async function readLibraryRaw(id){
  const sid = safeLibraryId(id);
  if(!sid) throw invalidLibraryId(id);
  let lastErr = null;
  for(const dir of libDirs()){
    const p = join(dir, sid+".json");
    try{ return { path: p, raw: await readFile(p, "utf8") }; }
    catch(e){ lastErr = e; }
  }
  throw lastErr || new Error("找不到角色卡: " + String(id));
}
function makeLibraryEntryMeta(draft, existingMeta, id){
  const data = draft && draft.data ? draft.data : {};
  const now = nowSec();
  const loreCount = Array.isArray(data.character_book?.entries) ? data.character_book.entries.length : 0;
  const allTags = Array.isArray(data.tags) ? data.tags.map(String) : [];
  const tags = allTags.slice(0, 6);
  return {
    id: String(id),
    name: (data.name && String(data.name).trim()) || (existingMeta && existingMeta.name) || "未命名角色",
    loreCount,
    tags,
    tagsTotal: allTags.length,
    descriptionSnippet: String(data.description || "").slice(0,80),
    // 0.8.0 关系图谱：卡属于哪个分组（**单一真源** —— 分组文件里不存成员列表，避免双写漂移）。
    // 继承既有值，所以「改卡内容再保存」不会把卡踢出分组。
    groupId: (existingMeta && existingMeta.groupId) ? String(existingMeta.groupId) : null,
    createdAt: existingMeta && existingMeta.createdAt ? existingMeta.createdAt : now,
    updatedAt: now,
  };
}
/**
 * 卡库快照（0.10.0）：一次目录遍历 + 一次 parse，把 meta 与 draft **一起**留下。
 *
 * 以前 listLibraryEntries() 解析完整份卡 JSON 却只留 meta，于是「组体检」要对每张卡再读一遍盘
 * （N 张成员卡 = 2N 次读盘），而且拿不到 entries —— 卡组级检查（跨卡触发词冲突、五维漂移）根本做不了。
 * 现在读一次就够：listLibraryEntries() 只是它的投影，groupScope() 直接吃它。与预设半同构。
 */
async function readLibrarySnapshot(){
  await ensureLibDir();
  const seen = new Map();   // id → {id, meta, draft, dir}：先到先得，主根排在前 → 同名卡片主根优先
  for(const dir of libDirs()){
    let files=[];
    try{ files = await readdir(dir); }catch{ continue; }
    for(const f of files){
      if(!f.endsWith(".json")) continue;
      const id = f.replace(/\.json$/,"");
      if(seen.has(id)) continue;
      try{
        const raw = await readFile(join(dir, f), "utf8");
        const obj = JSON.parse(raw);
        if(obj && obj.meta && obj.id){
          // 兼容：meta.id 与文件名 id 一致
          seen.set(id, { id:id, meta:obj.meta, draft:obj.draft || null, dir:dir });
        } else if(obj && obj.draft){
          // 旧格式兜底：从 draft 重建 meta
          seen.set(id, { id:id, meta:makeLibraryEntryMeta(obj.draft, null, id), draft:obj.draft, dir:dir });
        }
      }catch{}
    }
  }
  const rows = [...seen.values()];
  rows.sort((a,b)=> ((b.meta.updatedAt||0)-(a.meta.updatedAt||0)));
  return rows;
}
/** 库条目 meta 列表（签名与排序语义未变，现在只是卡库快照的投影）。 */
async function listLibraryEntries(){
  const rows = await readLibrarySnapshot();
  return rows.map(r => r.meta);
}
async function saveLibraryEntry(draft, opts){
  const dir = await ensureLibDir();
  let id = opts && opts.id ? String(opts.id) : "";
  if(id && !safeLibraryId(id)) throw invalidLibraryId(id);
  let existing = null;
  if(id){
    // 已存在的那份可能在旧根（0.3.6 之前保存的），读过来只为继承 createdAt / 旧 name
    try{ existing = JSON.parse((await readLibraryRaw(id)).raw); }catch{}
  }
  if(!id){
    id = String(Date.now())+"-"+Math.random().toString(36).slice(2,6);
  }
  const meta = makeLibraryEntryMeta(draft, existing ? existing.meta : null, id);
  // 改名 = 单一事实来源：meta.name 与 draft.data.name 一起改（否则「列表名 / 导出名」两套，用户改名看不出效果）
  if(opts && typeof opts.name === "string" && opts.name.trim()){
    const n = String(opts.name).trim().slice(0,60);
    meta.name = n;
    draft.data.name = n;
  }
  const payload = { id, meta, draft };
  await writeFileAtomic(join(dir, safeLibraryId(id)+".json"), JSON.stringify(payload, null, 2));
  return { id, meta, draft, action: existing ? "updated" : "created" };
}
async function loadLibraryEntry(id){
  await ensureLibDir();
  const obj = JSON.parse((await readLibraryRaw(id)).raw);
  if(!obj || !obj.draft) throw new Error("文件格式错误");
  return obj;
}
/**
 * 「这份草稿对应的库卡」内容指纹（0.25.4）—— 给 `cc_getDraft` 的 `originFingerprint` 用。
 *
 * 客户端要回答的是「当前草稿和角色库里那张卡比，有没有未保存的改动」。它自己记的基线
 * （`savedFingerprint`）只活在内存里：**刷新页面 / 新开会话之后就是空的**，于是任何一次
 * 切卡都会被判成「未保存」（0.25.4 的用户反馈：新建会话 → 开工坊 → 切角色，必弹）。
 * 权威基线只能是宿主这边的库卡内容，所以由宿主算好一起回给客户端。
 * 4 秒 TTL 只是省掉「每轮心跳都读一次库卡文件」，保存成功后客户端自己会先建立基线。
 */
const ORIGIN_FP_TTL_MS = 4000;
const __CC_ORIGIN_FP_CACHE__ = new Map();   // id → { at, fp }
async function libraryContentFingerprint(id){
  const key = String(id);
  const now = Date.now();
  const hit = __CC_ORIGIN_FP_CACHE__.get(key);
  if(hit && (now - hit.at) < ORIGIN_FP_TTL_MS) return hit.fp;
  const entry = await loadLibraryEntry(key);
  const fp = draftContentFingerprint(entry.draft);
  __CC_ORIGIN_FP_CACHE__.set(key, { at: now, fp: fp });
  return fp;
}
/**
 * 库卡内容变了（保存 / 删除 / 改名）—— 把那一项的指纹缓存立刻作废。
 * 缓存是**本文件的内部实现**，端点不该直接摸那个 Map（0.36.0 搬迁时踩过：端点还在引用它，
 * import 之后变 ReferenceError，表现为 cc_saveToLibrary 整个端点回 internal-error）。
 */
function invalidateLibraryFingerprint(id){
  __CC_ORIGIN_FP_CACHE__.delete(String(id));
}
/** 0.8.0：组内成员卡的 id —— 由库条目 meta.groupId 派生（分组文件里刻意不存成员列表）。 */

export { libDirs, libDir, safeLibraryId, invalidLibraryId, ensureLibDir, readLibraryRaw, makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry, ORIGIN_FP_TTL_MS, libraryContentFingerprint, invalidateLibraryFingerprint };
