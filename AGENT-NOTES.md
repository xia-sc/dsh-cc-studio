# AGENT-NOTES.md — 细节、理由与踩坑史

`AGENTS.md` 是每轮都会载入的约束清单；本文件是它的展开，**不进每轮上下文**，需要时按节跳读。
结构债见 `MODULARIZATION.md`，待办见 `ROADMAP.md`，兼容审计过程见 `COMPAT-AUDIT.md`，面向用户的说明见 `README.md` / `README_EN.md`。

## A. 目录与文件职责

```
lib/index.js        宿主半入口：inject / apply / connection.fetch 注册 / RPC 埋点（234 行）
lib/host/shared.js   共享底座：落盘根 / 原子写 / 内容指纹 / ok·fail 信封（与 agent-runtime.js 逐字同构）
lib/host/log-io.js   日志 IO 与环形缓冲（判定仍在 lib/log.js）
lib/host/validate.js 结构校验 + 内容体检（写盘门禁只看结构，不能合并）
lib/host/drafts.js   草稿：落盘 / rev / origin / 锁 / 备份 / 槽（与 agent-runtime.js 逐字同构）
lib/host/library.js  角色库文件读写与内容指纹
lib/host/groups.js   分组文件读写 + 结构归一化 / 纯函数操作
lib/host/books.js    组级共享世界书（落盘 + 提升/回填纯函数）
lib/host/containers.js JSON / PNG / CHARX 的导入归一化与导出对象
lib/host/st.js       远程导入：探测 / 先书后卡 / 回读核对（平台差异全在 compat）
lib/host/store-ops.js 交叉业务：作用域 / 归属 / 删除与改名的连带维护（库+分组+草稿同时用）
lib/host/mode.js     CC 模式探测（端点表与 apply 都要它，独立成文件避免循环）
lib/host/dispatch.js RPC 端点表：44 个 handler + 信封解析 + 未知端点/异常收口（ENDPOINT_NAMES 可枚举）

lib/agent.js        预设半入口：只做组装（makeTool + 6 个域注册），33 个工具在 lib/tools/ 下
lib/tool-envelope.js 工具返回信封：expectedRev / revDrift / cardName / sanitizeJson 的统一收口
lib/agent-runtime.js 工具半的草稿运行时：落盘根 / rev / 备份 / origin / 锁 / 状态 / 形状（与宿主半同构）
lib/agent-store.js   工具半的卡库 + 分组 + 共享书落盘层（三块互相调用，所以同一文件）
lib/agent-workflow.js 六步完成度判定（state / step / next / hint）
lib/world-consts.js  五维在工具侧的常量：中文维度名 / 英文 key / 单维上限 / autoLorebook 默认形态
lib/tool-contract.js out() 返回信封（33 个工具共用）
lib/time-anchor.js   时间锚定模板（system_prompt / post_history / depth_prompt / 世界书条目）
lib/tools/*.js       33 个工具按域拆：character / world / library / group / book / analysis

src/client/*.js      浏览器半**源码**：32 个分区文件（胶囊 + 工坊 + 插件详情页设置面板），按文件名顺序拼成 lib/client.js
lib/client.js        浏览器半**产物**：由 scripts/build-client.mjs 拼接生成（入库；别手改）
scripts/build-client.mjs 客户端拼接构建（npm run build:client / build:client --check）
lib/group-layer.js   卡组层：作用域 / 统计 / 体检（纯函数，两半 import；常量与图谱见 relations.js）
lib/relations.js     关系图谱域：类型/标签/标记 + 判定/渲染/拼接（纯函数，两半 import）
lib/hooks.js         未结案钩子检测（纯函数，两半 import）
lib/text-util.js     通用文本工具：asText / squeeze / charsOf / cutChars（canon 与钩子共用）
lib/draft-lock.js    草稿锁判定（纯函数，两半 import）

lib/compat/          兼容层：core.js + adapters/* + registry.js + remote.js（纯函数、零 IO）

presets/cc.patch.yml 预设的声明行（唯一载体；插件不写用户目录）
cordis.patch.yml     宿主组合里的插件行
locale/              插件元数据：zh.json / en.json 只放 meta.title + meta.description + meta.detail（插件管理器在未激活时读它）
docs/                插件详情页文档：DETAIL.md / DETAIL.zh.md（各一行特性图）+ preview.svg；改了两语言与 files 都要同步
ROADMAP.md           待办与决策记录（不是承诺清单；每条做完就删）
MODULARIZATION.md    代码结构债：文件行数 / 拆分方案 / 风险与验收（与 ROADMAP 分工：那边记功能）
tests/*.test.mjs     回归测试，不随包发布
scripts/             开发脚本：L2 组合快照 / L3 真机 smoke（不随包发布）
tests/harness.mjs    测试共享骨架（check / finish / readRepo / readAgentSource / readHostSource / loadClient）
tests/fixtures/      L2 组合快照（由 npm run fixture:dump 生成）
```

三个入口由 `package.json.exports` 固定。locale 也由 exports 导出（`./locale/*.json`）并列入 `files`，漏一处 = 本地看着正常、发布后标题描述回退到中文 `description`。改包名要同步 5 处：`package.json.name`、三处加载方、`lib/client.js` 里 `__ModuleLoader__.load({ id })` 的 `id`（宿主按包名精确匹配，对不上整个客户端半加载失败）。

## B. 宿主半细节（lib/index.js + lib/host/*）

**客户端有拼接构建，宿主/预设半没有**：`src/client/*.js` 是客户端源码，`npm run build:client` 按文件名顺序拼成 `lib/client.js`（产物入库，`tests/build-parity.test.mjs` 挡「改了源没重建 / 手改产物」）；`lib/index.js` 等宿主文件直接改，是直接 ESM。客户端整文件包在 `window.__ModuleLoader__.load({id, factory})` 里，只能用 `React.createElement`，不能 import 本仓模块。风格是老派 plain JS（`var` / `function` / 显式 `try{}catch{}`），不要顺手现代化。改客户端：改源 → build → 刷新页面；改宿主/预设：重启 dsh。

**端点**（`lib/host/dispatch.js` 的 `ENDPOINTS`，删除安全相关 3 个端点由 `lib/host/deleted-endpoints.js` 对象展开并入）：`validate` / `ping` / `cc_isCcMode` / 草稿 6 个 / 库 6 个 / 删除前预检与快照 `cc_deletePreview` / `cc_listDeletedLibrary` / `cc_restoreDeletedLibrary` / 分组 7 个 / 共享书 4 个 / 容器导入导出 8 个 / `cc_exportJson` / `cc_exportBook` / `cc_listTargets` / `cc_stProbe` / `cc_stImport`。新增端点 = 往 `ENDPOINTS` 加一项（handler 是 `(ctx, args, signal) => result`），同时必须提供客户端入口；**不要**再往入口 `lib/index.js` 写分支（那里只做 `connection.fetch` 注册与埋点）。

