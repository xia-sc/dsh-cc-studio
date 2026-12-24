# 模块化与瘦身规划

> 与 `ROADMAP.md` 的分工：ROADMAP 记**功能**待办（ST 集成、更新已存在的卡…），这里只记**代码结构债** —— 文件多大、该怎么切、切之前要确认什么。
>
> 不是承诺清单：每条都写清「现状（数据）→ 为什么值得做 → 方案 → 风险 / 前置调研 → 验收 → 成本」，做完就删。
>
> 2026-12-10 按源码逐项复核过一轮：本节的数字与拆分边界都以复核结果为准，不要沿用旧版里「relation 在 group-layer」「按 Z 位发版」这类已被推翻的说法。

## 0. 一句话

`lib/` 现在 **16342 行 / 393 KB（gzip）**；客户端半的**源码**已拆成 `src/client/` 下 32 个分区文件（每个 60–546 行），`lib/client.js`(5521 行) 是拼接产物 —— 运行时仍是单 bundle，**不拆 chunk**（见 M2）。

`lib/agent.js` 已经从 3953 行拆到 95 行（0.34.0），`lib/index.js` 已从 3015 拆到 2845（0.36.0 第 1 批，见 M1），`lib/group-layer.js` 的关系图谱与 `lib/consistency.js` 的钩子也各自独立成文件（0.36.0，见 M3）。这几步都证明「物理搬迁、行为零变化」在本仓库可行。剩下的最大一块是客户端半：它被「没有构建步骤 + 手写单文件 bundle」锁死 —— 加载器能力**已经查清**（见 M2），拆是可行的，但要按 chunk 拆，不是按 ESM import 拆。

## 1. 现状（2026-12-10 实测）

| 文件 | 行 | 体积 | gzip | 职责 | 状态 |
| --- | --- | --- | --- | --- | --- |
| `src/client/*.js` | 5553 | 366 KB | 124 KB | 胶囊 + 工坊 + 插件详情页设置面板 | **源码已拆 32 个文件**（每文件 ≤ 600 行），产物 `lib/client.js` 单文件（M2） |
| `lib/host/**`（12 个） | 3077 | 177 KB | 68 KB | 宿主各域 + 端点表 + 交叉业务 + 模式探测 | 0.36.0 拆出（M1） |
| `lib/tools/*.js`（6 个） | 2122 | 176 KB | 63 KB | 33 个工具定义 | 已拆好 |
| `lib/compat/**`（8 个） | 1387 | 74 KB | 31 KB | 兼容层 | 已按适配器拆好 |
| `lib/agent-store.js` | 1038 | 61 KB | 20 KB | 工具半的库 + 分组 + 共享书 | **不拆**：分区标记 [G1]/[L1]/[B1]（M6） |
| `lib/group-layer.js` | 831 | 50 KB | 18 KB | 卡组层纯函数（两半共用） | 五维块可细分（M3.3，暂不做） |
| `lib/agent-runtime.js` | 530 | 30 KB | 12 KB | 工具半的草稿运行时 | **不动**：与宿主半刻意同构 |
| `lib/consistency.js` | 498 | 30 KB | 12 KB | canon + 锚点校验 | 已细分（M3.2） |
| `lib/index.js` | 234 | 12 KB | 4 KB | 宿主半入口：inject / apply / fetch 注册 / 埋点 | 已完成（M1） |
| `lib/relations.js` | 94 | 6 KB | 3 KB | 关系图谱域 | 0.36.0 新 |
| `lib/hooks.js` | 86 | 5 KB | 3 KB | 未结案钩子 | 0.36.0 新 |
| `lib/text-util.js` | 32 | 2 KB | 1 KB | 通用文本工具 | 0.36.0 新 |
| 其余小模块（8 个） | 675 | 47 KB | 24 KB | workflow / 锁 / 日志 / 信封 / 常量 / 时间锚定 | 单一职责 |
| **合计** | **16130** | — | **387 KB** | 拆分期上限 388 KB | |

