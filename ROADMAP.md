# ROADMAP — 待办与决策记录

> 0.21.0 发布后的一次评估记录，2026-12-26 追加 §5（GitHub issues #19–#32 分级）。**这里不是承诺清单**：每条都写清"现状（代码位置）→ 为什么值得做 → 落地方案 → 待拍板 / 待实测 → 成本"，做完就把它删掉或标成已完成。
> 结论先放这里：插件已经不缺"能写什么"，缺的是"写完到底对不对"——第 1 条（导入后回读核对）已于 0.35.0 做完、第 2 条基础版于 0.38.0 做完；**当前先看 §5：P0 是 #20 / #19（#25 已在 0.43.0 完成，#28 已在 0.43.1 完成）**。

## 优先级总览

| # | 事项 | 类型 | 价值 | 成本 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 2 | 更新已存在的卡（而不是每次新增一张） | 功能 | 中高 | 中 | **基础版已完成（0.38.0）**；剩「覆盖前备份」未排期 |
| 4 | 工程债：测试护栏 / persona 预算 / 客户端体积（观察） | 工程 | 中 | 高 | 4.2 已收口（0.33.0）、4.4 已定规范；4.1 待拍板、4.3/4.5 观察 |
| 4.6 | 隔离实测模式：禁用旧根回退 | 工程 | 中（测试安全） | 低 | **已完成（0.37.0）** |
| 4.7 | 兼容窗口：0.3.0-rc.5 + 0.4.0-alpha.1 + 0.4.1-alpha.1 | 兼容 | 中（稳定版多数用户） | 低 | **已开（0.42.4）；0.4.1-alpha.1 实测纳入（0.48.2）**；0.3.x 移除条件已满足，待执行 |
| 5 | GitHub issues #19–#32（0.42.6 实测反馈） | 体验 / 正确性 / 安全 / 护栏 | 高（P0：正确性与误触发） | 中–高（分项看 §5） | **B4 已合并发布 0.47.0（#27/#32 Done）；14 条全部完成并发布（见 §5.5）** |

---

## 2. 更新已存在的卡

### 现状（2026-12-11 按 ST 1.19 源码复核）

**基础能力早就有**：0.27.1 起 `cc_stImport` 就会用 `card.list` 查重，`overwriteCard:true` 时把实际 `avatar` 作为 `preserved_name` 传给 `/api/characters/import`。所以「改完卡再导入 = ST 里多一张」这条**不再成立**。

**源码确认的三条事实**（`src/endpoints/characters.js`）：

| 事实 | 依据 |
| --- | --- |
| 覆盖 = 原地替换 `characters/<stem>.png` | `getPreservedName()` → `path.parse(preserved_name).name`；`importFromPng` 里 `preservedFileName \|\| getPngName(...)` 直接用它，不查重不加后缀 |
| **聊天记录保留** | `writeCharacterData` 只写 `<characters>/<stem>.png`，完全不碰 `chats/<stem>/` |
| **卡字段全量替换** | `importFromPng` 走 `readFromV2()` 重建整卡 —— 你在 ST 里手改过的字段会被覆盖 |

**不能用 `/api/characters/edit`**：它只走 `charaFormatData(request.body)`（表单字段拼卡），**不吃 `character_book`** —— 拿它更新会把卡内世界书整段丢掉。

### 已收口（0.38.0）

- **多张同名不再自动选**：`/api/characters/all` 的返回顺序没有保证，取 `sameCards[0]` 等于撞运气。现在多张时回 `st-card-ambiguous` + 候选列表，客户端渲染成可点的一列，选中后作为 `overwriteAvatar` 显式指名。
- **覆盖前快照**：覆盖前先 `card.get` 读回旧卡，把「描述字数 / 世界书条数 / 创建时间」放进回执的 `card.replaced`，客户端在结果文案里一并说出来 —— 用户事后才知道丢了什么。
- **文案说准**：「覆盖同名卡」→「更新 ST 里的同名角色卡（字段全量替换，聊天记录保留）」。
- 钉住：`tests/st-import.test.mjs` ④t / ④u / ④v。

### 仍可做（有价值但未排期）

- **覆盖前备份**：把旧卡的 PNG 导出到本地（`/api/characters/export`）再覆盖，出问题能回滚。成本：宿主 +20 行 + 客户端一个「恢复」入口。
- **UI 上区分「更新」与「另存」两个按钮**，而不是一个勾选框 + 一次导入。

### 明确不做

- **按卡名自动匹配全部同名卡并逐张覆盖**：破坏性太强，而且用户几乎不会想要「一次覆盖三张同名卡」。
- **用 `/edit` 省掉重新上传 PNG**：会丢 `character_book`（见上表），代价远大于收益。


## 4. 工程债

> 只做「能被测试钉住」或「有明确触发条件」的事。三件事分开排期：护栏（4.1）→ 预算（4.2）→ 观察（4.3）。
>
> **代码结构债（文件多大、怎么模块化）不在这里**，见 [MODULARIZATION.md](./MODULARIZATION.md) —— 那份文件按「现状数据 → 方案 → 风险 → 验收 → 成本」记，做完就删。

### 4.1 测试护栏：L1/L2 已进 `npm test`，L3 单独跑

