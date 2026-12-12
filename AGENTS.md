# AGENTS.md — 给在本仓库工作的 Agent 的说明书



`@xia-sc/dsh-cc-studio`：DSH（DeepSeek Harness）插件，CCv3 角色卡工坊。输入框上方的胶囊 → 全屏工坊；配合 `CC 模式` 预设让 LLM 用 33 个 Tool 先问再填，导出 `JSON / PNG / CHARX`，也可直接推进本机 SillyTavern。用户文档看 `README.md` / `README_EN.md`，历史看 `CHANGELOG.md`（0.12.0 起）。



## 1. 结构



```

lib/index.js       宿主半入口：inject / apply / connection.fetch 注册 / RPC 埋点（234 行）
lib/host/shared.js  共享底座：落盘根 / 原子写 / 内容指纹 / ok·fail 信封（与 agent-runtime.js 逐字同构）
lib/host/log-io.js  日志 IO 与环形缓冲（判定仍在 lib/log.js）
lib/host/validate.js 结构校验 + 内容体检（写盘门禁只看结构，不能合并）
lib/host/drafts.js  草稿：落盘 / rev / origin / 锁 / 备份 / 槽（与 agent-runtime.js 逐字同构）
lib/host/library.js 角色库文件读写与内容指纹
lib/host/groups.js  分组文件读写 + 结构归一化 / 纯函数操作
lib/host/books.js   组级共享世界书（落盘 + 提升/回填纯函数）
lib/host/containers.js JSON / PNG / CHARX 的导入归一化与导出对象
lib/host/st.js      远程导入：探测 / 先书后卡 / 回读核对（平台差异全在 compat）
lib/host/store-ops.js 交叉业务：作用域 / 归属 / 删除与改名的连带维护（库+分组+草稿同时用）
lib/host/mode.js    CC 模式探测（端点表与 apply 都要它，独立成文件避免循环）
lib/host/dispatch.js RPC 端点表：44 个 handler + 信封解析 + 未知端点/异常收口（ENDPOINT_NAMES 可枚举）

lib/agent.js       预设半入口：只做组装（makeTool + 6 个域注册），33 个工具在 lib/tools/ 下

lib/tool-envelope.js 工具返回信封：expectedRev / revDrift / cardName / sanitizeJson 的统一收口

lib/agent-runtime.js 工具半的草稿运行时：落盘根 / rev / 备份 / origin / 锁 / 状态 / 形状（与宿主半同构）

lib/agent-store.js   工具半的卡库 + 分组 + 共享书落盘层（三块互相调用，所以同一文件）

lib/agent-workflow.js 六步完成度判定（state / step / next / hint）

lib/world-consts.js  五维在工具侧的常量：中文维度名 / 英文 key / 单维上限 / autoLorebook 默认形态

lib/tool-contract.js out() 返回信封（33 个工具共用）

lib/time-anchor.js   时间锚定模板（system_prompt / post_history / depth_prompt / 世界书条目）

lib/tools/*.js       33 个工具按域拆：character / world / library / group / book / analysis

lib/client.js      浏览器半：手写 bundle（胶囊 + 工坊 + 插件详情页设置面板）；factory 只能 require("react")

lib/group-layer.js 卡组层：作用域 / 统计 / 体检（纯函数，两半 import；常量与图谱见 relations.js）
lib/relations.js   关系图谱域：类型/标签/标记 + 判定/渲染/拼接（纯函数，两半 import）
lib/hooks.js       未结案钩子检测（纯函数，两半 import）
lib/text-util.js   通用文本工具：asText / squeeze / charsOf / cutChars（canon 与钩子共用）

lib/draft-lock.js  草稿锁判定（纯函数，两半 import）

lib/compat/        兼容层：core.js + adapters/* + registry.js + remote.js（纯函数、零 IO）

presets/cc.patch.yml  预设的声明行（唯一载体；插件不写用户目录）

cordis.patch.yml      宿主组合里的插件行

locale/               插件元数据：zh.json / en.json 只放 meta.title + meta.description + meta.detail（插件管理器在未激活时读它）
docs/                 插件详情页文档：DETAIL.md / DETAIL.zh.md（各一行特性图）+ preview.svg；改了两语言与 files 都要同步

ROADMAP.md            待办与决策记录（不是承诺清单；每条做完就删）

MODULARIZATION.md     代码结构债：文件行数 / 拆分方案 / 风险与验收（与 ROADMAP 分工：那边记功能）

tests/*.test.mjs      回归测试，不随包发布

scripts/              开发脚本：L2 组合快照 / L3 真机 smoke（不随包发布）

tests/harness.mjs     测试共享骨架（check / finish / readRepo / readAgentSource / readHostSource / loadClient）

tests/fixtures/       L2 组合快照（由 npm run fixture:dump 生成）

```



三个入口由 `package.json.exports` 固定：`.` → `lib/index.js`、`./client` → `lib/client.js`、`./agent` → `lib/agent.js`。locale 也由 exports 导出（`./locale/*.json`）并列入 `files`，漏一处 = 本地看着正常、发布后标题描述回退到中文 `description`。改包名要同步 5 处：`package.json.name`、三处加载方、`lib/client.js` 里 `__ModuleLoader__.load({ id })` 的 `id`（宿主按包名精确匹配，对不上整个客户端半加载失败）。



## 2. 硬约束



**没有构建步骤。** `lib/*.js` 是最终产物，直接 ESM。`lib/client.js` 整文件包在 `window.__ModuleLoader__.load({id, factory})` 里，只能用 `React.createElement`（不能 JSX），不能 import 本仓模块。风格是老派 plain JS：`var`、`function`、显式 `try{}catch{}`，不要顺手现代化。改客户端要刷新页面，改宿主/预设要重启 dsh。



**宿主 inject 是硬依赖。** `const inject = ["connection", "agents", "agentPresets"]`；解析不到会一直等待而不报错。可选服务用 `ctx.get("x")` 并自己判空。



**RPC 端点挂在官方 `/api` 共享通道上（0.27.0）。** 插件不自己注册 HTTP 路由：`ctx.connection.fetch.register({ path:"/api/cc-studio", methods:["POST"], requestBody:"buffered", fetch })`。Host/Origin 围栏、会话 cookie 认证、请求体读取与 `maxRequestBodyBytes` 上限全由 Connection 托管（只有 owner Peer 可达）。线协议保持 client-connection 的信封：



- 请求体 `{type:"client-request", rpcId, method, payload}`，`method` 是 dispatch 的端点名（URL 不再编码 endpoint）；响应体 `{type:"server-response", rpcId, result:{ok,value}|{ok:false,error:{code,message,details}}}`。

- 未知端点回 200 + 失败帧（`details.code="unknown-endpoint"`），不是 404；非 JSON content-type 回 415、body 不是 JSON 或信封非法回 400 —— 这三条是插件自己的责任（Connection 只管认证与 body 读取）。