> 上表里的 `lib/yubagu.js`（197 行）已在 **0.42.0** 随「DeepSeek 专项优化」整块移除，
> 合计相应少一行；其余数字是 2026-12-10 的快照，没有重算。

量法：

```bash
node -e "const fs=require('fs'),p=require('path'),z=require('zlib');const w=d=>fs.readdirSync(d).flatMap(f=>{const q=p.join(d,f);return fs.statSync(q).isDirectory()?w(q):f.endsWith('.js')?[q]:[]});for(const f of w('lib')){const s=fs.readFileSync(f);console.log(f,s.toString('utf8').split('\n').length,(s.length/1024).toFixed(0)+'KB',(z.gzipSync(s).length/1024).toFixed(0)+'KB gz')}"
```

## 2. 硬约束（拆之前先读这一节）

1. **没有构建步骤。** `lib/*.js` 就是发布物，直接 ESM。引入 tsc / rollup / esbuild 等于改发布形态，**不在本规划内**（见 §4）。
2. **`lib/client.js` 不能 import 本仓模块。** 整文件包在 `window.__ModuleLoader__.load({ id, factory })` 里，factory 只能 `require("react")`。客户端要拆**只有一条路**：按加载器的 chunk 机制拆（M2），不是 ESM 多文件（见 §4）。
3. **三个入口由 `package.json.exports` 固定**：`.` / `./client` / `./agent`。拆内部模块不改变入口，但新增文件必须落在 `files: ["lib"]` 覆盖范围内（目前是整个 `lib` 目录 ✓）。
4. **两半落盘实现是刻意同构的，不许合并。** `agent-runtime.js`（工具半）与 `index.js`（宿主半）各有 `dataRoots` / `safeDraftFile` / `writeFileAtomic` —— 这是为了两边能独立加载；`tests/data-root.test.mjs`、`io-safety.test.mjs` 逐项比对两边。拆宿主半时**保持函数体逐字一致**。
5. **源码级守卫必须跟着走，而且不是「拼接就够」。** 0.34.0 的教训：测试里 `readRepo('lib/agent.js')` 的正则断言在拆分后会「照样通过但检查的不是真正在跑的代码」。现状是：
   - `tests/harness.mjs` 只有 `readAgentSource()`，M1 必须加对称的 `readHostSource()`；
   - **8 个测试**直接读 `lib/index.js` 源码文本：`audit-p23` / `client-state` / `fingerprint-parity` / `io-safety` / `library-id` / `log` / `unsaved-guard` / `yubagu`；
   - **11 个测试**读 `lib/client.js` 源码文本 —— M2 分包时同样要处理；
   - 其中 `fingerprint-parity` / `unsaved-guard` 用 `grabFunction()` 抠函数体再 `new Function` 执行。**拼接多个文件后，两半同构的同名函数（`stableJson` / `draftContentFingerprint`）会撞名**，抓取顺序会悄悄改变被测对象 —— 这类要改成「按文件精确取」，不能靠 join 后第一个命中。
   - **5 条断言依赖 `case "x":{` 的字面形态**（`log.test.mjs:113-114` 四条、`yubagu.test.mjs:130` 一条）。M1 把 switch 换成端点表后它们**必然失败，拼接救不了**，必须改写（清单见 M1）。
6. **能猜到的死代码先清掉再加结构。** `lib/index.js:1423` 的 `globalThis.__CC_CTX__ = ctx` 在 `lib/` / `tests/` / `scripts/` 里**零消费方**，搬运时确认后删除，别带进新结构。

## 3. 分阶段

### M5 尺寸基线棘轮 —— **已完成（0.36.0）**

落地在 `tests/size-budget.test.mjs`：按文件记基线、**只降不升**（文件缩小 50 行以上却没下调基线 = 红）、
未登记的新文件 400 行天花板、`lib/` 总 gzip 拆分期上限 375 KB。

