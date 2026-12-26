/**
 * GitHub Issue #22 回归测试（0.46.0）：删除前影响摘要 + 删除前自动快照 / 从快照恢复。
 *
 * 修法：
 *   · 宿主新增 cc_deletePreview：返回卡名 / id / 世界书条数 / 分组与共享书条数 / 关系节点与边数量 /
 *     是否当前草稿来源 / 删除后剩余；纯只读，不写任何文件。
 *   · 宿主 cc_deleteFromLibrary 与工具 cc_delete_from_library 删除前都会写可恢复快照
 *     `<主库目录>/deleted/<snapshotId>.json`（原 entry + 受影响的卡节点清单）；快照失败则中止删除。
 *   · 宿主新增 cc_listDeletedLibrary / cc_restoreDeletedLibrary：列表 + 按快照恢复（同 id / 名称 / 世界书 /
 *     分组归属 / 关系节点 cardId 重挂；已存在同 id 不覆盖；成功后移除快照）。
 *   · 客户端在确认框前展示影响摘要并在删除后提示可恢复（见 tests/issue-29 的文案与流程断言）。
 * 运行：node tests/issue-22.test.mjs
 */
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-22-'));
process.env.DSH_HOME = tmpHome; process.env.HOME = tmpHome; process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const host = await import('../lib/index.js');
import { check, finish, readRepo } from './harness.mjs';

let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => {}; } } },
});
async function rpc(endpoint, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'i22-' + endpoint, method: endpoint, payload: { args: args || {} } }),
  }));
  return (JSON.parse(await res.text()) || {}).result || {};
}
function card(name, entries) {
  return {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name, description: name + '的简介。', personality: '安静。', scenario: '测试场景。',
      first_mes: '[时间：2026-01-01 08:00]\n开场。', alternate_greetings: [], group_only_greetings: [],
      system_prompt: '', post_history_instructions: '', mes_example: '', tags: [],
      character_book: { name: name + '的书', description: '', scan_depth: 4, token_budget: 1200, recursive_scanning: false, extensions: {}, entries: entries || [] },
      extensions: {},
    },
  };
}
const E = (n) => ({ id: n, name: '条目' + n, keys: ['实体' + n], content: '@@depth 4\n条目' + n + '的正文。', enabled: true, constant: n === 1, insertion_order: n - 1 });

// —— 搭数据：三张卡；甲卡 / 乙卡在「灯塔组」，甲卡有 1 个卡节点、2 条关系边，组有 3 条共享书条目；丙卡无分组 ——
await host.saveLibraryEntry(card('甲卡', [E(1), E(2)]), { id: 'card-a' });
await host.saveLibraryEntry(card('乙卡', [E(1)]), { id: 'card-b' });
await host.saveLibraryEntry(card('丙卡', [E(1)]), { id: 'card-c' });
await host.writeGroup(host.normalizeGroup({ id: 'grp-a', name: '灯塔组', nodes: [
  { id: 'n1', kind: 'card', cardId: 'card-a', name: '甲卡' },
  { id: 'n2', kind: 'npc', name: '灯塔老人' },
  { id: 'n3', kind: 'card', cardId: 'card-b', name: '乙卡' },
], edges: [
  { id: 'e1', from: 'n1', to: 'n2', type: 'friend' },
  { id: 'e2', from: 'n3', to: 'n1', type: 'rival' },
  { id: 'e3', from: 'n3', to: 'n2', type: 'mentor' },
] }));
await host.assignCardToGroup('card-a', 'grp-a');
await host.assignCardToGroup('card-b', 'grp-a');
await host.writeBook('grp-a', { spec: 'lorebook_v3', data: { name: '灯塔组·共享设定', description: '', scan_depth: 4, token_budget: 1200, recursive_scanning: false, extensions: {}, entries: [
  { id: 1, name: '共享年表', keys: ['旧灯塔'], content: '共享年表内容。', enabled: true, insertion_order: 0 },
  { id: 2, name: '共享地理', keys: ['海岬'], content: '共享地理内容。', enabled: true, insertion_order: 1 },
  { id: 3, name: '共享日常', keys: ['交接班'], content: '共享日常内容。', enabled: true, insertion_order: 2 },
] } });
host.writeDraftOrigin('s-a', 'card-a', '甲卡');
host.setDraftFor('s-a', card('甲卡', [E(1), E(2)]));