现状（2026-11 实测）：

- **已有**：`rpc-channel.test.mjs` 用真实 `node:http` + 假 cordis ctx 锁住围栏 / 信封 / 48MB 上限；十几个客户端测试把 `lib/client.js` 整段当函数体执行，语法与 `__ModuleLoader__.load` 已被覆盖。所以「线协议」和「能不能加载」都不是缺口。
- **L1（已进 `npm test`）**：`tests/harness.mjs` 提供 `check()` / `finish()` / `readRepo()` / `createFakeReact()` / `loadClient()`，37 个测试文件的汇总块与十几份假 React 收敛成一份（净 -425 行）。`release-notes.mjs` 抽出 `buildRelease()` 纯函数，测试改为 import、不再 `execFileSync`。新增 `tests/entry-guards.test.mjs`：三入口可加载、bundle id = 包名、`exports` 三入口、`dsh.bundle.patch` 两层文件存在（用 import / 装载代替 `node --check`，同样不依赖子进程）。验收达成：**受限沙箱里 `npm test` 全绿**。
- **L2（已进 `npm test`）**：`scripts/dump-config.mjs`（`npm run fixture:dump`）在隔离 DSH_HOME 上真跑一次 `dsh --profile <p> --dump-config`，把 preset-cc 的行集 / 包名 / 版本落到 `tests/fixtures/preset-composition.json`；`tests/preset-composition.test.mjs` 离线比对（行集、包名逐字、版本在 `dshReleases` 里、preset id/显示名）。fixture 当前对应 dsh `0.4.1-alpha.1`（在兼容窗口内）。没装 dsh 时 `--if-installed` 跳过。
- **L3（单独跑，不进 `npm test`）**：`scripts/e2e-smoke.mjs`（`npm run e2e`）起真实 `dsh web` → 日志里拿 token URL → 换会话 cookie → 首页 200 + `__DSH_BOOT__` 可解析 + boot 清单含本插件 → **客户端资源（boot 的 entry URL）200 / 是 `__ModuleLoader__` 外壳 / 批次 rev 改坏必须 404 / 主资源 200** → RPC `ping` / `cc_isCcMode` / `cc_listTargets` → `cc_setDraft` 写最小卡 → `cc_exportJson` 核对 spec / 名字 / 时间锚定。本机实测全过（断言数由脚本输出，别写死）；实例建在 `.compat-tmp/`，结束 kill + 清理。
- **CI（2026-11）**：`.github/workflows/e2e.yml`（手动触发）在 ubuntu-latest 上用 `npm i -g @deepseek-ai/dsh` 装 CLI，再用 `DSH_EXE` / `DSH_BIN` 指给 L2 / L3 脚本；`publish.yml` 仍只跑 `npm test`（L1 + L2 的离线比对，不启服务）。本地用 npm CLI 实测过 L2 离线比对与 L3 全部通过（各轮记录见 `COMPAT-AUDIT.md`）。
- **DOM 验证（2026-11 实测，未脚本化）**：用 Playwright MCP（会话内工具，不是仓库依赖）打开实例 token URL → 选工作区 → 选「CC 模式」→ 胶囊 `🎭 角色卡工坊 · 0 lore · 草稿` 出现 → 点开工坊 overlay（7 个锚点 + 动作栏）→ 设置 → 「角色卡工坊」分区完整渲染。三个挂载点 **当时**是 `conversation.input.dock` / `shell.overlay` / `settings.section`；0.28.2 已把设置面板从设置导航搬到**插件详情页**（`plugins.bundle.config`，keyed by 包名），所以现在第三个是 `plugins.bundle.config`。预设菜单里「CC 模式」带正确描述（roster 没 broken）。
- **待拍板：DOM 断言要不要进脚本**：`npm run e2e` 目前只到 boot 清单 + RPC。加 playwright 会成为仓库第一个开发依赖（CI 还要下浏览器），不加就保持「MCP / 人工验证 + 上面这条步骤记录」。倾向不加 —— 真要自动化就单独一个 workflow，别塞进 `npm test`。

### 4.2 persona 预算（已收口，0.33.0）

`presets/cc.patch.yml` 的 `prefix` 是**每一轮**都在 system prompt 里的成本（不是首轮一次）。几次优化：

| 版本 | 字符数 | 做了什么 |
| --- | --- | --- |
| 0.24.1 | 2634 | 基线（时间锚定 3 处、`cc_validate` 5 处、`cc_release_draft` 2 处、整段工具名清单） |
| 0.24.2 | 2115 | 第一步：合并重复语义、删掉工具名清单 |
| 0.33.0 | **1462** | 第二步：把「只在调工具时才需要」的信息搬进工具说明 |
| 0.41.0 | **1851** | 第三步：写卡前置确认门禁（安全规则必须每轮生效，同时删掉“随便/跳过也要推断补全”的旧冲突规则） |
| 0.41.1 | **2121** | 第四步：写卡前置确认改用 `ask_user_question` 逐项询问（一次只问一项、先给建议选项、接受自由输入） |