**刻意不是固定阈值**：现状 `client.js` 5278 行，写死「一律 1200 行」第一天就红；一旦把豁免抬到 5278，
棘轮从出生起就是废的，而且恰好对最该挡的两个文件失效。要抬基线必须在 CHANGELOG 写明理由。

---

### M3 纯函数层细分 —— **第 1、2 条已完成（0.36.0），第 3 条评估后不做**

三条里第 1、2 条已落地（0.36.0），第 3 条评估后**不做**（理由见下）。真实体量分别约 55 / 60 / 180 行 —— M3 买到的是「一个文件一件事」的**组织收益**，不是瘦身收益。

1. **`lib/relations.js`：把「关系图谱」这个域收成一处 —— ✅ 已完成（94 行）** —— `relTypeOf` / `relLabel` / `nameOfNode` / `dupNodeName` / `outgoingEdgesOf` / `renderRelationsSection` / `spliceRelations`（实测在 `lib/agent-store.js`：L37–39、74–83、184–221，共 ~55 行），再并上 `REL_TYPES` / `REL_TYPE_LABELS` / `REL_BEGIN` / `REL_END`（现在在 `lib/group-layer.js` L23–26）。
   > **别搞错文件**：图谱逻辑**不在 `group-layer.js`**，那里只有 4 个常量与 `runGroupChecks` 的一个 `relations` 体检项。所以这条的真实价值是**消除分裂**（常量在一处、逻辑在另一处），而不是减行数 —— `agent-store.js` 只从 1072 降到 ~1015。
   >
   > 搬完 `group-layer.js` 反过来 import `relations.js` 即可（都是纯函数，无环）。
   >
   > **落地时多发现一件事**：宿主半（`lib/index.js`）也留着一份逐字相同的副本（6 个函数 + 2 个常量）。两份都改成 import 之后，`agent-store.js` 1072 → 1019、`index.js` 少 52 行，重复实现真正归零（`tests/group-layer-guard.test.mjs` 的 ①d/①e 钉住「只允许定义在 relations.js」）。
2. **`lib/consistency.js` → `lib/hooks.js` + `lib/text-util.js`：✅ 已完成**（hooks 86 行 / text-util 32 行，`consistency.js` 588 → 498 行且仍 re-export）。钩子与 canon 是两套判定，只是**历史原因**住在同一个文件。
   > 额外收益：`asText` / `squeeze` / `charsOf` / `cutChars` 四个私有工具原本只服务 canon，拆文件时会变成「hooks 反向依赖 consistency 内部实现」—— 所以先抽了 `lib/text-util.js`，两边平级依赖它。
   > 顺带：同文件末尾的 `auditAnchors`（时间锚定校验）更该归 `lib/time-anchor.js` —— 常量模板在那边，校验在那边一起放，改锚点规则时不用跨文件找。
3. **`lib/group-layer.js` → 五维块细分 —— ❌ 评估后不做**：：`stripDecorators` / `leadingDecorators` / `worldEntryOf` / `worldOfData` / `setWorldDim` / `pruneWorldMirror` / `newEntryId` 是自洽的一组（约 180 行），可拆成 `lib/world-store.js`。
   > 拆之前先确认 AGENTS §2「卡组层只有一份实现」「五维单一存储」这两条**文字表述**要同步改，否则后来的人会以为实现丢了。

**验收**：`tests/canon.test.mjs` / `tests/hygiene.test.mjs` / `tests/group-*.test.mjs` / `tests/relations*.test.mjs` / `tests/time-anchor.test.mjs` 全绿；源码守卫按 §2 第 5 条走拼接，并把新增文件加进 `readRepo` 清单。

**成本**：低（半小时~1 小时）。

---

### M1 宿主半拆索引：`lib/index.js` 3015 → **234**（**已完成，0.36.0**）

**为什么**：它是第二大的文件，而且是唯一还在单文件里塞了 10 个以上的域的地方（RPC 分发 / 草稿 / 库 / 分组 / 共享书 / 容器导入导出 / ST 远程导入 / 日志 / 校验 / yubagu / promptSession）。`agent.js` 的拆分已验证过一次同样的套路。