// ——————————————————————————————————————————————————————————————
// ① 删除前影响摘要（只读预检）
// ——————————————————————————————————————————————————————————————
const libBefore = JSON.stringify(host.listLibraryEntries ? await host.listLibraryEntries() : null);
const groupBefore = JSON.stringify(await host.readGroupRaw('grp-a'));
const bookBefore = JSON.stringify(await host.readBookRaw('grp-a'));
let pv = await rpc('cc_deletePreview', { id: 'card-a', sessionId: 's-a' });
const v = pv.value || {};
check('①a 甲卡预检成功：卡名 / id / 世界书 2 条 / 删后剩余 2 张 / 当前草稿正是这张卡',
  pv.ok === true && v.id === 'card-a' && v.name === '甲卡' && v.entries === 2 && v.remaining === 2 && v.currentDraftFromCard === true,
  JSON.stringify(pv).slice(0, 200));
const gA = (v.groups || [])[0] || {};
check('①b 影响摘要含分组与共享书：灯塔组 / 共享书 3 条 / 本卡 1 个节点 / 2 条关系边（合计 relationNodes=1 relationEdges=2）',
  v.groupCount === 1 && gA.id === 'grp-a' && gA.name === '灯塔组' && gA.nodes === 1 && gA.edges === 2
    && gA.sharedBookEntries === 3 && gA.hasSharedBook === true && v.relationNodes === 1 && v.relationEdges === 2,
  JSON.stringify({ groups: v.groups, rn: v.relationNodes, re: v.relationEdges }));
let pv2 = await rpc('cc_deletePreview', { id: 'card-b', sessionId: 's-b' });
const v2 = pv2.value || {};
check('①c 乙卡预检：同组（共享书 3 条）/ 本卡 1 个节点 / 2 条边 / currentDraftFromCard=false',
  pv2.ok === true && v2.currentDraftFromCard === false && v2.remaining === 2 && v2.groupCount === 1
    && v2.relationNodes === 1 && v2.relationEdges === 2 && v2.groups[0].sharedBookEntries === 3,
  JSON.stringify(v2).slice(0, 180));
let pv3 = await rpc('cc_deletePreview', { id: 'card-c', sessionId: 's-c' });
const v3 = pv3.value || {};
check('①d 丙卡预检：未加入任何分组 / 无共享书 / 0 关系节点与边 / currentDraftFromCard=false',
  pv3.ok === true && v3.groupCount === 0 && Array.isArray(v3.groups) && v3.groups.length === 0
    && v3.relationNodes === 0 && v3.relationEdges === 0 && v3.currentDraftFromCard === false && v3.remaining === 2,
  JSON.stringify(v3).slice(0, 160));
const pvBad = await rpc('cc_deletePreview', { id: 'no-such-card' });
check('①e 不存在的 id / 非法 id：预检失败（不抛错、不写任何东西）', pvBad.ok === false && (await rpc('cc_deletePreview', { id: '../x' })).ok === false, '');
check('①f 预检是纯只读：库列表 / 分组 / 共享书内容不变，且还没有任何快照',
  JSON.stringify(await host.listLibraryEntries()) === libBefore
    && JSON.stringify(await host.readGroupRaw('grp-a')) === groupBefore
    && JSON.stringify(await host.readBookRaw('grp-a')) === bookBefore
    && (await rpc('cc_listDeletedLibrary', {})).value.snapshots.length === 0, '');

// ——————————————————————————————————————————————————————————————
// ② 删除自动快照 → 级联照旧 → 可从快照恢复（同 id / 名称 / 世界书 / 分组 / 关系节点）
// ——————————————————————————————————————————————————————————————
let del = await rpc('cc_deleteFromLibrary', { id: 'card-a', sessionId: 's-a' });
const snapId = del.value && del.value.snapshot && del.value.snapshot.snapshotId;
check('②a 删除成功且回包带 snapshot 信息：snapshotId=dl-…、entries=2；原有删除结果字段（remaining/originCleared/draftCleared）不变',
  del.ok === true && /^dl-[a-z0-9-]+$/.test(String(snapId || '')) && del.value.snapshot.entries === 2
    && del.value.remaining === 2 && del.value.originCleared === true && del.value.draftCleared === true,
  JSON.stringify({ snap: del.value && del.value.snapshot, remaining: del.value && del.value.remaining }).slice(0, 200));