- 非 POST 由 exact-route 分派回落成 404、超限回 413：这是官方语义，**别在插件里重新实现围栏 / readBoundedBody / 48MB 上限**。

- 为什么不用 `connection.rpc.handle()`：它对外部插件不可用（owner 是 connection 自己的 ctx，`owner.webServer` 解析不到）；而且官方源码里 `rpc.handle` 零消费方、`/api` 的 interceptor 被 `typertGateway` 独占 —— 别等它修（见 COMPAT-AUDIT）。

- 为什么不用自建 `ctx.webServer.register({kind:"prefix"})`：能跑，但认证/body/上限全要自己写；0.26.x 及以前就是那样，0.27.0 已迁走。

- 客户端 `lib/client.js` 的 `rpc()` 是唯一传输层（factory 级函数）：同源 `fetch("/api/cc-studio")`，返回值仍是 result 对象；测试用 `tests/harness.mjs` 的 `installClientRpc()` 在全局 fetch 上打桩。

- 改协议前先对 `@deepseek-ai/dsh-client-connection` 的 `createSharedFetchHandler` 与 `HostConnectionFetch` 类型。



**预设只有一层声明。** 唯一载体是 `presets/cc.patch.yml`（`dsh.bundle.patch` 第 2 层），插件**不往用户目录写任何预设文件**；`apply()` 零写盘。`tests/preset-install.test.mjs` 钉住行集快照、与目标 dsh 内置 `standard` 的对齐（0.38.1 起有意差异**五处**：persona 文本 / `tool-plugin-manager` 固定 disabled / 末尾 `cc-agent` / 缺 `tool-cordis` / 缺 `tool-document`，全部写进文件注释）、prompt 变量白名单（只有 `provider` / `model`）、写类工具的严格 JSON 规则；persona 的长度与必留锚点由 `tests/persona-budget.test.mjs` 钉住（上限 **1550** 字符 —— 它是**每轮**成本，别再抄一遍工具清单；0.33.0 已把「只在调工具时才需要」的内容搬进工具 description，见 CHANGELOG）。写错一个包名 = 整份预设 `broken`（roster 里看得到「CC 模式」但带诊断、组不出会话）。`0.1.x` 时代的目录安装已整体删除，不要带回来（有源码级守卫）。



**落盘根只有一套。** `dataRoots(sub)` → `[主根, 旧根]`（主根 = `DSH_HOME` 或 `~/.dsh`）：写只写主根，读依次回退。草稿 `cc-drafts/`、角色库 `cc-library/`、分组 `cc-groups/`、共享书 `cc-books/` 全走它。宿主半与预设半各有一份同构实现（`dataRoots` / `safeDraftFile` 必须算出同一路径）。**`CC_NO_LEGACY_ROOTS=1` 时只返回主根**（0.37.0，给「只改 `DSH_HOME`」的隔离实测用，见 §6）—— 所有 `*Dirs()` 都是它的投影，删除侧「遍历两个根」会自动退化成单根。



**测试隔离：三个变量一起改**（`DSH_HOME` + `HOME` + `USERPROFILE`）。只改 `DSH_HOME` 会从 `homedir()/.dsh` 读到真实用户的卡。



**卡组层只有一份实现。** 「卡组」= 分组 + 组级共享书 + 库条目 `meta.groupId`。取数据走 `groupScope()`，取「多少条 / 多少 token」走 `groupMetrics()`，新增体检项往 `GROUP_CHECKS` 加一类；工具里不许自己 `readBookRaw` 拼一套、自己求和、自己 `issues.push`。`include:"summary"` 默认不回正文，`maxCards` 默认 50。



**草稿锁的判定只有一份。** `lib/draft-lock.js`（`normalizeLock` / `isLockStale` / `lockBlocksDraftWrite`）两半共用。LLM 每次写草稿自动上锁（sidecar `<draft>.lock.json`，30 分钟无写入失效）；锁 active 时浏览器写草稿端点被拦，载入/导入只回只读预览；`force:true` 才放行。覆盖型动作前 `backupDraftSync` 备份到 `<draftDir>/backups/`。新增写草稿端点必须接这把锁。
**删除库卡是唯一例外**（0.27.2）：用户已二次确认删除 = 明确放弃这张卡 → 客户端 `clearDraft(true)` 强制清内存 + 强制落盘空卡（`pushDraftToHost(force)` 带 `force:true` 穿锁），并撤掉预览与锁状态；判定用「内存 `currentLibraryId === id`」**或**宿主回包 `originCleared`（刷新页面 / 只读预览时内存里的 id 可能是 null）。别退回「只读时只提示、不清草稿」—— 盘上旧草稿会被 4 秒轮询画回界面，而删除按钮早已 disabled（0.27.2 的用户截图就是这个死锁）。




**诊断日志只有一份实现**（0.28.0；0.36.0 把 IO 移到 `lib/host/log-io.js`）：判定全在 `lib/log.js`（`normalizeLogLevel` / `shouldLog` / `sanitizeLogData` / `formatLogLine` / `shouldRotate` / `parseLogSettings`）；宿主 IO 在 `lib/host/log-io.js`（`<DSH_HOME>/cc-logs/`，超过 512KB 滚成 `.1`，内存另留最近 800 条）；客户端只做「等级过滤 + 队列 + 批量上报」（手写 bundle 不能 import，等级表靠 `tests/log.test.mjs` 逐字比对）。硬规则：**日志只记结构**（端点 / id 前 8 位 / 错误码 / 耗时），**卡名与卡内正文绝不进来** —— 用户会把日志直接贴给作者；新增埋点时 data 只放标量，别传 `draft` / `card`。任何 IO 失败静默（日志不能成为新故障源）；`cc_log` 自身不记（防自激）。
**兼容层只有一份。** 新增平台 = 加 `lib/compat/adapters/<id>.js` + 在 `registry.js` 注册（或 `registerTarget()`）；不许在 `index.js` / `client.js` / `agent.js` 写平台分支。adapter 是纯函数零 IO，路径/字段名/能力矩阵都写在它里面。浏览器半不 import compat —— 导出/转换一律走宿主 RPC。卡导出副本才写平台字段（绑定/投影），草稿与库里的卡一个字节不动。



**远程导入（推给本机 SillyTavern）。** 平台差异只在 adapter 的 `remote` 描述里（探测/CSRF/世界书列表/世界书导入/角色卡列表/卡导入的路径与字段名、默认地址、认证方式）；纯计算在 `lib/compat/remote.js`；宿主只做 IO（`cc_stProbe` / `cc_stImport`）；客户端只按 `cc_listTargets` 里带 `remote` 的目标渲染区块。**先导世界书、后导卡**，卡副本的 `extensions.world` 必须用平台**返回的实际书名**。ST 默认 CORS 拒绝浏览器跨域、CSRF token 与 session cookie 绑定，所以请求必须由宿主代发。**同名卡 / 更新卡**（0.27.1 起，0.38.0 收口）：导入前用 `card.list`（`/api/characters/all`）查重；默认不传 `preserved_name`（ST 按文件存在性加后缀、不覆盖用户已有的卡）。别改回「无脑另存」——ST 删角色后可能用 fallback 重建同名 PNG，那会变成两张同名卡。

