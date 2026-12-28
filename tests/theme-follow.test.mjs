/**
 * 主题跟随 DSH 回归测试（0.48.0）。
 *
 * 目标：工坊的亮 / 暗主题不再由插件自己开关与本地偏好决定，而是跟随 DSH 的
 * Appearance（light / dark / system，由宿主解析）。覆盖：
 *   ① 源码守卫：无插件本地主题偏好 / toggleTheme / 头部主题按钮；apply 订阅 theme/change 且按
 *      active.colorScheme（不是 preference / 主题 id）判断；有 DOM 属性与 prefers-color-scheme 兜底；
 *   ② theme 服务：preference=system 时按 active.colorScheme 取色；theme/change 实时切换；
 *   ③ 无 theme 服务时读 DOM：body[data-ds-dark-theme] / html[data-ds-theme-source]，MutationObserver 跟随；
 *   ④ 显式 light 偏好优先于系统暗色；没有 DOM 属性时退回 prefers-color-scheme，并监听其变化；
 *   ⑤ 卸载清理：theme/change 监听、MutationObserver、matchMedia 监听全部移除。
 *
 * 运行：node tests/theme-follow.test.mjs
 */
import { check, finish, loadClient, installClientRpc, readRepo } from './harness.mjs';

const styleSrc = readRepo('src/client/050-s5.1-styles.js');
const applySrc = readRepo('src/client/090-s9-apply.js');
const baseSrc = readRepo('src/client/040-s4.1-store-base.js');
const settingsSrc = readRepo('src/client/044-s4.5-store-settings.js');
const panelSrc = readRepo('src/client/079-s7.10-workshop-group.js');
const settingsViewSrc = readRepo('src/client/080-s8-settings.js');
const clientSrc = readRepo('lib/client.js');

// —— ① 源码守卫 ——
check('① 插件不再有自己的主题偏好与开关：无 localStorage 主题键、无 toggleTheme、头部无主题按钮',
  !/dsh-cc-studio-theme/.test(clientSrc) && !/toggleTheme/.test(clientSrc)
    && !/toggleTheme/.test(panelSrc) && !/theme\.toDark|theme\.toLight|theme\.darkShort|theme\.lightShort/.test(clientSrc),
  '');
check('② apply 订阅 DSH 的 theme/change，并按 active.colorScheme 判断亮暗（不是 preference / 主题 id）',
  /ctx\.on\("theme\/change", syncFromHost\)/.test(applySrc)
    && /snapshot\.active\.colorScheme === "dark" \|\| snapshot\.active\.colorScheme === "light"/.test(applySrc)
    && /snapshot\.preference/.test(applySrc) === false && /snapshot\.active\.id/.test(applySrc) === false,
  '');
