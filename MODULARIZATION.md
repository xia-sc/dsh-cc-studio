# 模块化与瘦身规划

> 与 `ROADMAP.md` 的分工：ROADMAP 记**功能**待办（ST 集成、更新已存在的卡…），这里只记**代码结构债** —— 文件多大、该怎么切、切之前要确认什么。
>
> 不是承诺清单：每条都写清「现状（数据）→ 为什么值得做 → 方案 → 风险 / 前置调研 → 验收 → 成本」，做完就删。

## 0. 一句话

`lib/` 现在 **15369 行 / 358 KB（gzip）**，其中 `client.js`(5220 行) + `index.js`(2930 行) 占 **53%**。

`lib/agent.js` 已经从 3953 行拆到 95 行（0.34.0，见 CHANGELOG），那一步证明「物理搬迁、行为零变化」在这个仓库是可行的。但剩下两块**受限程度不同**：宿主半是普通 ESM，想怎么拆就怎么拆；客户端半被「没有构建步骤 + 手写单文件 bundle」锁死，**必须先确认加载器能力**再谈拆法。

## 1. 现状（2026-12-10 实测）

| 文件 | 行 | 体积 | gzip | 职责 | 可拆性 |
| --- | --- | --- | --- | --- | --- |
| `lib/client.js` | 5220 | 392 KB | 116 KB | 胶囊 + 工坊 + 插件详情页设置面板 | **受限**：手写 bundle，不能 import |
| `lib/index.js` | 2930 | 176 KB | 57 KB | 宿主半：RPC 端点 / 草稿 / 库 / 分组 / 共享书 / 导入导出 / ST | 自由 |
| `lib/agent-store.js` | 1072 | 64 KB | 21 KB | 工具半的库 + 分组 + 共享书落盘 | 受循环依赖限制 |
| `lib/group-layer.js` | 833 | 50 KB | 18 KB | 卡组层纯函数（两半共用） | 可细分 |
| `lib/tools/*.js`（6 个） | 2122 | 177 KB | 63 KB | 33 个工具定义 | 已拆好 |
| `lib/consistency.js` | 588 | 35 KB | 14 KB | canon + 钩子 | 可细分 |
| `lib/compat/**` | ~1200 | 78 KB | 28 KB | 兼容层 | 已按适配器拆好 |
| 其余（runtime / workflow / 锁 / 日志 / 常量…） | ~1560 | 76 KB | 30 KB | 单一职责小模块 | — |

量法：

```bash
node -e "const fs=require('fs'),p=require('path'),z=require('zlib');const w=d=>fs.readdirSync(d).flatMap(f=>{const q=p.join(d,f);return fs.statSync(q).isDirectory()?w(q):f.endsWith('.js')?[q]:[]});for(const f of w('lib'))console.log(f,fs.readFileSync(f,'utf8').split('\n').length,(z.gzipSync(fs.readFileSync(f)).length/1024).toFixed(0)+'KB gz')"
```

## 2. 硬约束（拆之前先读这一节）

1. **没有构建步骤。** `lib/*.js` 就是发布物，直接 ESM。引入 tsc / rollup / esbuild 等于改发布形态，**不在本规划内**（见 §5）。
2. **`lib/client.js` 不能 import 本仓模块。** 整文件包在 `window.__ModuleLoader__.load({ id, factory })` 里，factory 只能 `require("react")`。所以客户端「拆文件」的**唯一合法前提**是加载器本身支持多模块（见 M2 的前置调研）。
3. **三个入口由 `package.json.exports` 固定**：`.` / `./client` / `./agent`。拆内部模块不改变入口，但新增文件必须落在 `files: ["lib"]` 覆盖范围内（目前是整个 `lib` 目录 ✓）。
4. **两半落盘实现是刻意同构的，不许合并。** `agent-runtime.js`（工具半）与 `index.js`（宿主半）各有 `dataRoots` / `safeDraftFile` / `writeFileAtomic` —— 这是为了两边能独立加载；`tests/data-root.test.mjs`、`io-safety.test.mjs` 逐项比对两边。拆宿主半时**保持函数体逐字一致**。
5. **源码级守卫必须跟着走。** 0.34.0 的教训：测试里 `readRepo('lib/agent.js')` 的正则断言在拆分后会「照样通过但检查的不是真正在跑的代码」。已加 `tests/harness.mjs` 的 `readAgentSource()`；M1 要加对称的 `readHostSource()` —— **这是拆分的必做项，不是可选项**。

