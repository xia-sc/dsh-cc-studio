# 更新日志

`dsh-cc-studio` 的版本变更记录，倒序排列（最新在上）。**只保留 0.12.0 起的版本**；0.11.x 及更早见 git 历史。

格式：最新版本按「新增 / 修复」写；更早的小节按现象 → 根因 → 修法 → 生效方式。

## 0.48.2

**dsh 0.4.1-alpha.1 适配：纳入实测兼容矩阵，运行时代码零改动**

### 新增 / 修复

- **dsh `0.4.1-alpha.1` 实测纳入兼容矩阵**
  - 现象：`dsh.compatibility.dshReleases`、README 与 `AGENT-NOTES` §J 只列了 `0.3.0-rc.5` / `0.4.0-alpha.1`；虽然 `engines.dsh`（`>=0.3.0-rc.5 <0.5.0-0`）已接受 `0.4.1-alpha.1`，但矩阵与 L2 fixture 仍锚在 `0.4.0-alpha.1`。
  - 根因：本轮升级审计只做了实测，尚未补声明与快照。
  - 修法：`dshReleases` 增加 `0.4.1-alpha.1: compatible`；`tests/fixtures/preset-composition.json` 用 0.4.1 重生成（行集不变）；`tests/preset-install.test.mjs` 的兼容窗口守卫扩展为覆盖三版；README / README_EN / `AGENT-NOTES.md` §J / `ROADMAP.md` / `COMPAT-AUDIT.md` 与预设行差注释同步。**运行时代码与预设行集零改动**，保留 `0.3.0-rc.5` / `0.4.0-alpha.1` 的兼容窗口。
  - 0.4.1 行为提示：新建会话的默认模式改为智能体模式（`ptc`），`standard` / `cordis` 变为 legacy 且默认关闭，`minimal` 隐藏；`cc` 预设仍可见可选，但不再默认，需在模式选择器手动切到「CC 模式」。CC 预设未补 0.4.1 内置 `standard` / `ptc` 新增的 `tool-cua` 与 `progress-updates` 两行，属能力差异、不判 `broken`（共享行集还要覆盖旧版，且 CC 模式做角色卡创作用不到；理由已写进 `presets/cc.patch.yml` 注释）。
  - 生效方式：重启 dsh / 刷新页面后可见新版兼容矩阵；预设与运行时代码未改，无需重建客户端。

### 验证

- `npm test`：全量通过（含重生成的 L2 fixture 与更新后的兼容窗口守卫）。
- L2 `dsh <profile> --dump-config`（0.4.1-alpha.1 隔离 `DSH_HOME`）：组合成功，顶层 2 行；`preset-cc` 23 行 + 组内 7 行，行集与 0.4.0-alpha.1 快照一致。
- L3 `npm run e2e`（隔离实例）：全部 PASS，0 失败。
- 活实例：`agentPresets/list` 中 `cc` 无 `broken`；`session/create` 以 `agentPreset: "cc"` 新建成功，`cc_isCcMode` 为 true，`cc_getDraft` 正常；`cc_promptSession` 对不存在会话仍返回 `session/not-found`。`pluginManager/listPlugins` 中 `dsh-cc-studio` 与 `preset-cc` 均 `enabled: true`、`fiberPhase: "active"`。
- 真实浏览器（Playwright，隔离实例）：console error 0；模式选择器列出「CC 模式」及描述，选中后胶囊渲染；点开工坊七章节、底部动作栏（校验 / 导出 / 清空 / 保存当前）与左栏已存角色正常；插件详情页设置面板正常；主题随系统深浅色切换同步。
- 0.4.1 升级指南核对：`v0.4.0-alpha.1` / `v0.4.0-alpha.2` / `v0.4.0-alpha.3` / `v0.4.0-rc.2` 四段与安装包的 `v0.4.1-alpha.1` 段逐条对照插件表面，无破坏性命中（插件不调用 `agentPresets.recompose`、Cordis fiber/bail、inbox `pendingSubmissions`、`workspace/*`、`writeText/writeBytes`、`preset-cordis` 等）。
- 版本号同步：`package.json`、`lib/agent.js` 的 `BUILD`、README / README_EN 顶部版本行与更新日志摘录、本小节均为 `0.48.2`。
## 0.48.1

**README 顶部兼容声明对齐，并清理低于 0.3.0-rc.5 的旧锚点（仅文档与测试）**

### 修复

- **README 顶部兼容摘要与 `package.json` 不一致**
  - 现象：`README.md` / `README_EN.md` 顶部表格仍写 `DSH >=0.4.0-alpha.1 <0.5.0-0`（npm 页面头部展示的就是它），与正文「兼容与权限」及 `package.json` 的 `>=0.3.0-rc.5 <0.5.0-0` 相反——读者会以为 `0.3.0-rc.5` 不受支持。
  - 根因：0.42.4 把兼容窗口回调到 `0.3.0-rc.5` 时只改了 `package.json` 与 README 的兼容节，漏了顶部表格；既有的 README 版本守卫只检查版本号 token 是否在白名单，抓不到范围值与 `engines.dsh` 不一致。
  - 修法：两份 README 顶部表格改回 `>=0.3.0-rc.5 <0.5.0-0`；`tests/preset-install.test.mjs` 新增回归守卫——两份 README 前 20 行的顶部兼容表必须包含 `engines.dsh`。
  - 生效方式：仅文档与测试改动；无需重启 dsh 或重建客户端。
- **清掉低于 `0.3.0-rc.5` 的旧版本锚点（不改变运行时行为与兼容范围）**
  - 预设文件头注与若干历史注释仍把 `>=0.3.0-rc.1` / `0.2.2-rc.1` / `0.2.0` / `0.1.7` 写成现行基准；`ROADMAP.md` 的 L2 现状仍写 fixture 对应 `0.2.2-rc.1`（实际锚 `0.4.0-alpha.1`）；`AGENTS.md` / `AGENT-NOTES.md` 的确认门禁仍写“0.3.0-rc.4 核对”，§M 仍以旧下限解释不补 standard 新键；若干测试头注与断言名仍以 `0.2.x` / `0.3.0-rc.4` 为现行锚点。
  - 修法：统一改成当前兼容窗口（`>=0.3.0-rc.5`，实测版本 `0.3.0-rc.5` / `0.4.0-alpha.1`）或不带版本号的表述；预设只改注释、行集与配置未变；已弃用版本清单、README 版本白名单与 CHANGELOG / COMPAT-AUDIT 历史记录有意保留。
  - 生效方式：仅文档、预设注释与测试文案；重启 dsh 仍加载同一份预设行集。

### 验证

- `node tests/preset-install.test.mjs`：62/62 通过（含新增的 README 顶部兼容摘要守卫）。
- `npm test`：全量通过。
- 版本号同步：`package.json`、`lib/agent.js` 的 `BUILD`、README / README_EN 的版本行与更新日志摘录、本小节均为 `0.48.1`。

## 0.48.0

**工坊主题跟随 DSH 的 Appearance 设置（亮 / 暗 / 跟随系统自动切换）**

### 变更

- **工坊主题（暗色 / 亮色）改为跟随 DSH，不再由插件单独设置**
  - 现象：DSH 切到暗色（或系统配色变化）后，工坊与胶囊仍停在插件自己的亮色 / 旧偏好；工坊头部还挂着一枚与 DSH 设置重复的主题切换按钮。
  - 根因：插件用 `localStorage["dsh-cc-studio-theme"]` 与 `toggleTheme()` 维护独立主题偏好，没有读取 DSH 的 `theme` 服务（`active.colorScheme`）或 `ui-layout` 写到 DOM 的解析结果。
  - 修法：`apply` 订阅客户端 `theme` 服务的 `theme/change`，按 `active.colorScheme` 解析亮暗（`preference` 可能是 `system`，不能直接拿来判断）；服务缺失或晚到时退回读 `body[data-ds-dark-theme]` / `html[data-ds-theme-source]`（MutationObserver）以及 `prefers-color-scheme`（含变化监听）。移除插件自己的主题开关、`toggleTheme` 与本地偏好键，头部只保留关闭按钮。
  - 生效方式：刷新页面（客户端）。
- **主题相关 i18n 清理**：移除已无调用点的 `theme.toDark` / `theme.toLight` / `theme.darkShort` / `theme.lightShort`（中英同步）。
- **设置页在暗色主题下控件割裂、样式突兀**
  - 现象：DSH 切到暗色后，插件设置页的下拉框（日志等级）、「刷新状态」「复制诊断信息」仍是浅色底深色字，卡片是旧扁平描边，开关像原生控件。
  - 根因：`SettingsView` 根节点没有挂 `.cc-scope` / `data-cc-theme`，`--cc-*` 在暗色宿主页里仍按 `:root` 的亮色值解析；卡片、开关也没有跟上新拟态样式。
  - 修法：设置页根节点加 `className:"cc-scope"` + `data-cc-theme`；卡片改为新拟态凸起表面；开关改为凹陷轨道 + 凸起滑块的自定义 `role=switch`（带 `aria-checked`）；数字输入、滑块与下拉统一走主题 token。
  - 生效方式：刷新页面（客户端）。

### 验证

- 新增 `tests/theme-follow.test.mjs`（源码守卫 + theme 服务 / DOM / matchMedia / 卸载清理 / 设置页作用域与开关可访问性），并登记 `npm test`；同步更新 `issue-27` / `issue-32` 的主题断言。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`；版本号同步 package.json / `lib/agent.js` / README / README_EN / 本小节。

## 0.47.1

**新拟态细节走查修复（Soft UI Evolution 收尾）**

### 修复

- **内联样式没跟上新拟态 token，控件风格割裂**
  - 现象：底部「刷新 / 校验 / 导出 / 重命名 / 删除 / 清空」、弹层取消与工具小按钮呈透明细边框或裸文本；导出与「保存当前」是两个饱和主按钮；导出弹层里 PNG / 写 PNG 是两枚红色实心按钮；下拉与复选框是浏览器原生样式；空草稿告警、体检分组、导出摘要是扁平实线描边框；选中卡描边仍是旧紫；空状态用虚线框。
  - 根因：0.47.0 只替换了 S 样式表与 token，大量调用处仍有内联 `background:"transparent"` / `border` / 旧 `#7c5cff` / rgba 配色覆盖。
  - 修法：`S.btnGhost` 重定义为新拟态凸起次级按钮，新增 `S.btnDanger` 与 `S.select`（自绘箭头）；清理所有透明底 / 硬边框覆盖；动作栏导出降为次级，保存仍是唯一主按钮；导出弹层的 PNG / 写 PNG / CHARX / 校验改为凸起次级（写 PNG 用 warn 色提示覆盖）；新增自定义凹陷复选框与 `color-mix` 可见滚动条；提示横幅统一为 `noticeStyle` 凹陷槽；体检分组 / 摘要 / 导出摘要改为凸起卡或凹槽；空状态虚线框改内凹槽；左栏选中卡、折叠头像环、分节序号、设置开关改用主题 token。
  - 生效方式：刷新页面（客户端）。
- **暗色主题层次偏弱**
  - 现象：暗色下卡片与底色接近，新拟态几乎看不出高低。
  - 根因：暗色 `surface-hi` 与背景差太小、亮侧高光只有 0.06。
  - 修法：调整暗色 `surface-hi` / `surface` 与高光、阴影 token（`--cc-raised*` / `--cc-flat` / `--cc-pressed*`），关键文字对比仍 ≥ WCAG AA（既有 issue-32 守卫）。
  - 生效方式：刷新页面。
- **全局状态行在每张章节卡片末尾重复出现**
  - 现象：校验后世界 / 世界书 / 共享书 / 关系等卡片底部各出现一次裸文字「校验未通过 / 通过」，与底部动作栏重复。
  - 根因：各处用 `s.lastMsg` 渲染卡片内提示，而它是全局状态。
  - 修法：移除各章节卡片与导出面板内的 `s.lastMsg` 渲染，只保留底部动作栏 `role=status aria-live=polite` 状态区。
  - 生效方式：刷新页面。
- **世界书两列卡片不等高，常驻指标空态文案误导**
  - 现象：「试一句」与「常驻开销」两列底部错位；未输入测试句时「每轮固定 · 常驻」提示「输入一句测试文本后显示」，但常驻成本并不依赖测试句。
  - 修法：两列网格改 `alignItems:"stretch"`；常驻指标空态改用新词条 `workshop.lore.constantEmpty`（中英同步）：「先点『试一句』，常驻成本会与命中一并计算」。
  - 生效方式：刷新页面。
- **空白草稿胶囊右侧露出多余分隔点**
  - 现象：胶囊右侧显示「0 条世界书 · · v0.47.0」。
  - 根因：`loreText + " · " + draft.data.name + " · v…"` 在卡名为空时照样拼接。
  - 修法：改为片段数组，仅加入非空卡名与 build 后 `join(" · ")`；状态点颜色改用主题 token。
  - 生效方式：刷新页面。
- **头部细节**
  - 现象：标题前的 🎭 像裸字符；关闭按钮平时是透明描边、hover 硬编码红底白字；主色按钮与旧紫混用。
  - 修法：🎭 包进主色渐变圆角徽标；关闭按钮改为 32×32 凸起小方块、hover 用 `--cc-danger-soft` 底 + `--cc-danger-ink` 字；主题切换按钮并入同一凸起语言；导出弹层关闭按钮同步。
  - 生效方式：刷新页面。

### 验证

- 新增 `tests/neumorphism-polish.test.mjs`（13 项源码守卫）并登记 `npm test`；随之更新 `nav-highlight` / `library-dialogs` / `close-button` / `issue-21` 中随样式与胶囊拼接变化的判据。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`（32 源文件）；版本号同步 package.json / `lib/agent.js` / README / README_EN / 本小节。
- 实机复核亮 / 暗主题下的头部、左栏、世界书、总览、关系章节与导出弹层。

## 0.47.0

**B4 批次（世界书 UI、可访问性与新拟态风格重构）：修复 GitHub issues #27 / #32 —— 世界书页「试一句」与常驻 token 可视化、a11y / i18n 打磨、Soft UI Evolution 新拟态界面**

### 新增 / 修复

- **Issue #27：工坊世界书页内置「试一句」触发模拟与常驻 token 开销可视化**
  - 现象/根因：此前只有工具层 `cc_simulate_trigger` / `cc_lint_lorebook` 能测触发与预算，工坊 UI 里改完 keys 看不到「这句话会命中什么、花多少 token」；泛词误触发只能靠工具反复模拟才暴露。
  - 修法（宿主）：新增只读端点 `cc_lorePreview`（`lib/host/lore-preview.js`，对象展开并入 `ENDPOINTS`）：接收 `text` + `cardEntries` + `sharedEntries` + `tokenBudget`，复用 `lib/group-layer.js` 的 `lorebookTokens` / `lorebookMetrics` / `worstCaseTrigger` / `auditLoreEntries` / `auditGenericKeys` 口径，返回命中条目（常驻 / 按 key / `use_regex`、来源 card / shared、逐条 token）、命中 token 与预算 over / near 标记、常驻成本来源（按 token 降序）、最坏情况、泛词风险与无 keys 死条目；不读写任何数据文件。
  - 修法（客户端）：世界书页改为「指标 + 试一句 + 常驻开销 + 条目编辑」：三项指标（每轮固定常驻 / 最坏情况 / 当前试一句）、试一句输入 + 示例 + 命中结果（常驻与触发分组、预算条、与上次命中 diff）、常驻开销环形占比与成本来源、泛词 / 死条目提示；条目内联编辑触发词（× 移除、输入实体词回车或 + 添加）与启停开关，修改后自动重跑上一次测试句并显示新增 / 消失条目 diff；进入世界书页（或切卡 / 宿主草稿 rev 变化）自动跑一次试一句；空文本不调宿主并提示；旧宿主无端点时提示重启 dsh。
  - 生效方式：重启 dsh（新端点）+ 刷新页面（客户端）。
- **Issue #32：可访问性与国际化一致性打磨**
  - 现象/根因：图标按钮缺少可读名称、对话框没有焦点捕获 / Esc / 焦点归还、状态变化无 aria-live、部分状态色对比度不足；文案混用「左侧 / 右侧」等方向性措辞，布局调整后容易失效。
  - 修法（a11y）：工坊根对话框补 `role=dialog` / `aria-modal` / `aria-label` 与可聚焦面板；打开时焦点移入面板，关闭后焦点回到胶囊（`data-cc-capsule`）；Tab 在主面板内循环，Esc 逐层关闭（子弹窗 → 工坊）；子弹窗（分组管理 / 导出 / 模型修 / 关系编辑 / 输入弹框 / 世界观与文本大框）统一挂 `data-cc-submodal` + `trapModalKey`（Esc 关闭 + Tab 循环）并自动聚焦内部控件，关闭后焦点回到触发元素；底部动作栏的 `lastMsg`（保存 / 校验 / 删除 toast 等）放进 `role=status aria-live=polite` 区域，试一句结果区 `aria-live=polite`、错误 `role=alert`；纯图标按钮（⛶ 大框、« 折叠、⋯ 菜单、关闭、分组、导出关闭）与搜索框 / 弹窗输入补齐 `aria-label`；状态色改用通过 AA 对比度的 token（亮 / 暗主题关键文字与背景色对均 ≥ 4.5:1）。
  - 修法（i18n）：新增世界书 / 主题 / aria 词条中英同步（键集与占位符一致）；空草稿横幅、删除摘要 / toast、导出提示、分组 / 关系提示与工具文案去掉「左侧 / 右侧 / on the left / on the right」，改用「已存角色」列表 / 「最近删除」等中性表述；同步更新 issue-18 / issue-29 断言与文案快照。
  - 生效方式：刷新页面（客户端）；工具文案改动需重启 dsh。
- **新拟态界面重构（Soft UI Evolution，随 B4 一起落地）**
  - 现象/根因：旧界面以硬边框 + 扁平底色为主，视觉层级弱；按确认过的 H5 原型重构为新拟态风格。
  - 修法：在客户端注入 `.cc-scope` 主题样式（亮 / 暗两套 token；把旧内联样式引用的 `--dsw-alias-*` 重映射到新 token），重写 S5.1 样式表（柔和双层阴影、14–26px 圆角、靛蓝主色 `#4F52E8` / 暗色 `#5A5EF2`、凹陷输入与凸起卡片）；布局调整：动作按钮从顶部锚点栏移到主区底部固定动作栏（带保存状态 / `lastMsg` 状态区），锚点栏改为胶囊分段并加 navigation 语义，左栏搜索 / 卡片 / 最近删除样式统一，胶囊同步新拟态；工坊头部新增亮 / 暗主题切换（localStorage 持久化 `dsh-cc-studio-theme`，默认亮色）；保留七章节单页与现有交互语义。
  - 生效方式：刷新页面。
- **范围说明**：真实 Electron / 读屏真机冒烟仍未纳入 `npm test`（沿用 §4.1 不引入 Playwright 依赖的倾向）；本次 a11y 以源码守卫 + 渲染断言 + WCAG 对比度计算覆盖，真机键盘 / 读屏流程需人工或后续单独 workflow 验证。词表仍为 zh / en 双表 + 键集 / 占位符守卫（未做单键表重构）；标点 / 引号风格只做了本轮触及文案的统一。

### 真机走查修复（2026-12-27，DSH 桌面端 v0.47.0）

- 走查发现并修复：`worstNear` 提示把 `{pct}` 传成了 `{n}` 导致界面漏出字面量（指标与常驻开销两处）；条目区 meta 的共享书计数残留英文 `0 shared`，改走 `workshop.lore.sharedCount` 词表（共享书 {n} 条）。
- 自动试一句改为「进入世界书 / 切卡 / 切会话」时只跑一次并清空上一份草稿的 diff（`loreScopeRef` + `runLorePreview(text, resetDiff)`）：此前滚动回切锚点、轮询 rev 变化都会重跑，把用户刚改完触发词的命中 diff（如 4→3 条、− 日常）冲成「命中无变化」。
- 暗色主题改由 `html[data-cc-theme="dark"] .cc-scope` 全局驱动，`setTheme` / `ensureNeumoTheme` 同步写 `documentElement`：修复工坊切到暗色后输入框胶囊仍停在亮色的问题（胶囊与工坊不保证同一个 store 实例）。
- 重新打开工坊时把滚动容器定位到 store 记住的当前章节（`scrollToSection(s.cur)`）：此前重挂载后容器回到顶部，但锚点仍高亮上次的章节，出现「高亮在世界书、画面在总览」的不一致。
- 试一句输入框删到最后一个字会弹回默认例句：根因输入框 `value` 用 `s.loreText || 默认例句` 兜底，空串时被回退成例句；改为 `value` 直接取 `s.loreText`（允许为空，空时显示 placeholder），移除下方示例句子行与相关词条；进入世界书时输入为空不再自动用示例句试跑（只清掉旧结果），带着已有测试句重开/切卡时才自动复测，提交空句会清空旧结果并提示先输入测试文本。
- 弹窗关闭 / 取消按钮露出浏览器默认白色矩形边框：`S.btnGhost` 只覆写了颜色与阴影，单独使用时没有 appearance / 圆角 / 边框 / 内边距等基础样式；已补全为新拟态次级按钮基础样式（`appearance:none`、圆角 12px、hairline 边框、最小高度 34px、居中字体与光标等），分组管理 / 导出 / 模型修 / 关系编辑 / 输入弹框与空状态按钮统一受益。

### 验证

- 新增 `tests/issue-27.test.mjs`（17 项：宿主 `cc_lorePreview` 口径 / 预算阈值 / 泛词与死条目 / 只读 + 客户端自动试一句 / 删触发词 / 加实体词 / 停用条目自动复测与 diff / 空文本 / 主题切换）与 `tests/issue-32.test.mjs`（23 项：词表键集与占位符、去方向词、a11y 接线、亮暗 AA 对比度、旧低对比色清退、主题持久化），均登记 `npm test`。
- 更新受影响断言：`issue-18` / `issue-29`（中性方向措辞 + 文案快照）、`issue-23`（条目卡片源码位置移到 076）、`export-entry` / `nav-highlight`（新拟态主按钮与选中态样式判据）。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`（32 源文件），build-parity / i18n-parity / size-budget / privacy-scrub 通过；预设未改，无需重生成 L2 快照。
## 0.46.0

**B3 批次（删除安全与回归）：修复 GitHub issues #22 / #30 / #29 —— 删除前影响摘要、删除前自动快照与恢复、删除级联补测、UI 文案回归**

### 修复 / 新增

- **Issue #22：删除前展示影响范围，并自动快照 / 可从「最近删除」恢复**
  - 现象/根因：确认框只有「确定删除该角色？此操作不可撤销。」，确认前看不到连带影响；删卡不可恢复；级联规则只散落在工具说明里。
  - 修法（影响摘要）：新增宿主端点 `cc_deletePreview`（纯只读）返回卡名 / 库 id / 世界书条数 / 所属分组与共享书条数 / 关系节点与边数量 / 是否当前草稿来源 / 删除后剩余。客户端 `deleteFromLibrary` 在确认前调用它，用 `confirmDestructiveText` 展示多行摘要；预检失败或旧宿主退回原通用确认文案，不阻塞删除。
  - 修法（自动快照）：宿主 `cc_deleteFromLibrary` 与工具 `cc_delete_from_library` 删除前先写快照到 `<主根>/cc-library/deleted/<snapshotId>.json`（原库卡 entry + 受影响的卡节点清单，`.tmp` + rename 原子写）；快照写失败回 `snapshot-failed` 并中止删除，不无备份强删；级联失败时清理刚写的快照。快照保留原 entry 与分组归属（`meta.groupId`），不参与库列表。
  - 修法（恢复）：新增宿主端点 `cc_listDeletedLibrary` / `cc_restoreDeletedLibrary`；客户端左栏「已存角色」下方新增「最近删除」区块（最多 5 条，带「恢复」按钮）。恢复按快照写回同 id 的库卡、失效指纹、按快照 `affected` 把原分组里 `cardId==null` 的节点重挂回该卡（清 `orphanOf`），并移除快照；库里已有同 id 时以 `already-exists` 拒绝、不覆盖。
  - 级联规则（行为不变，文档明确）：删除只删库卡本身，并让该卡在关系图谱中的节点降级为 orphan（`cardId=null`，保留节点与全部边）；分组、组级共享世界书与其它卡都不删；删的是当前草稿来源卡时清空当前草稿并释放锁，否则草稿不动。回收站保留期 / 撤销入口不在本次范围（仍待另行拍板）。
  - 生效方式：重启 dsh（宿主端点）+ 刷新页面（客户端）。
- **Issue #30：删除级联场景补测**
  - 新增 `tests/issue-30.test.mjs`：删除已入组且有关系节点 / 边的卡后，分组里该卡节点降级 orphan（`cardId=null`、`orphanOf` 记卡名）、其它卡与 NPC 节点和全部边保留、共享世界书保留、`cc_get_relations` / `cc_list_groups` / `cc_group_check` / `cc_get_shared_book` 自洽；删无关卡不影响其它卡草稿 / 锁 / 来源 / rev / workflow；删除当前来源卡（LLM 锁 active）清空草稿并释放锁；删除最后一张卡后的空库与再次保存；三份快照都在「最近删除」且可从快照恢复甲卡（关系节点重挂、边仍 3 条、`orphan` 清除）。
- **Issue #29：删除流程与空草稿横幅的 UI 文案回归（zh + en）**
  - 新增 `tests/fixtures/ui-copy-snapshot.json`（26 个关键键的中英文案快照）与 `tests/issue-29.test.mjs`：逐字钉住空草稿横幅（新建 / 删除当前卡 / host 重启三态，中文「左侧」、英文 on the left，不含反方向词）、通用删除确认与影响摘要各段、删除 / 恢复 toast、保存 / 校验 / 清空 / 删除按钮文案；另用真实词表驱动客户端 store，验证取消零改动、确认前摘要渲染（zh 与 en 各一遍）、预检失败退回通用文案、删除后 toast / 快照列表、从「最近删除」恢复，以及未入组 / 非当前草稿卡的摘要。
  - 范围说明：本次只交付文案快照 / 断言与假 React 客户端流程；真实 Electron 真机 E2E 仍未纳入（§4.1 倾向不引入 Playwright 依赖，需另行拍板）。

### 验证

- 新增 `tests/issue-22.test.mjs`（20 项）、`tests/issue-30.test.mjs`（17 项）、`tests/issue-29.test.mjs`（20 项），均登记 `npm test`。
- 既有删卡 / 客户端测试全部保持通过：`delete-current-card`、`delete-host-draft`、`delete-tool-draft`、`delete-cascade`、`library-dialogs`、`client-state`、`empty-state`、`empty-draft-write`、`i18n-parity`、`build-parity`、`sections`。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`（32 源文件），build-parity / i18n-parity / size-budget 通过；为给新增模块腾 gzip 预算，压缩了若干旧文件的重复注释（行为不变）。预设未改，无需重生成 L2 快照。
## 0.45.0

**B2 批次（世界书数据质量 + 导出验收）：修复 GitHub issues #24 / #23 / #20 / #31 —— canon 语义指纹、priority 可移除、旧卡泛词迁移与 lint、导出回导 golden 测试**

### 修复 / 新增

- **Issue #24：canon 指纹只覆盖语义内容，旧 fp 兼容迁移**
  - 现象/根因：旧 `canonFingerprint` 把条目 `content` 原文（含 `@@depth / @@position / @@activate` 装饰器行）计入指纹，只改装饰器或注入形态就报 `canon-stale`。
  - 修法：v2 语义指纹对 content 先 `stripDecorators`（装饰器行不计入；keys / constant 字段 / 插入顺序本就不计入；enabled / name 仍计入；排除「设定铁律」条目），新写入带 `v2-` 前缀。新增 `legacyCanonFingerprint` / `canonFpFresh`：存量旧 `fp`（`f…`）仍按旧算法比对，升级不集体 stale；`applyCanon` 在旧 fp 与旧算法仍逐字一致（卡未变）时顺手升级到 v2，对不上（卡真改过）保留旧 fp 继续报 stale。真改条目正文 / 五维仍触发 `canon-stale` warning。
- **Issue #23：手动条目 priority 默认不再写，并支持移除**
  - 手动条目新建不再默认写 `priority:5`：`cc_add_lorebook_entries`、宿主 `cc_patchDraft` 的 `lorebookEntry` / `lorebookEntries` 两处、客户端「＋新增条目」都不再带默认值；只有显式传数字 `priority` 才写（AgnAI 兼容）。
  - `cc_update_lorebook_entry` 新增 `removePriority:true`（同时接受 `priority:null`）删除字段；与数字 priority 同传时以移除为准；不传数字保持原值。工坊世界书条目卡片在条目带 `priority` 时显示「移除 priority」按钮（中英词表同步）。
  - 结果：干净卡 / 旧卡兜底清理后 `cc_lint_lorebook` 的 `st-priority-unsupported` info 可归零；显式保留 priority 的老用户行为不变。
- **Issue #20：旧卡泛词自动迁移 + 泛词风险 lint**
  - `cc_patch_world` 重建旧自动条目（不传 `loreKeys`）时默认清洗所有维度默认泛词（中文维度名 + 英文别名 + 跨维默认词），保留手工实体词；纯泛词的旧条目变成 `keys: []` 并在返回中 warning 说明（不再静默补回维度名兜底，后续重建也保持空 keys）；返回 `migration { cleaned, kept, restored }` 明细。全新生成的维度（没有旧自动条目）仍按旧兜底写维度名 / 英文别名；`legacyLoreFallback:true` 可恢复旧兜底语义。
  - 新增 `cc_patch_world({ migrateLegacyLore:true })`：不重建条目，只就地清旧自动条目的默认泛词 keys（保留手工实体词），返回 `migration { cleaned, kept, restored }`；手动条目不动。新 / 迁移的自动条目带 `extensions.cc_auto_version: 2`。
  - `cc_lint_lorebook` 新增 `generic-key-risk` 警告：任何启用条目的 keys 里混入过宽词（日常 / 值班 / 年表 / 势力 / 地理 / 力量体系 / daily / power / timeline / faction / factions / geography）即点名条目与具体词（哪怕还有实体词），建议改具体实体名；停用条目不报；只影响 lint，不阻塞校验。