**实际构成（先看清再拆，「~120 行终态」是错的）**：

| 段 | 行号 | 行数 | 说明 |
| --- | --- | --- | --- |
| 模块级辅助函数（133 个顶层函数） | 1–1421 | ~1420 | 校验/形状归一化/日志/指纹/锁/备份/分组操作… |
| `apply` 内 `dispatch` + `switch`（44 个 case + `default`） | 1427–2296 | ~870 | 端点实现 |
| `ctx.effect` + `connection.fetch.register` | 2302–~2955 | **~650** | 信封校验 / 响应组装 / 埋点（不是原估的 400） |
| 尾部模块级 + `export` | 2963–3015 | ~55 | |

**方案（按域切，与 tools 同构）**：

```
lib/host/shared.js     横跨所有端点的共享辅助：validateStructure / normalizeCardShape / 卡指纹 /
                       stableJson / writeFileAtomic / 路径与落盘根（~400 行）
lib/host/log-io.js     日志 IO + 等级读写（~65 行，已落地；文件名带 -io 是为了不与 lib/log.js 混淆）
lib/host/dispatch.js   RPC 信封解析 + 端点表 + ok()/fail() 契约 + 日志埋点（~650–700 行，含 register 层）
lib/host/drafts.js     草稿 6 个端点 + rev/备份/origin/锁（与 agent-runtime 逐字同构）
lib/host/library.js    库 6 个端点
lib/host/groups.js     分组 7 个端点 + 关系图谱端点
lib/host/books.js      共享书 4 个端点 + 提升/应用
lib/host/containers.js PNG / CHARX / JSON 导入导出 8 个
lib/host/extras.js     cc_stProbe / cc_stImport / cc_yubaguScripts / cc_promptSession
lib/host/validate.js   validate 端点（复用 lib/consistency.js）
lib/index.js           只剩：inject / apply / 注册 connection.fetch / 端点表组装（~200–350 行）
```

两个必须补齐的归属（原方案漏了）：

- **日志 4 个端点**（`cc_log` / `cc_setLogLevel` / `cc_getLogLevel` / `cc_logDump`）自成一块，别塞进 drafts；
- **`cc_yubaguScripts` / `cc_promptSession`** 不属任何业务域，单独一处或并进 dispatch。

> 唯一贴着 700 行上限的是 `dispatch.js`（信封校验 + 响应组装 + 埋点实测约 650 行，端点表另算）。真超了就再拆成「信封/响应」与「端点表」两个文件，别为了压行数把 `fail()` 契约拆散。

端点从 `switch (method)` 改成 `const ENDPOINTS = Object.freeze({ ... })` 的映射 —— 未知端点仍回 `unknown-endpoint` 失败帧（`tests/rpc-channel.test.mjs` 钉住）。

**风险**：

- `switch` 里各分支共享闭包变量（`ctx` / `args`），拆成 handler 后要显式传 `{ ctx, args }`；漏一个就是运行时 `undefined`（0.34.0 踩过 `ctx` 与 `textAlign`，有先例）。
- 宿主半与工具半的同构函数一旦在搬家时手抖改了一个字符，`data-root` / `io-safety` 会红 —— 这其实是好事（能挡住），但会多花时间。
- **源码断言不是拼接就完事**：5 条按 `case "x":{` 写的断言必须改写（改成断言端点表里有这个 key，例如 `/cc_log\s*:/` 或导出后直接断言 `ENDPOINTS`），`fingerprint-parity` / `unsaved-guard` 的 `grabFunction` 要指定取哪个文件的同名函数。

**分 3 批落地**（一次性搬 3000 行，回归时定位成本太高）：