第二步搬走的是四类：6 步的**字段清单**（→ 各自工具 description 的参数表）、**装饰器与 CBS 写法**（→ `cc_add_lorebook_entries` 的 `content` 参数说明）、**canon 长度上限**（→ `cc_validate` 的 `canon` 参数说明）、**ST 的 Main/Jailbreak 映射**（→ `cc_patch_character`）。persona 只留顺序、门槛与三处行为锚点。

`tests/persona-budget.test.mjs` 钉住：字符上限 **2160**（0.41.0 因写卡前置确认门禁从 1550 抬到 1900；0.41.1 因逐项询问协议再抬到 2160；新增规则先写清理由）、规则出现次数上限、25 个必留锚点、六步顺序。

**仍需人工验证**（不假装能自动评测）：固定 3 场景看工具调用序列 —— 新卡（六步走全）、改卡（不重写整张）、交付（`cc_release_draft` 被调）。改 persona 后跑一次。

量级参考：工具 schema 侧约 11k 字符（≈ persona 7 倍），真要省 token 该在那边做；persona 优化的收益是**规则不被稀释**。

### 4.3 客户端体积（观察项，不是债）

`lib/client.js` 实测 330KB / gzip 94KB（`lib/agent.js` 246KB / 78KB，2026-11 实测）。手写单文件是架构选择（AGENTS §2），**不改**。

触发条件（满足其一才评估）：gzip 后 > 150KB；或生产实例「boot 完成 → 胶囊可见」> 300ms；或首次打开工坊 > 150ms。

### 4.4 文档里的硬编码数字

本节旧版写的「约 290KB」「约 2.8k 字符 ≈ 2k token/首轮」全部过期（实为 330KB / 2.6k 字符 / ≈1k token），与 AGENTS §5「不写会漂的精确计数」冲突。

做法：数字只留量级，或由 `tests/persona-budget.test.mjs` 这类测试直接输出实测值；写死之前先跑一次。

### 4.5 `npm test` 的组织方式

仍是几十条 `&&` 串行（无 runner），但已经**零子进程依赖**，受限沙箱里能跑完；实测约 8s，所以**不急着迁 `node --test`**。等测试数继续涨或出现 flaky，再加 `tests/run.mjs`（并行 + 失败摘要）。

观察：`rpc-channel.test.mjs` 的 `cc_listGroups` memberCount 断言在机器重负载下偶发失败过一次（单独跑 10/10、连续 `npm test` 5/5 均通过）；那是「写组后立刻读库」的时序敏感点，若再次出现先查读写快照是否同一份，别误判成重构回归。

### 4.6 隔离实测模式：禁用旧根回退（已完成，0.37.0）

**现状**：`dataRoots(sub)` 返回 `[主根, 旧根]`（主根 = `DSH_HOME` 或 `~/.dsh`；旧根 = `homedir()/.dsh`）。两半各一份**逐字同构**实现：`lib/host/shared.js`（宿主）与 `lib/agent-runtime.js`（工具半）。

**为什么会咬人**（2026-12-10 真机隔离实测，详见 `COMPAT-AUDIT.md` 该次复测的踩坑 ②）：

- **只改 `DSH_HOME` 的隔离**（`dsh_web_isolated_login` 就是这样）→ `homedir()` 仍指向真实用户目录，读操作回退旧根，隔离界面里能看到**真实用户**的组名 / 卡名；而删除类操作（`deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync`）删两个根，会**删到真实数据**。
- ⚠️ **注意区分**：`scripts/lib/dsh.mjs` 的实例（L2 / L3）**同时改了 `HOME` / `USERPROFILE`**，旧根落在临时目录内的 `home/.dsh`，本来就读不到真实数据。所以这个坑只在「三个变量只改一个」的流程里出现。

**已落地（0.37.0）**：

- 两半都加环境变量 `CC_NO_LEGACY_ROOTS=1`：命中时 `dataRoots(sub)` **只返回主根**。
- **只改 `dataRoots` 一处**：`draftDirs()` / `groupDirs()` / `libDirs()` / `bookDirs()` 都是它的投影，删除侧「遍历两个根」自动退化成单根 —— 不需要逐个改删除逻辑。
- 刻意**不**用「设了 `DSH_HOME` 就禁用回退」：那会破坏「升级后还能读到旧卡」的既有行为（用户把 `DSH_HOME` 指到新位置时，老数据仍在 `~/.dsh`）。
- `scripts/lib/dsh.mjs` 的测试实例默认开上（本来就安全，开了更干净，也顺带覆盖这个开关）。
- 钉住：`tests/data-root.test.mjs` ⑥a–⑥d —— 默认两半都两个根 / 开关命中两半都单根 / 库与分组同样收成单根 / 关掉后恢复。

**仍需注意（流程，不是代码）**：用 `dsh_web_isolated_login` 这种只改 `DSH_HOME` 的隔离时，启动前手动设 `CC_NO_LEGACY_ROOTS=1`；否则**不要在里面做删除操作**。已写进 `AGENT-NOTES.md` §K 与 `COMPAT-AUDIT.md` 踩坑 ②。

### 4.7 兼容窗口：0.3.0-rc.5 + 0.4.0-alpha.1 + 0.4.1-alpha.1（0.42.4 已开；0.48.2 补 0.4.1 实测；待移除）