- **Issue #31：JSON / PNG / CHARX 导出→回导 round-trip golden 测试**
  - 新增去匿名化 fixture `tests/fixtures/export-roundtrip-card.json` 与 `tests/issue-31.test.mjs`：经宿主真实导出 / 导入端点，把 JSON / PNG / CHARX 实际写到临时文件再读回、校验结构（PNG 签名与 IHDR/IEND、zip 含 card.json），回导后逐项比对四件套、问候语、system/post、tags、depth_prompt / cc_canon / cc_validation、世界书元信息与每条 entries 的 keys / content（含装饰器）/ constant / enabled / insertion_order / use_regex / extensions；另验默认 SillyTavern 目标 PNG 的 chara+ccv3 双块可回导，以及导出不改源草稿。纯测试，零子进程。

### 验证

- 新增 `tests/issue-24.test.mjs`（21 项）、`tests/issue-23.test.mjs`（12 项）、`tests/issue-20.test.mjs`（16 项）、`tests/issue-31.test.mjs`（14 项），均登记 `npm test`。
- 更新受影响断言：`issues-16-17`（旧卡重建迁移语义）、`issues-11-15`（lint 新增 generic-key-risk 警告）、`tools-contract`（update_lorebook_entry 参数清单含 removePriority）；`canon` / `world-lore-sync` / `shared-book` 等既有测试保持通过。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`（32 源文件），build-parity / i18n-parity / size-budget 通过；预设未改，无需重生成 L2 快照。

### 生效方式

改了运行时工具半（`lib/consistency.js`、`lib/group-layer.js`、`lib/tools/world.js`、`lib/tools/analysis.js`、`lib/agent.js` 的 `BUILD`）、宿主半（`lib/host/dispatch.js`）与客户端源码（`src/client/047…` / `077…` / i18n 两表，重建 `lib/client.js`）；没有改预设。升级插件后**重启 dsh** 生效，客户端刷新页面即可看到新按钮。

## 0.44.0

**B1 批次（反馈与诊断）：修复 GitHub issues #26 / #21 / #19 —— 告警降噪、展示 build 与脱敏诊断信息、精简工具返回体**

### 修复 / 新增

- **Issue #26：降低 revDrift / ST Main Prompt 覆盖等提示的告警噪音**
  - 现象：工坊正常保存 / 删除 / 载入后，下一次工具调用会用 `⚠️ 草稿已被外部修改…` warning 提示已自动同步；每次 `cc_validate` 都对默认模板的 system_prompt 提示会替换 ST Main Prompt。
  - 修法：无 `expectedRev` 的被动 rev 漂移改放结构化 `revDrift = { from, to, synced:true, message }`（中性文案「已同步最新草稿（rev X → Y，当前卡片「…」）」），不再塞进 `warnings`；`expectedRev` 不符仍以 `staleRev` 硬拒绝，fresh / recovered / 首次上锁等可能丢内容的提示保持原样。ST Main Prompt 覆盖说明不再每次 validate 刷 warning（保留在 `cc_patch_character` 的 `system_prompt` 参数描述与 README / README_EN 的时间锚定说明里）。
- **Issue #21：工坊 / 胶囊展示当前 build，提示已安装新版本未重载，提供复制诊断信息**
  - 宿主 `ping` 回包附带 `buildInfo = { build, diskVersion, needsReload, platform, node }`：`build` 是模块加载时锁定的运行版本（`lib/host/shared.js` 的 `HOST_BUILD`），`diskVersion` 每次读盘 `package.json`；两者不同则 `needsReload:true`。
  - 客户端 store 新增 `buildInfo`、`refreshBuildInfo()`（打开工坊 / 检查 CC 模式 / 进设置页时调 `ping`，失败静默）、`copyDiagnostics()`；工坊标题徽章与胶囊右侧显示 `v<build>`；检测到新版本时工坊标题栏与设置页显示重启提示。设置页诊断日志区新增「复制诊断信息」按钮，文本脱敏（不含卡名、正文、会话 id、本机绝对路径）。
- **Issue #19：精简工具返回体，降低重复 workflow 提示噪音**（工具语义、校验严格度、workflow 推进规则不变）
  - `message` 只保留本次操作状态摘要，不再拼接 `workflow.next`（`cc_get_card` 的进度句也不再带下一步全文）。
  - 同一「状态签名」（`code / done / readyToValidate / releaseRequired / state / loreGaps / coCreationPending`）再次返回时，`workflow.next` 换成 1 行 `nextBrief`（仍点名下一条工具）并标 `nextAbbreviated:true`；首次 / 签名变化给完整 `next`。`workflow` 新增 machine-readable `code`（`patch_character` / `patch_world` / `add_lorebook` / `patch_greetings` / `validate` / `release_draft` / `done`）。
  - `verbose:true` 强制完整 `next`：`cc_get_card` 新增 `verbose` 参数，`cc_patch_character` / `cc_patch_world` / `cc_patch_greetings` 原有 `verbose` 同步透传。`workflow.metrics`（约 300 字符纯数字明细）默认在 `tool-envelope` 剥离、`verbose:true` 时保留；`canonDigest` 与 `loreGaps` 等照旧保留。
  - 实测：同一串 11 次典型调用（新卡 → 角色 → 五维 → 补条目 → 改条目 → 问候语 → 校验 → 读回）的 JSON 体积由 33,917 字符降至 27,607 字符（约 −18.6%），写类单次约 −17%～−32%；`tests/issue-19.test.mjs` 设有 30,000 字符棘轮。

### 验证

- 新增 `tests/issue-26.test.mjs`（8 项）、`tests/issue-21.test.mjs`（9 项）、`tests/issue-19.test.mjs`（21 项），均登记进 `npm test`。
- 更新受影响断言：`tools-contract`（revDrift 结构化）、`time-anchor` ④b（Main Prompt 不再常驻 warning）、`shared-book` ⑬a（metrics 仅 verbose）、`issues-11-15`（message 不再复述 next）。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`（32 个源文件），`build-parity` / `i18n-parity` / `size-budget` 通过；预设未改，无需重生成 L2 快照。

### 生效方式

改了运行时工具半（`lib/agent.js` 的 `BUILD`、`lib/agent-workflow.js`、`lib/tool-envelope.js`、`lib/agent-runtime.js`、`lib/tools/analysis.js` / `character.js` / `world.js` / `library.js`）、宿主半（`lib/host/shared.js`、`lib/host/dispatch.js`）与客户端源码（重建 `lib/client.js`）；没有改预设。升级插件后**重启 dsh** 生效，客户端刷新页面即可看到新 build / 诊断按钮。

## 0.43.1

**修复 GitHub issue #28：`cc_get_card` 的 digest 默认返回全部 keys，新增可选 `keysLimit`**

### 修复

- **Issue #28：7+ 个 keys 的条目在 digest 里只显示前 6 个（`keysTruncated:true`），排查泛词误触发时得回退完整 `character_book`**
  - 现象：`cc_get_card({ digest: true })` 对每条条目的 `keys` 固定 `slice(0, 6)`；一个 9 keys 的条目摘要只显示前 6 个，后面的泛词仍会命中但摘要看不到，只能改用 `fields:["character_book"]` 拉回全部正文。
  - 根因：0.19.0 为防止摘要超长把 keys 硬截到 6 个，没有留调用方控制入口；而 keys 通常很短，正是排查触发问题时最需要完整看到的信息。
  - 修法：digest 默认返回每条条目的**全部 keys**（保持原顺序）；新增可选 `keysLimit` 参数（仅 `digest:true` 时生效，正整数）供调用方限制每条上限；`keysTotal` 始终为实际总数，`keysTruncated` 仅在本次确实截断时为 true。字段正文仍按原逻辑只截前 120 字、条目只给 `chars` 长度，摘要仍不返回完整 draft。
  - 影响：摘要里即可核对全部触发词，不再必须回退到完整 `character_book`；条目正文仍不会进入摘要。未传 `keysLimit` 时 digest 响应体积只会因 keys 本身略增（keys 一般很短）。

### 验证

- 新增 `tests/issue-28.test.mjs`（已登记 `npm test`，12 项）：9 keys 条目默认全量返回且顺序不变、`keysTotal=9 / keysTruncated=false`、正文不进 `fieldBrief` 且体积仍小；`keysLimit` 为 1 / 3 / 9 / 20 时截断与边界正确；空 keys 条目；非 digest 模式不受 `keysLimit` 影响；schema / 描述 / 源码守卫。
- 更新 `tests/canon.test.mjs` ⑰a：原「keys 截断到 6 个」断言改为「默认返回全部 8 个 keys、不截断」。
- `npm test` 全量通过。

### 生效方式

只改运行时工具半（`lib/tools/character.js`、`lib/agent.js` 的 `BUILD`）、版本与文档（`package.json`、`README.md` / `README_EN.md`、`CHANGELOG.md`、`ROADMAP.md`、`AGENT-NOTES.md`）；没有改宿主、客户端或预设。升级插件后**重启 dsh** 生效。

## 0.43.0

**修复 GitHub issue #25：世界书「结构完成」与「共创」拆分 —— 自动条目结构达标即可直接校验**

### 修复

- **Issue #25：自动条目已满足结构仍被标 `partial`，并不断催模型补手动「共创」条目**
  - 现象：`cc_patch_world({ autoLorebook: true, loreKeys })` 生成 5 条带实体触发词、装饰器与常驻条目的自动条目后，`workflow.state.lore` 仍是 `partial`（`step` 停在 4），`next` 要求继续 `cc_add_lorebook_entries` 凑「手动共创条目」；只有自动条目时 `cc_validate` 直接以「未完成共创」判失败，推动上层模型为达标编造内容，与写卡前置确认门禁冲突。
  - 根因：`workflowStatus` 的 `loreState` 把「合计 ≥5 条」与「至少 1 条手动条目」绑在一起；`cc_validate` 把「只有自动条目」当 error；persona 第 4 步、`cc_add_lorebook_entries` 描述、`cc_patch_greetings` 的 warning 与客户端进度徽章都沿用了同一硬门槛。
  - 修法：
    - `lib/agent-workflow.js` 的 `workflowStatus` 新增 `structuralReady`（只看 validate 硬门槛：世界书合计 ≥5 条，与 `state.lore` 同义）、`coCreationPending`（没有用户参与的手动条目、且自动条目也没采用实体触发词时才为 true）、`loreGaps`（准确缺项：条数差额 / 缺 constant / 缺 `@@decorator` / 自动条目仍只有维度名或英文别名兜底 / 超出 `token_budget`）与 `coCreationHint`。插件自动注入的「设定铁律」「时间锚定」不算用户共创；用户提供或确认的 `loreKeys`（自动条目已采用非维度名触发词）计入共创口径。
    - 世界书结构达标后流程直接进入第 5 步（问候语）→ 第 6 步（`cc_validate`）；`next` 不再要求为共创补条。结构不足时的第 4 步 `next` 与 `cc_patch_greetings` 的 warning 改为列出 `loreGaps` 的准确缺项（保留写卡前置确认门禁原文）；第 6 步 `next` 把缺 constant / 缺装饰器 / 泛词 keys / 超预算列为非阻塞缺项，共创仅作提示。
    - `cc_validate`：只有 `structuralReady=false`（合计 <5 条）才报世界书 error，文案给出「卡内 + 共享书 = 合计、还差 N 条」；不再因「没有手动条目」判失败，改为 `warnings` 里的共创提示（不阻塞 valid）；顶层与 `workflow` 均回传 `structuralReady` / `coCreationPending`（顶层另带 `loreGaps`）。`constant` / `@@decorator` 仍按原 warning 级严格度提示，不升级为 error。
    - persona 第 4 步、`cc_add_lorebook_entries` 与 `cc_patch_world` 的描述、`cc_patch_greetings` 的 warning、`lib/world-consts.js` / `lib/tool-contract.js` 的注释同步新口径；客户端 `draftProgress` 的世界书徽章改为只看条数三态（≥5 条即 `ok`），并重建 `lib/client.js`。
  - 影响：自动条目 + 用户提供或确认的 `loreKeys` 即可完成并校验；纯自动（只有维度名兜底）或手动条目也会通过结构校验，共创与质量缺项以提示 / 警告形式给出，不再逼模型凑数。`manualLoreCount` / `manualLoreTotal` 计数仍保留（口径未变）。

### 验证

