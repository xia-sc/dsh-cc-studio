/**
 * 0.42.2：`cc_delete_from_library` 删除当前草稿的来源卡时，必须把草稿也清干净。
 *
 * 现象（CC 模式工具路径）：模型调 `cc_delete_from_library` 删掉当前草稿的来源卡后，
 *   返回只说「来源关联已解除，草稿内容仍在工具栏里」—— 库里卡没了，工坊中间还挂着它；
 *   用户以为删不干净。工坊界面删当前卡早就会 `clearDraft(true)`，工具路径没有对齐。
 *
 * 修法：删除的是当前草稿来源卡时，与工坊删当前卡同义：
 *   · setDraft(空卡) 真落盘；清空来源 sidecar；释放草稿锁；isNew 复位；
 *   · 返回 originCleared / draftCleared；message 明确说草稿已一并清空；
 *   · 删的是无关卡（当前草稿来源是另一张）时，草稿内容 / 来源关联 / 草稿锁一律不动；
 *   · 删除失败（不存在的 id）不碰草稿。
 *
 * 运行：node tests/delete-tool-draft.test.mjs   （全绿退出码 0）
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-delete-tool-draft-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const SESSION = 'session-delete-tool-draft';
const exec = { agent: { session: { id: SESSION } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

/** 新建一张已存卡：返回库 id（同时当前草稿的来源 sidecar 指向它）。 */
async function savedCard(name) {
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_character', {
    name: name,
    description: name + '的设定正文，够几个字。',
    personality: '安静，守时。',
    scenario: '旧钟楼的顶层。',
  });
  const saved = await call('cc_save_to_library', {});
  return saved.id;
}

// —— ① 删来源卡：草稿、来源 sidecar、草稿锁、落盘文件全部清干净 ——
const idA = await savedCard('甲卡');
const idB = await savedCard('乙卡');
check('① 前置：甲卡 / 乙卡都已入库，当前草稿的来源是乙卡',
  !!idA && !!idB && idA !== idB && agent.readOriginSync(SESSION).libraryId === idB,
  JSON.stringify({ a: idA, b: idB, origin: agent.readOriginSync(SESSION) }));
const groupCreated = await call('cc_create_group', { name: '删卡关系组' });
const gid = groupCreated.group && groupCreated.group.id;
const groupSet = await call('cc_set_card_group', { cardId: idB, groupId: gid });
check('①a 前置：乙卡归入测试组并补了关系节点（工具删卡也要连带降级关系节点）',
  !!gid && groupSet.ok === true && /^n\d+$/.test(groupSet.nodeId || ''),
  JSON.stringify({ gid: gid, ok: groupSet.ok, nodeId: groupSet.nodeId }));

// 乙卡之后又写入了未保存的正文与世界书（模拟用户认为还挂在工坊里的是乙卡）
await call('cc_patch_character', { personality: '乙卡改过但还没保存的设定。' });
await call('cc_patch_world', { geo: '旧钟楼、校准井与倒行巷都在城里。', autoLorebook: true });
let before = await call('cc_get_card');
check('①b 前置：乙卡草稿有内容、草稿锁处于 active（写类工具会锁住）',
  before.draft.data.name === '乙卡' && before.draft.data.character_book.entries.length > 0
    && before.draftStatus.lock && before.draftStatus.lock.active === true,
  JSON.stringify({ name: before.draft.data.name, entries: before.draft.data.character_book.entries.length, lock: before.draftStatus.lock && before.draftStatus.lock.active }));

let del = await call('cc_delete_from_library', { id: idB });
check('①c 删除来源卡返回成功、remaining 减一、originCleared / draftCleared 都明确为 true',
  del.ok === true && del.remaining === 1 && del.originCleared === true
    && del.draftDetached === true && del.draftCleared === true
    && Array.isArray(del.groupsTouched) && del.groupsTouched.indexOf(gid) >= 0,
  JSON.stringify({ ok: del.ok, remaining: del.remaining, originCleared: del.originCleared, draftDetached: del.draftDetached, draftCleared: del.draftCleared, groupsTouched: del.groupsTouched }));
check('①d message 明确说草稿已一并清空并释放草稿锁，不再说「草稿内容仍在」',
  /已一并清空为空白草稿/.test(String(del.message)) && /释放草稿锁/.test(String(del.message))
    && !/草稿内容仍在|点工坊的「清空」/.test(String(del.message)),
  String(del.message).slice(0, 160));

