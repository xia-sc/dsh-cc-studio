/**
 * 分组管理弹层回归测试（0.39.0）。
 *
 * 现象（用户截图）：左栏「已存角色」标题右侧只有「⋯（导入）」和折叠按钮；
 * 分组只有动作栏的「＋ 组」，改名 / 删除藏在关系章节底部 —— 用户说「只有添加没有删除」。
 * 修法：左栏头部（⋯ 菜单左侧）加「分组」入口 → 分组管理弹层：新建 / 重命名 / 删除都可达。
 * 0.39.1：动作栏的「＋ 组」也已删除 —— 新建分组同样只走这个弹层。
 *
 * 本文件把 lib/client.js 装进假 React harness，直接断言渲染出来的按钮、弹层与 RPC 调用。
 * 运行：node tests/group-admin.test.mjs   （全绿退出码 0）
 */
import { readFileSync } from 'node:fs';

import { check, finish, createFakeReact, installClientRpc } from './harness.mjs';

const src = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');

// —— 假 React + 真实定时器（与 library-dialogs.test.mjs 同一套装载方式）——
const { React, effectQueue, hooks } = createFakeReact();

const storage = new Map();
globalThis.localStorage = {
  getItem(k) { return storage.has(k) ? storage.get(k) : null; },
  setItem(k, v) { storage.set(k, String(v)); },
  removeItem(k) { storage.delete(k); },
};

let registration = null;
const confirmCalls = [];
globalThis.window = {
  __ModuleLoader__: { load(def) { registration = def; } },
  confirm(msg) { confirmCalls.push(String(msg)); return true; },
};
new Function('window', src)(globalThis.window);
if (!registration) { console.log('FAIL  bundle 没有调用 window.__ModuleLoader__.load'); process.exit(1); }

const FAKE_LIB = [
  { id: 'lib-a', name: '陆昭', loreCount: 5, groupId: 'g1', tags: [] },
  { id: 'lib-b', name: '白十三', loreCount: 3, groupId: 'g1', tags: [] },
];
const GROUPS = [
  { id: 'g1', name: '锁天司', memberCount: 2, hasBook: true, bookEntries: 3 },
  { id: 'g2', name: '测试', memberCount: 0, hasBook: false, bookEntries: 0 },
];

const calls = installClientRpc((endpoint, payload) => {
  const args = (payload && payload.args) || {};
  switch (endpoint) {
    case 'cc_listLibrary':
      return Promise.resolve({ ok: true, value: { entries: FAKE_LIB } });
    case 'cc_listGroups':
      return Promise.resolve({ ok: true, value: { groups: GROUPS.map((g) => Object.assign({}, g)) } });
    case 'cc_createGroup': {
      const g = { id: 'g-new-' + GROUPS.length, name: args.name, memberCount: 0, hasBook: false, bookEntries: 0 };
      GROUPS.push(g);
      return Promise.resolve({ ok: true, value: { group: g } });
    }
    case 'cc_renameGroup': {
      const g = GROUPS.find((x) => x.id === args.id);
      if (!g) return Promise.resolve({ ok: false, error: { code: 'not-found', message: '分组不存在' } });
      if (GROUPS.some((x) => String(x.id) !== String(args.id) && x.name === args.name)) {
        return Promise.resolve({ ok: false, error: { code: 'duplicate-name', message: '已有同名分组「' + args.name + '」' } });
      }
      g.name = args.name;
      return Promise.resolve({ ok: true, value: { group: g, changed: ['name'] } });
    }
    case 'cc_deleteGroup': {
      const i = GROUPS.findIndex((x) => x.id === args.id);
      if (i < 0) return Promise.resolve({ ok: false, error: { code: 'not-found', message: '分组不存在' } });
      GROUPS.splice(i, 1);
      return Promise.resolve({ ok: true, value: { deleted: 1, memberCleared: 0, bookDeleted: true } });
    }
    case 'cc_getGroup': {
      const g = GROUPS.find((x) => x.id === args.id);
      if (!g) return Promise.resolve({ ok: false, error: { code: 'not-found', message: '分组不存在' } });
      return Promise.resolve({ ok: true, value: { group: Object.assign({ nodes: [], edges: [], rev: 1 }, g), members: [], rev: 1 } });
    }
    case 'cc_getBook':
      return Promise.resolve({ ok: true, value: { exists: false } });
    default:
      return Promise.resolve({ ok: true, value: {} });
  }
});

