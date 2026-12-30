# 兼容性审计记录

每次 dsh 升级审计的**过程性记录**：结论和兼容矩阵放 `AGENT-NOTES.md` §J 与 `package.json`，这里只放「怎么把审计跑起来」、踩过的坑和可复现的命令骨架。

写法约定：坑 → 现象 → 根因 → 做法。只记会重复踩的，不记一次性路径。

---

## 0.4.1-alpha.1 兼容审计（2026-12-30，插件 0.48.2）

### 结论

**兼容，运行时代码与预设行集零改动**。本机桌面版 `dsh --version` 与安装包清单均为 `0.4.1-alpha.1`。`engines.dsh = ">=0.3.0-rc.5 <0.5.0-0"` 的严格 SemVer 判定接受 `0.4.1-alpha.1`（无需改范围）；本轮把 `0.4.1-alpha.1: compatible` 写进 `dsh.compatibility.dshReleases`，L2 fixture 重新生成到该版本，`dshReleases` 现为三条（`0.3.0-rc.5` / `0.4.0-alpha.1` / `0.4.1-alpha.1`）。

### 升级影响（0.4.0-alpha.1 → 0.4.1-alpha.1）

按索引读 `v0.4.0-alpha.1`（12 条）、`v0.4.0-alpha.2`（15 条）、`v0.4.0-alpha.3`（1 条）、`v0.4.0-rc.2`（1 条）共 29 条，以及安装包内的 `v0.4.1-alpha.1`（21 条）。与插件表面（`connection.fetch.register`、`ctx.get("agents" / "agentPresets" / "sessionController")`、`ctx.tools.register`、客户端槽 `conversation.input.dock` / `shell.overlay` / `plugins.bundle.config`、`theme/change` 订阅、两处 YAML 补丁）求交集：**0 条破坏性命中**。

| 条目 | 结论 |
| --- | --- |
| `v0.4.0-alpha.2/cordis-std-timer` | 未命中：插件不注入 `timer`、不用 `ctx.timer`（心跳 / 计时用原生 `setTimeout` / `setInterval`） |
| `v0.4.0-alpha.2/agent-loop-create` | 未命中：插件不调用 `ctx.agentLoop.create()` |
| `v0.4.0-alpha.1` 段 12 条 | 未命中（与上一轮结论一致；`cordis-event-options` 只禁布尔 `prepend` 简写，0.48.0 的 `ctx.on("theme/change", fn)` 是两参形态） |
| `v0.4.1-alpha.1/agent-preset-select` | 未命中：插件只读 `agentPresets.composedPreset(ag.ctx)`，不调用被移除的 `recompose` |
| `v0.4.1-alpha.1/session-modes` | **行为变化，不影响加载**：默认模式改为 `ptc`，`standard` / `cordis` 为 legacy 且默认关闭，`minimal` 隐藏；`cc` 仍可见可选、不是默认 |
| `v0.4.1-alpha.1/cua-preset-tools` | **能力差异**：0.4.1 起需显式加载 `tool-cua` 才获得原生电脑操作；CC 预设没有该行（与缺 `tool-cordis` / `tool-document` 同类，不判 broken），未补 |
| `v0.4.1-alpha.1/inbox-admitting-projection` | 未命中：插件不读 `SessionSnapshot.pendingSubmissions`、不受 `conversation.chat.flow` 影响 |
| `v0.4.1-alpha.1/browser-binary-results` | 未命中：插件不消费浏览器一元 Remote 二进制结果 |
| `v0.4.1-alpha.1/cordis-fiber-*` / `cordis-bail-result` / `cordis-fiber-error` | 未命中：插件不触碰 fiber 元数据、signal、bail/serial 分发与 Cordis 错误码 |
| `v0.4.1-alpha.1/file-creation-mode` | 未命中：插件落盘用 `node:fs` 原子写，不走 `writeText` / `writeBytes` |
| `v0.4.1-alpha.1/workspace-installation-directory` | 未命中：插件不调用 `IWorkspaces` / `workspace/create` / `workspace/updateEnvironment` |
| 其余（`v0.4.0-alpha.2` 的 `client-commands` / `conversation-scroll-marks` / `explicit-hostid-workspace-files` / `forge-service-domains` / `input-trigger` / `ptc-remove-execution-mode` / `session-search-*` / `subagent-*` / `team-menu-default` / `transcript-width-variables` / `workspace-*` / `cua-helper-build`，`v0.4.0-alpha.3/llm-type-map-declarations`，`v0.4.0-rc.2/new-text-file-permissions`，`v0.4.1-alpha.1` 的 `local-shell-providers` / `pi-ai-1-12-model-catalog` / `schedule-cleanup` / `sidebar-text-preview` / `deepseek-credential-sources` / `auto-review-response-review`） | 未命中：不涉及对应包、Remote、槽位或存储键 |

补充观察（未列在破坏性条目里、对插件无影响）：0.4.1 的 typert gateway 对 Remote 参数改为按方法形参名包装，例如 `session/create` 与 `workspace/create` 需要 `{ request: {...} }`，`session/list` 需要 `_request`；插件只调用自有 `/api/cc-studio` 与宿主 `sessionController.prompt(request, signal)`，后者仍按原契约工作（对不存在的会话返回 `session/not-found`）。

0.4.1 内置 `standard` / `ptc` 比 CC 预设多 `progress-updates`（`@deepseek-ai/dsh-progress-updates`）与 `tool-cua` 两行；同一份 `presets/cc.patch.yml` 同时服务 `0.3.0-rc.5` / `0.4.0-alpha.1` / `0.4.1-alpha.1`，**不补**（补前须确认旧安装树可解析，否则会判 broken）。`standard` 的 `tool-cua` 配置为 `exposedTool: cua_run_code`，`ptc` 为 `exposedTool: cua`。

### 实测

1. `npm test`：全绿（含更新后的兼容窗口守卫与重生成的 fixture）。
2. L2：`node scripts/dump-config.mjs --out <临时文件>`（隔离 `DSH_HOME`）在 `0.4.1-alpha.1` 上 exit 0，dump 1444 行；顶层 2 行、`preset-cc` 23 行 + 组内 7 行，与 0.4.0-alpha.1 快照逐项一致（仅 `dshVersion` / `generatedAt` 变化）。随后 `npm run fixture:dump` 写入仓库 fixture。
3. L3：`CC_E2E_ROOT=<临时目录> node scripts/e2e-smoke.mjs` 全部 PASS、0 失败。
4. 活实例（隔离 `DSH_HOME`、`CC_NO_LEGACY_ROOTS=1`）：`POST /api/agentPresets/list` 返回 `ptc`（`isDefault: true`）、`chat` 与 `cc`（无 `broken`）；`legacyIds: ["standard", "cordis"]`、`legacyEnabled: false`、`unavailable` 含 `standard` / `minimal` / `cordis`。`pluginManager/listPlugins` 中 `include:dsh-cc-studio` 与 `include:preset-cc` 均 `enabled: true`、`fiberPhase: "active"`。
5. 新建 CC 会话：`POST /api/session/create` 的 `payload.args` 为 `{ request: { agentPreset: "cc" } }`（或带 `workspaceId`）→ 返回 `agentPreset: "cc"` 的会话；插件 RPC `cc_isCcMode` 返回 `isCc: true`，`cc_getDraft` 返回默认草稿；`cc_promptSession` 指向不存在会话仍回 `details.code: "prompt-failed"`、`details.remoteCode: "session/not-found"`，证明宿主 `sessionController.prompt(request, signal)` 契约成立。
6. 真实浏览器（Playwright，隔离实例；临时 profile 的 `dependencies` 登记本包以便插件详情页可见）：console error 0。模式选择器（默认「智能体模式」）列出「CC 模式」及描述；选中后胶囊渲染为「🎭 角色卡工坊 · 0 条世界书 …」；点开全屏工坊，七章节与底部「校验 / 导出 / 清空 / ★ 保存当前」、左栏「已存角色 + 分组管理」都在；插件页「已安装」可见 `@xia-sc/dsh-cc-studio` v0.48.2、设置页完整；系统深浅色切换时 `html[data-cc-theme]` 与 DSH 的 `data-ds-dark-theme` 同步（0.48.0 的 `theme/change` 链路正常）。
7. 契约源码核对（0.4.1 安装树）：`@deepseek-ai/dsh-agent-preset-registry` 仍有 `composedPreset(ctx)`、`mount()`、`select()` 与 `agent-preset/selected` 投影更新；`SessionCommandController.prompt(request, source)` 仍认 `{ sessionId, mode, content, requestId }`（`mode: "queue" | "steer"`）；宿主根 registry 默认 `tool-registry-native` 启用，CC 预设不显式声明 registry 行仍走 native（与 `standard` 相同）。

### 踩坑（下次复测用）

#### 1. 0.4.1 的 `session/create` 等 Remote 需要 `{ request: {...} }`，不是展开参数

- **现象**：沿用旧写法 `payload.args = { agentPreset: "cc" }` 调 `session/create` → `gateway/arguments-invalid`：`missing "request"; unexpected "agentPreset"`；`workspace/create` 同理。`session/list` 则要求 `_request` 字段。
- **根因**：0.4.1 的 typert gateway 按方法形参名包装 args；这不是插件兼容问题 —— 插件不调用这些 HTTP Remote，只走自有 `/api/cc-studio` 与宿主 `sessionController.prompt`（Host 方法签名未变）。
- **做法**：探针写 `{ request: { agentPreset: "cc", workspaceId } }`（或 `cwd`）；验证插件自身时不要绕过 `/api/cc-studio`。

#### 2. 0.4.1 默认模式不再是 CC；隔离新 profile 里 CC 预设仍需手动选择

- **现象**：刚打开页面默认是「智能体模式」，`standard` / `cordis` 不在模式菜单里；切到「CC 模式」并选了工作区后才出现胶囊。
- **根因**：`v0.4.1-alpha.1/session-modes` 把 Web / 桌面默认改为 `ptc`，legacy 预设默认关闭；自定义预设 `cc` 仍 `availability` 默认可见。
- **做法**：先在模式菜单选「CC 模式」；胶囊只在 CC 会话（composer）中出现。隔离实例没有工作区时，目录选择器会 `spawn EPERM` —— 用 `POST /api/workspace/create`（`{request:{path}}`）在临时目录建工作区，再 `session/create({request:{agentPreset:"cc", workspaceId}})`；刷新后可选工作区并切 CC 模式验证（本轮即如此）。