## 3. 分阶段

### M1 宿主半拆索引：`lib/index.js` 2930 → 每个 ≤ 700 行

**为什么**：它是第二大的文件，而且是**唯一还在单文件里塞了 8 个域**的地方（RPC 分发 / 草稿 / 库 / 分组 / 共享书 / 容器导入导出 / ST 远程导入 / 校验）。`agent.js` 的拆分已验证过一次同样的套路。

**方案（按域切，与 tools 同构）**：

```
lib/host/dispatch.js     RPC 信封解析 + 端点表 + fail()/ok() 契约 + 日志埋点（~400 行）
lib/host/drafts.js       草稿 6 个端点 + 落盘根/rev/备份/origin/锁（与 agent-runtime 逐字同构）
lib/host/library.js      库 6 个端点
lib/host/groups.js       分组 7 个 + 关系图谱
lib/host/books.js        共享书 4 个 + 提升/应用
lib/host/containers.js   PNG / CHARX / JSON 导入导出 8 个
lib/host/st.js           cc_stProbe / cc_stImport
lib/host/validate.js     validate 端点（复用 lib/consistency.js）
lib/index.js             只剩：inject / apply / 注册 connection.fetch / 端点表组装（~120 行）
```

端点从 `switch (method)` 改成 `const ENDPOINTS = Object.freeze({ ... })` 的映射 —— 未知端点仍回 `unknown-endpoint` 失败帧（`tests/rpc-channel.test.mjs` 钉住）。

**风险**：
- `switch` 里各分支共享大量闭包变量（`ctx` / `k` / `args`），拆成 handler 后要显式传 `{ ctx, args, key }`；漏一个就是运行时 `undefined`（0.34.0 踩过 `ctx` 与 `textAlign`，有先例）。
- 宿主半与工具半的同构函数一旦在搬家时手抖改了一个字符，`data-root` / `io-safety` 会红 —— 这其实是好事（能挡住），但会多花时间。

**验收**：`npm test` 全绿（尤其 `rpc-channel` / `data-root` / `io-safety` / `library-id`）+ L3 `npm run e2e` 0 失败 + 导出面不变 + `readHostSource()` 拼接后所有源码断言仍有效。

**成本**：中（约一次 0.34.0 的 2/3，因为 index.js 的端点耦合比工具定义轻）。**不加新功能，按 Z 位发版**（对齐 0.34.0 的做法）。

---

### M2 客户端分包：`lib/client.js` 5220 行（**先调研，后拍板**）

**为什么**：它是最大的单文件，而且是最容易改出问题的地方（工坊布局 / 选中即引用 / 折叠面板的坑都在这）。5220 行已经让「改一个面板」需要跨 3000 行找锚点。

**前置调研（必须先做，结论决定方案）**：

1. `window.__ModuleLoader__.load({ id, factory })` 在**同一个资源**里被调用多次会怎样？是「注册多个模块」还是「后者覆盖前者」？
2. 一个 client 插件能否声明**多个资源**（多入口）？宿主侧的 boot 清单是怎么取的（`__DSH_BOOT__` 里的 entry URL）？
3. 客户端资源 URL 带 `??` 与批次 `rev`（`AGENTS §6`），按需加载第二个资源时这套签名怎么复用？
4. 三个挂载点（`conversation.input.dock` / `shell.overlay` / `plugins.bundle.config`）是否要求来自**同一个模块**？

> 调研方法：读 `@deepseek-ai/dsh-client-*` 契约包与官方 example 插件的 client 实现；必要时在隔离实例（`dsh_web_isolated_login`）里做个最小多模块 demo 验证。

**方案 A（若加载器支持多模块）**：物理拆成

```
lib/client/capsule.js     胶囊（dock 挂载点）
lib/client/workshop.js    工坊（overlay 挂载点，最大块）
lib/client/settings.js    插件详情页面板
lib/client/core.js        共享：store / rpc / i18n 词表 / 渲染工具
lib/client.js             入口：组装 + 三个 __ModuleLoader__.load
```

