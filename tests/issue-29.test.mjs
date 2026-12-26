/**
 * GitHub Issue #29 回归测试（0.46.0）：删除流程与空草稿横幅的 UI 文案（zh + en）快照 / 断言。
 *
 * 范围（#29 的可自动化部分）：
 *   · 关键文案快照：tests/fixtures/ui-copy-snapshot.json 逐字钉住 zh / en 两表里的
 *     空草稿横幅（三态 + 方向词）、删除确认（通用兜底 + 影响摘要各段）、删除/恢复 toast、按钮文案；
 *     任何一句改错都会在 diff 里点名具体 key 与期望 / 实际字符串。
 *   · 方向词 / 语义检查：横幅与关键提示使用中性措辞（不依赖左右方向词）；确认摘要写清自动快照可恢复、
 *     节点降级 orphan 保留、边保留、取消不改动；旧宿主兜底仍用不可撤销的通用文案。
 *   · 行为：用真实词表驱动客户端 store，验证取消零改动、确认前拿到影响摘要并渲染成完整确认文案、
 *     删除成功后 toast / 快照列表刷新、从「最近删除」恢复后库与 toast 正确；zh 与 en 各跑一遍。
 *
 * 不包含：真实 Electron 真机 E2E（仍按 ROADMAP §4.1 拍板另议，未引入 Playwright / CUA 依赖）。
 * 运行：node tests/issue-29.test.mjs
 */
import { check, finish, loadClient, readRepo, installClientRpc } from './harness.mjs';

function parseTable(src) {
  const out = {};
  src.split(/\r?\n/).forEach((line) => {
    const m = /^\s*"([^"]+)"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(line);
    if (m) { try { out[m[1]] = JSON.parse(m[2]); } catch (e) {} }
  });
  return out;
}
const zh = parseTable(readRepo('src/client/020-s2.1-i18n-zh.js'));
const en = parseTable(readRepo('src/client/021-s2.2-i18n-en.js'));
const fixture = JSON.parse(readRepo('tests/fixtures/ui-copy-snapshot.json'));
const clientSrc = readRepo('lib/client.js');

// —— ① 文案快照：zh / en 关键键逐字一致 ——
function diffOf(locale, table) {
  const out = [];
  for (const k of Object.keys(fixture[locale])) {
    if (table[k] !== fixture[locale][k]) {
      out.push(k + ' expected=' + JSON.stringify(fixture[locale][k]) + ' actual=' + JSON.stringify(table[k]));
    }
  }
  return out;
}
const dZh = diffOf('zh', zh);
const dEn = diffOf('en', en);
check('①a 中文关键文案与快照逐字一致（横幅 / 删除确认 / 影响摘要 / 按钮 / toast）',
  dZh.length === 0, dZh.join(' | ').slice(0, 600));
check('①b 英文关键文案与快照逐字一致（同上）',
  dEn.length === 0, dEn.join(' | ').slice(0, 600));
const snapKeys = Object.keys(fixture.zh);
check('①c 快照覆盖 26 个关键键且中英同键集、两表都有真实字符串',
  snapKeys.length >= 26 && snapKeys.every((k) => typeof fixture.zh[k] === 'string' && fixture.zh[k].length > 0
    && typeof fixture.en[k] === 'string' && fixture.en[k].length > 0
    && Object.keys(fixture.en).length === snapKeys.length && typeof zh[k] === 'string' && typeof en[k] === 'string'),
  'keys=' + snapKeys.length + ' en=' + Object.keys(fixture.en).length);
check('①d 快照确实覆盖四类文案：横幅、删除确认/摘要、删除/恢复 toast、按钮',
  ['workshop.draft.fresh', 'store.confirmDelete', 'store.confirmDeletePreviewTitle', 'store.deletedBackup',
    'store.restoredBackup', 'workshop.library.save', 'action.validate', 'action.clear', 'common.delete']
    .every((k) => snapKeys.includes(k)), '');

// —— ② 方向词 / 语义断言（不只快照，改坏含义也要挡） ——
check('②a 0.47.0 去方向词：横幅中文/英文都不再依赖「左侧 / on the left」等布局方向措辞',
  !/左侧|右侧/.test(zh['workshop.draft.fresh']) && /已存角色/.test(zh['workshop.draft.fresh'])
    && !/on the left|on the right/i.test(en['workshop.draft.fresh']) && /Saved Characters/i.test(en['workshop.draft.fresh']), '');
