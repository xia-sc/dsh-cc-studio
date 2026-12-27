/**
 * 0.47.1 新拟态细节走查回归（源码守卫）：
 *   现象：新拟态重构只替换了 S 样式表与 token，大量内联样式仍是旧的透明底描边 / 原生控件 /
 *         扁平告警条 / 旧紫硬编码；多个章节卡片各自把全局 s.lastMsg 渲染了一遍。
 *   本文件钉住：次级按钮的新拟态底座、动作栏层级、统一 select、导出面板配色、提示横幅、
 *         世界书等高双列、胶囊空卡名分隔符、重复 toast 清除、暗色层次与滚动条。
 */
import { check, finish, readRepo } from './harness.mjs';

const styleSrc = readRepo('src/client/050-s5.1-styles.js');
const capsuleSrc = readRepo('src/client/060-s6-capsule.js');
const navSrc = readRepo('src/client/071-s7.2-workshop-nav.js');
const formSrc = readRepo('src/client/072-s7.3-workshop-form.js');
const stSrc = readRepo('src/client/073-s7.4-workshop-st.js');
const exportSrc = readRepo('src/client/074-s7.5-workshop-export.js');
const fixSrc = readRepo('src/client/075-s7.6-workshop-fix.js');
const auditSrc = readRepo('src/client/076-s7.7-workshop-audit.js');
const sectionsSrc = readRepo('src/client/077-s7.8-workshop-sections.js');
const libSrc = readRepo('src/client/078-s7.9-workshop-library.js');
const panelSrc = readRepo('src/client/079-s7.10-workshop-group.js');
const settingsSrc = readRepo('src/client/080-s8-settings.js');
const zhSrc = readRepo('src/client/020-s2.1-i18n-zh.js');
const enSrc = readRepo('src/client/021-s2.2-i18n-en.js');
const uiSrc = [navSrc, formSrc, stSrc, exportSrc, fixSrc, auditSrc, sectionsSrc, libSrc, panelSrc, settingsSrc].join('\n');

check('① btnGhost 是新拟态凸起次级按钮（surface 渐变 + flat 阴影，不再透明无阴影）；btnDanger 同底座 + 危险字色',
  /btnGhost:\{ appearance:"none", border:0, background:"linear-gradient\(145deg,var\(--cc-surface-hi\),var\(--cc-surface-lo\)\)"[^\n]*boxShadow:"var\(--cc-flat\)"/.test(styleSrc)
    && !/btnGhost:\{[^\n]*background:"transparent"/.test(styleSrc)
    && /btnDanger:\{ appearance:"none", border:0, background:"linear-gradient\(145deg,var\(--cc-surface-hi\),var\(--cc-surface-lo\)\)"[^\n]*color:"var\(--cc-danger-ink\)"/.test(styleSrc),
  '');
check('② 统一的新拟态 select（appearance:none + 凹陷内阴影 + 自绘箭头），并接到动作栏 / 关系 / 设置',
  /select:\{ appearance:"none", WebkitAppearance:"none", border:0, borderRadius:12, background:"var\(--cc-surface-lo\)"[^\n]*boxShadow:"var\(--cc-pressed-sm\)"/.test(styleSrc)
    && /backgroundImage:"linear-gradient\(45deg, transparent 50%, var\(--cc-text-3\) 50%\)/.test(styleSrc)
    && panelSrc.includes('style:Object.assign({}, S.select, {maxWidth:130')
    && sectionsSrc.includes('Object.assign({}, S.select,')
    && settingsSrc.includes('Object.assign({}, S.select,'),
  '');
check('③ 底部动作栏不再双主按钮：刷新 / 校验 / 导出 / 重命名为 btnGhost，删除 / 清空为 btnDanger，保存仍是唯一 actionPrimary',
  /onClick:function\(\)\{ openExportPanel\(\); \}\}, t\("step\.export"\)\)/.test(panelSrc)
    && /style:S\.btnGhost, onMouseDown:stopFocusSteal, onClick:function\(\)\{ openExportPanel\(\); \}/.test(panelSrc)
    && /style:S\.btnDanger, disabled:!s\.currentLibraryId \|\| !!s\.libraryBusy/.test(panelSrc)
    && /style:S\.btnDanger, disabled:readOnly/.test(panelSrc)
    && panelSrc.includes('style:S.actionPrimary, disabled:readOnly')
    && !/Object\.assign\(\{\}, S\.btn, S\.btnGhost/.test(panelSrc),
  '');
check('④ 导出面板按钮不再用危险红/实心主色堆叠：JSON 保留主按钮，PNG/写 PNG/CHARX/校验走凸起次级',
  /store\.exportPNG\(\); \}\}, s\.busy==="exportPng"\? t\("action\.generating"\):t\("action\.exportPng"\)\)/.test(exportSrc)
    && /store\.embedIntoPng\(\); \}\}/.test(exportSrc)
    && /color:"var\(--cc-warn-ink\)"/.test(exportSrc)
    && /store\.exportCharx\(\); \}\}/.test(exportSrc)
    && exportSrc.indexOf('background:"var(--cc-danger)"') < 0
    && !/#e05555|#3a2a2a|rgba\(166,232,200|rgba\(232,166,166|#7c5cff/.test(uiSrc),
  '');
