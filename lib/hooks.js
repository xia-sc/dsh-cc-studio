/**
 * 未结案钩子检测（0.36.0，MODULARIZATION M3 从 lib/consistency.js 拆出）。
 *
 * 现象：SillyTavern 里小模型揪住「一碗粥」不放 —— 只要这个细节在首条消息里是**未完成状态**
 * （粥还热着 / 汤在炉上煨着 / 手机没关），模型就会把它当成本轮待办，之后每轮回收一次、
 * 每轮自我强化。
 * 为什么在制卡期查：复读的种子不在运行期，而在开场；把开场里的钩子改掉（补一句「粥已经倒了」）
 * 比在卡里写十条「不得回收细节」都直接，而且**可计算、零运行期 token**。
 * 能力边界：纯启发表层匹配，不判断「这碗粥到底该不该结案」；warning 级、不阻塞 valid。
 *
 * 与 canon 的分工：canon 管「设定不能自相矛盾」，这里管「开场留了未完成的种子」——
 * 两套判定没有共同状态，只是历史上住在同一个文件里。搬出来之后两边都可以只改自己。
 * 依赖只有 `lib/text-util.js` 的字符串工具，**零 IO、零业务**。
 */
import { asText, squeeze, cutChars } from "./text-util.js";

const HOOK_OPEN = [
  /还(?:热|烫|亮|响|开|剩|挂|摆)着/,
  /没收(?:好|完|走|起|拾)/,
  /没关(?!系)/,
  /没(?:吃完|喝完|洗|倒)(?!霉)/,
  /(?:写|看|做|吃|喝|收拾|打扫)到一半/,
  /(?:正在|在)(?:煮|炖|煨|沏|泡|烧|烤|蒸)着/,
];
// 食物/饮品 + 持续状态：这是「一碗粥」这类最高频的复读种子。
// 刻意不含「水 / 酒」（「河水一直在流」会误报），宁可漏。
const HOOK_FOOD = /(?:粥|汤|饭|面|菜|茶|咖啡|牛奶|药)/;
const HOOK_FOOD_STATE = /(?:还|在|正|没|热|凉|剩)/;
// 结案标记（窗口 = 该句 + 后一句）
const HOOK_CLOSE = /(?:已经|早已|已(?:倒|关|熄|吃完|喝完|收|结束|清|作罢|处理)|倒掉|关掉|熄了|结束了|收好了|作罢了|吃完了|喝完了)/;
const HOOK_MAX_SAMPLES = 5;

/**
 * 按句 / 分句切分。逗号也算边界：一句里可以同时挂着两个钩子（「灯还亮着，手机没关」），
 * 不切开就会漏掉第二个；而结案窗口是「该段 + 后 2 段」，逗号切开后仍然足够宽
 * （「粥还热着，她端起来喝完了」→ 后一段就结案）。
 */
function splitSentences(text){
  return asText(text).split(/[。！？!?；;，,\n]+/).map(s => s.trim()).filter(Boolean);
}
function isOpenHook(sentence){
  if(HOOK_OPEN.some(re => re.test(sentence))) return true;
  return HOOK_FOOD.test(sentence) && HOOK_FOOD_STATE.test(sentence);
}

/**
 * 开场三处的「未结案钩子」检测。
 *
 * 范围：`first_mes` / `alternate_greetings[]` / `group_only_greetings[]`。
 * **不扫** `mes_example`（few-shot 示例，不是当前场景状态）与 `scenario`（设定文档，
 * 静态物品多、误报高）。两处排除都是刻意的，别顺手加回来。
 *
 * 返回 `{ hits, count, message }`：`hits` 最多 5 个样本，`count` 是真实命中数，
 * `message` 是可直接塞进 warnings 的汇总文案（宿主与预设两半共用同一句话）。
 */
export function auditOpeningHooks(card){
  const d = (card && card.data) || {};
  const sources = [];
  if(squeeze(d.first_mes)) sources.push({ where: "first_mes", text: asText(d.first_mes) });
  const collect = (field, list) => {
    if(!Array.isArray(list)) return;
    list.forEach((s, i) => { if(squeeze(s)) sources.push({ where: field + "[" + i + "]", text: asText(s) }); });
  };
  collect("alternate_greetings", d.alternate_greetings);
  collect("group_only_greetings", d.group_only_greetings);

  const all = [];
  sources.forEach(src => {
    const sent = splitSentences(src.text);
    sent.forEach((s, i) => {
      if(!isOpenHook(s)) return;
      // 结案窗口 = 该段 + 后 2 段：足够宽到「粥还热着。她看了一眼，端起来喝完了」，
      // 又不会宽到把 20 句之后一个无关的「已经」当成结案。
      const window = sent.slice(i, i + 3).join("");
      if(HOOK_CLOSE.test(window)) return;
      all.push({ where: src.where, text: cutChars(s, 40) });
    });
  });
  const samples = all.slice(0, HOOK_MAX_SAMPLES).map(h => h.where + "：「" + h.text + "」");
  const message = all.length
    ? "检测到 " + all.length + " 处「未结案钩子」（" + samples.join("、") + (all.length > samples.length ? " 等" : "") + "）。"
      + "这些细节在运行期容易被反复回收——模型会把未完成状态当成待办。消法：在开场里顺手结案（如「粥已经倒了」），或删掉该钩子。这是启发式提示，不阻塞导出。"
    : "";
  return { hits: all.slice(0, HOOK_MAX_SAMPLES), count: all.length, message };
}