- 新增 `tests/issue-25.test.mjs`（已登记 `npm test`，28 项）：自动条目 + `loreKeys` 无手动条目时结构完成直接进入第 5/6 步并可 `cc_validate` 通过；纯自动条目时共创只提示且 validate 仍通过；五维仅 3 项时准确报「还差 2 条 / 缺 constant」并停在结构门槛；补结构后通过；缺 constant / `@@decorator` 时 `loreGaps` 与 warnings 准确提示且不阻塞；persona / 工具描述 / 客户端徽章（含重建产物）源码守卫。
- 更新 `tests/tools-contract.test.mjs`、`tests/confirmation-gate.test.mjs`、`tests/issues-11-15.test.mjs` 中原按「在步骤 4 催手动共创条目」写的断言为新语义（第 4 步门禁用 `autoLorebook:false` 的空世界书场景验证）。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`。
- L2 快照复验：用本机 dsh 0.3.0-rc.5 重生成到临时文件比对，顶层 / 预设行集与包名同既有 fixture（锚 0.4.0-alpha.1）逐字一致，仅 generatedAt / dshVersion 不同；persona 文案改动不影响组合行集，故保留原 fixture 锚点。

### 生效方式

改了运行时工具半（`lib/agent.js` 的 `BUILD`、`lib/agent-workflow.js`、`lib/tools/analysis.js` / `character.js` / `world.js`）、预设声明（`presets/cc.patch.yml` 的 persona 文案）与客户端源码（重建 `lib/client.js`）。升级插件后**重启 dsh** 生效；客户端刷新页面即可看到进度徽章新口径。

## 0.42.6

**修复 GitHub issue #18：空草稿顶部横幅指错「已存角色」方向，并把主动删卡归因成 host 重启**

### 修复

- **Issue #18：空草稿横幅写着「去右侧『已存角色』」且猜测是 host 重启**
  - 现象：删除当前来源卡后回到空草稿，顶部黄色横幅提示「去右侧『已存角色』载入」，但工坊的「已存角色」列表实际在左侧；同时把删卡后的空草稿说成「可能是 host 重启后的新会话」，与主区域「从左侧『已存角色』里载入」自相矛盾，也容易让人误以为数据丢失或会话异常。
  - 根因：`workshop.draft.fresh` 的中英文案写死方向为「右侧 / on the right」，原因只写「无历史存档 / possibly a new session after host restart」；删除当前来源卡后宿主置 `isNew:true`（`recovered:false`），客户端 `isNew` 横幅直接使用这条文案。
  - 修法：中英文 `workshop.draft.fresh` 改为中性表述 —— 「当前是空白新草稿（新建或删除当前卡后，也可能是 host 重启后的新会话）……从左侧「已存角色」载入」，英文同步为 "after creating a new card or deleting the current one, or possibly a new session after host restart ... on the left"。
  - 影响：删卡后与新建空白草稿时，横幅不再暗示一定是 host 重启，指引方向与左侧「已存角色」列表一致。

### 验证

- 新增 `tests/issue-18.test.mjs`（已登记 `npm test`）：锁定中英文案同时覆盖新建 / 删除当前卡 / host 重启三类原因，方向为「左侧 / left」，旧的「右侧 / on the right」「无历史存档」不再出现；回归检查 `isNew` 分支仍渲染 `workshop.draft.fresh`、`recovered` 提示保持独立，以及 `lib/client.js` 产物与源同步。
- `npm test` 全量通过；`npm run build:client` 已重建 `lib/client.js`。

### 生效方式

只改客户端文案源码（`src/client/020-s2.1-i18n-zh.js`、`src/client/021-s2.2-i18n-en.js`）并重建 `lib/client.js`，同时更新 `lib/agent.js` 的 `BUILD` 与 README / README_EN 版本号；没有改宿主端点与预设。升级插件后**刷新页面**即可看到新横幅；工具侧的 `build` 标识随重启更新。

## 0.42.5

**修复两个 GitHub issue（#16 / #17）：自动条目与设定铁律不再写 `priority`；旧卡重建自动清洗本维泛词 keys**

### 修复

- **Issue #17：`priority` 仍由自动条目与设定铁律写入（0.42.x 仅把 lint 提示降为 info）**
  - 现象：0.42.4 体检虽不再把 `priority` 算成 warning，但 `cc_patch_world` 生成的 5 条自动条目（年表 10 / 势力 9 / 地理 8 / 力量体系 9 / 日常 7）、时间锚定（9）与「设定铁律」（10）仍写入 `priority`，`cc_simulate_trigger` 的 `hits[]` 也带出来；手动条目照旧可传 `priority`。体检每卡多出一条清不掉的 info。
  - 根因：`DIM_DEFAULT` 仍以 `priority` 为默认字段，`dimFlags()` 从旧条目 / 默认表继承并写回；`consistency.applyCanon` 新建铁律条目写死 `priority: 10`；`cc_patch_world` 的 `timeLore` 条目写死 `priority: 9`。
  - 修法：`lib/world-consts.js` 的 `DIM_DEFAULT` 去掉 `priority`；`cc_patch_world` 的自动条目**默认不写 `priority`**，只有 `loreFlags[dim].priority` 显式给出数字时才写入（AgnAI 兼容字段保留给需要的人；不再从旧条目继承）；`timeLore` 去 `priority: 9`；`consistency.applyCanon` 新建铁律条目去 `priority: 10`，已有旧铁律条目在内容 / `constant` 刷新时顺手 `delete priority`（内容未变不碰）。工具描述与 `loreFlags.priority` 说明同步；手动条目（`cc_add_lorebook_entries` / `cc_update_lorebook_entry` 显式传 `priority`）行为不变，`st-priority-unsupported` info 提示与 `refs` 条目名保留。
  - 影响：新卡自动条目 / 时间锚定 / 重建后的自动条目 / 新注入的设定铁律都不再带 `priority`；旧卡里带 `priority` 的自动条目在 `cc_patch_world` 重建时被清掉，旧铁律条目在 `applyCanon` 刷新时被清掉。
- **Issue #16：旧卡自动条目仍保留泛词 keys，重建时沿用旧 keys 不会自动清洗**
  - 现象：升级前旧草稿的 auto keys 含 0.41.1 自动追加的维度名/英文别名（年表 / timeline、日常 / daily …）；直接 `cc_patch_world({ autoLorebook: true, loreKeys })` 重建时旧非泛词 keys 被当成人工调整全部沿用，`autoLoreKeysKept: 5`，旧泛词仍在，`cc_simulate_trigger` 仍被 `daily` / `power` / `timeline` / 「日常」误触发。
  - 根因：0.42.1（#12）只处理了**显式 loreKeys** 的维度；旧条目里「非本轮维度的泛词」仍满足 `!isDimKey(k)`，于是被当作手工触发词加回。
  - 修法：`cc_patch_world` 的 `dimKeys()` 区分「本维默认泛词」（中文维度名 / 英文别名）与人工词：显式 `loreKeys` 时清掉旧 keys 里**所有**维度默认词（同 #12）；未显式 `loreKeys` 时清掉旧 keys 里**本维**默认词再按旧兜底补回本维默认词（手工实体词保留，不传新 keys 的既有行为不变）；`autoLoreKeysKept` 不再把「只有本维默认词」的旧条目算成人工调整。
  - 影响：旧卡重建后（尤其显式传 `loreKeys`）旧泛词被清洗、模拟器不再复现旧误触发；**不传 `loreKeys` 的旧卡重建仍会为本维补中文名/英文名兜底**（旧兜底语义不变），要彻底去掉所有维度默认词请显式传 `loreKeys` 或 `cc_update_lorebook_entry` 改该条 keys。

### 验证

- 新增 `tests/issues-16-17.test.mjs`（已登记 `npm test`，22 项）：自动条目 / 时间锚定 / 铁律默认无 `priority`、仅 `loreFlags.priority` 显式写入、重建不继承旧 priority、旧铁律刷新清 priority、手动条目 priority 与 lint info 保留；旧卡（带旧泛词 + 旧 priority）直接 `cc_patch_world` 重建 keys 只剩显式 `loreKeys`、模拟器不再命中非常驻条目、手工实体词保留、不传 loreKeys 的兜底与 `autoLoreKeysKept: 0` 边界。
- 更新 `tests/issues-11-15.test.mjs`（priority info 现在只由手动条目触发，点名两条手动条目）与 `tests/world-lore-sync.test.mjs`（⑥b / ⑥g / ⑥h 对齐 0.42.5 的 priority 行为：默认不写、旧 priority 不继承、显式 loreFlags 仍写）。
- `npm test` 全量通过；`node scripts/build-client.mjs --check` 通过（未改客户端源码与 `lib/client.js`）；`node tests/test-registry.test.mjs`、`tests/size-budget.test.mjs` 通过。

### 生效方式

只改运行时工具半（`lib/tools/world.js`、`lib/world-consts.js`、`lib/consistency.js`）、测试与文档；没有改宿主端点、客户端源码 / bundle 或预设。升级插件后**重启 dsh** 即可（旧卡重新执行 `cc_patch_world` 重建或 `cc_validate` 刷新铁律即生效）。

## 0.42.4

**兼容窗口回调：重新支持 dsh `0.3.0-rc.5`，同时保留 `0.4.0-alpha.1`**

### 修复

- **现象**：0.42.0 / 0.41.2 把 `engines.dsh` 抬到 `>=0.4.0-alpha.1 <0.5.0-0` 后，稳定版（stable 渠道）`0.3.0-rc.5` 的用户装 0.42.x 会被 DSH 判不兼容、整块插件跳过；而当前大部分用户仍在 `0.3.0-rc.5`。
- **根因**：为适配 0.4.0-alpha.1 一次性丢掉了 0.3.x 整条线；实际上 0.3.0-rc.5 仍具备 CC 预设与插件所用的全部接口面。预设按 0.4.0 删掉的 `workflow-ptc` / `tool-workflow` 两行与 `workflowEngine` isolate，在 rc.5 上并非必需（CC 预设不注入也不消费 workflowEngine）。
- **修法**：
  - `package.json` 的 `engines.dsh` 与 `dsh.compatibility.dsh` 同改为 **`>=0.3.0-rc.5 <0.5.0-0`**（下界一致、上界仍显式）；`dsh.compatibility.dshReleases` 补 **`0.3.0-rc.5: compatible`**，保留 `0.4.0-alpha.1: compatible`。`lib/agent.js` 的 `BUILD` 与 README/README_EN 版本号同步到 `0.42.4`。
  - `presets/cc.patch.yml` 的行集不变（继续按 0.4.0-alpha.1 的 standard 对齐，不含 workflow 两行与 workflowEngine isolate）；只更新注释说明双版本窗口与在 rc.5 上的实测结论。不为 rc.5 加回 workflow 两行，否则会在 0.4.x 上被判 `never started` / `broken`。
  - 兼容窗口是过渡性的：**按用户要求记录在 `ROADMAP.md` 4.7 —— 等 `0.4.0` 第一个 RC 发布后，可以放弃对 0.3.x 的支持**（届时抬下界、移出 `0.3.0-rc.5`、同步 README / AGENT-NOTES / 测试并重测目标 RC）。`AGENT-NOTES.md` §J、README/README_EN 兼容矩阵与 `tests/preset-install.test.mjs` 守卫同步更新；`0.3.0-rc.1` ~ `rc.4` 仍保持不支持（留在插件 0.41.1）。

### 验证

- 从 stable 更新 feed 取官方 `0.3.0-rc.5` Windows 安装包，**只解包到临时目录、不安装**（不碰本机现有 0.4.0-alpha.1）：解包 CLI `dsh.cmd --version` 回 `0.3.0-rc.5`。
- **L2（rc.5）**：`DSH_EXE` / `DSH_BIN` 指向解包目录，`node scripts/dump-config.mjs --out <临时文件>` 成功，`dshVersion: 0.3.0-rc.5`，顶层 23 行 + 组内 7 行；仓库 fixture 仍锚 0.4.0-alpha.1（两条版本都在 `dshReleases`，`tests/preset-composition` 通过）。
- **L3 真机 smoke（rc.5）**：`node scripts/e2e-smoke.mjs --if-installed` 隔离实例全通过（0 个失败）：boot 清单含本插件、客户端 bundle 200、RPC / 草稿 / 库 / 日志 / 删除安全校验都正常。
- **活实例预设挂载（rc.5）**：用正确 `client-request` 信封 `POST /api/agentPresets/list`，返回的 `presets` 中 `cc`（CC 模式）**没有 `broken`**。
- **0.4.0-alpha.1 回归**：`npm run fixture:dump` 保持 `tests/fixtures/preset-composition.json` 锚 0.4.0-alpha.1；`npm test` 全绿；本次修改后又对 0.4.0-alpha.1 活实例复测 `POST /api/agentPresets/list`，`cc` 仍无 `broken`；0.4.0-alpha.1 的既有真机审计结论仍成立。
- 审计过程与踩坑记进 `COMPAT-AUDIT.md` 的「0.3.0-rc.5 兼容窗口复审（2026-12-25，插件 0.42.4）」。

### 生效方式

只改运行时兼容声明（`package.json`）与 `lib/agent.js` 的 `BUILD`、预设注释、文档与测试；没有改插件运行时代码、客户端 bundle 或宿主端点。0.3.0-rc.5 用户升级到 0.42.4 后**重启 dsh** 即可加载（0.4.0-alpha.1 用户同样升级重启）；无需重建 `lib/client.js` 或改预设。

## 0.42.3

**重构：删卡级联收成唯一服务端编排，客户端只消费权威结果**

### 修复

- **现象**：删卡相关 bug 反复出现（0.25.1 / 0.27.2 / 0.27.3 / 0.35.1 / 0.42.2）；0.42.2 把「删当前卡要清草稿」又补了一遍后，工具删卡仍不更新关系节点，客户端仍要靠本地 `currentLibraryId` 猜「要不要清」并再发一轮强制写，宿主与工具两套删除流程各自拼装。
- **根因**：删卡不是删文件，而是「删库卡 + 来源 sidecar + 草稿正文 + 草稿锁 + 客户端镜像/基线 + 关系图谱节点」多状态联动，策略却散在工具半、宿主端点、客户端三处；「草稿属于哪张库卡」又有内存 `currentLibraryId`、盘上 origin sidecar、`originFingerprint`、预览态多份真相；客户端先改本地再延迟推盘，与 4 秒轮询、创作锁、RPC 失败交错。补丁只封住单个症状，结构没变就会继续漏。
- **重构做法**：
  - 新增 **`lib/card-deletion.js`**：`deleteCardCascade(ports, {sessionKey, id})` 是删卡副作用顺序的唯一编排（无 IO）：删前读 origin → 删库卡（不存在即中止、后续不碰）→ 失效库卡内容指纹 → 删的是当前草稿来源卡时清空草稿（空卡落盘、清 origin、释放锁、复位 isNew）→ 将各分组里指向它的节点降级为 orphan（保留节点与边）→ 统计剩余库条目 → 返回唯一权威结果 `{id, remaining, originCleared, draftCleared, draftDetached, groupsTouched}`；宿主可选附带草稿快照 `{draft, draftStatus, originId, originFingerprint}`。新增删除副作用一律加在这里和 ports。
  - **工具半与宿主半都只提供 ports**：`lib/tools/library.js` 与 `lib/host/dispatch.js` 各自注入本半的 runtime 动作，不再自己决定清不清草稿。工具删卡此前完全不处理关系图谱节点，现在也走 `agent-store.orphanCardNodes` + `relations.orphanCardNodesOf`，与宿主一致，不再留下指向已删卡 id 的 dangling-edge。
  - **关系节点降级纯函数收口**：`orphanCardNodesOf(group, cardId, cardName)` 从宿主 `store-ops.js` 的私有循环搬到 `lib/relations.js`，宿主与工具两半共用同一份（都只负责 `listGroups → writeGroup`），且在删无关卡时不再误传当前草稿来源卡的名字。
  - **宿主快照单点**：`draftStatePayload(ctx, k, source)` 被 `cc_getDraft` 与删卡回包共用；删来源卡回包带 `draftCleared:true` + 删除后的空草稿快照；删无关卡回包带当前草稿快照 + 来源 id / `originFingerprint`，不让人再发 `cc_getDraft` 拼一次。
  - **客户端不再有删卡策略**：`deleteFromLibrary` 只带当前 `sessionId` 调删除 RPC，成功后交给 `applyDeleteResult`：
    - `draftCleared:true` → 直接应用服务端空草稿快照（`setDraftFromHost`），复位锁/只读/两条基线/预览/校验报告，不再自己 `clearDraft(true)`、不再补发 `cc_setDraft` / `cc_setOrigin`；
    - `draftCleared:false` → 当前草稿（含尚未 debounce 推盘的本地编辑）与草稿锁保持不动，只同步服务端 `originId` / `originFingerprint`；
    - 删除回包到达时若已切会话，丢弃旧槽草稿快照（不把旧会话内容画进新会话）；快照缺 `draft` 时客户端兜底 `makeDraft()`，但正常宿主一定回完整快照。
  - **删掉死旁路**：`forceArgs(args, hard)` 去掉 `hard`，只剩「用户在设置里关掉 LLM 创作保护」一种 force；`pushDraftToHost()` 不再接受 `force` 参数；`clearDraft()` 只服务用户主动「清空」，`if(force)` 撤预览/锁的删除专用分支一并删除。
  - **文案对齐**：中英 `host.bar.orphanHint` 不再说「删掉角色库里的卡不会删掉草稿本身」，改为「删卡只在删到草稿来源卡时清空它」；`AGENT-NOTES.md` 的删卡规则同步为新的单一编排。

### 验证

- 新增 `tests/delete-cascade.test.mjs`（9 项）：共享级联的调用顺序、来源卡与非来源卡分叉、删失败中止、orphan 名称来源、权威结果/snapshot、两半共用同一级联与同一 orphan 纯函数的源码守卫。
- 重写 `tests/delete-current-card.test.mjs`（16 项）：客户端订阅服务端 `draftCleared`，锁 active 时应用快照清空且不再补发 `cc_setDraft` / `cc_setOrigin`；内存 `currentLibraryId` 未对齐时仍按服务端结果清；删无关卡保留本地未推送编辑/来源/锁；回包期间切会话不污染新会话；源码守卫确认无 `wasCurrent`/`wasOrigin`/`clearDraft(true)` 与 `hard` 旁路。
- 扩充 `tests/delete-tool-draft.test.mjs`（12 项，含工具删卡后组内节点 `cardId=null / orphanOf=被删卡名`）与 `tests/delete-host-draft.test.mjs`（9 项，含回包权威草稿快照断言）；更新 `empty-draft-write`（断言客户端不再二次写）、`host-link`（孤儿提示文案与源守卫）、`fingerprint-parity`（基线重置守卫改为消费服务端结果的新路径）。
- `npm run build:client` 重建 `lib/client.js`；`npm test` 全量通过。
- 尺寸棘轮：`lib/agent-store.js` 1038 → 1050（工具侧 orphan 编排 + 注释）、`lib/host/dispatch.js` 933 → 935（共享 `draftStatePayload` 抽离与适配）；新模块 `lib/card-deletion.js` 低于 400 行；`lib/` 手写模块 gzip 合计 272 KB，仍在 276 KB 上限内。

### 生效方式

宿主（`lib/host/dispatch.js`、`lib/host/store-ops.js`）、预设工具半（`lib/tools/library.js`、`lib/agent-store.js`、`lib/relations.js`、新增 `lib/card-deletion.js`）与客户端源码（重建后的 `lib/client.js`）都改了；没有改 `presets/cc.patch.yml`。升级插件后**重启 dsh** 生效。

## 0.42.2

**修复：删卡后草稿不清空（工具 / 宿主 / 浏览器三条路径对齐）**

### 修复

- **现象**：在 CC 模式里让模型调用 `cc_delete_from_library` 删除当前草稿所载入的那张已存卡后，库里确实少了一张，但工坊中间仍挂着这张卡的草稿（正文、世界书、锁都在），返回甚至提示「草稿内容仍在工具栏里」——看起来「卡删了但删不干净」。
- **根因（三处）**：
  - 工具路径只做 `writeOriginSync(k, null)` 解除来源 sidecar，不碰当前草稿；工坊界面删当前卡早就会 `clearDraft(true)` 强制落盘空卡，工具路径漏了清草稿。
  - 工坊删卡的 RPC 只发 `{id}`、不带当前 `sessionId`：HTTP 上下文里 `currentInitiator()` 为空，宿主回退到 `default` 槽，`originCleared` 对真实会话槽恒为 false，只能靠客户端内存里的 `currentLibraryId` 是否恰好对齐。
  - 宿主端点只清 origin sidecar、不自清草稿；刷新后内存 `currentLibraryId` 尚未恢复时点删除，可能卡已从库消失、草稿却留在盘上被轮询画回来。
- **修法**：
  - 工具 `lib/tools/library.js` 的 `cc_delete_from_library` 删到当前草稿的来源卡时，改为与工坊删当前卡同义：用 `makeEmptyCard()` + `setDraft()` 把空白草稿**真的落盘**（不是只清内存），随后清来源 sidecar、`clearDraftLockSync()` 释放草稿锁、复位 `draftMeta.isNew=true`，用户可直接继续编辑或新建；返回新增 `draftCleared:true`（保留 `originCleared` / `draftDetached`），`message` 改为「已一并清空为空白草稿并释放草稿锁」；description 同步。
  - 客户端 `deleteFromLibrary` 的 `cc_deleteFromLibrary` RPC 补上 `sessionId: state.currentSessionId || null`，宿主才能按真实草稿槽判出来源。
  - 宿主 `cc_deleteFromLibrary` 在 `wasOrigin` 时自己 `setDraftFor(k, makeDefaultDraft())` + `clearDraftLockSync(k)` + 清 origin sidecar + 复位 `isNew`，返回 `draftCleared:true`；最靠近数据的一层兜底，不再依赖浏览器再清。客户端既有的 `clearDraft(true)` 仍保留（空卡同内容不再涨 rev）。
  - 删除**非来源卡**（当前草稿属于另一张卡）时，草稿正文、来源 id、草稿锁全部原样保留，`draftCleared:false`；删除不存在的 id 仍失败且不碰草稿。

### 验证

- 新增 `tests/delete-tool-draft.test.mjs`（已登记到 `npm test` 清单，10 项断言）：工具删来源卡后内存草稿、盘上草稿文件、来源 sidecar、草稿锁、`cardId`、完成标记全部清空且 `rev` 推进；库中其他卡不受影响；删非来源卡 / 删不存在的 id 不碰当前草稿。
- 新增 `tests/delete-host-draft.test.mjs`（7 项断言）：带 `sessionId` 的真实宿主 RPC 删除来源卡后，内存与盘上草稿都是空卡、来源 sidecar 与锁都没了、`cc_getDraft` 重新读到的也是空卡；删无关卡时草稿 / 来源 / 锁保持不变。
- `tests/empty-draft-write.test.mjs` 增断言 ②f：客户端删卡 RPC 确实带上当前 `sessionId`；更新 `tests/library-id.test.mjs` ⑤e 的旧断言（原来钉的是「说明草稿还在」，现改为「草稿一并清空」）。
- `tests/tools-contract.test.mjs`、`tests/delete-current-card.test.mjs`、`tests/build-parity.test.mjs`、`tests/test-registry.test.mjs`、`tests/size-budget.test.mjs` 均通过；`npm run build:client` 重建 `lib/client.js`；`npm test` 全绿。

### 生效方式

宿主（`lib/host/dispatch.js`）、预设工具半（`lib/tools/library.js`）与客户端源码（`src/client/049-s4.10-store-library.js` → 重建后的 `lib/client.js`）都改了；没有改 `presets/cc.patch.yml`。升级插件后**重启 dsh** 生效。

## 0.42.1

**修复 5 个 GitHub issue（#11–#15）：自动条目触发词、worstCase 口径、priority 体检与校验完成态持久化**

### 修复

- **Issue #11：`cc_lint_lorebook` 的 `worstCase` 低报**
  - 现象：同一句提到多条分属不同维度的实体词，实测命中整本 8 条 / 1345 token，体检却只报 805；按 `worstCase` 判断预算余量会误以为安全。
  - 根因：`worstCaseTrigger()` 只把**共享同一个触发词**的条目并成一组（传递闭包），而一句真实的话可以同时提到分属不同维度、彼此没有共享 key 的多个独立实体词。
  - 修法：口径改为保守上界 = 全部启用且带非空 key 的非恒常条目 token + 每轮必插的 constant（即整本可触发条目的合计）；非恒常且没有非空 key 的永不触发条目不参与，单字符 key 也计入（模拟器本来就按子串命中它，旧口径把它排除才是低估）。`cc_lint_lorebook`、`group_check` 等共用 `group-layer.js` 的同一个实现。
- **Issue #12：显式 `loreKeys` 后仍追加维度名 / 英文别名**
  - 现象：五维都传了实体触发词，自动条目仍然带「日常 / daily / power / timeline」等词，普通闲聊与办公英文句也会拉入设定条目、白占上下文。
  - 根因：`cc_patch_world` 的 `dimKeys()` 无条件在末尾 `addKey(维度中文名)`、`addKey(英文别名)`，旧条目的默认词也照单继承。
  - 修法：显式给了 `loreKeys` 的维度只用这批词 + 旧条目里人工改过的非维度词，不再附加维度中文名/英文别名（旧条目里残留的默认词也过滤掉）；只有**没给** `loreKeys` 的维度才退回「旧 keys + 维度名 / 英文名」兜底。写入警告改为按**实际条目的 keys** 判断 —— 只给部分维度时，其余仍是维度名的条目照实警告。
- **Issue #15：`loreKeys` 生效后 `workflow.next` / `message` 仍称「以维度名当触发词」**
  - 现象：实际 `keys` 已含实体词，工作流提示却与事实相反，可能诱导模型重复改 keys / 重复生成。
  - 根因：`agent-workflow.js` 的第 4 步文案写死「它们以维度名当触发词」，不读实际条目。
  - 修法：`workflowStatus()` 按实际 auto 条目的 keys 分三种表述：全为维度名 → 保留原警告；已含实体名（全部/部分）→ 说明「已按 loreKeys（或手工整理）采用实体名」，部分仍为维度名时照实报数量；`cc_patch_world` 的 `message` 本就拼接 `workflow.next`，一并纠正。
- **Issue #13：`cc_lint_lorebook` 把插件自己写的 `priority` 报成未解决 warning，且 `entries` 为空**
  - 现象：纯工具流程生成的 auto + canon + 手动条目都自带 `priority`，体检因此常驻一条 `st-priority-unsupported` warning（且不点名条目），无法归零。
  - 根因：ST 适配层把 `priority` 判为 `info`（ST 不读但不影响运行），`cc_lint_lorebook` 却把所有 `info` 统一升级为 `warn`；适配层的聚合 issue 也没有带条目名。
  - 修法：`cc_lint_lorebook` 原样保留 `info` 等级并新增 `infoCount`，`warningCount` 只数 `warn`（不再把 info 算作未解决问题）；ST 适配器的 `st-priority-unsupported` 带上 `refs`（全部带 priority 的条目名），体检的 `issues[].entries` 因而可逐条定位。`use_regex` / 装饰器等真正的 `warn` 仍照常计入。
- **Issue #14：`cc_validate` 通过并释放后，读取草稿回退为 step 6 / readyToValidate=true**
  - 现象：校验通过 + `cc_release_draft` 后，只读调用 `cc_get_card` 就丢掉完成态，`workflow` 回到「待校验」；按 `next` 行事会重复 `cc_validate`，又触发自动保存/重新上锁。
  - 根因：`done / step 7 / releaseRequired` 只拼在 `cc_validate` 当次返回的 `wfDone` 里，没有随草稿持久化；`workflowStatus()` 每次从结构计数重新算，必然回到 step 6。
  - 修法：`agent-workflow.js` 新增内容指纹辅助（`validationFingerprint` / `isValidationCurrent` / `markValidated`）；`cc_validate` 在 `valid=true` 时把 `{ done:true, fingerprint, at }` 写入草稿 `data.extensions.cc_validation`，并和 canon 改动在同一次 `setDraft` 落盘（不再多涨一次 rev）。`workflowStatus()` 只认「标记指纹 === 当前内容指纹」的完成态：之后任何真实编辑都会使标记失效、回到正常步骤；重新校验通过后恢复 `step:7 / done:true / readyToValidate:false`。重复校验同一份内容既不落盘也不涨 rev / 重新上锁；释放后 `releaseRequired` 随锁状态变为 `false`，完成提示不再催调用 `cc_release_draft` 或 `cc_validate`。

### 验证

- 新增 `tests/issues-11-15.test.mjs`（已登记到 `npm test` 清单）：覆盖五维显式 loreKeys 的 keys 与误触发模拟、未传/部分传 loreKeys 的提示分叉、8 条目体检的 priority info 与 `entries` 点名、独立实体词同句命中整本时 `worstCase.tokens === 实测 tokens === lorebookTokens`，以及校验通过 → release → 读回 → 幂等二次校验 → 再编辑失效 → 重新校验恢复的完整链路。
- 同步更新了既有断言与被修正的行为：`world-lore-sync`、`tools-contract`、`group-metrics`；其余测试链全绿（`npm test`）。
- 尺寸棘轮：`tests/size-budget.test.mjs` 的 `lib/tools/analysis.js` 499 → 519、`lib/tools/world.js` 541 → 549 —— 新增的是 Issue #11/#13/#14 的计数、info 分级与完成标记接线及必要注释；`lib/` 手写模块 gzip 合计仍在 276 KB 上限内。后续要压回基线应拆模块，不应删说明。

### 生效方式

升级插件后**重启 dsh**（宿主/预设工具半改动）。没有改 `presets/cc.patch.yml` 与客户端源码，不需要重建 `lib/client.js` 或刷新页面才能生效；已有的「待校验」卡升级后首次重新 `cc_validate` 通过即会写入完成标记。

## 0.42.0

**移除「DeepSeek 专项优化」整块功能：新版 DeepSeek 已很少有「鱼八股」腔调，这层补丁成了每轮成本**

### 移除

- **删除理由**：0.29.0 加的这套东西针对的是**某一代模型的行为**（`我记下了` / `行，我认` / `声音比刚才稳` 这类短句腔），不是角色卡规范的一部分。它在当初就写明「模型哪天自己不长这个毛病，按清单整块删干净」；新版 DeepSeek 已经很少有这种腔调，功能的价值归零，继续留着只会让用户多看到一个默认关闭的开关、多一份要维护的词表。
- **删掉的用户可见面**：插件详情页的「🐋 DeepSeek 专项优化」开关（含三条 ST 参数建议）；导出弹层里的「DeepSeek 正则脚本」块与下载按钮；工坊「校验」报告里的「文风（DeepSeek）」分组（含「✨ 让模型改」入口）。
- **删掉的代码与数据**：`lib/yubagu.js`（整文件，3 条 ST 正则脚本 + 体检函数 + 短语表）；宿主端点 `cc_yubaguScripts`；`validate` 端点的 `deepseekTuning` 参数与 `validateCard(card, extras)` 的第二个参数；客户端 `deepseekTuning` 的 load/save/setter、`exportYubaguScripts`、`AUDIT_FIX.yubagu`、`auditGroups` 的 `style` 分组；双语词表里 `settings.deepseek.*` / `export.yubagu.*` / `workshop.audit.style` / `workshop.fix.yubagu` 共 21 个键；`tests/yubagu.test.mjs`、`docs/deepseek-yubagu-tuning.md`。
- **老设置不会报错**：`localStorage:dsh-cc-studio-settings` 里留着的旧键在读取时被自然忽略，不需要迁移，也不会让设置面板崩。

### 验证

- `npm test` 全绿（测试链从 65 条脚本减到 64：删掉了 `tests/yubagu.test.mjs`，并把 `audit-p23` 里那节 ⑨ 一起删掉）。
- `grep` 全仓：`lib/`、`src/client/`、`scripts/`、`tests/`、`package.json` 里已无 `DEEPSEEK-TUNING` / `yubagu` / `deepseekTuning` / `鱼八股` 命中。
- `npm run build:client` 重建后 `lib/client.js` 无残留；`tests/build-parity` 钉住产物与源一致。
- L3 `scripts/e2e-smoke.mjs` 删掉了 `cc_yubaguScripts` 与 `validate` 开关那两条断言。

### 生效方式

宿主 + 客户端都改了：升级后**重启 dsh 并刷新页面**。

> ⚠️ **已经导出过 ST 正则脚本的用户**：那 3 条正则导进 SillyTavern 之后是**独立存在**的，删插件不会带走它们。它们仍在输出侧删字（删空会留下破碎句），请到 ST 的 🧩 扩展 → Regex 列表里手动删除 `鱼八股·…` 那三条。这是当初删除清单的第 7 步，插件侧无法代劳。

## 0.41.2

**适配 dsh `0.4.0-alpha.1`：兼容下限抬到它，并删掉预设里随 0.4.0 下线的 workflow 两行**

### 修复

- **现象**：在 dsh `0.4.0-alpha.1` 上插件整块消失 —— 输入框上方的胶囊、全屏工坊、`CC 模式`预设一起不见。启动日志只有一行：`dsh: skipping profile bundle "@xia-sc/dsh-cc-studio": Error: Plugin @xia-sc/dsh-cc-studio@0.41.1 is incompatible with dsh 0.4.0-alpha.1: requirements {"engines.dsh":"^0.3.0-rc.1"}`；插件管理器里却仍显示已安装 `enabled: true`。
- **根因（第一处，声明）**：`^0.3.0-rc.1` 的上界是 `<0.4.0-0`，0.4.0-alpha.1 落在范围外，被 `@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility()` 判死。这一层**不看 `dsh.compatibility`**，只看 `engines.dsh`。
- **根因（第二处，预设）**：`0.4.0-alpha.1` 已随「移除 workflow 和 Ralph 工具」（`upgrade-guide/v0.3.0-rc.3/workflow-ralph-removal`）下线 `@deepseek-ai/dsh-workflow-ptc` 与 `@deepseek-ai/dsh-tool-workflow` 两个包，而 `presets/cc.patch.yml` 仍声明这两行。**这一处比第一处更隐蔽**：它不报错、不拦启动，只在 `agentPresets/list` 的结果里给 `cc` 挂一个 `broken` 字段（`workflow-ptc (@deepseek-ai/dsh-workflow-ptc): never started` / `tool-workflow (@deepseek-ai/dsh-tool-workflow): never started`）——rostro 里仍看得到「CC 模式」，但选它组不出会话。
- **上一轮审计为什么没抓到第二处**：0.3.0-rc.4 那一轮只读了 `v0.3.0-rc.1` 与 `v0.3.0-rc.2` 两段共 5 条，**漏读 `v0.3.0-rc.3` 整段**（workflow 下线就在那一段，按指南语义它是「从 rc.3 升到 rc.4 时要改的」，所以 rc.4 上其实已经坏了）；而 L2 的 `--dump-config` 只回显组合后的声明行、不实例化插件，所以看着 23 行齐全也证明不了包能解析。真正的判据是 `agentPresets/list` 里的 `broken`。
- **修法**：
  - `engines.dsh` 与 `dsh.compatibility.dsh` 同改为 `>=0.4.0-alpha.1 <0.5.0-0`（下界一致，守卫钉住），`dsh.compatibility.dshReleases` 换成 `{"0.4.0-alpha.1":"compatible"}`。上界写成显式 `<0.5.0-0` 而不是 `^0.4.0-alpha.1`：0.x 的 caret 语义容易被误读成「0.4.x 就行」，显式上界把「下一个破坏性发布要重新审计」写进声明。
  - `presets/cc.patch.yml` 删掉 `workflow-ptc`、`tool-workflow` 两行，以及只为它们服务的 `delegation` 组 `isolate.workflowEngine`（该组现在只贡献 subagent 三个工具行，不提供任何服务，不需要 isolate 领域）。
  - 与 0.4.0-alpha.1 内置 `standard` 逐行重对：行差仍是有意的五处（persona 文本 / `tool-plugin-manager` 固定 disabled / 末尾 `cc-agent` / 缺 `tool-cordis` / 缺 `tool-document`），注释同步到新版本。

### 验证

- **升级影响**：按 `docs/upgrade-guide` 索引一次性抽出起始版本（`0.3.0-rc.4`）到目标（`0.4.0-alpha.1`）之间的 **12 条**破坏性条目并逐条求交集：11 条未命中，1 条**命中且致命**（`workflow-ralph-removal`，见上）。另补读上一轮漏掉的 `v0.3.0-rc.3` 5 条，正是它命中了 workflow 两行。
- **声明预检**：用安装自带的 semver 复核候选范围（`{ includePrerelease: true }`，与 `evaluatePluginCompatibility` 内部的 `satisfies()` 同条件）：`^0.3.0-rc.1` 对 `0.4.0-alpha.1` 为 false，`>=0.4.0-alpha.1 <0.5.0-0` 对 `0.4.0-alpha.1` 为 true、对 `0.3.x` 与 `0.5.0-alpha.1` 为 false。
- **L2 组合**：隔离 `DSH_HOME` 上 `node scripts/dump-config.mjs` 组合成功（`dshVersion: "0.4.0-alpha.1"`），启动日志里不再有 `skipping profile bundle`；fixture 重生成。
- **预设实挂载（这一轮的关键证据）**：起隔离真实 web 实例，`POST /api/agentPresets/list` 里 `cc` **没有 `broken` 字段**；修复前同一调用返回 `broken: "workflow-ptc (...): never started\ntool-workflow (...): never started"`。
- **L3 真机 smoke**：隔离实例（`CC_NO_LEGACY_ROOTS=1`）跑通 `scripts/e2e-smoke.mjs` 全链路。
- `npm test` 全绿。新增/改写的守卫：预设行集快照去掉两行、`workflowEngine` 与两个退役包名改成「代码行里不许回流」（注释里为说明原因可以出现）；README 版本白名单补 `0.3.0` 与 `0.3.0-rc.1` ~ `rc.4`，兼容下限断言改为 `>=0.4.0-alpha.1 <0.5.0-0` 且矩阵里没有 0.2.x / 0.3.x。

### 生效方式

升级插件后**重启 dsh**：`engines.dsh` 在组合阶段生效，改动要重启才读到。已在 0.3.x 上的用户不要升到 0.41.2（会判不兼容），继续用 0.41.1。

## 0.41.1

**写卡前置确认改为逐项询问：用 DSH 的 `ask_user_question` 一次只问一项，先给建议选项，也接受自由输入**

### 修复

- **现象**：0.41.0 门禁上线后，模型把姓名、性别、故事起始时间、开场、示例对话、五维世界观、世界书条目等缺失项一次性列成一大段，用户不知道从哪儿开始答，确认流程反而变成新负担。
- **根因**：提示词要求“逐条列出缺什么、请用户提供什么”“只输出询问”，却没有指定使用 DSH 的询问组件、没有限制一次问几项，也没有要求先给出模型建议的候选答案。
- **修法**：
  - **改用当前 DSH 的询问工具 `ask_user_question`**：已按当前桌面版 dsh `0.3.0-rc.4` 的 Host Tool 列表，以及安装包 `@deepseek-ai/dsh-tool-ask-user`（模型侧工具定义）与 `@deepseek-ai/dsh-client-ui-user-questions`（Web 问答卡片）核对；预设里的 `tool-ask-user` 行本来就在，无需新增工具。提示词里用的是实际注册名，不是自造组件名。
  - **拆成小问题，一次只问一项**：`questions` 数组一次只放 1 个问题（一次调用只问一项），答完一项再问下一项；不再把缺失清单一次性倒出来，也不在回复正文里堆问题/选项列表。
  - **每题先给模型建议选项，也接受自由输入**：首项放模型给出的具体建议内容并标 `(Recommended)`（DSH 原生约定，推荐项放第一），可附具体备选；用户可直接点选，也可用卡片自定义输入。回答里的 `selected` 与 `custom` 都算用户回答、照原文采用；选项只是待确认建议，未回答前不得写入或当默认值；跳过/取消不算回答，也不自动重问。
  - **沿用 0.41.0 的全部门禁**：全部确认前不写卡、不调用任何写工具、不自行设定或填写、不输出角色卡草稿；只有明确授权“自由发挥/由你设定”某项才可代设，按项生效，“随便/跳过”不算授权；用户写明的内容原样使用；未提及的其他角色设定不得补写；任何“补齐/达标/必须”都不是编造许可。
  - **同步位置**：`presets/cc.patch.yml` persona 最前；`cc_get_card` / `cc_patch_character` / `cc_patch_world` / `cc_add_lorebook_entries` / `cc_patch_greetings` 的 description；`lib/agent-workflow.js` 各步骤 `workflow.next`；`cc_validate` 的失败提示也改为用 `ask_user_question` 逐项确认。删除旧清单式措辞（逐条列清单 / 只输出询问）。
- **persona 预算**：询问协议每轮常驻，persona 1851 → 2121 字符；上限 1900 → 2160（余量 39 字符）。锚点由 17 个更新为 25 个（删去旧的清单式措辞，新增询问工具、一次只问一项、答完一项再问下一项、建议选项、自由输入与 `selected`/`custom` 接收等）。

### 验证

- `tests/confirmation-gate.test.mjs` 更新并扩充到 92 项：断言 persona、5 个写工具说明，以及空卡 → 角色齐 → 五维齐 → 世界书齐各阶段真实 `workflow.next` 都要求 `ask_user_question`、一次只问一项、先给建议选项/推荐、接受自由输入；断言旧清单式措辞与旧的“拿到偏好后再填/合理推断补全”已移除；`cc_validate` 的世界书缺口错误也提示用 `ask_user_question` 逐项问用户并先获授权。
- `tests/persona-budget.test.mjs` 37 项通过；`npm test` 全绿。
- 已只读核对 dsh `0.3.0-rc.4` 的实际工具：工具名 `ask_user_question`；`questions` 为必填数组，每项需 `id`/`question`，可带 `options[].label`、`multi_select`（默认 false）；Web 卡片可选择或输入文本，回答里的 `selected` 与 `custom` 会回传，提交时推荐项标签后缀会被去掉。

### 生效方式

纯提示词/文案改动，不新增工具、不改客户端、落盘或校验判定逻辑。升级到 0.41.1 后重启 dsh，新建或重新进入 CC 模式会话生效。真实模型是否按此逐项发问，仍需在真实会话人工复测（缺多项基础信息的新卡最直观）。

## 0.41.0

**写卡前置确认门禁：姓名、性别等基础信息未写明时先逐条询问，未经明确授权绝不自行设定**

### 新增

- **前置确认（检查—询问—用户授权—再生成）**：`presets/cc.patch.yml` 的 persona 开头新增最高优先级门禁，`cc_get_card`、`cc_patch_character`、`cc_patch_world`、`cc_add_lorebook_entries`、`cc_patch_greetings` 的工具说明与 `lib/agent-workflow.js` 的 `workflow.next` 同步更新：
  - **检查**：开始写角色卡（含在同一草稿上继续补写）前，逐项核对用户需求里角色姓名、性别等基础信息哪些已写明、哪些没写明。
  - **询问**：只要任一项基础信息未写明，就必须停下，逐条列出缺什么、请用户提供什么并等回复；回复前不写卡、不调用任何写工具、不自行设定或填写、不输出角色卡草稿，只输出询问。
  - **用户授权**：只有用户明确说“自由发挥”或明确授权“由你设定”某项时，才可代设该项；授权按项生效（只授权姓名，性别仍须询问）；“随便/跳过”不算授权。删除旧规则“用户说‘随便/跳过’也要合理推断补全，不能留空”。
  - **再生成**：用户写明的内容照原样使用，不得改写、替换或补充其他基础信息；未写明且未授权的基础信息不得自行填；除基础信息外，用户未提及的其他角色设定（年龄、外貌、性格、身份、关系、世界观、开场等）同样不得补写，须先问并等明确回答或授权。工具与 workflow 的任何“补齐/达标/必须”都不是编造许可；`cc_validate` 的 canon 只归纳用户已确认的内容、不新增设定；校验里“请补世界书条目”的提示也改为先问用户并获明确授权，不得自行编造。
- **persona 预算**：门禁每轮常驻，persona 1462 → 1851 字符；上限 1550 → 1900（余量 49 字符）。`tests/persona-budget.test.mjs` 新增 8 个门禁锚点与旧规则移除断言，原有 9 个锚点、工具名上限与 JSON 卫生规则保持不变。
- **改动位置**：只改提示词层（persona、工具 description、`workflow.next` 文案），不新增工具，不改客户端、落盘格式或校验判定逻辑。工具不会从对话推断“用户是否已授权”，这里加的是模型侧提示词门禁，不是硬性 RPC 拦截。

### 验证

- 新增 `tests/confirmation-gate.test.mjs`（已登记到 `npm test`，51 项）：检查实际注册的 persona、5 个写工具 description 与空卡 → 角色齐 → 五维齐 → 世界书齐 → 问候语齐各阶段的真实 `workflow.next`（在临时 DSH_HOME 的草稿上，`CC_NO_LEGACY_ROOTS=1`），并断言旧的弱确认/推断补全诱导语已消失。
- `tests/persona-budget.test.mjs` 28 项全过；`npm test` 全绿。

### 生效方式

升级后重启 dsh 生效，新建或重新进入 CC 模式会话即可；客户端无需重建。真实模型是否遵守这些提示词，仍需按新卡缺姓名/性别先问、按项授权、写明内容原样使用、未提及不补写四类场景人工复核。

## 0.40.0

**客户端源码拆成 32 个分区文件：改一个界面只碰一个小文件，产物仍是单 bundle**

### 改动

- **源码拆分**：`lib/client.js` 5521 行 → `src/client/*.js` 32 个文件（每个 60–546 行），边界就是既有的 S 子键（`S2.1` 词表 … `S7.10` 分组管理弹层）。`scripts/build-client.mjs` 按文件名顺序**逐字节拼回** `lib/client.js`：运行时仍是单 bundle、同一个 `__ModuleLoader__` closure factory，三个挂载点与全部行为零变化。
- **产物仍入库**：STORE 契约禁止 `prepare` 生命周期脚本（`tests/preset-install.test.mjs` 第 307 行），不能在安装时构建，所以 `lib/client.js` 继续提交；`tests/build-parity.test.mjs` 挡「改了源没重建 / 手改产物」（4 项断言）。
- **定位工具**：`scripts/read-section.mjs`（`--list` 看目录、`S7.9` 打印那一段、`--range` 只给文件与行号、`--grep` 段内检索）+ 根目录 `CLIENT-MAP.md`（业务动作 → 子键 → 相邻区，不随包发布）。
- **尺寸棘轮改口径**：`lib/client.js` 不再登记基线（它是产物）；改为 `src/client/*.js` 每文件 ≤ 600 行、至少 20 个文件（拆回单文件会红），`lib/` 的 gzip 总量排除产物。
- **文档减负**：`AGENTS.md` 从 51 KB 压到 10 KB（每轮载入成本），细节与踩坑史移到按需读取的 `AGENT-NOTES.md`。
- 未发布的 `0.39.0` / `0.39.1`（左栏 📁 分组管理、重命名、删组只清当前视图、移除动作栏「＋ 组」）随本版本一起发布。

### 为什么是「拼接」而不是 tsdown / esbuild

客户端源码本来就是一个共享作用域的 closure factory（`var S` 在 S5 定义、S6/S7 直接使用，`store` 由 `apply` 创建后传给组件）。改成 ESM 要重排 200+ 个符号的依赖并重建导出表 —— 那是重写，不是拆分；拼接的语义与拆分前的单文件完全一致，所以回归风险接近零，产物还能逐字节比对。同类插件（如 `dsh-context`）用 tsdown 是因为它从第一天就是 TS 模块，且产物被 gitignore、靠 `prepare` 构建 —— 那两条与本仓库的 STORE 契约冲突。

### 验证

- `node scripts/build-client.mjs --check`：拼接产物与拆分前逐字节一致（只多 header 一行「本文件是拼接产物」）。
- `npm test` 全绿：新增 `build-parity`（4 项），`size-budget` 由 5 项变 7 项，`sections` 继续校验子键齐全 / 顺序 / 父子关系。
- 未做 DOM 实测：产物内容等价（差分只落在文件头注释），三个挂载点行为不变。

### 生效方式

纯内部重构，运行时行为与上一个版本一致；升级后重启 dsh 生效。之后的改界面流程是「改 `src/client/<子键>.js` → `npm run build:client` → 刷新页面」，忘了 build 会被 `npm test` 的 parity 拦住。

## 0.39.1

**移除顶部动作栏的「＋ 组」：新建分组只走左栏的 📁 分组管理**

### 改动

- **删掉顶部动作栏红框里的「＋ 组」按钮**（以及它配套的 `newGroupDraft` 状态、`inputDialog` 新建分组弹框、`workshop.group.new` / `newTitle` / `prompt` 三条 zh/en 文案）：0.39.0 已在左栏「已存角色」标题右侧加了 📁 分组管理入口，新建分组的输入框就在弹层顶部，动作栏不该再留第二个入口。
- **`store.createGroup(name)` 不再切当前分组**：它唯一的调用方是分组管理弹层；新建后保持原来的 `currentGroupId` 与关系 / 共享书视图不变（旧的可选 `keepCurrent` 参数与「默认切到新组」分支一起删掉）。
- 左栏按分组分节、动作栏的「重命名」/ 分组下拉/删除/清空，以及分组管理弹层的筛选、重命名、删除逻辑都不受影响。

### 验证

- `tests/library-dialogs.test.mjs`：② 改为断言动作栏有「重命名」且没有「＋ 组」；⑧ 改为源码守卫 —— 按钮、`newGroupDraft`、三条旧词条都已删除，`store.createGroup(name)` 只由分组管理弹层调用、无 `keepCurrent` 残留。
- `tests/group-admin.test.mjs` 增加 ⑩b：动作栏不渲染「＋ 组」；弹层内新建、重命名、删除的 29 项断言全部通过。
- `npm test` 全绿（含 i18n 键集一致与尺寸基线：删掉约 22 行后仍在 `lib/client.js` 基线内）。

### 生效方式

纯客户端改动，刷新页面即可看到动作栏不再有「＋ 组」，新建分组请用左栏「已存角色」标题右侧的 📁 图标；版本号显示需重启 dsh 后更新。

## 0.39.0

**分组管理入口：左栏「已存角色」头部新增分组管理按钮（📁），新建 / 重命名 / 删除都能找到**

### 新增

- **左栏头部「分组管理」图标入口**：放在「已存角色」标题与 `⋯`（导入）菜单之间 —— 即用户截图红框的位置。用 📁 图标按钮（悬停提示「管理分组：新建 / 重命名 / 删除」，`aria-label` 为「分组管理」）：250px 左栏在英文界面下放不下第三枚文字按钮（`Saved Characters` + `Groups` + `⋯` + `«` 会挤出标题区），所以标题与提示走 i18n、按钮只留图标。点击打开分组管理弹层：顶部可直接新建，每组一行显示名称、卡数、共享世界书条数（📖 对应 `hasBook`），行内「重命名」/「删除」；当前分组用品牌紫边框标出；底部有删除后果说明与操作反馈。
- **重命名分组**：宿主端点 `cc_renameGroup` 早就存在（带同名拒绝），但客户端一直没有入口。现在 store 补上 `renameGroup(id, name)`：成功后刷新分组列表；正在看该组的关系视图时重新 `cc_getGroup`，标题里的组名跟着变；失败（如重名）保留编辑框并显示宿主错误，不假装成功。
- **新建分组不抢当前分组**：`createGroup(name, { keepCurrent:true })` 供管理弹层使用；动作栏原有的「＋ 组」行为不变（新建后仍切到新组）。

### 修复

- **现象**：用户反馈「没办法管理分组了（只有添加没有删除）」。分组入口只有顶部动作栏的「＋ 组」；删除按钮只出现在「关系」章节底部，还要先选中具体分组才渲染 —— 在角色总览的左栏里找不到任何管理入口。
- **根因**：左栏头部自 0.23.0 起只剩「⋯（导入）」与折叠按钮；`store.deleteGroup` 只有关系章节一个调用点，`cc_renameGroup` 客户端完全没有接线，所以「只有添加」是入口问题，不是宿主缺能力（宿主的分组端点仍是唯一真源，本次不改宿主的删组语义）。
- **删组的连带清理更准**：`deleteGroup` 以前无论删哪个组都清空 `currentGroupId` 与 `relations`；现在只在删的正是当前分组时才清空当前分组、关系视图、体检结果与共享书（`book`），删别的组不影响正在看的视图。确认口径不变：仍走 `confirmDestructive("relations.confirmDeleteGroup", t)`，拿不到确认框一律中止、不静默删。
- **弹层提示不污染主界面**：新建 / 重命名 / 删除的成功提示走独立的 `groupAdminMsg`（只渲染在分组管理弹层里）；若写进会被七个章节各渲染一遍的 `lastMsg`，关掉弹层后整页都会重复出现这条消息。失败仍写 `lastMsg`（管理弹层打开时也有 `groupAdminMsg` 一份）。
- **尺寸基线**：`lib/client.js` 是手写 bundle，不能 import 本仓模块，功能只能加在这里；本次增加约 160 行（含 zh/en 文案与弹层），按规则在 CHANGELOG 留痕后把 `tests/size-budget.test.mjs` 的 `lib/client.js` 基线从 5364 调到 5525，`lib/` 总 gzip 上限从 392 KB 调到 394 KB。

### 验证

- 新增 `tests/group-admin.test.mjs`（已登记到 `npm test`）：入口位置在 `⋯` 左侧、弹层打开 / 关闭、列出分组与卡数、新建（不抢当前分组）、重命名成功与重名失败保留编辑框、无确认框中止删除、删除当前组清空关系与共享书、删除非当前组保留当前视图、成功提示不写 `lastMsg`；共 28 项。
- `npm test` 全绿（含 i18n 键集一致、测试清单守卫与尺寸基线）。

### 生效方式

纯客户端改动，刷新页面即可看到入口；`lib/agent.js` 的 `BUILD` 与版本号同步到 0.39.0，版本号显示需重启 dsh 后更新。

## 0.38.1

**适配 dsh `0.3.0-rc.1`：兼容下限抬到 `0.3.0-rc.1`**

### 修复

- **插件在 dsh 0.3.0-rc.1 上被整块拒载**。现象：启动日志一行 `dsh: skipping profile bundle "@xia-sc/dsh-cc-studio": ... is incompatible with dsh 0.3.0-rc.1: requirements {"engines.dsh":"^0.2.2-rc.1"}`，然后插件「消失」——胶囊、工坊、`CC 模式`预设一起不见，但插件管理器里仍显示已安装、`enabled: true`（那是保存的选择，不是兼容结论）。
  根因：`^0.2.2-rc.1` 的 semver 上限是 `<0.3.0`，0.3.0-rc.1 落在范围外；`engines.dsh` 是运行时唯一生效的兼容字段（`evaluatePluginCompatibility()` 只读它），所以它在组合阶段就被跳过，一轮代码都没执行。
  修法：`engines.dsh` → `^0.3.0-rc.1`，`dsh.compatibility.dsh` → `>=0.3.0-rc.1`（两处下界必须锚定同一个版本），`dsh.compatibility.dshReleases` 只留实测过的 `0.3.0-rc.1`；0.2.x 整条线不再支持，README 里如实写成「已弃用」。

### 为什么是「抬下限」而不是把范围放宽成 `>=0.2.2-rc.1 <0.4.0`

按 `dsh docs/upgrade-guide/` 从上次实测的 `0.2.3-alpha.4` 读到 `0.3.0-rc.1`（含未发布的 `v0.3.0-alpha.1` 段），23 条破坏性条目逐条与插件表面（包名与子入口、`ctx.get` 的三个服务、`connection.fetch` 注册、三个客户端挂载点、预设行集）求交集，**0 命中**。也就是说插件在 0.3.0 上本来就能跑，卡住的只是声明 —— 但「本来能跑」是审计结论，不是可以继续声称支持 0.2.x 的理由：0.2.3-alpha.4 之后的 `ctx.agents` 注册表语义、`sessionData` 状态迁移、投影缓存门面都已经变过，继续把下界留在 0.2.2 等于对未审计的版本发兼容声明。所以下界跟着实测版本一起抬，矩阵只留真正跑过的版本。

顺带核到的两处（不是破坏性条目，属于「要确认还在」）：`ctx.agents.currentInitiator()` / `agents.get(sessionId)` 与 `agentPresets.composedPreset(ctx)` 在 0.3.0-rc.1 里都还在（`agent-creation-registry` 只把 `createAgent` / `resume` / `createFromData` 挪去 `ctx.agents`，本插件不创建 Agent）；`sessionController.prompt(request, signal)` 签名未变，`cc_promptSession` 不用改。

还有一处**必须**核、而且核的方式只能看源码：`systemPrompt` 的 prompt 变量注册表。预设里出现未注册的变量会让 `dsh-system-prompt` 在第一次模型请求前严格插值抛错（`unknown prompt variable`），症状是「预设挂载正常、每轮都失败」—— `--dump-config` 与 broken 诊断都看不出来。0.3.0-rc.1 的 `@deepseek-ai/dsh-agent-loop` 仍只注册 `provider` / `model` 两个，与 `tests/preset-install.test.mjs` 第 4 节的白名单一致。

### 预设：与 0.3.0-rc.1 的内置 `standard` 逐行对过

`--dump-config` 抽出的 `preset-standard` 行集与 `presets/cc.patch.yml` 对比：0.3.0 的 `standard` 新增 `tool-cordis`（Cordis 运行时 API 检查）与 `tool-document`（Office 文档工具），**有意不补** —— CC 模式做角色卡创作，两者都用不到，而工具 schema 是**每轮**上下文成本。它们是能力差异、**不是** broken（包都在安装树里，缺了只少能力），理由已写进 `presets/cc.patch.yml` 的「行差」注释。有意差异因此从三处变五处。

### 验证

- `npm test` 全绿（含 `tests/preset-install.test.mjs` 的行集快照、两处下界锚定、README 版本守卫）。
- L2：`npm run fixture:dump` 在 0.3.0-rc.1 上组合成功，顶层 23 行 + 组内 9 行**与 `0.2.3-alpha.4` 的旧快照逐行一致**（只有 `dshVersion` / `generatedAt` 变）—— 预设没有因为版本变化少组合任何一行。
- L3：`npm run e2e` 真机 smoke 41 项 **0 失败**（宿主 active、`/api/cc-studio` 线协议、客户端 bundle 外壳与批次 rev、草稿/库/导入导出/日志/ST 正则全链路）。

### 生效方式

重启 dsh（插件在组合阶段加载，改 `package.json` 后必须重启，刷新页面不生效）。

## 0.38.0

**更新已存在的卡：多张同名不再猜，覆盖前给出旧卡快照**（ROADMAP #2）

### 新增

- **`overwriteAvatar` 显式指名**：`/api/characters/all` 的返回顺序没有保证，以前多张同名时取 `sameCards[0]` 等于**撞运气**（用户以为在更新 A，实际覆盖的是 B）。现在多张同名且未指名 → 回 `st-card-ambiguous` + `candidates`，客户端渲染成可点的一列，选中后作为 `overwriteAvatar` 传回；单张时行为不变（自动选那一张）。
- **覆盖前快照**：覆盖前先 `card.get` 读回旧卡，把「描述字数 / 世界书条数 / 创建时间」放进回执的 `card.replaced`，导入结果文案里一并说出来 —— 字段是**全量替换**（ST 的 `importFromPng` 重建整卡），用户需要知道丢了什么。快照读不到不影响覆盖（退化为 `null`）。
- **文案说准**：「覆盖 ST 里的同名角色卡（只保留一张）」→「更新 ST 里的同名角色卡（字段全量替换，聊天记录保留）」。

### 为什么这样改（按 ST 1.19 源码核实，不是猜的）

- **覆盖 = 原地替换** `characters/<stem>.png`：`getPreservedName()` 取 `path.parse(preserved_name).name`，`importFromPng` 里 `preservedFileName || getPngName(...)` 直接用它 —— 不查重、不加后缀。
- **聊天记录保留**：`writeCharacterData` 只写 `<characters>/<stem>.png`，完全不碰 `chats/<stem>/`。
- **不能用 `/api/characters/edit`**：它只走 `charaFormatData(request.body)`（表单字段拼卡），**不吃 `character_book`** —— 拿它更新会把卡内世界书整段丢掉。

### 验证

`tests/st-import.test.mjs` 新增 ④t（多张同名未指名 → `st-card-ambiguous` + 3 个候选且不发起导入）/ ④u（显式指名只覆盖那一张）/ ④v（回执带旧卡快照）；新增 `tests/i18n-parity.test.mjs`（`zh` / `en` 键集必须完全相等 —— AGENTS §3.3 早有这条规则，但此前没有自动检查）。

### 生效方式

重启 dsh + 刷新页面。

## 0.37.0

**隔离实测不再读真实用户数据**（ROADMAP 4.6）

### 新增

- **环境变量 `CC_NO_LEGACY_ROOTS=1`**：命中时 `dataRoots(sub)` **只返回主根**，不再回退 `~/.dsh`。
  - **为什么需要**：`dsh_web_isolated_login` 这类隔离实例**只改 `DSH_HOME`**，`homedir()` 仍指向真实用户目录 —— 读操作回退旧根，隔离界面里能看到**真实用户**的组名 / 卡名；而 `deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync` 是「删两个根里的同名副本」（AGENTS §2 的要求），在隔离实例里删组 / 删卡**会删到真实数据**。
  - **只改 `dataRoots` 一处**：`draftDirs()` / `groupDirs()` / `libDirs()` / `bookDirs()` 都是它的投影，删除侧的「遍历两个根」自动退化成单根 —— 没有逐个改删除逻辑。
  - 两半**逐字同构**（`lib/host/shared.js` / `lib/agent-runtime.js`）；`scripts/lib/dsh.mjs` 的 L2 / L3 实例默认开启（它本来就把 `HOME` / `USERPROFILE` 一起改到临时目录，开了更干净，也顺带覆盖这个开关）。
  - 刻意**不**用「设了 `DSH_HOME` 就禁用回退」：那会破坏「升级后还能读到旧卡」的既有行为（用户把 `DSH_HOME` 指到新位置时，老数据仍在 `~/.dsh`）。

### 验证

`tests/data-root.test.mjs` 新增 ⑥a–⑥d：默认两半都返回 `[主根, 旧根]` / 开关命中两半都只返回主根 / 库与分组目录同样收成单根 / 关掉后恢复回退。

### 生效方式

重启 dsh。**开关默认关，不设就是原来的行为** —— 只有真机隔离实测需要它。

## 0.36.0

**结构重构：拆分三个热点文件，行为零变化**

### 变更

- **为什么**：`lib/client.js` 5278 行、`lib/index.js` 3015 行，改一个端点要在 3000 行里定位；更要紧的是**同一个语义存在两份实现**：关系图谱的常量在 `lib/group-layer.js`、函数在 `lib/agent-store.js`、宿主半（`lib/index.js`）再抄一份 —— 改一个标签要记得改两处，漏一处就是「预览说 N 条、导出的卡里一条都没有」这类线上事故的温床。
- **关系图谱收口到 `lib/relations.js`**：类型枚举 / 中文标签 / 写进 description 的标记 + `relTypeOf` / `relLabel` / `nameOfNode` / `dupNodeName` / `outgoingEdgesOf` / `renderRelationsSection` / `spliceRelations`。以前宿主半与工具半各留一份逐字相同的副本（宿主半那份随本次一并删除、改为 import）。`lib/group-layer.js` 与 `lib/agent-store.js` 都 re-export，6 个 tools 的 import 一行没改。
- **未结案钩子拆到 `lib/hooks.js`**，共用文本工具抽到 `lib/text-util.js`：`auditOpeningHooks` 与 canon 是两套判定（前者管「开场留了未完成的种子」、后者管「设定不能自相矛盾」），只是历史上住在同一个文件。`lib/consistency.js` 588 → 498 行，仍 re-export `auditOpeningHooks` 保持调用面不变。
- **宿主半拆到 `lib/host/`（第 1–3 批）**：`shared.js`（落盘根 / 原子写 / 内容指纹 / `ok`·`fail` 信封 —— 与 `lib/agent-runtime.js` 逐字同构，`tests/data-root` 与 `io-safety` 继续比对）、`log-io.js`（日志 IO 与环形缓冲；判定仍只在 `lib/log.js`）、`validate.js`（结构校验与内容体检分开）、`drafts.js`（草稿 + rev + origin + 锁 + 备份 + 槽）、`library.js`（库文件读写与指纹）、`groups.js`（分组读写与纯函数）、`books.js`（组级共享书）、`containers.js`（三条导入路径的归一化与导出对象）、`st.js`（探测 / 先书后卡 / 回读核对）、`store-ops.js`（库-分组-草稿的交叉业务）、`mode.js`（CC 模式探测）、`dispatch.js`（**RPC 端点表**）。`lib/index.js` 3015 → **234 行**。
  - 搬完之后 `lib/index.js` 只剩：`inject` / `apply` / `connection.fetch` 注册与 RPC 埋点（端点在 `host/dispatch.js`，交叉业务在 `host/store-ops.js`）。
  - **第 3 批把 `switch` 换成了端点表**：44 个分支变成 `ENDPOINTS` 映射（`lib/host/dispatch.js`），信封解析 / 未知端点 / 异常收口都在 `dispatch()` 里，入口只负责注册与埋点。端点清单现在**可枚举**（`ENDPOINT_NAMES`），所以 `tests/log.test.mjs` 与 `tests/yubagu.test.mjs` 里那 5 条「匹配 `case "x":{` 写法」的断言改成了断言清单里有这个端点 —— 那种写法断言在改结构时必然失效，是这个仓库第三次踩同一个坑。
  - 第 3 批踩到的：`BOOK_MAX_ENTRIES` / `IMPORT_MAX_*` / `DEFAULT_TARGET_ID` / `YUBAGU_SCRIPTS` 这类**常量引用**不会被「函数调用」扫描捕获，第一次跑测试时表现为若干端点回 `internal-error`；`PROMPT_MAX_CHARS` 只有一个端点用，跟着搬进 `dispatch.js`。
  - 两处搬迁踩到的真问题，已写进代码注释：`__CC_ORIGIN_FP_CACHE__` 跟着 `libraryContentFingerprint` 搬走后，端点还在直接 `.delete()` 那个 Map —— import 之后变成 `ReferenceError`，表现为「`cc_saveToLibrary` 整个端点回 internal-error」；现在外部只能用 `invalidateLibraryFingerprint(id)`。第二处是 `ok`/`fail` 被 `st.js` 需要，提到 `shared.js`（信封契约本来就是跨域共用的）。
- **客户端不拆 chunk，改用分区标记**（`lib/client.js`）：把加载器能力查清之后**决定不拆**——能懒加载的只有 Workshop(1789) + SettingsView(123)，入口仍有 3300+ 行（`store` 与 `i18n` 首帧必需）；`require.async` 是异步的，胶囊会在就绪前闪空；chunk 的 rev 只从入口 mtime 派生，改 chunk 必须 touch 入口否则浏览器吃旧缓存。真正要解决的是「改一个面板要跨 3000 行找」——那是定位问题。所以加了 `[S1]`–`[S9]` 九个**语义键**分区标记 + 文件头地图（用 `rg -n "S7" lib/client.js` 定位，不写行号因此永不失效），并由 `tests/sections.test.mjs` 钉住「齐全 / 递增 / 有说明 / 地图存在」。
- **工具半存储层同样不拆文件，改分区标记**（`lib/agent-store.js`，1038 行 / 63 个函数）：三块在文件里高度连续（分组 / 库 / 书），实测跨块调用只有**一处真环** —— `groupScope` 读共享书 × `applySharedBook` 读组作用域；解它要把 `groupScope` / `sharedBookScopeFor` / `applySharedBook` 上提到交叉层。但宿主半**没有** `applySharedBook` / `promoteSharedBook` / `draftBookDupes` 等 8 个业务函数，所以「与宿主半对齐」这个理由不成立，收益只剩「最大文件 1019 → 350」。改用 `[G1]` / `[L1]` / `[B1]` 分区标记 + 文件头地图；分区守卫从 `client-sections` 提升为通用的 `tests/sections.test.mjs`（同时检查两处）。
- **工具收尾模板评估后不做**（原 M4）：`await workflowFor(...)` 实测 13 次（不是原先估的 19），但 9 种 `message` 文案**全都依赖收尾函数内部才算出的 `wf`** —— 抽象要么让调用方传 `(wf) => "..."` 回调（拼字符串照旧，可读性反降），要么只能收 res 骨架（净省约 40 行，占工具层 2122 行的 2%）。而 0.29.x 三次线上事故都出在统一收口，风险收益不成比例；「改回执字段只改一处」的诉求已由 `lib/tool-envelope.js`（统一的返回信封）覆盖。
- **新增尺寸基线棘轮 `tests/size-budget.test.mjs`**：按文件记基线、**只降不升**（文件缩小 50 行以上却没下调基线 = 红，否则棘轮会被悄悄拉松）、未登记的新文件 400 行天花板、`lib/` 总 gzip 385 KB（拆分期上限，含 import/export 与文件头的固定开销）。**刻意不写「一律 1200 行」**：那样 `client.js` 5278 行第一天就红，豁免一抬棘轮等于没有。
- **新增 `readHostSource()`（`tests/harness.mjs`）**：宿主半源码守卫现在覆盖 `lib/index.js` + `lib/host/**`。只读 `lib/index.js` 的断言在函数搬走后会「照样通过，但检查的已经不是真正在跑的那段代码」—— 0.34.0 踩过一次，这次在搬之前先把守卫修好。8 个受影响的测试已改用它。

### 验证

`npm test` 61 个测试文件全绿（1853 条断言）。新增/加固的守卫：关系图谱常量与函数只允许定义在 `lib/relations.js`（`tests/group-layer-guard.test.mjs` ①d/①e）、`lib/host/` 下的模块自动纳入宿主半取源（14 个直接读 `lib/index.js` 源码的测试已全部改用它）、尺寸基线棘轮、客户端分区标记。

搬迁期间没有任何行为改动：`rpc-channel`（含锁矩阵）、`data-root`、`io-safety`、`library-id`、`group-*`、`shared-book*`、`st-*`、`compat-*`、`tools-contract` 全部原样通过。

### 生效方式

**重启 dsh**（宿主半与预设半都动了）。浏览器半未改动，不需要刷新页面。

## 0.35.0

**导入后回读核对，并修掉「删除库卡后重启复活」**（0.35.1 未单独发布，两者合并为一个版本）

### 新增：导入 SillyTavern 后回读核对

- **为什么**：`cc_stImport` 以前只能回答「导入成功」—— 而 0.16–0.19 的全部工作都押在三处注入上（`system_prompt` 时间规则 / `post_history_instructions` 自检 / `extensions.depth_prompt` 铁律）与世界书绑定（`extensions.world`）。用户遇到「导了但 ST 里没生效」时，插件没有任何证据可看。
- **怎么做的**：adapter 的 `remote` 补 `card.get`（`/api/characters/get`，参数 `avatar_url` = 纯文件名）与 `world.get`（`/api/worldinfo/get`，参数 `name`）；新增纯函数 `lib/compat/verify.js`；宿主导卡成功后按 ST **实际返回的** `file_name` 读回，逐项核对，结果放进 `cc_stImport` 回执的 `verify` 字段（旧客户端忽略它也能跑）。
- **核对范围**（与 ROADMAP §1 的拍板一致）：三处注入逐字比对、卡内世界书条数、`extensions.world` 与 ST 实际书名逐字比对、ST 里那本书的条数、卡名。**不逐条比世界书正文** —— 书可能很大，而且正文进 ST 时本来就会经过 `convertCharacterInfo` 重排。
- **不一致只报告、绝不自动重导**：ST 里那张卡可能已经被用户改过，重导会覆盖他的修改。回执里给 `st-verify-mismatch` warning，客户端逐项列出哪几项没对上。
- **三个从 ST 1.19 源码里读出来的坑（实现依据，别按直觉改）**：
  1. **卡名会被 sanitize**：`importFromPng` 里 `jsonData.data.name = sanitize(...)`，落盘文件名也来自 sanitize 后的名字 —— 含 `: * ?` 之类的卡名读回来就不同。这是 ST 的正常行为，**只给 warning**，并在 UI 上说明。
  2. **`/api/worldinfo/get` 找不到书不报错**：回 `{ entries: {} }` + HTTP 200 —— 判「有没有这本书」只能看条目数，不能看状态码。
  3. **`processCharacter` 读坏卡也回 200**：给的是 `{ date_added:0, date_last_chat:0, chat_size:0 }`、没有 `data`。核对前必须先确认拿到 `data`，否则会把「读失败」误判成「字段全丢」。
- **核对优先用 `json_data`**：`/api/characters/get` 会带一份 PNG 里的原始 JSON 文本，比 `readFromV2` 加工后的 `data` 更接近我们写进去的东西。
- **验证**：`tests/st-import.test.mjs` 70 项（新增 9 项：全过 / 空壳卡 / 卡名 sanitize / 空书 / json_data 优先 / 端点回执带 verify / 回读用 file_name / 404 时仍是导入成功 / 不自动重导）。

### 修复：删除库卡后重启又复活

- **现象**：删除角色库里最后一张卡 → 工坊清空 → **重启 dsh 再进工坊，这张卡又回到草稿里**。
- **根因**：清空草稿走的是 `clearDraft` → `pushDraftToHost(true)` → `cc_setDraft`，而 `cc_setDraft` 的写盘门禁用 `validateStructure`，其中 **`data.name` 必须非空**；清空用的空卡名字是空串 → 必然 `invalid-card`。客户端只对 `draft-locked` 给提示，**其它 `ok:false` 一律静默吞掉** —— 于是「内存清了、界面空了，盘上还是旧卡」，重启后 `cc_getDraft` 读盘把它画回来。
  用户日志里的证据链：`draft.clear force=true` → `library.delete … wasCurrent=true` → `rpc ep=cc_setDraft ok=false code=invalid-card`。
- **修法（三层）**：
  1. **宿主**：`validateStructure(card, { allowEmptyName })` —— `cc_setDraft` 传 `allowEmptyName:true`。**「name 必填」是导出要求，不是写盘要求**：清空草稿、以及「新卡先写 description 还没填名字」都会是空名，以前这两种状态都写不进盘。`validate` 端点与保存到库仍走完整校验（`data.name 必填` 仍报错）。
  2. **客户端**：`pushDraftToHost` 对**任何** `ok:false` 都要说出来（新词条 `store.writeFailed`，含错误码与原因），不再只认 `draft-locked`。
  3. **测试**：新增 `tests/empty-draft-write.test.mjs` —— 用**真宿主 + 真客户端**跑完整链路（不是 mock 一个恒 `ok:true` 的 RPC），断言「删除后**盘上**的草稿真的变成空卡」「重新读回也是空卡」「畸形卡仍被拒」「写盘失败会显示」。
- **旧测试为什么没挡住**：`tests/delete-current-card.test.mjs` 只断言「客户端发了 `cc_setDraft`（且带 force:true）」，mock 恒回 ok —— **用调用代替结果**。新测试改成读宿主盘上的真值。

### 生效方式

宿主半与客户端都改了：**重启 dsh + 刷新页面**。

## 0.34.0

**拆分 lib/agent.js**：3953 行 → 95 行，33 个工具按域拆到 `lib/tools/*.js`。

### 变更

- **为什么**：`lib/agent.js` 是本仓库最大的文件（3953 行 / 288KB）。改一个工具的文案要在 4000 行里定位；想看「谁在写盘」得翻过 2500 行工具定义；而它同时混着三件不相干的事 —— 落盘运行时（与宿主半同构）、卡库/分组/共享书的存储层、33 个工具定义。拆分只做物理搬迁，**行为零变化**。
- **怎么拆（两步）**：
  1. 运行时/存储/工作流/常量各成模块：`agent-runtime.js`（草稿落盘、rev、备份、origin、锁、状态、卡片形状）、`agent-store.js`（卡库 + 分组 + 共享书，三块互相调用所以同一文件）、`agent-workflow.js`（六步完成度）、`world-consts.js`（五维展示名与默认形态）、`tool-contract.js`（`out()`）、`time-anchor.js`（时间模板）。
  2. 33 个工具按域拆成 6 个文件（`character` / `world` / `library` / `group` / `book` / `analysis`），统一走 `lib/tool-envelope.js` 的 `makeTool(ctx, build)` —— 返回契约（expectedRev 拒绝、revDrift、cardName/draftStatus、sanitizeJson）仍然只有一处实现。
- **不变的**：`lib/agent.js` 的导出面（72 个导出，`./agent` 入口不变）、33 个工具的 name/description/参数、落盘路径与两半同构约束、所有返回契约。客户端与宿主半一个字节没动。
- **测试也跟着改**：源码级守卫（`readRepo('lib/agent.js')` 的正则断言）改用 `tests/harness.mjs` 的 **`readAgentSource()`**（拼接全部工具半模块）。**这一步是必须的**：只读 `agent.js` 的话，拆分后断言会「照样通过但检查的已经不是真正在跑的那份代码」—— 那是比失败更糟的静默失效。
- **验证**：`npm test` 全绿（59 个文件）、L3 真机 0 失败。

### 生效方式

只改工具半：**重启 dsh 后生效**。

## 0.33.0

**persona 预算第二步**：2115 → 1462 字符（-31%），把只该在调工具时出现的信息搬进工具说明。

### 变更

- **为什么**：`presets/cc.patch.yml` 的 `prefix` 是**每一轮**都在 system prompt 里的成本。0.24.2 已经砍到 2115，但里面仍有一大段是「只在调用某个工具时才需要」的内容 —— 每轮都付、且把真正要守的行为规则稀释了。
- **搬走了四类**：
  - 6 步各自的**字段清单**（角色四件套、问候语条数、世界书条数要求）→ 各自工具 description 的参数表本来就有；
  - **装饰器与 CBS 写法**（`@@position` / `@@depth` / `@@activate`、`{{random::}}` / `{{roll::}}`）→ `cc_add_lorebook_entries` 的 `content` 参数说明；
  - **canon 长度上限**（≤12 条 / 每条 ≤40 字 / 长设定运行期会被忽略）→ `cc_validate` 的 `canon` 参数说明；
  - **ST 的 Main/Jailbreak 映射**（为什么那两个字段必须照抄模板）→ `cc_patch_character` 的 description。
- **persona 只留**：六步顺序与门槛、三处行为锚点（先问起始时间 / 必须先看 canonDigest / 交付必须 `cc_release_draft` 收口）、JSON 卫生、辅助工具的两个易错点（重置要 `confirm:true`、载入后保存 = 更新原卡）。
- **棘轮收紧**：`tests/persona-budget.test.mjs` 的上限 2200 → **1550**（当前 1462，+6% 余量），9 个必留锚点与六步顺序断言不变 —— 全部通过。

### 仍需人工验证

不假装有自动评测：固定 3 场景看工具调用序列 —— 新卡（六步走全）、改卡（不重写整张）、交付（`cc_release_draft` 被调）。这条记在 ROADMAP 4.2，改 persona 后跑一次。

### 生效方式

只改预设与工具说明：**重启 dsh 后生效**（预设按 roster 重新组合）。

## 0.32.2

**双源合并的四处收尾（契约、引用路径、字面停写、过期文档）。**

### 修复

- **`cc_update_lorebook_entry` 的契约漂移**：0.31.0 之后新卡里已经没有 `extensions.cc_world` 那一维，但工具仍宣称「会回写 `extensions.cc_world`」，并且 `changed` 里会**谎报** `extensions.cc_world.<dim>`（写进去随即被 `pruneWorldMirror` 摘掉，最终并不存在）。现在：只有在**旧卡确实还留着第二份**时才把它对齐（随后由自愈清掉，回执给 `worldAligned`）；新卡什么都不写、也不报。`message` 改成「这是五维 X 的承载条目 —— 工坊五维面板读的就是这条正文」，工具 description 同步。
- **五维面板的「选中即引用」指向过期路径**：`data-cc-ref` 曾是 `extensions.cc_world.<dim>`，而正文实际在卡内条目里 —— 模型按这个路径去改会走 `cc_patch_world` 整维重建（换 id、重写全部条目）。现在有承载条目时给 `character_book.entries[i] · <条目名> · world.<dim>`，没有条目（skip 场景）才回退到五维字段并标注 `(no card entry)`。
- **`cc_patch_world` 改成字面意义的「停写」**：以前是「先写全量 `cc_world`、再由 `setDraft` 的 prune 摘掉」，最终结果对，但落盘前有一瞬间是两份。现在 push 完条目后**只写没有承载条目的维度**，全部有承载条目时连 `extensions.cc_world` 这个键都不再出现（`pruneWorldMirror` 仍作最终保证）。
- **只读时打字会被弹回**：`setWorldPatch` 以前先 `set({world})` 再让 `updateDraft` 静默返回，锁定/预览期间输入框会「先变、下一次轮询又被拉回旧值」。现在入口直接返回。
- **ROADMAP 4.1 的挂载点记录过期**：还写着 `settings.section`，而 0.28.2 已把设置面板搬到插件详情页（`plugins.bundle.config`）。
- **验证**：`tests/world-single-source-step2.test.mjs` ⑨a–⑨c（全部有条目时 `cc_world` 消失、skip 维照常写、混合场景只留 skip 维）、`tests/world-single-source.test.mjs` ⑥d/⑥e（引用路径与只读守卫）；`tests/world-lore-sync.test.mjs` ①b/①b2 改钉新契约，`tests/tools-contract.test.mjs` ⑥i 改成断言逐维 `worldStorage`。

### 生效方式

宿主、预设与客户端都涉及：**重启 dsh + 刷新页面**。

## 0.32.1

**保存自愈挪进写盘单点（补 0.31.0 的覆盖缺口）。**

### 修复

- **现象**：0.31.0 的保存自愈只在「工坊里改一改再保存」时生效；**导入一张两份都在的旧卡**（PNG / JSON / CHARX）、**从角色库载入**、**槽迁移**、**分组描述回写**之后，`extensions.cc_world` 里那一维还在 —— 卡里继续保持着两份。
- **根因**：`pruneWorldMirror` 当时挂在三个**端点**上（`cc_setDraft` / `cc_saveToLibrary` / `cc_patchDraft`），而那五条路径都是直接调宿主的 `setDraftFor`。这和 0.29.8 那次「只修了预设半、漏了宿主半」是同一类错误：**判定挂在了调用点上，而不是挂在唯一的写盘函数上**。
- **修法**：把自愈挪进 `setDraftFor`（宿主半所有草稿落盘的单点，含槽迁移 / 载入 / 三种导入 / 分组描述回写），与预设半的 `setDraft`（工具写草稿的单点）构成两半对称；三个端点里的单独调用删掉。以后新增写草稿端点只要走 `setDraftFor` 就自动带上。
- **顺带修的一个隐蔽问题**：`cc_loadFromLibrary` 的回包里以前是**未自愈的原对象** —— 深拷贝喂给 `setDraftFor`（自愈作用在拷贝上）、却把原对象放进 `out.draft`。于是客户端内存里又拿着一份带 `cc_world` 的副本，下一次保存就写回去了。现在回包与落盘是同一份。
- **验证**：`tests/world-single-source-step2.test.mjs` ⑧a–⑧c —— 载入旧卡后回包已清干净、回包与落盘逐字节一致、派生读值没丢（清理的是冗余副本，不是正文）。

### 生效方式

只改宿主半：**重启 dsh 后生效**。

## 0.32.0

**五维双源合并收口（第 3 步）**：导出前逐维说清「这一维存在哪儿」，导出副本刻意保留 `cc_world`。

### 变更

- **为什么改了原计划**：ROADMAP 原本第 3 步是「导出副本剔除 `cc_world`」，目的是去掉与条目的重复内容。但 0.31.0 的保存自愈做完之后，`cc_world` 里**只剩「没有承载条目」的维度**（`autoLorebook:false` 或本组共享书已覆盖）—— 这些维度不重复，剔除等于删数据：「写了五维、导出后没了」比多一个字段糟糕得多。所以**不剔除**，改为把这件事说清楚。
- **新增逐维存储位置**：`cc_preview_export` 返回 `worldStorage`（每维 `filled` / `inEntry` / `inWorld`）与 `worldOnlyDims`（已填、但只存在五维里、**不会**变成世界书条目的维度）。`message` 明说「SillyTavern 与 CCv3 客户端都不读 `extensions.cc_world`，要让这些维度在对话里生效请放进共享书或显式 `autoLorebook:true` 重新生成条目」—— 用户最容易误解的正是「我写了五维，ST 里怎么没有」。
- **导出副本的取舍写进代码注释**（`cc_exportJson`）：保留 `cc_world` 是**刻意**的，别「顺手剔除」。
- **`auditWorldEntryDrift` 收口**：加注释说明它现在只服务**存量卡**（自愈之后新卡不存在两份可比），并强调两条：直接比两份原文（不能改成比派生值，否则自证无漂移）、发现不一致**不自动删除**任何一份（用户卡里已经分叉，删哪一份都是猜）。
- **验证**：`tests/world-single-source-step2.test.mjs` 加 ⑦a–⑦d —— 逐维位置（有条目 / 只在五维）、`worldOnlyDims` 只列「已填但没有条目」的维度、`message` 明确提到「不会变成世界书条目」、全部有承载条目时该清单为空。

### 双源合并的最终形态

`extensions.cc_world` 不是冗余字段，而是**「没有卡内条目」那些维度唯一的存储位置**；有承载条目的维度由自愈保证只存一份。读走 `worldOfData()` 派生、写走 `setWorldDim()` 落点、保存走 `pruneWorldMirror()` 自愈，三处都在 `lib/group-layer.js`。ROADMAP 里第 5 条的「导出剔除」按评估**不做**，理由记在「明确不做」。

### 生效方式

只改预设半与宿主注释：**重启 dsh 后生效**（客户端不涉及）。

## 0.31.0

**五维与 auto 条目的双源合并（第 2 步）**：停写 + 保存自愈，卡里只存一份正文。

### 变更

- **背景**：0.30.0 把**读**收成了一条（有承载条目就取条目正文），但**写**仍在两份都留 —— 卡里同一段正文还是存两遍，每多一条写路径就要再想一次「这次要不要回写」。这一步让 `extensions.cc_world` 只保留「没有承载条目」的维度。
- **修法**：新增 `pruneWorldMirror()`（`lib/group-layer.js`，纯函数）——两份**逐字一致**（折叠空白同口径）就从 `cc_world` 摘掉那一维；**不一致则不动**（用户卡里已经分叉，删哪一份都是猜，留给 `world-entry-drift` 继续报）；没有承载条目就保留（此时本来不重复）；顺带清掉 `cc_patch_world` 留下的空串槽。
- **调用点**（就这三处，别再复制这段判定）：预设半的 `setDraft`（所有工具写草稿的**单点**）、宿主的 `cc_setDraft` / `cc_saveToLibrary` / `cc_patchDraft`。浏览器每次编辑都走 `cc_setDraft`，所以旧卡第一次保存就会被迁移。
- **跟随修改的两处「全量来源」**（本版实测踩的坑）：
  - `cc_patch_world` 读五维改成 `worldOfData()`（派生）。自愈之后 `cc_world` 只剩 skip 维，再 `|| {}` 会把其余维当成「没填」，**第二次重建直接删光它们的条目**（测试当场红了一片）。
  - 工作流完成度 `workflowStatus()` 的五维计数同样改派生 —— 否则明明写好的卡显示「五维(0/5)」，`cc_validate` 跟着报错。
- **删除条目不再丢正文**：`cc_delete_lorebook_entries` 删承载条目前，先把正文退回 `cc_world`（转移，不是丢弃），返回里带 `worldReturned`。
- **`cc_preview_export` 的 `worldDuplicatedChars` 换了含义**：从「漂移量」变成「合并是否生效」的指标 —— 正常卡现在是 **0**；文案跟着改（0 时说「五维已合并进对应条目」）。
- **不动的部分**：`autoLorebook:false` 或本组共享书已覆盖维度时没有承载条目，正文只能留在 `cc_world` 里 —— 这是「不能简单删掉 `cc_world`」的原因，也是第 3 步要保留存量兜底的理由。
- **验证**：新增 `tests/world-single-source-step2.test.mjs`（16 项）—— 自愈三态、`cc_patch_world` 后不再存第二份、二次重建不丢维、skip 场景正文不丢、删条目后正文退回、宿主保存自愈与「不一致不猜」。`tests/world-lore-sync.test.mjs` 与 `tests/tools-contract.test.mjs` 里读 `cc_world` 字段的断言改为读派生值（语义跟着变更），并新增 `①c2` 钉住「一致时该维已摘掉」。

### 生效方式

宿主半、预设半与客户端（读派生）都涉及：**重启 dsh + 刷新页面**。

## 0.30.1

**宿主 `cc_patchDraft` 的条目 id 也走唯一化（补 0.29.8 的漏修）。**

### 修复

- **现象**：0.29.8 把条目 id 的生成收敛成 `newEntryId()`（随机范围 10 万 + 对卡内现有条目循环去重），但那一次只改了预设半的三处；宿主 `cc_patchDraft` 的两处仍是旧写法 —— `lorebookEntry`（单条）是 `Date.now()+random(1000)`，`lorebookEntries`（批量）是旧式 `random(10000)`。同毫秒连点两次「＋条目」时就可能拿到同一个 id，之后任何「按 id 更新 / 单条开关」都会改到另一条。
- **根因**：`newEntryId` 当时只存在于预设半（`lib/agent.js` 的内部函数），宿主半看不见它。两半各留一份实现，正是 0.29.8 那次「改了三个、漏了两个」的原因 —— 这和 `dataRoots` / `safeDraftFile` 必须两半同构是同一个教训。
- **修法**：把 `newEntryId` 搬进 `lib/group-layer.js`（纯函数、零 IO，两半共用），`lib/agent.js` 改为 import；宿主 `lib/index.js` 的两处也改用它。宿主那处随机范围**比当初 CI 崩掉的那次更窄**（1000 对 10000），所以它其实是更容易撞的一档。
- **验证**：`tests/audit-p23.test.mjs` ⑥c 新增三项 —— ⑦c（固定 `Math.random` + 同毫秒批量加 5 条，断言 5 个不同 id）、⑦d（纯函数连发 20 个全不同）、⑦e（`newEntryId` 只有卡组层一份实现，且宿主半里不再有 `Date.now()+random`）。

### 生效方式

宿主半与预设半都改了：**重启 dsh 后生效**（客户端不涉及）。

## 0.30.0

**五维与 auto 条目的双源合并（第 1 步）**：读收成一条、写落到一处，卡里不再有第二个写点。

### 修复

- **现象**：同一份世界观在卡里存了两份 —— `data.extensions.cc_world`（工坊五维面板的数据源）与 `cc_patch_world` 生成的 `character_book` 条目（`extensions.cc_world_ref` 指向对应维度）。谁都能写，于是「在工坊里改了、对话里插入的还是旧的」反复出现（Issue #7）；0.29.5 补上「改条目时回写五维」与 `world-entry-drift` 漂移探针之后，**两份真值本身还在** —— 每多一条写路径就要再想一次「这次要不要回写」，从加载旧卡、导入 PNG/CHARX 到共享书回填都是潜在入口。
- **根因**：读点各读一份（面板与 canon 派生读 `cc_world`、运行时注入读条目），写点也各写一份（模型工具写 `cc_world` 再重建条目、面板直接改 `cc_world`、宿主 `cc_patchDraft` 也写 `cc_world`）。两边都「正确地」写自己那一份，分叉只是时间问题。
- **修法**：新增 `worldEntryOf` / `worldOfData` / `setWorldDim` / `leadingDecorators`（`lib/group-layer.js`，两半 import），把「这一维的正文存哪儿」收成一条规则：
  - **读**：该维有 `cc_world_ref` 承载条目 → 取条目正文（剥掉开头连续的 `@@` 装饰器行）；没有 → 回退 `extensions.cc_world`；条目正文为空（只有装饰器）时也回退，避免面板内容凭空消失。
  - **写**：有承载条目 → 改条目正文并**原样保留装饰器行**（`@@activate` / `@@depth 4` 不会被顺手吃掉）；没有 → 写 `cc_world`。本版仍是「双写一致」（改条目时同步刷新 `cc_world` 里的同维值），保证导出物、组体检与旧版插件看到同一份内容。
  - 读点改为派生：`canonFingerprint`、`deriveCanonDraft`（`lib/consistency.js`）、`assembleScope` 的 `world`（组内跨卡漂移检查）、客户端 `setDraftFromHost` 与预览快照。
  - 写点改为按落点：客户端五维面板（`setWorldPatch` 与「取消」回滚）、宿主 `cc_patchDraft` 的 `world` 字段。
  - 客户端是手写 bundle（不能 import 本仓模块），四个函数的同构实现逐字复制在 `lib/client.js`，由 `tests/world-single-source.test.mjs` 做**行为对照**（同一组输入两侧结果必须逐字相等），而不是文本比对。
- **两个关键回归**：① `canonFingerprint` 在「`cc_world` 存不存着」之间算出**同一个指纹** —— 第 2 步的保存自愈删掉 `cc_world` 时，不会让所有存量卡一次性变成 `canon-stale`；② 两份不一致时以**条目**为准（运行时真正注入的是它），指纹跟着条目走。

### 本版没做的（第 2、3 步）

- `cc_patch_world` 仍会写 `cc_world`；第 2 步才停写并在保存时自愈删除（只删「两份逐字一致」的维，不一致的保留给漂移检查，不猜谁对）。
- 删除 auto 条目现在仍会让该维正文消失；第 2 步改成「退回 `cc_world`」（转移，不是丢弃）。
- 导出副本尚未剔除 `cc_world`；第 3 步做，并保留存量兜底至少一个大版本。

### 验证

`tests/world-single-source.test.mjs`（30 项）：派生四态（条目 / `cc_world` / 混合 / 空正文兜底）、旧数据没有 `cc_world_ref` 时不误认、写入落点与装饰器保留、`leadingDecorators` 与 `stripDecorators` 互逆、canon 指纹与派生不看存储位置、客户端同构行为对照。

### 生效方式

宿主半（`lib/index.js` / `lib/group-layer.js` / `lib/consistency.js`）与客户端（`lib/client.js`）都改了：**重启 dsh + 刷新页面**。

## 0.29.8

**修条目 id 碰撞（0.29.7 发布时 CI 偶发失败查出的真 bug）。**

### 修复

- **现象**：`canon` 测试的 ⑲b 偶发失败（`changed: []`，重跑即过）；同一现象在用户侧对应「按 id 更新改到了另一条 / 单条目开关（`skipCoverage` 之类）看起来没生效」。
- **根因**：条目 id 三处都是 `Date.now() + Math.floor(Math.random()*10000)`，而五维重建会在**同一毫秒内连续生成 5 个** —— 同毫秒 + 同随机数就会撞（理论约 0.1%/次重建）。撞了之后 `find(x => x.id === id)` 命中列表里靠前的那一条，于是「改 A 变成改 B」。
- **修法**：新增 `newEntryId(entries)` —— 随机范围放大到 10 万 + 对卡内现有条目**循环去重**，极端情况退化为线性扫描（保证不返回已用值）；三处生成点（`cc_patch_world` 的五维条目与「时间锚定」条目、`cc_add_lorebook_entries`）统一改用它。
- **验证**：`tests/audit-p23.test.mjs` ⑦b 固定 `Math.random`（= 同一随机数）+ 连续添加 5 条，断言拿到 5 个不同 id —— 修复前会全部相同，是确定性红。

### 生效方式

只改预设半（`lib/agent.js`）：**重启 dsh 后生效**。

## 0.29.7

**修 `cc_patch_world` 重建只继承 keys（Issue #10）：`constant` / `priority` / `enabled` / 装饰器前缀被重置回默认。**

### 修复

- **现象**：把某维 auto 条目手工改成非常驻（例如把「力量体系」改成 `constant:false` + `@@depth 5`，因为它默认常驻、每轮都花钱），之后只改另一维触发一次重建 —— 返回里 `autoLoreKeysKept` 是对的（0.29.5 的 keys 继承生效），但同一时刻常驻条目数从 3 变 4、`constantTokens` 每轮多出约 400，那条条目又变回 `constant:true` + `@@activate`。反向同理：手工设成常驻的维度会被改回非常驻。
- **根因**：0.29.5 的重建只记了旧条目的 `keys`（`prevKeysByDim`），而 `constant` / `priority` 由 `push()` 调用处**硬编码**（`power` 永远常驻 + `@@activate`、其余永远非常驻，priority 也是固定值）—— 旧条目的其余字段一概不读。
- **修法**：重建前把每个维度的旧条目记成 `{ keys, constant, priority, enabled, decor }`（`prevFlagsByDim`，`decor` 用新增的 `leadingDecorators()` 取正文开头的连续 `@@` 行，与 `stripDecorators` 互逆）。重建时按 **`loreFlags` 显式覆盖 > 旧条目 > `DIM_DEFAULT`** 决定形态，正文仍用五维原文。`constant` 与装饰器强制对齐：常驻必须有 `@@activate`、非常驻必须去掉它（两者在 ST 里是两处独立判定，只改一处等于没改）。
- **新增 `loreFlags` 参数**：`{ power: { constant: false, priority: 7, enabled: true, decorator: "@@depth 5" } }` —— 显式覆盖优先于继承，模型/用户要主动改形态时不必先手改条目。
- **返回新增 `autoLoreFlagsKept` / `autoLoreFlagsKeptDims`**：报出本次继承了几条非默认形态，message 里也会说一句 —— 让「我为省 token 做的调整没被撤销」可核对。
- **说明**：重建仍会重新生成条目 `id`（这是既有行为，未改）。工具 description 里已写明「引用请用 name 或 `extensions.cc_world_ref`」。

### 测试

- `tests/world-lore-sync.test.mjs` 新增 ⑥ 组（9 条）：常驻改非常驻后重建仍非常驻、`priority` 继承、`@@depth 5` 装饰器保留、**常驻条目总数不增加**（带 1 条基线的强断言，对应实测的 3→4）、`loreFlags` 显式覆盖优先、手工设成常驻的维度重建后补上 `@@activate`、新卡首次生成仍走默认形态。

### 生效方式

只改预设半（`lib/agent.js`）：**重启 dsh 后生效**（客户端不用刷新）。

## 0.29.6

**审计里剩下的 P2 / P3 十二条（数据安全 → 并发一致性 → 正确性小修）。**

### 数据安全（P2）

- **分组 id 被「清洗」而不是拒绝**：`safeGroupId` 会把 `"a/b"` 清洗成 `"ab"` —— 于是外部传错的 id 会**静默读写别人的组**（`cc_patchBook` 改到 `ab.json`，`cc_exportBook` 导出的是别人那本书）；`""` / 全非法字符还会落成 `<dir>/.json` 隐藏文件。修法：新增 `strictGroupId`（`^[A-Za-z0-9_-]{1,64}$`，原样合法才放过），只用在**外部显式传入**的端点与工具入口（`cc_patchGroup` / `cc_patchBook` / `cc_promoteBook` / `cc_applyBook` / `cc_getBook` / `cc_exportBook` / `cc_deleteGroup` / `cc_setCardGroup` / `cc_getGroup` / `cc_groupCheck` / `cc_renderRelations` + 工具半的 `resolveGroupFor` 与三个共享书写入口）。`safeGroupId` 保持宽松清洗不变 —— 它还被 `normalizeGroup` 用来归一化读盘数据，改成拒绝会让 id 非法的存量文件「消失」。
- **共享世界书会为不存在的分组建孤儿书**：`cc_patchBook` / `cc_promoteBook` 在 `readBookRaw` 为空时直接 `newBookFor` —— 侧栏按分组列书，这本永远不出现，也不随任何分组删除而清理。修法：先 `readGroupRaw` 确认分组存在，否则 `not-found`（两半同规）。
- **库保存 / 载入 / 单条读取不补卡片形状**：`cc_saveToLibrary` 信任客户端传的 `draft`、`cc_loadFromLibrary` 把库文件原样塞进草稿 —— 缺 `character_book` / 类型错的畸形卡会一路把 `undefined` 带给工坊与工具。修法：三处都过 `normalizeCardShape`（只补缺失键、不校验、不改已有值，所以不影响「允许保存未完成草稿」的语义）。
- **JSON 导入没有任何上限**：PNG 15MB / CHARX 22MB 都有，只有 JSON 只受 Connection 的 48MB 请求体兜底。修法：8MB 字符上限 + 卡内世界书 200 条上限（新常量 `IMPORT_MAX_JSON_CHARS` / `IMPORT_MAX_ENTRIES`，与共享书的 `BOOK_MAX_ENTRIES` 分开算）。

### 并发一致性（P2）

- **分组 / 共享书的 rev 乐观锁是「读-改-写」**：端点拿读到的 `cur.rev` 比对，`writeGroup` 内部**再读一次盘** +1 —— 两次读之间有人写入时两个请求都能通过（乐观锁形同虚设，后写者覆盖前者）。修法：把 CAS 下沉到 `writeGroup(group, expectedRev)` / `writeBook(groupId, book, expectedBookRev)`，检查与写入基于**同一次**读盘，不符抛 `stale-rev`；两半同构改（宿主 `cc_patchGroup` / `cc_patchBook`、工具半 `cc_patch_relations` / `cc_patch_shared_book`）。顺带把工具半的 `writeGroup` / `writeBook` 也改成原子写（0.29.5 只改了宿主半）。
- **`cc_promoteBook` 中途失败留半成品**：先写书、再逐卡改，第 N 张卡失败时前面的卡已删条目、后面没删，而回包只给 `perCard[].error`。**执行顺序刻意不改**（反过来是「卡删了、书没有」= 真丢数据；现在是「书有 + 卡也有副本」= 重复插入，可清理）。修法：执行前把要改的卡全部 **预读一遍**（只读），读不到的记进 `preflightFailed` 并跳过；回包新增 `partial` 与 `retryHint`，明确告诉模型「书已更新、哪几张卡没改成功、怎么补」。

### 正确性 / 体验（P3）

- **折叠面板每帧都 `JSON.stringify` 整卡**：`foldPanel` 的 `body` 实参在调用前就算完了，默认全部收起却每次渲染（按键 / 4 秒轮询 emit）都序列化一遍。修法：`body` 支持传函数，**展开时才求值**（预览块与 CBS 块都改成惰性）。
- **`visibilitychange` 监听从不移除**：插件禁用 / 热替换后旧闭包仍会在页面隐藏时调 `flushLogsNow()`（指向已卸载的 store）。修法：收进 `ctx.effect` 并返回 `removeEventListener` 清理函数。
- **中文词表 `common.loreCount` 仍是 `{n} lore`**：同表的 `common.entries` 是「{n} 条」，同一个词表两套口径。修法：`common.loreCount` / `store.importedOk` / `store.loadedCard` 三处中文统一成「{n} 条世界书」（en 不变）。
- **`cc_patchDraft` 用 `String()` 强转**：客户端一旦传对象/数组，`"[object Object]"` 会被静默写进卡里（用户以为改名成功了）。修法：标量字段只在 `typeof === "string"` 时才写；数组字段过滤掉非字符串元素；`patch.world` 只收字符串值；世界书条目的 `keys` / `content` / `name` 同样按类型收。
- **PNG 块长度字段非法时静默 `break`**：截断/损坏的 PNG 最后报「未找到 ccv3/chara 块，请确认是否为 CCv3 PNG」—— 把「文件坏了」说成「格式不对」，用户会拿着同一张坏图反复重导。修法：抛 `PNG 块结构损坏（offset N）`；「只有签名没有块」的正常路径仍报「未找到」（`st-compat` ⑤d 的契约不变）。
- **`auditYubaguCard` 一段里只算第一个比较句**：`found.push(compare[0])` 让 count 少报。修法：`found.push(...compare)`（展示仍只取前 4 个，count 用完整条数）。

### 测试

- 新增 `tests/audit-p23.test.mjs`：宿主半真 dispatch（严格 id / 孤儿书 / CAS / 类型守卫 / 导入上限 / 库形状补齐）+ 工具半（共享书严格 id）+ 纯函数（PNG 块损坏、yubagu 计数）+ 源码守卫（惰性折叠、监听清理、两半 CAS 与 promote 的 partial 回执），30 条。
- 同步 `client-greetings` 的中文 lore 文案断言（3 处）。
- `ROADMAP` 第 6 节（P2/P3 清单）整节删除 —— 按家规「做完就删」。

### 生效方式

宿主半（`lib/index.js`：分组严格 id / 孤儿书 / CAS / 导入上限 / 库 normalize / patchDraft 类型守卫）、预设半（`lib/agent.js`：分组严格 id / 共享书 CAS 与预检 / 库 normalize / 原子写）、客户端（`lib/client.js`：惰性折叠、监听清理、中文文案）、兼容层（PNG 报错）都改了 —— **重启 dsh 后生效**，客户端部分再刷新一次页面。

## 0.29.5

**两个发布包合并成一个（0.29.4 与 0.29.5 一起发，0.29.4 从未单独发布）：五维 ↔ 世界书条目同步的三个 issue，加上全仓审计后的安全与一致性修复（2 个 P0 + 10 个 P1）。**

审计方式：宿主半 / 浏览器半分别只读复核 + 隔离 HOME 里跑实测脚本复现（下面标「实测」的都是真跑出来的，不是读代码猜的）；修完再跑 L3 真机 smoke 复核。

### 一、五维与世界书条目的同步（Issue #7 / #8 / #9）

三个 issue 都出在 `cc_patch_world` / `cc_update_lorebook_entry` 这一对上：五维（`extensions.cc_world`）与 auto 条目正文是两份**逐字重复**的数据，却只有一个方向能写。

- **#7 改完条目，工坊五维面板仍是旧内容**
  - **现象**：用 `cc_update_lorebook_entry` 改写一条 autoLorebook 生成的条目，工具回 `ok`、`changed:["keys","content"]`，`cc_get_card` 也能看到条目已是新版；但工坊「五维」面板与磁盘上的 `extensions.cc_world.<dim>` 还是旧文本（实测那张卡：条目 226→359 字，五维仍是 226 字）。用户侧表现就是「改了没生效」，反复改、反复改不动。
  - **根因**：五维与 auto 条目正文是两份**逐字重复**的数据，却只有「五维 → 条目」一个方向能写 —— `cc_patch_world` 写五维再生成条目，`cc_update_lorebook_entry` 只写 `character_book.entries`，而工坊面板只读 `extensions.cc_world`。任何「直接改条目」的操作都会造成双源漂移。
  - **修法**：条目带 `extensions.cc_world_ref` 时，正文变化后把「去掉开头 `@@` 装饰器行」的正文回写对应维度（`changed` 里出现 `extensions.cc_world.<dim>`，返回里带 `worldRef`）。手工条目没有 ref，不受影响、也不会凭空造出维度。另加兜底探针 `auditWorldEntryDrift()`（`lib/group-layer.js`，两半共用）：任何其他路径造成漂移，`cc_lint_lorebook` / `cc_validate` / 工坊「校验」都会报 `world-entry-drift`（warning，**不参与** `valid` 判定），不再静默。
  - **顺带收口**：`stripDecorators` 此前在 `lib/consistency.js` 与 `lib/compat/core.js` 各有一份逐字拷贝（注释里互相承认「同语义」），而这次回写要用到它 —— 提到 `lib/group-layer.js` 做成唯一实现，三处都 import，`tests/group-layer-guard.test.mjs` 钉住。
- **#8 五维被硬截断在 1000 字，且没有任何提示**
  - **现象**：`cc_patch_world` 对每一维 `slice(0,1000)`。一张带完整年表的长篇卡很容易写超，超出的结尾被**静默丢弃**；面板里显示的是截断后的文本，看起来「一切正常」，用户无法察觉。
  - **修法**：单维上限提到 4000 字（`WORLD_DIM_MAX`）。超限仍然截断 —— 但返回 `warnings` 里说清「哪一维、原长 → 新上限」，并给结构化 `worldTruncated`（`{dim:{from,to}}`），提示把细节挪进单独的条目。`cc_update_lorebook_entry` 的 content 上限行为不变（5000），但同样在截断时返回 `contentTruncated`。
  - **附带**（同一 issue 的建议 3）：重建自动条目时按 `extensions.cc_world_ref`（旧数据按条目名反查维度）记住原 keys 并**沿用**，不再把手改过的实体触发词重置回维度名；显式传 `loreKeys` 时新词优先，旧词与维度名仍作兜底。返回新增 `autoLoreKeysKept`，message 里一句话说明「有几条沿用了原先的触发词」。此前这里只给一条「手工触发词会丢」的 warning（0.6.0 的 R4 记录），现在是不丢。
- **#9 `autoLoreAdded` 回的是卡内存量，不是本次新增**
  - **现象**：`cc_patch_world({..., autoLorebook:false})` 仍返回 `autoLoreAdded: 5`，看起来参数被忽略；实际条目一条没动。对调用方（尤其是 LLM）来说，「新增 5 条」会被解读成「生成了 5 条脏条目」，从而做出错误判断。
  - **根因**：统计口径写成「卡内 auto 条目总数」，与「本次新增」混用；显式 `false` 时 `autoLoreSkipped` / `autoLoreSkipReason` 也仍是 false / null，模型分不清「共享书覆盖跳过」与「调用方显式关闭」。
  - **修法**：`autoLoreAdded` = 本次真正新增条数；新增 `autoLoreTotal` = patch 后卡内 auto 条目总数；`autoLoreSkipped` / `autoLoreSkipReason` 现在明确区分 `caller-disabled`（显式 false）与 `shared-book-covers-dims`（不传时被共享书覆盖）。message 同步改口（显式 false 时写「按调用方要求没有生成卡内条目」）。

### 二、审计后的安全与一致性修复

#### 安全（P0）

- **库条目 id 可以穿越出 `cc-library/`（两半）**。`readLibraryRaw` / `deleteLibraryEntry` / `renameLibraryEntry` 都只做 `String(id)` 就拼文件名，`id:"../cc-drafts/<别的会话>"` 能**读到甚至删掉另一把草稿槽**（实测：读到了别的会话的卡、删掉了它的草稿文件）。id 是**模型生成的工具参数** —— 卡内文本、粘贴内容都可能诱导它这么传，不是「用户自己手滑」。修法：`safeLibraryId()` 白名单（`^[A-Za-z0-9_-]{1,64}$`，与库自己生成的形态一致）放在两半所有拼路径的入口，**拒绝而不是清洗**（清洗会撞名：`a/b` 与 `ab` 会落同一个文件）。
- **删除库卡 / 删除分组在拿不到确认框时直接执行**。两处写成 `if(window.confirm){ … }` —— 内嵌 webview / 受限 iframe 里没有 `window.confirm`（客户端自己已承认会被拦），确认块整块跳过，删卡还会连带 `clearDraft(true)` 把草稿一起清掉。与仓库硬规则「拿不到确认框一律不动数据」正相反。修法：抽出 `confirmDestructive(messageKey, t)`（与 `confirmClear` 同一判定），三处破坏性动作共用；拿不到确认框就中止并提示。

#### 一致性（P1）

- **改名会被后续保存静默回滚**（实测）：`cc_rename_in_library` 改了库里的 `meta.name` 与库副本的 `data.name`，但**当前草稿**的 `data.name` 没动 → 下一次 `cc_save_to_library` 用草稿里的旧名覆盖回去，而返回仍是 `updated`（`syncedDraftName` 却一直报 `true`）。修法：来源 id 匹配时同步当前草稿的名字；`syncedDraftName` 改为「真的同步了才 true」。
- **库工具对不存在的 id 抛原始 `ENOENT`**（实测）：4 个工具把 fs 异常原样抛给模型，错误串里带 `<本机路径>\…`，且与「其他工具回 `{ok:false}`」的契约不一致。修法：统一 `libraryFailure()` → `{ok:false, code:"invalid-id"|"not-found"|"bad-file", error}`，不带路径。
- **`cc_load_from_library` 覆盖当前草稿时不备份**：宿主侧载入一直有 `backupDraftSync`，工具侧直接 `setDraft` —— 模型一句「载入 X 卡」就把工坊里未保存的内容整份盖掉且没地方捞。修法：工具半补一份**与宿主同构**的备份（`cc-drafts/backups/<槽>-<毫秒>.json`，留 20 份，空壳/同内容不备），返回里给 `previousBackup`。
- **模型删来源卡后草稿仍挂着**（实测）：再保存得到 `created` 新 id，用户以为删掉了、下次又「复活」一张。修法：删来源卡时返回 `draftDetached:true` 并明说「草稿还在、之后保存会新建一张」，让模型去引导用户点清空（**不**替用户删草稿）。
- **体检报告 key 恒为 `id#0`**：客户端 `reportKey` 用 `draftStatus.rev`，而宿主 `draftStatusFor` 从不返回 `rev` → 模型用 `cc_*` 改完草稿后旧结论**不作废**，总览继续显示改之前的「必须修」。修法：宿主补 `rev: draftRevOnDisk(key)`（N4 保证同内容不涨 rev，不会因轮询抖动）。
- **validate 结论会错标到切过去的新卡**：请求期间不锁 key，响应到达时取当前 key —— A 的 errors/warnings 被记成 B 的，而 B 的自动体检看到 key 已匹配就跳过。修法：发请求前记 `reqKey`，响应时不一致就丢弃（只收尾 busy）。
- **`pullDraft` 的过期判定漏 null 分支**：`if(cur && cur !== key)` —— 切到新会话页（`currentSessionId=null`）时放行，把旧会话的草稿画进新会话页。修法：`if(cur !== key) return`。
- **`saveCurrentToLibrary` 没有只读守卫**：LLM 锁着时点「保存当前」会把半成品存进库并把 `currentLibraryId` 指过去（之后 `cc_validate` 自动落库覆盖同一张）。修法：入口过 `isReadOnly()` + 按钮按 `readOnly` 禁用。

#### 安全 / IO 加固（P1）

- **诊断日志的下载内容带本机绝对路径**：`"# 文件: " + logFilePath()` —— 这个端点就是为了让用户把日志贴给作者，一贴就泄露用户名与目录。修法：头部只写文件名，完整路径留在返回字段（客户端显示用）。
- **CHARX 解压无输出上限（zip 炸弹）**：只限输入 22MB，`zlibInflateSync` 没有 `maxOutputLength`；1MB 全零可解出约 1000:1，GB 级输出会让整个 dsh 进程 OOM。修法：单条目 32MB / 总量 64MB 上限，超限回「疑似压缩炸弹」，正常 CHARX 不受影响（实测 33MB 条目被拒、16KB 正常解析）。
- **所有落盘直接覆盖（草稿 / 库卡 / 分组 / 共享书）**：写盘中途失败留下半截 JSON，读盘侧 `catch{}` 静默跳过 → 「卡从侧栏消失」且没有 `.bak`。修法：两半各加 `writeFileAtomicSync` / `writeFileAtomic`（`.tmp` + rename），草稿与库卡、分组、共享书的写入全部改走它。

### 测试

- 新增 `tests/world-lore-sync.test.mjs`（三个 issue：回写与漂移探针、4000 上限与截断回执、keys 保留与 loreKeys 优先级、New / Total / Skip 三种口径）；
- 新增 `tests/library-id.test.mjs`（P0 穿越 + 删除确认 + 改名回滚 + not-found 契约 + 载入备份 + 删来源卡提示）、`tests/client-state.test.mjs`（draftStatus.rev / validate 竞态 / 只读保存）、`tests/io-safety.test.mjs`（zip 炸弹 / 日志路径 / 原子写）；
- 新增 `tests/test-registry.test.mjs`：**守卫 `npm test` 手写清单** —— 合并前新增 `world-lore-sync.test.mjs` 时忘了登记，那个回归一次都没在 `npm test`/CI 里跑过（文档却说「全绿」）。现在「磁盘有、清单没有」直接红灯，反向也守。
- 既有断言按新契约更新：`tools-contract` ⑨m（重建**保留**触发词）、`shared-book` ⑬h（显式 false → `autoLoreSkipped:true` / `caller-disabled`）、`group-layer-guard` 的 LAYER_ONLY、`cc-detection` 的过期响应守卫（并显式排除旧写法）。
- **L3 真机 smoke 也扩了审计面**（`scripts/e2e-smoke.mjs`，跑在隔离实例上）：日志导出表头不含本机绝对路径、`cc_getDraft` 的 `draftStatus.rev` 是数字、三个库端点拒绝 `../` 穿越 id（200 + 失败帧）、草稿与角色库目录无 `.tmp` 残留、正常 id 载入仍成功且回包里带 `backup` 回执、`cc-drafts/backups` 真的有备份。实测 0 失败。

### 生效方式

宿主半（`lib/index.js`：validate / 库 id / 原子写 / 日志 / draftStatus）、预设半（`lib/agent.js`：五个世界书相关工具 / 库 id / 备份 / 改名同步 / 失败契约）、客户端（`lib/client.js`：确认兜底、报告 key、只读保存、过期响应、体检归类）、卡组层与一致性层（两半共用）都改了 —— **重启 dsh 后生效**，客户端部分再刷新一次页面。

## 0.29.3

**修 `cc_promptSession` 的契约漂移：调 `sessionController.prompt` 时缺必填的 `mode`。**

### 修复

- **现象**：工坊「让模型修」把体检项 / 用户诉求发进会话时，请求是 `sessionController.prompt({ sessionId, content, requestId })`，不含 `mode`。当前的 `SessionPromptRequest` 把 `mode`（`'queue' | 'steer'`）列为必填。
- **根因**：`mode` 是 `session/prompt` 走 Remote 边界时校验的字段；插件是在宿主内部直接调服务方法、不过 typert 边界校验，缺省恰好落到实现里的 `else agent.followup(message)`，所以一直「能用但没人发现」。同一份缺 `mode` 的请求走 `/api/session/prompt` 会被 `gateway/input-invalid`（`wire field "request" failed boundary validation`）拒掉。
- **修法**：显式传 `mode: "queue"` —— 与「用户在输入框打字」同语义（跟进新一轮，不打断正在跑的步骤），行为零变化；`tests/prompt-session.test.mjs` 新增 ②d 钉住该字段，避免再次靠巧合能跑。
- **验证**：在 `0.2.3-alpha.4` 上用独立空白会话实测两条通路 —— Remote 缺 `mode` 被拒；插件端点补前 `accepted:true` 且事件里 `source.kind="user"`、`rpcId` 为插件生成的 id、模型正常回复；补后同参数行为不变。

### 兼容矩阵

- `dsh.compatibility.dshReleases` 补 `0.2.3-alpha.4`（桌面版当前版本）：隔离实测通过 —— 三个客户端挂载点 `active`、L2 组合与 rc.1 快照逐字节一致（仅 `dshVersion` / `generatedAt` 不同）、L3 全链路 29 项 0 失败、`agentPresets/list` 返回 `cc` 无 `broken`、预设用到的 28 个包名（含 `/tools` 子入口）在 asar 里全部可解析。
- 升级影响：读 `v0.2.3-alpha.3` 段共 24 条破坏性条目，逐条对插件表面求交集 **0 命中**（会话数据迁包 / Remote 命名空间改名 / CUA / 桌面渠道等都不在插件表面内）。

### 生效方式

只改宿主半：**重启 dsh 后生效**（刷新页面不影响这条链路）。版本声明与文档改动无需重启。

## 0.29.2

**补上 `engines.dsh`：之前只有 `dsh.compatibility`，运行时其实没声明兼容。**

### 修复

- **现象**：`package.json` 里只有 `dsh.compatibility.dsh` / `dshReleases`，没有 `engines.dsh`。这两处语义不同 —— `dsh.compatibility` 是商城与文档用的元数据，dsh 运行时**一个字节都不读**；`@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility()` 只认 `engines.dsh`（存在时 `peerDependencies` 也被忽略），没有它就没有任何版本要求，任何 dsh 版本都会放行。
- **根因**：0.26.0 抬下限时只改了 `dsh.compatibility.dsh`，把 `engines` 当成「Node 版本专用」漏掉了 dsh 那一项；此后每次审计都只核对 `dshReleases`，没人回头看运行时字段。
- **修法**：`engines.dsh` 写 `^0.2.2-rc.1` —— 与 `dsh.compatibility.dsh` 的 `>=0.2.2-rc.1` 锚定同一个下界，且 `^` 同时排除 `0.3.0`（`>=` 会放行整个 0.3 线，而 0.3 的破坏面还没审计过）。预发布参与匹配，`^0.2.2-rc.1` 接受 `0.2.2-rc.1` … `0.2.3-alpha.3`、拒绝 `0.2.2-alpha.*` 与 `0.3.0`。
- **守卫**：`tests/preset-install.test.mjs` 第 8 节新增三条 —— `engines.dsh` 存在且是字符串、不是 `workspace:` 范围（那种范围恒不满足 = 装不上）、与 `dsh.compatibility.dsh` 的下界一致（两处漂移 = 声明与运行时打架）。

### 生效方式

**只改 manifest：重启 dsh 后由插件管理器重新读取**（已安装的插件在下次组合时按新范围判定；当前版本 `0.2.3-alpha.3` 在范围内，不会被拒）。

## 0.29.1

**兼容矩阵补 dsh 0.2.3-alpha.3（桌面版当前版本）：实测通过，运行时代码零改动。**

### 说明

- 升级影响分析：索引里没有 `v0.2.3-alpha.3` 段，按「离开的版本」读 `v0.2.3-alpha.2` 段，共 31 条破坏性条目；逐条对插件表面求交集只命中两条 —— 工具执行器改根注册表（`ctx.tools.register(def)` 单参签名保留，移除的是 `register(tool,{when})` 的 `when` 与根注册表读取）与客户端 React 19（插件只用 `createElement` + 带初始值的 `useRef`，不用 `ReactDOM.render` / `findDOMNode` / 默认 props），均通过。
- 隔离实测：三个客户端挂载点 `active`；L2 组合 dump 顶层 23 行 + 组内 9 行，与 rc.1 快照逐字节一致；L3 全链路 29 项 0 失败；`POST /api/agentPresets/list` 返回 `cc` 且无 `broken`；预设用到的 28 个内置包名（含两个 `/tools` 子入口）在 asar fs 上全部可解析；`npm test` 全绿。
- 声明只加 `0.2.3-alpha.3`；`engines.dsh` 保持 `>=0.2.2-rc.1`，L2 fixture 仍由 rc.1 生成（锚定下限，不随实测版本漂）。

### 生效方式

纯声明与文档改动，无需重启 dsh、无需刷新页面。

## 0.29.0

> ⚠️ **本功能已在 0.42.0 整块移除**（DeepSeek 新模型已很少有这类腔调）。下面保留的是当初的发布记录，
> 仅作历史参考；当前仓库里已没有 `lib/yubagu.js`、`cc_yubaguScripts` 端点与那条设置项。

**DeepSeek 专项优化（默认关）：插件详情页给 ST 侧参数建议 + 一键导出 ST 正则脚本。**

### 新增

- **设置面板新增「DeepSeek 专项优化」块**（`plugins.bundle.config`，默认关）：打开后显示 ST 侧的三条参数建议（关「显示思考」、temperature 1.3–1.5、文风约束只放一处），并提供「⬇ 导出 ST 正则脚本」。关着时设置页与导出弹层与 0.28.x 完全一致。设置值仍存 `localStorage:dsh-cc-studio-settings`（新键 `deepseekTuning`），升级不丢。
- **制卡期体检（默认关，跟着开关走）**：工坊点「校验」时，报告里多出一组「文风（DeepSeek）」，扫 `first_mes` / `alternate_greetings[]` / `group_only_greetings[]` / `mes_example` 里写死的鱼八股（自我标记、比较句式），每条带样本并可一键「✨ 让模型改」。只报 warning、不阻塞导出；**不扫** `description` / `scenario`（设定文档误报高），**必扫** `mes_example`（示例是模仿源，与「未结案钩子」的取舍相反）。开关关着时宿主**不加载** `lib/yubagu.js`（`case "validate"` 里 `await import`）。
- **可整块删除**：本功能全部落在 `lib/yubagu.js` 一个文件 + 两个接线点上，全仓库用 `DEEPSEEK-TUNING` 标记；文件头写明「安全删除」清单（7 步，含让用户去 ST 删那三条正则），`tests/yubagu.test.mjs` ⑥a-⑥e 钉住「清单没漏、标记还在」。模型哪天自己不长这个毛病，按清单删干净即可。
- **`lib/yubagu.js`（新）**：3 条 ST 正则脚本的唯一真源 —— 自指标记（整句）、比较句式、自指点评。字段名与 `placement` 枚举（`2 = AI 输出`）对 SillyTavern 1.19.0 的 `public/scripts/extensions/regex/engine.js` 核对过。规则一律整行匹配（`^…$`），理由是清单里的 `xx` 占位与单字词（稳 / 很平 / 我跟）无法判定，按包含匹配会误伤正常描写。
- **宿主端点 `cc_yubaguScripts`**：返回与 `cc_exportJson` / `cc_logDump` 同形的 `{content, filename, mime, count}`，客户端直接走 `downloadTextExport` 下载。客户端**不内联**这份词表（手写 bundle 不能 import 本仓模块），测试 `tests/yubagu.test.mjs` ④i 钉住这一点。
- **导出弹层**：开关打开时多一块「DeepSeek 正则脚本」。导出的脚本已预设 `markdownOnly: true` + `promptOnly: true`（ST 界面里 `Alter Chat Display` / `Alter Outgoing Prompt` 两个勾都勾上）：只清理显示与提示，聊天记录保留原文 —— 若两者都为 false，ST 会在写入历史前就地替换，原文永久丢失。

### 说明

- 核对结论（写进 `docs/deepseek-yubagu-tuning.md`）：ST 1.19.0 **会**透传 `reasoning_effort`，但只在 `show_thoughts` 开启时；关闭时 ST 显式发 `thinking: { type: "disabled" }`，此时 `temperature` 才生效。ST 无法表达 DeepSeek 的 `none`（`min` / `low` 都映射成 `low`），所以「只把 effort 调低、不关显示思考」没有效果。
- 这个开关**只做提示与导出**：不写卡、不改导出产物、也不影响模型（校验里那组只是 warning）。它读不到宿主/预设半，所以不能宣称「开了就不出现鱼八股」。
- **缓存与费用**：导出物刻意规避三种会打掉 DeepSeek 前缀缓存（命中/未命中价差 50 倍）的写法 —— 替换串无随机/时间宏、不设 `maxDepth`、替换幂等；`tests/yubagu.test.mjs` ③e-③g 钉住。推算与自测方法见 `docs/deepseek-yubagu-tuning.md` §2.4。

### 测试

- 新增 `tests/yubagu.test.mjs`（44 条）：脚本形状 / 正则可解析 / 命中与不误伤 / 幂等与「无随机宏、无 maxDepth」（缓存友好）/ JSON 可解析与深拷贝 / 制卡期体检的范围与不误报 / 宿主按开关动态加载 / 删除清单与标记守卫 / 双语键 / 未内联词表 / 已挂进 `npm test`。
- L3 smoke 新增两条：`cc_yubaguScripts` 回 3 条安全档位脚本；`validate` 关着时报告里没有 `yubagu`、打开时多 1 条 warning 且 `valid` 不变。

### 生效方式

**宿主 + 客户端都改了：重启 `dsh web` 并刷新页面**（只验证界面可先刷新页面，但新端点要宿主重启后才存在）。

## 0.28.2

**设置面板搬到插件详情页；详情页改用一张简洁特性图。**

### 变更

- **设置入口搬家**：原来注册在 `settings.section` 的「角色卡工坊」页（诊断日志等级 / 草稿轮询 / 自动校验 / 导入自动保存 / LLM 创作保护）改挂 `plugins.bundle.config`，key 为包名 —— 插件详情页在描述与行之间渲染它，「设置」导航里不再单列一页。设置值仍存 `localStorage`，升级不丢。
- **详情页更简洁**：`locale/zh.json` / `locale/en.json` 增加 `meta.detail`，指向 `docs/DETAIL.zh.md` / `docs/DETAIL.md`（各一行特性图 + 替代文本）；`package.json` 的 `files` 补 `docs`。插件详情页不再回退整份 README。

### 生效方式

**客户端与 locale 改了：重启 dsh + 刷新页面**（只改客户端时可只刷新页面；locale 与 detail 文档由插件管理器读取，重启后最稳）。

## 0.28.1

**兼容矩阵补 dsh 0.2.3-alpha.2（桌面版当前版本）：实测通过，运行时代码零改动。**

### 说明

- 升级影响分析：`0.2.2-rc.3 → 0.2.3-alpha.2` 之间共 42 条破坏性条目，逐条对插件表面求交集后只命中两条 —— alpha.1 抬高的 Node 下限（24.22.3 / 26.13.1）与 rc.3 起生效的 Loader/YAML 校验；前者由桌面版内置 Node 恰好满足，后者在 rc.3 审计中已通过。
- 隔离实测：运行时三个客户端挂载点（`conversation.input.dock` / `shell.overlay` / `settings.section`）均为 `active`；L2 组合 dump 顶层 23 行 + 组内 9 行，与 rc.1 快照逐字节一致；L3 全链路（启动 / token / boot / 客户端资源与 rev 契约 / RPC / 草稿 / 导出 / 日志 / 落库 / `originFingerprint`）0 失败。
- 声明只加 `0.2.3-alpha.2`；`engines.dsh` 保持 `>=0.2.2-rc.1`，L2 fixture 仍由 rc.1 生成（锚定下限，不随实测版本漂）。未测版本（`0.2.2-rc.4` / `rc.5`）不进矩阵。

### 生效方式

纯声明与文档改动，无需重启 dsh、无需刷新页面。

## 0.28.0

**新增诊断日志：出问题能留证据，日志可导出、可直接反馈。**

### 新增

- **等级可调**：设置页 → 诊断日志 → `关闭 / 仅错误 / 警告 + 错误 / 信息（默认）/ 调试`。等级同时写客户端 `localStorage` 与宿主 `<DSH_HOME>/cc-logs/settings.json`，两半同一套值。
- **记什么**：每次 RPC 的端点 / 成败 / 错误码 / 耗时（成功记 debug、失败记 warn 或 error —— 所以默认等级下只有「出错」和关键动作会落盘）；草稿同步（会话槽前 8 位、rev、是否有变化）、切会话、载入 / 保存 / 删除库卡（id 前 8 位、条数、`originCleared`）、清空草稿、日志等级变更。
- **不记什么**：**卡名、卡内正文、问候语、世界书内容一律不进日志** —— 脱敏只接受一层标量，长字符串截断到 160 字符并标出原始长度，id 只记前 8 位。所以日志可以直接贴给作者。
- **落盘与滚动**：`<DSH_HOME>/cc-logs/cc-studio.log`；超过 512KB 滚成 `.1`（只留一份旧档），内存里另留最近 800 条。任何 IO 失败都被吞掉 —— 日志不能成为新的故障源。
- **一键反馈**：设置页「⬇ 导出日志」先把客户端队列 flush 给宿主，再让宿主拼一份带版本 / 平台 / 时间头的 `.log` 直接下载；页面隐藏时也会自动 flush（关窗口前那几条往往正是线索）。

### 说明

- 新增 `lib/log.js`（纯函数：等级判定 / 脱敏 / 行格式化 / 滚动判定 / 设置解析）与 `tests/log.test.mjs`（两半等级表逐字一致、脱敏、行格式、接线、隐私守卫）。
- 宿主新增 4 个端点：`cc_log`（客户端上报）、`cc_setLogLevel`、`cc_getLogLevel`、`cc_logDump`；RPC 埋点包在路由层，`cc_log` 自身不记（避免「上报日志」制造日志）。
- 「导出日志」复用已有 `downloadTextExport`，与导出 JSON / 世界书同一条下载路径。

### 生效方式

**宿主与客户端都改了：重启 dsh + 刷新页面。**

## 0.27.3

**通信失败不再静默：失联时界面直接说明，并给孤儿草稿一个出口。**

### 修复

- **「删不净 / 存不上」的真正形态**（用户第三次反馈）：本机实测 `~/.dsh/cc-drafts` 与 `cc-library` 自 11-17 16:32 起**零写入**，而用户界面里那张卡在整台机器上根本不存在（`.dsh` 全目录 UTF-8/UTF-16 都搜不到）—— 界面显示的全是浏览器内存态。也就是说客户端的 RPC 一直在失败，而插件把失败**静默**掉了：库拉不到就显示「还没有已存角色」、写草稿失败界面照常、删除失败只有底部一行小字。
- 修法 ①：`rpc()` 区分「端点回 ok:false」（连得上，这次不行）与「传输失败」（HTTP 非 2xx / 非信封 / 网络异常），后者写进 `store.rpcError`；工坊顶部红色横幅显示端点、错误码与「重试连接」，连上后自动消失。
- 修法 ②：`refreshLibrary` 区分 `libraryLoaded`。读不到角色库时左栏说「读不到角色库，请刷新页面 / 重启 dsh」，**不再冒充空库**（那句话会让用户以为自己把卡删光了）。
- 修法 ③：孤儿草稿（角色库已加载且为空 + 草稿没有来源卡 + 草稿有内容）给一条提示，带「清空草稿」按钮 —— 删除库卡不会删草稿本身，以前这个状态只能靠用户自己猜到点「清空」。
- 修法 ④：`pullDraft` 把「来源 id 不在库里」当成孤儿来源（`currentLibraryId=null`），避免动作栏「删除」拿着一个不存在的 id、点下去必然失败。

### 说明

- 新增 `tests/host-link.test.mjs`：传输失败可见 / 恢复后自动清 / 读不到≠空库 / 孤儿来源 / 重试真的重拉 / 横幅真的渲染。
- 这一版**只改客户端半**：刷新页面即可（横幅本身就是给你确认「有没有连上」用的）。

### 生效方式

**只改客户端半：刷新页面。**

## 0.27.2

**修「最后一张卡删不净」：删除库卡时草稿必须真的清掉（必要时穿过创作锁）。**

### 修复

- 现象（用户截图）：把角色库里的卡删到只剩最后一张并删掉它 → 左侧「已存角色 0」，但工坊中间还挂着刚删的那张（名字都还在），动作栏「删除」因为 `currentLibraryId` 已清而 disabled —— 看起来就是「怎么都删不干净」，只能自己去点「清空」。
- 根因（两条叠加）：① 0.25.1 的清空是「`isReadOnly()` 时只给提示、不硬清」；而 CC 模式里模型每写一次草稿就自动上锁（30 分钟 TTL），删除时几乎总是只读 → `clearDraft()` 直接 return：内存没清、也没有落盘（盘上草稿的 rev 一个都没涨）。② 即使内存清了，那条「清空 → 80ms 后 `pushDraftToHost`」的写盘同样会被 `isReadOnly()` 拦下，于是 4 秒轮询把盘上那张旧卡又画回界面，而来源 id 已经没了 —— 界面与宿主彻底脱节。
- 修法：删除的是「当前载入的卡」**或**宿主回报 `originCleared`（被删的正是草稿的来源卡）时，无条件 `clearDraft(true)`：
  - 强制清内存 + 强制落盘空卡（新增 `pushDraftToHost(force)` → `cc_setDraft` 带 `force:true` 穿过创作锁，否则宿主拒绝、盘上仍是旧卡）；
  - 一并撤掉只读预览与锁状态（卡都删了不该还挂着预览横幅）；
  - 判定不再只信内存的 `currentLibraryId`：刷新页面或只读预览时它是 null，宿主的 `originCleared` 才是可靠信号。
- `store.deletedLocked`（「已删除；当前草稿仍受创作锁保护，释放锁后可清空」）这条「只提示、不解决」的文案随之删除。

### 说明

- 删除是最难挽回的动作，所以按钮侧本来就有二次确认：用户点「确定」= 明确放弃这张卡。宿主覆盖前还会 `backupDraftSync` 留一份备份。
- `tests/delete-current-card.test.mjs` 重写：普通删除 / 创作锁 active / 内存 `currentLibraryId` 没对齐（刷新后）三条路径都断言「内存清空 + 空卡真的落盘 + 带 force:true + 只读状态解除」。把修法退回旧行为时其中 4 条会红。

### 生效方式

**只改客户端半：刷新页面。**

## 0.27.1

**修「重复导入到 SillyTavern 出现两张同名卡」。**

### 修复

- 现象：导入一张卡 → 在 ST 里删除角色 → 删除世界书时 ST 报 `Failed to read image: data/default-user/characters/<角色名>.png ... ENOENT`（它用 fallback 图把同名 PNG 又写了回来）→ 再从插件导入，ST 里出现两张同名卡。
- 根因：ST 的 `POST /api/characters/import` 在不传 `preserved_name` 时用 `getPngName()` 按「文件是否存在」加后缀（`<角色名>1.png`）；插件一直走「另存」路径（有意不覆盖）。当 ST 侧删除角色没清干净、又被 fallback 重建了同名 PNG 时，第二次导入就变成两张同名卡。
- 修法：导入前先 `POST /api/characters/all` 查同名卡。导出区块新增「覆盖 ST 里的同名角色卡（只保留一张）」开关，**默认关**（保持不覆盖用户已有卡）；勾选时把 ST 实际 `avatar` 作为 `preserved_name` 传过去，ST 直接覆盖那一张（底图是本次上传的 PNG，不会再 fallback、不会多一张）。未勾选时返回 `card.existing` 与 `st-card-exists` 警告，界面明确说「已另存为 <角色名>1.png」。
- 生效方式：重启 dsh + 刷新页面。

### 说明

- 插件无法替 ST 清理「删角色后 fallback 重建同名 PNG」的残留，但可以不再静默制造第二张同名卡：查重 → 告知实际文件名 → 需要时显式覆盖。
- 覆盖是破坏性动作，所以默认关；词表文案与 footnote 都写明「只保留一张」。

## 0.27.0

**RPC 传输迁到官方 `/api` 共享通道的 exact Fetch route（架构变更，对外行为不变）。**

### 变更

- 宿主不再用 `ctx.webServer.register({kind:"prefix"})` 自建 `/dsh-cc-studio-rpc`：改为 `ctx.connection.fetch.register({ path:"/api/cc-studio", methods:["POST"], requestBody:"buffered", fetch })`。Host/Origin 围栏、会话 cookie 认证、请求体读取与 `maxRequestBodyBytes` 上限由 Connection 托管；删掉自维护的 `readBoundedBody` / `sendEnvelope` / `requestRejection` / 48MB 上限（约 150 行）。
- 客户端 `rpc()` 从 `ctx.connection.rpc.call(...)` 换成同源 `fetch("/api/cc-studio")`；返回值仍是 result 对象，40+ 调用点零改动。客户端不再依赖 `connection` 服务（`inject` 只剩 `slots` / `locale`）。
- 线协议保持 client-connection 的信封（`client-request` / `server-response` + `rpcId`）；URL 不再编码 endpoint（它进信封）。官方语义带来的三处差异：非 POST 由 Connection 回 404（原 405）、超限回 413（原插件自管 48MB 上限）、401/403 由 Connection 统一回（原 `requestRejection`）。
- 测试：`rpc-channel` 改为直接调用 `route.fetch`（围栏 / 405 / 413 / 路径穿越交给官方契约，不再由插件测试）；其余 17 个客户端/宿主测试改用 `tests/harness.mjs` 新增的 `installClientRpc()`（全局 fetch 打桩）；L3 e2e 的 RPC URL 同步。

### 为什么现在做

- 调查结论：官方源码里 `connection.rpc.handle()` **零消费方**（`packages/` 与 `apps/` 中 13 处实际使用全是 `fetch.register`），`/api` 的 interceptor 又被 `typertGateway` 独占 —— 等它修等于等一条没人走的通道。
- 官方架构笔记明确把「各 owner 在 `/api` 上注册 exact Fetch route」当作插件端点的正规入口；`plugin-manager` / `plugin-market` / `file-upload` / `session-log-export` / `deliverables` / `liveshare` 等都在用。
- 迁移面固定（宿主 1 处注册 + 客户端 1 个函数 + 测试），端点越多自维护协议的税越重，所以趁现在改。若将来 `rpc.handle` 真修好，只需换注册调用与 channel 名 —— 信封与客户端零改动。

### 生效方式

- 重启 dsh + 刷新页面（宿主与客户端同时换）。旧版客户端 + 新版宿主（或反过来）在这个版本上不互通：URL 变了。

## 0.26.1

**兼容矩阵补 dsh `0.2.2-rc.3`（桌面版当前版本）：实测通过，无需改运行时代码。**

### 说明

- 用本机 Desktop `0.2.2-rc.3` 做隔离实测：L2 `--dump-config` 组合成功（顶层 23 行 + 组内 9 行，与 rc.1 快照逐行一致）；L3 全链路通过（启动 / token 换 cookie / boot 清单 / 客户端资源与 rev 契约 / RPC / 草稿写入 / 导出 / 落库 / `originFingerprint`）。
- 另在 rc.3 的安装树里逐个解析 CC 预设用到的包名（28 个，含 `@deepseek-ai/dsh-plugin-manager/tools` / `dsh-plugin-market/tools` 子入口）—— 全部可解析，即 `mountPreset → auditRows` 不会把「CC 模式」判成 broken。
- rc.3 的 `standard` 相对 rc.1 多出 `tool-office`、`tool-subagent-control.interrupt:false` 与 `skill-filesystem.customSkillDirs`。三个都**不加**：`customSkillDirs` 依赖 rc.3 才注入的 `baseUrl`，加上会让下限 rc.1 的组合失败；它们属能力差异，不是漏抄。
- 组合快照仍由 rc.1 生成（锚定下限），rc.3 只作为实测版本进 `dshReleases`。

### 生效方式

- 只改声明与文档，重启 dsh 即可（运行时代码零改动）。

## 0.26.0

**兼容下限抬到 dsh `0.2.2-rc.1`（重要更新，破坏性）：清掉为兼容 0.2.0 / 0.2.1 留的声明层技术债。**

> ⚠️ **重要更新**：0.26.0 起不再支持 dsh `0.2.0` / `0.2.1` 整条线。仍停在这两个版本的安装请先把 dsh 升到 `0.2.2-rc.1` 或更高，再升级本插件；否则预设里的子代理「指定模型」入口会静默消失。

### 变更

- `dsh.compatibility.dsh` → `>=0.2.2-rc.1`；`dshReleases` 只留 `0.2.2-rc.1`（下限）与 `0.2.2-rc.2`。0.2.0 / 0.2.1 整条线不再声明、不再进矩阵（README 的「未实测 / 已弃用」白名单保留它们，便于回溯）。
- 预设删掉 `tool-subagent` 的 `modelSelectionSettings: true` 旧键：0.2.2-rc.1 起该配置只有 `modelSelection` + `modelDiscovery`，旧键在 0.2.2+ 上只是被忽略的未知键 —— 留着会让「这里还有兼容分支」的误读一直存在。只写新键在 0.2.1 及更早会静默失去子代理「指定模型」入口，这正是必须同时抬下限的原因。
- 预设补回 `tool-schedule` 与 `tool-plugin-market`（后者 `disabled: true`）：它们在 rc.1 的内置 `standard` 里都有，此前因下限是 0.2.0-rc.2（依赖树没有这两个包）刻意缺席。现在与 rc.1 的 `standard` 逐行对齐，行差只剩 persona 文本、`tool-plugin-manager` 固定 disabled、末尾 `cc-agent` 三处；CC 模式因此多一个定时任务工具（宿主没挂 schedule 服务时该插件自行 inert）。
- L2 组合快照改由 dsh `0.2.2-rc.1` 重新生成（`tests/fixtures/preset-composition.json` 的 `dshVersion` 与行集都变了）。
- 测试同步：旧键断言改成「禁止回流」；行集快照加两行并断言 `tool-plugin-market` 是 disabled；README 版本守卫的「未实测」白名单扩成「未实测 / 已弃用」并收录 0.2.0 / 0.2.1 各版本；下限守卫改成 `>=0.2.2-rc.1` 且不得残留 0.2.0 / 0.2.1 条目。

### 说明

- 这是破坏性变更（旧版本不再被声明），所以版本号走 `0.26.0`，不是 `0.25.5`。
- 运行时代码零逻辑改动：为 0.2.0 / 0.2.1 写的分支在 0.12.0 抬到 0.2.0-rc.2 时已经清完，这次清理的全是声明、测试与文档。
- 明确不动的历史兼容（与 dsh 版本无关）：`dataRoots()` 的旧根回退、`bookTargets()` 内置目标兜底、`dsh-cc-studio-legacy-notice`，以及自建 `/dsh-cc-studio-rpc` 前缀路由（`connection.rpc.handle` 的 `this.ctx` 所有权问题在 0.2.2-rc.1 依旧存在）。

### 生效方式

- 重启 dsh（预设与宿主组合都在启动时读取）。仍停在 0.2.1 及更早的安装请先升级 dsh 再升级本插件。

## 0.25.4

**再修误报：新建会话 / 刷新页面后第一次切角色，必弹「当前角色卡还没保存到角色库」。**

### 修复

- **新建会话 → 切 CC 模式 → 打开角色卡工坊 → 切换角色：100% 弹确认框**（用户反馈）。根因是「已保存」基线 `savedFingerprint` 只活在页面内存里：它只在**本次页面里载入过或保存过**时才有值。刷新页面、或者换到另一个会话之后它永远是空的，而从宿主拉回来的草稿是有内容的、还带着来源卡 id —— 于是 `draftIsUnsaved()` 判「有内容 + 有来源 + 基线为空 = 未保存」，任何一次切卡都命中。
- 修法：让宿主提供**权威基线**。`cc_getDraft` 新增 `originFingerprint`（该草稿来源库卡的**内容指纹**，4 秒 TTL 缓存；保存 / 删除 / 改名时立即失效），客户端的未保存判定改成「本地基线优先，没有就用宿主这份」。
- 顺带修掉一个同源的隐患：两半算指纹的算法本来不一致（客户端 `JSON.stringify` 整份卡，宿主 `cardFingerprint` 只看 `data`）。库卡文件与草稿槽是**两次独立写入**，字段顺序不保证一样，同一份卡会算出两个指纹。现在两半统一用 `stableJson`（递归按键名排序）并忽略 `data.modification_date`，`tests/fingerprint-parity.test.mjs` 逐字钉住。
- 换会话（两边都有 id 且不同）时，把**旧会话绑定的来源 id 与两个基线**一起清掉：它们属于上一把草稿槽，留着会让新会话沿用错的基线。

### 说明

- 新增 `tests/fingerprint-parity.test.mjs`（算法同构 + 接线守卫）；`tests/unsaved-guard.test.mjs` 追加真实链路回归：刷新后拉回带来源 id 的草稿 → 什么都没改就切卡不弹；模型真改过内容 → 照弹（拦截没被削弱）。

### 生效方式

**宿主与客户端都改了：重启 dsh + 刷新页面。**

## 0.25.3

**修误报：来回切卡什么都没改，也会弹「当前角色卡还没保存到角色库」。**

### 修复

- **切换角色卡时机率性弹「未保存」确认**（用户反馈）：`draftFingerprint()` 把整份卡做 JSON 指纹，连 `data.modification_date` 也算进去了。宿主每次写草稿（`setDraftFor`）都会把这个字段刷成当前时间，而 `cc_loadFromLibrary` 回给前端的是**刷新前**的库卡副本 —— 载入一张卡后，4 秒轮询把宿主那份带新时间戳的草稿拉回来，内容明明一字未改，指纹却不同了，下一次点别的卡就撞上 0.24.3 的确认框。快过轮询（<4 秒）时来不及拉、所以不弹，看起来像「有概率」。实测本机同会话草稿与库卡**除 `modification_date` 外逐字节一致**，就是这一条。
- 修法：指纹**忽略 `data.modification_date`**（与宿主 `lib/index.js` 的 `cardFingerprint` 早就这么做对齐），其余字段一个都不忽略 —— 模型真改了内容（哪怕只改 `description`）仍然判「未保存」，0.24.3 的拦截没有被削弱。

### 说明

- `tests/unsaved-guard.test.mjs` 增加三条纯函数断言 + 一条真实链路回归：载入 A → 轮询拉回（只差时间戳）→ 切 B 不弹；模型写了内容 → 照弹。把指纹改回旧实现时这几条会红（实测 3 红），能钉住回归。

### 生效方式

**只改客户端半：刷新页面。**

## 0.25.2

**空草稿不再铺一屏报错：总览改成空状态引导。**

### 变更

- **空状态卡片**（用户截图）：没有载入角色、模型也还没写的时候，总览原来直接铺「校验未通过 / 4 个必须修 / 结构 · 时间锚定 · 设定铁律」一整屏红字 —— 用户什么都没做，只会以为插件坏了。现在判定「草稿无内容且不在预览」时，改渲染空状态：🎭 + 一句引导，加三个入口 —— **让模型开始写**（非 CC 模式 / 无会话时禁用并给出原因）／**导入 JSON / PNG / CHARX** / **看已存角色**（左侧折叠时展开）。
- 一旦草稿有内容（哪怕只有 name）就切回原来的总览 + 体检报告，空状态不影响正常创作与排错。

### 说明

- 新增 `tests/empty-state.test.mjs`：空草稿渲染空状态（三个按钮都在、不出现体检标题）、有内容切回体检、中英文案齐全、非 CC 模式禁用「让模型开始写」。

### 生效方式

**只改客户端半：刷新页面。**

## 0.25.1

**修删除：删掉当前载入的卡后草稿跟着清空 —— 不再被「未保存」误拦，最后一张卡也不会删不掉。**

### 修复

- **删除当前卡后切卡被「未保存」误拦**（用户反馈）：`deleteFromLibrary` 只清了 `currentLibraryId`，草稿里还挂着那张卡的内容、`savedFingerprint` 也没清 —— 于是下一次点别的卡就撞上 0.24.3 的「未保存草稿」确认。
- **删除最后一张卡删不掉**（用户反馈）：上一条的连带死锁 —— 删除后 `currentLibraryId` 已清 → 动作栏「删除」disabled；而草稿还挂着那张卡 → 点它载入又被「未保存」拦，只能退出 dsh。修法：删除的是**当前载入**的卡时，草稿一起清空（`clearDraft` 落盘），`savedFingerprint` 置空；只读 / 创作锁保护期间不硬清，只给提示（`store.deletedLocked`）。
- 新增 `tests/delete-current-card.test.mjs`：删除当前卡后草稿 / 来源 / 指纹都清空，再切卡不弹确认且能成功载入。

### 生效方式

**只改客户端半：刷新页面。**

## 0.25.0

**工坊动作栏加「⟳ 刷新」：LLM 写完但界面还是旧版本时，一键重新拉取草稿。**

### 新增

- **动作栏「⟳ 刷新」**（「校验」左边）：按当前会话强制再拉一次草稿（跳过 500ms 节流），结束后给回执。默认每 4 秒自动同步；心跳被关掉、这一轮轮询被节流、或响应恰好赶上切会话被丢弃时，点它就能立刻看到 LLM 刚写的内容。
- 预览态下点击**不会替换预览卡**（只把最新草稿存进快照，退出预览后显示），与既有 `pullDraft` 的语义一致。

### 说明

- 没有会话 id 时不发请求、只给提示（issue #5 的教训：绝不拿 default 槽顶替）。
- 新增 `tests/refresh-draft.test.mjs`：按钮接线（在校验左边）/ 真发 `cc_getDraft` 且带对 sessionId / 连续两次点击不被节流吞。

### 生效方式

**只改客户端半：刷新页面。**

## 0.24.3

**写完自动落库 + 切卡前拦截：模型忘记保存，也不会再把没落盘的卡冲掉。**

### 修复

- **模型写完卡没保存，切角色就被覆盖**（用户反馈）：`cc_validate` 通过只提醒「去保存」，模型经常忘；随后在工坊左栏点另一张卡载入，当前草稿槽被直接替换。宿主其实有备份（`cc-drafts/backups`，保留 20 份），但**没有任何恢复入口**，用户等于丢数据。修法两层：
  - **自动落库**：`cc_validate` 通过（`valid=true`）时自动把卡存入角色库 —— 有来源 id 就更新原卡、没有就新建；返回里带 `savedToLibrary`（id / action），失败只追加 warning 不阻塞校验；`autoSave:false` 可明确关闭。
  - **切换前拦截**：载入 / 导入前若当前草稿「有内容且与上次保存不一致」，弹确认：**先保存再切换** / 直接覆盖（有备份）/ 取消；拿不到确认框就中止，绝不静默覆盖。

### 说明

- 自动落库只在「校验通过 = 创作完成」时发生；半成品、未通过校验的草稿不会进库。
- 锁 active 时载入只进只读预览、不写草稿，因此不会弹确认（预览本来就不覆盖）。
- 新增 `tests/validate-autosave.test.mjs`（自动落库 / 二次校验更新同一张 / `autoSave:false` / 未通过不落库）与 `tests/unsaved-guard.test.mjs`（未保存判定、确认流程、取消时不发载入 RPC）。

### 生效方式

**只改宿主与客户端半：重启 dsh + 刷新页面。**

## 0.24.2

**测试护栏 + persona 精简：补上「全绿但线上坏」的缺口，并给每轮提示词减负。**

### 变更

- **persona 精简 19.7%**（`presets/cc.patch.yml`）：2634 → 2115 字符。删掉重复表述（「时间锚定」语义 3 处 → 1 处、`cc_validate` 5 处 → 3 处、整段工具名清单），语义一条没删 —— JSON 卫生、六步顺序、canon + canonDigest、release 收口、时间锚定三件套都在。它是**每轮**都进 system prompt 的 `prefix`，不是首轮一次。新增 `tests/persona-budget.test.mjs` 钉住字符上限与必留锚点。

### 修复

- **受限环境里 `npm test` 跑不完**：`release-notes.test.mjs` 用 `execFileSync` 跑真实脚本，禁子进程的沙箱 / 受限 CI 里直接 `EPERM`，整条 `&&` 链从这里断掉。修法 —— `release-notes.mjs` 抽出 `buildRelease(version, changelogText)` 纯函数、CLI 只做 IO，测试改为 import。

### 测试基建

- `tests/harness.mjs`：`check` / `finish` / `readRepo` / `createFakeReact` / `loadClient` 收敛 37 个测试文件的汇总块与十几份假 React（净 -425 行）。
- `tests/entry-guards.test.mjs`：三入口可加载、客户端 bundle id = 包名、`exports` 三入口、`dsh.bundle.patch` 两层文件存在（用 import / 装载代替 `node --check`，不依赖子进程）。
- L2 组合快照：`scripts/dump-config.mjs`（`npm run fixture:dump`）在隔离 DSH_HOME 上真跑 `dsh --profile <p> --dump-config`，把 preset-cc 的行集 / 包名 / 版本落到 `tests/fixtures/preset-composition.json`；`tests/preset-composition.test.mjs` 离线比对。
- L3 真机 smoke：`scripts/e2e-smoke.mjs`（`npm run e2e`）起真实 `dsh web`，换 token / cookie 后走 RPC、写草稿、导出，并验客户端资源（`__ModuleLoader__` 外壳、批次 rev 改坏 404、主资源 200）。
- CI：`.github/workflows/e2e.yml`（手动触发）在 ubuntu-latest 上装 npm 版 `@deepseek-ai/dsh` 跑 L2 / L3；`publish.yml` 仍只跑 `npm test`。

### 生效方式

**用户侧无行为变化。** 重启 dsh 让精简后的 persona 生效；其余只涉及测试与开发脚本。

## 0.24.1

**动作栏删掉「让模型改」+ 体检随切卡刷新：继续给工坊收口。**

### 变更

- **删掉动作栏的「✨ 让模型改」**（用户截图）：它与「选中正文 → 浮条」的功能完全重复，而动作栏已经排了 10 个按钮。现在「让模型改」只有两个入口 —— 体检每条「让模型修」、正文里选中一段文字后的浮条；弹框仍在，只是只由浮条打开。只给它用的词表键一并删除（有守卫钉住这个入口不许回来）。

### 修复

- **切角色后体检不刷新**（用户截图）：总览的体检结果只在点「校验」时更新，左栏点另一张卡载入之后，页面还挂着上一张卡的「3 个必须修 / 未结案钩子」。根因 —— `validationReport` 没和「哪张卡、哪个 rev」绑定，载入只是换了草稿。修法 —— 结果带上 `key = 卡 id#rev`；`setDraftFromHost`（载入 / 导入 / 模型写入草稿）发现 key 变了就立刻作废，总览回到「立即体检」；再补一个 effect：面板打开且结果过期时自动重跑一次（一个 key 只自动试一次，失败不反复打 RPC）。导出弹层里的体检摘要同样只认当前这份。

### 生效方式

**只改客户端半：刷新页面。**

## 0.24.0

**让模型修 + 选中即引用：体检报告与工坊正文都能把「这里不对」直接交给模型改，不用再自己找字段、自己编标准。**

### 新增

- **体检每条「让模型修」**（替代原来的「去修 →」跳转）：把「问题 + 参考 + 建议方向 + 规则」拼成一条消息发进当前会话。规则里写明：先 `cc_get_card({digest:true})` 看现状、只改相关字段、**不要重写整张卡**、用对应写入工具、改完 `cc_validate` 复检。
- **选中即引用**：在工坊正文（卡内世界书条目、角色字段、五维、开场 / 备选 / 群聊、Character's Note）里拖选一段文字，选区上方浮出「✨ 让模型改」；点开弹框写「哪里不好」，消息里会带上**引用原文 + 位置**（如 `character_book.entries[0]`、`data.description`），模型据此只改这一处。只认 `#cc-scroller` 内、至少 4 个字的选区 —— 单击、拖滚动条、选中标题都不会误弹。
- **动作栏「✨ 让模型改」**：用户觉得哪里不合理，写一句话（弹框）连同卡名 / 当前章节一起发给模型，不用自己先找到那个字段。两个入口共用同一份提示模板（`MODEL_FIX_RULES` + `modelFixTail()`，测试钉住只有一份）。
- **宿主端点 `cc_promptSession`**：走宿主 `sessionController.prompt`（与用户在输入框打字等价：写 durable `user/message`，agent 随即开始跑），不新增权限，受既有 RPC 围栏保护。空内容、缺会话、部署里没有 `sessionController`、超过 4000 字，都会在发出去之前被挡住并给出确切错误码。

### 修复

- **选中浮条飘到窗口左上角**（用户截图）：首版浮条用 `position:fixed` + 选区视口坐标，但工坊 overlay 带 `backdrop-filter` —— 它会把 fixed 后代的包含块改成 overlay 自身，坐标全错。修法：浮条改 `position:absolute` 渲染进 `#cc-scroller`（主区补 `position:relative`），坐标换算成「滚动容器内容坐标」，选区贴顶时翻到下方；另外 textarea / input 里的选区在 Chrome 中 `getBoundingClientRect()` 全 0，字段一律回退到元素自身 rect 定位。
- **「去修」跳过去没有意义**（用户反馈）：用户并不知道时间锚定 / canon / 台账这些标准，跳到对应章节仍然得自己编。现在跳转降级为文字链「自己改 →」，主按钮换成「让模型修」。

### 说明

- 只在 **CC 模式 + 有当前会话** 时可用；否则按钮禁用，tooltip 说明原因（非 CC 模式下模型手里没有工坊工具，发过去也只会聊两句）。
- 消息发出去后模型写草稿会上锁 → 工坊自动变只读，改完轮询刷新草稿。这是 0.11.0 起的既有机制，没有引入新状态。
- 能力边界：模型是否真的「只改一处」靠提示词约束，插件不做语义守门（做不到）；不满意就再发一次，或点「自己改 →」手动改。

### 测试

- 新增 `tests/prompt-session.test.mjs`：端点契约（透传 / 空内容 / 缺会话 / 无 `sessionController` / RemoteError 透出 / 长度上限）。
- 新增 `tests/model-fix.test.mjs`：两个入口的按钮与禁用态、消息内容、弹框流程、选中即引用（浮条定位用内容坐标、弹框引用、消息带原文与位置）、提示模板只有一份。

### 生效方式

**宿主半与客户端半都有改动：重启 `dsh web` 并刷新页面。**

## 0.23.0

**角色库入口收敛 + 分组可见 + 体检报告：把重命名 / 新建分组 / 选组收回动作栏，让左栏一眼看出分组，让总览直接告诉你怎么改。**

### 变更

- **体检报告**（ROADMAP 第 3 项）：总览页的体检区从「平铺 issues」升级成六组报告 —— 结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他，每组带条数与最高级别色点，每条带一句「这样改」和「去修 →」跳章节；没校验时给「立即体检」入口，不再是空白。宿主 `validate` 的 `structural` 补回 `warnings`（结构类提示以前只混在 warnings 字符串里，没法分组）。导出弹层不再平铺 errors/warnings，只留摘要 + 指向总览。
- **角色库入口收敛**（用户截图）：左侧「⋯」菜单里的「另存为新 / 重命名 / ＋ 组」三项下线。
  - 「重命名」「＋ 组」搬到顶部动作栏（校验 / 导出 / 保存当前 / 重命名 / ＋ 组 / 分组 / 删除 / 清空），点击弹出输入框：Enter 提交、Esc 取消、空名字时「完成」禁用；替换掉原来的内联输入与 `window.prompt` 兜底（内嵌 webview 会拦原生对话框）。
  - 「另存为新」整条删除：它与「保存当前」共用 `cc_saveToLibrary`，唯一差别是不传 `id`；入口一删就没有调用者，留着只会让两条保存路径行为分叉。
  - 「⋯」菜单只保留「导入」。

### 修复

- **关系视图没有分组入口**（0.22.0 遗留）：分组折叠视图下线时，标题上的「关系」按钮随之一并消失，关系章节只剩一句「先在左侧选分组」，而左侧已经没有分组选择器 —— 用户进得去、选不了。修法：关系章节标题下加「选择分组」下拉（选中即加载该组，走原来的 `openRelationsFor`）。
- **平铺列表看不出分组（0.22.0 遗留）**：现象 —— 左栏一列卡里，分组只剩卡片副标题末尾一句「· 锁天司」，几组混在一起看不出谁和谁一组（用户："原本卡分组关系没法直观体现了"）；根因 —— 0.22.0 把分组节标题整块删掉，只把组名塞进副标题；修法 —— 按分组分节：组首一行 11px 小字「组名 —— 张数」，组内有共享书时挂 📖，组内卡片照常平铺；组首不可折叠、不带按钮（不重演旧节标题那种占位），库里没有任何分组时仍是纯平铺，搜索时标题上的张数改成命中数，卡片副标题不再重复组名（组名只在组首与 hover 提示里各出现一次）；折叠成 56px 头像条时，组与组之间插一条 20px 短横线（放不下组名，但分界看得出来），头像 hover 提示也带上组名。
- **删除已无调用者的 `renderGroupedList`**：0.22.0 改平铺列表后它不再渲染任何位置，但源码还留着（内含内联的新建分组输入）。整段删除，`groupDraft` 状态一并清掉。

- **Release 标题被「### 变更」污染**（发版脚本，v0.23.0 首次触发）：GitHub Release 名字变成「0.23.0 — ### 变更」—— `.github/scripts/release-notes.mjs` 把小节第一行非空行原样当标题，而 0.23.0 小节缺摘要段。修法：标题只认正文行（跳过 `#` 开头的 Markdown 标题），并给 0.23.0 补回摘要段；新增 `tests/release-notes.test.mjs` 钉住「只有 ### / 有摘要 / 版本缺失」三种形态。只影响发版工具，不影响插件运行。

### 测试

- 新增 `tests/library-dialogs.test.mjs`：菜单只剩导入；动作栏出现两个新按钮；未载入库卡时重命名禁用；弹框预填当前卡名、空名字禁用「完成」、取消不发请求；提交分别调用 `cc_renameInLibrary` / `cc_createGroup`；源码守卫钉住「另存为新的旁路」「内联输入」「`window.prompt` 调用」都不许回来。
- `relations.test` 的「关系入口」守卫改指新的分组下拉；`relations-view.test` 的「没有内联下拉」断言把关系章节的分组选择器排除。
- 新增 `tests/library-grouping.test.mjs`：组首顺序 / 张数 / 📖 标记 / 不可点击，卡片紧跟自己的组首，副标题不重复组名，搜索只剩命中组且张数 = 命中数，库里无分组时纯平铺。

- 新增 `tests/audit-report.test.mjs`：未校验时的入口、六组顺序与条数、结构组来源、每条修法文案、去修跳章节、导出弹层不再铺第二份清单。

### 生效方式

**宿主半与客户端半都有改动：重启 `dsh web` 并刷新页面。**

## 0.22.1

### 修复

- **滚动正文时顶部锚点高亮不跟随**（用户截图）。现象 —— 打开工坊后手动滚动下方正文，顶部横向锚点的高亮一动不动，点锚点本身却能跳。根因 —— 滚动监听 effect 依赖 `[s.cur]`，而 `Workshop` 在面板关闭时也一直挂在 `shell.overlay` 上：首帧渲染时 `#cc-scroller` 还没进 DOM，effect 里 `getElementById` 拿到 `null` 就提前 return；打开面板时 `cur` 通常没变（默认 0），effect 因此不重跑，scroll 监听器一次都没装上。修法 —— 依赖改成 `[s.panelOpen]`（面板开了才绑、关了自动解绑），回调里用 `getSnapshot()` 读 `cur`；顺带 ① 点击锚点后的平滑滚动窗口内不反推（否则高亮会被途中经过的章节一路改写），用户滚轮 / 触摸 / 按键时立刻解锁；② 已滚到底时直接认最后一个章节（共享书常常够不到顶部）；③ 卸载时清掉 90ms 节流定时器。生效方式：刷新页面。

### 测试

- `nav-highlight` 新增 7 条断言：依赖必须是 `[s.panelOpen]`；打开面板后监听真的装上；滚动反推命中可见章节；平滑滚动窗口内不被改写；滚轮解锁后恢复；滚到底认最后一节；关面板全部解绑。

## 0.22.0

**工坊布局重构：左侧 200px 导航列 → 顶部横向锚点 + 单页滚动；角色库移到左侧；宿主校验补齐时间锚定与世界书质量。**

### 新增

- **顶部横向锚点栏**：总览 / 角色 / 五维 / 世界书 / 开场 / 关系 / 共享书，每个 tab 带三态进度点。点击平滑滚到对应章节，手动滚动时自动高亮当前章节。
- **单页滚动**：七个章节常驻渲染在同一页 —— 滚轮就能看全卡，不用来回翻页。
- **角色库移到左侧**（250px）：选对象（左）与选章节（顶部）分两个轴，不再挤在同一个左列；可折叠成 56px 图标条（只剩「»」+ 一列头像，点头像即载入）。
- **入口收敛**：校验 / 导出 / 保存 / 清空固定到锚点栏右侧；删掉总览页里重复的三枚按钮与左下角的「校验导出」。
- **宿主校验补齐**：`validate` 端点新增时间锚定（`auditAnchors`）与世界书条目质量（`auditLoreEntries`）检查 —— 工坊「校验」终于能看到「时间锚定到底写进去没有」。

### 修复

- **写草稿门禁与内容体检分离**：`cc_setDraft` 改用 `validateStructure`（只看 SPEC / 字段类型）。第一次把锚点检查加进 `validateCard` 时，写盘门禁连带变严，工坊自动保存整条链路失败（锁定矩阵测试直接崩）。
- **常驻渲染暴露的空值**：`tags` / `keys` 在部分旧卡里可能缺字段，单页渲染后会被执行到 —— 全部补 `|| []`。
- **折叠态不再是竖排字**：现象 —— 第一版折叠后只有 40px，里面写「已存角色 7」，中文被挤成竖排、比展开态更吵；根因 —— 折叠时仍然渲染了标题 / 计数这些文字节点，只是把宽度压窄；修法 —— 照原型改成 56px 图标条：顶部只留「»」展开按钮，下面一列头像方块（当前卡描边），文字节点一个都不渲染，点头像 = 载入该卡（与展开态卡片同一入口）。生效方式：刷新页面。
- **库卡片的白描边**：现象 —— 未选中的卡每张都带一圈浅白细边，点过一张卡之后整列像一排白框；根因 —— 卡片静态写了 `border:1px solid var(--dsw-alias-border-l1)`，暗色主题下这圈边就是浅白，原型是「默认透明、hover 才显边」；修法 —— 默认 `border: transparent`，hover 时才换 `border-l1`（直接改 DOM，不触发全页重渲染），选中仍是品牌紫，另加 `onMouseDown` 阻止抢焦点，不给浏览器留焦点环。生效方式：刷新页面。

### 说明

- `validate` 返回新增 `structural`（`{valid, errors}`）：`valid` = 能不能导出，`structural.valid` = 能不能写草稿。
- 旧卡（0.15 之前）会因缺时间锚定显示「未通过」—— 这是预期的，它们确实没有防漂移字段；报告里「结构」与「内容」分开显示。

### 测试

- 重写 `nav-highlight`（左侧导航 → 顶部锚点 + 单页结构）；`export-entry` / `shared-book-st-export` 按入口收敛调整；全量测试全绿。

### 生效方式

**宿主半 + 客户端半都有改动：重启 `dsh web` 并刷新页面。**

## 0.21.0

**新增「未结案钩子」检测：反细节循环里可计算、零运行期成本的那一半。**

现象：SillyTavern 里小模型常揪住「一碗粥」不放 —— 只要它在首条消息里是未完成状态（「桌上那碗粥还热着」「手机没关」），模型就会把它当成本轮待办，之后每轮回收一次、每轮自我强化。

根因：复读的种子不在运行期，而在**开场**。一个没结案的日常细节就是一个「未完成目标」，每被提及一次就进一步强化。

修法（制卡期 lint，不新增工具、不增加每轮 token）：

- `lib/consistency.js` 新增 `auditOpeningHooks(card)`：扫 `first_mes` / `alternate_greetings` / `group_only_greetings`，命中「物品 + 未完成状态」（还热着 / 没关 / 没吃完 / 写到一半 / 在炉上煨着；食物词 + 还、在、正、没、热、凉、剩）且**该段 + 后 2 段内没有结案标记**时，产出一条汇总 warning（最多 5 个样本 + 消法）。
- **不扫** `mes_example`（few-shot 示例不是当前场景状态）与 `scenario`（设定文档，静态物品多、误报高）。
- 接入 `cc_validate` 与宿主 `validateCard`：warning 级、**不阻塞 `valid`**；工坊「校验」走现有 `consistency.issues` 链路自动显示，UI 零改动。
- 能力边界：纯启发表层匹配，不判断「这碗粥到底该不该结案」，也不宣称能消除复读（运行期仍靠模型自身与 ST 侧的采样设置）。

### 说明：为什么砍掉了「运行期叙事卫生规则」

初版提案（`cc_patch_narrative` + `cc_lint_narrative` + 4 处注入 + 独立开关矩阵）未采纳，原因记录在此以免后人重提：

- 改动清单指向的 `lib/ccv3/*` 在仓库里不存在（实际是 `lib/consistency.js` + `lib/agent.js`）。
- 2 个新工具会打破 33 个工具的契约（两处测试钉住），而 canon 的经验是「能用参数解决就不加工具」。
- 4 处注入规则全文会重演 0.19.0 被批评过的重复注入（实测多一份约 187 token/轮）。
- `token_budget` 只约束 `character_book`，`depth_prompt` / `system_prompt` 不在该预算内 —— 提案的「纳入预算」口径不成立。
- 规则文本有副作用：「每段必须推进即时冲突」会破坏日常向 RP，「否则视为 OOC」会被模型误判正常呼应。

若后续有实际数据证明运行期规则值得，再按 `cc_validate({hygiene})` 尾段注入（只进 `depth_prompt`，约 130 token/轮）重做。

### 测试

- 新增 `tests/hygiene.test.mjs`（结案/未结案/误报收窄/扫描范围/汇总/工具链/宿主接入/共存）；全量测试全绿。

### 生效方式

**改的是预设半（`lib/agent.js`）、宿主半（`lib/index.js`）与共享纯函数（`lib/consistency.js`）：重启 `dsh web` 并刷新页面。**

## 0.20.1

**插件元数据（locale 中英标题/描述）+ dsh 0.2.2-rc.2 兼容矩阵收录。**

### 新增

- **`locale/zh.json` / `locale/en.json`**：插件管理器与设置页的插件行只从包**导出的** `locale/*.json` 读 `meta.title` / `meta.description`（宿主 `readPluginMeta`，不需要激活插件）。此前本仓库没有 locale 目录，英文界面回退到 `package.json` 的中文 `description`。现在中文行显示「角色卡工坊」、英文行显示「Character card studio」，各自带一句说明用法的描述。
- `package.json`：`exports` 增加 `./locale/*.json`、`files` 增加 `locale/*.json`。漏一处 = 本地目录安装看着正常、发布后标题描述回退。
- `tests/locale-meta.test.mjs`：钉住两份 JSON 合法、中英不互相复制、locale 顶层只放 `meta`（UI 词表的唯一真源仍是 `lib/client.js` 的 `zh` / `en`，不制造第三份）、以及 `exports` / `files` 两处声明。

### 兼容性

- **dsh `0.2.2-rc.2` 实测通过，加入兼容矩阵。** 审计方式：隔离环境（`DSH_HOME` / `HOME` / `USERPROFILE` 指向临时目录，profile 只组合 `dsh-base` + `dsh-web-app` + 本插件）对 dsh `0.2.2-rc.2`（Node 24.21 / hostProtocol 4）全量验证：宿主 `fiberPhase:active`；RPC 线协议（`ping` / `cc_isCcMode` / `cc_listTargets`，未知端点仍回 200 + `unknown-endpoint`）；三个挂载点（胶囊 / 全屏工坊 / 设置分区）；预设 roster 出现「CC 模式」且无 broken；`npm test` 全绿。
- 与 rc.2 内置 `standard` 的预设差异均不 broken：`tool-office` / `tool-schedule` / `tool-plugin-market` 行缺席（能力取舍，下限 `0.2.0-rc.2` 的解释见预设注释）、`tool-fs.applyPatch` 默认 `false` 等价、`tool-subagent-control.interrupt` 默认 `true`（CC 模式多一个 `interrupt_agent`）。升级指南（`v0.2.2-rc.1/` 17 条）只命中 macOS 浮层拖拽区、`BundleInfo.updatable`（0.20.0 已无更新检查，无关）与内置 preset 的 `interrupt_agent` 差异三项。

### 生效方式

**只改包内资源与文档：重启 dsh 即生效**（目录安装直接读 `locale/*.json`；已发布版本需升级到 0.20.1）。

## 0.20.0

**移除设置页「插件更新」区块：dsh `0.2.2-rc.1` 已内置插件更新检查（用户要求）。**

### 移除

- **设置 → 角色卡工坊 → 插件更新**：整块 UI、宿主 `cc_checkUpdate` 端点、npm registry 查询（`parseSemver` / `compareVersions` / `fetchLatestFromNpm` / `NPM_LATEST_URL`）、客户端 `checkUpdate` / `markUpdateCopied` 与 `settings.update.*` 双语词表、以及回归测试 `tests/check-update.test.mjs` 一并删除。
- 原因：dsh `0.2.2-rc.1` 起插件更新检查已经内置，设置页里再放一个同样的入口只会造成两个检查入口、两份版本判断，并让插件多一条不必要的出站请求。删掉后插件只剩导出弹层「导入到 SillyTavern」一处出站网络。

### 测试

- `npm test` 全量全绿；`tests/check-update.test.mjs` 随功能删除，其余测试不受影响。

### 生效方式

**改的是客户端半与宿主半：重启 `dsh web` 并刷新页面。**

## 0.19.2

**修复 0.19.1 的 1 个 bug + 落实 3 条建议（用户反馈）。**

### 修复

- **重传逐字相同的 canon 清不掉 `canon-stale`**：`applyCanon` 在规则没变时保留旧指纹，于是「改完条目 → 按提示原样重传」永远无效，只有改 canon 的文字才能清掉，形成死循环。修法：区分「确认」与「沿用」—— 显式传 `canon` 时刷新指纹（写一次 `extensions.cc_canon`）；`cc_validate()` 不传 canon 时仍保留旧指纹，stale 检测不被削弱。

### 改进

- **触发型条目可豁免覆盖检查**：`cc_add_lorebook_entries` / `cc_update_lorebook_entry` 新增 `skipCoverage` 参数（此前只有内部字段，模型写不进去）。「聊到才插入」的设定不必再被 `canon-coverage-gap` 反复催。
- **warning 文案写清「怎么消」**：`canon-stale` 给两条消法（补新设定 / 原样重传也算确认）；`canon-coverage-gap` 给出 `skipCoverage: true` 的具体调用。
- **超预算给结构化修复建议**：`cc_validate` 返回 `budgetHint: { over, current, used, suggested, call: { tool, args } }` —— `call` 就是下一步该发的工具调用。**设计上仍不跳过 canon 写入**：跳过等于运行期没有铁律，会退回 0.19.0 之前的状态；预算不够时按建议调预算或精简条目。

### 测试

- `tests/canon.test.mjs` 增加 ⑱–⑳（stale 刷新 / skipCoverage / budgetHint）；全量测试全绿。

### 生效方式

**改的是预设半（`lib/agent.js`）与共享纯函数（`lib/consistency.js`）：重启 `dsh web` 并刷新页面。**

## 0.19.1

**修复 0.19.0 设定铁律的 3 个 bug + 6 条体验改进（用户反馈）。**

### 修复

- **存量卡一 validate 就 `valid=false`（最严重）**：派生 canon 时 fact 被截成「40 字 + 省略号」= 41 字，而审计判 `> 40` 即 error —— 只要设定写得长一点，派生结果必然超限，所有没显式传过 canon 的卡都过不了校验。修法：截断结果保证 ≤ 上限（省略号占位），并优先切在标点处，不把词切成两半。
- **极性词表把时间副词当极性词**：`早已 / 曾经 / 一直 / 从未 / 始终` 会让「三年抵债契早就满了」被判成「早已没了」。修法：词表只留状态词（完好 / 仍在 / 已毁 / 已烧毁…），并把匹配收窄到**同一句**内同时出现实体名与状态词。
- **纯规则条目被算进 `canon-coverage-gap`**：常驻的「演出规范」这类指令条目没有实体主题，却每次 validate 都拖一条消不掉的 warning。修法：`constant` 且正文以「【」/「[」开头、或无 keys 且含指令词（必须 / 不要 / 禁写 / 每轮…）的条目跳过；另加条目级 `skipCoverage: true` 手动豁免。

### 改进

- **注入「设定铁律」顶爆预算时给可执行数值**：返回里直接给 `cc_patch_book_meta({ token_budget: N })` 的建议值（当前用量 + 10%，向上取整到百位）。
- **canon 与条目脱钩的提示**：`cc_canon` 记录写入时的内容指纹；之后改了世界书 / 五维却没重传 canon → `canon-stale` warning（重传后消失）。
- **`digest:true` 首次不再只给空 canon**：没有落盘 canon 时返回只读派生预览（`source:"derived-preview"`）并说明「cc_validate 会正式写入」。
- **`errors[]` 与 `consistency.issues[]` 去重**：error 级 issue 标 `inErrors:true`，模型不会当两条分别处理。
- **`revDrift` 误报**：`meta.rev` 是 `undefined` 时 `undefined !== null` 为 true，导致每次 `cc_get_card` 都报「草稿已被外部修改（rev undefined → 75）」；改成只有真的持有数字版本号才判定。
- **`fieldBrief` 的 keys 截断标记**：补 `keysTotal` / `keysTruncated`，避免模型以为触发词只有前 6 个。

### 测试

- `tests/canon.test.mjs` 增加 ⑨–⑰ 覆盖上述 9 项；全量测试全绿。

### 生效方式

**改的是预设半（`lib/agent.js`）与共享纯函数（`lib/consistency.js`）：重启 `dsh web` 并刷新页面。**

## 0.19.0

**设定铁律（Canon）：把「运行期不吃书」的约束编译进卡，而不是只在制卡期做校验。**

现象：卡导进 SillyTavern 之后，长对话里模型开始「吃书」—— 和前文设定、世界书条目自相矛盾。制卡期的校验拦不住，因为插件在运行期并不在场。

根因（两条）：

1. 约束只存在于模型上下文里，**卡里没有可注入的事实清单**。ST 不会把卡内 `character_book` 自动转成世界书（要手动 Import Card Lore），所以最常见的卡片形态里，运行期模型手里只有角色字段。
2. `cc_validate` 只查结构与格式，**零一致性检查**；而整份草稿在工具返回里又常超过上下文裁剪阈值（预设的 `tool-result-pruner` 是 8192 字符），模型核对时看不到中段条目 —— 只能凭记忆写。

修法：

- **设定铁律（Canon）**：`cc_validate({canon:[{subject,fact}]})` 提交 ≤12 条 × ≤40 字的事实，工具把它编译进三处 —— Character's Note（ST 每轮注入，**铁律全文只进这一处**）、Post-History（只放一句仲裁语）、卡内世界书常驻条目「设定铁律」；`system_prompt` 只加一句指引（并入时间模板，避免挤掉 ST 的 Main Prompt）。
- **运行期成本实测**：12 条铁律时约 **1000 token/轮**（system 440 + post 231 + Character's Note 337）。初版曾把全文同时注入 Character's Note 与 Post-History，等于每轮把同一份 187 token 的事实清单读两遍（1195/轮）—— 已去重，省掉这一份。
- **不传也能用**：工具按现有内容自动派生草案（`source=derived`，给 warning 让用户确认），旧卡不必手工迁移；派生时不往世界书塞条目（否则每张旧卡校验一次就多一条）。
- **门禁**：canon 超长、同一实体两条不同说法、同名条目两种内容 → `valid=false`；手工条目的主题没进铁律 → warning。宿主 `validate` 端点一并返回 `consistency`，工坊「校验」显示清单（含冲突两处的原文引用）。
- **`cc_get_card({digest:true})`**：小体积摘要（铁律 + 各字段前 120 字 + 条目标题/触发词），保证核对一致性时不被上下文裁剪；四个写入口的返回也附带 `canonDigest`。
- 明确能力边界：**只做可计算检查（长度 / 重复 / 覆盖 / 极性词可疑），不判断语义矛盾**。文档与工具文案都不宣称能自动检出「吃书」。

### 测试

- 新增 `tests/canon.test.mjs`（派生 / 审计 / 三处注入与幂等 / 门禁 / digest）；`rpc-channel` 与 `preset-install` 增加 canon 断言；全量测试全绿。

### 生效方式

**宿主 / 预设半有改动：重启 `dsh web` 并刷新页面。** 旧卡载入后调一次 `cc_validate` 会自动生成铁律草案。

## 0.18.0

**正式版：时间锚定增强 + 自定义纪年（包含 0.18.0-alpha.1 / 0.18.0-alpha.2 的全部内容）。**

### 内容

- **时间锚定**（0.16.0 起）：`system_prompt` 时间规则 + `post_history_instructions` 生成前自检 + `first_mes` 起始时间戳；`cc_patch_character` 在模型漏写时自动兜底写入。
- **Character's Note**（0.17.0）：`data.extensions.depth_prompt` 由 ST 每轮注入在最近消息内；`cc_patch_world({timeLore:true})` 可选世界书常驻条目；`timeVariable` 进阶变量占位。
- **自定义纪年 / 架空历法**（0.18.0-alpha.2，Issue #6）：宽松锚点 + 双轨写法 + `cc_patch_greetings({startAnchor})`；纯自定义纪年通过校验（只给 ISO 对照 warning）。
- **发布流程**（0.18.0-alpha.1）：`vX.Y.Z-alpha.N` 自动走 `npm publish --tag alpha` + GitHub Release `--prerelease`，不覆盖 `latest`。

### 测试

- 全量 29 个文件、1245 项断言全绿。

### 生效方式

**宿主 / 预设半有改动：重启 `dsh web` 并刷新页面。**

## 0.18.0-alpha.2

**时间锚点支持自定义纪年 / 架空历法（A+，双轨制）。** Issue #6：仙侠 / 西幻 / 架空星历的卡写不出 `[时间：YYYY-MM-DD HH:MM]`，被 `cc_validate` 直接挡下。

### 新增

- **宽松锚点**：`TIME_ANCHOR_ANY_RE` 接受 `[时间：…]` 内任意纪年文本（1-80 字符、单行）。`cc_validate` 三档：ISO 前缀通过；任意纪年通过但 warning（建议双轨）；完全没有锚点才 error（文案给双轨示例）。
- **双轨写法**：`TIME_SYSTEM_PROMPT` / `TIME_POST_HISTORY` / `TIME_DEPTH_PROMPT` / `TIME_LORE_PROMPT` 全部写明「推荐双轨：`[时间：1287-09-12 07:40]（天启三年九月十二·辰时）`；架空历法可直接写 `[时间：天启三年九月十二 辰时]`」。
- **`cc_patch_greetings({startAnchor})`**：任意纪年起始锚点，`first_mes` 缺锚点时自动补 `[时间：<startAnchor>]`；`greetings.timeAnchored` 改用宽松正则，另报 `timeAnchoredISO`。
- `cc_patch_greetings` / `cc_validate` 的参数说明与错误文案同步。

### 说明

- 插件在**制卡期**只做格式校验，运行时不参与 —— 放宽不会丢失任何已实现的检测能力（此前也没有运行时倒退检测）。
- 纯自定义纪年能通过，但没有 ISO 前缀时无法做程序化时间对照，所以只给 warning 而非 error。

### 测试

- `tests/time-anchor.test.mjs` 23 → 28 项：宽松正则、模板双轨、`startAnchor`、自定义纪年 first_mes 通过 + warning。
- 全量 29 个文件、1245 项全绿。

### 生效方式

**宿主 / 预设半有改动：重启 `dsh web` 并刷新页面。**

## 0.18.0-alpha.1

**首个 Alpha 版本：发布通道 + 0.17.0 的全部内容。**

### 说明

- **发布流程支持预发布**：`vX.Y.Z-alpha.N` tag 会 `npm publish --tag alpha`（**不覆盖 latest**），GitHub Release 自动标 `--prerelease`；`beta` / `rc` 同理（dist-tag 取 `-` 后的第一段）。
- 本版本功能与 `0.17.0` 相同（时间锚定增强：system_prompt / post_history_instructions / Character's Note / first_mes 时间戳 / timeLore / timeVariable），用于验证 Alpha 通道；`latest` 仍指向 `0.17.0`。
- 安装 Alpha：`dsh plugin --profile <profile> add @xia-sc/dsh-cc-studio@alpha`（或精确到 `@0.18.0-alpha.1`）。
- 版本守卫已放宽到接受预发布后缀（`## x.y.z-alpha.N` 的 CHANGELOG 标题、`build` 字段）。

### 测试

- 沿用 0.17.0 的全量套件；版本相关守卫改为接受 `-alpha.N`。
- `npm test` 全绿。

### 生效方式

**与 0.17.0 相同：重启 `dsh web` 并刷新页面。**

## 0.17.0

**时间锚定增强：Character's Note（depth_prompt）+ 可选的世界书常驻条目 / 变量占位。**

### 新增

- **Character's Note（`data.extensions.depth_prompt`）**：`cc_patch_character` 自动写入 `{prompt: 时间自检, depth: 4, role: "system"}`。ST 把它注入在**最近消息内**（IN_CHAT @Depth 4），比 post-history 更靠近生成点，且不受 `prefer_character_prompt` / `prefer_character_jailbreak` 开关影响；群聊里每张成员卡各自注入。显式传 `depthPrompt` 可覆盖，传空串可清空。
- **`cc_patch_world({timeLore:true})`**：额外生成一条 `constant: true` 的「时间锚定」世界书条目（`@@position after_desc`，每轮必插）。
- **`cc_patch_character({timeVariable:true})`**（进阶，默认关）：在 system_prompt / depth_prompt 末尾追加 `{{getvar::cc_story_time}}` 占位，供 ST 侧自行维护故事内时间。
- **工坊展示**：角色细化页只读显示 Character's Note（`workshop.field.depthNote`）。
- `cc_validate` 新增提示：缺 depth_prompt（warning）、depth_prompt 无时间锚点（warning）、卡内「时间锚定」条目在 ST 里需手动 Import Card Lore（warning）。

### 说明（能做到什么程度）

- **depth_prompt**：纯卡自带、ST 每轮注入在最近位置，单聊/群聊都生效 —— 这是卡方案里能做到的最深位置（仍是静态文本）。
- **世界书条目**：可行，但**卡内 `character_book` 不会被 ST 自动转成世界书**；要自动生效请放进组共享书（一键导入 ST 会先导书），否则需手动 Import Card Lore 或导出独立世界书。
- **变量宏**：`{{getvar}}` 在 system / post-history / depth_prompt / 世界书里都会展开，但**卡无法自动写变量**（AI 输出的 `{{setvar}}` 不会被执行，卡也带不了 Quick Reply）。`timeVariable` 只是占位，需要在 ST 侧用 Quick Reply / `/setvar` 维护；未设置时模板回退到正文时间戳。**纯卡做不到「每轮自动注入当前故事时间」。**

### 测试

- `tests/time-anchor.test.mjs` 扩到 23 项：depth_prompt 自动写入/覆盖/清空、timeVariable 占位、timeLore 条目、validate 提示、V2 投影保留 `extensions.depth_prompt`。
- 全量 29 个文件、1240 项全绿。

### 生效方式

**宿主 + 客户端都有改动：重启 `dsh web` 并刷新页面。**

## 0.16.0

**时间锚定（防时间漂移）：强制写入 System Prompt 与历史后置指令。** 反馈：LLM 写卡/续写时没有时间观念 —— 上一段还是早晨，下一段就把事情推到晚上。

### 新增

- CC 模式制作角色卡时**强制**写入 `data.system_prompt`（时间规则）与 `data.post_history_instructions`（生成前时间自检）：
  - `system_prompt` 要求每段回复以 `[时间：YYYY-MM-DD HH:MM]` 开头、时间只能向前、推进幅度与剧情匹配、不得无过渡跳时段，并保留了 ST 默认的基础句；
  - `post_history_instructions` 要求生成前依次检查「上一段时间戳 → 本段经过多久 → 是否跨时段」，不输出自检过程，最后以新时间戳开头。
- **工具兜底**：`cc_patch_character` 在模型没传两个字段时**自动写入模板**（显式传了就以调用方为准）；`cc_patch_greetings` 新增 `startTime`，`first_mes` 缺时间戳时自动补 `[时间：…]` 前缀。
- `cc_validate` 新增三条 error（缺 system_prompt 时间锚定 / 缺 post_history 时间自检 / first_mes 无时间戳），并提示「system_prompt 会替换 ST 的 Main Prompt」。
- 导出层零改动：两个字段是 V2/V3 标准字段，PNG（chara/ccv3）、JSON、CHARX 原样携带；ST 默认 `prefer_character_prompt` / `prefer_character_jailbreak` 开启，导入即生效。

### 说明（有效性）

提示词约束是**软约束**：能显著降低「早晨→夜晚」式漂移（每段时间戳进入对话历史，下一轮有显式锚点；post-history 注入在生成点附近），但**不能保证 100%** —— 上下文截断、模型忽略指令、剧情需要大幅跳时仍可能漂移。更强的运行时方案（ST 变量宏 `{{getvar}}/{{setvar}}`、Character's Note/depth_prompt、世界书 constant 时间条目）列为后续，不进本期默认。

### 测试

- 新增 `tests/time-anchor.test.mjs`（14 项）：模板与正则、自动写入且不覆盖定制、`startTime` 补前缀且不重复、validate 三条 error 与补齐后通过、V2 投影保留两个字段。
- `tests/tools-contract.test.mjs` / `tests/shared-book.test.mjs` 的 seed 卡补 `first_mes` 时间戳（强制校验的预期变化）。

### 生效方式

**宿主 + 预设都有改动：重启 `dsh web`（预设行）并刷新页面。**

## 0.15.1

**一键导入本机 SillyTavern；修复 JPG/WebP 封面导入失败与错误误报。**

### 新增

- **导出弹层「导入到 SillyTavern」**：打开弹层自动探测（`cc_stProbe`，60s 缓存，可手动重探）；在线后一键导入（`cc_stImport`）。支持改地址、Basic 认证（密码只存本次会话内存）、可选封面。
- **宿主代发请求**（ST 默认 CORS 拒绝浏览器跨域，且 CSRF token 与 session cookie 绑定）：CSRF 会话 → 读已有世界书 → **先导世界书** → 用 ST 返回的**实际书名**重写卡副本 `extensions.world` → **再导 PNG 卡**。
- **书来源**：导出作用域里的组共享书优先，没有则用卡内 `character_book`（书名缺省 `<卡名>'s Lorebook`）；同名书默认跳过（勾选才覆盖），卡永不覆盖已有卡（ST 自动加后缀）；书导入失败即中止、不导卡。
- **分层**：平台差异只在 `lib/compat/adapters/sillytavern.js` 的 `remote` 描述（探测/CSRF/世界书/卡导入的路径与字段名、默认地址、认证）；纯计算在 `lib/compat/remote.js`（地址规范化、multipart、书名决策、错误分类）；宿主只做 IO；客户端按 `cc_listTargets` 里带 `remote` 的目标渲染区块。
- **安全**：仅 http/https、拒绝 URL 内嵌凭据、不跟随重定向、响应体上限 2MB、探测 3s / 导入 30s 超时；本地草稿与角色库一个字节不动。
- **暂不支持**：ST 多用户登录、自签 HTTPS（界面按错误码说明）。

### 修复

- **JPG/WebP 封面导入失败**：此前封面字节被原样塞进 PNG 通道，首字节不是 PNG 签名 → 报「不是合法 PNG」。现在 PNG 直通，JPG/WebP 由 canvas 自动转 PNG（最长边 1024）。
- **错误被误报成「未检测到 SillyTavern」**：宿主把封面错误包成通用 `build-failed`，客户端没有该码的映射、落到兜底文案。现在非 PNG 封面返回 `bad-cover`；`stErrorText()` 补齐 `bad-cover` / `build-failed` / `no-remote`，未知错误兜底为「角色卡导入失败」。

### 测试

- 新增 `tests/st-import.test.mjs`（59 项）：纯函数 + 照 ST 1.19 真实协议写的假 HTTP 服务（CSRF 会话、世界名 = 上传文件名、从导入 PNG 解 `ccv3` 并断言绑定名），覆盖离线 / 401 / 403 / CSRF / 同名跳过 / 覆盖 / 书失败不导卡 / 库卡 `cardId` / 无书 / 封面。
- 全量 28 个文件、1217 项全绿。

### 生效方式

**宿主 + 客户端都有改动：重启 `dsh web`，再刷新页面。**

## 0.14.2

**库卡模式的共享书按那张卡自己的分组取。** 0.14.1 解绑后，从卡片打开的弹层仍读「工坊当前分组」的书，卡属于别的组时显示错书、绑定也写错。

- 新增 `exportScope()`：库卡按 `meta.groupId`、草稿按当前分组；共享书块、共享书导出、`exportJSON` 的 `groupId`、`exportWorldName()` 全部走它。
- 目标组不同则 `openExport()` 顺带 `cc_getBook` 拉取（按目标 id 丢弃晚到响应），显示 loading 与组名徽章；卡无分组则不显示书、不写绑定。
- **只改客户端：刷新页面。**

## 0.14.1

**导出与「载入」解绑：点哪张卡就导哪张。** 此前卡片上的「导出」导出的是工坊当前草稿，并提示「先载入」。

- 宿主三个卡导出端点新增 `cardId`（按 id 读库、深拷贝后 `normalizeDraft`，不传仍导出草稿；不存在回 `card-not-found`，不静默降级），新增 `exportDraftFor()` 收口两条来源。
- 客户端新增 `exportTarget` 与 `store.exportLibraryCard()`（只读 `cc_getLibraryEntry`）；弹层按目标显示（库卡用卡名、隐藏草稿校验项）。
- **重启 dsh + 刷新页面。**

## 0.14.0

**导出改成独立弹层。** 原先中栏是「校验与导出」整页，滑正文就会撞见一排下载按钮，离开后校验清单也消失。

- 左下角「校验导出」、总览页按钮、卡片「导出」三处入口统一打开 `exportDialog()`（`exportOpen` 在 store，`openExport()` / `closeExport()`，不改 `cur`）；遮罩 + 面板 + ✕ + 点遮罩关闭。
- `cur=3` 只留热更新残留兜底（归一到总览并开弹层）。
- **只改客户端：刷新页面。**

## 0.13.0

**把 CCv3 规范核心与 SillyTavern 兼容层拆成「核心 + 目标适配层」。** 此前 ST 兼容逻辑散在 `index.js`（PNG/CHARX/升级）、`client.js`（世界书转换与 JSON 拼装）、`agent.js`（装饰器与体检）三处，每加一个平台都要在三处找分支。

- 新增 `lib/compat/`：`core.js`（V2/V1 升级、装饰器解析/校验、V2 投影、PNG/CHARX、`lorebook_v3`）+ `adapters/sillytavern.js`（双块 PNG、`{entries}` 世界书、装饰器→ST 字段、绑定、能力审计）+ `adapters/ccv3.js` + `registry.js`（`getTarget` / `listTargets` / `renderCard` / `renderBook`）。
- 宿主新增 `cc_exportJson` / `cc_exportBook` / `cc_listTargets`，PNG/CHARX 导出接 `target`（默认 ST）；客户端删掉自带 ST 转换，改走 RPC。
- 顺带修：autoLorebook 不再写 `@@activate 100`、写入时校验装饰器值域、导出副本写 `extensions.position/depth/role`、共享书补齐 `@@role` 等映射、CRLF 归一，并对 ST 不支持的 `use_regex` / `priority` 显式告警。
- **重启 dsh + 刷新页面。**

## 0.12.4

**0.12.3 只修对了判定层，胶囊仍不消失。** 真实 GUI 取证定位到渲染层订阅时序：`store.isCcMode` 已为 false，胶囊组件却停在首帧旧快照。

- `useStoreSnapshot()` 优先 `useSyncExternalStore`（订阅后会复查快照），老 React 退回 `useState + 订阅`；且必须放在 `useCcPreset` 之前（effect 顺序会丢「切会话清状态」那次 emit）。`Capsule` 渲染条件要求结论归属本会话。
- **只改客户端：刷新页面。**

## 0.12.3

**CC 模式判定重写为「带会话归属的三态状态机」。** 切换会话后胶囊不消失、要再切一次才消失。

- `ccPresetOfValue()` 区分「未知 / 确定没有 / 有值」，未知时绝不沿用上一会话结论、必须问主机；`setSessionId` 在 id 变化时清空归属；写入口只有 `applyCcVerdict`（会话域）与 `applyChromeCc`（根域）。
- **只改客户端：刷新页面。**

## 0.12.2

**品牌视觉：新增插件图标 `icon.svg` 与 README logo。** 设置页「已安装插件」里此前显示宿主默认图标。

- `package.json.icon` 指向新图标；README 中英加 logo。**刷新页面生效。**

## 0.12.1

**dsh `0.2.2-rc.1` 必须适配：CC 模式原本会整份 broken。** 上游 `dsh-tool-subagent-control` 删掉 `./list-agents` 子入口（并入主模块），预设里留着该行 → `auditRows` 判 failed → `record.broken`。

- 预设删掉该行；`dsh-tool-subagent` 的 `modelSelectionSettings` 拆成 `modelSelection` + `modelDiscovery`（两代双写）；兼容矩阵补 `0.2.2-rc.1`。
- **重启 dsh。** 隔离实例 E2E 全绿、客户端 DOM 实测通过。

## 0.12.0

**破坏性：兼容下限抬到 dsh `0.2.0-rc.2`，0.1.x 整条线不再支持。** 插件此前的两代预设投递（随包声明行 + 挂载时写 `.agent-presets/`）只为 0.1.5 / 0.1.6 存在，却要维护两份清单与一整套安装子系统。

- 删 `presets/cc/`（旧目录模板）与宿主半安装子系统（`installCcPreset` / `planPresetInstall` / `supportsDeclaredPresets` / 安装记录侧车 / 两个开关）；`presets/cc.patch.yml` 成为唯一载体，`apply()` 零写盘。
- `package.json`：`dsh.compatibility.dsh` → `>=0.2.0-rc.2`，`dshReleases` 删 0.1.x 条目；测试收敛并新增两道防回流源码守卫。
- **行为变化**：0.1.x 上装新版后 CC 模式会从 roster 消失；老机器残留的 `.agent-presets/cc` 不读不写不删，可手动删除。
- **重启 dsh。**