1. ✅ **已完成（0.36.0）**：`lib/host/shared.js`（落盘根 / 原子写 / 内容指纹）+ `lib/host/log-io.js`（日志 IO）。`index.js` 3015 → 2845。同一批上线 `readHostSource()` 并改掉 8 个直接读 `lib/index.js` 的测试——**先修守卫再搬**，否则断言会「照样通过但检查的不是真正在跑的代码」。
2. ✅ **已完成（0.36.0）**：`validate.js` / `drafts.js` / `library.js` / `groups.js` / `books.js` / `containers.js` / `st.js` 七个域模块；`ok`·`fail` 信封提到 `shared.js`。`index.js` 2845 → 1320。交叉业务（`groupScope` / `libraryCardsFor` / 删除与改名的连带处理）刻意留在入口 —— 它们同时碰库、分组、草稿三块，搬走会让域模块反向依赖上层。
3. ✅ **已完成（0.36.0）**：`switch` 换成 `ENDPOINTS` 映射（`lib/host/dispatch.js`，44 个端点），信封解析 / 未知端点 / 异常收口都在 `dispatch()`；5 条按 `case "x":{` 写法的断言改成断言 `ENDPOINT_NAMES` 清单。入口只剩 `inject` / `apply` / `fetch` 注册 / 埋点 = 234 行。

每批 `npm test` 全绿再进下一批。

**验收**：`npm test` 全绿（尤其 `rpc-channel` / `data-root` / `io-safety` / `library-id` / `log` / `yubagu`）+ L3 `npm run e2e` 0 失败 + 导出面不变 + `readHostSource()` 上线后所有源码断言按新口径通过。同步更新 AGENTS §1 的结构清单与 §3.1 的端点描述。

**成本**：**中高，至少等于一次 0.34.0，不是它的 2/3**。理由：0.34.0 拆的是声明式、互相独立的工具定义；这里有 44 个共享闭包的 case、5 条要改写的形态断言、8 个测试文件的取源方式。**版本位按 Y 递增**（与 0.34.0 同类：纯物理搬迁动 Y 是既有先例；若要改成「不新增功能就动 Z」，得先修正 AGENTS §5 并声明 0.34.0 的先例不再沿用，别在同一份文档里两种都写）。

---

### M2 客户端分包 —— **评估后不拆 chunk（0.36.0 决策），改为分区标记**

**调研结论（读 `@deepseek-ai/dsh-client-modules` 的 `src/client/system.ts` 与 `src/chunks.ts` 得到，非猜测）**：

1. 同一资源里 `load()` 多次 → 同一 id（或同一 chunk id）**重复注册直接抛错**，既不是「注册多个」也不是「后者覆盖」。
2. 支持**单包多 chunk**：`load({ id, chunk: "client.workshop.js", factory, deps: ["./client.core.js"] })`。文件名规则 `^client\.[A-Za-z0-9][A-Za-z0-9._-]*\.js$`；`chunk` 是裸文件名，`deps` 与 `require` 说明符是 `"./client.x.js"`。宿主按 `/plugins/<pkg>/client.<name>.js?rev=<rev>` **按需读盘、不扫描不预加载** —— 所以**手写 bundle 也能提供 chunk，不需要 tsdown**。
3. chunk 的 URL 由模块系统从包的单资源 URL 与当前 rev 派生，不用自己拼。
4. 三个挂载点不要求来自同一个模块。

**为什么最终不拆**（按 `lib/client.js` 的实测构成）：

| 区块 | 行数 | 首帧必需？ |
| --- | --- | --- |
| 基础设施（rpc / 日志） | 131 | 是 |
| **i18n 词表（zh + en）** | 1049 | 是（胶囊文案） |
| 纯函数（指纹 / stableJson / makeDraft） | 67 | 是 |
| **createStore（巨型闭包）** | 1588 | 是（胶囊读状态） |
| S 样式表 · CC 探测 · hooks | 294 | 是 |
| Capsule | 57 | 是 |
| **Workshop（七个章节）** | 1789 | 否（打开才渲染） |
| SettingsView | 123 | 否（详情页才渲染） |
| apply | 171 | 是 |

