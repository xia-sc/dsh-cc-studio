/**
 * 宿主半的交叉业务层（0.36.0 第 3 批，MODULARIZATION M1）。
 *
 * 库 / 分组 / 草稿**三块同时**被用到的操作放这里。它们搬进任何单个域模块都会让那个模块
 * 反向依赖上层，所以单独成层：
 *   · `groupScope`        —— 作用域 = 库快照 + 草稿 origin + 组文件（一次读盘拿到三者）；
 *   · `libraryCardsFor`  —— 按 id 从库快照取卡，供组体检与共享书用；
 *   · `deleteLibraryEntry` / `renameLibraryEntry` —— 删卡要把组里指向它的节点降级为孤儿（**不删边**），
 *     改名要同步组内节点名（单一事实来源：meta.name 与 data.name 一起改）；
 *   · `assignCardToGroup` / `orphanCardNodes` / `syncCardNodeName` —— 归属与节点的连带维护。
 *
 * 依赖方向：本层 → { drafts, library, groups, books } → shared。**不许反向**。
 */
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import { nowSec, writeFileAtomic } from "./shared.js";
import { readDraftOrigin } from "./drafts.js";
import { ensureLibDir, invalidLibraryId, libDirs, listLibraryEntries, readLibraryRaw,
  readLibrarySnapshot, safeLibraryId } from "./library.js";
import { safeGroupId, readGroupRaw, listGroups, writeGroup, normalizeGroup,
  estimateTokensLite } from "./groups.js";
import { bookRevOf, normalizeBook, readBookRaw } from "./books.js";
import { assembleScope, groupMetrics } from "../group-layer.js";

/** 0.8.0：组内成员卡的 id —— 由库条目 meta.groupId 派生（分组文件里刻意不存成员列表）。 */
async function groupMemberIds(groupId){
  const gid = safeGroupId(groupId);
  const entries = await listLibraryEntries();
  return entries.filter(e => String(e.groupId || "") === gid).map(e => e.id);
}
/**
 * 卡组作用域（0.10.0，与预设半同构）—— 取「哪个组、组里有哪些卡、这个组的书是什么」的**唯一入口**。
 *
 * 宿主半的来源卡来自 args.cardId 或草稿 sidecar（sessionId 对应的 origin.json）；纯组装在
 * lib/group-layer.js（两半共用一份），所以界面看到的组与模型看到的组形状只有一种。
 * 拿不到来源卡 / 没进组 / 组不存在 / 组还没建书 → 返回 ok:false 的空作用域（调用方无需自己判空）。
 */
async function groupScope(input){
  const opt = input || {};
  // 已经读过快照就传进来（opt.snapshot）—— 一次调用里只读一遍盘，也让「只读一次」可被测试钉住
  const snap = opt.snapshot ? opt.snapshot : await readLibrarySnapshot();
  const byId = new Map(snap.map(x => [String(x.id), x]));
  let cardId = opt.cardId ? String(opt.cardId) : "";
  if(!cardId && opt.sessionKey){
    const origin = readDraftOrigin(String(opt.sessionKey));
    cardId = (origin && origin.libraryId) ? String(origin.libraryId) : "";
  }
  const mine = cardId ? (byId.get(cardId) || null) : null;
  const explicit = opt.groupId ? safeGroupId(opt.groupId) : "";
  const groupId = explicit || ((mine && mine.meta.groupId) ? String(mine.meta.groupId) : "");
  const base = { cardId: cardId, include: opt.include, maxCards: opt.maxCards, missing: (cardId && !mine) ? [cardId] : [] };
  if(!groupId) return assembleScope(Object.assign({ groupId: "" }, base));
  // ⚠️ 组文件缺失时**不提前返回**（与预设半同构）：成员与共享书照样读出来，只是 group 为 null / ok:false ——
  // 「组没了但书还在」的历史数据，界面上仍应看得到那本书。
  const found = await readGroupRaw(groupId);
  const cards = snap.filter(x => String(x.meta.groupId || "") === groupId);
  const bf = await readBookRaw(groupId);
  const book = bf ? normalizeBook(bf.obj, groupId) : null;
  return assembleScope(Object.assign({
    groupId: groupId, group: found ? normalizeGroup(found.obj) : null, cards: cards, book: book,
    bookRev: book ? bookRevOf(book) : 0,
  }, base));
}
/**
 * 由卡组作用域算一次分段统计（0.10.0）：体检类检查的数字来源，子类不再各自 for 循环求和。
 * 与预设半同构（那边是 groupScope + groupMetrics 的组合调用）。
 */
