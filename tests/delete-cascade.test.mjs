/**
 * 0.42.3 删卡级联收口守卫（Issue：删卡 bug 反复出现）。
 *
 * 要钉住的不变式：
 *   ① 工具半与宿主半共用同一个 `deleteCardCascade`，两边都不再自己决定清不清草稿；
 *   ② 删来源卡：先删库卡 → 失效指纹 → 清空草稿（含 origin/lock）→ 降级关系节点 → 数剩余；
 *   ③ 删无关卡：不清草稿，关系节点 orphanOf 保留节点自己的名字（不拿当前草稿来源卡的名字）；
 *   ④ 删除失败（不存在）中途停止：草稿 / 关系节点 / 列表一律不碰；
 *   ⑤ 可选 draftSnapshot 原样带回客户端（宿主权威快照）；
 *   ⑥ orphan 节点变换只在 relations.js 定义一份。
 */
import { check, finish, readRepo } from './harness.mjs';
import { deleteCardCascade } from '../lib/card-deletion.js';

function fixture(origin, opts) {
  const o = opts || {};
  const log = [];
  const calls = { clear: 0, orphanName: null, snapshotKey: null };
  const ports = {
    readOrigin(key) { log.push('readOrigin:' + key); return origin; },
    async deleteEntry(id) { log.push('deleteEntry:' + id); if (o.failDelete) throw Object.assign(new Error('not found'), { code: 'ENOENT' }); },
    invalidateFingerprint(id) { log.push('invalidate:' + id); },
    async clearDraftForDeletedOrigin(key) { log.push('clearDraft:' + key); calls.clear += 1; return true; },
    async orphanCardNodes(id, cardName) { log.push('orphan:' + id); calls.orphanName = cardName; return ['g1']; },
    async listEntries() { log.push('listEntries'); return [{ id: 'left-1' }]; },
    async draftSnapshot(key) { log.push('snapshot:' + key); calls.snapshotKey = key; return { draft: { data: { name: '' } }, draftStatus: { rev: 9, lock: null }, originId: null, originFingerprint: null }; },
  };
  return { log, ports, calls };
}

// —— ① 来源卡：完整级联顺序与权威结果 ——
{
  const f = fixture({ libraryId: 'lib-1', name: '甲卡' });
  const r = await deleteCardCascade(f.ports, { sessionKey: 'sess-1', id: 'lib-1' });
  check('① 删来源卡的级联顺序：读 origin → 删库卡 → 失效指纹 → 清草稿 → orphan 关系节点 → 列剩余 → 快照',
    f.log.join('|') === 'readOrigin:sess-1|deleteEntry:lib-1|invalidate:lib-1|clearDraft:sess-1|orphan:lib-1|listEntries|snapshot:sess-1',
    f.log.join('|'));
  check('①b 权威结果同时给出 originCleared / draftCleared / draftDetached / remaining / groupsTouched',
    r.id === 'lib-1' && r.originCleared === true && r.draftCleared === true && r.draftDetached === true
      && r.remaining === 1 && JSON.stringify(r.groupsTouched) === JSON.stringify(['g1']),
    JSON.stringify(r));
  check('①c 宿主可选草稿快照被原样带出（draft / draftStatus / originId / originFingerprint）',
    r.draft && r.draft.data.name === '' && r.draftStatus && r.draftStatus.rev === 9 && r.originId === null
      && r.originFingerprint === null && f.calls.snapshotKey === 'sess-1', JSON.stringify({ draft: r.draft, status: r.draftStatus }));
  check('①d 删来源卡时 orphan 用的是来源 sidecar 记下的被删卡名字', f.calls.orphanName === '甲卡', String(f.calls.orphanName));
}

// —— ② 非来源卡：不清草稿；orphan 不拿当前草稿来源卡的名字 ——
{
  const f = fixture({ libraryId: 'lib-2', name: '当前草稿的来源卡' });
  const r = await deleteCardCascade(f.ports, { sessionKey: 'sess-2', id: 'lib-1' });
  check('② 删无关卡：clearDraftForDeletedOrigin 一次都不调，originCleared / draftCleared 为 false',
    f.calls.clear === 0 && r.originCleared === false && r.draftCleared === false && r.draftDetached === false,
    JSON.stringify({ clearCalls: f.calls.clear, originCleared: r.originCleared, draftCleared: r.draftCleared }));
  check('②b 删无关卡的 orphan 名字传空串（让节点保留自己的名字），不是当前草稿来源卡名',
    f.calls.orphanName === '', JSON.stringify(f.calls.orphanName));
}

// —— ③ 删除失败：后续级联一律不执行 ——
{
  const f = fixture({ libraryId: 'lib-1', name: '甲卡' }, { failDelete: true });
  let err = null;
  try { await deleteCardCascade(f.ports, { sessionKey: 'sess-1', id: 'lib-1' }); } catch (e) { err = e; }
  check('③ 删除失败：只执行 readOrigin + deleteEntry 就中止，草稿 / 指纹 / 关系节点 / 列表 / 快照都不碰',
    !!err && err.code === 'ENOENT' && f.log.join('|') === 'readOrigin:sess-1|deleteEntry:lib-1',
    f.log.join('|'));
}

// —— ④ 架构守卫：策略只有一份 ——
{
  const host = readRepo('lib/host/dispatch.js');
  const tool = readRepo('lib/tools/library.js');
  const rels = readRepo('lib/relations.js');
  const hostOps = readRepo('lib/host/store-ops.js');
  const agentStore = readRepo('lib/agent-store.js');
  check('④ 宿主 RPC 与预设工具都调用 lib/card-deletion.js 的 deleteCardCascade（不再各自拼删卡流程）',
    /import \{ deleteCardCascade \} from "\.\.\/card-deletion\.js"/.test(host)
      && /import \{ deleteCardCascade \} from "\.\.\/card-deletion\.js"/.test(tool)
      && /deleteCardCascade\(\{/.test(host) && /deleteCardCascade\(\{/.test(tool), '');
  check('④b 关系节点降级的纯变换只在 relations.js 定义一份（两半都 import orphanCardNodesOf）',
    /function orphanCardNodesOf\(/.test(rels)
      && !/function orphanCardNodesOf\(/.test(hostOps) && !/function orphanCardNodesOf\(/.test(agentStore)
      && /orphanCardNodesOf\(g, cardId/.test(hostOps) && /orphanCardNodesOf\(g, cardId/.test(agentStore), '');
}

finish();