#### 3. 沙箱里 `taskkill` 可能失败，Node 探针会因仍持有 Electron 子进程句柄而不退出

- **现象**：探针跑完 API 后不返回；`Stop-Process` 结束隔离 Electron 进程后，探针才退出输出。
- **根因**：沙箱限制下 `taskkill /T /F` 返回非 0，子进程仍存活，Node 事件循环被 ChildProcess 句柄拖住；另一次 pwsh 后台作业把 Node stdout 缓冲到结束才吐出。
- **做法**：探针把结果实时写文件并以 `process.exit(0)` 结束；用 `Get-NetTCPConnection -LocalPort <port>` 找到监听 PID 后 `Stop-Process`；测完确认只剩用户自己的桌面进程再删临时目录。

### 未覆盖 / 边界

- 未用真实模型凭据跑对话与 33 个工具实调（隔离实例无凭据）；工具定义加载、会话创建与 `cc_promptSession` 错误路径已验证。
- macOS / Linux 未测。
- 真实用户桌面 GUI、真实 profile 与真实用户数据全程未触碰；隔离实例的 `DSH_HOME` / `HOME` / `USERPROFILE` 都指向临时目录并设 `CC_NO_LEGACY_ROOTS=1`。

---

## 0.3.0-rc.5 兼容窗口复审（2026-12-25，插件 0.42.4）

### 结论

**兼容，重新纳入支持范围**。0.42.0/0.42.1 把 `engines.dsh` 抬到 `>=0.4.0-alpha.1 <0.5.0-0` 后把稳定版 0.3.0-rc.5 挡在门外；0.42.4 改为 `>=0.3.0-rc.5 <0.5.0-0`，同时保留 0.4.0-alpha.1，`dshReleases` 两条都是 `compatible`。按用户 2026-12-25 的决定，**0.4.0 第一个 RC 发布后即可放弃 0.3.x 支持**（动作见 `ROADMAP.md` 4.7）。

### 实测

1. **取真实 rc.5 运行时**：stable 更新 feed（`https://download.deepseek.com/dsh-desk/feeds/win-x64/stable.yml`）当前版本是 `0.3.0-rc.5`。下载官方 Windows 安装包，用 7z 只解包到临时目录（**不安装、不碰本机现有 0.4.0-alpha.1 桌面版**），其 `resources/runtime/cli/bin/dsh.cmd --version` 回 `0.3.0-rc.5`。
2. **L2 组合（rc.5）**：`DSH_EXE` / `DSH_BIN` 指向解包目录后运行 `node scripts/dump-config.mjs --out <临时文件>` → 成功，dsh 版本 `0.3.0-rc.5`，顶层 23 行 + 组内 7 行；仓库 fixture 仍锚 `0.4.0-alpha.1`（两条版本都在 `dshReleases` 里）。
3. **L3 真机 smoke（rc.5）**：`node scripts/e2e-smoke.mjs --if-installed` 在隔离实例上通过：插件被 boot 清单加载、客户端 bundle 200、RPC ping / cc_isCcMode / 草稿 / 库 / 日志 / 删除安全校验全通过，**0 个失败**。
4. **预设实挂载（rc.5，关键证据）**：起隔离真实 web 实例，用 token 换 cookie，发 `client-request` 信封 `POST /api/agentPresets/list`（`method:"agentPresets/list"`、`payload:{args:{}}`），返回的 `presets` 里 `cc`（CC 模式）**没有 `broken`**。
5. **同一份预设兼容两代**：`presets/cc.patch.yml` 保持按 0.4.0-alpha.1 对齐的行集 —— 不声明 `workflow-ptc` / `tool-workflow`、没有 `workflowEngine` isolate。rc.5 的内置 standard 仍有这两行，但 CC 预设不注入也不消费 workflowEngine，省略后不判 broken；e2e 也证明 CC 会话的主要工具/RPC 正常。不要为 rc.5 把两行加回去（0.4.x 已移除对应包，会判 `never started`）。
6. **0.4.0-alpha.1 回归**：保持 `npm run fixture:dump` 生成的 `tests/fixtures/preset-composition.json`（dshVersion 0.4.0-alpha.1），`npm test` 全绿；本次修改后又对 0.4.0-alpha.1 活实例复测 `POST /api/agentPresets/list`，`cc` 仍无 `broken`；`0.4.0-alpha.1` 的既有审计结论仍成立。

### 复现要点

- 本机默认安装是 0.4.0-alpha.1；**测 rc.5 必须用 `DSH_EXE` / `DSH_BIN` 覆盖**（`scripts/lib/dsh.mjs` 的 `findDsh()` 优先读这两个环境变量），否则测到的仍是新版。
- 查预设挂载的 HTTP 请求必须是 DSH 的 `client-request` 信封（`{type:"client-request", rpcId, method, payload:{args:{}}}`），只发 `{args:{}}` 回 `gateway/bad-request`（invalid client-request message）。
- 0.3.0-rc.5 的 stable 安装包只解包即可运行 CLI（7z 内层 `$PLUGINSDIR/app-64.7z`），不需要装进系统，也不会触发 updater/覆盖现有安装。

## 0.4.0-alpha.1 兼容审计（2026-12-24，插件 0.41.2）

### 结论

**不兼容，两处都要改**（本轮已修）。其中第二处上一轮审计漏掉了，记在下面「踩坑 1」。

| 层次 | 现象 | 根因 | 修法 |
|---|---|---|---|
| 声明 | 插件被整块跳过：`dsh: skipping profile bundle "@xia-sc/dsh-cc-studio": ... is incompatible with dsh 0.4.0-alpha.1: requirements {"engines.dsh":"^0.3.0-rc.1"}`。胶囊 / 工坊 / 预设一起消失，插件管理器里仍显示 `enabled: true` | `^0.3.0-rc.1` 的上界是 `<0.4.0-0`，0.4.0-alpha.1 在范围外。运行时只看 `engines.dsh`（`dsh-app-boot` 的 `evaluatePluginCompatibility`），不看 `dsh.compatibility` | `engines.dsh` 与 `dsh.compatibility.dsh` 同改 `>=0.4.0-alpha.1 <0.5.0-0`，矩阵换 `{"0.4.0-alpha.1":"compatible"}` |
| 预设 | **不报错、不拦启动**：`agentPresets/list` 里 `cc` 带 `broken: "workflow-ptc (@deepseek-ai/dsh-workflow-ptc): never started\ntool-workflow (@deepseek-ai/dsh-tool-workflow): never started"`。roster 里看得到「CC 模式」，但选它组不出会话 | 0.4.0 随 `v0.3.0-rc.3/workflow-ralph-removal` 下线了这两个包，`presets/cc.patch.yml` 仍声明它们；`mountPreset → auditRows` 把 `fiber === undefined` 的行判成 `never started`，整份预设落 `broken` | 删掉 `workflow-ptc` / `tool-workflow` 两行，以及只为它们服务的 `delegation` 组 `isolate.workflowEngine` |

### 升级影响（0.3.0-rc.4 → 0.4.0-alpha.1）

按索引一次性抽出 `v0.3.0-rc.4`（12 条）→ **12 条**，逐条对插件表面求交集：**11 条未命中，1 条命中且致命**。

| 条目 | 与插件的关系 | 结论 |
|---|---|---|
| `v0.3.0-rc.4/agent-carrier` | 插件不 import `@deepseek-ai/dsh-agent`，也不调 `agentCarrier` / `agentEvents` | 未命中 |
| `v0.3.0-rc.4/auxiliary-models` | 插件没有 `session-title` / `timeline` / `translator` / `cot-translation` 行 | 未命中 |
| `v0.3.0-rc.4/cordis-associate-colon` | 插件的 `inject` 只有 `connection` / `agents` / `agentPresets` / `tools` / `slots` / `locale` —— **全是顶层服务名，没有一个关联键**；运行时尚接受旧 `.` 写法（无告警） | 未命中（已核对） |
| `v0.3.0-rc.4/cordis-event-options` | 插件**没有任何 `ctx.on` / `ctx.once`** 调用（只有 `ctx.effect`） | 未命中 |
| `v0.3.0-rc.4/job-registry-detach` | 插件不继承 `JobRegistry`、不消费 `JobEvent` | 未命中 |
| `v0.3.0-rc.4/new-file-preview-removal` | 插件不设 `ui-sidebar-documentpreview.newFilePreview` | 未命中 |
| `v0.3.0-rc.4/pi-ai-1-11-model-catalog` | 插件不配置模型目录 / `modelOverrides` | 未命中 |
| `v0.3.0-rc.4/subagent-parent-options` | 插件不 import `@deepseek-ai/dsh-subagent`，也不调 `parentAgentOptionsForDelegation` | 未命中 |
| `v0.3.0-rc.4/workspace-client-environments` | 插件不消费 `workspace/follow`、不实现 `IWorkspaces`、不注册 Workspace 浏览器条目 | 未命中 |
| `v0.3.0-rc.4/workspace-environment` | 插件不读 `Workspace.path` / `Workspace.status()`；落盘只用自己的 `cc-*` 目录 | 未命中 |
| `v0.3.0-rc.4/workspace-identity-by-id` | 插件不创建定时任务 / webhook / 处理 `workspace.rename` | 未命中 |
| `v0.3.0-rc.4/agent-factory-start` 等 rc.4 表见下 | 见「补读上一轮漏掉的 rc.3」 | — |

> 说明：`v0.4.0-alpha.1` 段的 12 条只列「从 0.4.0-alpha.1 升出去」要改的；本轮目标就是 alpha.1，所以真正要读的是 `v0.3.0-rc.4` 段。`v0.4.0-alpha.1` 段的 11 条另作前瞻核对（`agent-carrier` / `subagent-parent-options` 等同样未命中，因为插件不碰那些包）。

### 补读上一轮漏掉的 rc.3（这次的关键）

上一轮（rc.4 审计）只读了 `v0.3.0-rc.1` 与 `v0.3.0-rc.2` 两段共 5 条，**整段漏掉 `v0.3.0-rc.3` 的 5 条**。而 `v0.3.0-rc.3/workflow-ralph-removal` 正是「从 rc.3 升到 rc.4 要删 workflow 行」——也就是说 rc.4 上插件其实**已经坏了**，只是当时的 L2 `--dump-config` 把声明行照抄了一遍、看着 23 行齐全，没人去问 `agentPresets/list` 的 `broken`。