check('②b 横幅覆盖三种来源：新建 / 删除当前卡 / host 重启，并指引去「已存角色」载入',
  /新建/.test(zh['workshop.draft.fresh']) && /删除当前卡/.test(zh['workshop.draft.fresh'])
    && /host 重启/.test(zh['workshop.draft.fresh']) && /已存角色/.test(zh['workshop.draft.fresh'])
    && /creating a new card/i.test(en['workshop.draft.fresh']) && /deleting the current one/i.test(en['workshop.draft.fresh'])
    && /host restart/i.test(en['workshop.draft.fresh']) && /Saved Characters/i.test(en['workshop.draft.fresh']), '');
check('②c 删除影响摘要（zh/en）都写清：可恢复快照 + 最近删除入口 + 取消不改动',
  /可恢复快照/.test(zh['store.confirmDeletePreviewBackup']) && /最近删除/.test(zh['store.confirmDeletePreviewBackup'])
    && /取消不会改动/.test(zh['store.confirmDeletePreviewBackup'])
    && /restorable snapshot/i.test(en['store.confirmDeletePreviewBackup']) && /Recently deleted/.test(en['store.confirmDeletePreviewBackup'])
    && /Cancel changes nothing/i.test(en['store.confirmDeletePreviewBackup']), '');
check('②d 删除影响摘要（zh/en）都写清：关系节点降级 orphan 保留、边保留',
  /orphan/.test(zh['store.confirmDeletePreviewRelations']) && /节点降级为 orphan 并保留/.test(zh['store.confirmDeletePreviewRelations'])
    && /边保留/.test(zh['store.confirmDeletePreviewRelations'])
    && /orphans and kept/i.test(en['store.confirmDeletePreviewRelations']) && /edges are kept/i.test(en['store.confirmDeletePreviewRelations']), '');
check('②e 摘要占位符齐全：标题 {name}{id}、条数 {n}、分组 {groups}、关系 {nodes}{edges}、草稿 {draft}、剩余 {n}',
  ['{name}', '{id}'].every((p) => zh['store.confirmDeletePreviewTitle'].includes(p) && en['store.confirmDeletePreviewTitle'].includes(p))
    && ['{n}'].every((p) => zh['store.confirmDeletePreviewEntries'].includes(p) && en['store.confirmDeletePreviewEntries'].includes(p))
    && zh['store.confirmDeletePreviewGroups'].includes('{groups}') && en['store.confirmDeletePreviewGroups'].includes('{groups}')
    && ['{nodes}', '{edges}'].every((p) => zh['store.confirmDeletePreviewRelations'].includes(p) && en['store.confirmDeletePreviewRelations'].includes(p))
    && zh['store.confirmDeletePreviewDraft'].includes('{draft}') && en['store.confirmDeletePreviewDraft'].includes('{draft}')
    && zh['store.confirmDeletePreviewRemaining'].includes('{n}') && en['store.confirmDeletePreviewRemaining'].includes('{n}'), '');
check('②f 旧宿主兜底仍保留通用确认文案（不可撤销），且与新的可恢复摘要不是同一句',
  /不可撤销/.test(zh['store.confirmDelete']) && /cannot be undone/i.test(en['store.confirmDelete'])
    && zh['store.confirmDelete'] !== zh['store.confirmDeletePreviewBackup']
    && en['store.confirmDelete'] !== en['store.confirmDeletePreviewBackup'], '');
check('②g 删除/恢复 toast（zh/en）：删除后提示可恢复、恢复成功、恢复失败',
  /最近删除/.test(zh['store.deletedBackup']) && /恢复/.test(zh['store.deletedBackup']) && /restore/i.test(en['store.deletedBackup'])
    && /Recently deleted/.test(en['store.deletedBackup']) && /已从快照恢复/.test(zh['store.restoredBackup'])
    && /Restored from snapshot/i.test(en['store.restoredBackup']) && /恢复失败/.test(zh['store.errRestoreFailed'])
    && /Restore failed/i.test(en['store.errRestoreFailed']), '');
check('②h 源界面（078）确实渲染「最近删除」区块并绑定恢复按钮；确认框用 confirmDestructiveText 且拿不到确认框即中止',
  /data-cc-deleted-list/.test(clientSrc) && /data-cc-restore/.test(clientSrc)
    && /workshop\.library\.deletedTitle/.test(clientSrc) && /workshop\.library\.restoreDeleted/.test(clientSrc)
    && /store\.restoreDeleted/.test(clientSrc) && /confirmDestructiveText/.test(clientSrc), '');
