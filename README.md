# dsh-cc-studio · CCv3 角色卡工坊

[![npm version](https://img.shields.io/npm/v/@xia-sc/dsh-cc-studio?color=%237c5cff)](https://www.npmjs.com/package/@xia-sc/dsh-cc-studio)

> 从一句话点子到可导入 SillyTavern / Risu 的 `chara_card_v3`。专治「只有点子，世界观薄弱」。

DSH（DeepSeek Harness）插件：输入框上方的胶囊 → 全屏融合工坊，配合 `CC 模式` 预设让 LLM 用 33 个 Tool **先确认再填**（写卡前逐项核对姓名、性别等基础信息；缺失时用 DSH 的 `ask_user_question` 卡片一次只问一项、先给建议选项，也接受自由输入；只有用户明确按项授权“自由发挥”才可代设）与你共创角色卡，最后导出 `JSON / PNG / CHARX`，或**直接推进本机 SillyTavern**。

| 项目 | 值 |
| --- | --- |
| 包名 / 版本 | `@xia-sc/dsh-cc-studio` `0.48.2` |
| 兼容 | DSH `>=0.3.0-rc.5 <0.5.0-0`（`engines.dsh`，含桌面版）、Node `>=22`、**零运行依赖**；逐版本实测见 [兼容与权限](#兼容与权限) |
| 落盘 | `<DSH_HOME>/cc-library/`（角色卡）、`cc-drafts/`（会话草稿 + 创作锁 + 备份）、`cc-groups/`（关系分组）、`cc-books/`（组共享世界书）；`DSH_HOME` 默认 `~/.dsh` |
| 文档 | 用户文档＝本文件；改代码前读 [AGENTS.md](./AGENTS.md)；历史 [CHANGELOG.md](./CHANGELOG.md) |

## 安装

把下面整段交给你的 Agent（DSH 里的 Agent、Claude Code、Codex 都行）：

```text
任务：给 DSH 安装 @xia-sc/dsh-cc-studio 插件。
1. 确认 profile 名（~/.dsh/profiles/ 下的目录名；桌面版通常 desktop，CLI 的 Web GUI 通常 web）。
2. 安装：dsh plugin --profile <profile> add @xia-sc/dsh-cc-studio
   若 dsh 不在 PATH：桌面版自带 CLI 在 <安装目录>/resources/runtime/cli/bin/dsh。
3. 验证组合（只读）：dsh --profile <profile> --dump-config
   期望在 `# == @xia-sc/dsh-cc-studio` 下看到 `id: dsh-cc-studio`（宿主行）与 `id: preset-cc`（CC 预设行）。
4. 重启：CLI 重启 `dsh web`；桌面版退出并重新打开应用。
5. 不要手工拷预设到 ~/.dsh/.agent-presets/（不读）、不要手改 profile 的 package.json、不要反复重装。
权限：插件会写 <DSH_HOME>/cc-drafts/ 与 cc-library/；在 DSH 里由 Agent 执行时需 danger-full-access 文件权限。
```

手动安装与更新：

```bash
dsh plugin --profile web add @xia-sc/dsh-cc-studio          # 安装 / 更新
dsh plugin --profile web add @xia-sc/dsh-cc-studio@0.17.0   # 锁定版本
dsh plugin --profile web add github:xia-sc/dsh-cc-studio#v0.17.0  # 从 GitHub tag
dsh plugin --profile web remove @xia-sc/dsh-cc-studio        # 卸载
```

`CC 模式` 由随包补丁层 `presets/cc.patch.yml` 的声明行投递，装进哪个 profile 就出现在哪个 profile 的 roster 里；插件不往用户目录写任何预设文件。卸载**不会**删除 `cc-library/` 与 `cc-drafts/`。

## 常见问题

| 现象 | 处理 |
| --- | --- |
| 重启后浏览器报 `Failed to load plugins` / `4 entry did not activate` | 包名迁移后没按新名重装。检查 profile 的 `node_modules/` 下目录名是否等于 `package.json` 的 `name`；按新名重装 → 重启 → 硬刷新 |
| 改完代码没变化 | 改 `lib/client.js` → 刷新页面；改 `lib/index.js` / 预设 → 重启 dsh。工具返回里的 `build` 是判断「改了但没重启」的唯一可靠依据 |
| LLM 创作时点「载入」没反应、工坊只读 | **草稿锁**：LLM 写草稿后自动上锁，载入/导入只进只读预览。让 LLM 调 `cc_release_draft` 交还、或等锁 30 分钟无写入失效；也可在设置里关掉「LLM 创作保护」 |
| 模型偶发「tool input is invalid JSON」 | 模型生成的工具参数有语法错误（常见是尾逗号）。重发同一句话即可；persona 与写类工具已要求「严格 JSON + 分小步写」 |

## 快速上手

1. 新建会话，模式选 **CC 模式** —— 胶囊出现在输入框上方。
2. 直接说需求，例如「我想做雨城记忆典当行老板娘，世界观很薄」。
3. **写卡前先过前置确认**：模型逐项检查你的需求里姓名、性别等基础信息是否写明——缺任一项就停下来，用 DSH 的问答卡片（`ask_user_question`）**一次只问一项**，每题先给具体建议选项（推荐项在前，可直接点选），也可以自己输入补充；你答完一项再问下一项，不会一次甩给你一整张问题清单。只有你明确说“自由发挥/由你设定”某项才可代设（按项生效，“随便/跳过”不算授权）。你写明的内容照原样使用，未提及的其他角色设定也不会被补写。确认通过后才按 6 步推进：`cc_get_card` → `cc_patch_character` → `cc_patch_world` → `cc_add_lorebook_entries` → `cc_patch_greetings` → `cc_validate` → `cc_release_draft`（交还编辑权）。
4. 随时点胶囊进工坊看进度（LLM 写作期间只读）。校验通过后可在工坊微调、`★ 保存当前` / `＋ 另存为新`，或导出。
5. 想进 SillyTavern：打开导出弹层 → 底部「导入到 SillyTavern」→ 开始导入。

## 功能

### 融合工坊（客户端）

- **布局**：胶囊 → 全屏工坊；**左侧 250px 角色库**（选对象，按分组分节列出，可折叠成 56px 头像条）+ **顶部横向锚点栏**（总览 / 角色 / 五维 / 世界书 / 开场 / 关系 / 共享书，选章节）+ 锚点栏右侧常驻「校验 / 导出 / 保存 / 清空」；七个章节**单页滚动**（滚轮就能看全卡，滚动时锚点自动高亮）；主区底部默认收起实时 `card.json` 预览与 CBS 速查。
- **文档式阅读排版**：无边框 textarea 按内容撑高，点进去即可改；长文「⛶」开大框（带快照，「取消」真回滚）。
- **5 维世界观**：年表 / 势力 / 地理 / 力量体系 / 日常 → `autoLorebook` 生成带 `@@position / @@depth / @@activate` 的条目。
- **ID 化 CRUD**：保存当前（已载入时原地覆盖）/ 另存为新 / 重命名 / 新建 / 载入 / 删除，搜索与高亮，落盘 `cc-library/<id>.json`。
- **LLM 创作保护**：上锁期间只读，载入/导入只进预览；覆盖型动作前自动备份到 `cc-drafts/backups/`（同槽最多 20 份）。
- **让模型修**：体检报告每条都有「让模型修」，正文里**选中一段文字**也会浮出「✨ 让模型改」（带上引用原文与位置）——把问题或一句话诉求发给模型（要求 CC 模式 + 有当前会话），由它调工具改草稿；不知道时间锚定 / canon 这些标准也不用自己编。
- **导入导出**：`⬆ 导入 JSON/PNG/CHARX`（V2/V1 自动升级为 CCv3）、`⬇ JSON`、`⬇ PNG`、`⬆ 写入 PNG`（写入任意 PNG，自动剥离旧 `ccv3/chara` 块）、`⬇ CHARX`。
- **中英双语 + 深浅色**：跟随 `设置 → 通用 → 语言` 实时切换。

### CC 模式（模型侧 33 个 Tool）

写卡前置确认（**检查**姓名、性别等基础信息是否写明 → **询问**：缺任一项就停下，用 DSH 的 `ask_user_question` 卡片**一次只问一项**，先给具体建议选项（推荐项在前），也接受自由输入；你答完一项再问下一项，全部确认前不写卡、不调写工具、不输出草稿 → **用户授权**：只有明确说“自由发挥/由你设定”某项才可代设，按项生效，“随便/跳过”不算授权 → **再生成**：写明内容原样使用，未提及的其他设定先问不补写）+ 6 步工作流（其余设定每步先问偏好，同样逐项用卡片确认；世界书结构完成 = 合计 ≥5 条，自动条目结构达标即可直接校验；共创与 constant / 装饰器 / 泛词等缺项只作提示）。每次返回只有一份 `workflow.next` + `workflow.state` + `message`，另有 `build` 标明版本。

工具返回默认精简（0.44.0）：`message` 只报本次操作状态；同一工作流状态下重复调用时 `workflow.next` 缩为 1 行 `nextBrief`（`workflow.code` 是机器可读的下一步，`nextAbbreviated:true`），首次 / 状态变化时给完整指引，传 `verbose:true` 可取完整 `next` 与 `workflow.metrics`。工坊标题与胶囊显示当前 `build`（`v0.44.0`）；设置页「诊断日志」可一键复制脱敏诊断信息。**升级插件后请重启 dsh**：若磁盘已装新版本但当前进程仍跑旧 build，工坊标题栏 / 设置页会提示「检测到已安装新版本 … 请重启」；只改了客户端时刷新页面即可，无需重启。

世界书数据质量（0.45.0）：旧卡重建自动条目时默认清洗旧版维度名 / 英文别名兜底（保留手工实体词；纯泛词条目会变成空 keys 并在返回中给出 warning；确实需要旧兜底传 `legacyLoreFallback:true`），也可用 `cc_patch_world({ migrateLegacyLore:true })` 原地迁移并得到 `migration {cleaned, kept, restored}`；`cc_lint_lorebook` 新增 `generic-key-risk` 提醒过泛触发词。手动条目不再默认写 `priority:5`，`cc_update_lorebook_entry` 支持 `removePriority:true`，工坊条目卡片带「移除 priority」按钮。canon 指纹升级为 v2 语义指纹：只改装饰器 / keys / constant / 顺序不再报 `canon-stale`，真改正文或五维仍会提示；旧 fp 兼容升级。

| 分类 | 工具 |
| --- | --- |
| 工作流（按顺序，第 4 步按需） | `cc_get_card` / `cc_patch_character` / `cc_patch_world` / `cc_add_lorebook_entries` / `cc_patch_greetings` / `cc_validate` |
| 创作收口 | `cc_release_draft` —— 校验通过 = 创作完成，必须调用以交还草稿编辑权 |
| 世界书质量 | `cc_simulate_trigger` / `cc_lint_lorebook` / `cc_patch_book_meta` |
| 条目管理 | `cc_update_lorebook_entry` / `cc_delete_lorebook_entries` |
| 导出与起点 | `cc_preview_export` / `cc_new_card`（破坏性，需 `confirm:true`） |
| 人物关系 | `cc_get_relations` / `cc_patch_relations` / `cc_render_relations` / `cc_group_check` |
| 分组 | `cc_list_groups` / `cc_create_group` / `cc_rename_group` / `cc_delete_group` / `cc_set_card_group` |
| 共享世界书 | `cc_get_shared_book` / `cc_patch_shared_book` / `cc_promote_shared_entries` / `cc_apply_shared_book` |
| 已存库 | `cc_list_library` / `cc_save_to_library` / `cc_load_from_library` / `cc_delete_from_library` / `cc_rename_in_library` / `cc_get_library_entry` |

### 时间锚定（防时间漂移，0.16.0）

LLM 续写时最容易「上一段早晨、下一段直接夜晚」。CC 模式会在每张卡里强制写入两段 ST 字段（`cc_validate` 缺任一项不通过）：

- `system_prompt`：每段回复必须以 `[时间：YYYY-MM-DD HH:MM]` 开头；时间只能向前、推进幅度与剧情匹配；不得无过渡跳时段；用户说「第二天」以用户为准。模板保留了 ST 默认的基础句。
- `post_history_instructions`：生成前自检 —— 上一段时间戳是什么、本段经过多久、是否跨时段；不输出自检过程，只输出新时间戳。

**0.17.0 起还有三处可选增强（把「时间自检」放得离生成点更近）：**

- **Character's Note（`depth_prompt`，默认自动写入）**：ST 每轮注入在最近 4 条消息之内，比 Post-History 更靠近生成点，且不受 ST 的 prefer 开关影响；群聊里每张成员卡各自注入。
- **世界书「时间锚定」常驻条目**（`cc_patch_world({timeLore:true})`）：每轮必插。⚠️ ST 不会自动把卡内 `character_book` 变成世界书 —— 要自动生效得放进组共享书（一键导入 ST 会先导书），否则需在 ST 里手动 Import Card Lore 或导出独立世界书。
- **变量占位**（`cc_patch_character({timeVariable:true})`，进阶）：在模板里加 `{{getvar::cc_story_time}}`。ST 的 `{{getvar}}` 会展开，但**卡本身无法自动写变量**（AI 输出里的 `{{setvar}}` 不会被执行，卡也带不了 Quick Reply）—— 需要在 ST 侧用 Quick Reply / `/setvar` 维护，没设置时模板回退到正文时间戳。
**自定义纪年 / 架空历法（0.18.0-alpha.2）**：锚点不再强制 ISO。推荐双轨 `[时间：1287-09-12 07:40]（天启三年九月十二·辰时）`；纯架空历法可直接写 `[时间：天启三年九月十二 辰时]`（能通过校验，但会提示补 ISO 前缀便于对照）；`cc_patch_greetings` 可用 `startAnchor` 自动补任意纪年前缀。注意：制卡期只校验格式，运行时的连贯仍靠模型。

`first_mes` 也带一个起始时间锚点（`cc_patch_greetings` 的 `startTime` 可自动补）。ST 默认 `prefer_character_prompt` / `prefer_character_jailbreak` 开启，导入即生效；**若你在 ST 里自定义过 Main Prompt，它会被卡里的 system_prompt 覆盖**（模板已保留基础句）。这是软约束：显著减少漂移，但不保证 100%。
### 设定铁律（Canon，0.19.0）

对话里的「吃书」不能靠插件拦 —— 卡导入 ST / Risu 之后插件就退场了；真正起作用的是**卡里带什么**。CC 模式在交付前把一张卡的设定压成一份短的「设定铁律」（≤12 条、每条 ≤40 字：一个实体 + 一句不可违背的事实），并编译进三处：

- **Character's Note（`extensions.depth_prompt`，主力）**：ST 每轮注入在最近消息内，不受 `prefer_character_*` 开关影响 —— 用户不需要做任何事。
- **Post-History（`post_history_instructions`）**：只追加一句仲裁语（「与上文冲突时以铁律为准，宁可暂停推进也不要改写设定」）—— 铁律全文不在这里重复，同一份事实清单每轮读两遍纯属浪费。
- **世界书常驻条目「设定铁律」**：`@@position after_desc` + `constant`。⚠️ 与「时间锚定」条目一样，ST 不会自动把卡内 `character_book` 变成世界书 —— 需在 ST 里 Import Card Lore、放进组共享书，或导出独立世界书才生效。

**每轮固定开销**（实测口径：CJK 一字≈1 token，其余 4 字符≈1 token）：12 条铁律时约 **1000 token/轮** —— system_prompt 440（时间规则 + 铁律指引，替换 ST 默认的 30 token 一句话）+ post_history 231（时间自检 + 仲裁语，替换空的 jailbreak）+ Character's Note 337（时间自检 + 铁律全文）。铁律全文只出现一次；若卡内世界书也加载，再加约 320（两条常驻条目）。

`cc_validate({canon:[{subject,fact}]})` 提交铁律；不传时工具按现有内容自动派生草案（`source=derived`，会给 warning 让用户确认）。门禁：超长、同一实体两条不同说法、同名条目两种内容 → `valid=false`；手工条目的主题没进铁律 → warning（触发型条目可带 `skipCoverage: true` 豁免，不必为了消 warning 硬凑铁律）。工坊点「校验」能看到完整清单（含冲突两处的原文）；注入后顶爆 `token_budget` 时返回 `budgetHint`（含下一步该发的 `cc_patch_book_meta` 调用与具体数值）。

**能力边界**：插件只做可计算检查（长度 / 重复 / 覆盖 / 极性词可疑），**不判断语义矛盾** —— 「债已清了」与「年底前总要核一次账」可以并存。语义冲突只能靠人（或审稿子代理）逐条对照。

### 未结案钩子检测（反细节循环，0.21.0）

小模型常揪住「一碗粥」不放 —— 只要它在首条消息里是**未完成状态**（「桌上那碗粥还热着」「手机没关」），模型就会把它当成本轮待办，之后每轮回收一次、每轮自我强化。

复读的种子不在运行期，而在**开场**。所以这一层做在制卡期，零运行期 token：

- 扫 `first_mes` / `alternate_greetings` / `group_only_greetings`，找「物品 + 未完成状态」（还热着 / 没关 / 没吃完 / 写到一半 / 在炉上煨着；食物词 + 还、在、正、没、热、凉、剩）。
- 命中且**该段 + 后 2 段内没有结案标记**（已经倒 / 关掉 / 吃完 / 结束…）→ 一条汇总 warning，附最多 5 个样本与消法。
- **不扫** `mes_example`（few-shot 示例不是当前场景状态）与 `scenario`（设定文档，静态物品多、误报高）。
- 纯启发式、**不阻塞导出**（`valid` 不受影响）；工坊「校验」能看到。

消法只有两条：在开场里顺手结案（「粥已经倒了」），或删掉那个钩子。

**若导入 ST 后仍然复读，那属于运行期问题**：卡内规则只是辅助，运行期要靠模型自身与 ST 侧的参数/正则（关「显示思考」、`temperature`、正则过滤）—— 这不是一张卡能保证的，本插件也不做运行期注入（`depth_prompt` 之外的注入一律不写）。

### 关系与共享世界书

- **人物关系**：三维（方向 × 类型 × 强度）；节点分「已存卡」与「卡内 NPC」；卡属于哪个组记在库条目 `meta.groupId`。渲染进 description 的 `<!-- cc-relations:begin … -->` 标记区，幂等替换、可预览。
- **组级共享世界书**：一组一本 `<DSH_HOME>/cc-books/<groupId>.json`，成员卡只留私有条目。迁移用 `cc_promote_shared_entries`（默认 dry-run，只删内容逐字相符的副本）与 `cc_apply_shared_book`（回填到卡）。
- **两种导出形态**：CCv3 独立 lorebook（`lorebook_v3`）给认规范的客户端；SillyTavern 只认 `{entries:{…}}` —— 两个按钮各有读者。

### 导出与 SillyTavern 导入

- 导出是**独立弹层**：左下角、总览页、已存卡卡片三处入口打开同一个弹层（JSON / PNG / 写入 PNG / CHARX / 校验）；卡片「导出」直接导出那张卡（`cardId`），不要求先载入。
- 共享书作用域跟随导出目标：库卡按它自己的分组，草稿按当前分组；没有分组就不写绑定。
- **一键导入本机 ST**：弹层自动探测 `http://127.0.0.1:8000`（可改地址、可选 Basic 认证；密码只存本次会话内存）。在线后点「开始导入」：宿主取 CSRF 会话 → 先导世界书 → 用 ST 返回的实际书名重写卡副本绑定 → 再导 PNG 卡。同名书默认跳过（勾选才覆盖），已有卡永不覆盖；可选一张封面。ST 默认 CORS 拒绝浏览器跨域，所以请求由宿主代发，本地草稿与库不动。

## 兼容与权限

- **支持范围**：dsh `>=0.3.0-rc.5 <0.5.0-0`（`package.json` 的 `engines.dsh` —— 运行时唯一生效的字段）；同时覆盖 stable 的 `0.3.0-rc.5` 与 `0.4.0-alpha.1` / `0.4.1-alpha.1`。0.1.x 整条线自 0.12.0 起不再支持，0.2.0 / 0.2.1 整条线自 0.26.0 起不再支持，0.2.x 整条线自 0.38.1 起不再支持；`0.3.0-rc.1` ~ `0.3.0-rc.4` 自 0.41.2 起不再支持。**`0.3.0-rc.5` 仍在兼容窗口内**（放弃条件——0.4.0 首个 RC 已发布——已满足，移除动作待执行，见 ROADMAP 4.7）。Node `>=22`、零运行依赖、无 install 生命周期脚本。
- **逐版本实测**（`package.json` 的 `dsh.compatibility.dshReleases`）：`0.3.0-rc.5`（stable 渠道，当前多数用户版本）为 compatible —— 用官方 stable 安装包解包的 `0.3.0-rc.5` CLI 验证：`--dump-config`、隔离实例真机 smoke 全通过、活实例 `agentPresets/list` 里 `cc` 无 `broken`；`0.4.0-alpha.1` 为 compatible —— L2 组合 fixture 与真机审计通过；`0.4.1-alpha.1`（当前桌面版）为 compatible —— L2 组合、L3 真机 smoke 全通过、活实例 `agentPresets/list` 里 `cc` 无 `broken`，新建 `cc` 会话成功且 `cc_isCcMode` 为 true，真实浏览器里胶囊 / 工坊 / 插件设置页三个挂载点渲染正常、console error 0（0.4.1 默认会话模式变为 `ptc`，CC 模式需在模式选择器手动切）。**已弃用 / 不再支持**、不进矩阵：`0.3.0-rc.1`、`0.3.0-rc.2`、`0.3.0-rc.3`、`0.3.0-rc.4`（它们曾是 0.38.1 ~ 0.41.1 的下限与实测版本；想继续用这些 dsh 版本请留在插件 0.41.1），以及更早的 `0.2.2-rc.1`、`0.2.2-rc.2`、`0.2.2-rc.3`、`0.2.3-alpha.2`、`0.2.3-alpha.3`、`0.2.3-alpha.4`（0.26.0 ~ 0.38.0 的下限，请留在插件 0.38.0）和 `0.2.0-rc.1`、`0.2.0-rc.2`、`0.2.1-alpha.1`、`0.2.1-rc.2`、`0.2.1-rc.3`、`0.2.1-rc.4`、`0.2.1-rc.5`。
- **落盘权限**：`<DSH_HOME>` 下 4 个目录（`cc-drafts/` / `cc-library/` / `cc-groups/` / `cc-books/`），只用 `DSH_HOME` 一个环境变量。
- **网络**：仅一处出站 —— 导出弹层「导入到 SillyTavern」访问你填的本机 ST 地址（默认 `127.0.0.1:8000`），由宿主发起，浏览器不直连。插件更新检查自 0.20.0 起交给 dsh 内置功能。
- **STORE 收录**：本插件的核心功能就是落盘与读 `DSH_HOME`，触发文件/凭据信号，因此走 `user-reviewed`（本机逐次确认）档位，不会为了扫器通过而改运行时代码。

## 开发与测试

```bash
npm test    # 全部测试文件串行；全绿才算过
```

- 改 `lib/client.js`：刷新页面；改 `lib/index.js` / 预设：重启 dsh。
- `npm run e2e` / `npm run fixture:dump` 默认把隔离实例建在工作区 `.compat-tmp/`。若该目录带着上一轮沙箱留下的低完整性标签（建子目录报 `EPERM`），用 `CC_E2E_ROOT=<临时目录>`（e2e）或 `DSH_COMPAT_TMP=<临时目录>`（两者通用）把实例放别处即可 —— 不必为了跑一次 smoke 去改工作区权限。
- 架构与硬约束（三半分工、RPC 线协议、预设单层声明、落盘根、测试隔离、版本矩阵、常见坑）都在 [AGENTS.md](./AGENTS.md) —— 动代码前先读。

## 更新日志

完整见 [CHANGELOG.md](./CHANGELOG.md)（保留 0.12.0 起）。

- `0.48.2` **适配 dsh 0.4.1-alpha.1**：实测纳入兼容矩阵（`dshReleases` 增加 `0.4.1-alpha.1: compatible`，L2 fixture 重生成、L3 与活实例/浏览器实测通过）；运行时代码与预设行集零改动，保留 `0.3.0-rc.5` / `0.4.0-alpha.1`。0.4.1 起新建会话默认模式改为智能体模式（`ptc`），`standard`/`cordis` 为 legacy 且默认关闭，CC 模式仍在模式选择器可选但不默认；CC 预设不补 0.4.1 新增的 `tool-cua` / `progress-updates`（属能力差异，不判 broken，共享行集还要覆盖旧版）。
- `0.48.1` **文档与测试清理：README 顶部兼容摘要对齐 `engines.dsh`**：顶部表从旧值改回 `>=0.3.0-rc.5 <0.5.0-0`，并新增守卫；同时清掉预设注释、ROADMAP、AGENTS/AGENT-NOTES 与测试里低于 `0.3.0-rc.5` 的旧锚点（不改预设行集与运行时行为）。
- `0.48.0` **工坊主题跟随 DSH**：亮 / 暗 / 跟随系统由 DSH 的 Appearance 设置统一决定（`ctx.theme` 的 `active.colorScheme` + `theme/change`，并带 DOM 属性与 `prefers-color-scheme` 兜底）；移除插件自己的主题开关与本地偏好；设置页纳入 `.cc-scope` 主题作用域，暗色下的下拉框 / 按钮 / 卡片 / 开关统一为新拟态样式。
- `0.47.1` **新拟态细节走查修复**：次级按钮统一为凸起表面（不再透明无阴影）、导出降为次级仅保留「保存当前」一个主按钮、导出弹层去掉两枚刺眼红色实心按钮；下拉与复选框改为新拟态自定义样式；提示横幅 / 体检 / 导出摘要 / 空状态改凹陷槽或凸起卡；暗色层次与滚动条可见性增强；清除每张卡片重复渲染的全局状态行、空卡名胶囊的多余分隔点；世界书两列等高。
- `0.47.0` **B4 批次：修复 GitHub issues #27 / #32 + 新拟态界面重构**：工坊世界书页内置「试一句」触发模拟（常驻 / 按 key 命中、token 与预算、常驻开销与最坏情况、泛词 / 死条目提示；改触发词自动复测并显示命中 diff）；可访问性（对话框焦点捕获 / Esc / 焦点归还、aria-live、图标按钮 aria-label、亮暗主题 AA 对比度）与 i18n 打磨（中英词表键集 / 占位符一致、去方向性措辞）；界面按 Soft UI Evolution 新拟态重构（底部固定动作栏、胶囊锚点、亮 / 暗主题切换）。
- `0.46.0` **B3 批次：修复 GitHub issues #22 / #30 / #29**：删除前展示影响摘要（卡名 / 库 id / 世界书 / 分组与共享书 / 关系节点与边 / 当前草稿 / 删后剩余），删除前自动写入可恢复快照（写失败中止删除），工坊左栏「最近删除」可按快照恢复（同 id 不覆盖、关系节点重挂）；补删除级联集成测试（分组 / 关系 / 共享书 / 卡间隔离 / 空库 / 锁 / 恢复）；新增 zh+en 文案快照与删除流程断言（Electron 真机 E2E 仍未纳入）。
- `0.45.0` **B2 批次：修复 GitHub issues #24 / #23 / #20 / #31**：canon 指纹升级为 v2 语义指纹（只改装饰器 / keys / constant / 顺序不再 stale，旧 fp 兼容迁移）；手动条目不再默认写 priority、`cc_update_lorebook_entry` 支持 `removePriority:true`、工坊卡片带移除按钮；旧卡自动条目重建默认清洗维度名 / 英文别名泛词并保留手工实体词（`legacyLoreFallback:true` 恢复旧兜底，`migrateLegacyLore:true` 原地迁移），`cc_lint_lorebook` 新增 `generic-key-risk`；新增 JSON/PNG/CHARX 导出→回导 round-trip golden 测试。
- `0.44.0` **B1 批次：修复 GitHub issues #26 / #21 / #19**：revDrift 改为结构化中性同步信息、ST Main Prompt 覆盖说明不再每次校验刷 warning；工坊标题与胶囊显示当前 build、检测到磁盘版本较新时提示重启、设置页可复制脱敏诊断信息；工具 `message` 不再复述 `workflow.next`，同一状态重复调用时 `workflow.next` 回 1 行短指引（`workflow.code` / `nextBrief` / `nextAbbreviated`），`verbose:true` 可取完整指引与 `workflow.metrics`。
- `0.43.1` **修复 GitHub issue #28**：`cc_get_card({ digest: true })` 默认返回每条条目的全部 `keys`（不再固定截断到 6 个），新增可选 `keysLimit` 控制上限；`keysTotal` / `keysTruncated` 仍如实标出总数与是否截断，正文继续只给 `chars`。
- `0.43.0` **修复 GitHub issue #25**：世界书「结构完成」与「共创」拆分 —— 自动条目 + 用户确认的 `loreKeys` 在合计 ≥5 条时即可直接校验，不再被标 `partial` 或催补手动共创条目；`workflow` 新增 `structuralReady` / `coCreationPending` / `loreGaps` / `coCreationHint`，缺 constant / `@@decorator` / 泛词 keys / 超预算只作准确提示（不阻塞）；persona、工具描述、`cc_patch_greetings` 的 warning 与客户端进度徽章同步。
- `0.42.6` **修复 GitHub issue #18**：空草稿顶部黄色横幅改为中性表述（新建 / 删除当前卡后 / 也可能是 host 重启后的新会话），不再把主动删卡暗示成 host 重启；「已存角色」指引方向由错误的「右侧」改为实际布局的「左侧」，中英文同步。
- `0.42.5` **修复 GitHub issue #16 / #17**：`cc_patch_world` 自动条目、时间锚定「时间锚定」与设定铁律「设定铁律」默认**不再写 `priority`**（SillyTavern 不读它，按 token_budget 裁剪只看 order；只有 `loreFlags[dim].priority` 显式传入才写，AgnAI 兼容字段留给手动条目；旧自动条目 / 旧铁律在重建 / 刷新时顺手清掉）。`cc_patch_world` 重建旧卡时自动清洗旧版**本维**自动追加的中文维度名 / 英文别名（显式传 `loreKeys` 时清掉所有维度默认词，手工实体词保留；不传 `loreKeys` 时仍按旧兜底补本维默认词）。
- `0.42.4` **兼容窗口回调：支持 `0.3.0-rc.5`，同时保留 `0.4.0-alpha.1`**：声明范围改为 `>=0.3.0-rc.5 <0.5.0-0`，`dshReleases` 补 `0.3.0-rc.5: compatible`。同一份预设行集（按 0.4.0-alpha.1 对齐、不含 workflow 两行与 workflowEngine isolate）在 rc.5 上验证不 broken、e2e 全通。等 0.4.0 首个 RC 发布后即可移除 0.3.x 支持（ROADMAP 4.7 已记待办）。
- `0.42.3` **删卡级联重构**：删卡副作用（删库卡 → 失效指纹 → 清空来源草稿并落盘/释放锁 → 关系节点降级 orphan → 返回权威结果）收进 `lib/card-deletion.js` 的唯一编排，工具与宿主各只注入自己的运行时动作；工具删卡也补齐关系节点降级。宿主删除回包直接带权威草稿快照，客户端删除后只消费 `draftCleared` 与快照，不再用本地 `currentLibraryId` 猜要不要清、不再 `clearDraft(true)` 或二次推空卡；删无关卡保留本地未推送编辑与草稿锁；孤儿草稿提示文案同步新语义。
- `0.42.2` **修复删卡后草稿不清空**：CC 模式的 `cc_delete_from_library`、宿主 `cc_deleteFromLibrary` 与角色库界面删除当前卡统一语义 —— 删的是当前草稿的来源卡时，把草稿重置为空白卡并真正落盘、解除来源关联、释放草稿锁（返回 `draftCleared:true`）；客户端删卡 RPC 补传当前 `sessionId`，宿主按真实会话槽判定来源并兜底清草稿。删非来源卡或删除失败时当前草稿保持不变。
- `0.42.1` **修复 5 个 GitHub issue**：显式传 `loreKeys` 的五维不再追加维度名/英文别名（普通闲聊与办公英文词不再误触发）；`loreKeys` 生效后 `workflow.next` / `message` 不再错误声称「以维度名当触发词」；`cc_lint_lorebook` 的 `worstCase` 改为整本可触发条目的保守上界（不再只按共享触发词分组低报）；插件写出的 `priority` 在体检里保留为不阻塞的 `info`（`warningCount` 归零）并在 `entries` 里点名全部条目；`cc_validate` 通过后完成态写入草稿（内容指纹校验），释放后再读 `cc_get_card` 仍是 `step:7 / done:true / readyToValidate:false`，编辑后自动失效、重复校验同内容不再涨 rev 或重新上锁。
- `0.42.0` **移除「DeepSeek 专项优化」整块功能**：那套东西（插件详情页默认关闭的开关、ST 侧参数建议、3 条 ST 正则脚本导出、工坊「校验」里的「文风（DeepSeek）」分组）针对的是某一代模型的「鱼八股」腔调，不是角色卡规范的一部分；新版 DeepSeek 已经很少有这种腔调，继续留着只是让用户多看一个默认关闭的开关、多维护一份词表。删掉 `lib/yubagu.js`、宿主 `cc_yubaguScripts` 端点、`validate` 的 `deepseekTuning` 参数、客户端开关与两级 UI、双语 21 个词表键，以及配套测试与文档。老 `localStorage` 里的旧键会被自然忽略，不需要迁移。**已经导出过 ST 正则脚本的用户请到 ST 的 🧩 扩展 → Regex 里手动删掉那三条** —— 它们独立存在于 ST，删插件带不走它们。
- `0.41.2` **适配 dsh `0.4.0-alpha.1`**：`engines.dsh` 还是 `^0.3.0-rc.1`（上限 `<0.4.0-0`），0.4.0-alpha.1 落在范围外，插件被整块跳过（启动日志 `dsh: skipping profile bundle "@xia-sc/dsh-cc-studio"`），胶囊 / 工坊 / `CC 模式`预设一起消失。现在下限抬到 `>=0.4.0-alpha.1 <0.5.0-0`。同时删掉预设里随 0.4.0 下线的 `workflow-ptc` / `tool-workflow` 两行与 `workflowEngine` isolate —— dsh 已移除 workflow 引擎，留着会让整份 `CC 模式` 预设落在 `agentPresets/list` 的 `broken` 上（roster 里看得到但组不出会话）。过渡期想留在 0.3.x 的请继续用插件 0.41.1。
- `0.41.1` **写卡前置确认改成“逐项询问卡片”**：0.41.0 的门禁会让模型把姓名、性别、开场、世界观、世界书等缺失项一次列成一大段。现在改用 DSH 当前提供的 `ask_user_question`：缺失项拆成小问题，一次只问一项（一次调用只放 1 个问题），答完一项再问下一项；每题先给模型的具体建议选项（首项推荐并标 `(Recommended)`，可直接点选），也接受卡片自由输入（`selected` 与 `custom` 都算回答）；问题不再堆在回复正文里，选项只是待确认建议，未回答前不写入。persona、5 个写工具说明与 `workflow.next` 同步；persona 预算 1900 → 2160（当前 2121）。
- `0.41.0` **写卡前置确认门禁（检查—询问—用户授权—再生成）**：开始写角色卡前逐项核对用户需求里的姓名、性别等基础信息；缺任一项就停下逐条列出并等回复，回复前不写卡、不调写工具、不自行设定、不输出草稿。只有用户明确说“自由发挥/由你设定”某项才可代设（按项生效，“随便/跳过”不算授权）；写明内容原样使用，未提及的其他角色设定也不补写。persona、第 1–5 步写工具说明与 `workflow.next` 同步更新，删除旧的“随便/跳过也要合理推断补全”规则；persona 预算 1550 → 1900（当前 1851）。
- `0.39.1` **移除顶部动作栏的「＋ 组」**：新建分组统一走左栏 📁 分组管理弹层（0.39.0 加入），动作栏不再留第二个入口；对应的输入弹框、状态与文案一并删除。`store.createGroup` 不再切当前分组 —— 新建后停留在原来的分组 / 关系视图。
- `0.39.0` **分组管理入口**：左栏「已存角色」标题右侧（⋯ 菜单左边）新增 📁 分组管理图标按钮（悬停提示分组管理），打开分组管理弹层 —— 新建、重命名、删除分组都在这一处完成（每行带卡数 / 共享书条数）。此前分组只有动作栏的「＋ 组」，改名与删除藏在关系章节底部；现在不再需要进关系页找。删除仍走确认框并保留旧规则：拿不到确认框就中止；删的是当前分组时才清空关系视图与共享书，删别的组不影响正在看的内容；管理弹层里新建不会抢走当前分组。
- `0.38.1` **适配 dsh `0.3.0-rc.1`**：`engines.dsh` 还是 `^0.2.2-rc.1`（上限 `<0.3.0`），0.3.0-rc.1 被运行时判为不兼容，插件在组合阶段被整块跳过（启动日志 `dsh: skipping profile bundle "@xia-sc/dsh-cc-studio"`），胶囊 / 工坊 / `CC 模式`预设一起消失。现在下限抬到 `^0.3.0-rc.1`。按 `docs/upgrade-guide` 从 0.2.3-alpha.4 读到 0.3.0-rc.1 的 23 条破坏性条目逐条对过插件表面，**0 命中**；预设行集与 0.3.0-rc.1 内置 `standard` 对过（新增的 `tool-cordis` / `tool-document` 有意不补）。0.2.x 整条线不再支持 —— 留在那些 dsh 版本上的用户请继续用插件 0.38.0。
- `0.38.0` **更新已存在的卡**：多张同名卡时不再自动猜（`/api/characters/all` 顺序无保证，取第一张等于撞运气）—— 回候选列表让用户点，选中后作为 `overwriteAvatar` 显式指名。覆盖前先读回旧卡，把「描述字数 / 世界书条数 / 创建时间」放进结果文案。按 ST 1.19 源码核实：覆盖是原地替换 PNG、**聊天记录保留**、字段全量替换；不能用 `/api/characters/edit`（丢卡内世界书）。
- `0.37.0` **隔离实测不再读真实用户数据**：新增环境变量 `CC_NO_LEGACY_ROOTS=1` —— 命中时 `dataRoots` 只返回主根，不再回退 `~/.dsh`。给「只改 `DSH_HOME`」的隔离实例用：那种隔离下 `homedir()` 仍指向真实用户目录，读会看到真实的组/卡名，而删除类操作会删到真实数据。只改 `dataRoots` 一处，所有 `*Dirs()` 与删除侧自动退化成单根。默认关，不设就是原来的行为。
- `0.36.0` **结构重构：拆分三个热点文件，行为零变化**：关系图谱收口到 `lib/relations.js`（类型/标签/标记 + 判定/渲染/拼接，宿主半与工具半不再各留一份同构副本）、未结案钩子拆到 `lib/hooks.js`（共用文本工具在 `lib/text-util.js`）、宿主半第一批拆到 `lib/host/`（`shared.js` 落盘根/原子写/内容指纹、`log-io.js` 日志 IO）。同时加上尺寸基线棘轮 `tests/size-budget.test.mjs`（按文件记基线、只降不升）与 `readHostSource()` 源码守卫。导出面、落盘路径、返回字段与界面行为全部不变。
- `0.35.0` **导入 SillyTavern 后回读核对 + 修「删除库卡后重启复活」**（合并发布）：推送成功后按 ST 实际落盘的文件名读回那张卡，逐项确认三处注入（时间规则 / 生成前自检 / 设定铁律）、卡内世界书条数、世界书绑定名是否真的生效，导入结果区直接给出「N 项全部对上 / 哪几项没对上」—— 只报告、不自动重导。同时修掉一个更隐蔽的问题：清空草稿的空卡没有名字，被宿主的写盘门禁拒掉，导致「界面清了、盘上还是旧卡，重启后旧卡复活」；写盘门禁不再要求 name 非空（导出与存库仍然要求），并且任何写盘失败都会在界面上说出来。
- `0.34.0` **导入 SillyTavern 后回读核对**：推送成功后按 ST 实际落盘的文件名读回那张卡，逐项确认三处注入（时间规则 / 生成前自检 / 设定铁律）、卡内世界书条数、世界书绑定名与书名是否真的生效；导入结果区直接给出「N 项全部对上 / 哪几项没对上」。**只报告、不自动重导**（避免覆盖你在 ST 里的修改）；ST 把卡名 sanitize 掉这类情况只提示不报错。
- `0.34.0` **拆分 `lib/agent.js`（3953 → 95 行）**：33 个工具按域拆到 `lib/tools/*.js`，落盘运行时 / 卡库分组共享书 / 工作流判定 / 五维常量 / 时间模板各成模块，返回契约统一在 `lib/tool-envelope.js`。纯物理搬迁，导出面、工具描述、落盘路径与返回字段全部不变。
- `0.33.0` **persona 预算第二步（2115 → 1462 字符，-31%）**：把「只在调工具时才需要」的内容搬进工具说明 —— 六步的字段清单、装饰器与 CBS 写法、canon 长度上限、ST 的 Main/Jailbreak 映射。persona 只留顺序、门槛与三处行为锚点，规则不再被稀释；`tests/persona-budget.test.mjs` 的上限随之收紧到 1550。
- `0.32.2` **双源合并的四处收尾**：`cc_update_lorebook_entry` 不再谎报「回写了 `extensions.cc_world`」（新卡上那一步本来就不存在）；五维面板的「选中即引用」改成指向真正的承载条目；`cc_patch_world` 改成字面意义上的「停写」（全部有条目时卡里连 `extensions.cc_world` 这个键都不再出现）；只读时在五维面板打字不再被轮询弹回。
- `0.32.1` **保存自愈覆盖到载入 / 导入**：0.31.0 只把自愈挂在三个写草稿端点上，而槽迁移、载入库卡、PNG/JSON/CHARX 导入都是直接写盘的 —— 于是「导入一张旧卡」根本不会迁移。现在自愈挪进宿主的写盘单点 `setDraftFor`（与预设半的 `setDraft` 对称），并修掉「回包是未自愈的原对象、客户端内存又拿回一份」的隐蔽问题。
- `0.32.0` **导出前逐维说清「这一维存在哪儿」**：双源合并之后，有卡内条目的维度只存一份；**没有**条目的维度（`autoLorebook:false` 或共享书已覆盖）只存在五维里，不会变成世界书条目。导出预览新增 `worldStorage` 逐维说明，并明确提示这些维度要生效需要放进共享书或显式生成条目 —— 导出副本**刻意保留**它们（剔除等于删内容）。
- `0.31.0` **五维与世界书的双源合并（第 2 步：停写 + 保存自愈）**：两份一致时，保存会把 `extensions.cc_world` 里那一维摘掉 —— 卡里只存一份正文（条目），不再重复；不一致的维度**不猜**、原样保留并继续由漂移探针提示。删除五维条目时正文会退回五维（不再随条目一起消失），导出预览里的「重复字符数」现在正常为 0。
- `0.30.1` **宿主的条目 id 也走唯一化**：0.29.8 只修了预设半的三处，宿主 `cc_patchDraft` 仍是旧写法（单条是 `random(1000)`，比当初 CI 崩掉那次更窄）。现在 `newEntryId` 搬进卡组层，两半与宿主端点共用一份 —— 同毫秒连点「＋条目」不会再拿到同一个 id。
- `0.30.0` **五维与世界书的双源合并（第 1 步：读统一 + 写落点）**：同一份世界观以前存两份（`extensions.cc_world` 与 auto 条目），谁都能写，「工坊里改了、对话里没变」就是分叉的结果。现在**读**收成一条（有对应条目就取条目正文，没有才回退五维），**写**落到同一处（改条目时原样保留 `@@` 装饰器行，没有条目才写五维）；客户端面板、canon 指纹与派生、组内漂移检查全部走同一口径。本版仍双写一致，第 2 步才停写并在保存时自愈删除。
- `0.29.8` **修条目 id 碰撞**：`Date.now()+random(10000)` 在五维重建「同毫秒连发 5 个」时会撞（约 0.1%/次重建），撞了之后「按 id 更新」会改到另一条 —— 表现为单条开关看起来没生效、CI 偶发失败。现在 id 生成对卡内现有条目循环去重，三处生成点统一。
- `0.29.7` **修 `cc_patch_world` 重建时只继承触发词**：`constant` / `priority` / `enabled` / 装饰器前缀以前一律重置回硬编码默认值 —— 把「力量体系」手工改成非常驻（省每轮 token）后，一次只改「日常」的重建就把它静默改回常驻（实测每轮多 ~400 tokens）。现在重建会继承旧条目的全部人工调整，`constant` 与 `@@activate` 强制对齐，并新增 `loreFlags` 显式覆盖入口与 `autoLoreFlagsKept` 回执；重建仍会换 id，引用请用 name / `extensions.cc_world_ref`。
- `0.29.6` **审计里剩下的 P2/P3 十二条**：分组 id 改为**原样校验**（此前 `"a/b"` 被清洗成 `ab`，会静默读写别人的组；`""` 还会落成 `.json` 隐藏文件）；共享世界书不再为不存在的分组建孤儿书；库保存/载入/单条读取都补齐卡片形状；JSON 导入补上 8MB / 200 条上限；分组与共享书的 rev 乐观锁改成真正的 CAS（检查与写入基于同一次读盘）；提升去重会先预检所有卡，并回 `partial` + 重试提示；`cc_patchDraft` 不再把对象写成 `"[object Object]"`；折叠预览块改成展开才序列化（打字不再掉帧）；`visibilitychange` 监听有了清理；中文「{n} 条世界书」；损坏 PNG 报「块结构损坏」而不是「不是 CCv3 PNG」；yubagu 体检把同一段里多处比较句都计入。
- `0.29.5` **两个发布包合并（上一版未单独发布）：五维与世界书条目同步的三个 issue + 全仓审计后的安全与一致性修复**：库条目 id 加了白名单（此前 `id:"../cc-drafts/…"` 能读到甚至删掉别的会话的草稿）；「删除库卡 / 删除分组」在拿不到确认框时改为**中止**（以前会直接删）；改名不再被后续保存静默回滚；库工具对不存在的 id 回 `{ok:false}` 而不是抛带本机路径的 `ENOENT`；模型侧载入也备份草稿；体检报告 key 补上 `rev`（改稿后旧结论会作废）；`validate` 结论不再错标到切过去的新卡；只读时「保存当前」被拦住；诊断日志不再写入本机绝对路径；CHARX 解压加了上限（挡 zip 炸弹）；草稿/库卡/分组/共享书改为原子写。另修：`npm test` 的手写清单漏了新增的测试，现由守卫测试钉住。
- `0.29.3` **修「让模型修」的契约漂移**：`cc_promptSession` 调 `sessionController.prompt` 时没带 `mode`（现在它是必填项）。内部直调不过边界校验，缺省恰好落到 `else followup`，所以一直「能用但没人发现」—— 同一份请求走 `/api/session/prompt` 会被 `gateway/input-invalid` 拒。补 `mode: "queue"`（与输入框打字同语义），加回归断言钉住，并在当前桌面版上实测了两条通路。
- `0.29.2` **补上 `engines.dsh`**：`package.json` 之前只有 `dsh.compatibility`（商城与文档用的元数据），而 dsh 运行时只读 `engines.dsh` —— 等于「声明了兼容，运行时却没声明」，任何版本都不会被拒。现在两处都写，下界同为 `0.2.2-rc.1`，并加回归守卫钉住「存在 / 非 workspace: / 两处下界一致」。
- `0.29.1` **兼容矩阵补 dsh `0.2.3-alpha.3`**（桌面版当前版本）：隔离实测通过（三个挂载点 active、L2 组合与 rc.1 快照逐字节一致、L3 29 项 0 失败、`agentPresets/list` 返回 `cc` 无 broken）；运行时代码零改动。31 条破坏性条目只命中工具注册表改根与 React 19，均通过。
- `0.29.0` **DeepSeek 专项优化（默认关）**：插件详情页新增开关，打开后给出 ST 侧参数建议（关「显示思考」→ 温度才生效、temperature 1.3–1.5、文风约束只放一处）、可「⬇ 导出 ST 正则脚本」（3 条按 ST 1.19.0 源码核对过的正则：自指标记 / 比较句式 / 自指点评），并让工坊「校验」多出一组「文风（DeepSeek）」体检（扫开场与 `mes_example`，只报 warning、可一键让模型改）。全部逻辑收在一个文件里，标 `DEEPSEEK-TUNING`、附 7 步删除清单。
- `0.28.2` **设置搬进插件详情页**：诊断日志、草稿轮询、自动校验等设置从「设置 → 角色卡工坊」移到插件详情页（不再占设置导航）；详情页改用一张简洁特性图（`meta.detail`），不再回退整份 README。
- `0.28.1` **兼容矩阵补 dsh `0.2.3-alpha.2`**（桌面版当前版本）：隔离实测通过（运行时三个挂载点 active、L2 组合与 rc.1 快照逐字节一致、L3 全链路 0 失败）；运行时代码零改动。alpha.1 抬高了 Node 下限（24.22.3 / 26.13.1），桌面版内置 Node 恰好满足。
- `0.28.0` **诊断日志**：设置页可选等级（关闭 / 仅错误 / 警告 / 信息 / 调试），日志记端点、id 前 8 位、错误码与耗时（不含卡名与正文），「⬇ 导出日志」一键下载可直接反馈。
- `0.27.3` **通信失败不再静默**：客户端与 dsh 失联时工坊顶部红条直接说明（端点 / 错误码 / 重试），角色库读不到时不再冒充「空库」，孤儿草稿给出「清空草稿」出口 —— 之前的「删不净 / 存不上」正是这类静默失败。
- `0.27.2` **最后一张卡删不净**：删除角色库里的卡时草稿强制清空并落盘空卡（必要时穿过创作锁），不再出现「已存角色 0、中间还挂着那张卡、删除按钮却是灰的」。
- `0.27.1` **修「重复导入到 ST 出现两张同名卡」**：导入前查 `/api/characters/all`，新增「覆盖 ST 里的同名角色卡」开关（默认关）；未覆盖时界面明确告知另存成了哪个文件，不再静默产生第二张。
- `0.27.0` **RPC 传输迁到官方 `/api` 共享通道**（架构变更，对外行为不变）：宿主端点改由 `connection.fetch.register` 注册 `/api/cc-studio`，认证与请求体上限交给 dsh；删掉自维护的 200 行线协议，客户端 `rpc()` 换成同源 fetch。升级后需**重启 dsh + 刷新页面**（旧客户端与新宿主在这个版本上不互通）。
- `0.26.1` **兼容矩阵补 `0.2.2-rc.3`**（桌面版当前版本）：隔离实测通过（L2 组合、L3 全链路、预设用到的包在 rc.3 安装树里全部可解析）；运行时代码零改动，rc.3 的 `standard` 多出的 `tool-office` / `interrupt:false` / `customSkillDirs` 属能力差异，不补。
- ⚠️ **重要更新** `0.26.0` **兼容下限抬到 dsh `0.2.2-rc.1`**（破坏性）：0.2.0 / 0.2.1 整条线不再支持，升级插件前先把 dsh 升上去；删掉为旧版保留的 `modelSelectionSettings` 旧键双写，CC 预设补回 `tool-schedule` 与 `tool-plugin-market`（后者 disabled），与 rc.1 内置 `standard` 逐行对齐；组合快照改由 rc.1 生成。
- `0.25.4` **再修误报**：新建会话 / 刷新页面后第一次切角色必弹「还没保存到角色库」—— 「已保存」基线改由宿主回传（库卡内容指纹），两半指纹改成键序无关的稳定 JSON。
- `0.25.3` **修误报**：来回切卡没改任何东西也会弹「还没保存到角色库」—— 指纹不再把宿主每次写草稿自动刷新的 `modification_date` 算进去，模型真改了内容照样拦。
- `0.25.2` **空状态引导**：没有角色卡时总览不再铺一屏「校验未通过」的报错，改成「让模型开始写 / 导入 / 看已存角色」三个入口。
- `0.25.1` **修删除**：删掉当前载入的卡后草稿跟着清空 —— 不再被「未保存」误拦，最后一张卡也不会删不掉。
- `0.25.0` **动作栏「⟳ 刷新」**：LLM 写完但工坊还是旧版本时一键重拉草稿（跳过 500ms 节流，预览态不替换预览卡）。
- `0.24.3` **写完自动落库 + 切卡前拦截**：`cc_validate` 通过自动存入角色库（`autoSave:false` 可关）；载入 / 导入前若草稿未保存会先确认（可先保存再切换），不再被静默覆盖。
- `0.24.2` **persona 精简 19.7%**（2634 → 2115 字符，去重不改语义）+ **测试基建**：`tests/harness.mjs` 收敛重复、`release-notes` 纯函数化（受限环境也能跑完 `npm test`）、L2 组合快照、L3 真机 smoke、手动触发的 e2e workflow。
- `0.24.1` **删掉动作栏的「✨ 让模型改」**（与「选中正文 → 浮条」重复）+ **修体检不随切卡刷新**：体检结果绑定「卡 id#rev」，切卡 / 模型改稿后自动作废并重跑。
- `0.24.0` **让模型修**：「去修」从跳章节升级成把问题发给模型（体检每条 + 动作栏「✨ 让模型改」）；宿主新增 `cc_promptSession`（走 `sessionController.prompt`，等价用户发消息），空内容 / 缺会话 / 非 CC 模式 / 超长都在发送前挡住。
- `0.23.0` **角色库入口收敛 + 分组可见 + 体检报告**：把「重命名」「＋ 组」从左侧 ⋯ 菜单搬到顶部动作栏，点击弹输入框完成（不再用内联输入 / `window.prompt`）；删除「另存为新」；「⋯」菜单只留「导入」。左栏卡片按分组分节（组首一行小字 + 张数），折叠成头像条时组间用短横线分隔。总览页的体检升级为六组报告（结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他），每条带「这样改」与「去修 →」，导出弹层只留摘要。顺带修复 0.22.0 平铺列表后关系视图没有入口可选的死路（关系章节自带分组下拉）。
- `0.22.1` **修复滚动高亮不跟随**：打开工坊后手动滚正文，顶部锚点高亮不动（监听器从未装上）；同时让点击锚点的平滑滚动不再被途中章节改写，滚到底也能亮起最后一节。
- `0.22.0` **工坊布局重构**：左侧导航列 → 顶部横向锚点 + 单页滚动（滚轮看全卡）；角色库移到左侧 250px；校验/导出/保存/清空收口到锚点栏；宿主「校验」补齐时间锚定与世界书条目质量检查（写盘门禁与内容体检分离）。
- `0.21.0` **未结案钩子检测**：制卡期扫开场三处的「物品 + 未完成状态」（粥还热着 / 手机没关），提示在首条消息里结案；零运行期 token、不阻塞导出。反细节循环里可计算的那一半。
- `0.20.1` **插件元数据**：新增 `locale/zh.json` / `locale/en.json`，插件管理器与设置页在未激活时也能显示「角色卡工坊」/「Character card studio」及对应描述；同时把 dsh `0.2.2-rc.2` 实测通过写入兼容矩阵。
- `0.20.0` **移除设置页「插件更新」区块**：dsh `0.2.2-rc.1` 起已内置插件更新检查，重复入口（含 `cc_checkUpdate` 端点与 npm 查询）一并删除，插件只剩 ST 导入一处出站请求。
- `0.19.2` **修复 stale 死循环**：显式重传逐字相同的 canon 现在会刷新指纹并清掉 `canon-stale`；`cc_add_lorebook_entries` / `cc_update_lorebook_entry` 支持 `skipCoverage`（触发型设定不必进铁律）；`cc_validate` 超预算时返回结构化 `budgetHint`；两条 warning 都写清「怎么消」。
- `0.19.1` **修复 0.19.0 的 3 个 bug**：派生 canon 必然超限（存量卡全部 `valid=false`）、极性词表把时间副词当极性词、纯规则条目被算进覆盖缺口；另加 `canon-stale` 指标、预算建议值、`digest` 派生预览等体验改进。
- `0.19.0` **设定铁律（Canon）**：把设定压成 ≤12 条短句，编译进 Character's Note / Post-History / 世界书常驻条目，让 ST 运行期每轮都读到；`cc_validate` 增加 canon 门禁与一致性清单（工坊「校验」可见），`cc_get_card({digest:true})` 提供不会被上下文裁剪的事实摘要。
- `0.18.0` **正式版**：包含 0.17.0 的时间锚定增强与 0.18.0-alpha.2 的自定义纪年（宽松锚点 + 双轨 + `startAnchor`）。
- `0.18.0-alpha.2` **时间锚点支持自定义纪年**（Issue #6）：宽松锚点 + 双轨写法 + `startAnchor`；纯架空历法通过校验（只给 ISO 对照 warning）。
- `0.18.0-alpha.1` 首个 Alpha 版本：发布流程支持预发布（`npm publish --tag alpha`，不覆盖 `latest`；Release 标 `--prerelease`）；功能与 0.17.0 相同。
- `0.17.0` **时间锚定增强**：`Character's Note`（`depth_prompt`）自动写入（ST 每轮注入在最近位置）；可选世界书「时间锚定」常驻条目与 `timeVariable` 变量占位（后者需 ST 侧 Quick Reply 维护）。
- `0.16.0` **时间锚定（防时间漂移）**：每张卡强制写 `system_prompt`（每段以 `[时间：…]` 开头、时间只能向前）与 `post_history_instructions`（生成前自检），`first_mes` 带起始时间戳；缺任一项 validate 不通过。
- `0.15.1` **新增**：导出面板一键导入本机 SillyTavern（宿主代发请求：CSRF 会话 → 先导书 → 用 ST 实际书名绑定 → 再导 PNG 卡；同名书默认跳过、已有卡不覆盖；可选封面与 Basic 认证）。**修复**：JPG/WebP 封面自动转 PNG；非 PNG 封面与未知错误不再误报「未检测到 SillyTavern」。
- `0.14.2` 库卡模式的共享书按那张卡自己的 `meta.groupId` 取（必要时用 `cc_getBook` 拉取并显示组名）。
- `0.14.1` 导出与载入解绑：卡片「导出」导出的是那张已存卡（`cardId`），不再要求先载入。
- `0.14.0` 导出改成独立弹层，不再占中栏整页；三个入口统一打开它。
- `0.13.0` CCv3 规范核心与 SillyTavern 兼容层拆成「核心 + 目标适配层」（`lib/compat/`），新增平台只需加一个 adapter。
- `0.12.1` / `0.12.0` 适配 dsh `0.2.2-rc.1`（预设子入口变更）；兼容下限抬到 `0.2.0-rc.2`，预设收敛成单层声明。

## License

MIT。收录与参考资料见 [CHANGELOG.md](./CHANGELOG.md) 与仓库 `AGENTS.md`。