check('⑤ 旧透明描边覆盖已清掉：工具条 / 弹层取消 / 共享书 / 关系按钮都用统一底座',
  !/btnGhost[^\n]*(background:"transparent"|border:"1px)/.test(uiSrc)
    && !/Object\.assign\(\{\}, S\.btn, S\.btnGhost/.test(navSrc)
    && !/Object\.assign\(\{\}, S\.btn, S\.btnGhost/.test(auditSrc)
    && !/Object\.assign\(\{\}, S\.btn, S\.btnGhost/.test(sectionsSrc),
  '');
check('⑥ 提示横幅统一为 noticeStyle 凹陷槽（soft 色底 + 内阴影），旧的 rgba 扁平描边横幅全部退场',
  /function noticeStyle\(tone\)\{/.test(panelSrc)
    && /boxShadow:"var\(--cc-pressed-sm\)", flex:"none"\};/.test(panelSrc)
    && (panelSrc.match(/noticeStyle\("warn"\)/g) || []).length >= 3
    && (panelSrc.match(/noticeStyle\("danger"\)/g) || []).length >= 2
    && !/rgba\((224,85,85|124,92,255|255,170,60|127,127,127|232,120,120|96,165,250)/.test(panelSrc),
  '');
check('⑦ 全局 s.lastMsg 不再在每张卡片末尾重复渲染（只在底部动作栏 role=status 区域出现一次）',
  sectionsSrc.indexOf('s.lastMsg') < 0
    && exportSrc.indexOf('s.lastMsg') < 0
    && panelSrc.includes('s.lastMsg || t("workshop.footer.ready")')
    && /role:"status", "aria-live":"polite"/.test(panelSrc),
  '');
check('⑧ 世界书两列卡片等高（alignItems:stretch），常驻指标空态改用专用文案不再误导为依赖测试句',
  auditSrc.includes('alignItems:"stretch"')
    && auditSrc.includes('t("workshop.lore.constantEmpty")')
    && /"workshop\.lore\.constantEmpty":"[^"]+"/.test(zhSrc)
    && /"workshop\.lore\.constantEmpty":"[^"]+"/.test(enSrc),
  '');
check('⑨ 胶囊右侧元信息按片段拼接：空卡名不再留下孤立分隔点（「0 条世界书 · · v…」）',
  capsuleSrc.includes('var metaParts=[loreText];')
    && capsuleSrc.includes('if(cardName) metaParts.push(cardName);')
    && capsuleSrc.includes('if(s.buildInfo && s.buildInfo.build) metaParts.push("v"+s.buildInfo.build);')
    && capsuleSrc.includes('metaParts.join(" · ")')
    && !capsuleSrc.includes('loreText+" · "+draft.data.name'),
  '');
check('⑩ 新拟态控件补齐：自定义凹陷复选框（选中主色 + 白色对勾）、可见滚动条（color-mix）、暗色高光/层次增强',
  /input\[type=\\"checkbox\\"\]\{appearance:none; -webkit-appearance:none; width:16px; height:16px;/.test(styleSrc)
    && /input\[type=\\"checkbox\\"\]:checked\{[^\n]*background-image:url\(\\"data:image\/svg\+xml/.test(styleSrc)
    && styleSrc.includes('background:color-mix(in srgb, var(--cc-text-3) 50%, transparent)')
    && styleSrc.includes('--cc-surface-hi:#30364E')
    && styleSrc.includes('-7px -7px 16px rgba(255,255,255,.09)'),
  '');
check('⑪ 其余旧紫硬编码退场：左栏选中卡 / 折叠头像选中环 / 设置开关跟主题主色 token；空状态虚线框改凹陷槽',
  libSrc.includes('border:"1px solid " + (isCurrent ? "var(--cc-primary)" : "transparent")')
    && libSrc.includes('0 0 0 2px var(--cc-primary)')
    && !/7c5cff/.test(libSrc) && !/7c5cff/.test(settingsSrc)
    && !/dashed/.test(formSrc)
    && !/dashed/.test(sectionsSrc)
    && formSrc.includes('boxShadow:"var(--cc-pressed-sm)"'),
  '');
check('⑫ 头部品牌与头部控件：🎭 包进主色渐变圆角徽标；关闭按钮并入 32×32 凸起小方块（危险色软底 hover）',
  panelSrc.includes('width:34, height:34, borderRadius:11') && /fontSize:15\.5, fontWeight:800/.test(panelSrc)
    && /width:32, height:32, display:"flex", alignItems:"center", justifyContent:"center"/.test(panelSrc)
    && panelSrc.includes('background: hoverKey==="close"? "var(--cc-danger-soft)"')
    && auditSrc.includes('background: hoverKey==="export-close"? "var(--cc-danger-soft)"'),
  '');
check('⑬ 总览体检区与导出摘要改用新拟态表面/凹槽，不再用旧淡紫扁平框',
  auditSrc.includes('borderRadius:14, marginBottom:8, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", boxShadow:"var(--cc-flat)"')
    && auditSrc.includes('borderRadius:14, padding:"10px 12px", marginBottom:10, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"')
    && !auditSrc.includes('rgba(124,92,255,.55)'),
  '');

finish();