| 条目 | 结论 |
|---|---|
| `v0.3.0-rc.3/workflow-ralph-removal` | **命中且致命** —— 已修（删两行 + `workflowEngine`） |
| `v0.3.0-rc.3/exec-host-allowed-hosts` | 未命中（插件不注册执行主机、不读 `allowHostSwitch`） |
| `v0.3.0-rc.3/exec-host-policy-rename` | 未命中（插件不 import `dsh-tool-exec-host`、不读 `ctx.toolExecHosts`） |
| `v0.3.0-rc.3/exec-host-workspaces` | 未命中（插件不挂 `client-ui-exec-host`） |
| `v0.3.0-rc.3/session-history-events` | 未命中（插件不调 `session/page`；`cc_promptSession` 用的是 `sessionController.prompt`） |

### 实测（隔离实例，不碰用户 GUI / profile）

1. **声明预检**：用安装自带 semver 复核（`{ includePrerelease: true }`，与 `evaluatePluginCompatibility` 内部的 `satisfies()` 同条件）：`^0.3.0-rc.1` 对 `0.4.0-alpha.1` 为 **false**；`>=0.4.0-alpha.1 <0.5.0-0` 对 `0.4.0-alpha.1` 与 `0.4.0` 为 true，对 `0.3.x` 与 `0.5.0-alpha.1` 为 false。
2. **L2 组合**：`node scripts/dump-config.mjs` 在隔离 `DSH_HOME` 上组合成功（`dshVersion: "0.4.0-alpha.1"`，顶层 23 行 + 组内 **7 行**，比修复前少 2 行就是删掉的 workflow 两行），启动日志不再有 `skipping profile bundle`；fixture 已重生成入库。
3. **预设实挂载（本轮关键证据）**：起隔离真实 web 实例，`POST /api/agentPresets/list`：
   - 修复前 → `{"id":"cc", ..., "broken":"workflow-ptc (@deepseek-ai/dsh-workflow-ptc): never started\ntool-workflow (@deepseek-ai/dsh-tool-workflow): never started"}`；
   - 修复后 → `{"id":"cc","name":"CC 模式", ...}`，**无 `broken` 字段**。
4. **L3 真机 smoke**：`CC_E2E_ROOT=<临时目录> node scripts/e2e-smoke.mjs`（隔离 `DSH_HOME`/`HOME`/`USERPROFILE` + `CC_NO_LEGACY_ROOTS=1`）**0 个失败**：boot 清单、批次 rev 404、`/api/cc-studio` 信封、ping / `cc_isCcMode` / `cc_listTargets`、草稿读写 / 落库 / 导出 / 日志 / yubagu / validate / originFingerprint 失效、库 id 穿越拒绝、载入前备份、原子写无 `.tmp`、groupId 严格校验与孤儿书拒绝。
5. **真实浏览器（Playwright，0.4.0-alpha.1 隔离实例）**：页面 console error **0**。三个客户端挂载点全部验证到：
   - `conversation.input.dock`：模式下拉里有带描述的「CC 模式」；切到 CC 后胶囊渲染为「🎭 角色卡工坊 · 0 条世界书 · 已导出/草稿」；
   - `shell.overlay`：点开胶囊 → 全屏工坊，标题「🎭 角色卡工坊 / dsh-cc-studio · 融合」，七章节（总览/角色/世界观/世界书/开场与示例/关系与分组/共享世界书）与 校验 / 导出 / ★ 保存当前 / 清空 全在，左栏「已存角色 + 📁 分组管理」在；
   - `plugins.bundle.config`：插件页列出 `@xia-sc/dsh-cc-studio`，点开详情见设置面板（「包含的组件」/「DeepSeek 专项优化」/「诊断日志」），显示的当前版本是 **0.41.2**。
6. **0.4.0-alpha.1 源码契约核对**：`dsh-app-boot` 的 `satisfies()` 仍强制 `{ includePrerelease: true }`；`dsh-client-connection` 仍有 `get fetch()` → `registerFetchRoute` + `requestBody:"buffered"`；`dsh-api-session-controller` 的 `SessionController.prompt` 仍是 `@Remote("prompt")`；`dsh-agent` 的 `agents.get(id)` / `currentInitiator()` 与 `dsh-agent-preset-registry` 的 `composedPreset(ctx)` 仍在；`dsh-tools` 的 `assertToolDefinition` / `assertSupportedJsonSchema` 仍在。
7. **预设配置键逐个复核**：`tool-subagent.modelSelection` / `modelDiscovery`、`skill-filesystem.customSkillDirs`、`tool-subagent-control.interrupt`、`tool-fs-search.sampleOverCapGlobResults`、`tool-todo.allowParallelInProgress`、`tool-web.searchTimeoutMs`、`compaction-tool-result-pruner.thresholdChars`、`agent-instructions.maxBytes` 在 0.4.0 的包里都仍被接受；`dsh-tool-cordis` / `dsh-tool-document` 存在但**有意不补**（CC 模式用不到，工具 schema 是每轮成本）。
8. `npm test` 全绿（exit 0），含重生成的 L2 fixture。

### 踩坑（下次复测用）

#### 1. `--dump-config` 齐全 ≠ 预设能用；要问 `agentPresets/list` 的 `broken`

- **现象**：rc.4 那一轮 L2 dump 出 23 行、逐字节与前一份快照相同，结论写成「组合成功」；实际上 `cc` 预设自 rc.4 起就带 `broken`，选它组不出会话。
- **根因**：两层东西被当成一层了。①`--dump-config` 只做**声明层组合**（读 YAML、拼行），不实例化插件，所以「包名解析不到」这件事它根本看不见。②真正判死的是 `dsh-agent-preset-registry` 的 `mountPreset → auditRows`：`entry.fiber === undefined` → `failed.push("<id> (<name>): never started")` → 整份预设 `broken`。
- **做法**：L2 之后必须再问一次**活的** `agentPresets/list`（`POST /api/agentPresets/list`，payload 是 `{args:{}}`），断言目标预设没有 `broken`。`scripts/e2e-smoke.mjs` 目前不覆盖这条，值得补进去。

#### 2. upgrade-guide 的版本段语义：`vT` 是「从 T 升出去」

- **现象**：rc.4 审计时读了 `v0.3.0-rc.1` + `v0.3.0-rc.2`，漏了 `v0.3.0-rc.3`，于是 workflow 下线那条完全没进过视野。
- **根因**：`vT` 记的是「从 vT 升到它下一个版本」要改的东西（指南 README 第 3 行明写）。从 vA 升到 vB 要读 **vA、vA+1……直到 vB 的前一档**。当时把「读到 rc.1 / rc.2」当成了「已经覆盖到 rc.4」。
- **做法**：用 `AGENT-NOTES` / 本文件里的抽段脚本一次性按区间抽，别手挑；抽完核对条数与区间目录数一致（rc.1 1 条 + rc.2 4 条 + **rc.3 5 条** = 10 条，而不是当时记的 5 条）。

#### 3. Playwright 探针：隔离实例没凭据，弹层会挡住所有点击

- **现象**：`locator.click: Timeout 30000ms exceeded`，日志说 `<div class="YND1Ca_mask"> ... intercepts pointer events`；看着像插件 UI 坏了，其实是「登录 DeepSeek 账号」/「预览版说明」两层遮罩。
- **做法**：导航后先按文本点掉「继续 / 稍后 / 关闭」，再 `page.evaluate` 移除 `position:fixed` 且 `role=presentation` 的根节点，然后再操作。这与插件无关，别误判成挂载点回归。

#### 4. 全局 playwright-core 期望的浏览器版本可能与本机已装的不一致

- 本机 `@playwright/cli` 自带 `playwright-core`，但它找 `chromium_headless_shell-1247`，而 `ms-playwright` 下只有 `-1243` / `-1244`。用 `chromium.launch({ executablePath: '...\\chromium-1244\\chrome-win64\\chrome.exe' })` 直接指定已有可执行文件即可，不必下载。
- 注意目录名是 `chrome-win64`（不是 `chrome-win`）。

#### 5. 守卫扫预设全文会被「解释为什么删」的注释误伤

- **现象**：加了「不许出现 `dsh-workflow-ptc`」这类守卫后，预设注释里写明「为什么删」反而让守卫红。
- **做法**：这类「不许回流」的守卫只扫**代码行**（`codeOnly()` 剥掉 `#` 开头的行），与第 4 节读 prompt 变量的做法一致。要钉「注释解释了原因」就单独断言关键词存在。

## 0.3.0-rc.4 兼容审计（2026-12-18，插件 0.40.0）

### 结论

**兼容，运行时代码与声明零改动**（本次只读实测 + 追加本记录）。本机桌面版安装树为 `0.3.0-rc.4`（`dsh --version` 与安装包 `package.json` 一致）。

两层版本预检都通过：用安装自带的 semver 与 rc.4 `evaluatePluginCompatibility` 同样的 `{ includePrerelease: true }` 判 `engines.dsh = "^0.3.0-rc.1"` 对 `0.3.0-rc.4` 为 true（严格 SemVer 也是 true）；`dsh.compatibility.dsh = ">=0.3.0-rc.1"` 同样满足。

**未改声明**：`dsh.compatibility.dshReleases` 仍只有 `0.3.0-rc.1`。本轮只做「测」，是否把 `0.3.0-rc.4` 写进商城矩阵 / README / `AGENT-NOTES.md` §J / CHANGELOG 属于发布动作，留给维护者决定；真写时要按版本守卫同步那几处。

### 升级影响（0.3.0-rc.1 → 0.3.0-rc.4）

读 `v0.3.0-rc.1`（1 条）与 `v0.3.0-rc.2`（4 条）共 **5 条**破坏性条目，逐条与插件表面（`connection.fetch.register`、`ctx.get("agents" / "agentPresets" / "sessionController")`、`ctx.tools.register`、`presets/cc.patch.yml` 的 `preset-cc`、三个客户端槽、`__ModuleLoader__`）求交集：**0 条破坏性命中**。