const registered = {};
const fakeCtx = {
  effect(fn) { try { fn(); } catch (e) {} return () => {}; },
  locale: { register() { return () => {}; }, bind() { return (k) => k; } },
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

const overlay = registered['shell.overlay'];
const store = registered['conversation.input.dock'].opts.inject('warmup').store;
const t = (k) => k;

function render() {
  hooks.idx = 0;
  effectQueue.length = 0;
  const tree = overlay.comp({ store, t });
  const effects = effectQueue.slice();
  effectQueue.length = 0;
  return { tree, effects };
}
function redraw() { return render().tree; }
function flatten(node, out) {
  out = out || [];
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  (node.children || []).forEach((c) => flatten(c, out));
  return out;
}
const byLabel = (tree, key) => flatten(tree).filter((n) => n.type === 'button' && n.children && n.children[0] === key);
const byTitle = (tree, key) => flatten(tree).filter((n) => n.type === 'button' && n.props && n.props.title === key);
const byAria = (tree, key) => flatten(tree).filter((n) => n.type === 'button' && n.props && n.props['aria-label'] === key);
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { await tick(); await tick(); await tick(); };

// —— 打开工坊 ——
store.setPanel(true);
render().effects.forEach((fn) => { try { fn(); } catch (e) {} });
await settle();
let tree = redraw();

// —— ① 左栏头部出现「分组」入口（在 ⋯ 菜单左侧、折叠按钮之前）——
const manageBtns = byAria(tree, 'workshop.group.manageTitle');
const mb = manageBtns[0] || { props: {} };
const flat0 = flatten(tree);
const manageIdx = flat0.indexOf(manageBtns[0]);
const dotsIdx = flat0.findIndex((n) => n.type === 'summary' && n.children && n.children[0] === '⋯');
check('① 左栏「已存角色」头部渲染出分组管理入口（恰一枚图标按钮，带「分组管理」说明）',
  manageBtns.length === 1 && mb.props.title === 'workshop.group.manageTip' && mb.children && mb.children[0] === '📁',
  'count=' + manageBtns.length);
check('①b 入口在 ⋯ 菜单左侧（红框位置）', manageIdx >= 0 && dotsIdx >= 0 && manageIdx < dotsIdx,
  'manage@' + manageIdx + ' dots@' + dotsIdx);

// —— ② 点击 → 分组管理弹层打开，列出分组与卡数 / 共享书 ——
if (typeof mb.props.onClick === 'function') mb.props.onClick({});
await settle();
tree = redraw();
check('② 点「分组」打开分组管理弹层（标题 + store 开关）',
  store.getSnapshot().groupAdminOpen === true
  && flatten(tree).some((n) => n.type === 'strong' && n.children && n.children[0] === 'workshop.group.manageTitle'), '');
check('②b 弹层列出全部分组（含名称与重命名 / 删除按钮）',
  ['锁天司', '测试'].every((name) => flatten(tree).some((n) => n.type === 'div' && n.children && n.children[0] === name))
  && byTitle(tree, 'workshop.group.adminRenameTip').length === 2
  && byTitle(tree, 'workshop.group.adminDeleteTip').length === 2,
  'rename=' + byTitle(tree, 'workshop.group.adminRenameTip').length + ' delete=' + byTitle(tree, 'workshop.group.adminDeleteTip').length);
check('②c 每行显示卡数与共享书条数（文案走 i18n 键，不写死中文）',
  flatten(tree).some((n) => n.children && typeof n.children[0] === 'string' && n.children[0].indexOf('workshop.group.adminMeta') === 0),
  '');

// —— ③ 新建分组：输入 → 新建 → cc_createGroup，且不抢当前分组 ——
const newInput = flatten(tree).filter((n) => n.type === 'input' && n.props.placeholder === 'workshop.group.adminNewPlaceholder')[0];
const createBtn0 = byLabel(tree, 'workshop.group.adminCreate')[0] || { props: {} };
check('③ 弹层顶部有新建分组输入框（空值时「新建」禁用）',
  !!newInput && !!createBtn0.props && createBtn0.props.disabled === true, '');
if (newInput) {
  const currentBefore = store.getSnapshot().currentGroupId;
  newInput.props.onChange({ target: { value: '仙侠组' } });
  tree = redraw();
  const createBtn = byLabel(tree, 'workshop.group.adminCreate')[0] || { props: {} };
  check('③b 输入名称后「新建」可点', createBtn.props.disabled === false, String(createBtn.props.disabled));
  if (typeof createBtn.props.onClick === 'function') createBtn.props.onClick({});
  await settle();
  tree = redraw();
  const createCall = calls.filter((c) => c.endpoint === 'cc_createGroup').pop();
  check('③c 点「新建」发出 cc_createGroup，payload 是新分组名',
    !!createCall && createCall.payload.args.name === '仙侠组', createCall ? JSON.stringify(createCall.payload.args) : 'no call');
  check('③d 新分组出现在刷新后的列表里（宿主与 store 同步）',
    GROUPS.some((g) => g.name === '仙侠组') && (store.getSnapshot().groups || []).some((g) => g.name === '仙侠组')
    && byTitle(tree, 'workshop.group.adminDeleteTip').length === 3, 'groups=' + (store.getSnapshot().groups || []).length);
  const inpAfter = flatten(tree).filter((n) => n.type === 'input' && n.props.placeholder === 'workshop.group.adminNewPlaceholder')[0];
  check('③e 管理弹层里新建不抢当前分组（keepCurrent），输入框清空',
    store.getSnapshot().currentGroupId === currentBefore && !!inpAfter && inpAfter.props.value === '',
    'current=' + String(store.getSnapshot().currentGroupId));
} else {
  check('③b 输入名称后「新建」可点', false, 'missing input');
  check('③c 点「新建」发出 cc_createGroup，payload 是新分组名', false, 'missing input');
  check('③d 新分组出现在刷新后的列表里（宿主与 store 同步）', false, 'missing input');
  check('③e 管理弹层里新建不抢当前分组（keepCurrent），输入框清空', false, 'missing input');
}

// —— ④ 重命名：点重命名 → 行内输入框预填组名 → 保存 → cc_renameGroup → 列表刷新 ——
const rn0 = byTitle(tree, 'workshop.group.adminRenameTip')[0];
if (rn0) rn0.props.onClick({});
tree = redraw();
const renameInput = flatten(tree).filter((n) => n.type === 'input' && n.props['aria-label'] === 'workshop.group.adminRename')[0];
check('④ 点「重命名」出现行内输入框，预填当前组名',
  !!renameInput && renameInput.props.value === '锁天司' && renameInput.props.autoFocus === true,
  renameInput ? String(renameInput.props.value) : 'missing');
if (renameInput) {
  renameInput.props.onChange({ target: { value: '锁天司·改' } });
  tree = redraw();
  const saveBtn = byLabel(tree, 'workshop.group.adminSave')[0] || { props: {} };
  check('④b 改名后出现「保存」按钮且可点', !!saveBtn.props && saveBtn.props.disabled === false, String(saveBtn.props.disabled));
  if (typeof saveBtn.props.onClick === 'function') saveBtn.props.onClick({});
  await settle();
  tree = redraw();
  const renameCall = calls.filter((c) => c.endpoint === 'cc_renameGroup').pop();
  check('④c 点「保存」发出 cc_renameGroup {id, name}',
    !!renameCall && renameCall.payload.args.id === 'g1' && renameCall.payload.args.name === '锁天司·改',
    renameCall ? JSON.stringify(renameCall.payload.args) : 'no call');
  check('④d 重命名成功后列表与 store 刷新，行内输入框关闭',
    (store.getSnapshot().groups || [])[0].name === '锁天司·改'
    && flatten(tree).some((n) => n.type === 'div' && n.children && n.children[0] === '锁天司·改')
    && byLabel(tree, 'workshop.group.adminSave').length === 0, '');
} else {
  check('④b 改名后出现「保存」按钮且可点', false, 'missing input');
  check('④c 点「保存」发出 cc_renameGroup {id, name}', false, 'missing input');
  check('④d 重命名成功后列表与 store 刷新，行内输入框关闭', false, 'missing input');
}

// —— ⑤ 重命名失败（同名）：保留编辑框并显示宿主错误，不假装成功 ——
const rn1 = byTitle(tree, 'workshop.group.adminRenameTip')[0];
if (rn1) rn1.props.onClick({});
tree = redraw();
const ri2 = flatten(tree).filter((n) => n.type === 'input' && n.props['aria-label'] === 'workshop.group.adminRename')[0];
if (ri2) {
  ri2.props.onChange({ target: { value: '测试' } });
  tree = redraw();
  const save2 = byLabel(tree, 'workshop.group.adminSave')[0] || { props: {} };
  if (typeof save2.props.onClick === 'function') save2.props.onClick({});
  await settle();
  tree = redraw();
}
const dupInput = flatten(tree).filter((n) => n.type === 'input' && n.props['aria-label'] === 'workshop.group.adminRename')[0];
check('⑤ 同名重命名被拒：组名不变、编辑框保留、错误信息可见',
  GROUPS[0].name === '锁天司·改'
  && !!dupInput && dupInput.props.value === '测试'
  && String(store.getSnapshot().groupAdminMsg || '').indexOf('已有同名分组') >= 0
  && flatten(tree).some((n) => n.type === 'div' && n.children && typeof n.children[0] === 'string' && n.children[0].indexOf('已有同名分组') >= 0),
  'msg=' + String(store.getSnapshot().groupAdminMsg || '').slice(0, 40));
const cancelBtn = byLabel(tree, 'workshop.group.adminCancel')[0];
if (cancelBtn) cancelBtn.props.onClick({});
tree = redraw();
check('⑤b 取消编辑后回到普通行（不再有行内输入框）',
  byLabel(tree, 'workshop.group.adminSave').length === 0
  && flatten(tree).filter((n) => n.type === 'input' && n.props['aria-label'] === 'workshop.group.adminRename').length === 0, '');

// —— ⑥ 拿不到确认框时删除中止（不静默删）——
const realConfirm = globalThis.window.confirm;
delete globalThis.window.confirm;
const delBefore = calls.filter((c) => c.endpoint === 'cc_deleteGroup').length;
const del0 = byTitle(tree, 'workshop.group.adminDeleteTip')[0];
if (del0) del0.props.onClick({});
await settle();
tree = redraw();
check('⑥ 没有 window.confirm 时「删除」中止：不发出 cc_deleteGroup、给出提示',
  calls.filter((c) => c.endpoint === 'cc_deleteGroup').length === delBefore
  && GROUPS.length === 3
  && String(store.getSnapshot().groupAdminMsg || '').indexOf('store.unsavedNoConfirm') >= 0
  && byTitle(tree, 'workshop.group.adminDeleteTip').length === 3, '');
globalThis.window.confirm = realConfirm;

// —— ⑦ 有确认框 → 删除当前分组：cc_deleteGroup、列表刷新、当前分组 / 关系 / 共享书清空 ——
store.setCurrentGroupId('g1');
await settle();
tree = redraw();
check('⑦ 让 g1 成为当前分组（关系与共享书已载入）',
  store.getSnapshot().currentGroupId === 'g1' && !!store.getSnapshot().relations && !!store.getSnapshot().book, '');
const confirmBefore = confirmCalls.length;
const del1 = byTitle(tree, 'workshop.group.adminDeleteTip')[0];
if (del1) del1.props.onClick({});
await settle();
tree = redraw();
const delCall = calls.filter((c) => c.endpoint === 'cc_deleteGroup').pop();
check('⑦b 确认后发出 cc_deleteGroup {id}，并先经过确认框',
  !!delCall && delCall.payload.args.id === 'g1'
  && confirmCalls.length === confirmBefore + 1 && confirmCalls[confirmCalls.length - 1] === 'relations.confirmDeleteGroup',
  delCall ? JSON.stringify(delCall.payload.args) : 'no call');
check('⑦c 删除后列表 / store 同步移除该组，弹层保持打开并显示剩余分组',
  !GROUPS.some((g) => g.id === 'g1') && !(store.getSnapshot().groups || []).some((g) => g.id === 'g1')
  && store.getSnapshot().groupAdminOpen === true
  && byTitle(tree, 'workshop.group.adminDeleteTip').length === 2, '');
check('⑦d 删除的是当前分组：当前分组 / 关系 / 共享书清空',
  store.getSnapshot().currentGroupId === '' && store.getSnapshot().relations === null && store.getSnapshot().book === null, '');

// —— ⑧ 删除别的分组不清空当前正在看的关系视图 ——
store.setCurrentGroupId('g2');
await settle();
tree = redraw();
check('⑧ 让 g2 成为当前分组（关系已载入）', store.getSnapshot().currentGroupId === 'g2' && !!store.getSnapshot().relations, '');
// GROUPS 顺序现在是 [g2, 仙侠组]；删第二个（仙侠组）
const del2 = byTitle(tree, 'workshop.group.adminDeleteTip')[1];
if (del2) del2.props.onClick({});
await settle();
tree = redraw();
check('⑧b 删除非当前分组后：当前分组与关系保留，列表只剩 g2',
  !GROUPS.some((g) => g.name === '仙侠组') && GROUPS.length === 1
  && store.getSnapshot().currentGroupId === 'g2'
  && !!store.getSnapshot().relations
  && byTitle(tree, 'workshop.group.adminDeleteTip').length === 1, 'current=' + String(store.getSnapshot().currentGroupId));

// —— ⑨ 关闭弹层 ——
const closeBtns = byLabel(tree, 'action.closeX');
check('⑨ 弹层右上角有 ✕ 关闭按钮', closeBtns.length === 1, 'count=' + closeBtns.length);
if (closeBtns[0]) closeBtns[0].props.onClick({});
tree = redraw();
check('⑨b 点 ✕ 关闭弹层（store 开关关闭、标题消失）',
  store.getSnapshot().groupAdminOpen === false
  && !flatten(tree).some((n) => n.type === 'strong' && n.children && n.children[0] === 'workshop.group.manageTitle'), '');
// 再开一次：上一轮提示被清掉
const mb2 = byAria(tree, 'workshop.group.manageTitle')[0];
if (mb2) mb2.props.onClick({});
await settle();
tree = redraw();
check('⑨c 再次打开时清掉上一轮提示（不会把旧消息当成本次结果）',
  store.getSnapshot().groupAdminOpen === true && store.getSnapshot().groupAdminMsg === null, 'msg=' + String(store.getSnapshot().groupAdminMsg || '').slice(0, 30));

// —— ⑨d 成功提示只进弹层：不写全局 lastMsg（lastMsg 会在七个章节里各渲染一遍） ——
// 上一轮 rename / delete 成功后的 lastMsg 不应被写成本次操作的结果。
check('⑨d 弹层成功提示走 groupAdminMsg，不污染全局 lastMsg',
  src.indexOf('groupAdminMsg:t("workshop.group.adminCreated"') > 0
  && src.indexOf('groupAdminMsg:t("workshop.group.adminRenamed"') > 0
  && src.indexOf('groupAdminMsg:t("workshop.group.adminDeleted"') > 0
  && src.indexOf('lastMsg:t("workshop.group.adminCreated"') < 0
  && src.indexOf('lastMsg:t("workshop.group.adminRenamed"') < 0
  && src.indexOf('lastMsg:t("workshop.group.adminDeleted"') < 0, '');

// —— ⑩ 源码守卫：删组仍走 confirmDestructive（没有旁路 window.confirm），也没有 window.prompt ——
check('⑩ 分组管理走 RPC 且无 window.prompt / 原生 confirm 旁路',
  src.indexOf('cc_renameGroup') > 0 && src.indexOf('window.prompt(') < 0
  && src.indexOf('confirmDestructive("relations.confirmDeleteGroup", t)') > 0, '');
check('⑩b 顶部动作栏不再有「＋ 组」按钮（新建分组只走分组管理弹层，不再有第二个入口）',
  byLabel(tree, 'workshop.group.new').length === 0 && byLabel(tree, 'workshop.group.newTitle').length === 0, '');

delete globalThis.window;

finish();