function metricsForGroup(scope){
  return groupMetrics({ cardId: scope && scope.cardId, card: [],
    members: (scope && scope.members) || [], book: (scope && scope.book) ? scope.book.entries : [] });
}
/**
 * 按名字找组（建组/改名时查重）：trim 后精确比对；带 exceptId 时排除自己（给自己改名不算撞车）。
 * 两半同构 —— 界面和模型必须落到同一条规则上，否则会出现「模型建不了同名组、界面却建了两个」。
 */
function findGroupByName(groups, name, exceptId){
  const want = String(name || "").trim();
  if(!want) return null;
  const eid = exceptId ? safeGroupId(exceptId) : "";
  return (Array.isArray(groups) ? groups : []).find(g => g.id !== eid && String(g.name || "").trim() === want) || null;
}
/**
 * 把一张已存卡放进分组（groupId 传空 = 移出）。与 lib/agent.js **逐字同构** —— 界面与模型必须落到
 * 同一套行为上（否则会出现「模型放进去能复活旧节点、界面放进去却新建一个同名节点」这种分叉）。
 * 入组时若组里还没有它的节点就自动补一个；卡曾因被删而降级的同名 orphan 节点会被**复活**（保住旧关系）。
 * 移出**不删节点、不删关系**：那是用户建过的资产，挪回来时关系还在。
 */
async function assignCardToGroup(cardId, groupId){
  const cid = String(cardId || "");
  if(!cid) throw new Error("需要 cardId");
  const entries = await listLibraryEntries();
  const mine = entries.find(e => e.id === cid);
  if(!mine) throw Object.assign(new Error("找不到角色卡: " + cid), { code: "ENOENT" });
  const gid = (groupId === null || groupId === undefined || groupId === "") ? "" : safeGroupId(groupId);
  if(!gid){
    await patchLibraryMeta(cid, { groupId: null });
    return { cardId: cid, cardName: mine.name, previousGroupId: (mine.groupId ? String(mine.groupId) : null), groupId: null, nodeId: null, revived: false };
  }
  const found = await readGroupRaw(gid);
  if(!found) throw Object.assign(new Error("分组不存在: " + gid), { code: "not-found" });
  const g = normalizeGroup(found.obj);
  let node = g.nodes.find(n => n.kind === "card" && n.cardId === cid);
  let revived = false;
  if(!node){
    node = g.nodes.find(n => n.kind === "card" && !n.cardId && n.orphanOf && n.orphanOf === String(mine.name || ""));
    if(node){ node.cardId = cid; node.orphanOf = null; revived = true; }
  }
  if(!node){
    node = { id: "n" + (g.nextNodeSeq++), kind: "card", cardId: cid, name: mine.name || "未命名角色", aliases: [], orphanOf: null };
    g.nodes.push(node);
    await writeGroup(g);
  } else if(revived){
    await writeGroup(g);
  }
  await patchLibraryMeta(cid, { groupId: gid });
  return { cardId: cid, cardName: mine.name, previousGroupId: (mine.groupId ? String(mine.groupId) : null), groupId: gid, nodeId: node.id, groupRev: g.rev, revived };
}
/** 0.8.0：体检 / 渲染需要的卡片摘要（只读；卡不在库里就跳过）—— 0.10.0 起吃卡库快照，不再逐卡重复读盘。 */
async function libraryCardsFor(ids){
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
      name: String(d.name || ""),
      description: String(d.description || ""),
      constantTokens: entries.filter(e => e && e.constant).reduce((n, e) => n + estimateTokensLite(e && e.content), 0),
      tokenBudget: Number(d.character_book && d.character_book.token_budget) || 2400,
    });
  }
  return out;
}
/** 0.8.0：就地改某个库条目的 meta（写在解析到的那一份上，与 renameLibraryEntry 同规，不搬家）。 */
async function patchLibraryMeta(id, patch){
  const found = await readLibraryRaw(id);
  const obj = JSON.parse(found.raw);
  if(!obj || !obj.meta) throw new Error("文件格式错误");
  Object.assign(obj.meta, patch || {});
  obj.meta.updatedAt = nowSec();
  await writeFileAtomic(found.path, JSON.stringify(obj, null, 2));
  return obj;
}
/**
 * 0.8.0：卡被删除后，把各分组里指向它的节点降级为 orphan。
 * **不删边** —— 关系是用户手工建立的资产，卡没了不代表关系该消失；节点保留名字，体检会报 orphan-node。
 */