- **世界书试一句 / 常驻指标（0.47.0 / Issue #27）**：宿主端点 `cc_lorePreview`（`lib/host/lore-preview.js`，对象展开并入 `ENDPOINTS`）是纯计算：客户端传 `text` + `cardEntries` + `sharedEntries` + `tokenBudget`，复用 `lib/group-layer.js` 的 `lorebookTokens` / `lorebookMetrics` / `worstCaseTrigger` / `auditLoreEntries` / `auditGenericKeys` 口径，返回命中（含 `source` / `index` / `tokens`）、预算 over/near、常驻成本来源、最坏情况、泛词风险与无 keys 死条目；不读写草稿或任何文件。停用条目不命中、不计常驻与最坏情况；`use_regex` 坏正则按不命中处理。别在客户端复制第二份 token / 触发估算。
- 三条导入路径（JSON/PNG/CHARX）都走 `normalizeDraft` → `upgradeCardToV3`（V2/V1 自动升级，返回 `upgradedFrom`）；`cc_setDraft` 故意不升级（它是草稿镜像）。
- 草稿槽 key 必须与 Tools 侧一致：浏览器显式传 `sessionId`，回退 `default` 时 `source` 报 `fallback`（前端据此不渲染该槽并告警）。
- 删除库条目要删两个根里的同名副本；导入/载入/覆盖前备份；目标槽非空必须显式 `overwrite:true`。
- **删除前快照 / 恢复（0.46.0 / Issue #22）**：快照目录 `<主根>/cc-library/deleted/<snapshotId>.json`（`lib/deleted-cards.js`，宿主与工具共用；纯 helper）。宿主 `cc_deleteFromLibrary` 与工具 `cc_delete_from_library` 删前先写快照（原 entry + 受影响的卡节点清单），写失败回 `snapshot-failed` 并中止、级联失败清理刚写的快照；宿主回包新增 `snapshot` 字段。新增端点 `cc_deletePreview`（只读影响摘要，不写任何文件）、`cc_listDeletedLibrary`、`cc_restoreDeletedLibrary`（`lib/host/deleted-endpoints.js`，用对象展开并入 `ENDPOINTS` 以免撑过 dispatch 行数预算）。恢复时库里已有同 id 以 `already-exists` 拒绝不覆盖；按快照 `affected` 把原分组里 `cardId==null` 的节点重挂回该卡并清 `orphanOf`，随后移除快照。删卡级联本身不改：关系节点降级 orphan、边/分组/共享书保留；回收站保留期 / 撤销入口仍未做（需另行拍板）。
- 版本号唯一真源是 `package.json`；客户端不硬编码。**不要再加插件更新检查**：0.20.0 起已下架，交给 dsh 内置的更新检查。
- `cc_promptSession`（「让模型修」的宿主半）：把客户端拼好的文本当**用户消息**发进会话 —— `ctx.get("sessionController").prompt({sessionId, content:[{type:"text", text}], requestId}, signal)`，与用户打字等价（写 durable `user/message`），**不新增权限**，RPC 围栏照旧。宿主半不许 import dsh 包，所以服务用 `ctx.get` 取，缺失回 `no-session-controller`。发送前挡住空文本（`empty-prompt`）/ 无 sessionId（`no-session`）/ 超 `PROMPT_MAX_CHARS`（`prompt-too-long`）；下游 RemoteError 包成 `prompt-failed` + `details.remoteCode`，别把原始 code 当端点 code。
- `validate` 返回 `{valid, errors, warnings, structural:{valid,errors}, consistency, canon}`：**`valid` = 能不能导出**（结构 + 内容体检），**`structural.valid` = 能不能写草稿**。
- **`name` 必填属于「导出级」**（0.35.1）：`cc_setDraft` 调 `validateStructure(draft, {allowEmptyName:true})` —— 清空草稿、新卡先写别的字段都会是空名，以前一律 `invalid-card`，表现是「界面清空了、盘上还是旧卡，重启后旧卡复活」。别删 `allowEmptyName`；加新写盘约束前先问「这是不是导出要求」。
- **客户端写盘失败必须可见**（0.35.1）：`pushDraftToHost` 不能只认 `draft-locked`，其它 `ok:false` 也要用 `store.writeFailed` 说出来。
- 写盘门禁**只看结构**（不看内容体检与时间锚定）—— 2026-11 把锚点检查加进 `validateCard` 时，写盘门禁连带变严、工坊自动保存整条链路失败。加新检查前先问：这是「能不能导出」还是「能不能写草稿」。
- 日志只记结构；`cc_log` 自身不记（防自激）；任何 IO 失败静默（日志不能成为新故障源）。

## C. 预设半细节（lib/agent.js + lib/tools/*）

- `inject` = `["tools","agents"]`，注册 33 个 Tool。**返回契约**：顶层只放 `workflow`（`next`/`hint`/`step`/`state`/计数）+ `message` + 可选 `warnings[]`，不许出现 `next`/`hint`/`notice`/`warning` 副本（测试会判失败）。
- 世界书「结构完成」= 合计（卡内 + 共享书）≥5 条（`workflow.structuralReady` / `state.lore=ok`，与 `cc_validate` 硬门槛同口径）；**共创不再阻塞**：`coCreationPending`（无用户手动条目、且自动条目也没采用实体触发词）只作提示（0.43.0 / Issue #25）。插件注入的「设定铁律」「时间锚定」不算用户共创；`loreGaps` 给准确缺项（条数 / constant / `@@decorator` / 泛词 keys / 预算），非阻塞项不拦流程。
- 写类返回必须带 `cardName` / `cardId` / `draftStatus.sessionKey`；`rev` 在草稿文件里（跨进程唯一真相），盘上 rev 变化要 `revDrift` 重载，`expectedRev` 不符直接拒绝；空改动不落盘、不涨 rev。
- 返回前统一 `sanitizeJson()`（任何嵌套 `undefined` / `NaN` / `-0` 会让整次调用失败）；`changed` 用 `assignIfChanged()`。
- **写卡前置确认门禁（0.41.0；0.41.1 改逐项询问）**：persona 最前（最高优先级）+ `cc_get_card` / `cc_patch_character` / `cc_patch_world` / `cc_add_lorebook_entries` / `cc_patch_greetings` 的 description + `lib/agent-workflow.js` 的 `workflow.next` 三处一致，别只改一处。询问一律用 DSH 当前提供的 `ask_user_question`（`@deepseek-ai/dsh-tool-ask-user`；已按 DSH 的 Host Tool 列表与安装包源码核对，CC 预设里 `tool-ask-user` 行是默认阻塞式；Web 卡片支持选项 + 自定义输入，回答返回 `answers[].selected` 与可选 `custom`；推荐选项放第一并标 `(Recommended)`）。**一次调用 `questions` 只放 1 个问题、只聚焦一项**，先给模型的具体建议选项（不是空泛的是/否），接受 `selected` 与 `custom`（照用户原文）；答完一项再问下一项，全部确认前不写卡/不调写工具/不自行设定填写/不输出草稿；选项只是待确认建议，未回答前不写入或当默认值；跳过/取消不算回答或授权，也不自动重问。旧规则“随便/跳过也要推断补全”与旧清单式措辞（逐条列出缺什么 / 只输出询问）不得回流；若 DSH 改名或改 schema，先核对当前支持版本的安装树（窗口见 §J）再同步提示词与测试。persona 预算 1550 → 1900（0.41.0）→ 2160（0.41.1，当前 2121）；`tests/confirmation-gate.test.mjs` 钉住这些文案与实际 `workflow.next`。这是提示词约束，不是从对话推断授权的硬拦截。
- `cc_validate` 通过后必须引导 `cc_release_draft`（persona、终态 `next`、首次上锁 warning 三处都要保留）。
- `cc_validate` 通过（`valid=true`）会**自动落库**（有来源 id 更新原卡、没有就新建；`autoSave:false` 关闭，失败只追加 warning）—— 0.24.3 的用户反馈是「模型忘记保存、切卡就被覆盖」；别改回「只提醒」。返回里的 `savedToLibrary` 是回执。
- `cc_validate` 的 `canon` 参数（0.19.0）：显式传了就用它（`source:model`，写世界书「设定铁律」条目）；没传且卡里没有就 `deriveCanonDraft` 兜底（`source:derived`，**不**写世界书条目）；两者都会把铁律注入 `depth_prompt` / `post_history_instructions` 并写 `system_prompt` 指引。`cc_get_card({digest:true})` 是核对一致性时的小体积入口（整份 draft 会被 pruner 裁剪）；0.43.1 起 keys 默认全量返回，仅显式 `keysLimit` 才按条截断（正文仍只给 `chars`）。
- 两半的解析/截断必须一致（如 `GREETING_MAX = 10`），共享同一份草稿文件与同一套落盘根。