要**更新**已有卡时：`overwriteCard:true` + `overwriteAvatar`（显式指名那张的 `avatar`）。
- **多张同名必须指名，不许自动选**：`/api/characters/all` 的返回顺序没有保证，取 `sameCards[0]` 等于撞运气（用户以为在更新 A，实际覆盖 B）。没指名且命中多张 → 回 `st-card-ambiguous` + `candidates`，客户端渲染成可点的一列。
- **为什么只能用 `/import` + `preserved_name`**：`/api/characters/edit` 只走 `charaFormatData(request.body)`（表单字段拼卡），**不吃 `character_book`** —— 拿它更新会把卡内世界书整段丢掉。ST 侧 `getPreservedName()` 把 `preserved_name` 取 `path.parse().name` 后直接当输出文件名（不查重、不加后缀），`writeCharacterData` 原子覆写 `characters/<stem>.png`。
- **覆盖的真实语义**：字段**全量替换**（`importFromPng` 走 `readFromV2()` 重建整卡），但 `chats/<stem>/` 是独立目录、`writeCharacterData` 不碰它 —— **聊天记录保留**。所以覆盖前先 `card.get` 快照旧卡（`card.replaced`：描述字数 / 条目数 / 创建时间）放进回执，别让用户事后才知道丢了什么。

**导入后必须回读**（0.35.0）：`cc_stImport` 在导卡成功后按 ST **实际返回的 `file_name`** 调 `card.get` 读回，用 `lib/compat/verify.js` 逐项核对三处注入 + 卡内世界书条数 + `extensions.world` 绑定 + 书名条目数，结果放进回执的 `verify`。三条硬规则：① **不一致只报告、绝不自动重导**（ST 里那张卡可能已被用户改过）；② 判「书在不在」只能看 `/api/worldinfo/get` 的 `entries` 条数 —— 找不到书它也回 200 + 空对象；③ `/api/characters/get` 读坏卡也回 200 但**没有 `data`**，核对前先确认拿到 `data`（否则会把「读失败」报成「字段全丢」）。核对优先用 `json_data`（PNG 原始 JSON），卡名被 sanitize 只给 warning。



**时间锚定模板只有一份。** `lib/time-anchor.js`（0.34.0 从 agent.js 拆出）的 `TIME_SYSTEM_PROMPT` / `TIME_POST_HISTORY` / `TIME_ANCHOR_RE` 是唯一来源：`cc_patch_character` 在模型漏写时自动写入（显式传了以调用方为准），`cc_validate` 强制检查（缺 system_prompt 锚点 / post_history 自检 / first_mes 时间戳 = error）。ST 侧 `system_prompt` 替换 `main` 段、`post_history_instructions` 替换 `jailbreak` 段，两个 `prefer_character_*` 开关默认开；模板里保留 ST 默认基础句。客户端与文档不要复制模板。



`data.extensions.depth_prompt`（Character's Note）是 **ST 私有扩展**：ST 每轮注入在最近消息内（默认 depth 4 / role system），其他客户端忽略；`cc_patch_character` 未传 `depthPrompt` 时自动写入。世界书「时间锚定」常驻条目只是卡内书 —— ST 不会自动把 `character_book` 变成世界书（要共享书或手动 Import Card Lore）。变量模式（`timeVariable`）只放 `{{getvar}}` 占位：**卡不能自动写变量**（AI 输出的 `{{setvar}}` 不执行），文档不得承诺「每轮自动注入当前故事时间」。



锚点校验分三档（0.18.0-alpha.2，A+）：`TIME_ANCHOR_RE`（严格 ISO）与 `TIME_ANCHOR_ANY_RE`（任意纪年，1-80 字符）并存 —— ISO 通过；任意纪年通过但 warning；无锚点才 error。`cc_patch_greetings` 的 `startAnchor` 支持任意纪年起锚。别把「自定义纪年」重新判成 error（Issue #6 的回归），也别宣称插件做运行时时间检测。



**设定铁律（canon）只有一份。** `lib/consistency.js` 的 `normalizeCanon` / `deriveCanonDraft` / `auditCanon` / `applyCanon` / `canonText` / `canonFingerprint` 是唯一实现：宿主 `validate` 端点与预设 `cc_validate` 都 import 它。canon 必须**实时派生**，不许往卡里再存第二份摘要（`data.extensions.cc_canon` 只存模型提交/工具派生时用的那一份；派生只在没有时兜底）。**全文只注入一处**（`depth_prompt`）与卡内世界书条目；`post_history_instructions` 只放 `CANON_PH_NOTE` 短句、`system_prompt` 只放 `CANON_SYSTEM_NOTE`（并进时间模板）—— 同一份清单每轮读两遍纯属浪费（实测 12 条约 187 token/轮）。`applyCanon` 必须幂等（靠 `CANON_MARK` 摘掉旧段再拼），且 `at` / `fp` 只在规则真的变化时更新；**但显式传 canon（`explicit:true`）时必须把 `fp` 刷新到当前内容**，否则「改完条目原样重传」会永远清不掉 `canon-stale`（0.19.1 的死循环，见 CHANGELOG）。长度上限（12 条 × 40 字、整段 600 字）是硬约束：长设定在运行期会被模型忽略；**派生的截断结果也必须 ≤ 上限**（省略号占位），否则「派生 41 字 vs 审计 >40 报 error」会让所有存量卡一 validate 就报废（0.19.0 的事故）。派生与覆盖度检查都要跳过三类条目：插件注入的「设定铁律」条目（自我复制）、autoLorebook 条目（与五维同源）、纯规则条目 `isRuleEntry`（`constant` + 「【」开头 / 无 keys + 指令词 / `skipCoverage:true`；后两者可通过工具参数写入）。超预算返回结构化 `budgetHint`，**不要静默跳过 canon 写入**（跳过 = 运行期没有铁律）。**不许宣称插件能自动检出语义矛盾** —— 只做长度 / 重复 / 覆盖 / 极性词可疑这些可计算检查（极性词只收状态词、且同句才算），语义冲突靠人或审稿子代理。



**未结案钩子的判定只有一份。** `lib/hooks.js` 的 `auditOpeningHooks` 是唯一实现（0.36.0 从 `lib/consistency.js` 拆出，consistency 仍 re-export；共用文本工具在 `lib/text-util.js`。宿主 `validateCard` 与预设 `cc_validate` 都 import 它）。它只扫 `first_mes` / `alternate_greetings` / `group_only_greetings` —— **不扫** `mes_example`（few-shot 示例不是当前场景状态）与 `scenario`（设定文档，静态物品多、误报高），这两处排除是刻意的，别顺手加回来。只认强特征词（还X着 / 没收好 / 没关 / 没吃完 / 到一半 / 在煮着 / 食物词+持续状态），结案窗口 = 该段 + 后 2 段；`level:"warning"`、`code:"unsettled-hook"`、**不参与 `valid` 判定**。文案只有一份（返回里的 `message`）。**不许宣称它能消除复读** —— 它只提示开场里的种子，运行期复读靠模型与 ST 侧 DRY / 重复惩罚；也别把运行期「叙事卫生规则」那套（4 处注入 + 独立开关）重新加回来，理由见 CHANGELOG 0.21.0 的「为什么砍掉」。