async function orphanCardNodes(cardId, cardName){
  const touched = [];
  for(const g of await listGroups()){
    let hit = false;
    g.nodes.forEach(n => {
      if(n.kind === "card" && n.cardId === cardId){
        n.cardId = null;
        n.orphanOf = String(cardName || n.name || "").slice(0, 60);
        hit = true;
      }
    });
    if(hit){ await writeGroup(g); touched.push(g.id); }
  }
  return touched;
}
/** 0.8.0：卡改名后同步各分组里对应节点的 name（按 cardId 匹配；别名不动 —— 那是用户为它写的称呼）。 */
async function syncCardNodeName(cardId, name){
  const touched = [];
  const clean = String(name || "").trim().slice(0, 60);
  if(!clean) return touched;
  for(const g of await listGroups()){
    let hit = false;
    g.nodes.forEach(n => { if(n.kind === "card" && n.cardId === cardId && n.name !== clean){ n.name = clean; hit = true; } });
    if(hit){ await writeGroup(g); touched.push(g.id); }
  }
  return touched;
}
/**
 * 删除：**两个根里的同名副本都要删**，否则读盘回退会把刚删掉的卡「复活」。
 * 一个都没删到时仍然抛错（保持「删不存在的 id 是失败」的既有语义）。
 */
async function deleteLibraryEntry(id){
  const sid = safeLibraryId(id);
  if(!sid) throw invalidLibraryId(id);
  await ensureLibDir();
  let removed = 0;
  for(const dir of libDirs()){
    try{ await unlink(join(dir, sid+".json")); removed += 1; }
    catch(e){ if(e && e.code !== "ENOENT") throw e; }
  }
  if(removed === 0) throw Object.assign(new Error("找不到角色卡: " + String(id)), { code: "ENOENT" });
}
/** 改名是**就地改** meta.name：写在解析到的那一份上（主根优先），不搬家、不复制。 */
async function renameLibraryEntry(id, newName){
  await ensureLibDir();
  const found = await readLibraryRaw(id);
  const obj = JSON.parse(found.raw);
  if(!obj || !obj.meta) throw new Error("文件格式错误");
  const name = String(newName||"").trim().slice(0,60);
  if(!name) throw new Error("name 不能为空");
  obj.meta.name = name;
  obj.meta.updatedAt = nowSec();
  // 单一事实来源（0.5.0）：列表名与卡内 data.name 一起改 —— 此前只改 meta，侧边栏改了名、导出的卡里还是旧名
  if(obj.draft && obj.draft.data) obj.draft.data.name = name;
  await writeFileAtomic(found.path, JSON.stringify(obj, null, 2));
  return obj.meta;
}

export { groupMemberIds, groupScope, metricsForGroup, findGroupByName, assignCardToGroup, libraryCardsFor, patchLibraryMeta, orphanCardNodes, syncCardNodeName, deleteLibraryEntry, renameLibraryEntry };