- 精简返回（0.44.0 / Issue #19）：`message` 只报本次操作状态，不再拼接 `workflow.next`；`workflowFor` 用 `draftMeta.guideSig` 记忆状态签名，首次 / 变化给完整 `next`，同签名重复只给 `nextBrief` + `nextAbbreviated:true`；`workflow.code` 是机器可读下一步（patch_character / patch_world / add_lorebook / patch_greetings / validate / release_draft / done）。`verbose:true` 强制完整 `next`（cc_get_card 新增，patch_character / patch_world / patch_greetings 原有，透传 workflowFor）；`tool-envelope` 默认删除 `workflow.metrics`、`verbose:true` 保留。完整门禁文案仍只在首调 / 状态变化时出现——confirmation-gate 的逐字断言取首次完整 next，别把 nextBrief 当门禁全文。
- 告警降噪（0.44.0 / Issue #26）：无 `expectedRev` 的被动 rev 漂移不进 `warnings`，放 `res.revDrift = { from, to, synced:true, message }`；`expectedRev` 不符仍是 `staleRev` 硬拒绝。ST Main Prompt 覆盖说明不再每次 `cc_validate` push warning（保留在 `cc_patch_character` 的 `system_prompt` 参数与 README）。
- 版本 / 诊断（0.44.0 / Issue #21）：`shared.js` 的 `readInstalledVersion()` 每次读盘，`HOST_BUILD` 模块加载时读取；`buildInfoOf/buildInfoPayload` 生成 `{build,diskVersion,needsReload,platform,node}`，`ping` 回包带 `buildInfo`。客户端 `refreshBuildInfo` 调 `ping`，工坊标题 / 胶囊显示 `v<build>`、needsReload 时提示重启；`copyDiagnostics` 生成脱敏文本（不要往里面加卡名/正文/会话 id/绝对路径）。dispatch.js 有 935 行尺寸上限，别往里堆新 helper——放 `shared.js`。

- canon 指纹（0.45.0 / Issue #24）：新写入用 v2 语义指纹（`v2-` 前缀，content 先 stripDecorators）；`legacyCanonFingerprint`（旧算法，无前缀）只用于存量 fp 兼容；`canonFpFresh` 接受「v2 相同或旧 fp 按旧算法仍一致」；`applyCanon` 在旧 fp 且旧算法仍一致（卡未变）时升级为 v2，否则保留旧 fp 继续报 stale。别把 enabled / name 移出指纹。
- priority（0.45.0 / Issue #23）：手动条目默认不写 priority（工具 add / host dispatch 两处 / 客户端 addEntry）；`cc_update_lorebook_entry` 的 `removePriority:true`（`priority:null` 也按移除，优先于数字）删除字段；工坊卡片有 `data-cc-remove-priority` 按钮；别让 `priority:5` 默认值回来。
- 旧卡泛词（0.45.0 / Issue #20）：`cc_patch_world` 重建旧自动条目默认用 `dimKeys` 清所有 `isDimKey` 默认泛词、保留手工词，不再补回维度名兜底（只有 hadPrev=false 的全新维度或 `legacyLoreFallback:true` 才补）；纯泛词条目 keys 可空并在 warnings 说明；`migrateLegacyLore:true` 原地清理并返回 `migration {cleaned,kept,restored}`；新 / 迁移自动条目带 `extensions.cc_auto_version:2`。`group-layer.js` 的 `auditGenericKeys` 只在 `cc_lint_lorebook` 用（generic-key-risk，warn，不阻塞校验），停用条目不报；别把它塞进 validate / group-check 改变既有计数。

## D. 五维单一存储（lib/world-consts.js + lib/group-layer.js）

`worldEntryOf` / `worldOfData` / `setWorldDim` / `leadingDecorators` / `pruneWorldMirror` 是**唯一实现**（0.30.0 收读、0.31.0 收写）。

- **读**：该维有 `cc_world_ref` 承载条目就取条目正文（`stripDecorators` 掉开头 `@@` 行），没有才回退 `extensions.cc_world`，条目正文为空时也回退。
- **写**：有承载条目改条目正文并**原样保留装饰器行**，没有才写 `cc_world`。
- **保存自愈**：两份逐字一致（折叠空白同口径）就把 `cc_world` 里那一维摘掉；**不一致不动**（用户卡已分叉，删哪一份都是猜，留给漂移探针）；没有承载条目则保留。
- 调用点只有四个：预设半的 `setDraft`（所有工具写草稿的单点）、宿主 `cc_setDraft` / `cc_saveToLibrary` / `cc_patchDraft`。
- **硬规则（0.31.0 实测踩过两次）**：`cc_world` 只剩「没有承载条目」的维度，所以任何「五维一共几维 / 每维是什么」都必须用 `worldOfData()` 派生，绝不能 `d.extensions.cc_world || {}` —— `cc_patch_world` 与 `workflowStatus` 都曾因此把其余维当没填：前者第二次重建直接删光条目，后者让写好的卡显示「五维(0/5)」并让 `cc_validate` 报错。客户端是手写 bundle 不能 import，四个函数在 `lib/client.js` 同构（对照 `tests/world-single-source.test.mjs`、`tests/world-single-source-step2.test.mjs`）。
- 删除承载条目时正文**退回** `cc_world`（`cc_delete_lorebook_entries` 回 `worldReturned`），不许随条目丢。`auditWorldEntryDrift` 刻意**直接比两份原文**（不能改成比派生值，否则自证无漂移），`cc_lint_lorebook` / 两半 validate 共用；`stripDecorators` 也只有那一份。
- 单维上限 `WORLD_DIM_MAX = 4000`：超限截断必须带 warning + 结构化 `worldTruncated`，**不许静默**（Issue #8）。重建 auto 条目时按 ref（旧数据按维度名反查）保留原 keys；`autoLoreAdded` 只报本次新增，存量是 `autoLoreTotal`，跳过原因区分 `caller-disabled` 与 `shared-book-covers-dims`（Issue #9）。
- 导出副本**刻意保留** `cc_world`（0.32.0 结论：里面只剩 skip 维，剔除等于删内容）；导出前用 `cc_preview_export` 的 `worldStorage` / `worldOnlyDims` 逐维说明「这一维在条目里还是只在五维里、后者不会进世界书」—— 别「顺手剔除」，也别在 UI 里承诺五维都会进 ST。

## E. 浏览器半细节（lib/client.js）

