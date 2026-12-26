/**
 * 五维世界观在**工具侧**的常量（0.34.0 从 lib/agent.js 拆出）。
 *
 * 与 `lib/group-layer.js` 的分工：那边是两半共用的纯函数（WORLD_DIMS / stripDecorators / worldOfData…），
 * 这里只是工具半的**展示名与默认形态**（中文维度名、英文 key、单维上限、autoLorebook 条目的默认
 * constant / 装饰器）。改默认形态要同步 `cc_patch_world` 的说明文本与 CHANGELOG ——
 * 它是「重建时继承旧条目」的兜底值。
 */

import { WORLD_DIMS } from "./group-layer.js";

const DIM_NAMES = { timeline:"年表", factions:"势力", geo:"地理", power:"力量体系", daily:"日常" };
// 英文 key 与 0.4.x 生成过的完全一致（老卡里就是这个写法），避免升级后触发词看起来「悄悄变了」
const DIM_EN = { timeline:"timeline", factions:"faction", geo:"geography", power:"power", daily:"daily" };
// 单维字符上限（0.29.5，Issue #8）：此前是写死的 `slice(0,1000)` 且**不报警** —— 一张洪荒/长篇卡的年表
// 很容易写超 1000 字，超出的结尾被静默丢掉，而面板里显示的是截断后的文本、看起来「一切正常」。
// 4000 是折中：够写一份有细节的年表，又不至于让 auto 条目（正文照搬五维）每次命中就吃掉整份预算。
// 超限不再静默 —— 截断 + warning + 结构化字段 worldTruncated。
const WORLD_DIM_MAX = 4000;
// 单条世界书正文上限（与 cc_add_lorebook_entries / cc_update_lorebook_entry 的既有 slice 一致）。
// 0.29.5 起超限不再静默：截断时回 contentTruncated。
const ENTRY_CONTENT_MAX = 5000;
// 维度名 → 维度 key：旧数据没有 cc_world_ref，重建自动条目时按名字反查，才能保住手工改过的触发词。
const DIM_BY_NAME = {};
WORLD_DIMS.forEach(dim => { DIM_BY_NAME[DIM_NAMES[dim]] = dim; });
/**
 * autoLorebook 五维条目的**默认**形态（是否常驻 / 默认装饰器）。
 *
 * 0.29.7（Issue #10）：重建时这些值**优先继承旧条目**，默认表只在「这一维没有旧条目」时用。
 * 以前只继承 keys，于是用户为了省 token 把「力量体系」改成 `constant:false` + `@@depth 5`，
 * 一次只改「日常」的 `cc_patch_world` 就把它静默改回 `constant:true` + `@@activate`
 * （实测每轮固定多注入约 400 tokens）。常驻条目是**每轮**付费的，这类回滚必须杜绝。
 * issue #17：0.42.5 起 priority 不再作为默认形态写入（SillyTavern 不读它，只用 insertion_order）；
 * 只有调用方显式传 loreFlags[dim].priority 时才写入。
 */
const DIM_DEFAULT = {
  timeline: { constant: false, decor: ["@@position after_desc"] },
  factions: { constant: false, decor: ["@@depth 4"] },
  geo:      { constant: false, decor: ["@@position scenario"] },
  power:    { constant: true,  decor: ["@@activate"] },
  daily:    { constant: false, decor: ["@@depth 5"] },
};
// `leadingDecorators`（取正文开头的连续 `@@` 装饰器行）在 0.30.0 搬进 lib/group-layer.js ——
// 它是 `stripDecorators` 的逆操作，客户端改五维条目时也要用，而 hand-written bundle 不能 import。
// `newEntryId`（卡内唯一条目 id）在 0.30.1 搬进 lib/group-layer.js —— 宿主 `cc_patchDraft`
// 的两处仍是旧的 `Date.now()+random(1000/10000)`，两半各留一份正是它被漏掉的原因。
// WORLD_DIMS / AUTO_NAMES / isAutoEntry / looksLikeLegacyAuto 由 lib/group-layer.js 提供（两半共用）。
// 这里曾经各有一份：AUTO_NAMES 的判据（名字是维度名**且**内容/keys 像自动条目）如果两边漂移，
// 就会出现「工具以为这条是 auto、工坊以为不是」——同一份数据两种结论。
/**
 * 工作流状态。第二个参数是**该组共享世界书**（`{ bookName, entries, tokens }`，没有就传 null/省略）。
 *
 * 第二轮报告 P0：共享书把一部分世界设定挪到了**组**上，而「≥5 条且至少 1 条共创」曾用作**收尾判定** ——
 * 只数卡内的话，「按推荐做法去重」的卡（重复条目提升进共享书、卡里只剩私密条目）反而永远判不合格：
 * 用户完全照最佳实践做，系统判他不通过，只剩两条路（忍受失败 / 把冗余抄回卡里 —— 后者等于取消共享书）。
 * 所以**达标判定走合计口径**，同时把卡内/共享两个数分开报出来，谁都不必去猜：
 *   loreCount / manualLoreCount          = 卡内（写类工具的文案仍按它说，才不会被误读）
 *   sharedLoreCount / sharedManualCount  = 共享书
 *   loreTotal / manualLoreTotal          = 合计（0.43.0 / Issue #25 起：`state.lore` 与 `structuralReady` 只认 loreTotal≥5；
 *                                          manualLoreTotal 只用于计数与 coCreationPending 提示，不再阻塞完成）
 */

export { DIM_NAMES, DIM_EN, WORLD_DIM_MAX, ENTRY_CONTENT_MAX, DIM_BY_NAME, DIM_DEFAULT };
