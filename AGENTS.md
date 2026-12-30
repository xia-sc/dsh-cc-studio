# AGENTS.md — 本仓库 Agent 必读

`@xia-sc/dsh-cc-studio`：DSH（DeepSeek Harness）插件，CCv3 角色卡工坊。输入框上方胶囊 → 全屏工坊；配合「CC 模式」预设让 LLM 用工具先问再填，导出 `JSON / PNG / CHARX`，也可直接推进本机 SillyTavern。

**本文件每轮都会载入，所以只留「不知道就会改坏」的规则。** 细节、理由、踩坑史在 [`AGENT-NOTES.md`](./AGENT-NOTES.md)（按需读）；待办 [`ROADMAP.md`](./ROADMAP.md)；结构债 [`MODULARIZATION.md`](./MODULARIZATION.md)；兼容审计 [`COMPAT-AUDIT.md`](./COMPAT-AUDIT.md)；用户文档 `README.md` / `README_EN.md`。

## 1. 改东西落在哪

| 要改的 | 位置 |
| --- | --- |
| 宿主 RPC | `lib/host/dispatch.js` 的 `ENDPOINTS`（所有 handler 在这里）；`lib/index.js` 只做 `connection.fetch` 注册与埋点，**不要再往里写分支** |
| 宿主业务 | `lib/host/{shared,validate,drafts,library,groups,books,containers,st,store-ops,mode}.js` |
| 预设工具 | `lib/tools/*.js`（按域拆）；`lib/agent.js` 只组装；运行时 `agent-runtime.js` / `agent-store.js` / `agent-workflow.js` / `tool-envelope.js` / `tool-contract.js` |
| 浏览器 | `src/client/*.js`（32 个分区源文件，`S7.3` 式子键；改完跑 `npm run build:client` 拼成 `lib/client.js`，产物入库、由 parity 测试钉住。**改界面先看 `CLIENT-MAP.md`，只读相关子键那几百行**） |
| 两半共用纯函数 | `group-layer.js`（卡组 + 五维）、`consistency.js`（canon）、`hooks.js`（未结案钩子）、`relations.js`、`text-util.js`、`draft-lock.js`、`time-anchor.js`、`log.js`、`compat/` |
| 预设声明 | `presets/cc.patch.yml`（唯一载体） |

三个入口由 `package.json.exports` 固定（`.` / `./client` / `./agent`）。

## 2. 硬约束

**宿主/预设半无构建；客户端有拼接构建。** `lib/index.js` 等直接改，是直接 ESM；客户端源码在 `src/client/*.js`，`npm run build:client` 按文件名顺序拼成 `lib/client.js`（产物仍入库，`tests/build-parity.test.mjs` 挡「改了源没重建 / 手改产物」）。客户端整文件仍在 `window.__ModuleLoader__.load({id, factory})` 里，只能用 `React.createElement`，不能 JSX、不能 import 本仓模块；风格保持老派 plain JS（`var` / `function` / 显式 try-catch），别顺手现代化。改客户端：改源 → build → 刷新页面；改宿主/预设：重启 dsh。

**宿主 `inject` 是硬依赖**：`["connection","agents","agentPresets"]`，解析不到会静默等待；可选服务用 `ctx.get()` 自判空。宿主半与预设半不许 import dsh 包。

**RPC 走官方共享通道**：`ctx.connection.fetch.register({ path:"/api/cc-studio", methods:["POST"], requestBody:"buffered", fetch })`；线协议信封 `{type:"client-request", rpcId, method, payload}` / `{type:"server-response", rpcId, result}`。围栏、cookie 认证、body 上限全由 Connection 托管 —— **别自己重写**，也别用 `connection.rpc.handle()` 或自建 `webServer.register({kind:"prefix"})`。

**预设只有一层声明**：`presets/cc.patch.yml`，`apply()` 零写盘，不往用户目录写预设文件。与目标 dsh 内置 `standard` 有**有意差异七处**（persona 文本 / `tool-plugin-manager` 固定 disabled / 末尾 `cc-agent` / 缺 `tool-cordis` / 缺 `tool-document` / 缺 `tool-cua` / 缺 `progress-updates`），写在文件注释里。persona 上限 2160 字符（它是每轮成本，别再抄工具清单；写卡前置确认门禁不可删）。

