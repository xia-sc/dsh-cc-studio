/**
 * GitHub Issue #32 回归测试（0.47.0）：可访问性与国际化一致性打磨。
 *
 * 自动化范围：
 *   ① zh / en 词表键集与占位符一致；
 *   ② 去方向性措辞（i18n 词表、工具 / 宿主用户可见文案不再写左侧 / 右侧 / on the left / right）；
 *   ③ 新增世界书 / 主题 / 无障碍词条中英齐全；
 *   ④ 新拟态与 a11y 接线源码守卫：.cc-scope 作用域 + 亮暗 token、焦点可见、
 *      对话框 role/aria-modal/aria-label、Tab 焦点循环、Esc 逐层关闭、关闭后焦点回到胶囊、
 *      图标按钮 aria-label、footer 的 role=status aria-live、试一句结果区 aria-live；
 *   ⑤ 亮 / 暗主题关键颜色对的 WCAG AA 对比度（>= 4.5:1）与旧低对比硬编码色清退；
 *   ⑥ 主题切换（localStorage）、底部动作栏 / 主题按钮接线。
 *
 * 真实读屏 / 键盘真机冒烟仍需人工或后续 E2E 流程确认（不在本文件内假装覆盖）。
 * 运行：node tests/issue-32.test.mjs
 */
import { readFileSync } from 'node:fs';
import { check, finish, readRepo } from './harness.mjs';

function parseTable(src) {
  const out = {};
  for (const line of src.split(/\r?\n/)) {
    const re = /"([^"]+)"\s*:\s*("(?:[^"\\]|\\.)*")/g;
    let m;
    while ((m = re.exec(line))) {
      try { out[m[1]] = new Function('return (' + m[2] + ')')(); } catch (e) {}
    }
  }
  return out;
}
const zhSrc = readRepo('src/client/020-s2.1-i18n-zh.js');
const enSrc = readRepo('src/client/021-s2.2-i18n-en.js');
const NEW_KEYS = ['workshop.lore.simTitle', 'workshop.lore.simHint', 'workshop.lore.simButton', 'workshop.lore.costTitle',
  'workshop.lore.constantLabel', 'workshop.lore.worstLabel', 'workshop.lore.risksTitle', 'workshop.lore.deadTitle',
  'workshop.lore.addKeyAria', 'workshop.lore.removeKeyAria', 'workshop.lore.entryAria', 'workshop.lore.hitConstant',
  'workshop.lore.hitTriggered', 'workshop.lore.noHits', 'workshop.footer.ready', 'workshop.footer.aria',
  'workshop.aria.sections', 'theme.toDark', 'theme.toLight', 'theme.darkShort', 'theme.lightShort'];
const zh = parseTable(zhSrc);
const en = parseTable(enSrc);
const clientSrc = readRepo('lib/client.js');
const styleSrc = readRepo('src/client/050-s5.1-styles.js');
const panelSrc = readRepo('src/client/079-s7.10-workshop-group.js');
const capsuleSrc = readRepo('src/client/060-s6-capsule.js');
const applySrc = readRepo('src/client/090-s9-apply.js');
const loreSrc = readRepo('src/client/076-s7.7-workshop-audit.js');
const formSrc = readRepo('src/client/072-s7.3-workshop-form.js');
const libSrc = readRepo('src/client/078-s7.9-workshop-library.js');
const coreSrc = readRepo('src/client/070-s7.1-workshop-core.js');
const helperSrc = readRepo('src/client/071-s7.2-workshop-nav.js');
const uiFiles = ['072-s7.3-workshop-form.js', '073-s7.4-workshop-st.js', '074-s7.5-workshop-export.js',
  '075-s7.6-workshop-fix.js', '076-s7.7-workshop-audit.js', '077-s7.8-workshop-sections.js',
  '078-s7.9-workshop-library.js', '079-s7.10-workshop-group.js', '080-s8-settings.js'];