check('②i 保存 / 校验 / 清空 / 删除四个按钮文案中英都有且非空（含删除按钮）',
  ['workshop.library.save', 'action.validate', 'action.clear', 'common.delete'].every((k) => zh[k] && en[k]
    && zh[k] !== en[k] || k === 'workshop.library.save'), '');

// —— ③ 行为：真实词表驱动客户端 store（zh + en） ——
const DRAFT = (name) => ({
  spec: 'chara_card_v3', spec_version: '3.0',
  data: { name, description: '设定', personality: '安静', first_mes: '[时间：2026-01-01 08:00]\n开场。',
    character_book: { entries: [] } },
});
const EMPTY = {
  spec: 'chara_card_v3', spec_version: '3.0',
  data: { name: '', description: '', personality: '', scenario: '', first_mes: '', alternate_greetings: [],
    group_only_greetings: [], character_book: { entries: [] } },
};
const EMPTY_STATUS = { isNew: true, recovered: false, creation_date: 1, cardId: null, rev: 4, lock: null };
const SNAP = { snapshotId: 'dl-test-000001', deletedAt: 1790000000, name: '甲卡', entries: 2 };
const PREVIEW = { id: 'lib-1', name: '甲卡', entries: 2, remaining: 1,
  groups: [{ id: 'grp-a', name: '灯塔组', exists: true, nodes: 1, edges: 2, sharedBookEntries: 3, hasSharedBook: true }],
  groupCount: 1, relationNodes: 1, relationEdges: 2, currentDraftFromCard: true };
const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };

async function boot({ locale = 'zh', preview = PREVIEW, confirmResult = true, sessionId = 'sess-copy-1' } = {}) {
  const table = locale === 'en' ? en : zh;
  const { registration, React } = loadClient({ timers: 'queue' });
  const seen = { confirms: [], confirmsAvailable: true };
  globalThis.window.confirm = function (msg) { seen.confirms.push(String(msg)); return confirmResult; };
  let library = [{ id: 'lib-1', name: '甲卡', entries: 2, groupId: 'grp-a' }, { id: 'lib-2', name: '乙卡', entries: 1, groupId: 'grp-a' }];
  let snapshots = [];
  const calls = installClientRpc((endpoint, payload) => {
    const args = payload && payload.args ? payload.args : {};
    if (endpoint === 'cc_loadFromLibrary') {
      return Promise.resolve({ ok: true, value: { draft: DRAFT('甲卡'), meta: { name: '甲卡', groupId: 'grp-a' },
        originId: 'lib-1', draftStatus: { rev: 1, cardId: 'lib-1' } } });
    }
    if (endpoint === 'cc_deletePreview') {
      return Promise.resolve(preview ? { ok: true, value: preview }
        : { ok: false, error: { code: 'not-found', message: 'not found' } });
    }
    if (endpoint === 'cc_deleteFromLibrary') {
      library = library.filter((e) => e.id !== args.id);
      if (preview) snapshots = [SNAP, ...snapshots];
      const value = { id: args.id, remaining: library.length, originCleared: true, draftCleared: true, draftDetached: true,
        groupsTouched: ['grp-a'], draft: EMPTY, draftStatus: EMPTY_STATUS, originId: null, originFingerprint: null };
      if (preview) value.snapshot = SNAP;
      return Promise.resolve({ ok: true, value });
    }
    if (endpoint === 'cc_listLibrary') return Promise.resolve({ ok: true, value: { entries: library } });
    if (endpoint === 'cc_listDeletedLibrary') return Promise.resolve({ ok: true, value: { snapshots } });
    if (endpoint === 'cc_restoreDeletedLibrary') {
      snapshots = snapshots.filter((s) => s.snapshotId !== args.snapshotId);
      library = [...library, { id: 'lib-1', name: '甲卡', entries: 2, groupId: 'grp-a' }];
      return Promise.resolve({ ok: true, value: { restored: true, snapshotId: args.snapshotId, id: 'lib-1', name: '甲卡',
        relationsRestored: 1, groupsTouched: ['grp-a'] } });
    }
    if (endpoint === 'cc_setDraft' || endpoint === 'cc_setOrigin') return Promise.resolve({ ok: true, value: {} });
    return Promise.resolve({ ok: false, error: { code: 'internal', message: 'no handler' } });
  });
  const registered = {};
  const fakeCtx = {
    effect(fn) { try { fn(); } catch (e) {} return () => {}; },
    locale: { register() { return () => {}; }, bind() { return (k) => (typeof table[k] === 'string' ? table[k] : k); } },
    slots: {
      inject(name, cb) { cb(); return () => {}; },
      register(opts, comp) { registered[opts.name] = { opts, comp }; return () => {}; },
    },
  };
  const mod = registration.factory((id) => {
    if (id === 'react') return React;
    throw new Error('unexpected require: ' + id);
  });
  await mod.apply(fakeCtx);
  const store = registered['conversation.input.dock'].opts.inject('warmup').store;
  store.setSessionId(sessionId);
  return { store, calls, seen };
}