**现状（0.48.2）**：`engines.dsh` 与 `dsh.compatibility.dsh` 都是 `>=0.3.0-rc.5 <0.5.0-0`，`dshReleases` 声明 `0.3.0-rc.5: compatible`、`0.4.0-alpha.1: compatible` 与 `0.4.1-alpha.1: compatible`。同一份 `presets/cc.patch.yml`（按 0.4.0-alpha.1 的 standard 对齐：没有 `workflow-ptc` / `tool-workflow` 两行，也没有 `workflowEngine` isolate）在三版上都实挂载没有 `broken`；0.4.1-alpha.1 上还通过了 L2 组合、L3 真机 smoke、`session/create(agentPreset:"cc")` 与真实浏览器三个挂载点验证。`0.3.0-rc.1` ~ `rc.4` 仍不支持。实测记录见 `COMPAT-AUDIT.md` 的「0.3.0-rc.5 兼容窗口复审」与「0.4.1-alpha.1 兼容审计」。

**为什么临时保留 0.3.0-rc.5**：stable 渠道当前仍是 `0.3.0-rc.5`，多数用户还在这一版；0.42.0～0.42.3 把下限抬到 `>=0.4.0-alpha.1 <0.5.0-0` 后，他们无法加载新插件。CC 预设不依赖 0.4.0 才有的能力，去掉 workflow 两行在 rc.5 上也不会 broken。

**明确放弃条件（用户 2026-12-25 要求记录）**：**当 `0.4.0` 的第一个 RC 版本发布后，可以放弃对 0.3.x 的支持。** 待办（届时做完删除本节与总览表 4.7）：

1. 先确认已实测该 0.4.0 RC（或更高的 0.4.x 稳定版）；`engines.dsh` 与 `dsh.compatibility.dsh` 的下界同抬到 `>=0.4.0-rc.<n>`（或该已测版本），上界保持 `<0.5.0-0`。
2. `dsh.compatibility.dshReleases` 移出 `0.3.0-rc.5`（只保留实测过的 0.4.x 版本），README / README_EN / `AGENT-NOTES.md` §J / `tests/preset-install.test.mjs` 的兼容窗口守卫同步改；README 的「已弃用」白名单保留 rc.5 以便回溯。
3. 对目标 RC 跑 L2 `dump-config`、L3 e2e，并对活实例 `POST /api/agentPresets/list` 断言 `cc` 无 `broken`；重生成 `tests/fixtures/preset-composition.json`，确认 `npm test` 全绿后再发版。

在此之前不要顺手抬下限或删 0.3.x 兼容声明；两代版本共用同一份静态预设行集，不要再为 0.3.x 加 workflow 两行（会在 0.4.x 上判 broken）。

> 2026-12-30 状态：`0.4.0` 的 RC 已发布（升级指南索引存在 `v0.4.0-rc.2`，放弃条件已满足），0.48.2 先只把 `0.4.1-alpha.1` 纳入实测矩阵、**未移除 0.3.x 支持**；真正放弃时按上面 3 步执行并删除本节与总览表 4.7。


---

## 5. GitHub issues #19–#32 分级（0.42.6 后评估，2026-12-26）

> 对全部 14 条 open issue（均为 0.42.6 实测反馈派生的 enhancement）的轻重缓急评估。
> **已完成并发布**：#25（0.43.0，PR #33 已合入，GitHub Release `v0.43.0`；分支已删）—— 已从待办表 / §5.2 / §5.4 移除，详见 `CHANGELOG.md` 0.43.0。
> **已完成并发布**：#28（0.43.1，PR #34 已合入，GitHub Release `v0.43.1`；分支已删）—— 已从待办表 / §5.2 / §5.3 移除，详见 `CHANGELOG.md` 0.43.1。
> **已完成并发布**：B1 批次（0.44.0，PR #35 已合入，GitHub Release `v0.44.0`；分支已删）—— #26 / #21 / #19 均已 `Done`，详见 `CHANGELOG.md` 0.44.0。
> **已完成并发布**：B2 批次（0.45.0，PR #36 已合入，GitHub Release `v0.45.0`；分支已删）—— #24 / #23 / #20 / #31 均已 `Done`，详见 `CHANGELOG.md` 0.45.0。
> **已完成并发布**：B3 批次（0.46.0，PR #37 已合入，GitHub Release `v0.46.0`；分支已删）—— #22 / #30 / #29 均已 `Done`，详见 `CHANGELOG.md` 0.46.0。
> **已完成并发布**：B4 批次（0.47.0，PR #38 已合入，GitHub Release `v0.47.0`；分支已删）—— #27 / #32 均已 `Done`，详见 `CHANGELOG.md` 0.47.0。
> **状态快照（2026-12-27）**：14 条都已从 GitHub `Backlog` 激活为 `Todo`；#25（0.43.0）、#28（0.43.1）、B1 的 #26/#21/#19（0.44.0）、B2 的 #24/#23/#20/#31（0.45.0）、B3 的 #22/#30/#29（0.46.0）、B4 的 #27/#32（0.47.0）均已完成并发布；14 条全部完成。
> **流转与分支纪律（2026-12-26 更新：按批次合并，不再一条 issue 一个分支/PR）**：把相关任务合成「批次」，**一个批次一个分支（`batch/<短名>`）、一个 PR、一次发布**。开工某批时，把该批所有 issue 从 `Todo` 改 `In progress`，从最新 `master` 只迁出该批的**一个**分支；PR 创建后该批 issue 改 `In review`，合入发布后改 `Done` 并删掉本节对应条目与该批分支。**不预先迁分支，也不给单项再另开分支**；批与批串行（上一批合入后再开下一批），避免同一文件多处并发改动。批次内按 §5.3 的次序分多个 commit 推进；某条主线若因拍板 / 风险暂缓，可保留它为 `Todo`、把已完成的小项先随批交付，不拖住整批。

### 5.1 分级总表

| 档位 | Issue | 判断 | 成本 | 所属批次（见 §5.5） |
| --- | --- | --- | --- | --- |
| **P0** | [#20 旧卡迁移 + 泛词 lint](https://github.com/xia-sc/dsh-cc-studio/issues/20) | 旧卡重建仍被兜底补回维度名泛词，普通用户不知道要传 `loreKeys`；误触发真实发生 | 中 | **B2 世界书数据质量** |
| **P0** | [#19 精简工具返回体](https://github.com/xia-sc/dsh-cc-studio/issues/19) | 几十次调用里 `next` 在 `message` / `workflow.next` 各出现一遍；累计上下文成本最大，但不得动前置确认门禁 | 中高 | **B1 反馈与诊断** |
| **P1** | [#24 canon 指纹范围 / 一键确认](https://github.com/xia-sc/dsh-cc-studio/issues/24) | 真问题比 issue 描述小；`canonFingerprint` 未剥装饰器，修法清楚但要兼容存量 `fp` | 低 | **B2 世界书数据质量** |
| **P1** | [#26 告警降噪](https://github.com/xia-sc/dsh-cc-studio/issues/26) | 正常 UI 同步、默认模板说明一直以 warning 出现，稀释真异常 | 低–中 | **B1 反馈与诊断** |
| **P1** | [#23 移除手动条目 priority 入口](https://github.com/xia-sc/dsh-cc-studio/issues/23) | 范围比 issue 大：新建手动条目仍默认写 `priority:5`（三处） | 中低 | **B2 世界书数据质量** |
| **P1** | [#21 展示当前 build](https://github.com/xia-sc/dsh-cc-studio/issues/21) | 反复踩「修了但还在跑旧 build」；显示 build 很便宜，版本探测待实测 | 低 | **B1 反馈与诊断** |
| **P1** | [#22 删除前影响摘要 + 快照/恢复](https://github.com/xia-sc/dsh-cc-studio/issues/22) | 数据安全；先做删前摘要 + 自动快照，回收站/撤销拆后 | 中–高 | **B3 删除安全** |
| **P1** | [#30 删除级联补测试](https://github.com/xia-sc/dsh-cc-studio/issues/30) | 主链路已有多组测试，缺分组/共享书/空库/锁等集成场景；做 #22 时顺手 | 中低 | **B3 删除安全** |
| **P2** | [#27 世界书页「试一句」+ token 可视化](https://github.com/xia-sc/dsh-cc-studio/issues/27) | 对不调工具的普通用户价值最高，成本最大；防客户端抄第二份触发/预算实现 | 高 | **B4 世界书页 UI 与打磨** |
| **P2** | [#31 导出→回导 round-trip golden](https://github.com/xia-sc/dsh-cc-studio/issues/31) | 导出是核心价值，缺真实文件闭环；已有各格式结构测试 | 中 | **B2 世界书数据质量** |
| **P2** | [#29 UI 文案与删除流程 E2E](https://github.com/xia-sc/dsh-cc-studio/issues/29) | 拆两半：文案断言便宜可先做；真 Electron E2E 与 §4.1 的倾向冲突 | 中低 / 高 | **B3 删除安全** |
| **P3** | [#32 可访问性与 i18n 打磨](https://github.com/xia-sc/dsh-cc-studio/issues/32) | 范围最大、普通用户痛感最低；i18n 键集对齐已有测试；先薅低成本子项 | 高 | **B4 世界书页 UI 与打磨** |

### 5.2 逐项要点（开工时照此拆）

**P0**

- **#20 旧卡自动迁移与泛词风险 lint** — 现状：`lib/tools/world.js` 的 `dimKeys()` 在未显式传 `loreKeys` 时，清掉本维默认泛词后仍补回 `DIM_NAMES[dim]` / `DIM_EN[dim]`（0.42.5 有意保留的兜底）。分三步：① `cc_lint_lorebook` 加泛词 / 高误触发风险检查（纯提示、不动数据）；② 显式「迁移旧卡」工具或入口，输出 cleaned / kept / restored；③ 再谈版本化自动迁移（`schemaVersion` 或 `autoLoreVersion`，必须可关闭、可回退、改前有备份）。不要静默改用户旧卡的 keys。
- **#19 精简工具返回体** — 现状：`lib/tools/character.js` / `world.js` / `library.js` 等把 `wf.next` 拼进 `message`，返回体同时又带 `workflow.next`；`lib/agent-workflow.js` 的 `next` 内嵌大段写卡前置确认规则。先做减法：`message` 不再复制 `next`；完整 `next` 只在步骤变化 / 首次给；长教程回工具 description 或文档；`verbose` 开关与 `canonDigest` 分级放第二步。**不得削弱写卡前置确认门禁**：persona、第 1/2/3/4/5 步工具 description、`workflow.next` 三处必须一致（`tests/confirmation-gate.test.mjs`、`tests/persona-budget.test.mjs`）。

**P1（小改快赢）**

- **#24 canon 指纹范围 / 一键确认** — 已用 0.42.6 的 `canonFingerprint()`（`lib/consistency.js`）实测：只改 `keys`、`constant` 字段本身、`insertion_order` 时指纹**不变**；改装饰器（写在 `content` 头部，指纹没 `stripDecorators`）、`enabled`、条目 `name` 时才变。issue 说「只改 keys 也 stale」要先写复现确认（多半同时改了装饰器或常驻状态）。修法：`canonFingerprint` 对 `content` 先 `stripDecorators` 再算；**给指纹加算法版本并兼容存量旧 `fp`**（否则旧卡升级后首次校验集体 stale）；UI 的「铁律仍适用」一键确认可选后置。
- **#26 告警降噪** — `lib/tools/analysis.js` 的 ST Main Prompt 覆盖 warning 改为 info 或首次提示，说明仍留在导出页与文档；`lib/tool-envelope.js` + `lib/agent-runtime.js` 的 `revDrift` 是自动同步成功、不是冲突：先降为中性提示（无 `expectedRev` 的被动提醒）。要区分工坊 UI / host 恢复 / 其他会话，需宿主写草稿时记 `lastWriter`（当前草稿文件 meta 只有 `key/updatedAt/rev/draft`），作为第二步；`expectedRev` 不符的硬拒绝保持 error / warning。
- **#23 移除手动条目 priority 的入口** — `lib/tools/world.js` 的 `cc_update_lorebook_entry` 只有 `priority:number`，没有 `null` / `removePriority`。手动条目新建默认 `priority:5` 在三处：`lib/tools/world.js`（`cc_add_lorebook_entries`）、`lib/host/dispatch.js`（`lorebookEntry` 与 `lorebookEntries` 两个分支）、`src/client/047-s4.8-store-world.js`。一起改成默认不写并支持移除；显式传 `priority` 的 AgnAI 兼容行为保留。同步 `tests/issues-16-17.test.mjs` 等。
- **#21 工坊 / 胶囊展示当前 build** — 客户端源码里没有读取或展示 build 的地方；宿主草稿回包也不带 build（只有工具返回带 `build`）。先做：工坊 / 胶囊显示当前 build + 「复制诊断信息」（build、宿主版本、脱敏数据目录、运行模式）+ 文档写清升级后如何重启 / 刷新。后半「磁盘已装版本比运行版本新」先实测 dsh 的安装 / 升级方式能否让运行进程读到新版本；不要重开已下架的插件更新检查（§明确不做）。
- **#22 删除前展示影响范围 + 回收站/撤销或删除前自动快照** — 现状：`src/client/049-s4.10-store-library.js` 的 `deleteFromLibrary` 只弹 `store.confirmDelete`（「确定删除该角色？此操作不可撤销。」）；宿主 `lib/host/dispatch.js` 的 `cc_deleteFromLibrary` 走 `lib/card-deletion.js` 的 `deleteCardCascade`，权威结果里的 `remaining` / `draftCleared` / `groupsTouched` 都是删后才知道。第一阶段：加删前预检（影响摘要：卡名 / id、世界书条数、所在分组与共享书、关系节点 / 边数、是否当前草稿来源）、改进确认框文案、删除前自动快照或导出备份 + 恢复入口、文档写明级联规则（节点降级 orphan 且保留节点与边、共享书保留）。第二阶段再评估回收站 / 短时撤销（要一起还原库卡、草稿快照、origin、锁、关系节点，成本高）。取消删除仍须零改动。
- **#30 删除级联在分组 / 人物关系 / 共享世界书场景的测试** — 已有 `tests/delete-cascade.test.mjs`、`tests/delete-tool-draft.test.mjs`、`tests/delete-host-draft.test.mjs`、`tests/delete-current-card.test.mjs` 覆盖主链路（级联顺序、来源 / 非来源、工具 / 宿主 / 客户端三路）。按 issue 清单补缺：分组 + 关系节点 / 边（orphan 数量、`cc_get_relations` / `cc_group_check` 自洽）、共享世界书（删成员卡后共享书保留、成员计数与注入不受影响）、卡间隔离（其他卡的已存 / 草稿 / 锁 / workflow 不受影响）、最后一张卡 / 空库、未保存修改或 LLM 创作锁、恢复闭环（等 #22 的恢复功能）。预期级联规则写进文档 / CHANGELOG。

**P2**

- **#27 世界书页「试一句」触发模拟与常驻 token 可视化** — 现状：`src/client/077-s7.8-workshop-sections.js` 的世界书页只有 `token_budget` / `scan_depth` 等基础显示，没有触发模拟、最坏情况或常驻开销。落地要复用 `lib/group-layer.js` 的 `lorebookMetrics` / `worstCaseTrigger` / `auditLoreEntries`，与工具半 `cc_simulate_trigger` 同口径；**客户端不能 import 本仓模块**，走宿主 RPC（或把纯函数抽到两半共享并保证单一实现）。范围：「试一句」输入、命中高亮（常驻 / 按 key 触发）、命中条数与估算 token、常驻 token 仪表与主要成本来源、整本 / 最坏情况与预算对比、keys 改动后一键复测与 diff、泛词风险标记。
- **#31 JSON / PNG / CHARX 导出→回导 round-trip golden 测试** — 现有测试覆盖各格式导出与映射（`tests/compat-adapter.test.mjs`、`tests/shared-book-st-export.test.mjs`、`tests/export-entry.test.mjs`）以及 `tests/audit-p23.test.mjs` 的 PNG 块解析，但没有真实文件「导出 → 解析 / 回导 → 字段逐项等价」的闭环。做一张去匿名化的覆盖面广的 fixture：实际生成 JSON / PNG / CHARX 文件 → 校验结构（PNG 可解码、zip 条目完整）→ 回导 / 解析 → 逐项比对 name、四件套、entries 的 keys / content / 装饰器 / constant / insertion_order、token_budget、scan_depth、extensions、greetings、canon 指纹。保持 `npm test` 零子进程要求（纯函数在测试内调用，不 spawn）。
- **#29 UI 文案与删除流程的自动化回归（E2E / 快照）** — 拆两半：① zh + en 文案断言 / 快照（空草稿横幅新建 / 删卡 / host 重启三态、删除确认框、校验 / 保存 / 删除 / toast、方向词）可进现有假 React 测试（`npm test` 清单内），成本低、先做；② 真 Electron E2E（新建 / 保存临时卡 → 删除取消后状态不变 → 删除确认 → 重载保留卡）需重新拍板（§4.1 倾向不引入 Playwright 依赖；要做就单独 workflow，别塞进 `npm test`）。

**P3**

- **#32 可访问性与国际化一致性打磨** — 可拆：低成本子项随时可做（纯图标按钮加 `aria-label`、对话框 Esc 取消与焦点回退、保存 / 删除 / 校验结果 `aria-live`、把「左侧 / 右侧」等方向性文案改中性、图标按钮与状态文字对比度）；大项后置（完整 Tab 键盘流程审计、读屏 / 无障碍树真机冒烟、全量文案单键表重构）。`tests/i18n-parity.test.mjs` 已保证 zh / en 键集相等，新增文案仍要两边同时加。

### 5.3 建议执行顺序（按批次，一批一分支一 PR）

1. **B1 `batch/feedback-clarity`（反馈与诊断，已合并发布 0.44.0，PR #35）**：#26（告警降噪·措辞版）→ #21（只显示 build + 诊断信息）→ #19（精简工具返回体）。先小后大：前两项先把「什么该是 warning、用户怎么确认当前版本」定下来，#19 重排返回文案时只改一遍。建议版本 0.44.0（#19 动返回契约）；若 #19 需要拆期，可把 #26 + #21 作为 0.43.2 提前发，把 #19 留在下一批。
2. **B2 `batch/worldbook-quality`（世界书数据质量 + 导出验收，已合并发布 0.45.0，PR #36）**：#24（canon 指纹剥装饰器 + 版本兼容）→ #23（priority 默认不写 + 可移除）→ #20（先拍板默认语义；先 lint + 显式迁移，自动迁移最后）→ #31（导出→回导 golden 锁定 entries 字段 / canon 指纹）。已合并发布 0.45.0（PR #36）。
3. **B3 `batch/delete-safety`（删除安全与回归，已合并发布 0.46.0，PR #37）**：#22（先删前影响摘要 + 删除前自动快照 / 恢复）→ #30（分组 / 关系 / 共享书 / 空库 / 锁的级联测试）→ #29 的文案快照与删除流程断言部分（Electron E2E 仍待拍板，默认不做）。已合并发布 0.46.0（PR #37）。
4. **B4 `batch/lorebook-ui-polish`（工坊世界书页 + 打磨，已合并发布 0.47.0，PR #38）**：#27（试一句 / 常驻 token 可视化）→ #32（随 #27 的 UI 一起落低成本 a11y / i18n 子项；完整 Tab 审计 / 读屏冒烟视收尾再定）。已合并发布 0.47.0（PR #38）。
5. **批外 / 视反馈**：#22 的回收站 / 撤销、#29 的 Electron E2E、#32 的完整读屏 / Tab 审计（都不随批硬做，需另行拍板）。

### 5.4 动手前需拍板

1. **#20 的默认语义**：「不传 `loreKeys` 仍补本维维度名 / 英文别名」是 0.42.5 明确保留的兜底；自动迁移会改用户旧卡 keys，是否接受改默认、必须有哪些开关与备份。
2. **#21 / #29 的既有决策与平台事实**：#21 跨版本探测是否值得做（先实测 dsh 升级方式，且不重开插件更新检查）；#29 已交付文案快照 / 断言（Electron E2E 仍未纳入，是否引入依赖待拍板，与 §4.1 倾向冲突）。
3. **#24 的指纹算法变更**：要不要版本化兼容存量旧 `fp`（否则旧卡升级后首次校验集体 stale）；`enabled` / `name` 是否继续参与指纹。

### 5.5 批次与分支（2026-12-26 起：一批一分支、一 PR、一发布）

| 批次 | 分支（开工时从最新 `master` 迁，当前均未迁） | 合并的 issue | 为什么放一起 | 建议版本 | 状态 |
| --- | --- | --- | --- | --- | --- |
| **B1** 反馈与诊断 | `batch/feedback-clarity` | #26、#21、#19 | 都是模型 / 用户「看到的反馈与诊断」：告警级别与 revDrift 措辞、当前 build 可见性、工具返回体去重精简；改 `lib/tools/analysis.js` / `agent-runtime.js` / `tool-envelope.js` / `agent-workflow.js` 与客户端、宿主少量接入 | 0.44.0 | **已合并发布（0.44.0，PR #35）；#26/#21/#19 均 `Done`，分支已删** |
| **B2** 世界书数据质量 + 导出验收 | `batch/worldbook-quality` | #24、#23、#20、#31 | 都围绕世界书条目的字段与元数据：装饰器 / keys / priority / canon 指纹；#31 的 round-trip golden 正好用导出回导锁定这些字段的最终形态（纯测试，不单独发版） | 0.45.0 | **已合并发布（0.45.0，PR #36）；#24/#23/#20/#31 均 `Done`，分支已删** |
| **B3** 删除安全与回归 | `batch/delete-safety` | #22、#30、#29 | #22 的删前影响摘要 / 自动快照是主线，#30 的级联测试与 #29 的删除确认框 / 空草稿 / toast 文案快照直接为它护航；确认框与级联规则一次改到位 | 0.46.0 | **已合并发布（0.46.0，PR #37）；#22/#30/#29 均 `Done`，分支已删** |
| **B4** 世界书页 UI 与打磨 | `batch/lorebook-ui-polish` | #27、#32 | 都在客户端 UI 与文案层；#27 新增的试一句 / token 面板顺手按 #32 的低成本子项（aria-label、Esc / 焦点、aria-live、去方向性文案、i18n 键表）实现，避免同一片界面改两轮 | 0.47.0 | **已合并发布（0.47.0，PR #38）；#27/#32 均 `Done`，分支已删** |

> **合并原则**：只合并**同主题、同一片代码 / 验收闭环**的任务；不把 #19、#20、#22、#27 四条大主线互相硬塞。B1 与 B2 都会改 `lib/tools/world.js` 的提示文案与测试，所以批与批串行（上一批合入后再开下一批），避免同文件并发冲突与二次回归。**#22 的回收站 / 撤销、#29 的 Electron E2E、#32 的完整读屏 / Tab 审计**仍是「视反馈 / 需重新拍板」项，不随批硬做。纯测试类 #31 搭 B2 的验收车，不单独开分支 / 发版。批次内每条 issue 仍须有自己的回归测试、验收说明与 CHANGELOG 记录；PR 描述里逐条写 `Closes #…`，合入时一起关闭、一起改 `Done`。

---

## 明确不做

这些是已经论证过、不要重新提出来的：

- **更多运行期注入模板**（叙事卫生规则那类）：4 处注入 + 独立开关矩阵 = 250~400 token/轮，效果未验证，且有破坏日常向 RP 的副作用。理由见 `CHANGELOG.md` 0.21.0 的「为什么砍掉」。
- **更多工具**：33 个已经很多；canon 是靠在 `cc_validate` 上加参数解决的，不是新工具。
- **更多配置开关 / 更多平台适配**：除非有真实用户需求。
- **插件更新检查**：0.20.0 已下架，交给 dsh 内置的更新检查。
- **独立的「体检」页 / 第 8 个锚点 tab**：0.23.1 已把报告做进总览页（六组 + 每条修法 + 去修跳转），导出弹层只留摘要。再加一页只会让同一份清单出现在三处，用户不知道该看哪。
- **等 `connection.rpc.handle()` 修好再动传输层**：官方 `packages/` 与 `apps/` 源码里它**零消费方**（13 处实际使用全是 `connection.fetch.register`），`/api` 的 interceptor 又被 `typertGateway` 独占；0.27.0 已迁到 `/api` exact Fetch route。除非上游改掉 `this.ctx` 所有权且自己开始使用它，否则不再评估。
- **回到自建 `webServer` 前缀路由**：0.27.0 已迁走。别因为「prefix 更自由」又加回来 —— 认证、请求体读取与上限都得自己写，正是这次删掉的 150 行。

- **导出时剔除 `extensions.cc_world`**（0.32.0 评估后放弃）：0.31.0 的保存自愈之后，这个字段里只剩「没有卡内条目」的维度（`autoLorebook:false` 或共享书已覆盖），它们**不重复**，而且是那些维度唯一的存储位置 —— 剔除等于删内容。改为在 `cc_preview_export` 用 `worldStorage` / `worldOnlyDims` 逐维说明「这一维在条目里还是只在五维里、后者不会进世界书」。别因为「它是插件私有字段」再提一遍。