**写卡前置确认门禁（0.41.0，0.41.1 起逐项询问）**：写卡前先逐项核对用户需求中的姓名、性别等基础信息；缺任一项就停下，用 DSH 当前提供的 `ask_user_question`（预设已有的 `tool-ask-user` 行，阻塞式）**一次只问一项**（一次调用只放 1 个问题），答完一项再问下一项；每题先给模型的具体建议选项（首项推荐并标 `(Recommended)`），也接受卡片自由输入（`selected`/`custom` 都算回答）。不要把缺失清单倒成一大段或堆在正文里；全部确认前不写卡、不调写工具、不自行设定/填写、不输出草稿；选项只是待确认建议，未回答前不写入或当默认值；跳过/取消不算回答或授权。只有用户明确说“自由发挥/由你设定”某项才可代设（按项生效，“随便/跳过”不算授权）；写明内容原样使用，未提及的其他设定不得补写。persona 最前、第 1/2/3/4/5 步工具 description、`workflow.next` 三处必须一致，旧“随便/跳过也要推断补全”与清单式措辞不得回流；测试 `confirmation-gate` / `persona-budget`。它是提示词门禁，不是 RPC 硬拦截。

**落盘根只有一套**：`dataRoots(sub)` → `[主根, 旧根]`，写只写主根、读依次回退；`cc-drafts/` `cc-library/` `cc-groups/` `cc-books/` 全走它，两半同构（`dataRoots` / `safeDraftFile` 必须算出同一路径）。`CC_NO_LEGACY_ROOTS=1` 时只返回主根 —— **隔离实测必设**。测试隔离要同时改 `DSH_HOME` + `HOME` + `USERPROFILE`。

**落盘与安全**：一律原子写（`.tmp` + rename）；覆盖草稿前 `backupDraftSync`；库 id 先过 `safeLibraryId`，外部传入的分组 id 用 `strictGroupId`（宽松的 `safeGroupId` 只用于内部拼路径与读盘归一化）—— id 是模型给的参数，`../` 会读到别人的数据；破坏性动作拿不到确认框一律中止（用 `confirmDestructive`，别写 `if(window.confirm)`）；rev 的 CAS 只在 `writeGroup` / `writeBook` 内做（检查与写入基于同一次读盘）；`cc_promoteBook` 顺序固定「先书后卡」，失败只回 `partial`、不回滚；CHARX 是不可信输入，`parseZipEntries` 的单条目 / 总量上限别去掉。

**单一实现，不许复制第二份**（都有测试钉住）：canon（`consistency.js`）、未结案钩子（`hooks.js`，只扫 `first_mes` / `alternate_greetings` / `group_only_greetings`，不扫 `mes_example` / `scenario`）、卡组与五维（`group-layer.js`：取数据走 `groupScope()`、统计走 `groupMetrics()`、新体检项进 `GROUP_CHECKS`）、草稿锁（`draft-lock.js`）、未保存判定（`draftFingerprint` 等，两半逐字节同构且**必须忽略 `modification_date`**）、时间锚定模板（`time-anchor.js`）、日志判定（`log.js`）、客户端里的体检报告与「让模型修」模板、兼容层（`compat/adapters/<id>.js` + `registry`，入口文件不许写平台分支）。

**判断五维必须用 `worldOfData()` 派生**，绝不能 `extensions.cc_world || {}`（那里只剩没有承载条目的维度）；写五维只有四个调用点（预设 `setDraft` + 宿主 `cc_setDraft` / `cc_saveToLibrary` / `cc_patchDraft`）。

**能写盘 ≠ 能导出。** `cc_setDraft` 只过 `validateStructure(..., {allowEmptyName:true})`；`name` 必填属导出级。加任何新检查前先问：这是「能不能导出」还是「能不能写草稿」。写草稿失败（任何 `ok:false`，不只 `draft-locked`）必须用 `store.writeFailed` 说出来；传输失败（非 2xx / 非信封 / 网络异常）必须走 `notifyRpcFailure` 红横幅 —— 都不许静默。

**工具返回契约**：顶层只放 `workflow` + `message` + 可选 `warnings[]`；写类带 `cardName` / `cardId` / `draftStatus.sessionKey`；`expectedRev` 不符直接拒绝、盘上 rev 变化回 `revDrift`、空改动不落盘不涨 rev；返回前统一 `sanitizeJson()`。`cc_validate` 通过须引导 `cc_release_draft`，且会自动落库（`autoSave:false` 关闭）。

**canon 全文只注入一处**（`depth_prompt` + 卡内世界书条目），`post_history_instructions` / `system_prompt` 只放短句；`applyCanon` 幂等，显式传 canon 时必须刷新 `fp`；长度上限（12 条 × 40 字 / 整段 600 字）是硬约束，派生的截断结果也必须在上限内，超预算回 `budgetHint`，不许静默跳过。