// ③a zh：取消删除 —— 只调只读预检、零改动、提示拿不到确认框/已取消
{
  const { store, calls, seen } = await boot({ locale: 'zh', confirmResult: false });
  await store.loadFromLibrary('lib-1');
  await store.refreshLibrary();
  const before = store.getSnapshot();
  calls.length = 0; seen.confirms.length = 0;
  await store.deleteFromLibrary('lib-1');
  const s = store.getSnapshot();
  check('③a 中文取消删除：确认框先展示影响摘要；取消后不发 cc_deleteFromLibrary、库/草稿/来源不变、提示取消',
    seen.confirms.length === 1 && seen.confirms[0].includes('确定删除已存角色「甲卡」（库 id：lib-1）？')
      && calls.some((c) => c.endpoint === 'cc_deletePreview')
      && !calls.some((c) => c.endpoint === 'cc_deleteFromLibrary')
      && s.library.length === before.library.length && s.draft.data.name === '甲卡' && s.currentLibraryId === 'lib-1'
      && s.deletedSnapshots.length === 0 && s.lastMsg === zh['store.unsavedNoConfirm'],
    JSON.stringify({ confirms: seen.confirms.length, eps: calls.map((c) => c.endpoint), lastMsg: s.lastMsg }).slice(0, 240));
}

// ③b zh：确认删除 → 摘要文案完整 → 删除 → toast / 快照列表 / 库与草稿 → 恢复
{
  const { store, calls, seen } = await boot({ locale: 'zh' });
  await store.loadFromLibrary('lib-1');
  calls.length = 0; seen.confirms.length = 0;
  await store.deleteFromLibrary('lib-1');
  const msg = seen.confirms[0] || '';
  const s1 = store.getSnapshot();
  const wantParts = ['确定删除已存角色「甲卡」（库 id：lib-1）？', '· 世界书：2 条', '· 分组 / 共享书：灯塔组（共享书 3 条，保留）',
    '· 人物关系：涉及 1 个节点、2 条边（节点降级为 orphan 并保留、边保留）',
    '· 当前草稿：正是这张卡 —— 删除后当前草稿会清空为空白草稿并释放草稿锁',
    '删除前会自动保存一份可恢复快照，可在「最近删除」里恢复；点取消不会改动任何内容。',
    '删除后角色库剩余：1 张'];
  const missingParts = wantParts.filter((p) => !msg.includes(p));
  const previewIdx = calls.findIndex((c) => c.endpoint === 'cc_deletePreview');
  const delIdx = calls.findIndex((c) => c.endpoint === 'cc_deleteFromLibrary');
  check('③b 中文确认删除：影响摘要七段齐全（卡名/id/世界书/分组共享书/关系/当前草稿/快照提示/剩余）',
    missingParts.length === 0 && previewIdx >= 0 && delIdx > previewIdx, 'missing=' + missingParts.join(' || ').slice(0, 300));
  const delCall = calls.find((c) => c.endpoint === 'cc_deleteFromLibrary');
  check('③c 删除 RPC 带 id 与当前 sessionId；成功后草稿清空、库少一张、toast 提示可恢复、最近删除列表刷新',
    !!delCall && delCall.payload.args.id === 'lib-1' && delCall.payload.args.sessionId === 'sess-copy-1'
      && s1.currentLibraryId === null && s1.draft.data.name === '' && s1.library.length === 1
      && s1.lastMsg === zh['store.deletedBackup'] && s1.deletedSnapshots.length === 1
      && s1.deletedSnapshots[0].snapshotId === 'dl-test-000001',
    JSON.stringify({ args: delCall && delCall.payload.args, lib: s1.library.length, snap: s1.deletedSnapshots.length, lastMsg: s1.lastMsg }).slice(0, 240));
  calls.length = 0;
  await store.restoreDeleted('dl-test-000001');
  const s2 = store.getSnapshot();
  const restoreCall = calls.find((c) => c.endpoint === 'cc_restoreDeletedLibrary');
  check('③d 中文从快照恢复：调 cc_restoreDeletedLibrary(snapshotId)、toast 已恢复、库回到 2 张、最近删除清空',
    !!restoreCall && restoreCall.payload.args.snapshotId === 'dl-test-000001'
      && s2.lastMsg === zh['store.restoredBackup'] && s2.library.length === 2 && s2.deletedSnapshots.length === 0,
    JSON.stringify({ lastMsg: s2.lastMsg, lib: s2.library.length, snap: s2.deletedSnapshots.length }).slice(0, 200));
}