let after = await call('cc_get_card');
check('①e 删来源卡后草稿真的是空卡：name / 四件套 / 世界书 / 完成标记都没了',
  !String(after.draft.data.name || '').trim()
    && !String(after.draft.data.description || '').trim()
    && !String(after.draft.data.personality || '').trim()
    && after.draft.data.character_book.entries.length === 0
    && !(after.draft.data.extensions && after.draft.data.extensions.cc_validation),
  JSON.stringify({ name: after.draft.data.name, entries: after.draft.data.character_book.entries.length }));
check('①f 来源关联已清（cardId=null、origin sidecar 不存在）、草稿锁已释放、isNew 复位为 true',
  after.draftStatus.cardId === null && agent.readOriginSync(SESSION) === null
    && after.draftStatus.lock === null && agent.readDraftLockSync(SESSION) === null
    && after.draftStatus.isNew === true,
  JSON.stringify({ cardId: after.draftStatus.cardId, origin: agent.readOriginSync(SESSION), lock: after.draftStatus.lock, isNew: after.draftStatus.isNew }));

// 落盘才是真清空（否则重启 / 轮询会把乙卡画回来）。
const draftFile = join(agent.draftDirs()[0], agent.safeDraftFile(SESSION));
const disk = JSON.parse(readFileSync(draftFile, 'utf8'));
check('①g 盘上的草稿文件已经是空卡（重启后不会复活乙卡），且 rev 已推进写盘',
  !String(disk.draft.data.name || '').trim() && disk.draft.data.character_book.entries.length === 0 && disk.rev > before.draftStatus.rev,
  JSON.stringify({ name: disk.draft.data.name, entries: disk.draft.data.character_book.entries.length, rev: disk.rev, beforeRev: before.draftStatus.rev }));
const groupRaw = agent.readGroupRaw ? await agent.readGroupRaw(gid) : null;
const groupNode = groupRaw && groupRaw.obj && Array.isArray(groupRaw.obj.nodes)
  ? groupRaw.obj.nodes.find(n => n.orphanOf === '乙卡') : null;
check('①g2 工具删卡后关系节点降级为 orphan：cardId 清空、orphanOf 记下被删卡名（与宿主删卡一致）',
  !!groupNode && groupNode.kind === 'card' && groupNode.cardId === null && groupNode.orphanOf === '乙卡',
  JSON.stringify(groupNode || null));

let lib = await call('cc_list_library');
check('①h 库里只剩甲卡；甲卡本身仍可读取（删乙不误伤甲）',
  lib.count === 1 && lib.entries.some(e => e.id === idA)
    && (await call('cc_get_library_entry', { id: idA, includeDraft: false })).ok === true,
  JSON.stringify(lib.entries.map(e => e.id)));

// —— ② 删无关卡：当前草稿（及其来源 / 锁 / 未保存修改）必须原样保留 ——
await call('cc_new_card', { confirm: true });
const idC = await savedCard('丙卡');
await call('cc_patch_character', { personality: '丙卡未保存的修改。' });
del = await call('cc_delete_from_library', { id: idA });
after = await call('cc_get_card');
const originAfter = agent.readOriginSync(SESSION);
check('② 删的是非来源卡（甲卡）：草稿内容 / 来源 id / 草稿锁全部保持不变',
  del.ok === true && del.remaining === 1 && del.originCleared === false && del.draftCleared === false
    && /当前草稿内容保持不变/.test(String(del.message))
    && after.draft.data.name === '丙卡'
    && after.draft.data.personality === '丙卡未保存的修改。'
    && originAfter && originAfter.libraryId === idC
    && after.draftStatus.lock && after.draftStatus.lock.active === true,
  JSON.stringify({ remaining: del.remaining, cleared: del.draftCleared, name: after.draft.data.name, personality: after.draft.data.personality, origin: originAfter && originAfter.libraryId, lock: !!(after.draftStatus.lock && after.draftStatus.lock.active) }));

// —— ③ 删除不存在的 id：失败不能顺带清草稿 ——
const missing = await call('cc_delete_from_library', { id: 'missing-card-id' });
const still = await call('cc_get_card');
check('③ 删除不存在的 id 返回失败，当前草稿与来源关联原样不动',
  missing.ok === false && still.draft.data.name === '丙卡'
    && still.draft.data.personality === '丙卡未保存的修改。'
    && agent.readOriginSync(SESSION).libraryId === idC,
  JSON.stringify({ ok: missing.ok, error: missing.error, name: still.draft.data.name, origin: agent.readOriginSync(SESSION) && agent.readOriginSync(SESSION).libraryId }));

rmSync(tmpHome, { recursive: true, force: true });
finish();
