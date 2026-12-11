# ROADMAP — 待办与决策记录

> 0.21.0 发布后的一次评估记录。**这里不是承诺清单**：每条都写清"现状（代码位置）→ 为什么值得做 → 落地方案 → 待拍板 / 待实测 → 成本"，做完就把它删掉或标成已完成。
> 结论先放这里：插件已经不缺"能写什么"，缺的是"写完到底对不对"——第 1 条（导入后回读核对）已于 0.35.0 做完，现在最值得做的是第 2 条。

## 优先级总览

| # | 事项 | 类型 | 价值 | 成本 | 状态 |
| --- | --- | --- | --- | --- | --- |
| 2 | 更新已存在的卡（而不是每次新增一张） | 功能 | 中高 | 中 | 待拍板 |
| 4 | 工程债：测试护栏 / persona 预算 / 客户端体积（观察） | 工程 | 中 | 高 | 4.2 已收口（0.33.0）、4.4 已定规范；4.1 待拍板、4.3/4.5 观察 |
| 4.6 | 隔离实测模式：禁用旧根回退 | 工程 | 中（测试安全） | 低 | 待拍板 |

---

## 2. 更新已存在的卡

### 现状

`cc_stImport` 的策略是「已有卡永不覆盖」，于是**改完卡再导入 = ST 里多一张**。用户只能去 ST 里手动删旧的。

### 为什么值得做

这是日常使用里最烦的一条摩擦，而且随着 canon / 钩子这些「改一下再导一次」的场景变多，会更明显。

### 落地方案

- adapter 的 `remote` 增加「更新」能力描述（ST 侧通常是按 avatar 编辑），与「新建」做成同一个按钮的两种模式。
- 默认仍是**不覆盖**（安全）；用户显式勾选「更新同名卡」才走覆盖路径。
- 覆盖前把旧卡的字段快照进返回（让用户知道丢了什么）。

### 待拍板

- **按什么匹配**：ST 用卡名/文件名当 avatar，同名卡可能有多张 —— 「同名就覆盖（破坏性，二次确认）」还是「导入成新卡 + 提示手动删旧」？
- **旧卡聊天记录**：ST 的 edit 通常保留聊天、卡字段全量替换 —— 要不要在 UI 上明确告知？

### 待实测

- ST 1.19 的卡编辑接口与它的匹配键（avatar 精确匹配的边界：扩展名、中文名、重名）。

### 成本

adapter +10 行、宿主 +50 行、客户端 +40 行（二次确认）、测试 +10 项。

---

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

`presets/cc.patch.yml` 的 `prefix` 是**每一轮**都在 system prompt 里的成本（不是首轮一次）。两次优化：

| 版本 | 字符数 | 做了什么 |
| --- | --- | --- |
| 0.24.1 | 2634 | 基线（时间锚定 3 处、`cc_validate` 5 处、`cc_release_draft` 2 处、整段工具名清单） |
| 0.24.2 | 2115 | 第一步：合并重复语义、删掉工具名清单 |
| 0.33.0 | **1462** | 第二步：把「只在调工具时才需要」的信息搬进工具说明 |

第二步搬走的是四类：6 步的**字段清单**（→ 各自工具 description 的参数表）、**装饰器与 CBS 写法**（→ `cc_add_lorebook_entries` 的 `content` 参数说明）、**canon 长度上限**（→ `cc_validate` 的 `canon` 参数说明）、**ST 的 Main/Jailbreak 映射**（→ `cc_patch_character`）。persona 只留顺序、门槛与三处行为锚点。

`tests/persona-budget.test.mjs` 钉住：字符上限 **1550**（棘轮，别再涨回去）、规则出现次数上限、9 个必留锚点、六步顺序。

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

### 4.6 隔离实测模式：禁用旧根回退

**现状**：`dataRoots(sub)` 返回 `[主根, 旧根]`（主根 = `DSH_HOME` 或 `~/.dsh`；旧根恒为 `~/.dsh`）。两半各一份**逐字同构**的实现：`lib/host/shared.js`（宿主）与 `lib/agent-runtime.js`（工具半）。

**为什么会咬人**（2026-12-10 真机隔离实测，详见 `COMPAT-AUDIT.md` 那次复测的踩坑 ②）：

- **读**会回退旧根 → 隔离实例（`DSH_HOME` 指向临时目录）的界面里能看到**真实用户**的组名 / 卡名。数据没出本机，但「隔离环境」不再是干净的 —— 观察到的行为可能来自真实数据，排查时会被误导。
- **删**会删两个根 → `deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync` 都是「删两个根里的同名副本」（AGENTS §2 的要求，为的是升级后不留孤儿）。所以在隔离实例里删组 / 删卡，**会删到真实数据**。

**落地方案**：

- 两半都加一个**显式开关**（环境变量，默认关）：命中时 `dataRoots(sub)` 只返回主根。
- 名字建议 `CC_NO_LEGACY_ROOTS`（语义直白：不回退旧根）。刻意**不**采用「设了 `DSH_HOME` 就禁用回退」——那会破坏「升级后还能读到旧卡」的既有行为：用户把 `DSH_HOME` 指到新位置时，老数据仍在 `~/.dsh`。
- **只改 `dataRoots` 一处即可**：所有 `draftDirs()` / `groupDirs()` / `libDirs()` / `bookDirs()` 都是它的投影，删除侧的「遍历两个根」会自动退化成单根，不需要逐个改删除逻辑。
- 两个实现必须继续逐字同构（`tests/data-root.test.mjs`、`tests/io-safety.test.mjs` 已在比对两侧）。

**待拍板**：

- 开关的作用域：纯环境变量，还是让 `scripts/e2e-smoke.mjs` / 隔离实测流程自己 set（后者能让「CI 跑的就是严格隔离」，但也就少了「回退旧根」这条真实路径的覆盖）。
- 是否顺手让 `npm run e2e` 默认开启 —— 倾向**是**，因为 L3 的职责是「起真实宿主跑全链路」，不负责验证跨版本数据迁移。

**待实测**：在隔离实例里设上开关后，确认 `cc_listGroups` 不再返回真实组、删除只动隔离目录。

**成本**：两半各 3~5 行 + `tests/data-root.test.mjs` 加 2 项 + `AGENTS.md` §6 与 `COMPAT-AUDIT.md` 各一句。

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
