/**
 * 删除前快照 / 影响摘要（0.46.0 / Issue #22）。
 * 删一张库卡前写一份可恢复快照（原 entry + 被降级为 orphan 的卡节点清单），宿主与工具半共用同一套
 * 文件格式与目录：`<主库目录>/deleted/<snapshotId>.json`（只写主根；快照 id 由本模块生成）。
 * 这里只做纯数据 / 文件操作，不碰草稿与库列表；文件名为生成的安全 id，外部 snapshotId 先过正则。
 */
import { mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const SNAP_ID_RE = /^dl-[a-z0-9-]{6,40}$/;
function safeSnapshotId(id){ const s = String(id == null ? "" : id); return SNAP_ID_RE.test(s) ? s : ""; }
function snapshotDirOf(libDir){ return join(libDir, "deleted"); }
function entriesCountOfDraft(draft){
  const data = (draft && draft.data) || {};
  return (data.character_book && Array.isArray(data.character_book.entries)) ? data.character_book.entries.length : 0;
}
function buildDeletionSnapshot({ id, name, entry, groups, nowMs }){
  const sid = String(id == null ? "" : id);
  const affected = [];
  (Array.isArray(groups) ? groups : []).forEach(g => {
    const nodeIds = (Array.isArray(g && g.nodes) ? g.nodes : []).filter(n => n && n.kind === "card" && String(n.cardId) === sid).map(n => String(n.id));
    if(nodeIds.length) affected.push({ groupId: String(g.id), nodeIds });
  });
  const stamp = Number(nowMs) || Date.now();
  return { version: 1, snapshotId: "dl-" + stamp.toString(36) + "-" + Math.random().toString(36).slice(2, 7), id: sid,
    name: String(name || "").slice(0, 80), deletedAt: Math.floor(stamp / 1000), entry: JSON.parse(JSON.stringify(entry)), affected };
}
/** 写快照（.tmp + rename 原子写）。libDir = 角色库目录（<DSH_HOME>/cc-library）。 */
function writeDeletedSnapshot(libDir, snap){
  const dir = snapshotDirOf(libDir); mkdirSync(dir, { recursive: true });
  const sid = safeSnapshotId(snap && snap.snapshotId); if(!sid) throw new Error("无效的快照 id");
  const path = join(dir, sid + ".json");
  writeFileSync(path + ".tmp", JSON.stringify(snap, null, 2), "utf8"); renameSync(path + ".tmp", path);
  return { snapshotId: sid, deletedAt: snap.deletedAt, name: snap.name || "", entries: entriesCountOfDraft(snap.entry && snap.entry.draft) };
}
function readDeletedSnapshot(libDir, snapshotId){
  const sid = safeSnapshotId(snapshotId); if(!sid) return null;
  try{ const obj = JSON.parse(readFileSync(join(snapshotDirOf(libDir), sid + ".json"), "utf8")); return obj && obj.snapshotId === sid ? obj : null; }catch(e){ return null; }
}
function removeDeletedSnapshot(libDir, snapshotId){
  const sid = safeSnapshotId(snapshotId); if(!sid) return false;
  try{ unlinkSync(join(snapshotDirOf(libDir), sid + ".json")); return true; }catch(e){ return false; }
}
function listDeletedSnapshots(libDir){
  let files = []; try{ files = readdirSync(snapshotDirOf(libDir)); }catch(e){ return []; }
  const out = [];
  files.forEach(f => {
    if(!f.endsWith(".json")) return; const sid = f.replace(/\.json$/, ""); if(!safeSnapshotId(sid)) return;
    try{ const obj = JSON.parse(readFileSync(join(snapshotDirOf(libDir), f), "utf8"));
      if(!obj || obj.snapshotId !== sid) return;
      out.push({ snapshotId: sid, id: obj.id, name: obj.name || "", deletedAt: obj.deletedAt || 0,
        entries: entriesCountOfDraft(obj.entry && obj.entry.draft),
        relationNodes: (Array.isArray(obj.affected) ? obj.affected : []).reduce((n, a) => n + ((a && Array.isArray(a.nodeIds)) ? a.nodeIds.length : 0), 0) });
    }catch(e){}
  });
  out.sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  return out;
}
/** 删除前影响摘要（纯函数，宿主预检端点用）：分组 / 共享书 / 关系节点与边 / 是否当前草稿来源 / 删后剩余。 */
function deletionImpact({ id, entry, groups, bookEntriesOf, originId, remaining }){
  const sid = String(id);
  const data = (entry && entry.draft && entry.draft.data) || {};
  const name = String((entry && entry.meta && entry.meta.name) || data.name || "");
  const gs = Array.isArray(groups) ? groups : [];
  const byId = new Map(); gs.forEach(g => byId.set(String(g.id), g));
  const gates = new Set(); if(entry && entry.meta && entry.meta.groupId) gates.add(String(entry.meta.groupId));
  gs.forEach(g => (Array.isArray(g && g.nodes) ? g.nodes : []).forEach(n => { if(n && n.kind === "card" && String(n.cardId) === sid) gates.add(String(g.id)); }));
  let relationNodes = 0, relationEdges = 0; const groupRows = [];
  gates.forEach(gid => {
    const g = byId.get(gid); const nodeIds = new Set();
    (Array.isArray(g && g.nodes) ? g.nodes : []).forEach(n => { if(n && n.kind === "card" && String(n.cardId) === sid){ nodeIds.add(String(n.id)); relationNodes++; } });
    let edges = 0; (Array.isArray(g && g.edges) ? g.edges : []).forEach(e => { if(nodeIds.has(String(e.from)) || nodeIds.has(String(e.to))) edges++; });
    relationEdges += edges;
    const sharedBookEntries = typeof bookEntriesOf === "function" ? (Number(bookEntriesOf(gid)) || 0) : 0;
    groupRows.push({ id: gid, name: g ? String(g.name || "") : gid, exists: !!g, nodes: nodeIds.size, edges: edges, sharedBookEntries: sharedBookEntries, hasSharedBook: sharedBookEntries > 0 });
  });
  return { id: sid, name: name, entries: entriesCountOfDraft(data ? entry.draft : null), remaining: remaining,
    groups: groupRows, groupCount: groupRows.length, relationNodes: relationNodes, relationEdges: relationEdges,
    currentDraftFromCard: !!(originId && String(originId) === sid) };
}

export { safeSnapshotId, snapshotDirOf, buildDeletionSnapshot, writeDeletedSnapshot, readDeletedSnapshot, removeDeletedSnapshot, listDeletedSnapshots, deletionImpact };