**审计后的四条硬约束（0.29.5，每条都有实测复现的原始 bug）。**

- **库 id 先过白名单再拼路径**：`safeLibraryId()`（两半逐字同构，`^[A-Za-z0-9_-]{1,64}$`）。id 是**模型生成的工具参数**，`String(id)` 直接 `join` 会让 `"../cc-drafts/x"` 读到/删掉别的会话草稿（审计实测）。**拒绝，不清洗** —— 清洗会撞名（`a/b` 与 `ab` 落同一文件）；`safeGroupId` 的「删字符」语义同理，改它要连撞名一起修。
- **破坏性动作拿不到确认框一律中止**：客户端用 `confirmDestructive(messageKey, t)`（与 `confirmClear` 同层、模块级，`t` 必须由调用方传），别再写回 `if(window.confirm){ … }` —— 内嵌 webview 没有它，确认块会被整块跳过。删卡还连带 `clearDraft(true)`，尤其不能跳过。
- **落盘一律原子写**：`writeFileAtomicSync` / `writeFileAtomic`（`.tmp` + rename，两半同构）。半截 JSON 会被读盘侧的 `catch{}` 静默跳过，表现是「卡从侧栏消失」且无 `.bak`。工具侧覆盖草稿前也必须 `backupDraftSync`（与宿主同构，同一套目录与命名）。
- **`npm test` 是手写清单，新增测试文件必须登记**（`tests/test-registry.test.mjs` 会挡）；宿主 `draftStatusFor` 的 `rev` 是体检报告 key 的另一半，别删；`parseZipEntries` 的 32MB/条目、64MB 总量上限别去掉（CHARX 是不可信输入，只限输入字节挡不住 zip 炸弹）。

**0.29.6 补的三条（P2/P3 收口）。**

- **分组 id 有两层，别合并**：`strictGroupId`（原样合法才放过）用于**外部传入**的端点/工具入口；`safeGroupId`（宽松清洗）只用于内部拼路径与读盘归一化。只靠清洗会让 `"a/b"` 撞进 `ab.json`（读写别人的组），只靠拒绝又会让 `normalizeGroup` 把 id 非法的存量文件归一化成空 id（组消失）。
- **rev 的 CAS 只在 `writeGroup` / `writeBook` 里做**：把「读到的 rev」当参数传进去，检查与写入必须基于**同一次**读盘。别在端点里再比一次 —— 那是 0.29.5 之前的读-改-写竞态。
- **`cc_promoteBook` 的顺序是「先书、后卡」且不许反转**：中途失败是「书有 + 卡也有副本」（重复插入，可清理），反过来是「卡删了、书没有」（真丢数据）。失败用 `partial` + `retryHint` 回执，**不做回滚**（回滚要删书里刚加的条目，而它可能已被其他卡引用）。



## 3. 三个入口要点



### 3.1 宿主 `lib/index.js`
- **端点表在 `lib/host/dispatch.js`**（0.36.0）：44 个 handler 是 `(ctx, args, signal) => result`，
  信封解析 / `unknown-endpoint` / `internal-error` 收口都在那里的 `dispatch()`；入口只做 `connection.fetch` 注册与埋点。
  新增端点 = 往 `ENDPOINTS` 加一项，**不要**再往入口写分支。
- 端点：`validate` / `ping` / `cc_isCcMode` / 草稿 6 个 / 库 6 个 / 分组 7 个 / 共享书 4 个 / 容器导入导出 8 个 / `cc_exportJson` / `cc_exportBook` / `cc_listTargets` / `cc_stProbe` / `cc_stImport`。新增端点必须同时提供客户端入口。

- 三条导入路径（JSON/PNG/CHARX）都走 `normalizeDraft` → `upgradeCardToV3`（V2/V1 自动升级，返回 `upgradedFrom`）；`cc_setDraft` 故意不升级（它是草稿镜像）。

- 草稿槽 key 必须与 Tools 侧一致：浏览器显式传 `sessionId`，回退 `default` 时 `source` 报 `fallback`（前端据此不渲染该槽并告警）。

- 删除库条目要删两个根里的同名副本；导入/载入/覆盖前备份；目标槽非空必须显式 `overwrite:true`。

- 版本号唯一真源是 `package.json`；客户端不硬编码。**不要再加插件更新检查**：0.20.0 起该功能已下架，交给 dsh 0.2.2-rc.1 内置的更新检查，避免重复入口与多余出站请求。
- `cc_promptSession`（0.24.0）：「让模型修」的宿主半。把客户端拼好的一段文本当**用户消息**发进会话 —— 走 `ctx.get("sessionController").prompt({sessionId, content:[{type:"text", text}], requestId}, signal)`，与用户在输入框打字等价（写 durable `user/message`，agent 随即开始跑），**不新增权限**（RPC 围栏照旧）。宿主半不许 import dsh 包，所以服务用 `ctx.get` 取，缺失时回 `no-session-controller`。发送前必须挡住：空文本（`empty-prompt`）、无 sessionId（`no-session`）、超过 `PROMPT_MAX_CHARS`（`prompt-too-long`）；下游 RemoteError 一律包成 `prompt-failed` + `details.remoteCode`，别把原始 code 当端点 code。
- `validate` 返回 `{valid, errors, warnings, structural:{valid,errors}, consistency, canon}`：**`valid` = 能不能导出**（结构 + 内容体检），**`structural.valid` = 能不能写草稿**。
- **`name` 必填属于「导出级」，不属于「写盘级」**（0.35.1）：`cc_setDraft` 调 `validateStructure(draft, { allowEmptyName:true })` —— 清空草稿、以及「新卡先写别的字段还没填名字」都会是空名，以前一律 `invalid-card`，表现是「界面清空了、盘上还是旧卡，重启后旧卡复活」。别把 `allowEmptyName` 删掉；要加新的写盘约束前先问一句「这是不是导出要求」。
- **客户端写盘失败必须可见**（0.35.1）：`pushDraftToHost` 不能只认 `draft-locked` —— 其它 `ok:false`（如 `invalid-card`）也要用 `store.writeFailed` 说出来，否则用户只会看到「改动自己消失了」。

  `cc_setDraft` 的写盘门禁**只看结构**（`structural`），不看内容体检与时间锚定 —— 2026-11 把锚点检查加进 `validateCard` 时，写盘门禁连带变严、工坊自动保存整条链路失败，所以必须分离开。加任何新检查前先问一句：这是「能不能导出」还是「能不能写草稿」。


