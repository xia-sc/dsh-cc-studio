/**
 * 工具半的卡库 / 分组 / 共享书落盘层（0.34.0 从 lib/agent.js 拆出）。
 *
 * 三块放一个文件是因为它们**互相调用**（分组要用库的读盘、共享书要用分组的 id 校验与库的成员）——
 * 拆成三个文件会形成循环依赖，反而更难读。
 *
 * 与宿主半（lib/index.js）的同名函数必须**行为一致**：`tests/data-root.test.mjs`、
 * `group-*.test.mjs`、`shared-book*.test.mjs` 逐项比对两边的路径、rev 语义与失败回执。
 * 写盘一律原子写（`writeFileAtomic`），rev 的 CAS 只在 `writeGroup` / `writeBook` 里做。
 */

import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END, WORLD_DIMS, AUTO_NAMES,
  estimateTokens, lorebookTokens, contentKeyOf, scanSharedEntries, groupMetrics,
  assembleScope, runGroupChecks } from "./group-layer.js";
import { nowSec, textArg, dataRoots, writeFileAtomic, readOriginSync, keyFor, getDraft, setDraft } from "./agent-runtime.js";
import { DIM_EN } from "./world-consts.js";

function groupDirs(){ return dataRoots("cc-groups"); }
function groupDir(){ return groupDirs()[0]; }
function safeGroupId(id){ return String(id == null ? "" : id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64); }
/**
 * 分组 id 的**严格**校验（0.29.6，审计 P2）—— 与 `safeGroupId` 的分工见 lib/index.js 的同名函数：
 * 宽松清洗只用于「已在我们这边的数据」，外部（模型 / 客户端）显式传的 id 必须原样合法。
 * 只靠清洗会让 `"a/b"` 撞进 `ab.json`：读错组、写坏别人的书。
 */
function strictGroupId(id){
  const s = String(id == null ? "" : id);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}
function groupPath(id){ return join(groupDir(), safeGroupId(id) + ".json"); }
function newGroupId(){ return Date.now() + "-" + Math.random().toString(36).slice(2, 6); }
async function ensureGroupDir(){ try{ await mkdir(groupDir(), { recursive: true }); }catch{} }
/** 与 lib/index.js 同构：那边叫 estimateTokensLite（宿主半没有 token 估算），这里复用本半已有的 estimateTokens。 */
function estimateTokensLite(text){ return estimateTokens(text); }
function relTypeOf(t){ const s = String(t == null ? "" : t); return REL_TYPES.indexOf(s) >= 0 ? s : "other"; }
function relLabel(edge){ return (edge && edge.label && String(edge.label).trim()) ? String(edge.label).trim() : (REL_TYPE_LABELS[(edge && edge.type) || "other"] || "其他"); }
function nameOfNode(nodes, id){ const n = (Array.isArray(nodes) ? nodes : []).find(x => x.id === id); return n ? (n.name || "未命名") : "（未知）"; }

/** 结构兜底。⚠️ 不丢弃端点不存在的边（那是用户数据），体检报 dangling-edge、渲染时自动跳过。 */
function normalizeGroup(g){
  const src = (g && typeof g === "object") ? g : {};
  const nodes = Array.isArray(src.nodes) ? src.nodes.filter(n => n && typeof n === "object" && n.id).map(n => ({
    id: String(n.id),
    kind: (n.kind === "card") ? "card" : "npc",
    cardId: (typeof n.cardId === "string" && n.cardId) ? n.cardId : null,
    name: String(n.name || "").slice(0, 60),
    aliases: Array.isArray(n.aliases) ? n.aliases.map(String).map(s => s.trim()).filter(Boolean).slice(0, 8) : [],
    orphanOf: (typeof n.orphanOf === "string" && n.orphanOf) ? n.orphanOf : null,
  })) : [];
  const edges = Array.isArray(src.edges) ? src.edges.filter(e => e && typeof e === "object" && e.id).map(e => ({
    id: String(e.id),
    from: String(e.from || ""),
    to: String(e.to || ""),
    type: relTypeOf(e.type),
    label: String(e.label || "").slice(0, 24),
    strength: Math.max(1, Math.min(5, Math.round(Number(e.strength) || 3))),
    direction: (e.direction === "mutual") ? "mutual" : "one-way",
    note: String(e.note || "").slice(0, 200),
    updatedAt: Number(e.updatedAt) || nowSec(),
  })) : [];
  return {
    id: safeGroupId(src.id),
    name: String(src.name || "").slice(0, 60) || "未命名分组",
    note: String(src.note || "").slice(0, 200),
    nodes, edges,
    nextNodeSeq: Math.max(1, Math.round(Number(src.nextNodeSeq) || (nodes.length + 1))),
    nextEdgeSeq: Math.max(1, Math.round(Number(src.nextEdgeSeq) || (edges.length + 1))),
    rev: Math.max(0, Math.round(Number(src.rev) || 0)),
    updatedAt: Number(src.updatedAt) || nowSec(),
  };
}
function dupNodeName(g, name, aliases, exceptId){
  const wanted = [String(name || "").trim()].concat(Array.isArray(aliases) ? aliases.map(s => String(s).trim()) : [])
    .filter(Boolean).map(s => s.toLowerCase());
  if(!wanted.length) return false;
  return g.nodes.some(n => {
    if(exceptId && n.id === exceptId) return false;
    const have = [n.name].concat(Array.isArray(n.aliases) ? n.aliases : []).filter(Boolean).map(s => String(s).toLowerCase());
    return have.some(x => wanted.indexOf(x) >= 0);
  });
}
function validateGroupOp(g, op){
  if(!op || typeof op !== "object") return "op 必须是对象";
  const kind = String(op.op || "");
  const has = (id) => g.nodes.some(n => n.id === id);
  if(kind === "addNode"){
    if(!String(op.name || "").trim()) return "addNode 需要 name";
    if(dupNodeName(g, op.name, op.aliases, null)) return "节点名或别名与组内既有节点重复：" + String(op.name).trim();
    return null;
  }
  if(kind === "updateNode"){
    const cur = g.nodes.find(n => n.id === String(op.nodeId || ""));
    if(!cur) return "节点不存在：" + op.nodeId;
    if(op.name !== undefined || op.aliases !== undefined){
      const name = (op.name !== undefined) ? op.name : cur.name;
      const aliases = (op.aliases !== undefined) ? op.aliases : cur.aliases;
      if(dupNodeName(g, name, aliases, cur.id)) return "节点名或别名与组内既有节点重复：" + String(name).trim();
    }
    return null;
  }
  if(kind === "removeNode") return has(String(op.nodeId || "")) ? null : "节点不存在：" + op.nodeId;
  if(kind === "addEdge"){
    if(!has(String(op.from || ""))) return "from 节点不存在：" + op.from;
    if(!has(String(op.to || ""))) return "to 节点不存在：" + op.to;
    if(String(op.from) === String(op.to)) return "不能给自己建关系（from 与 to 相同）";
    const st = Number(op.strength === undefined ? 3 : op.strength);
    if(!(st >= 1 && st <= 5)) return "strength 必须在 1..5";
    if(op.type !== undefined && REL_TYPES.indexOf(String(op.type)) < 0) return "type 不在枚举内：" + op.type;
    return null;
  }
  if(kind === "updateEdge"){
    const e = g.edges.find(x => x.id === String(op.edgeId || ""));
    if(!e) return "边不存在：" + op.edgeId;
    if(op.strength !== undefined){ const st = Number(op.strength); if(!(st >= 1 && st <= 5)) return "strength 必须在 1..5"; }
    if(op.type !== undefined && REL_TYPES.indexOf(String(op.type)) < 0) return "type 不在枚举内：" + op.type;
    return null;
  }
  if(kind === "removeEdge") return g.edges.some(e => e.id === String(op.edgeId || "")) ? null : "边不存在：" + op.edgeId;
  return "未知 op：" + kind;
}
function applyGroupOps(group, ops){
  const g = normalizeGroup(JSON.parse(JSON.stringify(group || {})));
  const applied = [], rejected = [];
  (Array.isArray(ops) ? ops : []).forEach(op => {
    const err = validateGroupOp(g, op);
    if(err){ rejected.push({ op, error: err }); return; }
    const kind = String(op.op);
    if(kind === "addNode"){
      const id = "n" + (g.nextNodeSeq++);
      g.nodes.push({
        id, kind: (op.kind === "card") ? "card" : "npc",
        cardId: (op.kind === "card" && op.cardId) ? String(op.cardId) : null,
        name: String(op.name).trim().slice(0, 60),
        aliases: (Array.isArray(op.aliases) ? op.aliases : []).map(String).map(s => s.trim()).filter(Boolean).slice(0, 8),
        orphanOf: null,
      });
      applied.push({ op: kind, nodeId: id });
    } else if(kind === "updateNode"){
      const n = g.nodes.find(x => x.id === String(op.nodeId));
      if(op.name !== undefined) n.name = String(op.name).trim().slice(0, 60);
      if(op.aliases !== undefined) n.aliases = (Array.isArray(op.aliases) ? op.aliases : []).map(String).map(s => s.trim()).filter(Boolean).slice(0, 8);
      applied.push({ op: kind, nodeId: n.id });
    } else if(kind === "removeNode"){
      const nid = String(op.nodeId);
      g.nodes = g.nodes.filter(n => n.id !== nid);
      if(op.removeEdges !== false) g.edges = g.edges.filter(e => e.from !== nid && e.to !== nid);
      applied.push({ op: kind, nodeId: nid, edgesRemoved: (op.removeEdges !== false) });
    } else if(kind === "addEdge"){
      const id = "e" + (g.nextEdgeSeq++);
      g.edges.push({
        id, from: String(op.from), to: String(op.to), type: relTypeOf(op.type),
        label: String(op.label || "").slice(0, 24),
        strength: Math.max(1, Math.min(5, Math.round(Number(op.strength === undefined ? 3 : op.strength)))),
        direction: (op.direction === "mutual") ? "mutual" : "one-way",
        note: String(op.note || "").slice(0, 200), updatedAt: nowSec(),
      });
      applied.push({ op: kind, edgeId: id });
    } else if(kind === "updateEdge"){
      const e = g.edges.find(x => x.id === String(op.edgeId));
      if(op.type !== undefined) e.type = relTypeOf(op.type);
      if(op.label !== undefined) e.label = String(op.label).slice(0, 24);
      if(op.strength !== undefined) e.strength = Math.max(1, Math.min(5, Math.round(Number(op.strength))));
      if(op.direction !== undefined) e.direction = (op.direction === "mutual") ? "mutual" : "one-way";
      if(op.note !== undefined) e.note = String(op.note).slice(0, 200);
      e.updatedAt = nowSec();
      applied.push({ op: kind, edgeId: e.id });
    } else if(kind === "removeEdge"){
      const eid = String(op.edgeId);
      g.edges = g.edges.filter(e => e.id !== eid);
      applied.push({ op: kind, edgeId: eid });
    }
  });
  g.updatedAt = nowSec();
  return { group: g, applied, rejected };
}
/**
 * 出边口径（渲染与 outgoing 计数**共用这一处**，避免「预览说 N 条、实际写出 M 条」）。
 * mutual（对等）边是双向的：不管它从哪一端写的，两端都该看到它 —— 所以「指向我的 mutual 边」
 * 也算我的出边。⚠️ 曾经 outgoing 只认 `from === myNodeId`，而 incoming 又显式排除 mutual，
 * 于是 mutual 边**两头都不落**、渲染时被静默丢弃（做的「对等关系」在导出的卡里彻底消失）。
 */
