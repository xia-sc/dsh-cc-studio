/**
 * 角色库入口 / 弹框回归测试（0.23.0）。
 *
 * 现象（用户截图）：左栏「⋯」菜单里的「另存为新 / 重命名 / ＋ 组」三项已经没用；
 *   重命名与新建分组应该放到顶部动作栏（校验 / 导出 / 保存 / 分组 / 删除 / 清空那一行），
 *   点击弹输入框完成；「另存为新」整条删除。
 * 0.39.1：分组新建统一走左栏「分组管理」弹层（见 tests/group-admin.test.mjs），
 *   动作栏的「＋ 组」与其输入弹框已删除；本文件改钉「动作栏不再有它」与源码守卫。
 *
 * 本文件把 lib/client.js 装进假 React harness，直接断言渲染出来的按钮、弹框与 RPC 调用。
 *
 * 运行：node tests/library-dialogs.test.mjs   （全绿退出码 0）
 */
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');

import { check, finish, createFakeReact, installClientRpc } from './harness.mjs';

// —— 假 React + 真实定时器 ——
// 本文件用 `await tick()`（真实 setTimeout 0）等 refreshLibrary 落地，所以不能走 loadClient 的
// 假定时器（它会吞掉 setTimeout，tick 永远不 resolve，顶成 unsettled top-level await）。
const { React, effectQueue, hooks } = createFakeReact();

const storage = new Map();
globalThis.localStorage = {
  getItem(k) { return storage.has(k) ? storage.get(k) : null; },
  setItem(k, v) { storage.set(k, String(v)); },
  removeItem(k) { storage.delete(k); },
};

let registration = null;
globalThis.window = { __ModuleLoader__: { load(def) { registration = def; } } };
new Function('window', src)(globalThis.window);
if (!registration) { console.log('FAIL  bundle 没有调用 window.__ModuleLoader__.load'); process.exit(1); }

const FAKE_LIB = [
  { id: 'lib-a', name: '陆昭', loreCount: 5, groupId: 'g1', tags: [] },
  { id: 'lib-b', name: '白十三', loreCount: 3, groupId: 'g1', tags: [] },
];
const fakeCtx = {
  effect(fn) { try { fn(); } catch (e) { console.log('FAIL  effect 抛错: ' + e.message); } return () => {}; },
  locale: { register() { return () => {}; }, bind() { return (k) => k; } },
  slots: {
    inject(name, cb) { cb(); return () => {}; },
    register(opts, comp) { registered[opts.name] = { opts, comp }; return () => {}; },
  },
};
const registered = {};

const calls = installClientRpc((endpoint, payload) => {
    if (endpoint === 'cc_listLibrary') return Promise.resolve({ ok: true, value: { entries: FAKE_LIB } });
    if (endpoint === 'cc_listGroups') return Promise.resolve({ ok: true, value: { groups: [] } });
    if (endpoint === 'cc_renameInLibrary') return Promise.resolve({ ok: true, value: { id: payload.args.id, name: payload.args.name } });
    if (endpoint === 'cc_createGroup') return Promise.resolve({ ok: true, value: { group: { id: 'g-new', name: payload.args.name } } });
    return Promise.resolve({ ok: false, error: { code: 'internal', message: 'no handler' } });
});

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
const tick = () => new Promise((r) => setTimeout(r, 0));

// 打开工坊（panelOpen=false 时整棵工坊树不渲染）
store.setPanel(true);
render().effects.forEach((fn) => { try { fn(); } catch (e) {} });
await tick(); await tick();   // 等 refreshLibrary 把假库拉回来（否则「重命名」没有对象可预填）
let tree = redraw();

// —— ① 左栏「⋯」菜单只剩导入 ——
// 0.47.1：下拉菜单阴影改用新拟态 token（var(--cc-raised)），改用菜单自身的定位特征找它。
const menuDivs = flatten(tree).filter((n) => n.type === 'div' && n.props && n.props.style
  && n.props.style.position === 'absolute' && n.props.style.zIndex === 5 && n.props.style.minWidth === 150);
const menuButtons = menuDivs.length ? flatten(menuDivs[0]).filter((n) => n.type === 'button') : [];
check('① 左栏「⋯」菜单只剩「导入」一项（另存为新 / 重命名 / ＋ 组 都不在菜单里）',
  menuButtons.length === 1 && menuButtons[0].children[0] === 'workshop.library.import',
  'items=' + menuButtons.map((b) => b.children[0]).join(','));

// —— ② 顶部动作栏保留「重命名」，不再有「＋ 组」 ——
check('② 顶部动作栏保留「重命名」，不再渲染「＋ 组」（新建分组只在左栏分组管理弹层）',
  byLabel(tree, 'workshop.library.rename').length === 1 && byLabel(tree, 'workshop.group.new').length === 0,
  'rename=' + byLabel(tree, 'workshop.library.rename').length + ' group=' + byLabel(tree, 'workshop.group.new').length);

// —— ③ 没载入库卡时「重命名」禁用 ——
check('③ 没载入库卡时「重命名」是禁用态（没有对象可改名）',
  byLabel(tree, 'workshop.library.rename')[0].props.disabled === true,
  String(byLabel(tree, 'workshop.library.rename')[0].props.disabled));

