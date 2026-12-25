# ROADMAP — 待办与决策记录

> 0.21.0 发布后的一次评估记录。**这里不是承诺清单**：每条都写清"现状（代码位置）→ 为什么值得做 → 落地方案 → 待拍板 / 待实测 → 成本"，做完就把它删掉或标成已完成。
> 结论先放这里：插件已经不缺"能写什么"，缺的是"写完到底对不对"——第 1 条（导入后回读核对）已于 0.35.0 做完，现在最值得做的是第 2 条。

## 优先级总览

| # | 事项 | 类型 | 价值 | 成本 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 2 | 更新已存在的卡（而不是每次新增一张） | 功能 | 中高 | 中 | **基础版已完成（0.38.0）**；剩「覆盖前备份」未排期 |
| 4 | 工程债：测试护栏 / persona 预算 / 客户端体积（观察） | 工程 | 中 | 高 | 4.2 已收口（0.33.0）、4.4 已定规范；4.1 待拍板、4.3/4.5 观察 |
| 4.6 | 隔离实测模式：禁用旧根回退 | 工程 | 中（测试安全） | 低 | **已完成（0.37.0）** |
| 4.7 | 兼容窗口：0.3.0-rc.5 + 0.4.0-alpha.1 | 兼容 | 中（稳定版多数用户） | 低 | **已开（0.42.4）**；待 0.4.0 首个 RC 发布后移除 0.3.x 支持 |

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
- **L2（已进 `npm test`）**：`scripts/dump-config.mjs`（`npm run fixture:dump`）在隔离 DSH_HOME 上真跑一次 `dsh --profile <p> --dump-config`，把 preset-cc 的行集 / 包名 / 版本落到 `tests/fixtures/preset-composition.json`；`tests/preset-composition.test.mjs` 离线比对（行集、包名逐字、版本在 `dshReleases` 里、preset id/显示名）。fixture 当前对应 dsh 0.2.2-rc.1（顶层 23 行 + 组内 9 行）。没装 dsh 时 `--if-installed` 跳过。
- **L3（单独跑，不进 `npm test`）**：`scripts/e2e-smoke.mjs`（`npm run e2e`）起真实 `dsh web` → 日志里拿 token URL → 换会话 cookie → 首页 200 + `__DSH_BOOT__` 可解析 + boot 清单含本插件 → **客户端资源（boot 的 entry URL）200 / 是 `__ModuleLoader__` 外壳 / 批次 rev 改坏必须 404 / 主资源 200** → RPC `ping` / `cc_isCcMode` / `cc_listTargets` → `cc_setDraft` 写最小卡 → `cc_exportJson` 核对 spec / 名字 / 时间锚定。本机实测全过（断言数由脚本输出，别写死）；实例建在 `.compat-tmp/`，结束 kill + 清理。
- **CI（2026-11）**：`.github/workflows/e2e.yml`（手动触发）在 ubuntu-latest 上用 `npm i -g @deepseek-ai/dsh` 装 CLI，再用 `DSH_EXE` / `DSH_BIN` 指给 L2 / L3 脚本；`publish.yml` 仍只跑 `npm test`（L1 + L2 的离线比对，不启服务）。本地用 npm CLI 0.2.2-rc.1 实测：L2 的行集 / 包名与仓库 fixture 逐字一致（只有 `dshVersion` 不同），L3 全部通过。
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

### 4.7 兼容窗口：0.3.0-rc.5 + 0.4.0-alpha.1（0.42.4 已开，待移除）

**现状（0.42.4）**：`engines.dsh` 与 `dsh.compatibility.dsh` 都是 `>=0.3.0-rc.5 <0.5.0-0`，`dshReleases` 同时声明 `0.3.0-rc.5: compatible` 与 `0.4.0-alpha.1: compatible`。同一份 `presets/cc.patch.yml`（按 0.4.0-alpha.1 的 standard 对齐：没有 `workflow-ptc` / `tool-workflow` 两行，也没有 `workflowEngine` isolate）在 rc.5 上实挂载没有 `broken`，`0.3.0-rc.1` ~ `rc.4` 仍不支持。实测记录见 `COMPAT-AUDIT.md` 的「0.3.0-rc.5 兼容窗口复审」。

**为什么临时保留 0.3.0-rc.5**：stable 渠道当前仍是 `0.3.0-rc.5`，多数用户还在这一版；0.42.0～0.42.3 把下限抬到 `>=0.4.0-alpha.1 <0.5.0-0` 后，他们无法加载新插件。CC 预设不依赖 0.4.0 才有的能力，去掉 workflow 两行在 rc.5 上也不会 broken。

**明确放弃条件（用户 2026-12-25 要求记录）**：**当 `0.4.0` 的第一个 RC 版本发布后，可以放弃对 0.3.x 的支持。** 待办（届时做完删除本节与总览表 4.7）：

1. 先确认已实测该 0.4.0 RC（或更高的 0.4.x 稳定版）；`engines.dsh` 与 `dsh.compatibility.dsh` 的下界同抬到 `>=0.4.0-rc.<n>`（或该已测版本），上界保持 `<0.5.0-0`。
2. `dsh.compatibility.dshReleases` 移出 `0.3.0-rc.5`（只保留实测过的 0.4.x 版本），README / README_EN / `AGENT-NOTES.md` §J / `tests/preset-install.test.mjs` 的兼容窗口守卫同步改；README 的「已弃用」白名单保留 rc.5 以便回溯。
3. 对目标 RC 跑 L2 `dump-config`、L3 e2e，并对活实例 `POST /api/agentPresets/list` 断言 `cc` 无 `broken`；重生成 `tests/fixtures/preset-composition.json`，确认 `npm test` 全绿后再发版。

在此之前不要顺手抬下限或删 0.3.x 兼容声明；两代版本共用同一份静态预设行集，不要再为 0.3.x 加 workflow 两行（会在 0.4.x 上判 broken）。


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