| 条目 | 与插件的关系 | 结论 |
|---|---|---|
| `v0.3.0-rc.1/cua-bundle-retired` | 自动电脑操作从可选组合包移入内置插件配置；插件与预设都不引用 `dsh-cua-bundle` | 未命中 |
| `v0.3.0-rc.2/chat-tools` | 改的是内置 `chat` 预设（`preset-chat.config.plugins`）；本插件只贡献自己的 `preset-cc`，不替换 chat 的行 | 未命中 |
| `v0.3.0-rc.2/computer-use-skill` | 原生 CUA 提供方默认注册 `computer-use` skill、可能覆盖同名 skill；插件不提供也不依赖该 skill | 未命中 |
| `v0.3.0-rc.2/cua-default-enabled` | `ui-cua.enabled` 默认改 `true`（Windows/macOS）：隔离实例插件页的「启用自动电脑操作」默认是开。本插件预设没有 `ui-cua` 行、不依赖它 | **命中但非破坏**（见下「行为变化提示」） |
| `v0.3.0-rc.2/cua-native-cleanup` | 只影响从源码构建 dsh 时 `make clean` 清理旧 `packages/experimental/` 产物 | 未命中 |

**行为变化提示**：rc.4 在 Windows/macOS 默认开启自动电脑操作（指南说会加载原生提供方、窗口预览与 `cua` / `cua_run_code` 工具；内置 `chat` 用 `tool-registry-native` allow-list 把工具收窄到 `web_search`/`web_fetch`，本插件的 `preset-cc` 没做这种收窄）。因此 rc.4 上 CC 会话的工具表可能多出宿主层的 CUA 工具（增加每轮工具 schema 成本，不是加载或功能故障；本轮未用真实模型核对工具清单）。要维持旧默认关闭，可在 profile 的 `cordis.patch.yml` 或 `$DSH_HOME/cordis.patch.yml` 写 `- id: ui-cua` / `config.enabled: false`（指南迁移步骤 1），或在内置插件配置里关掉。

**与 rc.4 内置 `standard` 的配置差异（都不补）**：除 rc.1 已有的五处有意差异（persona 文本 / `tool-plugin-manager` 固定 `disabled:true` / 末尾 `cc-agent` / 缺 `tool-cordis` / 缺 `tool-document`）外，rc.4 的 `standard` 还给 `tool-subagent-control` 加了 `config.interrupt: false`、给 `skill-filesystem` 加了 `config.customSkillDirs` 表达式。本预设**不补**：下限 `0.3.0-rc.1` 不认这些键；rc.4 里不传时 `interrupt` 默认 `true`、`customSkillDirs` 默认 `[]`，属于行为/能力差异，不是 broken。

### 实测（隔离实例，不碰用户 GUI / profile）

1. **离线**：`npm test` 全绿（exit 0）。测试清单、行集快照、版本守卫、i18n、隐私守卫全部通过。
2. **L2 组合**：`DSH_COMPAT_TMP=<本机路径>/tmp node scripts/dump-config.mjs --out <本机路径>/tmp/preset-composition-rc4.json` → 隔离 `DSH_HOME` 上组合成功，`dshVersion: "0.3.0-rc.4"`，`topRows` 2 行、`presetRows` 23 行、`nestedRows` 9 行、`presetConfig` 与 rc.1 生成的 `tests/fixtures/preset-composition.json` **逐字节相同**。fixture 未被改写（仍锚 rc.1）。
3. **L3 真机 smoke**：`CC_E2E_ROOT=<本机路径>/tmp node scripts/e2e-smoke.mjs`（隔离 `DSH_HOME`/`HOME`/`USERPROFILE` + `CC_NO_LEGACY_ROOTS=1`）在 rc.4 上 **42 项 PASS / 0 FAIL**：首页 boot 清单与 bundle 外壳、批次 rev 不匹配 → 404、`/api/cc-studio` 信封、ping / `cc_isCcMode` / `cc_listTargets`、草稿读写 / 落库 / 导出 / 日志 / yubagu / validate / originFingerprint 失效、库 id 穿越拒绝、载入前备份、原子写无 `.tmp`、groupId 严格校验与孤儿书拒绝。
4. **真实 cc 会话契约**：隔离实例 `POST /api/session/create` 带 `agentPreset: "cc"` 成功建会话；`cc_isCcMode({sessionId})` 回 `isCc: true`（`agents.get(sessionId)` → `agentPresets.composedPreset(ag.ctx)` 这条 rc.4 链路成立）；`cc_getDraft({sessionId})` 回 `ok:true` 且 `value.key` 等于传入会话 id；创建 cc 会话前后 `agentPresets/list` 都列出 `cc` 且**没有 `broken` 字段**；`pluginManager/listPlugins` 里 `include:dsh-cc-studio` 与 `include:preset-cc` 均 `enabled:true`、`fiberPhase:"active"`；`pluginManager/listBundles` 里本包 `0.40.0` `enabled:true`、`availability:"profile"`。
5. **`cc_promptSession` 契约**：对不存在的会话调用 → rc.4 的 `sessionController.prompt(request, signal)` 被实际执行到 `commands.prompt` 的 `resolveAgent`，抛 `session "<id>" not found`；插件按既有线协议包成 `error.code:"internal"`、`details.code:"prompt-failed"`、`details.remoteCode:"session/not-found"`（客户端 `promptModelError` 按 `details.code` + `details.remoteCode` 翻译）。**未用真实模型凭据跑 happy path**（隔离实例无凭据，也不应向真实 profile 发消息）。
6. **工具定义动态校验**：用 rc.4 安装树 `@deepseek-ai/dsh-tools/lib/index.js` 的 `assertSupportedJsonSchema` 逐个校验 33 个 `cc_*` 工具的 `output.schema`，并核对 `output.render` 为函数：**33/33 通过**。rc.4 `assertToolDefinition` 要求的 `{ name, description, parameters, output: { schema, render }, execute }` 形状与 `lib/tool-contract.js` 的 `out(schema)`、`lib/tool-envelope.js` 的 `ctx.tools.register(def)` 一致；`parameters` 仍由 rc.4 `defineTool` 的 `parameterSchemaSpecToJsonSchema` 兼容处理。
7. **真实浏览器（Playwright MCP，rc.4 隔离实例）**：页面 console error **0**。模式下拉里有带描述的「CC 模式」条目；切到 CC 后输入区上方胶囊「🎭 角色卡工坊 …」渲染；点开进入全屏工坊弹层：标题「🎭 角色卡工坊 / dsh-cc-studio · 融合」、七章节（总览/角色/世界观/世界书/开场与示例/关系与分组/共享世界书）、校验/导出/保存/清空、左栏「已存角色」与「📁 分组管理」都在；插件页「已安装插件」列出 `@xia-sc/dsh-cc-studio`，点开详情见 `plugins.bundle.config` 设置面板：当前版本 `0.40.0`、「包含的组件 共 2 个 · 2 运行中」、DeepSeek 专项优化开关、诊断日志区块（日志目录指向本次隔离的临时 `DSH_HOME`）。三个客户端挂载点（`conversation.input.dock` / `shell.overlay` / `plugins.bundle.config`）在 rc.4 实机全部验证到。
8. **rc.4 源码契约核对**：安装树 `@deepseek-ai/dsh-client-connection/lib/index.js` 仍有 `get fetch()` → `registerFetchRoute(owner, route)`，exact route 校验 `assertFetchRoute`、`requestBody:"buffered"` 与 owner.effect disposer；`@deepseek-ai/dsh-api-session-controller` 的 `SessionController.prompt(request, signal)` 仍是 `@Remote("prompt")` 转发到 `commands.prompt(request, source)`；`@deepseek-ai/dsh-agent/lib/index.js` 的 `currentInitiator()` 与 `@deepseek-ai/dsh-agent-preset-registry` 的 `composedPreset(ctx)` 仍在；`@deepseek-ai/dsh-client-ui-renderer/lib/client.js` 的 `slots.inject(key, callback)` / `slots.register(options, component)` 与 `@deepseek-ai/dsh-client-locale` 的 `register(ns, {zh,en})` / `bind(ns)` 都在；`@deepseek-ai/dsh-client-modules` 仍用 `window.__ModuleLoader__.load({id, factory})` 且 `require("react")` 从模块表解析。

### 踩坑（下次复测用）

#### 1. rc.4 的 `pluginManager/listBundles` 按 profile `dependencies` 判 `installed`

- **现象**：隔离实例在浏览器里打开插件页，「已安装插件」不列出本包；`pluginManager/listBundles` 中本包 `enabled:true`、`availability:"profile"`、`version:"0.40.0"`，但 `installed:false`，因此插件详情页（`plugins.bundle.config` 槽）也看不到。
- **根因**：`scripts/lib/dsh.mjs` 的 `prepareInstance()` 只把插件文件复制进 `profile/node_modules/@xia-sc/dsh-cc-studio`，profile `package.json` 的 `dependencies` 留成 `{}`；rc.4 的 plugin-manager 用 `dependencies.includes(name)` 判 `installed`（`sourceOf` 也给 `owned` 才读依赖 spec）。
- **做法**：本轮只在临时隔离实例（`tmp/` 下的 dom 探针）里把 profile manifest 改成 `"dependencies": { "@xia-sc/dsh-cc-studio": "file:./node_modules/@xia-sc/dsh-cc-studio" }` 后重启，插件页就出现「已安装插件」并可点开详情。**不是插件不兼容**，也不是用户真实环境的形态（真实安装的包本来就会写进 profile dependencies）。是否让 `prepareInstance()` 自动登记依赖（顺带让 DOM 实测默认能看到详情页）留给维护者决定，本轮没改 `scripts/lib/dsh.mjs`。

#### 2. 探针读 `agent.js` 要用具名导出

`lib/agent.js` 只有 `export { apply, inject, name, ... }`，没有 `default`；`await import(...)` 后要用 `mod.apply`。写临时探针时 `const { default: agent }` 会得到 `undefined`，报 `TypeError: Cannot read properties of undefined (reading 'apply')`，容易误以为是 rc.4 的问题。

#### 3. `cc_promptSession` 的失败外层是 `internal`，真实码在 `details`

`lib/host/shared.js` 的 `fail(code, message, details)` 把 `error.code` 固定为 `"internal"`，真实端点码在 `details.code`；`dispatch()` 的兜底 `catch` 则是 `details.code:"internal-error"`。对不存在的会话，`cc_promptSession` 自己 `catch` 后回 `details.code:"prompt-failed"`、`details.remoteCode:"session/not-found"`。断言时看 `details`，别看外层 `error.code`。

### 复现命令骨架