**日志只记结构**（端点 / id 前 8 位 / 错误码 / 耗时）：卡名与卡内正文绝不进日志，新埋点的 data 只放标量；IO 失败静默。

**ST 远程导入**：先导世界书后导卡，卡副本的 `extensions.world` 用平台**返回的实际书名**；默认不传 `preserved_name`；同名多张必须由用户指名（`st-card-ambiguous` + `candidates`，不许取 `sameCards[0]`）；更新已有卡只能走 `/import` + `preserved_name`（`/api/characters/edit` 会丢卡内世界书），覆盖前把旧卡快照放进回执；导入后必须按实际 `file_name` 回读核对，**不一致只报告、绝不自动重导**。

**客户端几条死守**：改界面按 `CLIENT-MAP.md` 定位、只 `rg` 到相关子键再读几百行（`tests/sections.test.mjs` 会挡子键腐化），别通读整个文件；组件读 store 走 `useStoreSnapshot()` 且放在 `useCcPreset()` 之前；`scrollToSection` 用 rect 差不用 `offsetTop`，高亮监听依赖 `[s.panelOpen]` 且按顶部 24px 判定；不拆 chunk；导出是独立弹层（不要求先载入）；设置面板只挂 `plugins.bundle.config`（别再注册 `settings.section`）；分组管理入口在左栏 📁 图标；工坊保持「左栏 + 顶部锚点栏 + 七章节常驻单页」，别退回分页渲染；`quoteBubble` 浮条用 absolute 相对 `#cc-scroller`；i18n 两表键集一致、UI 不许中文字面量；改写入前先过 `isReadOnly()`。

**对外不得宣称**：自动检出语义矛盾、消除复读、每轮自动注入故事时间、五维都会进 SillyTavern —— 插件只做可计算检查，`character_book` 不会自动变成世界书。

## 3. 验证

```bash
npm test              # 纯函数 + 源码守卫，全绿才算过
npm run build:client  # 改过 src/client/*.js 后重建 lib/client.js（忘了会被 parity 测试挡）
npm run fixture:dump  # 改 presets/cc.patch.yml 后必须重生成 L2 快照
npm run e2e           # L3 真机 smoke（需本机 dsh；不进 npm test）
```

- 新测试文件必须登记到 `package.json` 的 `test` 清单（`tests/test-registry.test.mjs` 会挡），统用 `tests/harness.mjs`，**测试里不许 spawn 子进程**（放 `scripts/e2e-smoke.mjs`）。
- 每个 bug 修完要加回归测试 + `CHANGELOG.md` 顶部一条（现象 → 根因 → 修法 → 生效方式）。
- 隔离实测用 `dsh_web_isolated_login({ install:["link:<本仓库绝对路径>"] })`，**启动前必须 `CC_NO_LEGACY_ROOTS=1`**（否则删除类端点会删到真实用户数据），测完 `dsh_web_isolated_stop`。
- 改预设后看 `node tests/preset-install.test.mjs`（行集快照 / 变量白名单）；验证预设没 broken 用 `dsh --profile <名字> --dump-config` + `pluginInventory/list`。

## 4. 版本与发布

SemVer：`X` 只在架构/不兼容变更时动且 dsh 出 `1.x` 前保持 `0`；新增能力动 `Y`；修 bug / 兼容对齐动 `Z`；只改文档测试不动任何位。版本三处同步：`package.json`、`README.md` + `README_EN.md`、`CHANGELOG.md` 顶部小节，外加 `lib/agent.js` 的 `BUILD`（测试钉住）。

`engines.dsh` 是运行时**唯一生效**的兼容字段；`dsh.compatibility.dshReleases` 只是商城元数据：两处都要写、下界一致。只写**实测过**的版本。

发布走 CI：三处版本号 + commit + 打 `v*` tag → `npm test` → `npm publish --provenance` → Release（正文由 CHANGELOG 该小节抽取）。registry 有 5-8 分钟传播延迟，别重发。**仓库、CHANGELOG、README 与已发布的 Release 正文里都不许出现真实卡名 / 玩家名 / 本机路径 / 会话 id**（`tests/privacy-scrub.test.mjs` 会挡）。

## 5. 文档纪律

本文件与 README 不写会漂移的精确计数（行数 / 断言数 / 端点个数）；新待办写进 `ROADMAP.md` 且做完就删，「明确不做」的结论也留在那里；保留中文注释（解释「为什么」）；不提交 `dist/*.zip`。