const uiSrc = uiFiles.map((f) => readRepo('src/client/' + f)).join('\n');

// —— ① 词表键集与占位符 ——
const zhKeys = Object.keys(zh).sort();
const enKeys = Object.keys(en).sort();
check('①a zh / en 词表键集完全相等（含新增世界书 / 主题 / a11y 词条）',
  zhKeys.length > 500 && zhKeys.join('|') === enKeys.join('|'),
  JSON.stringify({ zh: zhKeys.length, en: enKeys.length, onlyZh: zhKeys.filter((k) => !(k in en)).slice(0, 8), onlyEn: enKeys.filter((k) => !(k in zh)).slice(0, 8) }));
const ph = (s) => [...new Set([...String(s).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]))].sort().join(',');
const mism = zhKeys.filter((k) => (k in en) && ph(zh[k]) !== ph(en[k]));
check('①b 每个键的占位符集合中英一致（{name}/{n}/{groups}/{draft}/... 不允许漏翻）',
  mism.length === 0, mism.slice(0, 10).map((k) => k + ' zh=' + ph(zh[k]) + ' en=' + ph(en[k])).join(' | '));
check('①c 新增词条的占位符都只含 ASCII 标识符（没有半截花括号或中文变量；既有词条里的 {{char}}/CBS 示例不算）',
  NEW_KEYS.every((k) => {
    const stray = (s) => String(s).replace(/\{[a-zA-Z0-9_]+\}/g, '').indexOf('{') >= 0;
    return !stray(zh[k]) && !stray(en[k]);
  }), '');

// —— ② 去方向性措辞 ——
const dirZh = zhKeys.filter((k) => /左侧|右侧/.test(zh[k]));
const dirEn = enKeys.filter((k) => /on the left|on the right/i.test(en[k]));
check('②a zh 词表不再出现「左侧 / 右侧」，en 词表不再出现 on the left / on the right',
  dirZh.length === 0 && dirEn.length === 0,
  JSON.stringify({ zh: dirZh.slice(0, 6), en: dirEn.slice(0, 6) }));
check('②b 空草稿横幅：中文指引「已存角色」列表、英文指 Saved Characters，都不依赖左右方向',
  /已存角色/.test(zh['workshop.draft.fresh']) && !/左侧|右侧/.test(zh['workshop.draft.fresh'])
    && /Saved Characters/i.test(en['workshop.draft.fresh']) && !/on the left|on the right/i.test(en['workshop.draft.fresh']), '');
check('②c 删除摘要 / toast 的「最近删除」提示同样去掉「左侧 / on the left」',
  !/左侧/.test(zh['store.confirmDeletePreviewBackup']) && !/左侧/.test(zh['store.deletedBackup'])
    && !/on the left/i.test(en['store.confirmDeletePreviewBackup']) && !/on the left/i.test(en['store.deletedBackup']), '');
const toolDirs = ['lib/tools/group.js', 'lib/tools/library.js'].flatMap((f) => {
  return readRepo(f).split(/\r?\n/).map((l, i) => [f + ':' + (i + 1), l])
    .filter(([, l]) => !/^\s*(\/\/|\*)/.test(l) && /左侧|右侧/.test(l)).map(([n]) => n);
});
check('②d 工具用户可见文案（lib/tools/group.js / library.js 非注释行）不再依赖左右方向词',
  toolDirs.length === 0, toolDirs.join(','));

// —— ③ 新增文案中英齐全 ——
check('③ 世界书试一句 / 常驻指标 / aria-label / 主题切换等新增词条中英齐全、非空且不相同（英文非漏翻）',
  NEW_KEYS.every((k) => typeof zh[k] === 'string' && zh[k].length > 0 && typeof en[k] === 'string' && en[k].length > 0 && zh[k] !== en[k]),
  NEW_KEYS.filter((k) => !(typeof zh[k] === 'string' && zh[k].length > 0 && typeof en[k] === 'string' && en[k].length > 0 && zh[k] !== en[k])).join(', '));