check('③ 有服务晚到（ctx.inject）与 DOM 属性（data-ds-dark-theme / data-ds-theme-source）+ matchMedia 兜底',
  /ctx\.inject\(\["theme"\]/.test(applySrc)
    && /hostColorScheme\(themeSvc\)/.test(applySrc)
    && /new MutationObserver/.test(applySrc)
    && /attributeFilter:\["data-ds-dark-theme"\]/.test(applySrc)
    && /attributeFilter:\["data-ds-theme-source"\]/.test(applySrc)
    && /prefers-color-scheme: dark/.test(styleSrc) && /matchMedia\("\(prefers-color-scheme: dark\)"\)/.test(applySrc),
  '');
check('④ 初始亮暗取宿主解析结果：store 初始值走 hostColorScheme(ctx.theme)，ensureNeumoTheme 不再读 localStorage',
  /hostColorScheme\(ctx && ctx\.theme \? ctx\.theme : null\)/.test(baseSrc)
    && /applyCcTheme\(hostColorScheme\(null\)\)/.test(styleSrc)
    && !/dsh-cc-studio-theme/.test(styleSrc) && !/dsh-cc-studio-theme/.test(settingsSrc)
    && /html\[data-cc-theme=\\"dark\\"\] \.cc-scope\{/.test(styleSrc),
  '');
check('⑤ setTheme 只把宿主解析结果写进 html[data-cc-theme]；store 导出保留 setTheme、移除 toggleTheme',
  /function setTheme\(v\)\{\s*var next = applyCcTheme\(v\)/.test(settingsSrc)
    && /setTheme:setTheme,/.test(readRepo('src/client/049-s4.10-store-library.js'))
    && !/toggleTheme/.test(readRepo('src/client/049-s4.10-store-library.js')),
  '');
check('⑤b 设置页同样挂 .cc-scope + data-cc-theme（暗色下 --cc-* 不再按 :root 亮色解析），卡片 / 开关 / 下拉统一走新拟态 token',
  /return h\("div",\{className:"cc-scope", "data-cc-theme": theme,/.test(settingsViewSrc)
    && /var cardStyle = \{marginTop:12, background:"linear-gradient\(145deg,var\(--cc-surface-hi\),var\(--cc-surface-lo\)\)", border:"1px solid var\(--cc-hairline\)", borderRadius:18/.test(settingsViewSrc)
    && /role:"switch", "aria-checked": value\? "true":"false"/.test(settingsViewSrc)
    && /Object\.assign\(\{\}, S\.select,/.test(settingsViewSrc)
    && !/background:"var\(--dsw-alias-bg-layer-1\)"/.test(settingsViewSrc),
  '');

// —— 假 DOM / 假宿主环境 ——
function makeDom(init) {
  init = init || {};
  const bodyAttrs = new Set(init.bodyDark ? ['data-ds-dark-theme'] : []);
  const body = {
    hasAttribute(name) { return bodyAttrs.has(name); },
    setAttribute(name) { bodyAttrs.add(name); },
    removeAttribute(name) { bodyAttrs.delete(name); },
  };
  const documentElement = { dataset: {}, style: {} };
  if (init.source) documentElement.dataset.dsThemeSource = init.source;
  const headChildren = [];
  const document = {
    documentElement,
    body,
    head: { appendChild(el) { headChildren.push(el); return el; } },
    getElementById(id) { return headChildren.filter((el) => el.id === id)[0] || null; },
    createElement(tag) {
      return { tagName: String(tag).toUpperCase(), id: '', textContent: '', setAttribute(k, v) { this[k] = v; } };
    },
  };
  return {
    document, documentElement, body,
    setDark(dark) { if (dark) bodyAttrs.add('data-ds-dark-theme'); else bodyAttrs.delete('data-ds-dark-theme'); },
    setSource(src) { if (src) documentElement.dataset.dsThemeSource = src; else delete documentElement.dataset.dsThemeSource; },
  };
}

function boot(options) {
  options = options || {};
  const dom = options.dom || makeDom();
  globalThis.document = dom.document;

  const moInstances = [];
  globalThis.MutationObserver = function (cb) {
    this.cb = cb;
    this.disconnected = false;
    moInstances.push(this);
  };
  globalThis.MutationObserver.prototype.observe = function () {};
  globalThis.MutationObserver.prototype.disconnect = function () { this.disconnected = true; };

  let mqDark = !!options.mqDark;
  const mqListeners = [];
  globalThis.matchMedia = function (query) {
    return {
      get matches() { return mqDark; },
      addEventListener(type, fn) { if (type === 'change') mqListeners.push(fn); },
      removeEventListener(type, fn) { const i = mqListeners.indexOf(fn); if (i >= 0) mqListeners.splice(i, 1); },
    };
  };

  const { registration, React, hooks, storage } = loadClient();
  installClientRpc(function () { return Promise.resolve({ ok: true, value: {} }); });

  const themeSvc = options.themeSvc || null;
  const handlers = {};
  const disposers = [];
  const registered = {};
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d; },
    locale: { register() { return function () {}; }, bind() { return function (k) { return k; }; } },
    slots: {
      inject(name, cb) { cb(); return function () {}; },
      register(opts, comp) { registered[opts.name] = { opts, comp }; return function () {}; },
    },
    get(name) { return name === 'theme' ? themeSvc : undefined; },
    on(evt, fn) {
      (handlers[evt] = handlers[evt] || []).push(fn);
      return function () { handlers[evt] = (handlers[evt] || []).filter(function (x) { return x !== fn; }); };
    },
  };
  const mod = registration.factory(function (id) {
    if (id === 'react') return React;
    throw new Error('unexpected require: ' + id);
  });
  mod.apply(ctx);
  const store = registered['conversation.input.dock'].opts.inject('theme-test').store;
  return {
    dom, store, storage, hooks, registered, moInstances, mqListeners,
    emit(evt, arg) { (handlers[evt] || []).slice().forEach(function (fn) { fn(arg); }); },
    notifyDom() { moInstances.forEach(function (mo) { if (!mo.disconnected) mo.cb([]); }); },
    setMq(dark) { mqDark = dark; mqListeners.slice().forEach(function (fn) { fn({ matches: dark }); }); },
    dispose() { disposers.forEach(function (d) { try { d(); } catch (e) {} }); },
  };
}

function flatten(node, out) {
  out = out || [];
  if (Array.isArray(node)) { node.forEach(function (n) { flatten(n, out); }); return out; }
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  (node.children || []).forEach(function (c) { flatten(c, out); });
  return out;
}

// —— ② theme 服务：preference=system 时按 active.colorScheme 取色；theme/change 实时切换 ——
{
  let snap = { preference: 'system', active: { id: 'dark', colorScheme: 'dark', tokens: {} } };
  const themeSvc = { getTheme() { return snap; } };
  const dom = makeDom({ source: 'system' });
  const b = boot({ themeSvc, dom });
  check('⑥ theme 服务：preference=system、active.colorScheme=dark → 工坊为暗色，并写 html[data-cc-theme=dark]',
    b.store.getSnapshot().theme === 'dark' && dom.documentElement.dataset.ccTheme === 'dark'
      && !b.storage.has('dsh-cc-studio-theme') && typeof b.store.toggleTheme === 'undefined',
    JSON.stringify({ theme: b.store.getSnapshot().theme, cc: dom.documentElement.dataset.ccTheme }));

  snap = { preference: 'system', active: { id: 'light', colorScheme: 'light', tokens: {} } };
  b.emit('theme/change', snap);
  check('⑦ theme/change：系统配色切到亮色 → store 与 html 同步更新，无需插件自己的开关',
    b.store.getSnapshot().theme === 'light' && dom.documentElement.dataset.ccTheme === 'light',
    JSON.stringify({ theme: b.store.getSnapshot().theme, cc: dom.documentElement.dataset.ccTheme }));

  snap = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark', tokens: {} } };
  b.emit('theme/change', snap);
  check('⑧ 用户在 DSH 切到暗色 → 插件自动变暗（跟随 active.colorScheme，不读 preference）',
    b.store.getSnapshot().theme === 'dark' && dom.documentElement.dataset.ccTheme === 'dark',
    String(b.store.getSnapshot().theme));
}

// —— ③ 无 theme 服务：读 DOM 属性，MutationObserver 跟随 ——
{
  const dom = makeDom({ bodyDark: true, source: 'dark' });
  const b = boot({ themeSvc: null, dom });
  check('⑨ 无 theme 服务时读 DOM：body[data-ds-dark-theme] 存在 → 暗色',
    b.store.getSnapshot().theme === 'dark' && dom.documentElement.dataset.ccTheme === 'dark',
    String(b.store.getSnapshot().theme));

  dom.setDark(false);
  dom.setSource('light');
  b.notifyDom();
  check('⑩ 宿主把主题切成亮色（body 属性移除 + source=light）→ MutationObserver 触发同步',
    b.store.getSnapshot().theme === 'light' && dom.documentElement.dataset.ccTheme === 'light',
    String(b.store.getSnapshot().theme));

  dom.setDark(true);
  dom.setSource('dark');
  b.notifyDom();
  check('⑪ 宿主切回暗色 → 再次同步', b.store.getSnapshot().theme === 'dark',
    String(b.store.getSnapshot().theme));
}

// —— ④ 显式 light 优先于系统暗色；无 DOM 属性时退回 matchMedia ——
{
  const dom = makeDom({ bodyDark: false, source: 'light' });
  const b = boot({ themeSvc: null, dom, mqDark: true });
  check('⑫ DSH 明确设为亮色时，即使系统是暗色也不跟 OS（data-ds-theme-source=light 优先）',
    b.store.getSnapshot().theme === 'light' && dom.documentElement.dataset.ccTheme === 'light',
    String(b.store.getSnapshot().theme));

  const dom2 = makeDom();
  const b2 = boot({ themeSvc: null, dom: dom2, mqDark: true });
  check('⑬ 无服务且 DOM 未写属性时退回 prefers-color-scheme：系统暗色 → 暗色',
    b2.store.getSnapshot().theme === 'dark' && dom2.documentElement.dataset.ccTheme === 'dark',
    String(b2.store.getSnapshot().theme));
  b2.setMq(false);
  check('⑭ 系统配色变化（matchMedia change）→ 自动跟随到亮色',
    b2.store.getSnapshot().theme === 'light' && dom2.documentElement.dataset.ccTheme === 'light',
    String(b2.store.getSnapshot().theme));
}

// —— ⑤ 卸载清理 ——
{
  let snap = { preference: 'dark', active: { id: 'dark', colorScheme: 'dark', tokens: {} } };
  const themeSvc = { getTheme() { return snap; } };
  const dom = makeDom({ source: 'dark' });
  const b = boot({ themeSvc, dom, mqDark: true });
  const before = b.store.getSnapshot().theme;
  b.dispose();
  snap = { preference: 'light', active: { id: 'light', colorScheme: 'light', tokens: {} } };
  b.emit('theme/change', snap);
  check('⑮ 卸载清理：theme/change 监听移除（store 不再变化）、MutationObserver 断开、matchMedia 监听移除',
    before === 'dark' && b.store.getSnapshot().theme === 'dark'
      && b.moInstances.every(function (mo) { return mo.disconnected; })
      && b.mqListeners.length === 0,
    JSON.stringify({ theme: b.store.getSnapshot().theme, mo: b.moInstances.map(function (mo) { return mo.disconnected; }), mq: b.mqListeners.length }));
}

// —— ⑥ 设置页：根节点挂主题作用域，控件跟随主题 token ——
{
  const dom = makeDom({ source: 'dark' });
  const b = boot({
    themeSvc: { getTheme() { return { preference: 'dark', active: { id: 'dark', colorScheme: 'dark', tokens: {} } }; } },
    dom,
  });
  const comp = b.registered['plugins.bundle.config'].comp;
  b.hooks.idx = 0;
  const tree = comp({ store: b.store, t: function (k) { return k; } });
  const switches = flatten(tree).filter(function (n) { return n.type === 'button' && n.props && n.props.role === 'switch'; });
  check('⑯ 设置页根节点挂 .cc-scope + data-cc-theme=dark（与工坊同源），卡片 / 控件不再在暗色页面里露出亮色 token',
    tree.props.className === 'cc-scope' && tree.props['data-cc-theme'] === 'dark'
      && dom.documentElement.dataset.ccTheme === 'dark',
    JSON.stringify({ className: tree.props.className, theme: tree.props['data-cc-theme'] }));
  check('⑰ 设置页开关是可访问的自定义 switch：role=switch + aria-checked 与当前设置一致（默认开启项为 true）',
    switches.length >= 4 && switches.every(function (n) { return n.props['aria-checked'] === 'true' || n.props['aria-checked'] === 'false'; })
      && switches.some(function (n) { return n.props['aria-checked'] === 'true'; })
      && switches.some(function (n) { return n.props['aria-checked'] === 'false'; }),
    JSON.stringify(switches.map(function (n) { return n.props['aria-checked']; })));
}

finish();
