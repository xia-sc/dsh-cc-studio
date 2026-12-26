/**
 * 宿主半 · 删除前影响预检 / 已删快照列表 / 从快照恢复（0.46.0 / Issue #22）。
 * 以对象展开方式并入 lib/host/dispatch.js 的 ENDPOINTS，避免把 dispatch.js 撑过 935 行预算。
 */
import { join } from "node:path";
import { nowSec, ok, fail, writeFileAtomic } from "./shared.js";
import { libDir, ensureLibDir, safeLibraryId, loadLibraryEntry, listLibraryEntries,
  invalidateLibraryFingerprint } from "./library.js";
import { listGroups, writeGroup } from "./groups.js";
import { readBookRaw, normalizeBook } from "./books.js";
import { draftKeyFrom, readDraftOrigin } from "./drafts.js";
import { readDeletedSnapshot, listDeletedSnapshots, removeDeletedSnapshot, deletionImpact } from "../deleted-cards.js";

const deletedEndpoints = {
  "cc_deletePreview": async (ctx, args, signal) => {
    const id = safeLibraryId(args && args.id);
    if(!id) return fail("invalid-id", "id 必填且只允许字母 / 数字 / _ / -");
    let entry; try{ entry = await loadLibraryEntry(id); }catch(e){ return fail("not-found", "找不到已存角色：" + id); }
    const groups = await listGroups();
    const bookCounts = {};
    for(const g of groups){
      try{ const raw = await readBookRaw(g.id); bookCounts[g.id] = raw ? normalizeBook(raw.obj, g.id).data.entries.length : 0; }catch(e){ bookCounts[g.id] = 0; }
    }
    const entries = await listLibraryEntries();
    const origin = readDraftOrigin(draftKeyFrom(ctx, args));
    return ok(deletionImpact({ id: id, entry: entry, groups: groups, bookEntriesOf: (gid) => bookCounts[gid] || 0,
      originId: origin && origin.libraryId, remaining: Math.max(0, entries.length - 1) }));
  },
  "cc_listDeletedLibrary": async (ctx, args, signal) => ok({ snapshots: listDeletedSnapshots(libDir()) }),
  "cc_restoreDeletedLibrary": async (ctx, args, signal) => {
    const snapshotId = args && args.snapshotId;
    const snap = readDeletedSnapshot(libDir(), snapshotId);
    if(!snap) return fail("not-found", "找不到已删除快照：" + String(snapshotId || ""));
    const id = safeLibraryId(snap.id);
    if(!id) return fail("invalid-id", "快照里的角色 id 无效");
    let exists = false; try{ await loadLibraryEntry(id); exists = true; }catch(e){}
    if(exists) return fail("already-exists", "角色库里已有同 id 的角色，未覆盖：" + id);
    const entry = snap.entry;
    if(!entry || !entry.draft) return fail("invalid-snapshot", "快照缺少卡内容");
    const meta = Object.assign({}, entry.meta || {}, { id: id, updatedAt: nowSec() });
    await ensureLibDir();
    await writeFileAtomic(join(libDir(), id + ".json"), JSON.stringify({ id: id, meta: meta, draft: entry.draft }, null, 2));
    invalidateLibraryFingerprint(id);
    // 删除时被降级为 orphan 的卡节点按快照里的 groupId+nodeIds 挂回这张卡（边/节点原本就在原分组里）。
    let relationsRestored = 0; const groupsTouched = [];
    if(Array.isArray(snap.affected) && snap.affected.length){
      const groups = await listGroups();
      for(const a of snap.affected){
        const g = groups.find(x => String(x.id) === String(a.groupId)); if(!g) continue;
        let hit = false;
        (g.nodes || []).forEach(n => { if(n && Array.isArray(a.nodeIds) && a.nodeIds.indexOf(String(n.id)) >= 0 && n.cardId == null){ n.cardId = id; delete n.orphanOf; hit = true; relationsRestored++; } });
        if(hit){ await writeGroup(g); groupsTouched.push(g.id); }
      }
    }
    removeDeletedSnapshot(libDir(), snap.snapshotId);
    return ok({ restored: true, snapshotId: snap.snapshotId, id: id, name: meta.name || "", relationsRestored: relationsRestored, groupsTouched: groupsTouched });
  },
};

export { deletedEndpoints };