```powershell
# 0) 确认运行版本（本机桌面版）
cmd /c "dsh --version"   # → 0.3.0-rc.4

# 1) 离线
npm test

# 2) L2：组合快照写到 tmp（不覆盖 rc.1 fixture）
$env:DSH_COMPAT_TMP = (Resolve-Path '.\tmp').Path
node scripts/dump-config.mjs --out .\tmp\preset-composition-rc4.json

# 3) L3：隔离真机 smoke（CC_E2E_ROOT 指向可写临时目录）
$env:CC_E2E_ROOT = (Resolve-Path '.\tmp').Path
node scripts/e2e-smoke.mjs

# 4) 工具定义：用 rc.4 安装树的 dsh-tools 动态校验（ELECTRON_RUN_AS_NODE 才能读 app.asar）
#    脚本放到 tmp/ 下，伪 ctx.tools.register 只收集 33 个定义，再逐个 assertSupportedJsonSchema
$env:ELECTRON_RUN_AS_NODE = '1'
& $env:DSH_NODE_EXECUTABLE .\tmp\validate-tooldefs.mjs

# 5) 会话契约 / DOM：隔离实例 session/create(agentPreset:"cc") → cc_isCcMode 回 isCc:true；
#    浏览器（MCP Playwright）打开隔离实例 token URL → 选 CC 模式 → 胶囊 → 工坊 → 插件详情页。
#    若要验证 plugins.bundle.config，临时 profile 的 package.json 需登记本地依赖（见踩坑 1）。

# 6) 收尾：停掉后台隔离实例并删 tmp/（token 只在启动日志，不写进交付物）
```

### 未覆盖 / 边界

- 只在 Windows + 本机桌面版 `0.3.0-rc.4` 上实测；macOS/Linux 未测。
- 未用真实模型凭据发对话：`cc_promptSession` happy path 与「模型真实调用 33 个工具」没有跑（工具注册定义与 schema 已按 rc.4 校验，RPC 层已由 L3 覆盖）。
- 用户桌面 GUI、真实 profile 与真实用户数据全程未触碰（隔离 `DSH_HOME`/`HOME`/`USERPROFILE` + `CC_NO_LEGACY_ROOTS=1`，测完已清理）。

---

## 0.2.3-alpha.4 复测（2026-12-10，插件 0.36.0）

### 结论

**不是升级审计**：dsh 仍是 `0.2.3-alpha.4`，这次是插件自身的大重构后的**回归实测** —— 宿主半 `lib/index.js` 3015 → 234 行、44 个端点从 `switch` 改成 `ENDPOINTS` 映射表、拆出 12 个 `lib/host/*` 模块。真机表现与拆分前一致：三个挂载点 `active`、端点契约不变、预设 roster 无 `broken`、导出与 ST 探测正常。兼容矩阵不变。

### 实测六层

1. **RPC 端点表**（本次改动核心）：`ping` 回 `ok:true`；未知端点回 200 + `details.code="unknown-endpoint"`（**不是 404**，契约未变）；`cc_isCcMode` 回 `isCc:false`（无会话时兜底不抛错）。
2. **各域端点**（逐条覆盖拆出来的 `host/*` 模块）：`cc_setDraft`（`rev=1`）→ `cc_getDraft` 读回；`cc_saveToLibrary`（`created`）→ `cc_listLibrary`；`cc_createGroup` → `cc_patchBook`（`rev=1`）→ `cc_getBook`（`exists`）；`cc_exportJson`（文件名用卡名）；`validate`（`valid=true` 且 `structural.valid=true`）。
3. **三个客户端挂载点**：胶囊 `conversation.input.dock` 出现、文案里已含 store 状态；工坊 `shell.overlay` 七章节齐全 + 进度环（角色 3/4、世界观 0/5）+ 体检报告（`校验通过 · 0 个错误 1 个提示`）+「让模型修 / 自己改 →」；插件详情页 `plugins.bundle.config` 显示当前版本、两个组件「2 运行中」、特性图与设置面板。
4. **预设 roster**：切换菜单里「CC 模式」带描述且可点 → 未 `broken`；`presets/cc.patch.yml` 的包名解析正常。
5. **导出弹层与远程导入**：JSON / PNG / 写入PNG / CHARX 四入口齐全；ST 区块探测到本机 `SillyTavern 1.19.0`（`cc_stProbe` → `host/st.js` → `compat` 全链路通）。**没有点「开始导入」**——那会真的写进用户的 ST。
6. **诊断日志**：隔离实例日志 6 行、无 `error` / `rpc.throw`，埋点格式 `ep/ok/ms/code` 正常（成功记 debug、失败记 warn）。

### 踩坑

**① 信封是 `payload.args`，不是 `payload` 本身。**

- **现象**：手写 `fetch` 探针把 `{ sessionId, draft }` 直接当 `payload` → 所有端点收到空 `args`，表现为 `cc_setDraft` 回 `invalid-draft`、`cc_createGroup` 回 `invalid-name`、`cc_patchBook` 回 `invalid-group`。**看起来像端点被拆坏了**，实际是参数没进去。
- **根因**：`dispatch()` 只读 `payload.args`；客户端 `rpc()` 包的是 `payload:{ args: args||{} }`。
- **做法**：手写探针一律 `payload:{ args: {...} }`。真机复测时**先对一遍信封再怀疑代码** —— 这类「参数没进去」的失败会伪装成端点回归。

**② 隔离实例会读到真实用户的数据（只读安全，删除不安全）。**

- **现象**：隔离目录里只有探针建的 1 个组，但 `cc_listGroups` 返回 3 个 —— 多出来的是真实 `~/.dsh/cc-groups` 里的。
- **根因**：`dataRoots(sub)` 返回 `[主根, 旧根]`，主根跟着 `DSH_HOME` 走临时目录，**旧根永远是 `homedir()/.dsh`**；读操作依次回退旧根（这是「升级后还能读到老数据」的设计）。
- **边界**：**写只写 `[0]`** → 隔离实例不会改真实数据（用文件时间戳核对过）；但 `deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync` 都是「删两个根里的同名副本」（AGENTS §2 的要求），**在隔离实例里删组/删卡会删到真实数据**。
- **处理（0.37.0 已修）**：两半的 `dataRoots` 加了 `CC_NO_LEGACY_ROOTS=1` —— 命中时只返回主根，读不再回退、删除也退化成单根。**用 `dsh_web_isolated_login` 这类只改 `DSH_HOME` 的隔离时，启动前务必设上它**；`scripts/lib/dsh.mjs` 的实例（L2/L3）已默认开启。细节见 [ROADMAP.md](./ROADMAP.md) 4.6。

### 复现命令骨架

```text
# 1) 起隔离实例（独立临时 DSH_HOME，装本地仓库）
dsh_web_isolated_login({ install: ["link:<本仓库绝对路径>"] })

# 2) 页面里打端点（注意 payload.args 这一层）
#    fetch('/api/cc-studio', { method:'POST', headers:{'content-type':'application/json'},
#      body: JSON.stringify({ type:'client-request', rpcId, method:'ping', payload:{ args:{} } }) })

# 3) 确认落盘根真的隔离
#    cc_getLogLevel → value.dir 应指向那个临时 DSH_HOME，而不是 ~/.dsh

# 4) 收尾：关实例 + 清临时目录
dsh_web_isolated_stop()
```

**别在隔离实例里删组 / 删卡**（见踩坑 ②）。

---

## 0.2.3-alpha.4（2026-12-07，插件 0.29.3）

### 结论

桌面版当前版本 `0.2.3-alpha.4` 与插件 0.29.3 兼容。兼容矩阵补 `0.2.3-alpha.4`；L2 fixture 仍由 rc.1 生成（锚定下限，不随实测版本漂）。

### 升级影响（0.2.3-alpha.3 → 0.2.3-alpha.4）

读 `v0.2.3-alpha.3` 段共 **24 条**破坏性条目（脚本一次抽出 TSV，旧→新），逐条对插件表面（`connection.fetch.register`、`agents` / `agentPresets` / `sessionController` / `ctx.tools.register`、三个 Client 槽、两个 YAML patch）求交集：**0 条命中**。未命中里距离最近的几条与判定依据：

| 条目 | 为什么不命中 |
|---|---|
| `session-store-package` / `session-data-package` / `session-construction-data` / `session-empty-seed` | 插件不挂 `dsh-session` 行、不构造 Session（只用 `sessionController.prompt`）；alpha.4 组合里 `include:session` 已是 `dsh-session-store` |
| `models-remote` | 插件不读模型目录、不调 `models/catalog`；预设的 `tool-subagent` 配置键在 alpha.4 仍只有 `modelSelection` + `modelDiscovery` |
| `chat-node-presentation-hook` / `session-panel-indicator-removed` | 插件不注册 `conversation.chat.node` 与 `conversation.session.panel.indicator` |
| `cordis-emit-error-isolation` / `cordis-listener-removal-snapshot` | 插件无 `ctx.emit` / 事件监听 |
| `tool-call-parent` | `ToolExecutionInput.parent` 变对象，插件只读 `exec.agent`（仍在）与 `args`，不读 `parent` |
| CUA / 桌面渠道 / LiveShare / 执行环境协议 / pi-ai 目录与请求默认 | 不在插件表面内 |

### 实测四层

1. **运行时组合**：`cordis_inspect` host `Runtime.getVersion` = `0.2.3-alpha.4`；客户端三槽 `conversation.input.dock` / `shell.overlay` / `plugins.bundle.config` 在 Slots 树里都在，实机胶囊 → 工坊 overlay → 插件详情页设置面板全部渲染，浏览器 console 0 error。
2. **L2 组合**：`DSH_COMPAT_TMP=tmp/compat node scripts/dump-config.mjs --out tmp/preset-composition-alpha4.json`；顶层 23 行 + 组内 9 行，与 rc.1 fixture 逐字节一致（差异只有 `dshVersion` / `generatedAt`）。fixture 保持 rc.1 不覆盖。
3. **L3 全链路**：`CC_E2E_ROOT=tmp/compat node scripts/e2e-smoke.mjs`，29 项 **0 失败**。
4. **预设 roster 与包解析**：运行中实例 `POST /api/agentPresets/list` 返回 `cc`（无 `broken`）；预设用到的 28 个包名（含两个 `/tools` 子入口）在 `ELECTRON_RUN_AS_NODE` 的 asar fs 上全部可解析。

### 本次唯一发现：`SessionPromptRequest.mode` 必填（插件已修）

