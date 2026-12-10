/**
 * 时间锚定模板（0.34.0 从 lib/agent.js 拆出）—— **唯一来源**。
 *
 * 卡里需要两段固定格式的文本：ST 的 `system_prompt` 会替换 main 段（默认 prefer_character_prompt 开）、
 * `post_history_instructions` 会替换 jailbreak 段（默认 prefer_character_jailbreak 开），默认值分别只有
 * 一句话 / 空 —— 所以模板可以放心覆盖，但必须由插件给出唯一版本，客户端与文档都不要再抄一份。
 *
 * 真正起锚定作用的是**每段正文里的时间戳**（进入对话历史，下一轮模型能直接读到）；
 * system_prompt 给规则、post-history 给生成前自检，两者都不能保证 100%。
 */

import { CANON_SYSTEM_NOTE } from "./consistency.js";

// ── 时间锚定（0.16.0）：防「时间漂移」的唯一模板来源 ─────────────────────────────
// 现象：LLM 写卡时不带时间观念，上一段还是早晨、下一段就把事情推到晚上。
// 为什么模板写在这里：卡里需要两段**固定格式**的文本 —— ST 的 system_prompt 会替换 main 段
// （默认 prefer_character_prompt 开）、post_history_instructions 会替换 jailbreak 段
// （默认 prefer_character_jailbreak 开），默认值分别只有一句话 / 空；所以模板可以放心覆盖，
// 但必须由插件给出唯一版本，客户端不要复制一份（否则两处漂移）。
// 有效性：真正起锚定作用的是**每段正文里的时间戳**（进入对话历史，下一轮模型能直接读到）；
// system_prompt 给规则、post-history 给生成前自检，两者都不能保证 100%。
const TIME_ANCHOR_RE = /\[时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]/;
/**
 * 宽松锚点（0.18.0-alpha.2，A+）：`[时间：…]` 里可以是任意纪年文本（1-80 字符、单行）。
 * 为什么需要：仙侠 / 西幻 / 架空星历的卡写不出 ISO，旧版直接 error 把这类卡挡在门外。
 * 为什么仍推荐 ISO 前缀：插件只做「制卡期」格式校验（运行时时间连贯靠模型读提示词），
 * ISO 前缀能让模型与用户都有可对照的绝对时间；纯自定义纪年只给 warning。
 */
const TIME_ANCHOR_ANY_RE = /\[时间：[^\]\n]{1,80}\]/;
const TIME_SYSTEM_PROMPT = [
  "Write {{char}}'s next reply in a fictional chat between {{char}} and {{user}}.",
  "",
  "【时间线规则】这是一个有连续时间的故事。每次回复必须遵守：",
  "1) 第一行输出时间戳，格式固定为 [时间：…]。推荐双轨写法：[时间：YYYY-MM-DD HH:MM]（自定义纪年），例如 [时间：1287-09-12 07:40]（天启三年九月十二·辰时）；架空历法也可以直接写 [时间：天启三年九月十二 辰时]（没有 ISO 前缀时无法做程序化对照，建议尽量保留）。",
  "2) 时间只能向前推进；推进幅度必须与剧情一致 —— 对话或原地行动是分钟级；短暂移动/等待数小时要在正文里交代并给出新时刻；只有过夜或长途旅行才允许跨天。",
  "3) 不得无过渡跳时段：上一段是早晨时，下一段不能直接写成夜晚。若剧情需要跨较长时段，先用一两句过渡交代（例如「等收拾完，窗外的光已经偏西」），再把时间戳更新到过渡后的时刻。",
  "4) 用户明确说「第二天」「三小时后」等时，以用户为准并更新时刻。",
  "5) 任何情况下都不能让时间倒退，也不能与上一段时间戳自相矛盾。",
].join("\n") + "\n\n" + CANON_SYSTEM_NOTE;   // 0.19.0：铁律指引直接并进模板，省一次追加（运行期每轮成本见 lib/consistency.js 的注释）
const TIME_POST_HISTORY = [
  "【生成前自检 · 时间线】不要输出自检过程，但必须先完成：",
  "1) 找到上一段正文开头的 [时间：…]（没有就以 first_mes 的时间为准）。",
  "2) 判断本段剧情实际经过多久；新时刻 = 上一时刻 + 经过时间，只能向前。",
  "3) 若本段会跨时段（如早晨→夜晚），先补过渡句，再更新时刻；不得无过渡跳时段。",
  "4) 本段回复必须以新的 [时间：…] 开头（推荐双轨：[时间：YYYY-MM-DD HH:MM]（自定义纪年）；架空历法可直接写 [时间：天启三年九月十二 辰时]）。",
].join("\n");
/**
 * Character's Note（`data.extensions.depth_prompt`）：ST 把它作为 IN_CHAT 扩展 prompt 注入，
 * 默认 depth=4 / role=system（`script.js:4483-4485`）—— 比 Post-History 更靠近最近消息，
 * 且不受 `prefer_character_prompt` / `prefer_character_jailbreak` 开关影响。这里只放最关键的检查。
 */
const TIME_DEPTH_PROMPT = [
  "【时间自检 · 每轮】不要输出自检过程：",
  "1) 上一段正文开头的 [时间：…] 是当前时刻（首段以 first_mes 为准）。",
  "2) 本段只能向前推进，幅度与剧情一致；不得从早晨直接跳到夜晚，跨时段必须先写过渡句。",
  "3) 本段回复必须以新的 [时间：…] 开头（推荐双轨：[时间：YYYY-MM-DD HH:MM]（自定义纪年）；架空历法可直接写 [时间：天启三年九月十二 辰时]）。",
].join("\n");
/** 世界书里的「时间锚定」常驻条目（可选，`cc_patch_world({timeLore:true})`）。 */
const TIME_LORE_PROMPT = [
  "【时间线锚定】本世界的故事有连续时间。",
  "1) 每段场景开头用 [时间：…] 标注当前时刻（推荐双轨：ISO 前缀 + 自定义纪年；架空历法可直接写自定义纪年）；",
  "2) 时间只能向前，推进幅度与剧情一致；",
  "3) 不得无过渡跳时段（上一段早晨、下一段夜晚）；跨时段先写过渡，再更新时间戳。",
].join("\n");


export { TIME_ANCHOR_RE, TIME_ANCHOR_ANY_RE, TIME_SYSTEM_PROMPT, TIME_POST_HISTORY, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT };
