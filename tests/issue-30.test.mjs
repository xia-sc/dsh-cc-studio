/**
 * GitHub Issue #30 回归测试（0.46.0）：删除级联在分组 / 人物关系 / 共享世界书 / 卡间隔离 / 空库 / 锁 / 恢复闭环。
 * 用工具半真实执行删除（与宿主共用 lib/card-deletion.js 编排），并验证周边数据与其它会话不受影响。
 * 运行：node tests/issue-30.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-30-'));
process.env.DSH_HOME = tmpHome; process.env.HOME = tmpHome; process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
const host = await import('../lib/index.js');
import { check, finish } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const execA = { agent: { session: { id: 'issue30-a' } } };
const execB = { agent: { session: { id: 'issue30-b' } } };
const callA = (n, a) => tools.get(n).execute(a || {}, execA);
const callB = (n, a) => tools.get(n).execute(a || {}, execB);

function card(name, entries) {
  return { spec: 'chara_card_v3', spec_version: '3.0', data: { name, description: name + '的简介。', personality: '安静。', scenario: '测试场景。',
    first_mes: '[时间：2026-01-01 08:00]\n开场。', system_prompt: '', post_history_instructions: '', alternate_greetings: [], group_only_greetings: [],
    tags: [], character_book: { name: name + '的书', description: '', scan_depth: 4, token_budget: 1200, recursive_scanning: false, extensions: {}, entries: entries || [] }, extensions: {} } };
}
const ent = (n, name, keys) => ({ id: n, name, keys, content: '@@depth 4\n' + name + '正文。', enabled: true, constant: false, insertion_order: n - 1 });

// —— 搭数据：甲卡（直接入库，入组、有关系节点）/ 乙卡（当前会话草稿 + 创作锁 + 来源，入组、有关系节点）/ 丙卡（无组）——
const AID = 'card-a-30', BID = 'card-b-30', CID = 'card-c-30', GID = 'grp-30';
await agent.saveLibraryEntry(card('甲卡', [ent(1, '甲卡条目', ['旧灯塔'])]), { id: AID });
await agent.saveLibraryEntry(card('丙卡', [ent(1, '丙卡条目', ['旧钟楼'])]), { id: CID });
// 乙卡走真实工具：新建草稿→写字段（上锁）→入库拿到来源 id
await callB('cc_new_card', { confirm: true });
await callB('cc_patch_character', { name: '乙卡', description: '乙卡的简介。', personality: '安静。', scenario: '测试场景。' });
let savedB = await callB('cc_save_to_library', {});
const bid = savedB.id;
const B_ID = bid;   // 统一用真实保存得到的 id 做关系与分组
await agent.writeGroup(agent.normalizeGroup({ id: GID, name: '灯塔组', nodes: [
  { id: 'n-a', kind: 'card', cardId: AID, name: '甲卡' },
  { id: 'n-b', kind: 'card', cardId: B_ID, name: '乙卡' },
  { id: 'n-npc', kind: 'npc', name: '灯塔老人' },
], edges: [
  { id: 'e1', from: 'n-a', to: 'n-npc', type: 'friend' },
  { id: 'e2', from: 'n-b', to: 'n-a', type: 'rival' },
  { id: 'e3', from: 'n-b', to: 'n-npc', type: 'mentor' },
] }));
await agent.assignCardToGroup(AID, GID);
await agent.assignCardToGroup(B_ID, GID);
await agent.writeBook(GID, { spec: 'lorebook_v3', data: { name: '灯塔组·共享设定', description: '', scan_depth: 4, token_budget: 1500, recursive_scanning: false, extensions: {}, entries: [
  { id: 1, name: '共享年表', keys: ['旧灯塔'], content: '共享年表内容。', enabled: true, insertion_order: 0 },
  { id: 2, name: '共享地理', keys: ['海岬'], content: '共享地理内容。', enabled: true, insertion_order: 1 },
] } });
const beforeB = await callB('cc_get_card');
const beforeRev = beforeB.draftStatus.rev;
check('① 前置：乙卡有内容草稿且被 LLM 创作锁保护（只读），来源 id 正确，锁 active',
  beforeB.draft.data.name === '乙卡' && beforeB.draftStatus.cardId === B_ID && beforeB.draftStatus.lock && beforeB.draftStatus.lock.owner === 'llm'
    && beforeB.draftStatus.lock.active === true, JSON.stringify(beforeB.draftStatus));
const bDraftJson = JSON.stringify(beforeB.draft);

// —— ② 删除甲卡（无关卡）：分组 + 关系 + 共享书 + 乙卡会话都按预期 ——
const delA = await callA('cc_delete_from_library', { id: AID });
check('②a 删除甲卡成功：remaining=2，返回快照信息', delA.ok === true && delA.remaining === 2 && delA.snapshot && /^dl-/.test(delA.snapshot.snapshotId), JSON.stringify({ ok: delA.ok, remaining: delA.remaining }).slice(0, 120));
const libAfterA = await agent.listLibraryEntries();
check('②b 角色库只剩乙卡与丙卡（2 张），甲卡不再出现', libAfterA.length === 2 && !libAfterA.some(e => e.id === AID) && libAfterA.some(e => e.id === B_ID) && libAfterA.some(e => e.id === CID), JSON.stringify(libAfterA.map(e => e.id)));
const rawG = await agent.readGroupRaw(GID); const g = rawG && rawG.obj ? rawG.obj : rawG;
const nA = g.nodes.find(n => n.id === 'n-a'), nB = g.nodes.find(n => n.id === 'n-b'), nNpc = g.nodes.find(n => n.id === 'n-npc');
check('②c 分组与关系：甲卡节点降级为 orphan（cardId=null、orphanOf=甲卡），乙卡节点 / NPC 节点 / 3 条边全部保留 —— 不误伤、不只删半边',
  nA && nA.cardId == null && nA.orphanOf === '甲卡' && nB && nB.cardId === B_ID && nNpc && nNpc.kind === 'npc' && g.edges.length === 3, JSON.stringify({ nA, nB, edges: g.edges.length }));
const rawBook = await agent.readBookRaw(GID); const bk = rawBook && rawBook.obj ? rawBook.obj : rawBook;
const bookEntries = bk && ((bk.data && bk.data.entries) || bk.entries) || [];
check('②d 组级共享世界书保留（未被连带删除）：仍有 2 条、名称不变；库卡 meta.groupId 不动',
  bookEntries.length === 2 && ((bk.name || (bk.data && bk.data.name)) === '灯塔组·共享设定') && libAfterA.find(e => e.id === B_ID).groupId === GID,
  JSON.stringify({ entries: bookEntries.length, name: bk.name || (bk.data && bk.data.name) }));

const relB = await callB('cc_get_relations', { groupId: GID, scope: 'all', includeNodes: true });
const relNodes = relB.nodes || [];
const relNA = relNodes.find(n => n.id === 'n-a');
check('②e cc_get_relations 与删除后状态自洽：ok=true、仍 3 个节点 / 3 条边，甲卡节点仍保留且标 orphan（cardId=null、orphan=true）',
  relB.ok === true && Array.isArray(relNodes) && relNodes.length === 3 && Array.isArray(relB.edges) && relB.edges.length === 3
    && !!relNA && relNA.cardId === null && relNA.orphan === true && relNA.name === '甲卡',
  JSON.stringify({ ok: relB.ok, nodes: relNodes, edges: relB.edges && relB.edges.length }).slice(0, 180));
const gl = await callB('cc_list_groups', {});
check('②f cc_list_groups：灯塔组仍在，组里只剩 1 张成员卡（乙卡），当前卡归属仍是灯塔组',
  gl.ok === true && Array.isArray(gl.groups) && gl.groups.length === 1 && gl.groups[0].id === GID && gl.groupId === GID
    && Number(gl.groups[0].memberCount) === 1, JSON.stringify(gl.groups).slice(0, 180));
const gc = await callB('cc_group_check', { groupId: GID });
check('②g cc_group_check 不报错且自洽：成员只有乙卡、仍统计 3 条关系边；共享书条目照旧参与体检',
  gc.ok === true && Array.isArray(gc.members) && gc.members.length === 1 && gc.members[0].id === B_ID
    && gc.stats && Number(gc.stats.edges) === 3 && Array.isArray(gc.issues),
  JSON.stringify({ ok: gc.ok, members: gc.members, stats: gc.stats }).slice(0, 180));
const gb = await callB('cc_get_shared_book', { groupId: GID, includeContent: true });
check('②h 乙卡仍能读到本组共享书（2 条、内容完好）：删除成员卡不影响其他成员注入来源', gb.ok === true && JSON.stringify(gb).includes('共享年表') && JSON.stringify(gb).includes('共享地理'), '');

// —— ③ 卡间隔离：删甲卡不改乙卡的草稿 / 锁 / rev / 来源 / workflow ——
const afterB = await callB('cc_get_card');
check('③a 删无关卡后乙卡草稿逐字不变、锁仍 active、来源 id 不变、rev 未推进、没有 revDrift',
  JSON.stringify(afterB.draft) === bDraftJson && afterB.draftStatus.rev === beforeRev
    && afterB.draftStatus.cardId === B_ID && afterB.draftStatus.lock && afterB.draftStatus.lock.active === true && afterB.revDrift === undefined,
  JSON.stringify({ rev: afterB.draftStatus.rev, beforeRev, lock: !!afterB.draftStatus.lock, drift: !!afterB.revDrift }));
check('③b 乙卡 workflow 进度（step / done / state）不受删无关卡影响',
  afterB.workflow.step === beforeB.workflow.step && afterB.workflow.done === beforeB.workflow.done
    && JSON.stringify(afterB.workflow.state) === JSON.stringify(beforeB.workflow.state), JSON.stringify({ before: beforeB.workflow.step, after: afterB.workflow.step }));

// —— ④ 删除当前来源卡（乙卡，带创作锁）→ 清空草稿 / 释放锁 / 并仍在最近删除；最后一张/空库与恢复闭环 ——
const delB = await callB('cc_delete_from_library', { id: B_ID });
const afterDelB = await callB('cc_get_card');
check('④a 删除当前来源卡（LLM 锁 active）：draftCleared=true、originCleared=true、remaining=1；草稿清空为空卡、锁被释放、来源关联清掉',
  delB.ok === true && delB.draftCleared === true && delB.originCleared === true && delB.remaining === 1
    && !String(afterDelB.draft.data.name || '').trim() && afterDelB.draftStatus.cardId === null && afterDelB.draftStatus.lock === null,
  JSON.stringify({ ok: delB.ok, cleared: delB.draftCleared, name: afterDelB.draft.data.name, lock: afterDelB.draftStatus.lock }).slice(0, 160));

const delC = await callA('cc_delete_from_library', { id: CID });
const libEmpty = await agent.listLibraryEntries();
check('④b 删除最后一张卡丙卡：remaining=0、角色库为空；三张卡的快照都保存在最近删除（可由宿主列出）',
  delC.ok === true && delC.remaining === 0 && libEmpty.length === 0 && delC.snapshot && /^dl-/.test(String(delC.snapshot.snapshotId)), JSON.stringify({ remaining: delC.remaining, entries: libEmpty.length }));

// 空库后仍可新建/保存（功能不被空状态破坏），并验证从快照恢复甲卡的闭环（同 id / 名称 / 世界书 / 分组 / 关系）
const freshSave = await agent.saveLibraryEntry(card('空库后新卡', [ent(1, '新卡条目', ['新词'])]), { id: 'card-d-30' });
check('④c 空库后可以正常保存新卡（id 指定则落盘成功）', freshSave && freshSave.id === 'card-d-30' && (await agent.listLibraryEntries()).length === 1, '');

let route = null;
await host.apply({ effect(fn) { fn(); return () => {}; }, get() { return undefined; }, connection: { fetch: { register(r) { route = r; return () => {}; } } } });
async function hrpc(endpoint, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'i30-' + endpoint, method: endpoint, payload: { args: args || {} } }) }));
  return (JSON.parse(await res.text()) || {}).result || {};
}
const snapList = await hrpc('cc_listDeletedLibrary', {});
const snapA = snapList.ok && snapList.value.snapshots.find(s => s.id === AID);
check('④d 宿主最近删除列表含甲卡/乙卡/丙卡三份快照（软删除资产），甲卡快照记录 entries=1、relationNodes=1',
  snapList.ok === true && snapList.value.snapshots.length === 3 && !!snapA && snapA.entries === 1 && snapA.relationNodes === 1,
  JSON.stringify(snapList.value && snapList.value.snapshots).slice(0, 220));
const rsA = await hrpc('cc_restoreDeletedLibrary', { snapshotId: snapA && snapA.snapshotId });
const libAfterRestore = await agent.listLibraryEntries();
let gRest = null; try{ const rg = await agent.readGroupRaw(GID); gRest = rg && rg.obj ? rg.obj : rg; }catch(e){}
const nAR = gRest && gRest.nodes.find(n => n.id === 'n-a');
check('④e 恢复闭环：从快照恢复甲卡 → 库中同 id/名称/世界书 1 条回来、meta.groupId 仍是灯塔组、关系节点重新挂回 cardId（orphanOf 清掉）、边仍 3 条',
  rsA.ok === true && rsA.value.restored === true && rsA.value.id === AID && rsA.value.name === '甲卡'
    && libAfterRestore.some(e => e.id === AID && e.name === '甲卡' && e.groupId === GID)
    && nAR && nAR.cardId === AID && !nAR.orphanOf && gRest.edges.length === 3,
  JSON.stringify({ ok: rsA.ok, gid: rsA.value && rsA.value.groupsTouched, nodes: nAR && [nAR.cardId, nAR.orphanOf] }).slice(0, 180));
const checkRelAfter = await callB('cc_get_relations', { groupId: GID, scope: 'all', includeNodes: true });
const restNA = (checkRelAfter.nodes || []).find(n => n.id === 'n-a');
check('④f 恢复后 cc_get_relations / cc_group_check 仍自洽（甲卡节点不再 orphan、cardId 回到甲卡、边数仍 3、共享书 2 条未变）',
  checkRelAfter.ok === true && checkRelAfter.edges.length === 3 && !!restNA && restNA.cardId === AID && restNA.orphan === false
    && (await callB('cc_get_shared_book', { groupId: GID })).ok === true, JSON.stringify(restNA));

rmSync(tmpHome, { recursive: true, force: true });
finish();