- **现象**：`cc_promptSession` 调 `sessionController.prompt` 时没传 `mode`。
- **实测反证**：同一份缺 `mode` 的请求走官方 `POST /api/session/prompt` → `gateway/input-invalid`（`wire field "request" failed boundary validation`）。
- **实测正证**：走插件端点 → `accepted:true`，会话事件里 `source.kind="user"`、`rpcId` 为插件生成的 id、模型正常回复 —— 因为宿主内部直调不过 typert 边界校验，缺省落到 `else agent.followup`。
- **为什么之前没发现**：`scripts/e2e-smoke.mjs` 从未覆盖 `cc_promptSession`（L3 只到草稿 / 导出 / 日志）。
- **处理**：0.29.3 显式传 `mode:"queue"`，`tests/prompt-session.test.mjs` 新增 ②d 钉住。

### 复现命令骨架（从零重跑本次审计）

```powershell
# 1) 抽区间条目（ELECTRON_RUN_AS_NODE 才能读 app.asar 里的 docs）
$env:ELECTRON_RUN_AS_NODE='1'
& $env:DSH_NODE_EXECUTABLE -e "<索引抽取脚本>" -- 0.2.3-alpha.3 0.2.3-alpha.4

# 2) 服务 / 槽位契约（省掉翻 asar）
cordis_inspect { platform:'host', provider:'Service', method:'listService', input:{service:'sessionController'} }
cordis_inspect { platform:'client', provider:'Slots', method:'listSubTree' }

# 3) L2 + L3（隔离实例，不写真实用户目录）
$env:DSH_COMPAT_TMP='tmp/compat'; node scripts/dump-config.mjs --out tmp/preset-composition-alpha4.json
$env:CC_E2E_ROOT='tmp/compat';   node scripts/e2e-smoke.mjs
```

---

## 0.2.3-alpha.3（2026-11-30，插件 0.29.1）

### 结论

桌面版当前版本 `0.2.3-alpha.3` 与插件 0.29.1 兼容，**运行时代码零改动**。兼容矩阵补 `0.2.3-alpha.3`；L2 fixture 仍由 rc.1 生成。

> 0.29.2 补记：本次审计时 `package.json` 只有 `dsh.compatibility`，没有 `engines.dsh`。运行时只读后者（`evaluatePluginCompatibility()`），所以「声明了兼容」当时并不成立 —— 见 0.29.2 的 CHANGELOG 与 `tests/preset-install.test.mjs` 第 8 节新增的三条守卫。

### 升级影响（0.2.3-alpha.2 → 0.2.3-alpha.3）

索引里没有 `v0.2.3-alpha.3` 段，按「离开的版本」读 `v0.2.3-alpha.2` 段，共 31 条破坏性条目。逐条对插件表面（`connection.fetch.register`、`agents` / `agentPresets` / `sessionController` / `ctx.tools.register`、三个 Client 槽、两个 YAML patch）求交集，命中/疑似 6 条：

| 条目 | 与插件的接触点 | 结论 |
|---|---|---|
| `tool-registry-roots` | 预设 `lib/agent.js` 用 `ctx.tools.register(def)` | alpha.3 的 `ToolsService` 仍 `implements ToolRegistry`，`register(tool)` 单参签名保留（移除的是 `register(tool, { when })` 的 `when` 与根注册表读取）；预设 `cc` 在 `agentPresets/list` 无 `broken`、RPC 正常 → 通过 |
| `react-19-client-runtime` | `lib/client.js` 手写 bundle，`require("react")` 从共享模块表拿 React | 只用 `React.createElement` + 带初始值的 `useRef`，无 `ReactDOM.render` / `findDOMNode` / `defaultProps` / `propTypes` / 字符串 ref → 通过 |
| `bundle-row-package-selection` | 插件本身是 bundle（两层 patch） | 插件 `package.json` 未把任何 `@deepseek-ai/*` 声明为 `dependencies`，bundle 行加载规则不变 → 未命中 |
| `client-packages-dynamic-plugins` | 客户端 inject `locale` / `conversation` / `layout` | 插件不组合 UI 包、不读 `__$dsh_client_module_manifest`；三挂载点实机 active → 未命中 |
| `factory-content-roots` / `hoc-slot-children-outlet` | 客户端 DOM / CSS | 不用 `useFactorySlot` / `renderFactorySlot`，也不用 `>` / `+` / `~` / `:empty` / `parentElement` 跨层选择器 → 未命中 |
| `responsive-standard-props` / `theme-standard-prop` | Slot props | 用 `ctx.slots.inject` 由框架注入 props，不手工构造 `GlobalStandardProps`，不读 `useTheme` / `useMediaQuery` → 未命中 |

其余 25 条（Forge / CUA / Office 改名 / SQLite 事件行 / 语音 / 桌面更新渠道 / Windows 权限 / 会话焦点值等）不在插件表面内。

### 实测五层

1. **运行时组合**：`cordis_inspect` host `Runtime.getVersion` = `0.2.3-alpha.3`；客户端三槽 occupant 全部 `active`（`conversation.input.dock` → `dsh-cc-studio-pill`、`shell.overlay` → `dsh-cc-studio-overlay`、`plugins.bundle.config` key `@xia-sc/dsh-cc-studio`）。
2. **L2 组合**：`DSH_COMPAT_TMP=tmp node scripts/dump-config.mjs --out tmp/alpha3-composition.json`；顶层 23 行 + 组内 9 行，`topRows` / `presetRows` / `nestedRows` / `presetConfig` 与 rc.1 fixture **逐字节一致**。fixture 保持 rc.1 不覆盖。
3. **L3 全链路**：`CC_E2E_ROOT=tmp node scripts/e2e-smoke.mjs`，29 项 0 失败（启动 / token 换 cookie / boot 清单 / 客户端资源与 rev 契约 / RPC / 草稿 / 导出 / 日志四端点 / 落库 / `originFingerprint` / `cc_yubaguScripts` / yubagu 体检开关）。
4. **预设 roster 与包解析**：隔离实例 `POST /api/agentPresets/list` 返回 `cc`（CC 模式，无 `broken`）；预设用到的 28 个内置包名（含 `dsh-plugin-manager/tools` / `dsh-plugin-market/tools` 子入口）在 `ELECTRON_RUN_AS_NODE` 的 asar fs 上全部可解析。
5. **引擎范围**：`>=0.2.2-rc.1` 对 `0.2.3-alpha.3` 严格 SemVer 为 false、`{ includePrerelease: true }` 为 true（预期，不据此误报）；`npm test` 全绿。

### 与 alpha.3 内置 `standard` 的行差（都不补）

- `tool-document`（原 `tool-office`，alpha.3 改名）：本预设从 rc.1 起就没有 office 行，属能力差异。
- `tool-cordis`：standard 新增行，CC 模式用不到。
- `skill-filesystem.customSkillDirs` / `tool-subagent-control.interrupt: false`：依赖 rc.2/rc.3 才有的键，补上会让下限 rc.1 整份预设 broken。

### 踩坑

#### 1. 工作区根的 `.compat-tmp` 可能被沙箱 Low 标签锁住

- **现象**：`mkdir .compat-tmp/l2-gen` → `EPERM`；目录能看到、`Get-Acl` 里有 `Everyone Deny DeleteSubdirectoriesAndFiles`，删不掉也建不了子目录。
- **根因**：上一轮 `workspace-write` 沙箱留下的低完整性标签/拒绝 ACE；`workspace_integrity fix` 在 workspace-write 会话里需要提权。
- **做法**：`prepareInstance()` 认 `DSH_COMPAT_TMP` 环境变量，把临时实例挪到可写目录（`tmp/`）；插件源仍从仓库根复制。L2/L3 都因此可跑，不必改工作区权限。

---

## 0.2.3-alpha.2（2026-11-23，插件 0.28.1）

### 结论

桌面版当前版本 `0.2.3-alpha.2` 与插件兼容，**运行时代码零改动**，只补 `dshReleases` 与文档。L2 快照仍由 rc.1 生成（锚定下限），alpha.2 只作为实测版本。

### 升级影响（0.2.2-rc.3 → 0.2.3-alpha.2）

读了 4 段、42 条破坏性条目：`v0.2.2-rc.3` / `v0.2.2-rc.4` / `v0.2.2-rc.5` / `v0.2.3-alpha.1`（索引里没有 `v0.2.3-alpha.2` 段，说明 alpha.2 自身无独立破坏）。逐条对插件表面（`agents` / `agentPresets` / `sessionController` / `connection.fetch.register`、三个客户端槽、两个 YAML patch）求交集，只命中两条：

1. **alpha.1 抬高 Node 下限到 24.22.3 / 26.13.1** —— 桌面版内置 Node 实测 `24.22.3`，恰好达线；系统 Node `26.13.1` 也满足。无代码动作。
2. **rc.3 起 Loader 校验 entry 选项、Include 按 YAML 1.2 解析** —— 两个 patch 在 alpha.2 上组合通过（L2 dump 成功），无代码动作。

其余 40 条（forge / PTC / CUA / Office skill / 个性化推荐 / `sessionQuery.inspectSession` / `list_agents` 返回形状 / `settings.plugins.tab` / conversation facet retain / action cards / web search / workspace-write 边界）都不在插件表面内。

### 实测四层

1. **运行时组合**（`cordis_inspect`，直接跑在桌面版实例上）：Loader 有 `include:dsh-cc-studio`；Config `status: absent`（与内置 `timer` / `llm` / `agent` 同语义 = 无 Config schema 可投影，不是失败）；客户端 `conversation.input.dock` → `dsh-cc-studio-pill`、`shell.overlay` → `dsh-cc-studio-overlay`、`settings.section` → `cc-studio` 三个 occupant 全部 `active`。
2. **L2 组合**：`node scripts/dump-config.mjs --out .compat-tmp/alpha2-composition.json`，dump 成功；与 `tests/fixtures/preset-composition.json` 比对，`topRows` / `presetRows` / `nestedRows` / `presetConfig` 逐字节一致。fixture 保持 rc.1，不覆盖。
3. **L3 全链路**：`node scripts/e2e-smoke.mjs`，0 失败（启动 / token 换 cookie / boot 清单 / 客户端资源与 rev 契约 / RPC / 草稿 / 导出 / 日志四端点 / 落库 / `originFingerprint`）。
4. **引擎范围**：用安装自带 semver + `{ includePrerelease: true }` 判定 `>=0.2.2-rc.1` 满足 `0.2.3-alpha.2`（严格 SemVer 判 false 是预期，不能据此误报）。

### 踩坑