- **源码已拆**（2026-12）：`src/client/` 下 32 个分区文件（每个 60–546 行），`npm run build:client` 拼成 `lib/client.js`（单产物、单 bundle，仍是 `__ModuleLoader__` closure factory）。定位：`node scripts/read-section.mjs --list` 看目录，`node scripts/read-section.mjs S7.9` 直接打印那一段；业务动作 → 子键的对照表在根目录 `CLIENT-MAP.md`（不发布）。齐全/顺序/父子关系由 `tests/sections.test.mjs` 钉住，源与产物一致由 `tests/build-parity.test.mjs` 钉住，每个源文件 ≤ 600 行由 `tests/size-budget.test.mjs` ⑥ 钉住。**仍不拆 chunk**（MODULARIZATION M2）：能懒加载的只有工坊与设置面板，入口仍 3300+ 行，`require.async` 会让胶囊闪空、chunk 的 rev 只从入口 mtime 派生。
- 三个挂载点：`conversation.input.dock`（胶囊）、`shell.overlay`（工坊）、`plugins.bundle.config`（设置面板，keyed by 包名，渲染在插件详情页）。**不要**注册 `settings.section`（会在设置导航与插件页面各出现一次，0.28.2 起只留详情页）。
- **工坊布局（0.22.0）**：左侧 250px 角色库（可折叠成 56px 头像条：`»` + 一列头像，点头像即载入，折叠时不渲染文字，组间一条 20px 短横线分隔）+ 顶部横向锚点栏（总览/角色/五维/世界书/开场/关系/共享书）+ 锚点栏右侧常驻「校验 / 导出 / 保存 / 清空」。七个章节**常驻渲染在同一页**（`section[data-cur]`），滚动容器 `#cc-scroller`；点击锚点走 `scrollToSection`（用 rect 差算位置，不能 `offsetTop`）；高亮由 scroll 监听反推（按顶部 24px 判定，不能用中线；effect 依赖 `[s.panelOpen]`，不能依赖 `[s.cur]`；平滑滚动窗口内不反推；滚到底认最后一节）。**别退回「左侧导航列 + 分页渲染」**。
- 0.23.0：重命名 / ＋ 组在动作栏右侧，点击开 `inputDialog`；左侧「⋯」菜单只留「导入」；「另存为新」已删（保存只有 `cc_saveToLibrary` 一条路径）；左栏按分组分节（组首一行 11px 小字 + 张数 + 可选 📖，组内平铺；组首不可折叠不可点）。
- **分组管理入口（0.39.0 / 0.39.1）**：左栏「已存角色」标题右侧、`⋯` 菜单左侧的 📁 图标按钮（`aria-label` / tooltip 走 i18n）打开分组管理弹层（`store.openGroupAdmin` / `groupAdminOpen` / `groupAdminDialog`）：新建、重命名、删除都在这一处；别把删除只留在关系章节底部。250px 左栏在英文界面放不下第三枚文字按钮。动作栏「＋ 组」与 `newGroupDraft` 已在 0.39.1 删除（新建只走弹层）；`createGroup(name)` 新建后保持当前分组不变；`renameGroup` 改名当前组要重新 `loadGroup`；删除走 `store.deleteGroup`（`confirmDestructive`），且只在删的是当前分组时才清 `currentGroupId` / `relations` / `book`。
- CC 模式探测只有 `useCcPreset()` 一份；状态带会话归属（`ccSessionId` / `ccSource`），未知时绝不沿用上一个会话的结论；组件读 store 必须走 `useStoreSnapshot()`，且放在 `useCcPreset` 之前（effect 顺序会丢「切会话清状态」那次 emit）。
- 状态在 `store`（`createStore` + `subscribe/getSnapshot`）；设置存 `localStorage:dsh-cc-studio-settings`。
- 修改写入口先过 `isReadOnly()`（锁 active 或只读预览）；预览期间 `pullDraft` 只更新 `llm*`，不动显示中的草稿。
- i18n：`zh` / `en` 两张表键集必须一致，UI 层不许出现中文字面量。
- 导出是独立弹层（`exportOpen` / `openExport(target)` / `closeExport()`，不改 `cur`）；三个入口（左下角、总览页、已存卡卡片）都打开同一弹层；卡片导出走 `cardId`，不要求先载入。共享书作用域走 `exportScope()`。弹层底部是 ST 导入区块。**导出别再变回中栏整页，也别再要求「先载入再导出」。**
- 破坏性动作（清空卡）二次确认在按钮侧；拿不到确认框一律不动数据（`confirmDestructive(messageKey, t)`，模块级，`t` 由调用方传）。
- **草稿「未保存」判定只有一份**（0.24.3 / 0.25.3 / 0.25.4）：`draftFingerprint` / `stableJson` / `draftHasContent` / `draftIsUnsaved`，`confirmBeforeDiscardDraft` 只在「载入 / 导入会覆盖草稿」时问一句（可先保存再切换；拿不到确认框就中止；锁 active 直接放行）。三条硬约束：① 指纹**必须忽略 `data.modification_date`**（宿主每次 `setDraftFor` 都刷它，轮询会把宿主草稿拉回来误判成「未保存」），除它以外一个字段都不忽略；② 两半指纹必须**逐字节同构**（`stableJson` 递归排序键 + 忽略时间戳，`tests/fingerprint-parity.test.mjs` 钉住），用 `JSON.stringify` 直接比会算出两个指纹；③ 基线不能只靠前端内存：`cc_getDraft` 必须回传 `originFingerprint`（库卡内容指纹，4 秒 TTL 缓存，保存/删除/改名时失效），`draftIsUnsaved` 用它兜底；换会话时来源 id 与两个基线一起清。别改用 rev（前端拿不到草稿文件里的 rev）。
- **删除影响摘要 / 最近删除（0.46.0 / Issue #22）**：`deleteFromLibrary` 确认前调 `cc_deletePreview` 取摘要，用 `confirmDestructiveText`（`060-s6-capsule.js`，拿不到 confirm 一律 false）展示多行文案（`deleteConfirmText` / `deleteFmt`）；预检失败退回 `store.confirmDelete`。成功后有 `snapshot` 时 toast 用 `store.deletedBackup`，否则 `store.deleted`；`refreshLibrary` 末尾调 `cc_listDeletedLibrary` 刷新 `deletedSnapshots`；`restoreDeleted(snapshotId)` 调 `cc_restoreDeletedLibrary` 后刷新；左栏「最近删除」区块在 `078-s7.9-workshop-library.js`（`data-cc-deleted-list` / `data-cc-restore`，最多 5 条）。文案改 `020/021` 两表并重建 `lib/client.js`；`tests/issue-29.test.mjs` 用 `tests/fixtures/ui-copy-snapshot.json` 钉住 zh/en 关键文案（改文案需同步更新快照并核对 diff）。
- **新拟态主题（0.47.0 / Issue #32；0.48.0 起跟随 DSH）**：`050-s5.1-styles.js` 的 `NEUMO_CSS_LINES` + `ensureNeumoTheme()`（`090` 的 apply 调用）注入 `.cc-scope` 样式；工坊根 overlay、胶囊、**设置页（080）**都挂 `className:"cc-scope"` + `data-cc-theme: s.theme`（设置页不挂会在暗色宿主页里露出 `:root` 的亮色 `--cc-*`，下拉框 / 次级按钮变浅底）；旧内联样式里的 `--dsw-alias-*` 在 `.cc-scope` 内被重映射到 `--cc-*` token（亮色在 `:root`，暗色由 `html[data-cc-theme="dark"] .cc-scope` 全局驱动：`setTheme` 与 `ensureNeumoTheme` 同步写 `documentElement.dataset.ccTheme`，这样即使胶囊与工坊不在同一个 store 实例里也会一起变色）。**主题真源是 DSH**：`090` 订阅客户端 `theme` 服务的 `theme/change`，按 `active.colorScheme` 解析亮暗（`preference` 可能是 `system`，不能拿它或主题 id 判断）；服务缺失 / 晚到时读 `body[data-ds-dark-theme]` / `html[data-ds-theme-source]`（MutationObserver）与 `prefers-color-scheme`（含变化监听）。插件不再有自己的主题开关 / `toggleTheme` / localStorage `dsh-cc-studio-theme`。新样式优先用 `--cc-*` token；不要再写 `#e8a6a6` / `#a6e8c8` / `#ffc46b` / `#e8a643` 这类低对比硬编码状态色（issue-32 测试会挡）。
- **世界书「试一句」客户端（0.47.0 / Issue #27）**：store 状态 `loreText` / `loreResult` / `loreDiff` / `loreBusy` / `loreError`；动作 `setLoreText` / `runLorePreview` / `setEntryEnabled` / `addLoreKey` / `removeLoreKey` / `removeLoreEntry`。`runLorePreview` 收集草稿条目 + `state.book.book.data.entries`（注意共享书是包装对象，不是 `state.book.data`）+ `token_budget`，用序号丢弃过期响应，并与上一次结果算命中 diff；`070` 的 effect 用 `loreScopeRef` 只在「进入世界书 / 切卡 / 切会话」时自动跑一次，并传 `runLorePreview(text, true)` 清空跨卡 diff（**不要**依赖 `cur` 回切或草稿 rev：滚动高亮回切 / 轮询会把用户刚改完触发词的命中 diff 冲成「命中无变化」）；输入为空时不自动用示例句试跑（清掉旧结果，等用户输入后点「试一句」）；试一句输入框 `value` 直接用 `s.loreText`，**不要** `|| 默认例句`（否则删到最后一个字会弹回例句）；示例句子行已移除；UI 在 `076` 的 `loreLab()`（`077` 的 `secs[2]` 调用），条目改触发词 / 启停后自动重测。新增文案在 `020` / `021` 两表（每行放 2 个键以守住 600 行上限）。
- **a11y（0.47.0 / Issue #32）**：`trapModalKey(ev, onClose)`（`071`）挂到带 `data-cc-submodal="1"` 的子弹窗遮罩；`070` 的 keydown effect 负责 Esc 逐层关闭（子弹窗 → 工坊）与主面板 Tab 循环、打开时焦点移入面板 / 关闭回到 `[data-cc-capsule]`；子弹窗关闭后焦点回触发元素（`subTriggerRef`）；底部动作栏 `role=status aria-live=polite` 播报 `lastMsg`；图标按钮必须有 `aria-label`；状态色用 `--cc-ok-ink` / `--cc-warn-ink` / `--cc-danger-ink` 等 token（亮暗 AA 由 issue-32 测试计算）。
- **去方向性措辞（0.47.0 / Issue #32）**：i18n 与工具用户可见文案不再写「左侧 / 右侧 / on the left / on the right」；用「已存角色」列表 / 「最近删除」等中性表述；issue-18 / issue-29 / issue-32 会挡。
- **删卡只有一条级联（0.42.3 收口）**：`lib/card-deletion.js` 的 `deleteCardCascade(ports, {sessionKey,id})` 是唯一编排（工具 `cc_delete_from_library` 与宿主 `cc_deleteFromLibrary` 都调用，端口只注入各自的 IO/内存动作）：删前读 origin → 删库卡（失败即中止）→ 失效库卡指纹 → 删的是来源卡时清空草稿落盘 + 清 origin + 释放锁 + 复位 `isNew` → 关系节点降级 orphan（`relations.orphanCardNodesOf`，两半共用；不删边）→ 回权威结果 `{remaining, originCleared, draftCleared, draftDetached, groupsTouched}`，宿主另带草稿快照 `{draft, draftStatus, originId, originFingerprint}`（`draftStatePayload` 与 `cc_getDraft` 共用）。客户端 `deleteFromLibrary` **只消费** `draftCleared` 与快照（`applyDeleteResult`；`draftCleared:true` → 应用空草稿快照并复位锁/基线，`false` → 保留本地未推送编辑与锁，只同步 origin/基线），不再本地猜 `wasCurrent || originCleared`、不再 `clearDraft(true)` / 二次推 `cc_setDraft`；删除 RPC 必须带当前 `sessionId`，回包期间切会话则不应用旧槽快照。别再退回三层各自拼一半的写法（0.25.1–0.42.2 反复漏清的根因）。
- **传输失败绝不允许静默**（0.27.3）：`rpc()`（factory 级）把「端点回 `ok:false`」与「传输失败」（HTTP 非 2xx / 非信封 / 网络异常）分开 —— 后者一律 `notifyRpcFailure` → `store.rpcError` → 工坊顶部红色横幅（端点 + 错误码 + 重试按钮），连上后自动消失；`rpc()` 必须自带 `catch`。`refreshLibrary` 用 `libraryLoaded` 区分「读不到角色库」与「空库」，左栏文案必须分开。孤儿草稿（库已加载且为空 + 无来源 + 草稿有内容）给「清空草稿」出口；`pullDraft` 把「来源 id 不在库里」当孤儿（`currentLibraryId=null`）。
- **「让模型修」的提示模板只有一份**：`MODEL_FIX_RULES` + `modelFixTail()`，体检条目（`buildFixPrompt`）与选中即引用弹框（`buildCustomPrompt`）都调它；「只改相关字段、不要重写整张卡」是质量核心，别删。入口只在 `isCcMode && currentSessionId` 时可用，禁用时 tooltip 说明原因。发送走 `store.promptModel` → `cc_promptSession`，**不要直连 composer、不要操作输入框 DOM**。选中即引用（`quoteBubble()`）只监听 `#cc-scroller` 内选区、至少 4 个字，位置/字段来源是 `data-cc-ref`（格式 `data.<字段>` / `character_book.entries[i]`），新增可引用正文区要挂 `data-cc-ref`。浮条**用 absolute 相对 `#cc-scroller`**（fixed 会被 overlay 的 `backdrop-filter` 改包含块，飘到窗口左上角）；textarea / input 内选区 rect 在 Chrome 里全 0，必须回退到元素自身 rect。
- **体检报告只有一处渲染**（0.23.1）：总览章节 `auditReport()` 按 结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他 六组铺开（`auditGroups()` 归类、`AUDIT_FIX` 提供修法），每条带「去修 →」调 `scrollToSection`；导出弹层只放 `auditDigest()` 摘要。结构类问题来自宿主的 `structural.errors/warnings`，**不只**来自 `consistency.issues`；`store.validate` 快照必须同时留 `valid` 与 `structural`。结果带 `key = 卡 id#rev`（`store.reportKey()`）：切卡 / 模型改稿后旧结论立刻作废（`setDraftFromHost` 里比对），面板打开时由一个 effect 自动重跑一次（一个 key 只试一次）。