### 3.2 预设半 `lib/agent.js`



- `inject` = `["tools","agents"]`，注册 33 个 Tool。**返回契约**：顶层只放 `workflow`（`next`/`hint`/`step`/`state`/计数）+ `message` + 可选 `warnings[]`，不许出现 `next`/`hint`/`notice`/`warning` 副本（测试会判失败）。

- 世界书完成态 = ≥5 条且至少 1 条共创（`cc_auto` 条目不算）。

- 写类返回必须带 `cardName` / `cardId` / `draftStatus.sessionKey`；`rev` 在草稿文件里（跨进程唯一真相），盘上 rev 变化要 `revDrift` 重载，`expectedRev` 不符直接拒绝；空改动不落盘、不涨 rev。

- 返回前统一 `sanitizeJson()`（任何嵌套 `undefined` / `NaN` / `-0` 会让整次调用失败）；`changed` 用 `assignIfChanged()`。

- `cc_validate` 通过后必须引导 `cc_release_draft`（persona、终态 `next`、首次上锁 warning 三处都要保留）。

- `cc_validate` 通过（`valid=true`）会**自动落库**（有来源 id 更新原卡、没有就新建；`autoSave:false` 关闭，失败只追加 warning）—— 0.24.3 的用户反馈是「模型忘记保存、切卡就被覆盖」；别改回「只提醒」。返回里的 `savedToLibrary` 是回执。

- `cc_validate` 的 `canon` 参数（0.19.0）：显式传了就用它（`source:model`，写世界书「设定铁律」条目）；没传且卡里没有就 `deriveCanonDraft` 兜底（`source:derived`，**不**写世界书条目）；两者都会把铁律注入 `depth_prompt` / `post_history_instructions` 并写 `system_prompt` 指引。`cc_get_card({digest:true})` 是核对一致性时的小体积入口（整份 draft 会被 pruner 裁剪）。

- **五维单一存储（0.30.0 收读、0.31.0 收写）。** `lib/group-layer.js` 的 `worldEntryOf` / `worldOfData` / `setWorldDim` / `leadingDecorators` / `pruneWorldMirror` 是**唯一实现**。**读**：该维有 `cc_world_ref` 承载条目就取条目正文（`stripDecorators` 掉开头 `@@` 行），没有才回退 `extensions.cc_world`，条目正文为空时也回退（面板内容不能凭空消失）。**写**：有承载条目改条目正文并**原样保留装饰器行**，没有才写 `cc_world`。**保存自愈**（0.31.0）：两份逐字一致（折叠空白同口径）就把 `cc_world` 里那一维摘掉；**不一致不动**（用户卡里已经分叉，删哪一份都是猜，留给漂移探针）；没有承载条目保留。调用点只有四个：预设半的 `setDraft`（所有工具写草稿的单点）、宿主 `cc_setDraft` / `cc_saveToLibrary` / `cc_patchDraft` —— **别再复制这段判定**。

  **硬规则（0.31.0 实测踩过两次）**：`cc_world` 现在**只剩「没有承载条目」的维度**（`autoLorebook:false` 或本组共享书已覆盖时才没有条目，此时正文只能存这里）。所以任何「五维一共几维 / 每维是什么」的地方都**必须用 `worldOfData()` 派生**，绝不能 `d.extensions.cc_world || {}` —— `cc_patch_world` 与工作流的 `workflowStatus` 都曾因此把其余维当成没填：前者第二次重建直接删光它们的条目，后者让写好的卡显示「五维(0/5)」并让 `cc_validate` 报错。客户端是手写 bundle 不能 import，四个函数在 `lib/client.js` 同构（行为对照 `tests/world-single-source.test.mjs`，自愈 `tests/world-single-source-step2.test.mjs`）。删除承载条目时正文**退回** `cc_world`（`cc_delete_lorebook_entries` 回 `worldReturned`），不许随条目丢。`auditWorldEntryDrift` 刻意**直接比两份原文**（不能改成比派生值，否则自证无漂移），`cc_lint_lorebook` / 两半 validate 共用，别再自己逐字比对；`stripDecorators` 也只有那一份。单维上限 `WORLD_DIM_MAX = 4000`：超限截断必须带 warning + 结构化 `worldTruncated`，**不许静默**（Issue #8）。重建 auto 条目时按 ref（旧数据按维度名反查）保留原 keys；`autoLoreAdded` 只报本次新增，存量是 `autoLoreTotal`，跳过原因区分 `caller-disabled` 与 `shared-book-covers-dims`（Issue #9）。导出副本**刻意保留** `cc_world`（0.32.0 评估后的结论：里面只剩 skip 维，剔除等于删内容），导出前用 `cc_preview_export` 的 `worldStorage` / `worldOnlyDims` 逐维说明「这一维在条目里还是只在五维里、后者不会进世界书」—— 别「顺手剔除」，也别在 UI 里承诺五维都会进 ST。
- 与宿主共享同一份草稿文件与同一套落盘根；两半的解析/截断（如 `GREETING_MAX = 10`）必须一致。



### 3.3 浏览器 `lib/client.js`



- **文件很大，先看地图**（0.36.0）：`lib/client.js` 有 `[S1]`–`[S9]` 九个**语义键**分区标记与文件头地图，
  定位用 `rg -n "S7" lib/client.js` —— 标记不写行号所以永不失效。齐全/递增/说明由 `tests/sections.test.mjs` 钉住。
  **不再考虑拆 chunk**（结论见 MODULARIZATION M2）：能懒加载的只有工坊与设置面板，入口仍 3300+ 行，
  而 `require.async` 会让胶囊闪空、chunk 的 rev 只从入口 mtime 派生（改 chunk 要 touch 入口）。
- 三个挂载点：`conversation.input.dock`（胶囊）、`shell.overlay`（工坊）、`plugins.bundle.config`（设置面板，keyed by 包名，渲染在插件详情页）。**不要**再注册 `settings.section`：同一个面板会在设置导航与插件页面各出现一次（0.28.2 起只留详情页）。
- **工坊布局（0.22.0）**：左侧 250px 角色库（选对象，可折叠成 56px 头像条：`»` + 一列头像，点头像即载入，折叠时不渲染文字，组间一条 20px 短横线分隔）+ 顶部横向锚点栏（选章节：总览/角色/五维/世界书/开场/关系/共享书）+ 锚点栏右侧常驻「校验 / 导出 / 保存 / 清空」。七个章节**常驻渲染在同一页**（`section[data-cur]`），滚动容器是 `#cc-scroller`；点击锚点走 `scrollToSection`（**用 rect 差算位置，不能用 `offsetTop`** —— `.sec` 的 offsetParent 不是滚动容器），滚动高亮由 `#cc-scroller` 的 scroll 监听反推（**按顶部 24px 判定，不能用中线** —— 会漏掉 ~300px 高的短章节；监听 effect 依赖 `[s.panelOpen]`，**不能依赖 `[s.cur]`** —— 面板关着时 Workshop 也挂在 overlay 上，首帧拿不到 `#cc-scroller`，打开面板时 `cur` 没变就不会重绑，监听器一次都装不上；点击锚点后的平滑滚动窗口内不反推，滚轮/触摸/按键立即解锁；滚到底直接认最后一节）。**别再退回「左侧导航列 + 分页渲染」**：用户明确说左列占掉了黄金横向空间。0.23.0：重命名 / ＋ 组在动作栏右侧，点击开 `inputDialog` 输入弹框；左侧「⋯」菜单只留「导入」；「另存为新」已删（保存只有 `cc_saveToLibrary` 一条路径）；`renderGroupedList` 已删，关系章节自带「选择分组」下拉；**左栏按分组分节**（组首一行 11px 小字 + 张数 + 可选 📖，组内卡片平铺；组首不可折叠、不可点）—— 0.22.0 曾把分组节标题整块删掉，分组关系当场看不出，别为了「简洁」再删一次。

