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
import { keyFor, readDraftLockSync, draftMeta } from "./agent-runtime.js";
import { createHash } from "node:crypto";

/** 校验完成标记在 data.extensions 里的键（0.42.1，Issue #14）。 */
export const VALIDATION_KEY = "cc_validation";

/**
 * 校验完成态的内容指纹：覆盖 data 的实质内容，忽略 modification_date 与标记自身。
 *
 * 不能直接调 cardFingerprint：标记本身住在 data.extensions 里，直接算指纹会自指（写入标记反而
 * 改变指纹、立刻把自己判失效）。任何真实改动都会改指纹 → 旧标记失效；内容改回校验通过时的
 * 样子则重新有效（等价于就是那份已校验内容）。
 */
export function validationFingerprint(draft){
  try{
    const d = JSON.parse(JSON.stringify((draft && draft.data) ? draft.data : {}));
    delete d.modification_date;
    if(d.extensions && typeof d.extensions === "object") delete d.extensions[VALIDATION_KEY];
    // 只存摘要，不把整张卡的数据再复制一份进 extensions（大卡上会白白多出几十 KB，还会随导出走）。
    return createHash("sha256").update(JSON.stringify(d)).digest("hex");
  }catch{ return ""; }
}
/** 当前草稿的完成标记是否仍对应当前内容（看指纹，不是只看有没有写过标记）。 */
export function isValidationCurrent(draft){
  const ext = draft && draft.data && draft.data.extensions;
  const mark = (ext && typeof ext === "object") ? ext[VALIDATION_KEY] : null;
  return !!(mark && typeof mark === "object" && mark.done === true
    && typeof mark.fingerprint === "string" && mark.fingerprint === validationFingerprint(draft));
}
/**
 * 写入「校验通过」的持久化标记（由 cc_validate 在 valid=true 时调用）。
 * 返回是否真的改了标记 —— 调用方据此决定要不要 setDraft（重复校验且内容未变时不落盘、不涨 rev）。
 */
export function markValidated(draft, now){
  if(!draft || !draft.data || typeof draft.data !== "object") return false;
  const d = draft.data;
  d.extensions = (d.extensions && typeof d.extensions === "object") ? d.extensions : {};
  const fp = validationFingerprint(draft);
  const prev = d.extensions[VALIDATION_KEY];
  if(prev && typeof prev === "object" && prev.done === true && prev.fingerprint === fp) return false;
  d.extensions[VALIDATION_KEY] = { done: true, fingerprint: fp, at: (typeof now === "number" ? now : Math.floor(Date.now()/1000)) };
  return true;
}

function workflowStatus(draft, shared, opts){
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
  // 0.42.1（Issue #12/#15）：按**实际条目的 keys** 判断自动条目是实体名还是维度名兜底。
  // 以前 workflow.next 无条件写「它们以维度名当触发词」，传了 loreKeys 之后与事实相反。
  const autoEntries = entries.filter(isAutoEntry);
  const isDimKey = (k) => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].indexOf(String(k)) >= 0;
  const autoEntityCount = autoEntries.filter(e => Array.isArray(e.keys) && e.keys.some(k => {
    const s = String(k).trim();
    return s && !isDimKey(s);
  })).length;
  const autoDimOnlyCount = autoEntries.filter(e => Array.isArray(e.keys) && e.keys.length && e.keys.every(isDimKey)).length;
  // 0.43.0（Issue #25）：世界书的「结构完成」与「共创」拆成两个维度 ——
  //   structuralReady 只认校验的硬门槛（合计≥5 条，与 cc_validate 的 errors 同口径）；constant / @@decorator /
  //   实体触发词 / 预算 是已有的 warning 级质量项，列进 loreGaps 给准确缺项，不阻塞。共创从来不是阻塞条件。
  //   coCreationPending：没有手动条目，且自动条目也还没采用实体触发词（loreKeys / 手工整理）→ 只提示、不阻塞。
  //   autoEntityCount 是「自动条目里已有非维度名触发词」的条数 —— 用户给出的 loreKeys 会让它 > 0，按扩宽后的
  //   共创口径视为已发生共创（0.42.1 起 autoEntityCount / autoDimOnlyCount 就按实际条目 keys 判，见 #12/#15）。
  //   共创只数「用户参与写的条目」：插件自己注入的「设定铁律」「时间锚定」虽是 non-auto，但不算用户共创
  //   （否则任何带 canon 的纯自动卡都会显得已经共创过，0.43.0 回归里踩到）。
  const isSystemLore = (e) => {
    const n = String((e && e.name) || "").trim();
    return n === "设定铁律" || n === "时间锚定";
  };
  const userManualTotal = entries.concat(sharedEntries).filter(e => e && !isAutoEntry(e) && !isSystemLore(e)).length;
  const structuralReady = loreTotal >= 5;
  const coCreationPending = userManualTotal === 0 && autoEntityCount === 0;
  const loreGaps = [];
  if(!structuralReady){
    loreGaps.push("世界书合计 " + loreTotal + " 条" + (sharedLoreCount ? "（卡内 " + loreCount + " + 共享书 " + sharedLoreCount + "）" : "") + "，至少需要 5 条，还差 " + (5 - loreTotal) + " 条");
  }
  if(loreTotal > 0 && constantEntries.total === 0) loreGaps.push("缺至少 1 条 constant 常驻条目");
  if(loreTotal > 0 && metrics.total.hasDecorator !== true) loreGaps.push("缺 @@decorator 装饰器（如 @@activate / @@depth / @@position）");
  if(autoDimOnlyCount > 0) loreGaps.push(autoDimOnlyCount + " 条自动条目仍只用维度名/英文别名当触发词（真实对话不会命中），建议改成实体名或在 cc_patch_world 传 loreKeys");
  const loreBudget = Number((d.character_book && d.character_book.token_budget) || 0) || 0;
  if(loreBudget > 0 && metrics.card.tokens > loreBudget) loreGaps.push("世界书内容估算 " + metrics.card.tokens + " token，超出 token_budget=" + loreBudget + "（可 cc_patch_book_meta 调高或精简条目）");
  // 共创提示只给「纯自动 + 只有维度名兜底」的情况；内容由用户提供/确认过的 loreKeys 已计入共创，不再反复催补。
  const coCreationHint = coCreationPending
    ? "共创提示（不阻塞）：当前没有手动共创条目（共创 0 条）；如用户愿意补充自己的条目，先用 ask_user_question 逐项询问并只在明确授权后写入，未授权不得编造，不补也可直接校验。"
    : "";

  const nameOk = !!String(d.name||"").trim();
  const descOk = !!String(d.description||"").trim();
  const characterState = (nameOk && descOk && String(d.personality||"").trim() && String(d.scenario||"").trim())
    ? "ok" : ((nameOk && descOk) ? "partial" : "missing");
  const worldState = worldFilled >= 3 ? "ok" : (worldFilled > 0 ? "partial" : "missing");
  // state.lore 只反映结构完成度（与 structuralReady 同义）；共创状态单列在 coCreationPending。
  const loreState = structuralReady ? "ok" : (loreTotal > 0 ? "partial" : "missing");
  const gFirst = !!String(d.first_mes||"").trim();
  const gAlt = Array.isArray(d.alternate_greetings) ? d.alternate_greetings.length : 0;
  const gGroup = Array.isArray(d.group_only_greetings) ? d.group_only_greetings.length : 0;
  const greetingsState = (gFirst && gAlt>=2 && gGroup>=1) ? "ok" : ((gFirst || gGroup>=1) ? "partial" : "missing");

  let step = 6; let next = "";
  if(characterState !== "ok"){
    step = 2; next = "下一步必须 cc_patch_character：先通过写卡前置确认——逐项核对用户需求中姓名、性别等基础信息及其他角色设定，哪些已写明、哪些没写明；只要任一项基础信息没写明，必须停下，用 ask_user_question 把缺失项拆成小问题逐项确认并等用户回复：一次只问一项（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 (Recommended)，可附具体备选），也接受卡片自由输入（selected、custom 都算回答，照原文采用）；答完一项再问下一项，不要把缺失清单一次性倒出来，也不在回复正文里堆问题/选项。全部确认前不得调用任何写工具、不得自行设定或填写、不得输出角色卡草稿；选项只是待确认建议，未回答前不得写入或当默认值；跳过/取消不算回答。只有用户对某项明确说“自由发挥/由你设定”才可代设该项，授权按项生效（只授权姓名时性别仍须询问；“随便/跳过”不算授权）。用户写明的内容照原样用，不得改写、替换或补充；未写明且未获授权的基础信息不得自行填；用户未提及的其他角色设定同样不得补写，须先问并等用户明确回答或授权。任何“补齐/达标”都不是编造许可。前置确认通过后先问故事起始时间，再按用户已确认的内容写 name/description/personality/scenario";
  } else if(worldState !== "ok"){
    step = 3; next = "角色基础已写入，下一步必须 cc_patch_world：用 ask_user_question 逐项问用户世界观侧重（一次只问一项，先给具体建议选项、首项标 (Recommended)，也接受卡片自由输入；如先问最想展开哪一维，答完再问下一项，不要一次倒出清单）；只写用户明确提供或对相应维度明确授权“自由发挥/由你设定”的内容，未提及且未授权的不得补写、不凑数；用户写明的内容照原样用，不得改写、替换或补充。若姓名、性别等基础信息尚未经用户写明或授权，先回到前置确认，不得据此继续。再补 5 维（≥3 项），**并为每一维自报触发词 loreKeys**（真实对话里用户会说的实体名，如 {geo:[\"旧校舍\",\"广播室\"]}）——触发词也须来自用户提供或明确授权；不给的话自动条目只能用维度名当 key，永远命中不了";
  } else if(!structuralReady){
    step = 4;
    // 0.43.0（Issue #25）：挡住流程的只有结构硬缺口（合计≥5 条）；不再因为「没有手动共创条目」催模型补条。
    // 缺项来自 loreGaps（条数 / constant / @@decorator / 泛词 keys / 预算），写卡前置确认门禁原样保留。
    next = "五维已齐，世界书结构未齐：" + loreGaps.join("；") + "。下一步必须 cc_add_lorebook_entries——用 ask_user_question 逐项问用户想补哪些条目/触发词/常驻偏好（一次只问一项，先给具体建议选项、首项标 (Recommended)，也接受卡片自由输入；答完一项再问下一项），等用户明确回答或对相应内容明确授权“自由发挥/由你设定”后再写；只写用户明确提供或授权的内容，未提及且未授权的不得补写、不得为凑条数编造，用户写明的内容照原样用；补到合计≥5 条（至少 1 条 constant、正文头部写 @@decorator）后才能进入下一步。";
  } else if(greetingsState !== "ok"){
    step = 5; next = "世界书结构已齐（"+lorePhrase+"，其中共创 "+userManualTotal+" 条），下一步必须 cc_patch_greetings：用 ask_user_question 逐项问用户开场场景/关系阶段/群聊与私聊区分/故事起始时间（一次只问一项，先给具体建议选项、首项标 (Recommended)，也接受卡片自由输入；答完一项再问下一项，不要一次列出全部问题），等用户回答或对相应内容明确授权“自由发挥/由你设定”后再写；只写用户明确提供或授权的内容，未提及且未授权的问候语/示例不得补写、不得为凑条数编造，用户写明的内容照原样用；再补问候语（first_mes + alternate≥2 + group≥1）" + (coCreationHint ? " " + coCreationHint : "");
  } else {
    step = 6; next = "结构已齐，下一步必须 cc_validate 校验，valid=true 才可收尾；通过后提醒用户在工坊左下角「校验导出」入口打开导出页（JSON / PNG / CHARX），或点「★ 保存当前」落盘"
      + (loreGaps.length ? "。世界书非阻塞缺项（建议补，不补也可直接校验）：" + loreGaps.join("；") : "")
      + (coCreationHint ? " " + coCreationHint : "");
  }
  const done = isValidationCurrent(draft);
  // done 时是否还欠交还草稿锁：workflowFor 会传实际锁状态；纯函数直调（不知道锁）按「还欠」处理。
  const releasePending = done && !(opts && opts.lockActive === false);
  const doneNext = releasePending
    ? "校验通过 ✓ 工作流已完成（step 7/7）。**下一步必须调用 cc_release_draft 交还草稿编辑权**（否则工坊保持只读，用户只能在预览里看、无法微调）；交还后引导用户在工坊左下角「校验导出」入口打开导出页选 JSON / PNG / CHARX，或点「★ 保存当前」落盘到 ~/.dsh/cc-library。还想打磨就直接说改哪里（你继续写会自动重新上锁）。"
    : "校验通过 ✓ 工作流已完成（step 7/7）。草稿锁已交还，用户可在工坊微调后通过左下角「校验导出」入口导出 JSON / PNG / CHARX，或点「★ 保存当前」落盘到 ~/.dsh/cc-library。还想打磨就直接说改哪里（你继续写会自动重新上锁）。";
  // 0.44.0（Issue #19）：稳定的 machine-readable 下一步 code + 1 行短指引。同一「状态签名」再次返回时，
  // workflowFor 用 nextBrief 替代长 next（完整指引仍可用 verbose:true 取到）；校验/推进规则本身不变。
  let code = "validate"; let nextBrief = "下一步：cc_validate（通过后必须 cc_release_draft 交还草稿编辑权）。";
  if(done){
    code = releasePending ? "release_draft" : "done";
    nextBrief = releasePending ? "工作流已完成：下一步必须调用 cc_release_draft 交还草稿编辑权。" : "工作流已完成（草稿锁已交还）：可导出或继续微调。";
  } else if(step === 2){ code = "patch_character"; nextBrief = "下一步：cc_patch_character（先按写卡前置确认逐项询问缺失信息；完整指引见工具说明或 verbose:true）。"; }
  else if(step === 3){ code = "patch_world"; nextBrief = "下一步：cc_patch_world（只写用户提供/授权的内容，先按前置确认逐项询问；完整指引见工具说明或 verbose:true）。"; }
  else if(step === 4){ code = "add_lorebook"; nextBrief = "下一步：cc_add_lorebook_entries（世界书结构未齐，缺项见 loreGaps；先按前置确认逐项询问；完整指引见工具说明或 verbose:true）。"; }
  else if(step === 5){ code = "patch_greetings"; nextBrief = "下一步：cc_patch_greetings（先按写卡前置确认逐项询问；完整指引见工具说明或 verbose:true）。"; }
  const state = { character: characterState, world: worldState, lore: loreState, greetings: greetingsState };
  return {
    step: done ? 7 : step,
    done,
    readyToValidate: !done && step === 6,
    // 只有「已通过校验且锁还在」才要求交还；交还之后读草稿仍是完成态，但不再催 release。
    releaseRequired: releasePending,
    // 0.43.0（Issue #25）：结构完成与共创提示拆开 —— 结构只看合计≥5 条；缺项与共创都只提示、不阻塞。
    structuralReady,
    coCreationPending,
    loreGaps,
    coCreationHint,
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
    code,                                        // 0.44.0（Issue #19）：machine-readable 下一步（patch_character / patch_world / add_lorebook / patch_greetings / validate / release_draft / done）
    nextBrief,                                   // 1 行短指引；同一状态签名重复时 workflowFor 用它替代长 next
    nextAbbreviated: false,
    next: done ? doneNext : next,
    // 0.6.0（R1/R2）：`hint` 只报**进度**，不再内嵌 `next` 全文 ——
    // 旧版 `hint = 进度 + " → " + next` 让同一句话在一份返回里出现三遍（hint 内嵌 next、message 又等于 hint）。
    // 终态（校验通过）也走同一个函数，所以 `hint` 不会再说「下一步必须 cc_validate」（那是第一轮 P0-3 的半修残留）。
    hint: progressHint(done ? 7 : step, state, worldFilled, loreCount, manualLoreCount, done, sharedLoreCount, releasePending),
  };
}
/** 带共享书口径的工作流状态：**判定完成度**一律用它（纯纯汇报卡内条数的地方才继续用 workflowStatus）。
 *  拿不到共享书（没有来源卡 / 没进组 / 该组还没建书）时，等价于只算卡内 —— 与旧行为完全一致。 */
async function workflowFor(ctx, exec, draft, opts){
  let shared = null;
  try{ shared = await sharedBookScopeFor(ctx, exec); }catch(e){ shared = null; }
  let lockActive = null;
  try{ lockActive = !!readDraftLockSync(keyFor(ctx, exec)); }catch(e){ lockActive = null; }
  const wf = workflowStatus(draft, shared, { lockActive });
  // 0.44.0（Issue #19）：默认只在「步骤/状态签名变化」时给完整 next；同一签名再次返回时换成 1 行 nextBrief
  // （code / state / loreGaps 等结构化字段一个不少）。传 opts.full=true（工具参数 verbose:true）强制给完整指引。
  // 记忆放在 draftMeta（会话槽内存态）：进程重启后的第一次调用自然给全文，不会丢门禁说明。
  try{
    const meta = draftMeta(keyFor(ctx, exec));
    const sig = JSON.stringify([wf.code, wf.done, wf.readyToValidate, wf.releaseRequired, wf.state, wf.loreGaps, wf.coCreationPending]);
    const forceFull = !!(opts && opts.full === true);
    if(forceFull || meta.guideSig !== sig){
      meta.guideSig = sig;
      return wf;
    }
    return Object.assign({}, wf, { next: wf.nextBrief, nextAbbreviated: true });
  }catch(e){ return wf; }
}
/** 一行进度摘要（**不含 next** —— 下一步是 workflow.next 的职责，别再复制一份）。 */
function progressHint(step, state, worldFilled, loreCount, manualLoreCount, done, sharedLoreCount, releasePending){
  const mark = s => s==="ok" ? "✓" : (s==="partial" ? "◐" : "✗");
  return "工作流 " + step + "/" + (done ? 7 : 6)
    + " " + mark(state.character) + "角色"
    + " " + mark(state.world) + "五维(" + worldFilled + "/5)"
    + " " + mark(state.lore) + "世界书(" + loreCount + (sharedLoreCount ? "+" + sharedLoreCount : "") + (manualLoreCount > 0 ? ",共创" + manualLoreCount : "") + ")"
    + " " + mark(state.greetings) + "问候语"
    + (done
      ? (releasePending === false ? " · 已完成，可导出/保存" : " · 已完成，可导出/保存；记得调用 cc_release_draft 交还编辑权")
      : "");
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