## F. 兼容层与远程导入

**兼容层只有一份。** 新增平台 = 加 `lib/compat/adapters/<id>.js` + 在 `registry.js` 注册（或 `registerTarget()`）；不许在 `index.js` / `client.js` / `agent.js` 写平台分支。adapter 是纯函数零 IO，路径/字段名/能力矩阵都在它里面。浏览器半不 import compat —— 导出/转换一律走宿主 RPC。卡导出副本才写平台字段（绑定/投影），草稿与库里的卡一个字节不动。

**远程导入（推给本机 SillyTavern）**：平台差异只在 adapter 的 `remote` 描述里；纯计算在 `lib/compat/remote.js`；宿主只做 IO（`cc_stProbe` / `cc_stImport`）；客户端只按 `cc_listTargets` 里带 `remote` 的目标渲染区块。**先导世界书、后导卡**，卡副本的 `extensions.world` 必须用平台**返回的实际书名**。ST 默认 CORS 拒绝浏览器跨域、CSRF token 与 session cookie 绑定，所以请求必须由宿主代发。

- **同名卡 / 更新卡**（0.27.1 起，0.38.0 收口）：导入前用 `card.list`（`/api/characters/all`）查重；默认不传 `preserved_name`（ST 按文件存在性加后缀、不覆盖用户已有的卡）。别改回「无脑另存」——ST 删角色后可能用 fallback 重建同名 PNG，那会变成两张同名卡。
- 更新已有卡：`overwriteCard:true` + `overwriteAvatar`（显式指名那张的 `avatar`）。**多张同名必须指名**：`/api/characters/all` 返回顺序没有保证，取 `sameCards[0]` 等于撞运气（以为在更新 A 实际覆盖 B）；没指名且命中多张 → 回 `st-card-ambiguous` + `candidates`，客户端渲染成可点的一列。
- **为什么只能用 `/import` + `preserved_name`**：`/api/characters/edit` 只走 `charaFormatData(request.body)`（表单字段拼卡），**不吃 `character_book`** —— 拿它更新会丢掉卡内世界书。ST 侧 `getPreservedName()` 把 `preserved_name` 取 `path.parse().name` 直接当输出文件名（不查重、不加后缀），`writeCharacterData` 原子覆写 `characters/<stem>.png`。
- **覆盖的真实语义**：字段**全量替换**（`importFromPng` 走 `readFromV2()` 重建整卡），但 `chats/<stem>/` 是独立目录、`writeCharacterData` 不碰它 —— **聊天记录保留**。所以覆盖前先 `card.get` 快照旧卡（`card.replaced`：描述字数 / 条目数 / 创建时间）放进回执。
- **导入后必须回读**（0.35.0）：`cc_stImport` 在导卡成功后按 ST **实际返回的 `file_name`** 调 `card.get` 读回，用 `lib/compat/verify.js` 逐项核对三处注入 + 卡内世界书条数 + `extensions.world` 绑定 + 书名条目数，结果放进回执的 `verify`。三条硬规则：① **不一致只报告、绝不自动重导**；② 判「书在不在」只能看 `/api/worldinfo/get` 的 `entries` 条数（找不到书也回 200 + 空对象）；③ `/api/characters/get` 读坏卡也回 200 但**没有 `data`**，核对前先确认拿到 `data`（否则会把「读失败」报成「字段全丢」）。核对优先用 `json_data`（PNG 原始 JSON），卡名被 sanitize 只给 warning。