- CC 模式探测只有 `useCcPreset()` 一份；状态带会话归属（`ccSessionId` / `ccSource`），未知时绝不沿用上一个会话的结论；组件读 store 必须走 `useStoreSnapshot()`，且放在 `useCcPreset` 之前（effect 顺序会丢「切会话清状态」那次 emit）。

- 状态在 `store`（`createStore` + `subscribe/getSnapshot`）；设置存 `localStorage:dsh-cc-studio-settings`。

- 修改写入口先过 `isReadOnly()`（锁 active 或只读预览）；预览期间 `pullDraft` 只更新 `llm*`，不动显示中的草稿。

- i18n：`zh` / `en` 两张表键集必须一致，UI 层不许出现中文字面量；新增文案两边都加。

- 导出是独立弹层（`exportOpen` / `openExport(target)` / `closeExport()`，不改 `cur`）；三个入口（左下角、总览页、已存卡卡片）都打开同一弹层；卡片导出走 `cardId`，不要求先载入。共享书作用域走 `exportScope()`（库卡按 `meta.groupId`，草稿按当前分组）。弹层底部是 ST 导入区块（见 §2 远程导入）。**导出别再变回中栏整页，也别再要求「先载入再导出」。**

- 破坏性动作（清空卡）二次确认在按钮侧；拿不到确认框一律不动数据。
- **草稿「未保存」判定只有一份**（0.24.3 / 0.25.3 / 0.25.4）：`draftFingerprint` / `stableJson` / `draftHasContent` / `draftIsUnsaved` 是唯一判定，`confirmBeforeDiscardDraft` 只在「载入 / 导入会覆盖草稿」时问一句（可先保存再切换；拿不到确认框就中止；锁 active 直接放行）。三条硬约束：① 指纹**必须忽略 `data.modification_date`**（宿主每次 `setDraftFor` 都刷它，载入后轮询把宿主草稿拉回来就会误判成「未保存」），除它以外一个字段都不忽略（模型真写了内容照样拦）；② 两半指纹必须**逐字节同构**（`stableJson` 递归排序键 + 忽略时间戳，`tests/fingerprint-parity.test.mjs` 钉住）—— 库卡文件与草稿槽是两次独立写入、键序不同，用 `JSON.stringify` 直接比会算出两个指纹；③ 基线不能只靠前端内存：`savedFingerprint` 只在「本次页面里载入 / 保存过」时有值，刷新页面或换会话后是空的，所以 `cc_getDraft` 必须回传 `originFingerprint`（库卡内容指纹，4 秒 TTL 缓存，保存 / 删除 / 改名时失效），`draftIsUnsaved` 用它兜底。换会话时旧会话的来源 id 与两个基线要一起清。别改用 rev：前端拿不到草稿文件里的 rev。
- **传输失败绝不允许静默**（0.27.3）：`rpc()`（factory 级）把「端点回 `ok:false`」（连得上，这次不行）与「传输失败」（HTTP 非 2xx / 非信封 / 网络异常）分开——后者一律 `notifyRpcFailure` → `store.rpcError` → 工坊顶部红色横幅（端点 + 错误码 + 重试按钮），连上后自动消失；`rpc()` 必须自带 `catch`，别让网络异常变成 unhandled rejection。`refreshLibrary` 用 `libraryLoaded` 区分「读不到角色库」与「空库」，左栏文案必须分开（以前读不到也显示「还没有已存角色」，用户会以为卡片被自己删光了）。孤儿草稿（库已加载且为空 + 无来源 + 草稿有内容）给「清空草稿」出口；`pullDraft` 把「来源 id 不在库里」当孤儿（`currentLibraryId=null`），别让动作栏「删除」指向一张不存在的卡。

- **「让模型修」的提示模板只有一份**（0.24.0）：`MODEL_FIX_RULES` + `modelFixTail()` 是唯一来源，体检条目（`buildFixPrompt`）与选中即引用的弹框（`buildCustomPrompt`）都调它；规则里那条「只改相关字段、不要重写整张卡」是这段能力的质量核心，别删。入口只在 `isCcMode && currentSessionId` 时可用（非 CC 模式下模型手里没有 cc_* 工具），禁用时必须用 tooltip 说明原因。发送走 `store.promptModel` → `cc_promptSession`，**不要直连 composer、不要操作输入框 DOM**。选中即引用（`quoteBubble()`）只监听 `#cc-scroller` 内的选区、至少 4 个字，位置/字段来源是 `data-cc-ref` —— 新增「可被引用的正文区」时记得给它挂一个 `data-cc-ref`（格式 `data.<字段>` / `character_book.entries[i]`），否则模型拿不到定位。浮条**用 absolute 相对 `#cc-scroller`**（不许用 fixed —— overlay 的 `backdrop-filter` 会把包含块改成 overlay，浮条会飘到窗口左上角，0.24.0 实测踩过）；textarea / input 内的选区 rect 在 Chrome 里全 0，必须回退到元素自身 rect。
- **体检报告只有一处渲染**（0.23.1）：总览章节的 `auditReport()` 按 结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他 六组铺开（`auditGroups()` 归类、`AUDIT_FIX` 提供 `workshop.fix.*` 修法），每条带「去修 →」调 `scrollToSection`。导出弹层只放 `auditDigest()` 摘要 —— 同一份清单别在两处各铺一遍（导出弹层原来是平铺字符串，已删）。结构类问题来自宿主的 `structural.errors/warnings`，**不只**来自 `consistency.issues`；`store.validate` 的快照必须同时留 `valid` 与 `structural`，否则报告里结构组永远是空的。结果还要带 `key = 卡 id#rev`（`store.reportKey()`）：切卡 / 模型改稿后旧结论立刻作废（`setDraftFromHost` 里比对），面板打开时由一个 effect 自动重跑一次（一个 key 只试一次）—— 0.24.2 的教训是「切角色后总览还显示上一张卡的 3 个必须修」。