**方案 B（若只支持单模块）**：保持单文件，但做**内部硬分区**：
- 用 `// ===== [store] =====` 这类**可机械检查**的分区标记（新增测试断言「七个分区都在且顺序稳定」）；
- 把纯函数（指纹 / i18n 词表 / 稳定 JSON / 时间格式化）抽到 `lib/client-pure.js`（**这个文件可以被 Node 测试直接 import**，也是方案 B 唯一的真收益）；
- 5220 → 目标 4200 左右，收益有限但零风险。

**不建议的第三条路**：写一个「源文件多份 + 拼成一个 client.js」的构建脚本。那等于在仓库里偷偷引入构建步骤（AGENTS §2 明确禁止），而且发布物与源文件不再一一对应。

**验收**：三个挂载点在隔离实例里 `active`（Playwright + `npm run e2e` 资源断言）+ 工坊七个章节渲染正常 + i18n 词表键集不变。

**成本**：方案 A 高（含加载器调研）；方案 B 低。**需要拍板**。

---

### M3 纯函数层细分（低成本，纯收益）

- `lib/group-layer.js` 833 行 → 拆出 `lib/relations.js`（关系图谱渲染 / 出边 / 节点去重，约 150 行，两半都 import）。剩下的是「作用域 + 统计 + 体检 + 五维」，仍是单一职责。
- `lib/consistency.js` 588 行 → 拆出 `lib/hooks.js`（未结案钩子 `auditOpeningHooks` + 特征词表，约 120 行）。它与 canon 是两套判定，只是**历史原因**住在同一个文件。
- 两个文件都已按「纯函数、两半 import」约定写好，搬迁不需要改调用方（改 import 即可）。

**验收**：`tests/canon.test.mjs` / `tests/hygiene.test.mjs` / `tests/group-*.test.mjs` / `relations*.test.mjs` 全绿；源码守卫同样走 `readAgentSource()` 式的拼接（新增文件加进清单）。

**成本**：低（半小时级）。

---

### M4 工具层收尾模板（谨慎，收益中）

33 个工具里有大量**重复的收尾**：`const wf = await workflowFor(ctx, exec, cur)` + `draftStatusFor` + `message` 拼接 + `if(warnings.length) res.warnings = warnings`。

可以抽 `lib/tools/_finish.js`：
```js
finishWrite(ctx, exec, cur, { changed, message, warnings, verbose, extra })
```
返回标准 res 对象。

**但要有边界**：0.29.x 的三次线上事故（五维回写、id 碰撞、契约漂移）都出在「统一收口」里 —— 抽象越深，出问题时越难定位。**只抽「拿草稿 → 改 → 落盘 → 拼回执」这条固定链，不抽业务逻辑**（不抽 canon 注入、不抽 autoLorebook、不抽五维判定）。

**验收**：`tests/tools-contract.test.mjs`（33 个工具的返回契约）全绿；每个工具的 `message` 文案逐字不变。

**成本**：中低；**收益是「改回执字段只改一处」**，不是行数。

---

### M5 尺寸预算守门（最便宜、最该先做）

在有人再长回去之前先上闸：

`tests/size-budget.test.mjs`
- 单文件上限 **1200 行**（`lib/**/*.js`，含子目录）；
- `lib/` 总 gzip 上限 **400 KB**；
- 超限要**显式**抬上限并在 CHANGELOG 写清为什么 —— 与 `tests/persona-budget.test.mjs` 同款棘轮。

这条不依赖 M1/M2 的结论，可以单独先做（半小时）。做完之后 M1/M2 的收益也能被钉住。

## 4. 明确不做

- **引入构建步骤**（tsc / rollup / esbuild / 打包器）：发布物就是源码，构建会同时改变发布形态与调试路径。
- **把 `client.js` 拆成多文件 import**：除非 M2 的调研证明加载器支持多模块；否则手写 bundle + 多文件 import = 加载即失败。
- **合并两半的落盘实现**（`agent-runtime.js` ↔ `index.js`）：同构是刻意的隔离，合了以后一边改路径另一边不知道。
- **为了「行数好看」而把函数拆成一行一个的碎片**：本规划的目标是「一个文件一件事」，不是行数指标本身。

## 5. 建议顺序

1. **M5**（守门，半小时，先做）
2. **M3**（纯函数细分，半小时，零风险）
3. **M1**（宿主半，一次发版）
4. **M2 的调研**（只调研不写代码）→ 拍板后决定 A/B
5. **M4**（最后做，动的是最敏感的返回契约）