## G. 时间锚定 / canon / 钩子（细节与「不许宣称」）

- **时间锚定模板只有一份**：`lib/time-anchor.js` 的 `TIME_SYSTEM_PROMPT` / `TIME_POST_HISTORY` / `TIME_ANCHOR_RE`。`cc_patch_character` 在模型漏写时自动写入（显式传了以调用方为准），`cc_validate` 强制检查（缺 system_prompt 锚点 / post_history 自检 / first_mes 时间戳 = error）。ST 侧 `system_prompt` 替换 `main` 段、`post_history_instructions` 替换 `jailbreak` 段，两个 `prefer_character_*` 开关默认开；模板里保留 ST 默认基础句。客户端与文档不要复制模板。`data.extensions.depth_prompt`（Character's Note）是 ST 私有扩展（每轮注入在最近消息内，默认 depth 4 / role system），`cc_patch_character` 未传 `depthPrompt` 时自动写入。世界书「时间锚定」常驻条目只是卡内书 —— ST 不会自动把 `character_book` 变成世界书（要共享书或手动 Import Card Lore）。变量模式（`timeVariable`）只放 `{{getvar}}` 占位：**卡不能自动写变量**（AI 输出的 `{{setvar}}` 不执行），文档不得承诺「每轮自动注入当前故事时间」。
- 锚点校验分三档：`TIME_ANCHOR_RE`（严格 ISO）与 `TIME_ANCHOR_ANY_RE`（任意纪年，1-80 字符）并存 —— ISO 通过；任意纪年通过但 warning；无锚点才 error。`cc_patch_greetings` 的 `startAnchor` 支持任意纪年起锚。别把「自定义纪年」重新判成 error。
- **设定铁律（canon）只有一份**：`lib/consistency.js` 的 `normalizeCanon` / `deriveCanonDraft` / `auditCanon` / `applyCanon` / `canonText` / `canonFingerprint`，宿主 `validate` 端点与预设 `cc_validate` 都 import 它。canon 必须**实时派生**，不许往卡里再存第二份摘要。**全文只注入一处**（`depth_prompt`）与卡内世界书条目；`post_history_instructions` 只放 `CANON_PH_NOTE` 短句、`system_prompt` 只放 `CANON_SYSTEM_NOTE`（同一份清单每轮读两遍白烧 token，实测 12 条约 187 token/轮）。`applyCanon` 必须幂等（靠 `CANON_MARK` 摘旧段再拼），`at` / `fp` 只在规则真变化时更新；**但显式传 canon（`explicit:true`）时必须把 `fp` 刷新到当前内容**，否则「改完条目原样重传」永远清不掉 `canon-stale`（0.19.1 死循环）。长度上限（12 条 × 40 字、整段 600 字）是硬约束；**派生的截断结果也必须 ≤ 上限**（省略号占位），否则「派生 41 字 vs 审计 >40 报 error」会让存量卡一 validate 就报废（0.19.0 事故）。派生与覆盖度检查要跳过三类条目：插件注入的「设定铁律」条目、autoLorebook 条目、纯规则条目 `isRuleEntry`（`constant` + 「【」开头 / 无 keys + 指令词 / `skipCoverage:true`）。超预算返回结构化 `budgetHint`，**不要静默跳过 canon 写入**。**不许宣称插件能自动检出语义矛盾** —— 只做长度 / 重复 / 覆盖 / 极性词可疑这些可计算检查（极性词只收状态词、且同句才算）。
- **未结案钩子只有一份**：`lib/hooks.js` 的 `auditOpeningHooks`（0.36.0 从 consistency 拆出，consistency 仍 re-export；共用文本工具在 `lib/text-util.js`）。只扫 `first_mes` / `alternate_greetings` / `group_only_greetings` —— **不扫** `mes_example`（few-shot 不是当前场景状态）与 `scenario`（静态物品多、误报高），这两处排除是刻意的。只认强特征词（还X着 / 没收好 / 没关 / 没吃完 / 到一半 / 在煮着 / 食物词+持续状态），结案窗口 = 该段 + 后 2 段；`level:"warning"`、`code:"unsettled-hook"`、**不参与 `valid` 判定**；文案只有一份（返回里的 `message`）。**不许宣称它能消除复读** —— 它只提示开场里的种子；也别把运行期「叙事卫生规则」那套（4 处注入 + 独立开关）重新加回来（理由见 CHANGELOG 0.21.0）。

## H. 审计硬约束全清单（0.29.5 / 0.29.6）