## 4. 版本兼容



只把**实测过**的 dsh 版本写进 `dsh.compatibility.dshReleases`（精确 SemVer）：

**两处声明，语义不同，都要写**：`engines.dsh` 是**运行时唯一生效**的字段（`@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility()` 只读它，存在时 `peerDependencies` 被忽略；空 / 非法 / `workspace:` 范围恒不满足）；`dsh.compatibility` 是商城与文档用的元数据，运行时一个字节都不读。0.29.2 之前只有后者 —— 等于「声明了兼容，运行时却没声明」，任何版本都放行。下界必须一致，`tests/preset-install.test.mjs` 第 8 节钉住。



| dsh | 状态 | 备注 |

| --- | --- | --- |

| `0.3.0-rc.1` | 当前下限 | 0.38.1 抬到这里（桌面版当前版本）。`engines.dsh` **必须**随之写 `^0.3.0-rc.1` —— 旧声明 `^0.2.2-rc.1` 的上限是 `<0.3.0`，0.3.0-rc.1 落在范围外时插件被**整块跳过**（启动日志 `dsh: skipping profile bundle "@xia-sc/dsh-cc-studio": ... incompatible with dsh 0.3.0-rc.1`），胶囊 / 工坊 / 预设一起消失，而插件管理器里仍显示已安装 `enabled: true`。实测：`npm test` 全绿；L2 dump 顶层 23 行 + 组内 9 行与 0.2.3-alpha.4 快照逐行一致（仅 `dshVersion` / `generatedAt` 不同）；L3 e2e 41 项 0 失败；DOM 实测胶囊 + 工坊渲染、`plugins.bundle.config` 槽 occupant `active`、`pluginInventory/list` 里 `include:dsh-cc-studio` 为 `fiberPhase: active`、`agentPresets/list` 返回 `cc` 无 `broken`。23 条破坏性条目逐条求交集 **0 命中**（`ctx.agents.currentInitiator()` / `agents.get()` / `agentPresets.composedPreset()` / `sessionController.prompt()` 签名均未变）。`standard` 新增 `tool-cordis` / `tool-document` 属能力差异，**有意不补**（CC 模式用不到，工具 schema 是每轮成本） |

| `0.2.2-rc.1` | 已弃用 | 0.26.0 ~ 0.38.0 的下限：声明行世代；`tool-subagent` 只有 `modelSelection` + `modelDiscovery`（旧键 `modelSelectionSettings` 已删）；预设与 rc.1 的 `standard` 逐行对齐（补回 `tool-schedule` / `tool-plugin-market`）。0.38.1 起不再支持 |

| `0.2.2-rc.2` | 已弃用 | 审计通过（隔离实测：宿主 active / RPC 线协议 / 三个挂载点 / 预设 roster 无 broken / `npm test` 全绿）。rc.2 的 `standard` 新增 `tool-office`、`tool-subagent-control` 显式 `interrupt:false`，属能力差异，不 broken；契约包与 rc.1 逐字节可用 |

| `0.2.2-rc.3` | 已弃用 | 隔离实测通过（L2 dump 顶层 23 行 + 组内 9 行、L3 全链路、预设用到的 28 个包名含 `/tools` 子入口在 asar 里全部可解析）。rc.3 的 `standard` 另有 `skill-filesystem.customSkillDirs`（依赖 rc.3 才有的 `baseUrl`），与 `tool-office` / `interrupt:false` 一样属能力差异，**不补**（加了会让下限 rc.1 整份预设 broken） |

| `0.2.3-alpha.2` | 已弃用 | 插件 0.28.1 时的桌面版版本，隔离实测通过：运行时三个客户端挂载点 `active`、L2 dump 与 rc.1 快照逐字节一致、L3 全链路 0 失败。alpha.1 的 Node 下限（24.22.3 / 26.13.1）由桌面版内置 Node 恰好满足；alpha.2 自身没有独立破坏性条目 |

| `0.2.3-alpha.3` | 已弃用 | 桌面版当前版本，插件 0.29.1 隔离实测通过：三个挂载点 `active`、L2 与 rc.1 快照逐字节一致、L3 29 项 0 失败、`agentPresets/list` 返回 `cc` 无 `broken`。31 条破坏性条目只命中工具注册表改根与 React 19（均通过）；`tool-document` / `tool-cordis` 等 standard 新增行属能力差异，不补 |

| `0.2.3-alpha.4` | 已弃用 | 桌面版当前版本，插件 0.29.3 隔离实测通过：三个挂载点 `active`、L2 与 rc.1 快照逐字节一致（仅 `dshVersion` / `generatedAt` 不同）、L3 29 项 0 失败、`agentPresets/list` 返回 `cc` 无 `broken`。24 条破坏性条目逐条求交集 **0 命中**。另实测确认 `SessionPromptRequest.mode` 已是必填（`cc_promptSession` 于 0.29.3 补上）|

| `0.2.0-rc.2` / `0.2.1-rc.2` / `0.2.1-rc.3` / `0.2.1-rc.5` | 已弃用 | 0.26.0 起不再声明，也不再为它们双写旧键或省行；README 的「未实测 / 已弃用」白名单保留这些 token，便于回溯 |



0.2.x 那几行标「已弃用」= 曾经实测通过、但 0.38.1 抬下限后不再声明也不再支持（想继续用那些版本请留在插件 0.38.0）；记录保留是为了回溯当时的审计结论。

没测过的版本只进 README 的「未实测」白名单，不进矩阵。升级时：`dsh --profile <名字> --dump-config` 看组合（不 mount）；diff 契约包与预设块；对目标版本的 `standard.patch.yml` 逐行对；最后按 §6 做隔离实测。每次审计的踩坑与可复现命令骨架记在 [COMPAT-AUDIT.md](./COMPAT-AUDIT.md)。



## 5. 日常改动规则



- **每个 bug 都要回归测试 + CHANGELOG 顶部一条**：现象 → 根因 → 修法 → 生效方式（重启 dsh / 刷新页面 / 两者）。

- 预设行只改 `presets/cc.patch.yml`，并同步 `tests/preset-install.test.mjs` 第 3 节行集快照。

- 改落盘路径两半同步（`dataRoots` / `safeDraftFile`）；卡组逻辑只动 `lib/group-layer.js`；兼容层只动 `lib/compat/`。

- **版本号规则（SemVer）**：`X.Y.Z` —— `X`（主版本号）只在**不兼容的 API 或架构变更**时递增，且在 dsh 发布 `1.x.x` 之前**保持 `0`**；`Y`（次版本号）在**新增功能**时递增；`Z`（修订号）**只在修 Bug 或做兼容性优化**时递增。拿不准时问一句：这次改动是「给用户新增了能力」还是「修坏的东西 / 对齐上游」——前者动 `Y`，后者动 `Z`；只改文档、测试、注释不动任何位。（历史例外：`0.20.1` 在规则确立前把 locale 元数据按修订号发过，不再重发；此后严格执行。）