// ③e en：确认删除 —— 英文摘要文案完整渲染 + toast 用英文
{
  const { store, calls, seen } = await boot({ locale: 'en' });
  await store.loadFromLibrary('lib-1');
  calls.length = 0; seen.confirms.length = 0;
  await store.deleteFromLibrary('lib-1');
  const msg = seen.confirms[0] || '';
  const wantParts = ['Delete saved character "甲卡" (library id: lib-1)?', '· Lorebook: 2 entries',
    '· Groups / shared book: 灯塔组 (shared book: 3 entries, kept)',
    '· Relationships: 1 node(s), 2 edge(s) involved (nodes are demoted to orphans and kept; edges are kept)',
    '· Current draft: this card — the draft will be cleared to a blank draft and its lock released',
    'A restorable snapshot is saved before deletion; restore it from "Recently deleted". Cancel changes nothing.',
    'Saved characters remaining after deletion: 1'];
  const missingParts = wantParts.filter((p) => !msg.includes(p));
  const s = store.getSnapshot();
  check('③e 英文确认删除：摘要七段齐全、toast 为英文可恢复提示、快照列表刷新',
    missingParts.length === 0 && s.lastMsg === en['store.deletedBackup'] && s.deletedSnapshots.length === 1
      && s.draft.data.name === '' && s.library.length === 1,
    'missing=' + missingParts.join(' || ').slice(0, 320));
}

// ③f zh：未入组 / 非当前草稿的卡 —— 摘要说「未加入分组」「草稿保持不变」、0 节点 0 边
{
  const other = { id: 'lib-2', name: '乙卡', entries: 1, remaining: 1, groups: [], groupCount: 0,
    relationNodes: 0, relationEdges: 0, currentDraftFromCard: false };
  const { store, seen } = await boot({ locale: 'zh', preview: other });
  await store.loadFromLibrary('lib-1');
  seen.confirms.length = 0;
  await store.deleteFromLibrary('lib-2');
  const msg = seen.confirms[0] || '';
  check('③f 中文删无关卡：摘要显示未加入分组 / 0 节点 0 边 / 草稿保持不变',
    msg.includes('· 分组 / 共享书：未加入分组') && msg.includes('涉及 0 个节点、0 条边')
      && msg.includes('不是这张卡 —— 当前草稿内容保持不变') && msg.includes('确定删除已存角色「乙卡」（库 id：lib-2）？'),
    msg.slice(0, 260));
}

// ③g zh：旧宿主 / 预检失败 → 退回通用确认文案；删除回包无 snapshot → toast 用 store.deleted
{
  const { store, seen } = await boot({ locale: 'zh', preview: null });
  await store.loadFromLibrary('lib-1');
  seen.confirms.length = 0;
  await store.deleteFromLibrary('lib-1');
  const s = store.getSnapshot();
  check('③g 预检不可用：确认框退回通用「不可撤销」文案；删除成功但无快照时 toast 为「已删除」',
    seen.confirms.length === 1 && seen.confirms[0] === zh['store.confirmDelete'] && s.lastMsg === zh['store.deleted']
      && s.deletedSnapshots.length === 0,
    JSON.stringify({ msg: seen.confirms[0], lastMsg: s.lastMsg }).slice(0, 220));
}

finish();
