/**
 * 宿主半的分组域（0.36.0 第 2 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * 分组文件 `<主根>/cc-groups/<safeId>.json`：节点（卡 / NPC）+ 边（关系）+ rev。
 * 成员列表**不存这里** —— 由库条目的 `meta.groupId` 派生（单一真源，避免双写漂移）。
 *
 * 分层（0.29.6 审计结论，别合并）：
 *   · `safeGroupId`   —— 宽松清洗，只用于「已经在我们这边的数据」（读盘归一化、内部拼路径）；
 *   · `strictGroupId` —— 外部（客户端 / 模型）显式传入的 id 必须原样合法，否则返回 ""。
 * 只靠清洗会让 `"a/b"` 撞进 `ab.json`；只靠拒绝又会让 id 非法的存量文件归一化成空组。
 *
 * ⚠️ 与工具半 `lib/agent-store.js` 逐字同构（同一套 rev CAS 与原子写）。
 */


import { mkdir, readdir, readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { nowSec, dataRoots, writeFileAtomic } from "./shared.js";
// 纯函数与常量都在两半共用的模块里：token 估算与体检走 group-layer，关系类型走 relations。
import { estimateTokens, runGroupChecks } from "../group-layer.js";
import { REL_TYPES, relTypeOf, dupNodeName } from "../relations.js";

function groupDirs(){ return dataRoots("cc-groups"); }
function groupDir(){ return groupDirs()[0]; }
/** 分组 id 只允许 [A-Za-z0-9_-]：它直接进文件名，必须挡住路径穿越。 */
function safeGroupId(id){
  return String(id == null ? "" : id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
}
/**
 * 分组 id 的**严格**校验（0.29.6，审计 P2）—— 与 `safeGroupId` 的分工：
 *   · `safeGroupId`：宽松清洗，只用于「已经在我们这边的数据」（读盘归一化、内部拼路径兜底）；
 *   · `strictGroupId`：外部显式传入的 id（客户端 / 模型）必须**原样合法**，不合法返回 ""。
 *
 * 为什么不能统一改成拒绝：`safeGroupId` 有 30+ 个调用点，其中 `normalizeGroup` 用它归一化
 * **读盘数据** —— 改成拒绝会让 id 非法的存量文件归一化成空 id，组直接「消失」。
 * 而只靠清洗又有真问题：`"a/b"` 会被清洗成 `ab`，与真正的 `ab` 撞同一个文件；
 * `""` / 全非法字符会落成 `<dir>/.json` 隐藏文件，谁都不认领。
 */
function strictGroupId(id){
  const s = String(id == null ? "" : id);
  return /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "";
}
function groupPath(id){ return join(groupDir(), safeGroupId(id) + ".json"); }
function newGroupId(){ return Date.now() + "-" + Math.random().toString(36).slice(2, 6); }
async function ensureGroupDir(){ try{ await mkdir(groupDir(), { recursive: true }); }catch{} }

/** 粗略 token 估算：委托 lib/group-layer.js 的 estimateTokens（两半共用一份，不再各写一遍）。 */
function estimateTokensLite(text){ return estimateTokens(text); }
/**
 * 结构兜底（沿用 0.7.1 B1 的教训：外部改坏的文件不能让 undefined 漏进返回值）。
 * ⚠️ **不丢弃端点不存在的边** —— 那是用户数据，破坏它比报错更糟；体检会报 dangling-edge、
 * 渲染时会自动跳过。
 */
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
/** 单条 op 的合法性（纯函数）。返回错误文案，null = 通过。 */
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
/** 应用 ops（纯函数）：返回 {group, applied, rejected:[{op,error}]}；不修改入参。 */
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
 * 跨卡体检（纯函数）。members / cards 由调用方给：
 *   members = 组内卡的 id 列表；cards = [{id, name, description, constantTokens, tokenBudget}]
 *
 * 0.10.0：实现搬进 lib/group-layer.js 的 `runGroupChecks()`（检查注册表，与预设半共用同一个文件）。
 * 这里保留旧签名与返回形状（issues[].level/code/message/refs + stats），所以既有调用点与测试都不用改；
 * 新检查项只往那里的 GROUP_CHECKS 加一项。opts.checks 可只跑指定类别。
 */
function checkGroup(group, members, cards, sharedEntries, opts){
  const o = opts || {};
  return runGroupChecks({ group: normalizeGroup(group), members: members, cards: cards,
    sharedEntries: sharedEntries, metrics: o.metrics || null, scope: o.scope || null,
    opts: { checks: o.checks } });
}

/** 读分组：主根优先，回退旧根（与角色库同规）。 */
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
      try{
        const obj = JSON.parse(await readFile(join(dir, f), "utf8"));
        seen.set(id, normalizeGroup(obj));
      }catch{}
    }
  }
  return [...seen.values()].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
/** 写分组：读盘上 rev 再 +1（与 persistDraftSync 同思路），只写主根。 */
async function writeGroup(group, expectedRev){
  await ensureGroupDir();
  const cur = normalizeGroup(group);
  const prev = await readGroupRaw(cur.id);
  const prevRev = (prev && prev.obj && typeof prev.obj.rev === "number") ? prev.obj.rev : 0;
  // 0.29.6（审计 P2）：把「我读到的 rev」当 CAS 前提传进来。以前是端点拿读到的 rev 比对、
  // writeGroup 内部**再读一次盘** +1 —— 两次读之间有人写入时，两个请求都能通过（乐观锁形同虚设）。
  if(expectedRev != null && prevRev !== expectedRev){
    throw Object.assign(new Error("分组已被外部修改（期望 rev=" + expectedRev + "，实际 rev=" + prevRev + "）—— 先重新读取再改"),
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
/** 删除：两个根里的同名副本都删（否则回退读会把刚删的组「复活」，与 deleteLibraryEntry 同规）。 */
async function deleteGroupFile(id){
  const file = safeGroupId(id) + ".json";
  let removed = 0;
  for(const dir of groupDirs()){
    try{ await unlink(join(dir, file)); removed++; }catch{}
  }
  return removed;
}

export { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir, estimateTokensLite, normalizeGroup, validateGroupOp, applyGroupOps, checkGroup, readGroupRaw, listGroups, writeGroup, deleteGroupFile };