- 版本三处同步：`package.json`、`README.md` / `README_EN.md`、`CHANGELOG.md` 顶部小节。`lib/agent.js` 的 `BUILD` 也要同步（有测试钉住）。

- **文档保持简短**：本文件与 README 不写会随代码漂移的精确计数（行数、断言总数、端点个数、词表键数）；需要时以 `npm test` 输出与源码为准。CHANGELOG 只保留最近几个版本（当前从 0.12.0 起），更早的看 git 历史。

- **新待办写进 `ROADMAP.md`**（不是承诺清单，写清现状/价值/方案/待拍板/成本）；做完就删掉那一条。评估里的「明确不做」也留在那里，避免同一个想法被重新提一遍。

- manifest 契约（STORE 门禁）由 `tests/preset-install.test.mjs` 钉住：canonical `repository`、`engines.node`、完整 SemVer 的 dshReleases、零依赖、无 install 脚本、`files` 非空、宿主/预设半只 import `node:` 与相对路径。不要为商城扫描改运行时代码。

- **发布日志与文档里不出现任何真实卡名 / 玩家名 / 本机路径 / 具体会话 id**（用户明确要求，之前几次发版都踩过）：CHANGELOG、README 与由它们抽取的 Release 正文一律写成「那张卡」「<角色名>1.png」「<本机路径>」「session-<id>」这类占位；**已经发出去的 Release 正文也要一并改**（`gh release edit <tag> --notes-file <file>`）—— 只改仓库不够，Release 是公开的。`tests/privacy-scrub.test.mjs` 在 `npm test` 里会挡，它只认可泛化的形态、**不硬编码任何卡名**（仓库是公开的，名单本身也是泄露）。
- 发布走 CI：打 `v*` tag → `npm test` → `npm publish --provenance` → Release（正文由 `.github/scripts/release-notes.mjs` 从 CHANGELOG 该版本小节抽取，所以顶部小节要写好）。发版前三处版本号 + commit + tag。发布后有传播延迟（实测 **5-8 分钟**：CI 显示 `+ pkg@version` 后 registry 仍可能查不到，以 `registry.npmjs.org` 的 `time` 字段为准），别重发；`--dry-run` 不验证 OIDC。

- 不过 `dist/*.zip`（历史归档）；保留中文注释（它们解释「为什么」和踩过的坑）。



## 6. 本地验证



```bash

npm test    # 全部测试文件串行；全绿才算过

```



测试只跑纯函数与源码守卫（不启动 dsh、不写真实用户目录），所以还要手工验证：



- **改测试**：统一用 `tests/harness.mjs`（`check` / `finish` / `readRepo` / `readAgentSource` / `readHostSource` / `createFakeReact` / `loadClient`），新测试不要再抄汇总块或假 React；**测试里不许 spawn 子进程**（禁子进程的沙箱 / 受限 CI 会 `EPERM`，`release-notes` 曾因此跑不完），需要子进程的验证放 L3 的 `scripts/e2e-smoke.mjs`。

- **L2 组合快照**：改 `presets/cc.patch.yml` 后跑 `npm run fixture:dump`（要本机 dsh；CI 用 `--if-installed` 跳过）重生成 `tests/fixtures/preset-composition.json`，否则 `tests/preset-composition.test.mjs` 会红 —— 它钉的是「这份 patch 在目标 dsh 上真能组合出来」。

- **L3 真机 smoke**：`npm run e2e` 起真实 web、换 cookie、走 RPC / 写草稿 / 导出，并验客户端资源：boot 的 entry URL 取到的是 `__ModuleLoader__` 外壳、批次 `rev` 改坏必须 404、主资源 200；0.29.5 起还覆盖审计面（日志表头无绝对路径 / `draftStatus.rev` / 库端点拒绝 `../` 穿越 / 无 `.tmp` 残留 / 载入回包带 `backup`）。不进 `npm test`，没装 dsh 时加 `--if-installed`。工作区有低完整性标签时用 `CC_E2E_ROOT=<临时目录>` 起实例。

- **CI**：`.github/workflows/e2e.yml`（手动触发）在 ubuntu-latest 上 `npm i -g @deepseek-ai/dsh`（Node 24），再用 `DSH_EXE` / `DSH_BIN` 跑上面两条；`publish.yml` 不跑 L2 重生成与 L3。

- **DOM 三挂载点**：`npm run e2e` 只验到 boot 清单与 RPC；要看真渲染，用 Playwright MCP 打开实例的 token URL（`node scripts/e2e-smoke.mjs --keep` 保留实例后手工起 web），按「选工作区 → 选 CC 模式 → 胶囊出现 → 点开工坊 overlay → 插件详情页看设置面板与特性图」看。2026-11 实测三处都在（见 ROADMAP 4.1）。

- **改宿主/客户端**：重启 `dsh web` + 刷新页面。客户端资源 URL 含 `??` 与批次 `rev`，缺一个就 404。

- **改预设**：只改 `presets/cc.patch.yml`，重启即生效；用 `node tests/preset-install.test.mjs` 看行集/变量白名单。

- **验证预设没 broken**：`dsh --profile <名字> --dump-config` 确认 `preset-cc` 被组合进来，再看 GUI「Agent 预设」或 `POST /api/pluginInventory/list`（带 `broken`）。

- **验证 RPC**：`/` 与 `/api/cc-studio` 都受会话 cookie 保护；用 `dsh web` 打印的 token 访问 `/?token=…` 换 cookie，再带信封 POST 到 `/api/cc-studio`（`method` 在信封里）。

- **整套隔离实测**：三个环境变量指向临时目录，建 `profiles/<名字>/package.json` 声明 `dsh.profile.bundles`，把本仓库 symlink 进 `node_modules/@xia-sc/dsh-cc-studio`，用目标 dsh 版本启动 `web --no-open --port <空闲端口>`，再用 playwright/curl 验三个挂载点与关键流程。沙箱/asar 环境下的具体做法（复制代替 symlink、cmd 重定向日志、token 换 cookie、预置 workspace.json 等）见 [COMPAT-AUDIT.md](./COMPAT-AUDIT.md)。

  **首选 `dsh_web_isolated_login({ install:["link:<本仓库绝对路径>"] })`**（独立临时 DSH_HOME，测完 `dsh_web_isolated_stop`），比手工建 profile 省事。⚠️ 它**只改 `DSH_HOME`**，`homedir()` 仍指向真实用户目录 —— 启动前**务必设 `CC_NO_LEGACY_ROOTS=1`**（0.37.0：`dataRoots` 只返回主根），否则读会看到真实用户的组/卡名，而 `deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync` 是「删两个根里的同名副本」，**会删到真实数据**。详见 [COMPAT-AUDIT.md](./COMPAT-AUDIT.md) 的「0.2.3-alpha.4 复测」踩坑 ②。