function outgoingEdgesOf(myNodeId, edges){
  return (Array.isArray(edges) ? edges : []).filter(e => e.from === myNodeId || (e.direction === "mutual" && e.to === myNodeId));
}
function renderRelationsSection(myNodeId, nodes, edges, opts){
  const o = opts || {};
  const byId = new Map((Array.isArray(nodes) ? nodes : []).map(n => [n.id, n]));
  const nameOf = (id) => { const n = byId.get(id); return n ? (n.name || "未命名") : "（未知）"; };
  const all = (Array.isArray(edges) ? edges : []).filter(e => byId.has(e.from) && byId.has(e.to));
  const outgoing = outgoingEdgesOf(myNodeId, all);
  // incoming 仍排除 mutual：同一条对等关系不必在两节各说一遍（出边那节已带「，互向」标记）
  const incoming = all.filter(e => e.to === myNodeId && e.direction !== "mutual");
  const otherOf = (e) => (e.from === myNodeId ? e.to : e.from);   // mutual 边可能是反向写着的，对方在 from 端
  const order = (t) => { const i = REL_TYPES.indexOf(t); return i < 0 ? REL_TYPES.length : i; };
  const fmt = (e, otherId) => "- " + nameOf(otherId) + "（" + relLabel(e) + "｜" + e.strength + "/5" + (e.direction === "mutual" ? "，互向" : "") + "）" + (e.note ? "：" + e.note : "");
  const byTypeThenStrength = (other) => (a, b) => (order(a.type) - order(b.type)) || (b.strength - a.strength) || nameOf(other(a)).localeCompare(nameOf(other(b)));
  const lines = ["【关系】"];
  if(!outgoing.length) lines.push("- （暂无）");
  else outgoing.slice().sort(byTypeThenStrength(otherOf)).forEach(e => lines.push(fmt(e, otherOf(e))));
  if(o.includeIncoming && incoming.length){
    lines.push("", "【他们眼中的我】");
    incoming.slice().sort(byTypeThenStrength(e => e.from)).forEach(e => lines.push(fmt(e, e.from)));
  }
  return lines.join("\n");
}
function spliceRelations(description, section, meta){
  const desc = String(description || "");
  const i = desc.indexOf(REL_BEGIN), j = desc.indexOf(REL_END);
  const block = section ? (REL_BEGIN + (meta ? " " + meta : "") + " -->\n" + section + "\n" + REL_END) : "";
  if(i >= 0 && j > i){
    const before = desc.slice(0, i).replace(/\s*$/, "");
    const after = desc.slice(j + REL_END.length);
    const head = block ? (before + (before ? "\n\n" : "") + block) : before;
    return (head + after).replace(/\n{3,}/g, "\n\n").trim();
  }
  if(!block) return desc;
  const head = desc.replace(/\s*$/, "");
  return (head + (head ? "\n\n" : "") + block).trim();
}
/**
 * 跨卡体检（0.10.0 起是 lib/group-layer.js 的 `runGroupChecks()` 的薄包装）。
 *
 * 老签名与返回形状**逐字保留**（issues[].level/code/message/refs + stats），所以宿主 cc_groupCheck、
 * 工具 cc_group_check 与既有测试都不用改；实现搬去卡组层是为了让「卡组的下一个新检查项」只加一个
 * 注册表项（那里的 GROUP_CHECKS），而不是在三个地方各写一遍清单、各报一套 code。
 * opts.checks 可只跑指定类别（structure / relations / budget / lore-quality / cross-card）。
 */