// —— ④ 新拟态作用域 / 主题 / a11y 接线（源码守卫，构建产物同样检查） ——
check('④a 主题样式注入：ensureNeumoTheme 在 050 定义并在 apply 中调用；CSS 含 .cc-scope、亮暗 token、focus-visible、reduced-motion',
  /function ensureNeumoTheme\(\)/.test(styleSrc) && /ensureNeumoTheme\(\);/.test(applySrc)
    && /cc-studio-neumo/.test(styleSrc) && /\.cc-scope\{/.test(styleSrc) && /data-cc-theme=\\"dark\\"|data-cc-theme="dark"/.test(styleSrc)
    && /--dsw-alias-bg-base:var\(--cc-surface-lo\)/.test(styleSrc) && /:focus-visible\{outline:3px solid var\(--cc-focus\)/.test(styleSrc)
    && /prefers-reduced-motion: reduce/.test(styleSrc) && /ensureNeumoTheme\(\);/.test(clientSrc),
  JSON.stringify({ fn: /function ensureNeumoTheme\(\)/.test(styleSrc), call: /ensureNeumoTheme\(\);/.test(applySrc), scope: /\.cc-scope\{/.test(styleSrc) }));
check('④b 工坊根 overlay 挂 .cc-scope + data-cc-theme；胶囊同样挂主题作用域并带 data-cc-capsule（焦点归还目标）',
  /return h\("div",\{style:S\.overlay, className:"cc-scope", "data-cc-theme": s\.theme,/.test(panelSrc)
    && /className:"cc-scope", "data-cc-theme": s\.theme/.test(capsuleSrc) && /"data-cc-capsule":"1"/.test(capsuleSrc)
    && clientSrc.includes('"data-cc-capsule":"1"'), '');
check('④c 新拟态 S 样式表使用 cc token，并含底部动作栏 / 状态点 / 主按钮样式',
  /btn:\{ appearance:"none", border:0, background:"linear-gradient\(145deg,var\(--cc-primary-hi\)/.test(styleSrc)
    && /actionbar:\{/.test(styleSrc) && /actionPrimary:\{/.test(styleSrc) && /statusDot:\{/.test(styleSrc)
    && /readCard:\{ background:"linear-gradient\(145deg,var\(--cc-surface-hi\)/.test(styleSrc)
    && /libraryAvatar:\{[^\n]*linear-gradient\(135deg,var\(--cc-primary-hi\)/.test(styleSrc), '');
check('④d 工坊对话框 role/aria-modal/aria-label + 可聚焦面板（ref:panelElRef, tabIndex:-1）；锚点栏 role=navigation + aria-label',
  /h\("div",\{style:S\.workshop, role:"dialog", "aria-modal":"true", "aria-label":t\("panel\.title"\), ref:panelElRef, tabIndex:-1\}/.test(panelSrc)
    && /role:"navigation", "aria-label":t\("workshop\.aria\.sections"\)/.test(panelSrc), '');
check('④e 键盘：打开时焦点移入面板、关闭后焦点回到胶囊；Tab 在主面板内循环；Esc 逐层关闭；子弹窗 trapModalKey',
  /var panelElRef = React\.useRef\(null\)/.test(coreSrc) && /var panelWasOpenRef = React\.useRef\(false\)/.test(coreSrc)
    && /\[data-cc-capsule\]/.test(coreSrc) && /el\.focus\(\{preventScroll:true\}\)/.test(coreSrc)
    && /document\.addEventListener\("keydown", onKey\)/.test(coreSrc) && /ev\.key === "Escape"/.test(coreSrc)
    && /store\.setPanel\(false\)/.test(coreSrc) && /ev\.shiftKey/.test(coreSrc)
    && /function trapModalKey\(ev, onClose\)/.test(helperSrc)
    && (clientSrc.match(/onKeyDown:function\(ev\)\{ trapModalKey\(ev, /g) || []).length >= 7
    && (clientSrc.match(/"data-cc-submodal":"1"/g) || []).length >= 7,
  JSON.stringify({ trap: (clientSrc.match(/trapModalKey\(ev, /g) || []).length, sub: (clientSrc.match(/"data-cc-submodal":"1"/g) || []).length }));
check('④f 子弹窗文案：分组管理、导出、模型修、关系编辑、输入弹框、世界观/文本大框都补了 role=dialog + aria-modal + aria-label + Esc/Tab 捕获',
  ['075-s7.6-workshop-fix.js', '076-s7.7-workshop-audit.js', '077-s7.8-workshop-sections.js', '078-s7.9-workshop-library.js', '079-s7.10-workshop-group.js']
    .every((f) => /"data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label"/.test(readRepo('src/client/' + f)) || /"data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label"/.test(readRepo('src/client/' + f).replace(/\n/g, ' '))),
  '');
check('④g 状态通知：底部动作栏的保存 / 校验 / 删除 toast（lastMsg）在 role=status aria-live=polite 区域；试一句结果区 aria-live=polite 且错误 role=alert',
  /h\("footer",\{style:S\.actionbar, "aria-label": t\("workshop\.footer\.aria"\)\},/.test(panelSrc)
    && /role:"status", "aria-live":"polite"/.test(panelSrc) && /s\.lastMsg \|\| t\("workshop\.footer\.ready"\)/.test(panelSrc)
    && /"aria-live":"polite"/.test(loreSrc) && /role:"alert"/.test(loreSrc), '');
check('④h 纯图标 / 无文字按钮补齐可读名称：大框展开（⛶）、已存角色折叠（«）、⋯ 菜单、搜索框、关闭按钮、分组按钮、导出关闭',
  (formSrc.match(/"aria-label":t\("action\.expand"\)/g) || []).length >= 2
    && /"aria-label":t\("workshop\.library\.collapse"\)/.test(libSrc) && /"aria-label":t\("workshop\.library\.actions"\)/.test(libSrc)
    && /"aria-label":t\("workshop\.library\.searchPlaceholder"\)/.test(libSrc)
    && /"aria-label":t\("workshop\.group\.manageTitle"\)/.test(libSrc)
    && /"aria-label":t\("action\.close"\)/.test(panelSrc) && /"aria-label":t\("export\.close"\)/.test(readRepo('src/client/076-s7.7-workshop-audit.js')), '');
check('④i 主题切换按钮：带中英 aria-label / title（theme.toDark / theme.toLight），点击调 store.toggleTheme；store 导出 setTheme/toggleTheme',
  /aria-label":t\(s\.theme==="dark"\?"theme\.toLight":"theme\.toDark"\)/.test(panelSrc)
    && /store\.toggleTheme\(\)/.test(panelSrc) && /toggleTheme:toggleTheme/.test(clientSrc) && /setTheme:setTheme/.test(clientSrc), '');

// —— ⑤ WCAG AA 对比度（从 050 源码里取亮 / 暗 token 计算） ——
function hexOf(part, name) {
  const m = new RegExp('--cc-' + name + ':(#[0-9A-Fa-f]{6})').exec(part);
  return m ? m[1] : null;
}
const darkStart = styleSrc.indexOf('--cc-bg:#171A26');
const lightPart = styleSrc.slice(0, darkStart);
const darkPart = styleSrc.slice(darkStart);
function srgb(hex) { const h = hex.slice(1); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); }
function lum(hex) { const c = srgb(hex); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function ratio(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
const PAIRS = [['text', 'bg'], ['text-2', 'surface-lo'], ['text', 'surface-hi'], ['primary-ink', 'primary-soft'],
  ['ok-ink', 'ok-soft'], ['warn-ink', 'warn-soft'], ['danger-ink', 'danger-soft'], ['on-primary', 'primary']];
function contrastOf(part) {
  const out = [];
  for (const [fg, bg] of PAIRS) {
    const a = hexOf(part, fg), b = hexOf(part, bg);
    if (!a || !b) { out.push({ pair: fg + '/' + bg, missing: !a ? fg : bg }); continue; }
    out.push({ pair: fg + '/' + bg, ratio: Number(ratio(a, b).toFixed(2)) });
  }
  return out;
}
const lightPairs = contrastOf(lightPart);
const darkPairs = contrastOf(darkPart);
const lowLight = lightPairs.filter((p) => p.ratio === undefined || p.ratio < 4.5);
const lowDark = darkPairs.filter((p) => p.ratio === undefined || p.ratio < 4.5);
check('⑤a 亮色主题关键文字 / 背景色对全部达到 WCAG AA（>= 4.5:1）',
  lightPairs.length === PAIRS.length && lowLight.length === 0,
  lowLight.map((p) => p.pair + '=' + (p.ratio === undefined ? 'missing ' + p.missing : p.ratio)).join(', '));
check('⑤b 暗色主题关键文字 / 背景色对全部达到 WCAG AA（>= 4.5:1）',
  darkPairs.length === PAIRS.length && lowDark.length === 0,
  lowDark.map((p) => p.pair + '=' + (p.ratio === undefined ? 'missing ' + p.missing : p.ratio)).join(', '));
check('⑤c 旧低对比硬编码状态色（#e8a6a6 / #a6e8c8 / #ffc46b / #e8a643）已从 UI 文件清退，改用 token',
  !/#e8a6a6|#a6e8c8|#ffc46b|#e8a643/i.test(uiSrc),
  (uiSrc.match(/#e8a6a6|#a6e8c8|#ffc46b|#e8a643/gi) || []).join(','));

check('⑥ 真机走查回归：暗色主题由 html[data-cc-theme] 全局驱动（胶囊与工坊同步）；ensureNeumoTheme 初始化 + setTheme 同步写 documentElement；重开工坊滚回当前章节',
  /html\[data-cc-theme=\\"dark\\"\] \.cc-scope\{/.test(styleSrc)
    && /if\(root && root\.dataset && !root\.dataset\.ccTheme\)/.test(styleSrc) && /root\.dataset\.ccTheme = saved === "dark" \? "dark" : "light"/.test(styleSrc)
    && /document\.documentElement\.dataset\.ccTheme = next/.test(readRepo('src/client/044-s4.5-store-settings.js'))
    && /scrollToSection\(Number\(s\.cur\) \|\| 0\)/.test(coreSrc),
  '');
// —— ⑥ 主题偏好 / 样式与构建产物 ——
check('⑥a 主题偏好持久化到 localStorage（dsh-cc-studio-theme），初始从本地读取（非写死深色）',
  /localStorage\.setItem\("dsh-cc-studio-theme", next\)/.test(readRepo('src/client/044-s4.5-store-settings.js'))
    && /localStorage\.getItem\("dsh-cc-studio-theme"\) === "dark"/.test(readRepo('src/client/040-s4.1-store-base.js')), '');
check('⑥b 构建产物 lib/client.js 已同步上述改动（构建一致性由 build-parity 另行守卫）',
  clientSrc.includes('.cc-scope{') || clientSrc.includes('function ensureNeumoTheme()'));
check('⑥c 世界书条目的触发词编辑按钮带 aria-label（移除 / 添加 / 启用停用），风险与死条目提示为文本而非仅靠颜色',
  /workshop\.lore\.removeKeyAria/.test(loreSrc) && /workshop\.lore\.addKeyAria/.test(loreSrc)
    && /workshop\.lore\.entryAria/.test(loreSrc) && /workshop\.lore\.risksTitle/.test(loreSrc) && /workshop\.lore\.deadTitle/.test(loreSrc), '');

finish();