check('②b 快照文件落盘在 <主库目录>/deleted/<snapshotId>.json，且库里已无甲卡',
  readdirSync(join(tmpHome, 'cc-library', 'deleted')).includes(snapId + '.json')
    && !(await host.listLibraryEntries()).some(e => e.id === 'card-a') && (await host.listLibraryEntries()).length === 2, '');
let lb = await rpc('cc_listDeletedLibrary', {});
check('②c 最近删除列表：1 条 {snapshotId, id=card-a, name=甲卡, entries=2, relationNodes=1}，按删除时间倒序',
  lb.ok === true && lb.value.snapshots.length === 1 && lb.value.snapshots[0].snapshotId === snapId
    && lb.value.snapshots[0].id === 'card-a' && lb.value.snapshots[0].name === '甲卡'
    && lb.value.snapshots[0].entries === 2 && lb.value.snapshots[0].relationNodes === 1,
  JSON.stringify(lb.value && lb.value.snapshots));
const groupAfterDel = await host.readGroupRaw('grp-a');
const gAfter = groupAfterDel && groupAfterDel.obj;
const n1After = gAfter.nodes.find(n => n.id === 'n1'), n3After = gAfter.nodes.find(n => n.id === 'n3');
check('②d 删除级联照旧：n1 降级为 orphan（cardId 清空、orphanOf=甲卡），n3 与 3 条边都保留；共享书仍保留 3 条',
  n1After.cardId == null && n1After.orphanOf === '甲卡' && n3After.cardId === 'card-b'
    && gAfter.edges.length === 3 && (await host.readBookRaw('grp-a')).obj.data.entries.length === 3, '');

const restore = await rpc('cc_restoreDeletedLibrary', { snapshotId: snapId });
check('③a 从快照恢复成功：restored=true、同 id=card-a、name=甲卡、relationsRestored=1',
  restore.ok === true && restore.value.restored === true && restore.value.id === 'card-a' && restore.value.name === '甲卡' && restore.value.relationsRestored === 1,
  JSON.stringify(restore).slice(0, 200));
const restoredEntry = await host.loadLibraryEntry('card-a');
check('③b 恢复后的库卡与原快照等价：名称 / 世界书 2 条（keys/content/constant 都在）/ meta.groupId=grp-a',
  restoredEntry.meta.name === '甲卡' && restoredEntry.meta.groupId === 'grp-a'
    && restoredEntry.draft.data.character_book.entries.length === 2
    && JSON.stringify(restoredEntry.draft.data.character_book.entries.map(e => ({ k: e.keys, c: e.content, ct: !!e.constant })))
      === JSON.stringify([E(1), E(2)].map(e => ({ k: e.keys, c: e.content, ct: !!e.constant }))), '');
const gRestored = (await host.readGroupRaw('grp-a')).obj;
const n1R = gRestored.nodes.find(n => n.id === 'n1');
check('③c 恢复后关系节点重新挂回 card-a（orphanOf 清掉）、边仍 3 条、共享书不变；快照从列表中移除',
  n1R.cardId === 'card-a' && !n1R.orphanOf && gRestored.edges.length === 3
    && (await host.listLibraryEntries()).length === 3
    && (await rpc('cc_listDeletedLibrary', {})).value.snapshots.length === 0, '');
check('③d 同一快照不能重复恢复（已移除 → not-found），也不能用非法 snapshotId 路径穿越',
  (await rpc('cc_restoreDeletedLibrary', { snapshotId: snapId })).ok === false
    && (await rpc('cc_restoreDeletedLibrary', { snapshotId: '../../cc-library/card-b' })).ok === false && (await host.listLibraryEntries()).length === 3, '');