- 库 id 先过白名单再拼路径：`safeLibraryId()`（两半逐字同构，`^[A-Za-z0-9_-]{1,64}$`）。id 是模型生成的工具参数，`String(id)` 直接 `join` 会让 `"../cc-drafts/x"` 读到/删掉别的会话草稿。**拒绝，不清洗**（清洗会撞名：`a/b` 与 `ab` 落同一文件）。
- 破坏性动作拿不到确认框一律中止；删卡清草稿由服务端删卡级联负责（不在客户端 `clearDraft(true)`）。
- 落盘一律原子写（`.tmp` + rename，两半同构）。半截 JSON 会被读盘侧 `catch{}` 静默跳过，表现是「卡从侧栏消失」且无 `.bak`。工具侧覆盖草稿前也必须 `backupDraftSync`。
- `npm test` 是手写清单，新增测试文件必须登记（`tests/test-registry.test.mjs` 会挡）；宿主 `draftStatusFor` 的 `rev` 是体检报告 key 的另一半，别删；`parseZipEntries` 的 32MB/条目、64MB 总量上限别去掉（CHARX 是不可信输入，只限输入字节挡不住 zip 炸弹）。
- **分组 id 有两层，别合并**：`strictGroupId`（原样合法才放过）用于外部传入的端点/工具入口；`safeGroupId`（宽松清洗）只用于内部拼路径与读盘归一化。只靠清洗会让 `"a/b"` 撞进 `ab.json`；只靠拒绝又会让 `normalizeGroup` 把 id 非法的存量文件归一化成空 id（组消失）。
- **rev 的 CAS 只在 `writeGroup` / `writeBook` 里做**：把「读到的 rev」当参数传进去，检查与写入必须基于**同一次**读盘，别在端点里再比一次（0.29.5 之前的读-改-写竞态）。
- **`cc_promoteBook` 顺序是「先书、后卡」且不许反转**：中途失败是「书有 + 卡也有副本」（重复插入，可清理），反过来是「卡删了、书没有」（真丢数据）。失败用 `partial` + `retryHint`，**不做回滚**（回滚要删书里刚加的条目，而它可能已被其他卡引用）。
- **诊断日志只有一份**（0.28.0 / 0.36.0）：判定全在 `lib/log.js`（`normalizeLogLevel` / `shouldLog` / `sanitizeLogData` / `formatLogLine` / `shouldRotate` / `parseLogSettings`）；宿主 IO 在 `lib/host/log-io.js`（`<DSH_HOME>/cc-logs/`，超 512KB 滚成 `.1`，内存另留最近 800 条）；客户端只做「等级过滤 + 队列 + 批量上报」（手写 bundle 不能 import，等级表靠 `tests/log.test.mjs` 逐字比对）。硬规则：**日志只记结构**（端点 / id 前 8 位 / 错误码 / 耗时），**卡名与卡内正文绝不进来**；新增埋点 data 只放标量，别传 `draft` / `card`。

## I. 卡组层 API

「卡组」= 分组 + 组级共享书 + 库条目 `meta.groupId`。取数据走 `groupScope()`，取「多少条 / 多少 token」走 `groupMetrics()`，新增体检项往 `GROUP_CHECKS` 加一类；工具里不许自己 `readBookRaw` 拼一套、自己求和、自己 `issues.push`。`include:"summary"` 默认不回正文，`maxCards` 默认 50。

## J. 版本兼容

**两处声明，语义不同，都要写**：`engines.dsh` 是**运行时唯一生效**的字段（`@deepseek-ai/dsh-app-boot` 的 `evaluatePluginCompatibility()` 只读它，存在时 `peerDependencies` 被忽略；空 / 非法 / `workspace:` 范围恒不满足）；`dsh.compatibility` 是商城与文档用的元数据，运行时一个字节都不读（0.29.2 之前只有后者）。下界必须一致，`tests/preset-install.test.mjs` 第 8 节钉住。

当前状态：范围是 `>=0.3.0-rc.5 <0.5.0-0`（插件 0.42.4 起），**同时覆盖 stable 的 `0.3.0-rc.5` 与 `0.4.0-alpha.1` / `0.4.1-alpha.1`**（`dsh.compatibility.dshReleases` 三条都是 `compatible`；都用真实 CLI 实测过：rc.5 上 L2、L3、活实例 `agentPresets/list` 无 broken，0.4.0-alpha.1 上 L2 fixture 与既有审计，0.4.1-alpha.1 上 L2、L3、活实例 `agentPresets/list`（无 broken）、`session/create(agentPreset:"cc")` 与真实浏览器三挂载点 —— 见 `COMPAT-AUDIT.md` 的「0.4.1-alpha.1 兼容审计」）。`0.3.0-rc.1` ~ `rc.4` 自 0.41.2 起已弃用（留在插件 0.41.1）。**0.3.0-rc.5 的兼容窗口是过渡性的**：按用户 2026-12-25 的要求，等 `0.4.0` 第一个 RC 发布后即可放弃 0.3.x 支持 —— 触发条件与动作记在 `ROADMAP.md` 4.7；届时把下界抬到该 RC（或已实测更高版本）、同步 `dshReleases` / README / 本文件 / 测试。（2026-12-30：`0.4.0-rc.2` 已发布、条件已满足；0.48.2 只把 `0.4.1-alpha.1` 纳入实测矩阵，尚未移除 0.3.x，动作待执行。）更早的 0.2.x 各版本（`0.2.0-rc.2` / `0.2.1-rc.2` / `0.2.1-rc.3` / `0.2.1-rc.5` / `0.2.2-rc.1` / `0.2.2-rc.2` / `0.2.2-rc.3` / `0.2.3-alpha.2` / `0.2.3-alpha.3` / `0.2.3-alpha.4`）曾隔离实测通过、但 0.38.1 抬下限后已弃用（想用那些版本留在插件 0.38.0）。README 的「未实测 / 已弃用」白名单保留这些 token 便于回溯。

**上界写成显式 `<0.5.0-0` 而不是 `^0.4.0-alpha.1`**：0.x 的 caret 语义容易被读成「0.4.x 就行」，显式上界把「下一个破坏性发布要重新审计」写进声明本身。改范围时 `engines.dsh` 与 `dsh.compatibility.dsh` 的下界必须一致（`tests/preset-install.test.mjs` 第 8 节钉住）。

抬下限的典型失败：旧声明 `^0.2.2-rc.1` 的上限是 `<0.3.0`，0.3.0-rc.1 落在范围外时插件被**整块跳过**（启动日志 `dsh: skipping profile bundle ... incompatible with dsh 0.3.0-rc.1`），胶囊 / 工坊 / 预设一起消失，而插件管理器里仍显示已安装 `enabled: true`。

升级流程：**先用抽段脚本把 vA → vB 之间的全部 upgrade-guide 条目一次性抽出来**（`vT` 段 = 从 T 升出去，要读到 vB 的前一档；漏一段就会漏掉一整类破坏，rc.3 漏读就是 workflow 下线的由来）→ `dsh --profile <名字> --dump-config` 看组合（不 mount）→ diff 契约包与预设块 → 对目标版本 `standard.patch.yml` 逐行对 → 按 §K 做隔离实测；每次审计的踩坑与可复现命令记进 `COMPAT-AUDIT.md`。

**`--dump-config` 齐全不等于预设能用。** 它只做声明层组合、不实例化插件，所以「包名解析不到」它看不见；真正判死的是 `dsh-agent-preset-registry` 的 `mountPreset → auditRows`（`fiber === undefined` → `<id> (<name>): never started` → 整份预设 `broken`）。任何一轮升级都必须再对**活的**实例问一次 `POST /api/agentPresets/list`（payload `{args:{}}`），断言 `cc` 没有 `broken` —— 0.4.0-alpha.1 那一轮就是靠这一条才发现预设坏了。

## K. 本地验证细节