// —— ④ 载入一张卡 → 点重命名 → 弹框出现，输入框预填当前名字 ——
store.setCurrentLibraryId('lib-b');
tree = redraw();
const renameBtn = byLabel(tree, 'workshop.library.rename')[0];
check('④ 载入库卡后「重命名」可点', renameBtn.props.disabled === false, String(renameBtn.props.disabled));
renameBtn.props.onClick({});
tree = redraw();
const inputEls = flatten(tree).filter((n) => n.type === 'input');
const dialogInput = inputEls[inputEls.length - 1];
check('④b 点「重命名」弹出输入框，预填当前卡名（白十三）',
  !!dialogInput && dialogInput.props.value === '白十三' && dialogInput.props.autoFocus === true,
  dialogInput ? String(dialogInput.props.value) : 'missing');

// 弹框标题与遮罩：一个输入 + 明确标题
const dialogTitles = flatten(tree).filter((n) => n.type === 'strong' && n.children && n.children[0] === 'workshop.library.renameTitle');
check('④c 弹框标题写明「重命名」', dialogTitles.length === 1, String(dialogTitles.length));

// —— ⑤ 空名字时「完成」禁用 ——
dialogInput.props.onChange({ target: { value: '   ' } });
tree = redraw();
const doneBtns = byLabel(tree, 'action.done');
check('⑤ 名字为空（或全空格）时「完成」按钮禁用，不会提交空名字',
  doneBtns.length === 1 && doneBtns[0].props.disabled === true,
  'done=' + doneBtns.length + ' disabled=' + (doneBtns[0] && doneBtns[0].props.disabled));

// —— ⑥ 输入新名字并点「完成」→ 调用 cc_renameInLibrary(id, name)，弹框关闭 ——
const inputNow = flatten(tree).filter((n) => n.type === 'input').slice(-1)[0];
inputNow.props.onChange({ target: { value: '白十三·改' } });
tree = redraw();
const doneNow = byLabel(tree, 'action.done')[0];
check('⑥ 输入非空名字后「完成」可点', !!doneNow && doneNow.props.disabled === false, doneNow ? String(doneNow.props.disabled) : 'missing');
doneNow.props.onClick({});
await tick(); await tick();
const renameCall = calls.find((c) => c.endpoint === 'cc_renameInLibrary');
check('⑥b 点「完成」发出 cc_renameInLibrary，payload 是 {id, name}',
  !!renameCall && renameCall.payload.args.id === 'lib-b' && renameCall.payload.args.name === '白十三·改',
  renameCall ? JSON.stringify(renameCall.payload.args) : 'no call');
tree = redraw();
check('⑥c 提交后弹框自动关闭（不会第二次弹出来）',
  flatten(tree).filter((n) => n.type === 'input').every((n) => n.props.value !== '白十三·改'),
  '');

// —— ⑦ 取消：只关弹框，不发请求 ——
const beforeCancel = calls.length;
byLabel(tree, 'workshop.library.rename')[0].props.onClick({});
tree = redraw();
byLabel(tree, 'action.cancel')[0].props.onClick({});
tree = redraw();
check('⑦ 点「取消」关闭弹框且不发 RPC',
  calls.length === beforeCancel && flatten(tree).filter((n) => n.type === 'input').length === inputEls.length - 1,
  'newCalls=' + (calls.length - beforeCancel));

// —— ⑧ 「＋ 组」按钮 / 输入弹框 / 词条全部删除，新建分组只有分组管理弹层一条路 ——
check('⑧ 动作栏不再有「＋ 组」，新建分组的按钮 / 弹框 / 状态与词条都已删除',
  byLabel(tree, 'workshop.group.new').length === 0
  && src.indexOf('newGroupDraft') < 0 && src.indexOf('setNewGroupDraft') < 0
  && src.indexOf('workshop.group.new"') < 0 && src.indexOf('workshop.group.newTitle') < 0
  && src.indexOf('workshop.group.prompt') < 0, '');
check('⑧b 新建分组只剩分组管理弹层这一条路径（store.createGroup 仍被弹层调用，且不再依赖 keepCurrent 选项）',
  src.indexOf('store.createGroup(name)') > 0
  && src.indexOf('keepCurrent') < 0
  && src.indexOf('cc_createGroup') > 0, '');

// —— ⑨ 源码守卫：另存为新的旁路与旧内联输入都不许回来 ——
check('⑨ 「另存为新」的 store 方法 / 词条 / 菜单项都已删除（不再有两套保存行为）',
  src.indexOf('store.saveAsNewToLibrary') < 0 && src.indexOf('saveAsNewToLibrary:saveAsNewToLibrary') < 0
  && src.indexOf('workshop.library.saveAs') < 0 && src.indexOf('store.savedAsNew') < 0, '');
check('⑨b 分组名的内联输入（groupDraft）与新建分组弹框（newGroupDraft）已删除；重命名走 inputDialog，新建走分组管理弹层',
  src.indexOf('groupDraft') < 0 && src.indexOf('function inputDialog(') > 0 && src.indexOf('window.prompt(') < 0, '');
check('⑨c 删掉分组折叠视图后，关系章节有自己的分组选择器（openRelationsFor 仍可达）',
  src.indexOf('store.openRelationsFor(v)') > 0, '');

delete globalThis.window;

finish();