- 能懒加载的只有 Workshop(1789) + SettingsView(123) = 1912 行（36%），**入口仍剩 3300+ 行**（store 与 i18n 都是首帧必需）；
- `require.async` 是**异步**的：入口执行时才发起下载，胶囊会在就绪前**闪空**（用户可见回归）；
- chunk 的 rev 只从**入口文件**的 mtime 派生 → 改 chunk 必须 touch 入口，否则浏览器吃 `immutable` 旧缓存，表现为「改了没生效」；
- 更根本的是：原痛点是「改一个面板要跨 3000 行找」= **定位**问题，不是文件大小问题。

**改成什么（已落地）**：`[S1]`–`[S9]` 九个**语义键**分区标记 + 文件头地图 + `tests/sections.test.mjs`（齐全 / 递增 / 有说明 / 地图存在）。定位用 `rg -n "S7" lib/client.js` —— 标记不写行号，因此永不失效（与 AGENTS §5「文档不写会漂移的精确计数」同一条理由）。

**2026-12 增量：源码拆成 32 个文件 + 子键索引**（结论不变：**运行时**仍不拆 chunk、仍单 bundle）

- 每个大区再切**子键**：`[S2.1] zh 词表`、`[S4.4] 锁·只读·五维·预览`、`[S7.9] 左栏角色库` …，共 21 个，区间 62–465 行；`tests/sections.test.mjs` 同时钉住「父键必须先出现 + 同父序号递增」，防止插错位置。
- 根目录新增 `CLIENT-MAP.md`（**不随包发布**，`files` 白名单不含根目录）：业务动作 → 子键 → 通常还要看的相邻区，一页表格。
- `scripts/read-section.mjs`（**不发布**）：`--list` 列出全部键与行数；`S7.9` 打印该段源码（带行号，可直接对齐 read 工具）；`--range` 只给区间；`--grep 关键字` 段内检索。
- **物理拆分（决定性的一步）**：按这些子键把 `lib/client.js` 切成 `src/client/*.js`（32 个，每个 60–546 行），`scripts/build-client.mjs` 按文件名顺序**逐字节拼回** `lib/client.js`。产物仍入库（STORE 契约禁止 `prepare` 生命周期脚本，所以不能在安装时构建），`tests/build-parity.test.mjs` 挡「改了源没重建 / 手改产物」。
- 为什么是「拼接」而不是 tsdown/esbuild：客户端源码本来就是一个**共享作用域的 closure factory**（`var S` 在 S5 定义、S6/S7 使用），改成 ESM 模块要重排 200+ 个符号的依赖并重建导出表 —— 那是重写，不是拆分；`dsh-context` 能做是因为它从第一天就是 TS + tsdown（产物还 gitignore）。拼接的语义与今天的单文件**完全一致**，所以回归风险近乎为零。
- 效果：改一个面板是**改一个 60–550 行的文件**，`git diff` 只落在那个文件；阅读用 `read-section.mjs` 直接拿区间。`tests/size-budget.test.mjs` 现在按源文件判（每文件 ≤ 600 行、≥ 20 个文件），不再卡产物总行数；`lib/` 的 gzip 总量改为**排除 client.js**（它随源码增长，由源文件约束）。

**区块行数以实测为准**：上面的区块表是 0.36.0 决策时的快照；当前值用 `node scripts/read-section.mjs --list` 查，别抄进文档（会漂移）。

**i18n 后移（原方案第 2 件）评估后不做**：`createStore` 在 `apply` 里实例化、内部 133 处 `t()` 调用，把 1049 行词表移到末尾会让阅读顺序变成 S1,S3..S9,S2（编号失去意义），而分区标记已经解决了定位；收益（逻辑代码连续）抵不过 1000 行 diff 的审查成本。

**重新评估的触发条件**（满足任一再看）：Workshop 涨到 2500+ 行；需要两个人同时改客户端；SettingsView 超过 500 行。

**那时的拆法**（按**打开时机**拆，不是按面板 —— 七个章节是同时渲染的，拆成 7 个 chunk 只会多 7 次加载）：