#### 1. `DSH_INSTALL_DIR` 可能指向 native API 看不透的 asar 路径

本机 `DSH_INSTALL_DIR` 指向 `...\app.asar\dsh\node_modules\@deepseek-ai\dsh`，`Test-Path` / 普通 node 的 `fs` 恒为「不存在」。读版本与 upgrade-guide 必须用文件读取工具，或 `ELECTRON_RUN_AS_NODE=1 "<安装目录>\DeepSeek Harness.exe" -e "..."` 在 Electron 的 fs 上读。

#### 2. `Config` 目录里的 `absent` 不是「加载失败」

它表示该 entry 没有 Config schema 可投影；内置 `timer` / `llm` / `agent` 也是 `absent`。判断插件是否加载成功，要看客户端槽 occupant 是否 `active` 与 `--dump-config` 是否组合出预期行集。

### 可复现命令骨架

```powershell
# 运行时组合（宿主侧）
cordis_inspect { platform:'host', provider:'Runtime', method:'getVersion' }
# 客户端槽（三处都应 active）
cordis_inspect { platform:'client', provider:'Slots', method:'listSubTree', input:{ root:'conversation.input.dock' } }
# L2
node scripts/dump-config.mjs --out .compat-tmp/alpha2-composition.json
# L3
node scripts/e2e-smoke.mjs
```

## 0.2.2-rc.3（2026-11-16，插件 0.26.1）

### 结论

桌面版当前版本 `0.2.2-rc.3` 与插件兼容，**运行时代码零改动**，只补 `dshReleases` 与文档。L2 组合快照仍由 rc.1 生成（锚定下限），rc.3 只作为实测版本。

实测三层：

1. **L2 组合**：本机 Desktop 的 `DeepSeek Harness.exe` 直接跑 `node scripts/dump-config.mjs --out .compat-tmp/rc3-composition.json`（`findDsh()` 自动探测，`prepareInstance` 注入 `ELECTRON_RUN_AS_NODE=1`）。dump 成功，preset-cc 顶层 23 行 + 组内 9 行，与 rc.1 快照逐行一致。
2. **L3 全链路**：同一 exe 跑 `node scripts/e2e-smoke.mjs`，0 失败（启动 / token 换 cookie / boot 清单 / 客户端资源与 rev 契约 / RPC / 草稿 / 导出 / 落库 / `originFingerprint`）。
3. **broken 判定**：`mountPreset → auditRows` 的失败判据是包 / 子入口解析不到。桌面版的 `node_modules` 在 `app.asar` 里，普通 node 的 fs 看不透，所以用 `ELECTRON_RUN_AS_NODE=1 "<exe>" check-resolve.mjs <web-app/package.json> <presets/cc.patch.yml>` 在 asar 里逐个 `createRequire().resolve()`：CC 预设用到的 28 个包名（含 `@deepseek-ai/dsh-plugin-manager/tools` / `dsh-plugin-market/tools` 子入口）全部可解析。

### rc.3 的 standard 与 rc.1 的差异（都不补）

| 差异 | 为什么不补 |
|---|---|
| `tool-office` 行 | rc.1 没有这个包；加上会让下限版本整份预设 broken。能力差异（CC 模式不需要 Office 工具）。 |
| `tool-subagent-control.interrupt: false` | rc.2 起才有的配置；rc.1 上不认。 |
| `skill-filesystem.customSkillDirs` | 表达式依赖 loader 注入的 `baseUrl`（rc.3 才提供）；rc.1 上求值失败，整份预设 broken。 |

结论写进 `AGENT-NOTES.md` §J 与 CHANGELOG，避免下次升级把它们当成「漏抄」补上。

### 踩坑

#### 1. 桌面版 exe 可以直接喂给现有脚本，不需要另写启动器

`findDsh()` 已经会扫 `%LOCALAPPDATA%\Programs\DeepSeek Harness`；`prepareInstance()` 的 env 带 `ELECTRON_RUN_AS_NODE=1`，`spawnSync(exe, [bin, ...args])` 在 GUI 子系统 exe 上也能同步拿到输出。之前 COMPAT-AUDIT 记的「GUI exe 的 `&` 不等待」只影响 PowerShell 直接调用，不影响这两条路径。

#### 2. 解析检查要跑在 Electron 的 fs 上

普通 node 里 `existsSync('...app.asar\\...')` 恒为 false（`findDsh` 的兜底判据也因此只看 `resources/app.asar`）。验证包可解析必须在 `ELECTRON_RUN_AS_NODE=1` 下跑脚本，否则会把「asar 不可见」误判成「包不存在」。



### 结论

dsh 兼容下限从 `0.2.0-rc.2` 抬到 `0.2.2-rc.1`。**运行时代码零改动**：为 0.2.0 / 0.2.1 写的分支在 0.12.0 抬到 0.2.0-rc.2 时已经清完，这次只清声明层 —— 删 `tool-subagent.modelSelectionSettings` 旧键、补回 `tool-schedule` / `tool-plugin-market` 两行、改矩阵与测试。

对照依据：本机源码 checkout（`<deepseek-harness checkout>`）的 HEAD 恰好是 `0.2.2-rc.1`（顶层 `package.json` 的 `version`），直接读 `packages/bundle/web-app/presets/standard.patch.yml` 与 `packages/subagent/tool-subagent/src/index.ts` 核对，不必猜包名。

### 记录：`connection.fetch.register` 的两次判断（0.26.x 不改 → 0.27.0 已迁）

`HostConnectionFetch` 自 `0.2.0-rc.1` 起就存在（`git log -S 'HostConnectionFetch'` 只命中 `e5e4b02742`，首个包含它的 tag 是 `dsh-v0.2.0-rc.1`）。0.26.x 第一次评估的结论是「不改」，保留在这里作对照：

- `get fetch()` 的 owner 是 `HostConnectionService.this.ctx`，但注册只写 `this.fetchRoutes`、不碰 `webServer` —— 外部插件**能**注册；只是 disposer 挂在 connection 的 fiber 上，插件必须自己用 `ctx.effect` 包一层。
- exact 路由按 pathname 精确匹配；「未知端点回 200 + 失败帧」仍能在 body 内保留（URL 不再编码 endpoint）。

0.27.0 推翻「不改」并完成迁移。决定性证据是官方源码：`connection.rpc.handle()` 在 `packages/` 与 `apps/` 里**零消费方**（13 处真实使用全是 `fetch.register`），`/api` 的 interceptor 被 `typertGateway` 独占；官方架构笔记还把「各 owner 在 `/api` 上注册 exact Fetch route」写成插件端点的正规入口。迁移后删掉约 150 行自维护协议（围栏 / body 读取 / 48MB 上限 / 信封发送），交接给 Connection 的 trust、认证、body 与上限。

迁移时踩到的坑：

1. **客户端测试的桩点必须换**：旧测试 mock `ctx.connection.rpc.call`，迁移后客户端走全局 `fetch`，桩会静默不生效（表现为「请求没发出」）。统一用 `tests/harness.mjs` 新增的 `installClientRpc()`。
2. **客户端 `rpc()` 必须定义在 factory 级**：`createStore`（写/读草稿）与 `apply`（轮询）不在同一闭包；定义在 createStore 里会让 apply 侧报 `rpc is not defined`。
3. **批量改测试要先归一化 CRLF**：`^const calls = \[\];\n` 在 CRLF 文件里匹配不到，会留下重复声明。
4. **UI 层不许出现中文字面量**：传输错误的 message 写成英文诊断串（`RPC failed (HTTP 413)`），否则 i18n 源码守卫会红。
5. **非 POST 回 404、超限回 413**：这是 Connection 的语义；前缀路由时代的 405 / 自管 48MB 断言必须删掉，否则测试在测官方契约而不是插件。

### 用目标版本重建 L2 快照

本机桌面版是 `0.2.2-rc.3`，**不能**用它生成 rc.1 的 fixture（`dshVersion` 会写错，行集也可能漂）。临时装一份 rc.1，并用脚本支持的 `DSH_EXE` / `DSH_BIN` 指过去：

```powershell
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
npm install --prefix .compat-tmp/dsh-rc1 --no-save --no-audit --no-fund `
  @deepseek-ai/dsh@0.2.2-rc.1 --cache .compat-tmp/npm-cache