- **L2 组合快照**：改 `presets/cc.patch.yml` 后跑 `npm run fixture:dump`（要本机 dsh；CI 用 `--if-installed` 跳过）重生成 `tests/fixtures/preset-composition.json`，否则 `tests/preset-composition.test.mjs` 会红 —— 它钉的是「这份 patch 在目标 dsh 上真能组合出来」。
- **L3 真机 smoke**：`npm run e2e` 起真实 web、换 cookie、走 RPC / 写草稿 / 导出，并验客户端资源（boot 的 entry URL 是 `__ModuleLoader__` 外壳、批次 `rev` 改坏必须 404、主资源 200）；0.29.5 起还覆盖审计面（日志表头无绝对路径 / `draftStatus.rev` / 库端点拒绝 `../` 穿越 / 无 `.tmp` 残留 / 载入回包带 `backup`）。不进 `npm test`，没装 dsh 时加 `--if-installed`。工作区有低完整性标签时用 `CC_E2E_ROOT=<临时目录>` 起实例。
- **CI**：`.github/workflows/e2e.yml`（手动触发）在 ubuntu-latest 上 `npm i -g @deepseek-ai/dsh`（Node 24），再用 `DSH_EXE` / `DSH_BIN` 跑上面两条；`publish.yml` 不跑 L2 重生成与 L3。
- **DOM 三挂载点**：`npm run e2e` 只验到 boot 清单与 RPC；要看真渲染，用 Playwright MCP 打开实例的 token URL（`node scripts/e2e-smoke.mjs --keep` 保留实例后手工起 web），按「选工作区 → 选 CC 模式 → 胶囊出现 → 点开工坊 overlay → 插件详情页看设置面板与特性图」看。
- **改宿主/客户端**：重启 `dsh web` + 刷新页面。客户端资源 URL 含 `??` 与批次 `rev`，缺一个就 404。
- **改预设**：只改 `presets/cc.patch.yml`，重启即生效；用 `node tests/preset-install.test.mjs` 看行集/变量白名单。
- **验证预设没 broken**：`dsh --profile <名字> --dump-config` 确认 `preset-cc` 被组合进来，再看 GUI「Agent 预设」或 `POST /api/pluginInventory/list`（带 `broken`）。
- **验证 RPC**：`/` 与 `/api/cc-studio` 都受会话 cookie 保护；用 `dsh web` 打印的 token 访问 `/?token=…` 换 cookie，再带信封 POST 到 `/api/cc-studio`（`method` 在信封里）。
- **整套隔离实测（首选工具）**：`dsh_web_isolated_login({ install:["link:<本仓库绝对路径>"] })`，测完 `dsh_web_isolated_stop`。⚠️ 它**只改 `DSH_HOME`**，`homedir()` 仍指向真实用户目录 —— 启动前**务必设 `CC_NO_LEGACY_ROOTS=1`**（0.37.0：`dataRoots` 只返回主根），否则读会看到真实用户的组/卡名，而 `deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync` 是「删两个根里的同名副本」，**会删到真实数据**（详细踩坑见 `COMPAT-AUDIT.md` 的「0.2.3-alpha.4 复测」）。
- **手工隔离流程（工具不可用时）**：三个环境变量指向临时目录，建 `profiles/<名字>/package.json` 声明 `dsh.profile.bundles`，把本仓库 symlink 进 `node_modules/@xia-sc/dsh-cc-studio`，用目标 dsh 版本启动 `web --no-open --port <空闲端口>`（沙箱/asar 下用复制代替 symlink、cmd 重定向日志、token 换 cookie、预置 workspace.json 等做法见 `COMPAT-AUDIT.md`）。

## L. 测试与文档纪律

- 改测试统一用 `tests/harness.mjs`（`check` / `finish` / `readRepo` / `readAgentSource` / `readHostSource` / `createFakeReact` / `loadClient`），新测试不要再抄汇总块或假 React；**测试里不许 spawn 子进程**（受限 CI / 禁子进程沙箱会 `EPERM`，`release-notes` 曾因此跑不完），需要子进程的验证放 L3 的 `scripts/e2e-smoke.mjs`。
- 0.47.0 新增 `tests/issue-27.test.mjs`（宿主 `cc_lorePreview` + 客户端试一句 / 自动复测）与 `tests/issue-32.test.mjs`（词表 / 方向词 / a11y 接线 / 亮暗 AA 对比度）；真实读屏 / 键盘真机冒烟仍未自动化（需人工或单独 workflow）。新拟态 H5 原型与截图在 `design/`（不在 npm `files` 里，不随包发布）。
- 预设行只改 `presets/cc.patch.yml`，并同步 `tests/preset-install.test.mjs` 第 3 节行集快照。
- 改落盘路径两半同步（`dataRoots` / `safeDraftFile`）；卡组逻辑只动 `lib/group-layer.js`；兼容层只动 `lib/compat/`。
- manifest 契约（STORE 门禁）由 `tests/preset-install.test.mjs` 钉住：canonical `repository`、`engines.node`、完整 SemVer 的 dshReleases、零依赖、无 install 脚本、`files` 非空、宿主/预设半只 import `node:` 与相对路径。不要为商城扫描改运行时代码。
- 文档保持简短：`AGENTS.md` 与 README 不写会随代码漂移的精确计数（行数、断言总数、端点个数、词表键数）；CHANGELOG 只保留最近几个版本，更早的看 git 历史。
- 发布日志与文档里不出现任何真实卡名 / 玩家名 / 本机路径 / 具体会话 id：一律写成「那张卡」「<角色名>1.png」「<本机路径>」「session-<id>」这类占位；**已经发出去的 Release 正文也要一并改**（`gh release edit <tag> --notes-file <file>`）。`tests/privacy-scrub.test.mjs` 在 `npm test` 里会挡，它只认可泛化的形态、不硬编码任何卡名。
- 发版稳：三处版本号 + commit + 打 `v*` tag → CI 跑 `npm test` → `npm publish --provenance` → Release（正文由 `.github/scripts/release-notes.mjs` 从 CHANGELOG 该版本小节抽取，所以顶部小节要写好）。发布后 registry 有传播延迟（实测 5-8 分钟：CI 显示 `+ pkg@version` 后仍可能查不到，以 `registry.npmjs.org` 的 `time` 字段为准），别重发；`--dry-run` 不验证 OIDC。
- 不过 `dist/*.zip`（历史归档）；保留中文注释（它们解释「为什么」和踩过的坑）。
- **#29 的自动化范围（0.46.0）**：`tests/issue-29.test.mjs` 覆盖 zh+en 文案快照 / 方向词 / 语义断言与假 React 客户端删除流程（取消零改动、摘要渲染、删除 toast、快照列表、恢复）；真实 Electron 真机 E2E 仍未纳入 `npm test`（§4.1 倾向不引入 Playwright 依赖，需另议）。


## M. 与 dsh 上游版本的关系（历史结论摘要）

- 0.27.0 起 RPC 挂在官方 `/api` 共享通道上（`ctx.connection.fetch.register`），不再自建 `ctx.webServer.register({kind:"prefix"})`；也不用 `connection.rpc.handle()`（对外部插件不可用：owner 是 connection 自己的 ctx，`owner.webServer` 解析不到；且官方源码里零消费方，`/api` 的 interceptor 被 `typertGateway` 独占）。改协议前先对 `@deepseek-ai/dsh-client-connection` 的 `createSharedFetchHandler` 与 `HostConnectionFetch` 类型。
- 0.38.1 抬下限到 `0.3.0-rc.1` 时的实测记录：`npm test` 全绿；L2 dump 顶层 23 行 + 组内 9 行与 0.2.3-alpha.4 快照逐行一致（仅 `dshVersion` / `generatedAt` 不同）；L3 e2e 41 项 0 失败；DOM 实测胶囊 + 工坊渲染、`plugins.bundle.config` 槽 occupant `active`、`pluginInventory/list` 里 `include:dsh-cc-studio` 为 `fiberPhase: active`、`agentPresets/list` 返回 `cc` 无 `broken`；23 条破坏性条目逐条求交集 **0 命中**。`standard` 新增 `tool-cordis` / `tool-document` 属能力差异，有意不补（CC 模式用不到，工具 schema 是每轮成本）。
- `standard` 各版本的其它能力行 / 键（如 `tool-office`、`tool-subagent-control.interrupt:false`、`skill-filesystem.customSkillDirs`）同属能力差异，**不补**。若将来要补，先确认当前下限（`0.3.0-rc.5`）的安装树认这些包 / 键，并在活实例上确认 `cc` 无 `broken`，同时同步行集快照与原预设注释。0.48.2 实测 0.4.1 时，`standard` / `ptc` 又新增 `tool-cua` 与 `progress-updates` 两行；同一份共享行集还要覆盖 `0.3.0-rc.5` / `0.4.0-alpha.1`，当前**不补**（`presets/cc.patch.yml` 注释已同步）。