function checkGroup(group, members, cards, sharedEntries, opts){
  const o = opts || {};
  return runGroupChecks({ group: normalizeGroup(group), members: members, cards: cards,
    sharedEntries: sharedEntries, metrics: o.metrics || null, scope: o.scope || null,
    opts: { checks: o.checks } });
}
async function readGroupRaw(id){
  const file = safeGroupId(id) + ".json";
  for(const dir of groupDirs()){
    try{
      const raw = await readFile(join(dir, file), "utf8");
      const obj = JSON.parse(raw);
      if(obj && typeof obj === "object") return { raw, obj };
    }catch{}
  }
  return null;
}
async function listGroups(){
  await ensureGroupDir();
  const seen = new Map();
  for(const dir of groupDirs()){
    let files = [];
    try{ files = await readdir(dir); }catch{ continue; }
    for(const f of files){
      if(!f.endsWith(".json")) continue;
      const id = f.replace(/\.json$/, "");
      if(seen.has(id)) continue;
      try{ seen.set(id, normalizeGroup(JSON.parse(await readFile(join(dir, f), "utf8")))); }catch{}
    }
  }
  return [...seen.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
async function writeGroup(group, expectedRev){
  await ensureGroupDir();
  const cur = normalizeGroup(group);
  const prev = await readGroupRaw(cur.id);
  const prevRev = (prev && prev.obj && typeof prev.obj.rev === "number") ? prev.obj.rev : 0;
  // 0.29.6（审计 P2）：CAS 前提由调用方传入（与 lib/index.js 同构，见那边的注释）
  if(expectedRev != null && prevRev !== expectedRev){
    throw Object.assign(new Error("分组已被外部修改（期望 rev=" + expectedRev + "，实际 rev=" + prevRev + "）"),
      { code: "stale-rev", expectedRev: expectedRev, actualRev: prevRev });
  }
  let rev = cur.rev || 0;
  if(prevRev > 0) rev = prevRev + 1;
  else if(!prev) rev = 1;
  cur.rev = rev;
  cur.updatedAt = nowSec();
  await writeFileAtomic(groupPath(cur.id), JSON.stringify(cur, null, 2));
  return cur;
}
async function groupMemberIds(groupId){
  const gid = safeGroupId(groupId);
  const entries = await listLibraryEntries();
  return entries.filter(e => String(e.groupId || "") === gid).map(e => e.id);
}
/** 体检 / 渲染需要的卡片摘要（卡不在库里就跳过）—— 0.10.0 起吃卡库快照，不再逐卡重复读盘。 */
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
/** 解析「这次操作哪个分组」：显式 groupId 优先，否则用当前卡（来源 id → 库 meta.groupId）所属组。 */
async function resolveGroupFor(ctx, exec, explicitGroupId){
  const k = keyFor(ctx, exec);
  const origin = readOriginSync(k);
  const cardId = (origin && origin.libraryId) ? String(origin.libraryId) : "";
  const entries = await listLibraryEntries();
  const mine = cardId ? entries.find(e => e.id === cardId) : null;
  // 外部显式传的 id 必须原样合法（清洗会撞名，读到/写到别人的组）
  const rawExplicit = explicitGroupId ? String(explicitGroupId) : "";
  const groupId = rawExplicit ? strictGroupId(rawExplicit) : ((mine && mine.groupId) ? String(mine.groupId) : "");
  const memberCount = {};
  entries.forEach(e => { const gid = String(e.groupId || ""); if(gid) memberCount[gid] = (memberCount[gid] || 0) + 1; });
  const groups = (await listGroups()).map(g => ({ id: g.id, name: g.name, nodeCount: g.nodes.length, edgeCount: g.edges.length, memberCount: memberCount[g.id] || 0 }));
  // 显式传了但清洗后为空 = 原样不合法：明确报错，别当成「没指定分组」去猜
  if(rawExplicit && !groupId){
    return { ok: false, invalidGroup: true, cardId: cardId || null, groupId: rawExplicit.slice(0, 40), groups,
      error: "groupId 不合法（只允许字母 / 数字 / _ / -）：" + rawExplicit.slice(0, 40) + "；现有分组请用 cc_list_groups 查看" };
  }
  if(!groupId) return { ok: false, cardId: cardId || null, groupId: "", groups };
  const found = await readGroupRaw(groupId);
  if(!found) return { ok: false, cardId: cardId || null, groupId, groups, error: "分组不存在：" + groupId };
  const g = normalizeGroup(found.obj);
  const myNode = cardId ? (g.nodes.find(n => n.kind === "card" && n.cardId === cardId) || null) : null;
  return { ok: true, cardId, groupId, group: g, myNode, groups };
}
/**
 * 卡组作用域（0.10.0）—— 取「这次操作哪个组、组里有哪些卡、这个组的书是什么」的**唯一入口**。
 *
 * 为什么立这一层：共享书上线后，每个工具都自己写了一遍「来源卡 → meta.groupId → 读书」，
 * 实测连着两轮出现「改了四个、漏了第五个」。现在数据只从这里出：工具半传 sessionKey
 * （草稿的来源卡 id 记在 sidecar origin.json 里），宿主半传 cardId / groupId。
 * 纯组装在 lib/group-layer.js（两半共用一份），所以「模型看到的组」与「界面看到的组」形状只有一种。
 * 拿不到来源卡 / 没进组 / 组不存在 / 组还没建书 → 返回 ok:false 的空作用域（调用方无需自己判空）。
 */
async function groupScope(input){
  const opt = input || {};
  // 已经读过快照就传进来（opt.snapshot）—— 一次调用里只读一遍盘，也让「只读一次」可被测试钉住
  const snap = opt.snapshot ? opt.snapshot : await readLibrarySnapshot();
  const byId = new Map(snap.map(x => [String(x.id), x]));
  let cardId = opt.cardId ? String(opt.cardId) : "";
  if(!cardId && opt.sessionKey){
    const origin = readOriginSync(String(opt.sessionKey));
    cardId = (origin && origin.libraryId) ? String(origin.libraryId) : "";
  }
  const mine = cardId ? (byId.get(cardId) || null) : null;
  const explicit = opt.groupId ? safeGroupId(opt.groupId) : "";
  const groupId = explicit || ((mine && mine.meta.groupId) ? String(mine.meta.groupId) : "");
  const base = { cardId: cardId, include: opt.include, maxCards: opt.maxCards, missing: (cardId && !mine) ? [cardId] : [] };
  if(!groupId) return assembleScope(Object.assign({ groupId: "" }, base));
  // ⚠️ 组文件缺失（用户手工删过 cc-groups，或历史数据）时**不提前返回**：成员与共享书照样读出来，
  // 只是 group 为 null / ok:false —— 旧实现（sharedBookScopeFor）根本不看组文件，提前返回会让
  // 「组没了但书还在」的卡突然看不到自己的书（0.9.x 行为回归）。
  const found = await readGroupRaw(groupId);
  const cards = snap.filter(x => String(x.meta.groupId || "") === groupId);
  const bf = await readBookRaw(groupId);
  const book = bf ? normalizeBook(bf.obj, groupId) : null;
  return assembleScope(Object.assign({
    groupId: groupId, group: found ? normalizeGroup(found.obj) : null, cards: cards, book: book,
    bookRev: book ? bookRevOf(book) : 0,
  }, base));
}

// —— 0.8.0：分组的增删改查（LLM 侧）——
// 此前 LLM 只能读写**组内图谱**，改不了「哪张卡属于哪个组」：卡一旦因任何原因掉组，
// 模型既救不回来也建不了新组（只能干等用户点界面），而真正高频使用这套工具的恰恰是模型。
// 这四个函数就是那几个工具的实现，落盘规则与宿主半的 cc_createGroup / cc_renameGroup /
// cc_deleteGroup / cc_setCardGroup 逐条对齐（同一份 cc-groups 目录、同一份库条目 meta.groupId）。

/** 按名字找组（建组/改名时查重）：trim 后精确比对；带 exceptId 时排除自己（给自己改名不算撞车）。 */
function findGroupByName(groups, name, exceptId){
  const want = String(name || "").trim();
  if(!want) return null;
  const eid = exceptId ? safeGroupId(exceptId) : "";
  return (Array.isArray(groups) ? groups : []).find(g => g.id !== eid && String(g.name || "").trim() === want) || null;
}
/** 每个组一行摘要：成员数由库条目 meta.groupId **派生**（与 groupMemberIds 同一套口径）。 */
async function groupSummaries(){
  const groups = await listGroups();
  const entries = await listLibraryEntries();
  const countOf = (gid) => entries.filter(e => String(e.groupId || "") === gid).length;
  return groups.map(g => ({
    id: g.id, name: g.name, note: g.note,
    nodeCount: g.nodes.length, edgeCount: g.edges.length,
    memberCount: countOf(g.id), rev: g.rev, updatedAt: g.updatedAt,
  }));
}
/**
 * 把一张已存卡放进分组（groupId 传空 = 移出）。入组时若组里还没有它的节点就自动补一个 ——
 * 调用方只需要表达「把这张卡放进这个组」，不必先手工建节点。
 * 移出**不删节点、不删关系**：那是用户建过的资产，挪回来时关系还在（与「删卡降级 orphan、保留边」同一原则）。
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
    return { cardId: cid, cardName: mine.name, previousGroupId: (mine.groupId ? String(mine.groupId) : null), groupId: null, nodeId: null };
  }
  const found = await readGroupRaw(gid);
  if(!found) throw Object.assign(new Error("分组不存在: " + gid), { code: "not-found" });
  const g = normalizeGroup(found.obj);
  let node = g.nodes.find(n => n.kind === "card" && n.cardId === cid);
  let revived = false;
  if(!node){
    // 卡曾经被删（节点被 orphanCardNodes 降级成 orphan）后又同名回来时**复活那个节点**，
    // 让它原来的关系继续有效；否则会新建第二个同名节点 —— 体检立刻报 duplicate-name，
    // 而旧节点上挂着的那些关系永远悬空（关系是用户资产，不该被一次误删永久切断）。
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
/** 删组：组文件（节点 + 关系）不可恢复；成员卡**不删**，只清掉它们指向该组的 meta.groupId。组不存在返回 null。 */
async function deleteGroupWithMembers(groupId){
  const gid = safeGroupId(groupId);
  const found = await readGroupRaw(gid);
  if(!found) return null;
  const g = normalizeGroup(found.obj);
  const members = await groupMemberIds(gid);
  await unlink(groupPath(gid));
  let memberCleared = 0;
  for(const id of members){
    try{ await patchLibraryMeta(id, { groupId: null }); memberCleared += 1; }catch{}
  }
  return { deleted: { id: g.id, name: g.name, nodeCount: g.nodes.length, edgeCount: g.edges.length }, memberCleared };
}

// —— 已存角色库：<主根>/cc-library/<id>.json（读盘回退 0.3.6 之前的 homedir()/.dsh）——
function libDirs(){ return dataRoots("cc-library"); }
function libDir(){ return libDirs()[0]; }
/**
 * 库条目 id 的白名单（0.29.5，审计 P0）。
 *
 * `id` 直接进文件名，此前只做 `String(id)` 就 `join(dir, id + ".json")` —— 模型传
 * `"../cc-drafts/<别的会话>"` 就能**读到甚至删掉**另一把草稿槽（实测复现）。id 是 LLM 生成的
 * 工具参数，卡内文本 / 粘贴内容都可能诱导它这么传，不是「用户自己手滑」级别的问题。
 * 合法形态只有库自己生成的那一种：`<毫秒时间戳>-<4 位随机>`。
 * 空串表示「新建」，由调用方区分；不合法一律拒绝，**不做「清洗后继续」**（清洗会撞名：
 * `"a/b"` 与 `"ab"` 会落同一个文件）。
 */
function safeLibraryId(id){
  const s = String(id == null ? "" : id);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}
function invalidLibraryId(id){
  return Object.assign(new Error("无效的角色卡 id"), { code: "invalid-id", id: String(id == null ? "" : id).slice(0, 80) });
}
/**
 * 库操作的统一失败出口（0.29.5，审计 P1）。
 *
 * 以前这几个工具直接把 fs 异常抛给模型：`ENOENT: no such file or directory, open
 * 'C:\\Users\\<用户名>\\.dsh\\…'` —— 既与「其他工具回 {ok:false, error}」的契约不一致，
 * 又把本机绝对路径回给了模型（可能被写进回复、甚至卡里）。现在统一转成结构化失败：
 * 模型能区分「id 非法 / 卡不存在 / 文件坏了」三种可恢复原因，且拿不到路径。
 */
function libraryFailure(e, id){
  const code = (e && e.code) || "";
  const safeId = String(id == null ? "" : id).slice(0, 80);
  if(code === "invalid-id") return { ok:false, code:"invalid-id", error:"无效的角色卡 id：只能用 cc_list_library 给出的那个 id（不能拼路径）", id: safeId };
  if(code === "ENOENT") return { ok:false, code:"not-found", notFound:true, error:"角色库里没有这张卡（id " + safeId + "）：先用 cc_list_library 确认它还在，或改用不传 id 的保存", id: safeId };
  if(/文件格式错误/.test(String((e && e.message) || ""))) return { ok:false, code:"bad-file", error:"这张卡的库文件格式异常（旧版本或写入中断）：可从 <DSH_HOME>/cc-drafts/backups 或 cc-library 里找备份", id: safeId };
  return { ok:false, code:"library-error", error:"角色库操作失败：" + String((e && e.message) || e).slice(0, 120), id: safeId };
}
async function ensureLibDir(){
  const dir=libDir();
  await mkdir(dir,{recursive:true});
  return dir;
}
/** 读盘用：主根没有就回退旧根。返回 {path, raw}；两边都没有时抛错（与原 readFile 语义一致）。 */
async function readLibraryRaw(id){
  const sid = safeLibraryId(id);
  if(!sid) throw invalidLibraryId(id);
  let lastErr=null;
  for(const dir of libDirs()){
    const p=join(dir,sid+".json");
    try{ return { path:p, raw: await readFile(p,"utf8") }; }
    catch(e){ lastErr=e; }
  }
  throw lastErr || new Error("找不到角色卡: " + String(id));
}
function makeLibraryEntryMeta(draft, existingMeta, id){
  const data=draft&&draft.data?draft.data:{};
  const now=nowSec();
  const loreCount=Array.isArray(data.character_book?.entries)?data.character_book.entries.length:0;
  const allTags=Array.isArray(data.tags)?data.tags.map(String):[];
  const tags=allTags.slice(0,6);
  return {
    id:String(id),
    name:(data.name && String(data.name).trim()) || (existingMeta && existingMeta.name) || "未命名角色",
    loreCount, tags, tagsTotal: allTags.length,
    descriptionSnippet:String(data.description||"").slice(0,80),
    // 0.8.0 关系图谱：卡属于哪个分组（**单一真源** —— 分组文件里不存成员列表，避免双写漂移）。
    // 继承既有值，所以「改卡内容再保存」不会把卡踢出分组。
    // ⚠️ 这一行曾经**只有宿主半有**：工具半重建 meta 时把 groupId 抹掉，表现为「LLM 侧保存一次，
    // 卡就静默退组」（返回仍是 action:"updated"，零提示），而关系工具在卡退组后全部拒绝服务。
    // 两半的 makeLibraryEntryMeta 必须逐字同构 —— 加字段时两边一起加（tests/relations.test.mjs 钉住）。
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
 * 现在读一次就够：listLibraryEntries() 只是它的投影，groupScope() 直接吃它。
 */
async function readLibrarySnapshot(){
  await ensureLibDir();
  const seen=new Map();   // id → {id, meta, draft, dir}：先到先得，主根排在前 → 同名卡片主根优先
  for(const dir of libDirs()){
    let files=[];
    try{ files=await readdir(dir); }catch{ continue; }
    for(const f of files){
      if(!f.endsWith(".json")) continue;
      const id=f.replace(/\.json$/,"");
      if(seen.has(id)) continue;
      try{
        const raw=await readFile(join(dir,f),"utf8");
        const obj=JSON.parse(raw);
        if(obj && obj.meta && obj.id) seen.set(id,{ id:id, meta:obj.meta, draft:obj.draft||null, dir:dir });
        else if(obj && obj.draft) seen.set(id,{ id:id, meta:makeLibraryEntryMeta(obj.draft,null,id), draft:obj.draft, dir:dir });
      }catch{}
    }
  }
  const rows=[...seen.values()];
  rows.sort((a,b)=>((b.meta.updatedAt||0)-(a.meta.updatedAt||0)));
  return rows;
}
/** 库条目 meta 列表（签名与排序语义未变，现在只是卡库快照的投影）。 */
async function listLibraryEntries(){
  const rows = await readLibrarySnapshot();
  return rows.map(r => r.meta);
}
async function saveLibraryEntry(draft, opts){
  const dir=await ensureLibDir();
  let id=opts && opts.id ? String(opts.id) : "";
  // 显式 id 必须过白名单（见 safeLibraryId）；空串 = 新建，下面自己生成。
  if(id && !safeLibraryId(id)) throw invalidLibraryId(id);
  let existing=null;
  if(id){
    // 已存在的那份可能在旧根（0.3.6 之前保存的），读过来只为继承 createdAt / 旧 name
    try{ existing=JSON.parse((await readLibraryRaw(id)).raw); }catch{}
  }
  if(!id) id=String(Date.now())+"-"+Math.random().toString(36).slice(2,6);
  const meta=makeLibraryEntryMeta(draft, existing?existing.meta:null, id);
  // 改名 = 单一事实来源：meta.name 与 draft.data.name 一起改（否则「列表名 / 导出名」两套，用户改名看不出效果）
  if(opts && typeof opts.name==="string" && opts.name.trim()){
    const n=String(opts.name).trim().slice(0,60);
    meta.name=n;
    draft.data.name=n;
  }
  const payload={id,meta,draft};
  await writeFileAtomic(join(dir,safeLibraryId(id)+".json"), JSON.stringify(payload,null,2));
  return {id,meta,draft,action:existing?"updated":"created"};
}
async function loadLibraryEntry(id){
  await ensureLibDir();
  const obj=JSON.parse((await readLibraryRaw(id)).raw);
  if(!obj || !obj.draft) throw new Error("文件格式错误");
  return obj;
}
/** 删除：两个根里的同名副本都要删，否则读盘回退会把刚删掉的卡「复活」；一个都没删到则抛错。 */
async function deleteLibraryEntry(id){
  const sid = safeLibraryId(id);
  if(!sid) throw invalidLibraryId(id);
  await ensureLibDir();
  let removed=0;
  for(const dir of libDirs()){
    try{ await unlink(join(dir,sid+".json")); removed+=1; }
    catch(e){ if(e && e.code!=="ENOENT") throw e; }
  }
  if(removed===0) throw Object.assign(new Error("找不到角色卡: " + String(id)), { code:"ENOENT" });
}
/** 改名是就地改 meta.name：写在解析到的那一份上（主根优先），不搬家、不复制。 */
async function renameLibraryEntry(id,newName){
  await ensureLibDir();
  const found=await readLibraryRaw(id);
  const obj=JSON.parse(found.raw);
  if(!obj || !obj.meta) throw new Error("文件格式错误");
  const name=String(newName||"").trim().slice(0,60);
  if(!name) throw new Error("name 不能为空");
  obj.meta.name=name;
  obj.meta.updatedAt=nowSec();
  // 单一事实来源（0.5.0）：列表名与卡内 data.name 一起改 —— 此前只改 meta，导出后仍是旧名
  if(obj.draft && obj.draft.data) obj.draft.data.name=name;
  await writeFileAtomic(found.path, JSON.stringify(obj,null,2));
  return obj.meta;
}
/** 0.8.0：就地改某个库条目的 meta（写在解析到的那一份上，与 renameLibraryEntry 同规，不搬家）。与 lib/index.js 同构。 */
async function patchLibraryMeta(id,patch){
  const found=await readLibraryRaw(id);
  const obj=JSON.parse(found.raw);
  if(!obj || !obj.meta) throw new Error("文件格式错误");
  Object.assign(obj.meta, patch||{});
  obj.meta.updatedAt=nowSec();
  await writeFileAtomic(found.path, JSON.stringify(obj,null,2));
  return obj;
}


const BOOK_SPEC = "lorebook_v3";
const BOOK_MAX_ENTRIES = 200;

function bookDirs(){ return dataRoots("cc-books"); }
function bookDir(){ return bookDirs()[0]; }
function bookPath(groupId){ return join(bookDir(), safeGroupId(groupId) + ".json"); }
async function ensureBookDir(){ try{ await mkdir(bookDir(), { recursive: true }); }catch{} }

/** 条目归一化：**只补缺、不裁剪**（CCv3 要求把不认识的字段也原样保存）。 */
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
function bookCcOf(obj){
  const data = (obj && obj.data && typeof obj.data === "object") ? obj.data : {};
  const ext = (data.extensions && typeof data.extensions === "object") ? data.extensions : {};
  return (ext.cc && typeof ext.cc === "object") ? ext.cc : {};
}
function bookRevOf(obj){ const n = Number(bookCcOf(obj).rev); return Number.isFinite(n) && n > 0 ? Math.round(n) : 0; }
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
async function writeBook(groupId, book, expectedBookRev){
  await ensureBookDir();
  const gid = safeGroupId(groupId);
  const prev = await readBookRaw(gid);
  const prevRev = prev ? bookRevOf(prev.obj) : 0;
  // 0.29.6（审计 P2）：CAS 在**这次**读到的 rev 上做（与 lib/index.js 同构）
  if(expectedBookRev != null && prevRev !== expectedBookRev){
    throw Object.assign(new Error("共享世界书已被外部修改（期望 rev=" + expectedBookRev + "，实际 rev=" + prevRev + "）"),
      { code: "stale-rev", expectedRev: expectedBookRev, actualRev: prevRev });
  }
  const cur = normalizeBook(book, gid);
  cur.data.extensions.cc.rev = prevRev + 1;
  cur.data.extensions.cc.updatedAt = nowSec();
  await writeFileAtomic(bookPath(gid), JSON.stringify(cur, null, 2));
  return cur;
}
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
/** 内容签名：见 lib/group-layer.js 的 `contentKeyOf()`（只用来筛，动手前一律再逐字比对内容）。 */
async function bookCardsFor(ids){
  const rows = await readLibrarySnapshot();
  const byId = new Map(rows.map(r => [String(r.id), r]));
  const out = [];
  for(const id of (Array.isArray(ids) ? ids : [])){
    const row = byId.get(String(id));
    if(!row) continue;   // 卡不在库里：原实现是 readLibraryRaw 抛错→跳过，语义一致
    const d = (row.draft && row.draft.data) ? row.draft.data : {};
    const entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
    out.push({ id: String(id), name: String(d.name || (row.meta && row.meta.name) || ""), entries: entries.map(makeBookEntry) });
  }
  return out;
}
/**
 * 新建共享书的默认名：`<组名>·共享设定`（拿不到组名才退回「共享设定」）。
 * 第二轮报告 4.2：同一个人的多个组各建一本、全叫「共享设定」，导出成文件后根本分不清是哪一组。
 * 两半同构（`tests/shared-book.test.mjs` 直接比对），改这里记得同步 `lib/index.js`。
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
/** 跨卡重复 / 卡内-书重复扫描：见 lib/group-layer.js 的 `scanSharedEntries()`（0.10.0 起两半共用一份）。 */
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

// —— 0.9.0：三个编排动作（与宿主半 cc_patchBook / cc_promoteBook / cc_applyBook 端点行为等价）——

/** 条目摘要（返回体卫生：默认只回 name/keys/长度/前 80 字，`includeContent` 才给全文）。 */
function bookEntryBrief(e, includeContent){
  const brief = { contentKey: contentKeyOf(e), name: String(e.name || ""), keys: (e.keys || []).map(String),
    constant: e.constant === true, enabled: e.enabled !== false, chars: String(e.content || "").length };
  if(includeContent) brief.content = String(e.content || "");
  else brief.preview = String(e.content || "").slice(0, 80).replace(/\s+/g, " ");
  return brief;
}
function bookBrief(book, includeContent){
  const d = book.data;
  return { spec: BOOK_SPEC, rev: bookRevOf(book), name: d.name, description: d.description,
    scan_depth: d.scan_depth, token_budget: d.token_budget, recursive_scanning: d.recursive_scanning,
    entries: d.entries.map(e => bookEntryBrief(e, includeContent)) };
}
/** 改共享世界书（书级 meta + 条目 ops）。返回 { ok, ... }。 */
async function patchSharedBook(groupId, args){
  const gid = strictGroupId(groupId);
  if(!gid) return { ok: false, error: "groupId 不合法（只允许字母 / 数字 / _ / -）" };
  const found = await readBookRaw(gid);
  // 0.29.6（审计 P2）：分组不存在时不许新建孤儿书（与宿主半 cc_patchBook 同规）
  if(!found && !(await readGroupRaw(gid))) return { ok: false, error: "分组不存在: " + gid + "（共享世界书按组存放，先建分组）" };
  const cur = found ? normalizeBook(found.obj, gid) : await newBookFor(gid, args.name);
  const applied = [], rejected = [];
  if(args.name !== undefined) cur.data.name = textArg(args.name).slice(0, 80);
  if(args.description !== undefined) cur.data.description = textArg(args.description).slice(0, 300);
  if(args.scan_depth !== undefined) cur.data.scan_depth = Math.max(1, Math.round(Number(args.scan_depth) || 4));
  if(args.token_budget !== undefined) cur.data.token_budget = Math.max(100, Math.round(Number(args.token_budget) || 2000));
  if(args.recursive_scanning !== undefined) cur.data.recursive_scanning = args.recursive_scanning === true;
  ["name", "description", "scan_depth", "token_budget", "recursive_scanning"].forEach(k => { if(args[k] !== undefined) applied.push({ op: "setMeta", field: k }); });
  (Array.isArray(args.ops) ? args.ops : []).forEach(op => {
    const kind = String((op && op.op) || "");
    if(kind === "addEntry"){
      // 0.10.3：模型可能把换行写成字面 \n —— 共享书条目也是卡内文本，先解码再归一化。
      const rawEntry = Object.assign({}, op.entry);
      if(rawEntry.content !== undefined) rawEntry.content = textArg(rawEntry.content);
      if(rawEntry.name !== undefined) rawEntry.name = textArg(rawEntry.name);
      if(Array.isArray(rawEntry.keys)) rawEntry.keys = rawEntry.keys.map(textArg);
      const e = makeBookEntry(rawEntry);
      if(!e.content.trim()){ rejected.push({ op, error: "content 不能为空" }); return; }
      if(cur.data.entries.some(x => contentKeyOf(x) === contentKeyOf(e))){ rejected.push({ op, error: "同内容的条目已存在" }); return; }
      if(cur.data.entries.length >= BOOK_MAX_ENTRIES){ rejected.push({ op, error: "条目数已达上限 " + BOOK_MAX_ENTRIES }); return; }
      cur.data.entries.push(e);
      applied.push({ op: kind, key: contentKeyOf(e), name: e.name });
    } else if(kind === "updateEntry"){
      const idx = cur.data.entries.findIndex(x => contentKeyOf(x) === String(op.contentKey || ""));
      if(idx < 0){ rejected.push({ op, error: "找不到条目（contentKey 不匹配）" }); return; }
      const rawPatch = Object.assign({}, (op.patch && typeof op.patch === "object") ? op.patch : {});
      if(rawPatch.content !== undefined) rawPatch.content = textArg(rawPatch.content);
      if(rawPatch.name !== undefined) rawPatch.name = textArg(rawPatch.name);
      if(Array.isArray(rawPatch.keys)) rawPatch.keys = rawPatch.keys.map(textArg);
      cur.data.entries[idx] = makeBookEntry(Object.assign({}, cur.data.entries[idx], rawPatch));
      applied.push({ op: kind, key: contentKeyOf(cur.data.entries[idx]) });
    } else if(kind === "removeEntry"){
      // 支持两种定位：`index`（工坊列表直接用它）或 `contentKey`（模型读到的签名）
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
  if(!applied.length) return { ok: true, book: cur, rev: bookRevOf(cur), applied, rejected, changed: false };
  // 0.29.6（审计 P2）：CAS 交给 writeBook（与宿主半同规；检查与写入必须基于同一次读盘）
  let saved;
  try{
    saved = await writeBook(gid, cur, typeof args.expectedBookRev === "number" ? args.expectedBookRev : null);
  }catch(e){
    if(e && e.code === "stale-rev"){
      return { ok: false, staleBookRev: true, expectedBookRev: e.expectedRev, actualBookRev: e.actualRev,
        error: "共享世界书已被外部修改（期望 rev=" + e.expectedRev + "，实际 rev=" + e.actualRev + "）—— 先 cc_get_shared_book 重新读一遍再改。" };
    }
    throw e;
  }
  return { ok: true, book: saved, rev: bookRevOf(saved), applied, rejected, changed: true };
}
/** 提升去重：把成员卡里重复的条目搬进共享书，并从各卡删掉（默认 dryRun，`apply:true` 才动手）。 */
async function promoteSharedBook(groupId, args){
  const gid = strictGroupId(groupId);
  if(!gid) return { ok: false, error: "groupId 不合法（只允许字母 / 数字 / _ / -）" };
  const found = await readBookRaw(gid);
  if(!found && !(await readGroupRaw(gid))) return { ok: false, error: "分组不存在: " + gid + "（组里没有卡，去重没有意义）" };
  let cur;
  if(found){ cur = normalizeBook(found.obj, gid); }
  else cur = await newBookFor(gid);   // 默认名 `<组名>·共享设定`（第二轮报告 4.2）
  const cards = await bookCardsFor(await groupMemberIds(gid));
  // 候选有两类：① 卡与卡之间重复（提升进书）；② 卡内条目与**共享书**逐字重复（书里已经有，只需清理卡内副本）。
  // ② 是 `cc_apply_shared_book` 回填卡之后的必然产物：卡里那份与共享书会**双重插入**，而此前两个工具都看不见它
  // （卡片之间没重复、书里也没重复）—— 第二轮报告 P1。
  const scan = scanSharedEntries(cards, cur.data.entries);
  const known = new Map(scan.candidates.concat(scan.bookDupes).map(c => [c.signature, c]));
  const requested = (Array.isArray(args.keys) && args.keys.length) ? args.keys.map(String)
    : scan.candidates.map(c => c.signature).concat(scan.bookDupes.map(c => c.signature));
  const unknownKeys = requested.filter(s => !known.has(s));
  const use = requested.filter(s => known.has(s));
  const bookSigs = new Set(cur.data.entries.map(contentKeyOf));
  const promoteSigs = use.filter(s => !bookSigs.has(s));   // 真·提升（书里还没有）
  const cleanSigs = use.filter(s => bookSigs.has(s));      // 书里已有 → 只删卡里那份，不再往书里加
  const plan = applyBookPromotion(cards, cur.data.entries, use);
  const summary = (g) => ({ kind: g.kind || "card-vs-card", signature: g.signature, name: g.name, cards: g.cards.length, cardNames: g.cardNames,
    chars: g.chars, savedChars: g.savedChars, nameMismatch: g.nameMismatch === true, keysMismatch: g.keysMismatch === true, preview: g.preview });
  if(args.apply !== true){
    return { ok: true, dryRun: true, changed: false, wouldPromote: promoteSigs.length, wouldClean: cleanSigs.length, unknownKeys, removedTotal: plan.removedTotal, savedChars: plan.savedChars,
      perCard: plan.cards.map(c => ({ id: c.id, name: c.name, removed: c.removed, left: c.entries.length })),
      candidates: scan.candidates.map(summary), bookDuplicates: scan.bookDupes.map(summary), stats: scan.stats, rev: bookRevOf(cur) };
  }
  // 这次删掉的条目里，有多少是「提升」（卡内副本搬进书）之外的**纯清理**（书里早就有）—— 报告 P1 要的可对账字段。
  const promotedCopies = cards.reduce((n, c) => n + (Array.isArray(c.entries) ? c.entries.filter(e => promoteSigs.indexOf(contentKeyOf(e)) >= 0).length : 0), 0);
  const cleaned = Math.max(0, plan.removedTotal - promotedCopies);
  // 记下「这次提升省了多少」——报告 4.3：去重完再查时 savedChars 已经是 0，收益就查不到了；
  // 存进 extensions.cc.lastPromote，让 cc_get_shared_book 能一直回显。
  const ccExt = Object.assign({}, (cur.data.extensions && cur.data.extensions.cc) || {}, {
    lastPromote: { savedChars: plan.savedChars, removed: plan.removedTotal, promoted: plan.promoted.length, cleaned, at: nowSec() },
  });
  // 0.29.6（审计 P2）：先预读要改的卡（只读），把读不到的记下来 —— 书已写、卡改不了时是
  // 「书有 + 卡也有副本」= 重复插入。顺序保持「先书后卡」（反过来会真丢数据）。
  const preflightFailed = [];
  for(const c of plan.cards){
    if(!c.removed) continue;
    try{ await readLibraryRaw(c.id); }
    catch(e){ preflightFailed.push({ id: c.id, name: c.name, error: String((e && e.message) || e) }); }
  }
  const skipIds = new Set(preflightFailed.map(x => x.id));
  const saved = await writeBook(gid, Object.assign({}, cur, {
    data: Object.assign({}, cur.data, {
      entries: plan.bookEntries,
      extensions: Object.assign({}, cur.data.extensions, { cc: ccExt }),
    }),
  }));
  const touched = [];
  for(const c of plan.cards){
    if(!c.removed || skipIds.has(c.id)) continue;
    try{
      const rawOne = await readLibraryRaw(c.id);
      const obj = JSON.parse(rawOne.raw);
      obj.draft.data.character_book = Object.assign({}, obj.draft.data.character_book, { entries: c.entries });
      if(obj.meta){ obj.meta.loreCount = c.entries.length; obj.meta.updatedAt = nowSec(); }   // 只动这两个字段，其余 meta 原样保留（B4 的教训）
      await writeFileAtomic(rawOne.path, JSON.stringify(obj, null, 2));
      touched.push({ id: c.id, name: c.name, removed: c.removed, left: c.entries.length });
    }catch(e){ touched.push({ id: c.id, name: c.name, error: String(e && e.message || e) }); }
  }
  const partial = preflightFailed.length > 0 || touched.some(t => !!t.error);
  return { ok: true, dryRun: false, changed: true, promoted: plan.promoted.length, cleaned, removedTotal: plan.removedTotal, savedChars: plan.savedChars, unknownKeys,
    partial, preflightFailed,
    retryHint: partial ? "共享书已更新，但列出的卡没改成功 —— 它们的副本还在（群聊里会双重插入）。修好那几张卡后重新跑一次（先 dryRun 再 apply）即可清掉。" : null,
    bookRev: bookRevOf(saved), bookEntries: saved.data.entries.length, perCard: touched,
    candidates: scan.candidates.map(summary), bookDuplicates: scan.bookDupes.map(summary), stats: scan.stats };
}
// —— 提升之后的「草稿同步」（用户报告的第 1 条）——
// 为什么必须有这一步：`cc_promote_shared_entries` 改的是**库里的卡**，而模型正在编辑的是**草稿**
// ——两个副本。库里那张卡的重复条目被删掉了，草稿里却还原样留着，模型接着调 cc_save_to_library
// 就会把重复**原样写回卡里**：刚做完的去重等于白做，而且全程零提示（测试里能直接看到
// 「simulate 同时命中 年表@card 与 年表@shared」就是这个状态）。
//
// 判据与库里那一次**完全相同**：内容已经进了共享书、且**逐字相符**。内容签名只用来筛候选，
// 绝不按哈希删数据（哈希碰撞不能变成删用户内容）——内容被改过的那几条一律不动，只报告。
/** 草稿里「与共享书逐字重复」的条目（`dupes`）与其余条目（`kept`）。纯函数，便于直接测。 */
function draftBookDupes(draftEntries, bookEntries){
  const book = new Map();
  (Array.isArray(bookEntries) ? bookEntries : []).forEach(e => {
    const content = String((e && e.content) == null ? "" : e.content);
    if(!content.trim()) return;
    const sig = contentKeyOf(e);
    if(!book.has(sig)) book.set(sig, content);
  });
  const dupes = [], kept = [];
  (Array.isArray(draftEntries) ? draftEntries : []).forEach(e => {
    const content = String((e && e.content) == null ? "" : e.content);
    if(content.trim() && book.get(contentKeyOf(e)) === content) dupes.push(e);
    else kept.push(e);
  });
  return { dupes, kept };
}
/**
 * 提升执行后同步草稿：若**当前草稿的来源卡正是这次被删过条目的卡之一**，就把草稿里那几条一起删掉。
 *
 * 两条出口：
 *  - `synced:true`  → 已同步（`removed` 条），模型可以放心 `cc_save_to_library`；
 *  - `remaining>0`  → 草稿里仍有 N 条与共享书重复（来源卡不适用，或内容被改过逐字比对不中）
 *    —— **不动手**，只把条数报回去，由调用方给出「保存前先 cc_load_from_library 重新载入」的警告。
 *
 * 并发安全：`getDraft()` 会以盘上 rev 为准自动重载，而「读草稿 → 过滤 → `setDraft`」之间
 * **没有任何 await**，所以别人的写入不会被半路覆盖（要么它在我读之前完成、要么在我写之后）。
 */
async function syncDraftAfterPromote(ctx, exec, groupId, promotedCardIds){
  const ids = (Array.isArray(promotedCardIds) ? promotedCardIds : []).map(String).filter(Boolean);
  const gid = safeGroupId(groupId) || String(groupId || "");
  const k = keyFor(ctx, exec);
  const origin = readOriginSync(k);
  const myCardId = (origin && origin.libraryId) ? String(origin.libraryId) : "";
  const applicable = !!myCardId && ids.indexOf(myCardId) >= 0;
  const found = gid ? await readBookRaw(gid) : null;
  if(!found) return { applicable, synced:false, removed:0, remaining:0, names:[], cardId: myCardId || null };
  const book = normalizeBook(found.obj, gid);
  let draft;
  try{ draft = getDraft(ctx, exec); }
  catch(e){ return { applicable, synced:false, removed:0, remaining:0, names:[], cardId: myCardId || null, error: String((e && e.message) || e) }; }
  const cb = (draft && draft.data && draft.data.character_book) || {};
  const entries = Array.isArray(cb.entries) ? cb.entries : [];
  const overlap = draftBookDupes(entries, book.data.entries);
  const names = overlap.dupes.map(e => String((e && e.name) || "").trim() || "（未命名）");
  if(!overlap.dupes.length) return { applicable, synced:false, removed:0, remaining:0, names:[], cardId: myCardId || null };
  if(!applicable) return { applicable:false, synced:false, removed:0, remaining: overlap.dupes.length, names, cardId: myCardId || null };
  try{
    const data = draft.data;
    const next = Object.assign({}, draft, { data: Object.assign({}, data, {
      character_book: Object.assign({}, cb, { entries: overlap.kept }),
    }) });
    setDraft(ctx, next, exec);   // 走同一套落盘 + rev 递增（N4：内容没变则一次都不写）
    return { applicable:true, synced:true, removed: overlap.dupes.length, remaining:0, names:[], cardId: myCardId };
  }catch(e){
    return { applicable:true, synced:false, removed:0, remaining: overlap.dupes.length, names, cardId: myCardId, error: String((e && e.message) || e) };
  }
}

/** 回填：把共享书条目合并进某张卡（同内容已存在则跳过）—— 给不支持全局世界书的客户端兜底。 */
async function applySharedBook(groupId, cardId, dryRun){
  const gid = strictGroupId(groupId);
  if(!gid) return { ok: false, error: "groupId 不合法（只允许字母 / 数字 / _ / -）" };
  const found = await readBookRaw(gid);
  if(!found) return { ok: false, notFound: true, error: "这个分组还没有共享世界书" };
  const cur = normalizeBook(found.obj, gid);
  if(!cardId) return { ok: false, needCard: true, error: "没有指定 cardId，当前草稿也没有来源卡（先保存到侧边栏）" };
  const rawOne = await readLibraryRaw(cardId);
  const obj = JSON.parse(rawOne.raw);
  const cardEntries = (obj.draft && obj.draft.data && obj.draft.data.character_book && Array.isArray(obj.draft.data.character_book.entries))
    ? obj.draft.data.character_book.entries : [];
  const merged = mergeBookEntries(cur.data.entries, cardEntries);
  if(dryRun) return { ok: true, dryRun: true, cardId, wouldAdd: merged.added.length, bookEntries: cur.data.entries.length, cardEntries: cardEntries.length };
  if(!merged.added.length) return { ok: true, cardId, added: 0, changed: false, loreCount: cardEntries.length };
  obj.draft.data.character_book = Object.assign({}, obj.draft.data.character_book, { entries: merged.entries });
  if(obj.meta){ obj.meta.loreCount = merged.entries.length; obj.meta.updatedAt = nowSec(); }
  await writeFile(rawOne.path, JSON.stringify(obj, null, 2), "utf8");
  return { ok: true, cardId, added: merged.added.length, changed: true, loreCount: merged.entries.length };
}

/**
 * 度量类工具的统一口径（0.10.0 起是 `groupScope()` 的薄包装，返回形状与 0.9.x 逐字一致）。
 *
 * 为什么当初单列一个函数：LLM 侧实测报告指出 —— 共享书改变了**数据的位置**，却没有改变工具的
 * **度量口径**；四个「读」类工具（simulate / lint / group_check / preview_export）全都默认
 * 「卡内 character_book 就是全部」，于是 simulate 把「会命中」判成「不会命中」（实测低估约 3 倍），
 * lint 的 worstCase 漏掉共享书里的 constant 条目，group_check 的群聊固定开销也只算了一半。
 * 现在「取作用域」只有 groupScope 一处、数字只有 groupMetrics 一处，这里只负责把书的字段摊平
 * 成调用方熟悉的 `{ bookName, entries, tokens, constantTokens }`。
 *
 * 没有来源卡 / 没有分组 / 该组还没有书 → 一律返回空（调用方无需自己判空）。
 */
async function sharedBookScopeFor(ctx, exec){
  const scope = await groupScope({ sessionKey: keyFor(ctx, exec) });
  const cardId = scope.cardId || "";
  const groupId = scope.groupId || "";
  if(!scope.book) return { cardId: cardId, groupId: groupId, bookName: "", rev: 0, entries: [], tokens: 0, constantTokens: 0 };
  const entries = scope.book.entries;
  return {
    cardId: cardId, groupId: groupId, bookName: scope.book.name, rev: scope.book.rev, entries: entries,
    tokens: lorebookTokens(entries),
    constantTokens: entries.filter(e => e.constant).reduce((n, e) => n + estimateTokens(e && e.content), 0),
    lastPromote: scope.book.lastPromote || null,
  };
}
/**
 * 本卡所属分组的共享世界书**是否已经覆盖了这五个维度** —— 决定「没显式传 autoLorebook 时」还要不要在
 * 卡内生成一份骨架副本。
 *
 * 为什么需要它（0.10.0 LLM 侧回归报告第三节，实测踩到）：`autoLorebook` 的默认值是**单卡时代**的 ——
 * 那时「生成骨架条目」是净收益。共享书上线后它变成净损失：用户只想改五维里的一个字，结果整套骨架被
 * 抄回卡里，正好抵消共享书的去重价值，还会立刻踩两条检查（卡内与书逐字重复 + 跨卡触发词冲突），
 * 而且新副本的 keys 只有维度名 —— 等于把当初修好的「实体词 keys」又退回成死条目。
 *
 * 判据**取窄**（宁可漏判、不可误判）：只看书里明确是维度条目的那些 —— 名字就是维度名，或 keys 命中
 * 维度名/英文维度名。真要卡内副本，显式传 `autoLorebook:true` 即可。
 */
async function sharedBookCoversDims(ctx, exec){
  const out = { covered: false, count: 0, bookName: "", names: [] };
  let scope = null;
  try{ scope = await sharedBookScopeFor(ctx, exec); }catch(e){ return out; }
  const entries = (scope && Array.isArray(scope.entries)) ? scope.entries : [];
  if(!entries.length) return out;
  const enKeys = WORLD_DIMS.map(d => DIM_EN[d]);
  const hits = entries.filter(e => {
    if(!e || e.enabled === false) return false;
    if(AUTO_NAMES.has(String(e.name || "").trim())) return true;
    const keys = (Array.isArray(e.keys) ? e.keys : []).map(k => String(k).trim().toLowerCase());
    return keys.some(k => WORLD_DIMS.indexOf(k) >= 0 || enKeys.indexOf(k) >= 0);
  });
  if(!hits.length) return out;
  return { covered: true, count: hits.length, bookName: String(scope.bookName || ""),
    names: hits.map(e => String(e.name || "")).filter(Boolean).slice(0, 6) };
}


export { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir, estimateTokensLite, relTypeOf, relLabel, nameOfNode, normalizeGroup, dupNodeName, validateGroupOp, applyGroupOps, outgoingEdgesOf, renderRelationsSection, spliceRelations, checkGroup, readGroupRaw, listGroups, writeGroup, groupMemberIds, libraryCardsFor, resolveGroupFor, groupScope, findGroupByName, groupSummaries, assignCardToGroup, deleteGroupWithMembers, libDirs, libDir, safeLibraryId, invalidLibraryId, libraryFailure, ensureLibDir, readLibraryRaw, makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry, deleteLibraryEntry, renameLibraryEntry, patchLibraryMeta, BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry, bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor, defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion, bookEntryBrief, bookBrief, patchSharedBook, promoteSharedBook, draftBookDupes, syncDraftAfterPromote, applySharedBook, sharedBookScopeFor, sharedBookCoversDims };
