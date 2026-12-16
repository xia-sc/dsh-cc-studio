# CLIENT-MAP.md — 改界面时的定位索引

客户端源码在 `src/client/`：**32 个分区文件，每个 60–546 行**。`lib/client.js` 是 `npm run build:client` 拼出来的产物（别手改，parity 测试会挡）。

**不要通读**：先在这张表里找到要改的东西，再用 `node scripts/read-section.mjs S7.9 --range` 拿到文件与行号，只读那一段（单次改动通常只需要读一到两个文件）。

子键标记写在 `lib/client.js` 的注释里（`// [S7.3] …`），齐全与顺序由 `tests/sections.test.mjs` 钉住。标记不含行号，所以永不失效。

## 1. 业务 → 子键

| 要改的东西 | 先读 | 通常还要看 |
| --- | --- | --- |
| 输入框上方的胶囊（显示 / 收起 / 点击展开） | `S6` Capsule | `S5.3` useCcPreset · `S9` apply |
| 工坊开关、滚动高亮、选区引用、4 秒轮询 | `S7.1` 骨架 | `S4.2` setPanel·setCur · `S9` |
| 顶部锚点栏、「校验 / 导出 / 保存 / 清空」 | `S7.2` 导航 | `S4.1` `S4.2` · `S7.5` |
| 左侧角色库 / 分组分节 / 折叠成头像条 | `S7.9` 左栏 | `S4.10` 卡库动作 · `S7.10` |
| 分组管理弹层（新建 / 改名 / 删除） | `S7.10` | `S4.8` openGroupAdmin · `S4.2` |
| 分组选择+关系章节的联动 | `S7.8` 章节渲染 | `S4.8` openRelations |
| 总览页（完成度 / 体检入口 / 实时预览） | `S7.8` 章节渲染 | `S7.7` 体检报告 |
| 角色 / 五维 / 世界书 / 开场 / 关系 / 共享书 各章节 | `S7.8` 章节渲染 | 五维 `S4.4` · 世界编辑 `S4.8` · 共享书 `S4.9` |
| 导出弹层（三入口 / 摘要 / ST 区块） | `S7.5` 导出页 | `S7.7` auditDigest · `S4.7` 导出动作 |
| ST 导入区块（探测 / 覆盖 / 核对结果） | `S7.4` | `S4.9` ST 远程 · 宿主 `lib/host/st.js` |
| 「让模型修」弹框 / 选中即引用浮条 | `S7.6` | `S4.6` promptModelError · `S4.9`（会话） |
| 体检报告分组与「去修 →」 | `S7.7` | `S4.3` reportKey · 宿主 `validate` |
| 插件详情页设置面板 | `S8` SettingsView | `S4.5` 设置项 · `S5.1` 样式 |
| 单元测试用的假 React / 渲染断言 | `S5.3` `S6`-`S8` | `tests/harness.mjs` `loadClient` |

## 2. 横切的东西

| 要改的东西 | 位置 |
| --- | --- |
| 中文 / 英文文案 | `S2.1` / `S2.2`（两表键集必须一致） |
| 颜色、间距、圆角、动效 | `S5.1` 样式表 `S` |
| 状态字段与动作（store 方法） | `S4.1`–`S4.10`（按动作名 rg，如 `function refreshDraft`） |
| RPC 传输、错误横幅、诊断日志 | `S1` |
| 章节标题与顺序 | `S7.8` 的 `SECTION_META` |
| 滚动定位与锚点高亮 | `S7.1` 的 `scrollToSection` / scroll effect |
| 未保存判定与切换确认 | `S3`（指纹）+ `S4.10`（saveFingerprint / 清空） |
| 三个挂载点与依赖注入 | `S9` |
| 数据从哪来 | 一律走 `S4` 的 store 动作 → 宿主 `lib/host/dispatch.js` 端点 |

## 3. 阅读与改动规则

- **一次改动只读相关子键**：`node scripts/read-section.mjs S7.9`（或 `--range` 后直接用 read 工具读那个文件的区间）。需要跨区时先读本表对应行。
- **改文案**：只 `rg` 键名（如 `"workshop.world"`），不要读 `S2` 整张词表；两张表都要加。
- **改样式**：`S5.1` 是 CSS 字符串，键名即组件名（`S.capsule` / `S.overlay` …）。
- **改行为**：先确认动作在 `S4` 的哪个子键，再看渲染方（`S6`–`S8`）怎么调它。
- 新增一大块界面时：在 `S7.8` 加章节分支 + 在 `S7.1` 的 `SECTION_META` 加标题 + 在 `S7.9`/`S7.2` 加入口，三处都在本表的既有行里。
- 改完 `npm run build:client` 再刷新页面（忘了会被 `tests/build-parity.test.mjs` 挡）；`npm test` 里 `sections.test.mjs` 挡子键腐化、`size-budget.test.mjs` 挡单文件超 600 行。