```
lib/client.js           入口：[S1]–[S6] + apply（store / i18n / 胶囊都在这里）
lib/client.workshop.js  [S7]（overlay，打开才要）
lib/client.settings.js  [S8]（详情页菜单才要）
```

入口用 `require.async("./client.workshop.js")`，组件就绪前渲染 `null`；chunk 里用 `require("<包名>")` 拿入口导出的 store / rpc / 词表。**胶囊绝对不能进 chunk**。必须同时做完的配套（缺一件就别开工）：touch 入口的脚本、`loadClient()` 的多 chunk 支持、分区断言、AGENTS §6 补一条「改 chunk 后要 touch 入口」。

---

### M6 `agent-store.js` 三块 —— **评估后不拆文件（0.36.0），改用分区标记**

**数据（实测）**：1019 行 / 63 个函数，三块在文件里**高度连续**（分组 24–390 / 库 393–565 / 书 569–1017）。

**跨块调用的真实形状**（脚本跑的调用矩阵）：

| 方向 | 次数 |
| --- | --- |
| books → groups | 16 |
| groups → library | 7 |
| groups → books | 3 |
| books → library | 3 |
| library → groups | 2（其中 1 条是误判） |

**真环只有一处**：`groupScope`（L306–310 读 `readBookRaw` / `normalizeBook` / `bookRevOf`）对 `applySharedBook` / `sharedBookScopeFor`（调 `groupScope`）。另一条 `library → groups` 是 `libraryCardsFor → estimateTokensLite`，叶子函数，移到路径层即解——不是真环。

**所以拆是可行的**（与宿主半 `lib/host/store-ops.js` 同构）：

```
lib/store-paths.js      目录 / id 校验 / token 估算（叶子）            ~80
lib/agent-groups.js     分组读写 + 纯函数                              ~250
lib/agent-library.js    库读写                                          ~180
lib/agent-books.js      书读写 + 提升/合并                              ~350
lib/agent-store-ops.js  交叉：groupScope / sharedBookScopeFor / applySharedBook  ~200
lib/agent-store.js      门面：re-export（33 个工具的 import 零改动）      ~30
```

只需上提 3 个函数（`groupScope` / `sharedBookScopeFor` / `applySharedBook`）即可解环。

**但那不划算**：

- **收益是「最大文件 1019 → 350」，不是「找不到」**——三块连续 + 分区标记已经解决了定位；
- **「与宿主半对齐」这个理由不成立**：宿主半**没有** `applySharedBook` / `sharedBookScopeFor` / `promoteSharedBook` / `patchSharedBook` / `draftBookDupes` / `groupSummaries` / `resolveGroupFor` / `deleteGroupWithMembers` 这 8 个函数，只有基础层对得上（业务层是工具半独有的，因为只有工具需要「把共享书应用给模型看」）；
- 成本是 5 个新文件 + 门面 + `readAgentSource` 清单 + 33 个工具的 import 面（门面能兜住，但不是零成本）。

**已落地**：`[G1]` / `[L1]` / `[B1]` 三个分区标记 + 文件头地图，由 `tests/sections.test.mjs` 钉住（与 `client.js` 的 `[S1]`–`[S9]` 同一套守卫）。

**重新评估的触发条件**：涨到 1500+ 行；或需要两个人同时改「共享书应用」与「分组」；或 `promoteSharedBook`(79 行) 这类函数继续膨胀。

---

### M4 工具层收尾模板 —— **评估后不做（0.36.0）**

**原假设**：33 个工具有重复收尾，抽 `finishWrite()` 把「拿草稿 → 改 → 落盘 → 拼回执」收成一处。

**实测**：

| 收尾步骤 | 出现次数 |
| --- | --- |
| `await workflowFor(ctx, exec, cur)` | **13**（不是原文档估的 19） |
| `draftStatusFor(...)` | 12 |
| `setDraft(ctx, ...)` | 12 |
| `res.warnings = warnings` | 9 |
| `canonDigest(...)` | 6 |
| `if(args.verbose === true)` | 3 |

**为什么不划算**：能收的部分（`setDraft` + `workflowFor` + `draftStatus` + `canonDigest` + res 骨架）确实重复 13 次，但每处的 `message` 都不同，**而且全都依赖 `wf` —— 而 `wf` 恰恰是收尾函数内部才算出来的**：

```
character  "已写入胶囊（角色基础：" + changed.join("/") + "）。" + wf.next
character  "已写入问候语" + warnText + "。" + wf.next
world      "已写入五维（" + wf.worldFilled + "/5），"
world      "已删除 " + deleted + " 条（剩 " + wf.loreCount + " 条…）"
library    (created ? "已新建已存卡「" : "已更新已存卡「") + res.meta.name + …
```

于是只剩两种写法：把 `message` 传成 `(wf) => "..."` 回调（调用处照旧拼字符串，可读性反而下降），或先在外层算 `wf` 再调 `finishWrite`（那就只有 res 骨架能收，**净省约 40 行，占工具层 2122 行的 2%**）。

**更根本的理由**：AGENTS §3.2 记着「0.29.x 三次线上事故（五维回写 / id 碰撞 / 契约漂移）都出在统一收口里」。用一个共享收尾函数换 2% 的行数，风险与收益不成比例。

**「改回执字段只改一处」这个诉求已被覆盖**：`lib/tool-envelope.js` 统一的是返回信封（`expectedRev` / `revDrift` / `cardName` / `sanitizeJson`）—— 要加回执字段就在那一层加，**不要再叠一层收尾抽象**。

## 4. 明确不做

- **引入构建步骤**（tsc / rollup / esbuild / 打包器）：发布物就是源码，构建会同时改变发布形态与调试路径。
- **把 `client.js` 拆成 ESM 多文件 import**：加载器只认 chunk 注册，factory 里的 `import` 一旦出现就是加载即失败。**注意区分**：拆成多个 chunk（M2 方案 A′）是加载器支持的正规路径，别把这条路也一起否掉。
- **合并两半的落盘实现**（`agent-runtime.js` ↔ `index.js`）：同构是刻意的隔离，合了以后一边改路径另一边不知道。
- **把纯函数抽到客户端 import 不到的文件**（原「方案 B 的 `client-pure.js`」）：结果是死副本或第三份同构实现，净负债。
- **为了「行数好看」而把函数拆成一行一个的碎片**：本规划的目标是「一个文件一件事」，不是行数指标本身。
- **把 33 个工具的收尾抽成一个共享函数**（M4）：`message` 文案 9 种且都依赖内部才算出的 `workflowFor`，净省约 40 行（2%），而 0.29.x 三次事故都出在统一收口。回执字段要加就在 `lib/tool-envelope.js` 加。
- **固定阈值的尺寸检查**（例如一律 1200 行）：在当前体量下第一天就红，要么失效要么被豁免掏空 —— 用 M5 的基线棘轮代替。

## 5. 建议顺序

1. ✅ **M5**（基线棘轮）—— 0.36.0 已落地，`tests/size-budget.test.mjs`
2. ✅ **M3 第 1、2 条**（`relations.js` / `hooks.js` + `text-util.js`）—— 0.36.0 已落地
3. ✅ **M1 批 3**（端点表）—— 0.36.0 已完成
4. ✅ **M6**（评估后不拆文件，改为分区标记）—— 0.36.0 已落地
5. ✅ **M2**（评估后不拆 chunk，改为分区标记）—— 0.36.0 已落地
6. ✅ **M4**（评估后不做）—— 理由见上：净省 2%，换 33 个工具共享一个收尾函数

> 排 M1 与 M6 的先后只为一件事：**别在同一批里同时改「宿主半的库/分组/共享书端点」和「工具半的同名存储层」** —— 两边都动的时候，一次回归失败很难判断是哪侧引入的。
