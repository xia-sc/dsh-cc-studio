// ——————————————————————————————————————————————————————————————
// 组级共享世界书（0.9.0）：一份 JSON 整组共用，成员卡里只留角色私有条目
//
// 为什么：群聊卡的世界设定（年表/势力/地理/力量/日常）在每张成员卡里**逐字重复**。实测一组
// 4 张卡共 20 条，其中 5 条是完全相同的同一份设定（约 4500 字符纯冗余），改一条要改 4 遍。
// CCv3 规范本身给了两个依据：① Lorebook 可以**单独导出** —— `{ spec: "lorebook_v3", data: Lorebook }`；
// ② `character_book` 是「角色专属」的那一本，规范明说它应当能与一个全局 lorebook **叠加**。
// 所以把共享设定提到组级独立文件，客户端里绑成全局/世界书即可，成员卡不必再存。
//
// 存储：<主根>/cc-books/<groupId>.json —— **一本书对一个分组**；文件本身就是可直接发布的
// lorebook_v3 JSON（拷出去别人就能用），插件自己的状态放 `data.extensions.cc`（规范允许）。
// 条目字段与卡内 `character_book.entries` **完全同构** —— 提升/回填都是零转换搬运。
//
// ⚠️ 0.9.1：这个文件是给**认 CCv3 的客户端**的，**SillyTavern 不认** —— ST 服务端
// `/api/worldinfo/import` 拿到文件第一件事就是 `if (!('entries' in worldContent)) throw`
// （用户实机：拖 `.lorebook.json` 进去 = `Error importing world info: … Bad Request`；
// 1.19.0 的客户端 `importWorldInfo()` 也只转 Novel / Agnai / Risu，整份 `world-info.js`
// 搜不到 `lorebook_v3`）。所以工坊导出页另给一枚「SillyTavern 世界书」：ST 原生形态
// `{entries:{…}}`，条目字段按 ST 自己的 `convertCharacterBook()` 映射 —— 两枚按钮各有读者，
// **别把其中一个说成「就是给客户端的通用格式」**（这正是 0.9.0 那轮写错边界的同一个毛病）。
// ——————————————————————————————————————————————————————————————
/** 读盘：主根没有就回退旧根（与角色库/分组同一套规则）。 */


import { mkdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { nowSec, dataRoots, writeFileAtomic } from "./shared.js";
// 共享书的文件名按分组 id 派生 —— 与分组/角色库同一套规范性校验（挡住路径穿越）。
import { safeGroupId, readGroupRaw, normalizeGroup } from "./groups.js";
// 条目去重与扫描是卡组层（两半共用）的纯函数：提升/回填必须与体检用同一把尺子。
import { contentKeyOf, scanSharedEntries } from "../group-layer.js";
// 成员卡从角色库快照取（一次读盘拿到全部 meta + draft，与 groupScope 同一入口）。
import { readLibrarySnapshot } from "./library.js";

const BOOK_SPEC = "lorebook_v3";
const BOOK_MAX_ENTRIES = 200;

function bookDirs(){ return dataRoots("cc-books"); }
function bookDir(){ return bookDirs()[0]; }
function bookPath(groupId){ return join(bookDir(), safeGroupId(groupId) + ".json"); }
async function ensureBookDir(){ try{ await mkdir(bookDir(), { recursive: true }); }catch{} }

/** 条目归一化：**只补缺、不裁剪** —— CCv3 要求应用把不认识的字段也原样保存（否则导入的书会被削掉）。 */
function makeBookEntry(e){
  const src = (e && typeof e === "object") ? e : {};
  const out = Object.assign({}, src);
  out.keys = Array.isArray(src.keys) ? src.keys.map(String) : [];
  out.content = String(src.content == null ? "" : src.content);
  out.enabled = src.enabled !== false;
  out.insertion_order = Number.isFinite(Number(src.insertion_order)) ? Number(src.insertion_order) : 0;
  out.constant = src.constant === true;
  out.use_regex = src.use_regex === true;
  if(typeof out.name !== "string") out.name = out.name == null ? "" : String(out.name);
  if(!out.extensions || typeof out.extensions !== "object" || Array.isArray(out.extensions)) out.extensions = {};
  return out;
}
/** 插件自己的状态挂在 data.extensions.cc（rev 与分组 id）—— 读取都走这里。 */
function bookCcOf(obj){
  const data = (obj && obj.data && typeof obj.data === "object") ? obj.data : {};
  const ext = (data.extensions && typeof data.extensions === "object") ? data.extensions : {};
  return (ext.cc && typeof ext.cc === "object") ? ext.cc : {};
}
function bookRevOf(obj){ const n = Number(bookCcOf(obj).rev); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; }
/** 结构兜底：缺字段补默认、条目逐条归一；`data` 之外的未知顶层字段也保留。 */
function normalizeBook(obj, groupId){
  const src = (obj && typeof obj === "object") ? obj : {};
  const raw = (src.data && typeof src.data === "object") ? src.data : (Array.isArray(src.entries) ? src : {});
  const cc = bookCcOf(src);
  const data = Object.assign({}, raw, {
    name: String(raw.name || "").slice(0, 80),
    description: String(raw.description || "").slice(0, 300),
    scan_depth: Math.max(1, Math.round(Number(raw.scan_depth) || 4)),
    token_budget: Math.max(100, Math.round(Number(raw.token_budget) || 2000)),
    recursive_scanning: raw.recursive_scanning === true,
    entries: (Array.isArray(raw.entries) ? raw.entries : []).slice(0, BOOK_MAX_ENTRIES).map(makeBookEntry),
  });
  const ext = Object.assign({}, (raw.extensions && typeof raw.extensions === "object") ? raw.extensions : {});
  ext.cc = Object.assign({}, (ext.cc && typeof ext.cc === "object") ? ext.cc : {}, {
    groupId: safeGroupId(groupId || cc.groupId),
    rev: Math.max(0, Math.round(Number(cc.rev) || 0)),
    updatedAt: Number(cc.updatedAt) || nowSec(),
  });
  data.extensions = ext;
  return Object.assign({}, src, { spec: BOOK_SPEC, data });
}
async function readBookRaw(groupId){
  const file = safeGroupId(groupId) + ".json";
  for(const dir of bookDirs()){
    try{
      const raw = await readFile(join(dir, file), "utf8");
      const obj = JSON.parse(raw);
      if(obj && typeof obj === "object") return { raw, obj };
    }catch{}
  }
  return null;
}
/** 写盘：rev 每次 +1（与 writeGroup 同一套乐观锁语义）。 */
async function writeBook(groupId, book, expectedBookRev){
  await ensureBookDir();
  const gid = safeGroupId(groupId);
  const prev = await readBookRaw(gid);
  const prevRev = prev ? bookRevOf(prev.obj) : 0;
  // 同 writeGroup：CAS 必须在**这次**读到的 rev 上做，不能端点读一次、这里再读一次
  if(expectedBookRev != null && prevRev !== expectedBookRev){
    throw Object.assign(new Error("共享世界书已被外部修改（期望 rev=" + expectedBookRev + "，实际 rev=" + prevRev + "）—— 先重新读取再改"),
      { code: "stale-rev", expectedRev: expectedBookRev, actualRev: prevRev });
  }
  const cur = normalizeBook(book, gid);
  cur.data.extensions.cc.rev = prevRev + 1;
  cur.data.extensions.cc.updatedAt = nowSec();
  await writeFileAtomic(bookPath(gid), JSON.stringify(cur, null, 2));
  return cur;
}
/** 删书：两个根里的同名副本都删（否则回退读会把刚删的书「复活」）。返回是否删到了。 */
async function deleteBook(groupId){
  const gid = safeGroupId(groupId);
  if(!gid) return false;
  let removed = 0;
  for(const dir of bookDirs()){
    try{ await unlink(join(dir, gid + ".json")); removed += 1; }
    catch(e){ if(e && e.code !== "ENOENT") throw e; }
  }
  return removed > 0;
}
/**
 * 内容签名：见 lib/group-layer.js 的 `contentKeyOf()`（只用来筛，动手前一律再逐字比对内容 ——
 * 哈希碰撞绝不能变成删数据）。
 */
/** 成员卡的**完整**条目（去重要比内容，摘要不够）—— 0.10.0 起吃卡库快照，不再逐卡重复读盘。 */
async function bookCardsFor(ids){
  const rows = await readLibrarySnapshot();
  const byId = new Map(rows.map(r => [String(r.id), r]));
  const out = [];
  for(const id of (Array.isArray(ids) ? ids : [])){
    const row = byId.get(String(id));
    if(!row) continue;   // 卡不在库里：原实现是 readLibraryRaw 抛错→跳过，语义一致
    const d = (row.draft && row.draft.data) ? row.draft.data : {};
    const entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
    out.push({
      id: String(id),
      name: String(d.name || (row.meta && row.meta.name) || ""),
      entries: entries.map(makeBookEntry),
    });
  }
  return out;
}
/**
 * 跨成员卡找「同一份设定」（纯函数）：按内容签名分组，出现在 **≥2 张卡**里的才算候选。
 * 只报候选、不下结论 —— 同内容不同名、同名不同内容都如实标注，交给用户/模型拍板。
 */
/**
 * 新建共享书的默认名：`<组名>·共享设定`（拿不到组名才退回「共享设定」）。
 * 第二轮报告 4.2：同一个人的多个组各建一本、全叫「共享设定」，导出成文件后根本分不清是哪一组。
 * 两半同构（`tests/shared-book.test.mjs` 直接比对），改这里记得同步 `lib/agent.js`。
 */
function defaultBookName(groupName){
  const n = String(groupName == null ? "" : groupName).trim();
  return n ? n + "·共享设定" : "共享设定";
}
/** 新建一本空共享书（名字优先用调用方给的，否则 `<组名>·共享设定`）。两半同构。 */
async function newBookFor(gid, explicitName){
  const want = String(explicitName == null ? "" : explicitName).trim();
  if(want) return normalizeBook({ data: { name: want } }, gid);
  let gname = "";
  try{ const gf = await readGroupRaw(gid); if(gf) gname = normalizeGroup(gf.obj).name; }catch{}
  return normalizeBook({ data: { name: defaultBookName(gname) } }, gid);
}
/**
 * 跨卡重复扫描：见 lib/group-layer.js 的 `scanSharedEntries()`（0.10.0 起两半共用一份实现）。
 * 签名只用来筛，判等一律再逐字比对内容 —— 哈希碰撞绝不能变成搬错数据。
 */
/** 把共享书的条目合并进一张卡的条目表（同内容已存在则跳过）—— 给不支持全局世界书的客户端兜底。 */
function mergeBookEntries(bookEntries, cardEntries){
  const have = new Set((Array.isArray(cardEntries) ? cardEntries : []).map(contentKeyOf));
  const added = [];
  (Array.isArray(bookEntries) ? bookEntries : []).forEach(e => {
    const sig = contentKeyOf(e);
    if(have.has(sig)) return;
    have.add(sig);
    added.push(makeBookEntry(e));
  });
  return { entries: (Array.isArray(cardEntries) ? cardEntries : []).map(makeBookEntry).concat(added), added };
}
/**
 * 提升（纯函数）：把指定签名的条目写进共享书，并从**每一张**出现过它的成员卡里删掉。
 * 只删内容逐字相同（折叠空白后相同）的那几条 —— 签名只用来筛，动手前再比对内容。
 */
function applyBookPromotion(cards, bookEntries, signatures){
  const want = new Set((Array.isArray(signatures) ? signatures : []).map(String));
  const book = (Array.isArray(bookEntries) ? bookEntries : []).map(makeBookEntry);
  const have = new Set(book.map(contentKeyOf));
  const promoted = [];
  const nextCards = (Array.isArray(cards) ? cards : []).map(c => {
    const kept = [];
    let removed = 0, removedChars = 0;
    (Array.isArray(c.entries) ? c.entries : []).forEach(e => {
      const sig = contentKeyOf(e);
      if(want.has(sig)){
        if(!have.has(sig)){ have.add(sig); book.push(makeBookEntry(e)); promoted.push(sig); }
        removed += 1;
        removedChars += String(e.content == null ? "" : e.content).length;
        return;
      }
      kept.push(makeBookEntry(e));
    });
    return { id: c.id, name: c.name, entries: kept, removed, removedChars };
  });
  return { bookEntries: book, cards: nextCards, promoted,
    removedTotal: nextCards.reduce((n, c) => n + c.removed, 0),
    savedChars: nextCards.reduce((n, c) => n + c.removedChars, 0) };
}

export { BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry, bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor, defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion };
