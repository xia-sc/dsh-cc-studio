/**
 * 强制工作流的**状态判定**（0.34.0 从 lib/agent.js 拆出）。
 *
 * 六步完成度只有这一份实现：`workflowStatus` 算出 state{character,world,lore,greetings} 与计数，
 * `workflowFor` 拼上共享书后交给它，`progressHint` 生成「3/6 ✓角色 ✗五维(0/5)…」这一行。
 * 工具的返回契约里 `workflow.next` / `workflow.hint` 就来自这里 —— 模型只认这两个字段。
 */

import { WORLD_DIMS, AUTO_NAMES, isAutoEntry, looksLikeLegacyAuto, estimateTokens,
  lorebookTokens, groupMetrics, lorebookMetrics, metricsBrief, auditLoreEntries,
  stripDecorators, leadingDecorators, worldOfData, newEntryId } from "./group-layer.js";
import { sharedBookScopeFor } from "./agent-store.js";
import { DIM_NAMES, DIM_EN, WORLD_DIM_MAX, DIM_DEFAULT, DIM_BY_NAME } from "./world-consts.js";

function workflowStatus(draft, shared){
  const d = draft && draft.data ? draft.data : {};
  // 0.31.0：五维的完成度按**派生值**算 —— 保存自愈之后 cc_world 只剩「没有承载条目」的维度，
  // 直读它会让明明写好的卡显示「五维(0/5)」（本版实测红过一批工作流断言）。
  const w = worldOfData(d);
  const entries = (d.character_book && Array.isArray(d.character_book.entries)) ? d.character_book.entries : [];
  const loreCount = entries.length;
  const manualLoreCount = entries.filter(e => !isAutoEntry(e)).length;
  const sharedEntries = (shared && Array.isArray(shared.entries)) ? shared.entries : [];
  const sharedLoreCount = sharedEntries.length;
  const sharedManualCount = sharedEntries.filter(e => !isAutoEntry(e)).length;
  const loreTotal = loreCount + sharedLoreCount;
  const manualLoreTotal = manualLoreCount + sharedManualCount;
  const worldFilled = WORLD_DIMS.filter(k => typeof w[k]==="string" && String(w[k]).trim().length>=6).length;
  // 一行「世界书多少条」的说法：卡内 8 条就说「8 条」，卡内 3 + 共享 5 就说「8 条 = 卡内 3 + 共享书 5」。
  const lorePhrase = sharedLoreCount
    ? loreTotal + " 条 = 卡内 " + loreCount + " + 共享书 " + sharedLoreCount
    : loreTotal + " 条";
  // 第三轮报告：`constant` / `@@decorator` 这两条是**关于整本世界书**的检查，口径必须与
  // `cc_lint_lorebook` 一致（卡内 + 共享书）—— 只数卡内会让「卡里没有 constant、共享书里有」的卡
  // 每次都收到一条无意义的提醒，而误报会被训练成「忽略 warning」。
  // 范围：**存在性**检查（有没有 constant / 有没有 @@）走合计；**逐条质量**检查（死 keys /
  // 只有维度名的 keys / keys 与正文无交集）在 validate 里**只看卡内** —— 这是**有意**的分工（第五轮报告
  // 实测确认过）：validate 是「这张卡」的收尾判定，列条目名不属于它。全量的逐条质量检查归
  // `cc_lint_lorebook`（覆盖卡内 + 共享书，每条 issue 带 `source`），共享书自己那份由
  // `cc_get_shared_book` 的 `lint` 段给出 —— 三处口径不同是分工，不是漏改（上一版这里曾把
  // 「共享书走 cc_get_shared_book」写成事实，而那条线上当时并没有这个能力，这个错已修）。
  const metrics = lorebookMetrics(entries, sharedEntries);   // 三段基础统计：一处实现（见该函数注释）
  const constantEntries = { card: metrics.card.constant, shared: metrics.shared.constant, total: metrics.total.constant };
  const sharedHasDecorator = metrics.shared.hasDecorator;

  const nameOk = !!String(d.name||"").trim();
  const descOk = !!String(d.description||"").trim();
  const characterState = (nameOk && descOk && String(d.personality||"").trim() && String(d.scenario||"").trim())
    ? "ok" : ((nameOk && descOk) ? "partial" : "missing");
  const worldState = worldFilled >= 3 ? "ok" : (worldFilled > 0 ? "partial" : "missing");
  const loreState = (loreTotal >= 5 && manualLoreTotal >= 1) ? "ok" : (loreTotal > 0 ? "partial" : "missing");
  const gFirst = !!String(d.first_mes||"").trim();
  const gAlt = Array.isArray(d.alternate_greetings) ? d.alternate_greetings.length : 0;
  const gGroup = Array.isArray(d.group_only_greetings) ? d.group_only_greetings.length : 0;
  const greetingsState = (gFirst && gAlt>=2 && gGroup>=1) ? "ok" : ((gFirst || gGroup>=1) ? "partial" : "missing");

  let step = 6; let next = "";
  if(characterState !== "ok"){
    step = 2; next = "下一步必须 cc_patch_character：先与用户讨论角色定位（气质/关系张力等，1-2 问）再补齐 name/description/personality/scenario，严禁直接推断填满";
  } else if(worldState !== "ok"){
    step = 3; next = "角色基础已齐，下一步必须 cc_patch_world：先与用户讨论世界观侧重（哪几维最想展开/有无私设）再补 5 维（≥3 项），**并为每一维自报触发词 loreKeys**（真实对话里用户会说的实体名，如 {geo:[\"旧校舍\",\"广播室\"]}）——不给的话自动条目只能用维度名当 key，永远命中不了";
  } else if(loreState !== "ok"){
    step = 4;
    next = manualLoreTotal === 0
      ? "五维已齐，autoLorebook 已自动生成 "+loreTotal+" 条基础条目（"+lorePhrase+"），但它们以维度名当触发词、且不满足共创要求：下一步必须 cc_add_lorebook_entries，先与用户讨论触发词/常驻偏好，至少再补 1 条（合计≥5 条、至少 1 constant、content 头部写 @@decorator）"
      : "五维已齐，下一步必须 cc_add_lorebook_entries：与用户讨论触发词/常驻偏好后补到合计≥5 条（年表/势力/地理/力量/日常各 1，至少 1 constant，@@decorator），当前 "+lorePhrase+"（其中共创 "+manualLoreTotal+" 条）";
  } else if(greetingsState !== "ok"){
    step = 5; next = "世界书已齐（"+lorePhrase+"，其中共创 "+manualLoreTotal+" 条），下一步必须 cc_patch_greetings：先问用户偏好的开场场景/关系阶段/群聊与私聊区分，再补问候语（first_mes + alternate≥2 + group≥1）";
  } else {
    step = 6; next = "结构已齐，下一步必须 cc_validate 校验，valid=true 才可收尾；通过后提醒用户在工坊左下角「校验导出」入口打开导出页（JSON / PNG / CHARX），或点「★ 保存当前」落盘";
  }
  const state = { character: characterState, world: worldState, lore: loreState, greetings: greetingsState };
  return {
    step,
    readyToValidate: step === 6,
    state,
    worldFilled,
    loreCount, manualLoreCount,                  // 卡内
    sharedLoreCount, sharedManualCount,          // 共享书（没有就是 0）
    loreTotal, manualLoreTotal,                  // 合计 —— `state.lore` 认的是这两个
    sharedBook: sharedLoreCount ? { name: String((shared && shared.bookName) || ""), entries: sharedLoreCount, tokens: Number((shared && shared.tokens) || 0) } : null,
    constantEntries,                             // { card, shared, total } —— 与 cc_lint_lorebook 同一口径
    sharedHasDecorator,                          // 共享书里有没有 @@decorator（存在性检查用合计）
    metrics: metricsBrief(metrics),              // 只有数字、**不带条目正文**：`all` 数组会随每个工具的返回出去
                                                 // （0.10.0 LLM 侧实测多带约 1800 token —— 见 metricsBrief 的注释）
    next,
    // 0.6.0（R1/R2）：`hint` 只报**进度**，不再内嵌 `next` 全文 ——
    // 旧版 `hint = 进度 + " → " + next` 让同一句话在一份返回里出现三遍（hint 内嵌 next、message 又等于 hint）。
    // 终态（校验通过）也走同一个函数，所以 `hint` 不会再说「下一步必须 cc_validate」（那是第一轮 P0-3 的半修残留）。
    hint: progressHint(step, state, worldFilled, loreCount, manualLoreCount, false, sharedLoreCount),
  };
}
/** 带共享书口径的工作流状态：**判定完成度**一律用它（纯纯汇报卡内条数的地方才继续用 workflowStatus）。
 *  拿不到共享书（没有来源卡 / 没进组 / 该组还没建书）时，等价于只算卡内 —— 与旧行为完全一致。 */
async function workflowFor(ctx, exec, draft){
  let shared = null;
  try{ shared = await sharedBookScopeFor(ctx, exec); }catch(e){ shared = null; }
  return workflowStatus(draft, shared);
}
/** 一行进度摘要（**不含 next** —— 下一步是 workflow.next 的职责，别再复制一份）。 */
function progressHint(step, state, worldFilled, loreCount, manualLoreCount, done, sharedLoreCount){
  const mark = s => s==="ok" ? "✓" : (s==="partial" ? "◐" : "✗");
  return "工作流 " + step + "/" + (done ? 7 : 6)
    + " " + mark(state.character) + "角色"
    + " " + mark(state.world) + "五维(" + worldFilled + "/5)"
    + " " + mark(state.lore) + "世界书(" + loreCount + (sharedLoreCount ? "+" + sharedLoreCount : "") + (manualLoreCount > 0 ? ",共创" + manualLoreCount : "") + ")"
    + " " + mark(state.greetings) + "问候语"
    + (done ? " · 已完成，可导出/保存；记得调用 cc_release_draft 交还编辑权" : "");
}
// —— 世界书口径与体检的实现都在 lib/group-layer.js（0.10.0）——
// estimateTokens / lorebookTokens / lorebookMetrics / auditLoreEntries / worstCaseTrigger 等
// 以前在这里各有一份、宿主半再抄一份，靠测试逐字比对维持同步（「改了四个、漏了第五个」的根因）；
// 现在两半 import 同一个文件，改口径只改一处。
/**
 * 世界书的三段基础统计：见 lib/group-layer.js 的 `lorebookMetrics()`（0.10.0 起是 groupMetrics 的
 * 薄包装，形状与数字与 0.9.x 逐字一致）。历史与理由（为什么必须收口）也记在那个文件里。
 */
/** 世界书条目的逐条质量检查：见 lib/group-layer.js 的 `auditLoreEntries()`（两半共用一把尺子）。 */
/** 最坏情况单次触发量：见 lib/group-layer.js 的 `worstCaseTrigger()`（算法与理由记在那里）。 */



export { workflowStatus, workflowFor, progressHint };