// ——————————————————————————————————————————————————————————————
// ④ 已存在同 id 时不覆盖（删除后手工重建了同 id 的卡）；失败不删快照
// ——————————————————————————————————————————————————————————————
const delB = await rpc('cc_deleteFromLibrary', { id: 'card-b', sessionId: 's-b' });
const snapB = delB.value && delB.value.snapshot && delB.value.snapshot.snapshotId;
await host.saveLibraryEntry(card('乙卡重存', [E(1)]), { id: 'card-b' });
const restoreB = await rpc('cc_restoreDeletedLibrary', { snapshotId: snapB });
check('④a 同 id 已在库中时恢复被拒绝（already-exists），不覆盖现有卡；快照仍留在最近删除里',
  restoreB.ok === false && /already-exists|已有同 id/.test(JSON.stringify(restoreB.error || ''))
    && (await host.loadLibraryEntry('card-b')).meta.name === '乙卡重存'
    && (await rpc('cc_listDeletedLibrary', {})).value.snapshots.some(s => s.snapshotId === snapB),
  JSON.stringify(restoreB).slice(0, 160));

// ——————————————————————————————————————————————————————————————
// ⑤ 工具半 cc_delete_from_library 也写快照；宿主可列出并恢复
// ——————————————————————————————————————————————————————————————
const agent = await import('../lib/agent.js');
const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const aexec = { agent: { session: { id: 'tool-del-session' } } };
const tr = await tools.get('cc_delete_from_library').execute({ id: 'card-c' }, aexec);
const snapC = tr.snapshot && tr.snapshot.snapshotId;
check('⑤a 工具删丙卡：成功、返回 snapshot 信息，宿主「最近删除」能看到丙卡快照（2 条：乙卡重存前快照 + 丙卡）',
  tr.ok === true && /^dl-/.test(String(snapC || '')) && tr.remaining === 2
    && (await rpc('cc_listDeletedLibrary', {})).value.snapshots.some(s => s.snapshotId === snapC && s.name === '丙卡' && s.entries === 1),
  JSON.stringify({ ok: tr.ok, snap: snapC, remaining: tr.remaining }));
const rsC = await rpc('cc_restoreDeletedLibrary', { snapshotId: snapC });
check('⑤b 工具写的快照可由宿主恢复：丙卡回到库中（id/名称/世界书 1 条）', rsC.ok === true && (await host.loadLibraryEntry('card-c')).draft.data.character_book.entries.length === 1, '');
const trMissing = await tools.get('cc_delete_from_library').execute({ id: 'missing-card-id' }, aexec);
check('⑤c 工具删不存在的 id：失败且不产生快照（最近删除列表条数不变）',
  trMissing.ok === false && (await rpc('cc_deleteFromLibrary', { id: 'missing-card-id' })).ok === false
    && (await rpc('cc_listDeletedLibrary', {})).value.snapshots.length === 1, '');

// ——————————————————————————————————————————————————————————————
// ⑥ 源码守卫：快照在级联删除之前写、失败要中止；两半共用同一套 helper
// ——————————————————————————————————————————————————————————————
const dsrc = readRepo('lib/host/dispatch.js'), lsrc = readRepo('lib/tools/library.js'), csrc = readRepo('lib/client.js');
check('⑥a 宿主删卡：先写快照再 deleteCardCascade，写失败回 snapshot-failed 且不删；失败时清理刚写的快照',
  dsrc.indexOf('writeDeletedSnapshot(libDir(), buildDeletionSnapshot') > 0
    && dsrc.indexOf('writeDeletedSnapshot(libDir(), buildDeletionSnapshot') < dsrc.indexOf('result = await deleteCardCascade', dsrc.indexOf('"cc_deleteFromLibrary"'))
    && dsrc.includes('snapshot-failed') && dsrc.includes('removeDeletedSnapshot(libDir(), snapshotInfo.snapshotId)'), '');
check('⑥b 工具删卡同样先写快照再级联；客户端确认框调 cc_deletePreview 并把摘要拼进确认文案、成功提示可恢复（store.deletedBackup）',
  lsrc.includes('writeDeletedSnapshot(libDir(), buildDeletionSnapshot') && lsrc.includes('snapshot: snapshotInfo')
    && csrc.includes('rpc("cc_deletePreview"') && csrc.includes('deleteConfirmText(preview)')
    && csrc.includes('confirmDestructiveText(confirmMsg, t)') && csrc.includes('store.deletedBackup')
    && csrc.includes('function restoreDeleted(snapshotId)') && csrc.includes('data-cc-restore'), '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