$env:DSH_EXE = (Get-Command node).Source
$env:DSH_BIN = (Resolve-Path '.compat-tmp/dsh-rc1/node_modules/@deepseek-ai/dsh/lib/bin.js').Path
node scripts/dump-config.mjs
```

`.compat-tmp/` 已 gitignore；`--cache` 指到工作区内，避免 npm 去写系统 cache 被沙箱拒。

配套的 L3 用同一组环境变量：`node scripts/e2e-smoke.mjs`。它验的是宿主 / RPC / 客户端资源，不依赖 fixture 版本，但**必须**也用 rc.1 跑一遍，否则「预设补回两行后没有 broken」这件事只有 dump 的间接证据。

### 踩坑

#### 1. fixture 的版本号是「生成时用的那个 dsh」，不是「声明的最低版本」

`tests/preset-composition.test.mjs` 断言 fixture 的 `dshVersion` 在 `dshReleases` 里且 compatible。抬下限后如果把 fixture 留成旧版本，这条会红；如果拿本机 rc.3 生成，虽然也能过（rc.3 不在矩阵里就会红），但记录的就不是目标版本。**先定目标版本，再用同版本 dsh 生成 fixture**，顺序不能反。

#### 2. README 的版本守卫会拦住「不再支持 0.2.0 / 0.2.1」这句话

`tests/preset-install.test.mjs` 第 7 节把 README 里所有 `0.x.y` token 钉在 `dshReleases` / 范围 / 未实测白名单 / 插件版本并集内。删掉 `0.2.0-rc.2` 等条目后，README 里如实写「不再支持」的版本号就会变成 stray。做法：白名单数组改名成「未实测 / 已弃用」，把裸 `0.2.0` / `0.2.1` 与所有旧 rc 一起收进去（裸版本号也要收，因为守卫按三段 token 匹配）。

## 0.2.2-rc.2（2026-11-12）

### 结论

插件 0.20.0 与 dsh `0.2.2-rc.2` 兼容，无需改运行时代码；只补了兼容声明与文档。审计环境：Desktop 安装的 `0.2.2-rc.2`（Node 24.21 / hostProtocol 4），隔离 `DSH_HOME` + `HOME` + `USERPROFILE`，profile 只组合 `dsh-base` + `dsh-web-app` + 本插件。

### 踩坑

#### 1. asar 里的文件，普通 Node 和 PowerShell 都读不到

- **现象**：`Get-Content '<安装目录>\resources\app.asar\dsh\...'` 报路径不存在；`require('.../app.asar/...')` 报 `MODULE_NOT_FOUND`。
- **根因**：`app.asar` 是归档，只有 Electron 打过补丁的 `fs` 能穿透。
- **做法**：单个文件用 agent 的 read 工具；列目录/搜内容写个小脚本，用 `ELECTRON_RUN_AS_NODE=1 "<DeepSeek Harness.exe>" script.mjs <dir>` 跑（`fs.readdirSync` / `readFileSync` 都可用）。普通 `node` 不认这个环境变量。

#### 2. 桌面版的 dsh CLI 不是普通 exe

- **现象**：`& "<DeepSeek Harness.exe>" <asar>\...\dsh\lib\bin.js --version` 立即返回，进程根本没起来。
- **根因**：Windows GUI 子系统可执行文件，PowerShell 的 `&` 不会等待。
- **做法**：用 `System.Diagnostics.ProcessStartInfo`（`UseShellExecute=$false`）同步等，或直接 `cmd /c` 包装。别用 `Start-Process` 猜。

#### 3. web 实例的日志永远是空的

- **现象**：用 `ReadToEnd` 收 stdout 的包装脚本，启动 web 后日志文件一直是 0 字节。
- **根因**：`ReadToEnd` 要等进程退出才返回，而 web 不退出；换成 `BeginOutputReadLine` 事件在后台 pwsh job 里会抛 `PSInvalidOperationException: 此线程中没有可用于运行脚本的运行空间`。
- **做法**：让 **cmd 负责重定向**——`cmd /c "start-web.cmd"`，脚本里 `"...exe" "...bin.js" <args> > web.log 2>&1`。日志实时落盘，job 只负责保活。

#### 4. 不能在真实 profile 上起实例

- **现象**：`DSH_HOME` 保持真实值时启动立刻 `EPERM: open '...\profiles\web\package.json'`。
- **根因**：`dropRetiredBundles` 启动时要重写 profile manifest；沙箱 `workspace-write` 只允许写工作区。即使不放行，它也会真的改用户 profile。
- **做法**：`DSH_HOME` / `HOME` / `USERPROFILE` 三个一起指向工作区临时目录（只改 `DSH_HOME` 会从 `homedir()` 读到真实数据）。

#### 5. 临时 profile 不需要（也搬不动）shipped bundles

- **现象**：想把 desktop 的 `node_modules` 链进临时 profile，`New-Item -ItemType Junction` 报「需要管理员权限」，`cmd /c mklink /J` 报 `Access is denied`。
- **发现**：`@deepseek-ai/*` 这些 shipped bundle 由 **CLI 自己的安装树**解析，profile 的 `node_modules` 里没有也能正常组合；只有第三方插件必须从 profile 解析。
- **做法**：临时 profile 的 `node_modules/@xia-sc/dsh-cc-studio` 直接**复制**插件文件（`lib/`、`presets/`、`cordis.patch.yml`、`package.json`、`icon.svg`），`package.json` 里 `dsh.profile.bundles` 写 `dsh-base` + `dsh-web-app` + 插件即可。

#### 6. `--dump-config` 被管道截断会死锁

- **现象**：`dsh <profile> --dump-config | Select-Object -First 30` 一直不返回。
- **根因**：`Select-Object -First` 读够就关管道，上游 `ReadToEnd` 写不进去。
- **做法**：输出重定向到文件，或整段 `Out-String`；不要对长输出用 `-First`。

#### 7. `--no-open` / `--port` 透传不稳

- **现象**：`dsh <profile> --no-open --port 59911` 实际起了默认 3080，还打印「opening the default browser」。
- **做法**：用 cmd 包装脚本显式传参（本次 59911 与 `--no-open` 都生效）。端口是互斥资源，先确认空闲。

#### 8. 没有会话时胶囊根本不渲染

- **现象**：打开首页/欢迎页，`document.body.innerText` 里搜不到「CC」「角色卡」，以为插件没加载。
- **根因**：`conversation.input.dock` 是 **session scope**，要真实会话的输入区；欢迎页只有「选择工作区」占位。
- **做法**：先确认插件在 boot 清单里（`window.__DSH_BOOT__.entries` 有 `@xia-sc/dsh-cc-studio`），再经「选工作区 → 选 CC 模式」进入会话，胶囊才出现。

#### 9. 沙箱里目录选择器 spawn EPERM

- **现象**：点「选择工作区」弹「无法打开文件夹: directory picker failed: spawn EPERM」。
- **做法**：不走原生目录选择器。直接往 `<DSH_HOME>/storages/workspace.json` 写一条测试 workspace（`unit` + `global.workspaceIds` + `tables.workspaces`），重启 web 后从菜单选它。

#### 10. 页面 401 不是插件问题

- **现象**：直接开 `http://127.0.0.1:<port>/` 返回 401。
- **做法**：用 `dsh web` 启动时打印的 `/?token=…` 先换 cookie，再让 playwright 访问；RPC 的 POST 也带这个 cookie 过 `requestRejection` 围栏。

#### 11. 未知端点返回 200 是设计，不是失败

- **现象**：随手调了一个不存在的端点，得到 `200` + `{ok:false,error:{details:{code:"unknown-endpoint"}}}`。
- **结论**：这是线协议刻意避免 404 泄露路由；判断 RPC 是否健康要看**已知**端点（`ping` / `cc_isCcMode` / `cc_listTargets`）。

#### 12. 升级指南要按「离开的版本」取

- `docs/upgrade-guide/README.md` 的 `## v<T>` 是「从 vT 升到下一个版本」的改动，`v0.2.2-rc.1` 那一节才是 rc.1 → rc.2。
- 索引两百多行，分段读；先按插件 surface（connection / webServer / agents / agentPresets / slots / preset 行）筛，再只读命中的 `guide.zh.md`。
- 本次 17 条只命中 3 条，其中两条无关、一条仅 macOS。

#### 13. macOS 专属项不能写成「已验证」

- `window-drag-regions` 只影响 macOS Desktop 的自定义浮层（`data-window-drag-exclude`）。Windows/Web 行为不变，本次平台测不到，只能记「待 macOS 实测」。
- 同理，任何以 `process.platform === 'darwin'` 为前提的结论，在 Windows 上只能做静态核对。

#### 14. npm 查询在沙箱里会被 cache 拦

- **现象**：`npm view @deepseek-ai/dsh versions` 报 `EPERM ... npm\_cacache\tmp`。
- **做法**：`--cache <工作区内目录>`；或直接用本机已安装的 dsh 包做审计，不必联网比对（本次目标版本正好就是本机安装版本）。

#### 15. PowerShell 输出中文乱码

- 默认 GBK 会把 utf8 输出打成乱码。所有脚本开头加 `[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)`。

### 下次升级的检查单

1. 读 `DSH_INSTALL_DIR/package.json` 确认目标版本；读 `docs/upgrade-guide/README.md`，按「离开的版本」筛指南。
2. `dsh <profile> --dump-config` 确认组合（不 mount）。
3. 对目标版本的 `@deepseek-ai/dsh-web-app/presets/standard.patch.yml` 与 `presets/cc.patch.yml` 逐行对。
4. 核对契约面：`connection.requestRejection`、`webServer.register({kind:"prefix"})`、`agents.currentInitiator/get`、`agentPresets.composedPreset`、三个 Client slot、`locale.register/bind`、RPC 信封。
5. 隔离实测：`npm run fixture:dump`（组合快照）→ `npm run e2e`（起 web、token 换 cookie、RPC / 写草稿 / 导出）→ DOM 三挂载点按 `AGENT-NOTES.md` §K 的 Playwright MCP 步骤看一遍。
6. `npm test` 全绿。
7. 更新 `package.json` 的 `dshReleases`、`README.md` / `README_EN.md` 矩阵、`AGENT-NOTES.md` §J、`CHANGELOG.md` 顶部小节。

---

## 2026-11：把「隔离实测」脚本化（L2 / L3）

`scripts/dump-config.mjs`（组合快照）与 `scripts/e2e-smoke.mjs`（真机 smoke）落地时踩到的坑。
结论文档在 `ROADMAP.md` §4.1，这里只记会重复踩的。

#### 1. app 参数必须写 `--profile <name>`

- **现象**：`dsh l2 web --no-open --port 6000` 直接报 `error: too many arguments. Expected 0 arguments but got 1: web.`
- **根因**：第一个位置参数是 profile 名，profile 决定挂哪个 app；`web` 被当成 app 参数传给了一个不接参数的 app。
- **做法**：统一 `dsh --profile <name> [app 参数]` —— `--profile l2 --dump-config`、`--profile e2e --no-open --port N`。

#### 2. 桌面版的 CLI 入口在 asar 里，`existsSync` 看不到

- **现象**：`Test-Path '...\resources\app.asar\dsh\lib\bin.js'` 为 false，探测脚本永远找不到 dsh。
- **根因**：`app.asar` 是归档文件，只有 Electron 打过补丁的 fs 能穿透。
- **做法**：探测只校验 `exe` + `resources/app.asar` 存在；`bin` 路径照写 —— `ELECTRON_RUN_AS_NODE=1 "<exe>" "<bin>" ...` 能正常跑。

#### 3. 子进程输出必须接文件描述符

- 与上文「cmd 负责重定向」同源：`stdout/stderr` 走管道（`stdio: 'pipe'`）在禁子进程沙箱里 EPERM。
- **做法**：`spawnSync` / `spawn` 用 `stdio: ['ignore', fd, fd]`（`fs.openSync` 一个日志文件），再去读文件。

#### 4. `process.exit` 会跳过 `finally`

- **现象**：启动失败（没等到 token URL）时，临时实例与 web 进程都留在盘上 / 内存里。
- **做法**：实例建起来之后的失败一律 `throw`，kill + 清理放 `finally`；Windows 上 `taskkill /PID <pid> /T /F` 之后等 1s 再删目录（句柄没松时 `rm` 会 EBUSY）。

#### 5. 端口与实例目录每次重建

- 用 `net.createServer().listen(0)` 拿空闲端口，别写固定端口；实例目录（`.compat-tmp/<name>-gen/`）每次 `rm -rf` 重建，避免上一次的 profile 状态污染下一次。
