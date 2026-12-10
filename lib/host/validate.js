/**
 * 宿主半的校验层（0.36.0 第 2 批，MODULARIZATION M1）：`validateStructure` / `validateCard`。
 *
 * 两层的分工是整个写盘链路的关键，别合并：
 *   · **结构校验**（`validateStructure`）= 「能不能安全写盘 / 导出」—— 只查 SPEC 与字段类型。
 *     `cc_setDraft` 是浏览器每次编辑都调的镜像写入，**不能**因为「还没写时间锚定」被拒；
 *   · **内容体检**（`validateCard`）= 结构 + canon / 钩子 / 锚点 / 世界书质量，
 *     `valid` 表示「这张卡能不能导出」，`structural.valid` 才是「能不能写草稿」。
 *
 * 0.22.0 第一次把锚点检查加进 `validateCard` 时，`cc_setDraft` 的门禁连带变严，
 * 工坊自动保存整条链路直接失败 —— 所以这两个出口必须一直分开（见 AGENTS §3.1）。
 *
 * 纯函数、零 IO：判定本身不读盘、不碰 ctx，端点（`case "validate"`）负责取卡与喂 extras。
 */
import { auditCanon, canonDigest, auditAnchors } from "../consistency.js";
import { auditOpeningHooks } from "../hooks.js";
import { auditLoreEntries, auditWorldEntryDrift } from "../group-layer.js";

/**
 * 结构校验：只查 SPEC 与字段类型（能不能安全写盘 / 导出）。
 * 与内容体检分离——写草稿的门禁只能看结构，否则创作中的草稿（还没写时间锚定）会被拒。
 */
function validateStructure(card, opts){
  const o = opts || {};
  const errors=[];
  const warnings=[];
  if(!card || typeof card!=="object") errors.push("card 必须是对象");
  else {
    if(card.spec!=="chara_card_v3") errors.push('spec 必须为 "chara_card_v3"');
    if(card.spec_version!=="3.0") warnings.push('spec_version 建议为 "3.0"');
    const d=card.data;
    if(!d || typeof d!=="object") errors.push("data 缺失");
    else {
      // 0.35.1：**空名字在「写盘级」是合法的**。
      // 「name 必填」是**导出**要求（`validate` / 保存到库仍按完整校验），不是写草稿的要求：
      // 清空草稿（`clearDraft`）、新建卡先写 description 之后才填名字，这两种状态下 name 都是空串，
      // 以前 `cc_setDraft` 会直接回 invalid-card —— 而客户端当时只认 draft-locked 一种失败，
      // 于是「界面清空了、盘上还是旧卡」，重启后那张卡就复活了（0.35.1 的用户报告）。
      const nameOk = typeof d.name === "string" && d.name.trim() !== "";
      if(!nameOk && !o.allowEmptyName) errors.push("data.name 必填");
      if(!nameOk && o.allowEmptyName) warnings.push("data.name 为空（草稿阶段允许，导出前必须填）");
      if(!Array.isArray(d.group_only_greetings)) errors.push("data.group_only_greetings 必填且为 string[]");
      if(d.tags && !Array.isArray(d.tags)) errors.push("data.tags 必须为 string[]");
      if(d.assets){
        if(!Array.isArray(d.assets)) errors.push("data.assets 必须为数组");
        else {
          const mains=d.assets.filter(a=>a.type==="icon" && a.name==="main");
          if(mains.length!==1) warnings.push("assets 中 icon/main 应恰好 1 个（缺省会自动补）");
          for(const a of d.assets){
            if(typeof a.type!=="string"||typeof a.uri!=="string"||typeof a.name!=="string"||typeof a.ext!=="string") errors.push("assets[] 元素需含 type/uri/name/ext 均为 string");
          }
        }
      }
      if(d.character_book){
        const lb=d.character_book;
        if(!Array.isArray(lb.entries)) errors.push("character_book.entries 必须为数组");
        else {
          for(let i=0;i<lb.entries.length;i++){
            const e=lb.entries[i];
            if(typeof e.content!=="string") errors.push(`entries[${i}].content 必须为 string`);
            if(typeof e.enabled!=="boolean") warnings.push(`entries[${i}].enabled 建议为 boolean`);
            if(typeof e.insertion_order!=="number") warnings.push(`entries[${i}].insertion_order 建议为 number`);
            if(typeof e.use_regex!=="boolean") warnings.push(`entries[${i}].use_regex 建议为 boolean`);
            if(typeof e.content==="string"){
              const heads=e.content.split("\n").filter(l=>l.trim().startsWith("@@"));
              for(const h of heads){
                if(!/^@@[a-z_]+(\s+.+)?$/.test(h.trim())) warnings.push(`entries[${i}] decorator 语法可疑: ${h.trim().slice(0,40)}`);
              }
            }
            if(e.use_regex && Array.isArray(e.keys)){
              for(const k of e.keys){
                try{ new RegExp(k); }catch{ warnings.push(`entries[${i}] keys 正则非法: ${k.slice(0,30)}`); }
              }
            }
          }
        }
      }
      if(d.creation_date!==undefined && typeof d.creation_date!=="number") warnings.push("creation_date 应为 number(秒)");
      if(d.modification_date!==undefined && typeof d.modification_date!=="number") warnings.push("modification_date 应为 number(秒)");
    }
  }
  return { valid: errors.length===0, errors, warnings };
}

/**
 * 完整校验 = 结构 + 内容体检。
 *
 * `valid` 表示「这张卡能不能导出」；`structural.valid` 才是「能不能写草稿」——
 * `cc_setDraft` 是浏览器每次编辑都调的镜像写入，**不能**因为「还没写时间锚定」被拒。
 * （0.22.0 第一次把锚点检查加进 validateCard 时，`cc_setDraft` 的门禁连带变严，
 *  工坊自动保存整条链路直接失败，锁定矩阵测试也崩了 —— 所以这里必须分开。）
 */
function validateCard(card, extras){
  const st = validateStructure(card);
  const errors = st.errors.slice();
  const warnings = st.warnings.slice();
  // —— 设定铁律（0.19.0）：可计算的一致性检查并入 errors/warnings ——
  // 能力边界：只查「canon 存在性 / 长度上限 / 同实体两条不同说法 / 条目是否被铁律覆盖 / 极性词可疑」，
  // **不判断语义矛盾**（「债已清了」与「年底前总要核一次账」可以并存，不是冲突）。UI 文案不许越过这条。
  // 注意：宿主这里只读——不会像 cc_validate 那样自动派生 canon 并写卡（工坊校验不该改用户的卡）；
  // 所以旧卡在这里会拿到一条 `canon-missing` warning，而不是 error。
  const cons = auditCanon(card);
  // 0.21.0：未结案钩子（开场里的「粥还热着」之类）—— 只读检查，不阻塞 valid。
  const hooks = auditOpeningHooks(card);
  if(hooks.count){
    cons.issues.push({ level: "warning", code: "unsettled-hook", message: hooks.message,
      refs: hooks.hits.map(h => h.where + "：「" + h.text + "」") });
  }
  // [DEEPSEEK-TUNING] 鱼八股体检（0.29.0）：**只在开关打开时**由调用方传进来。
  // extras.auditYubagu 是 lib/yubagu.js 的 auditYubaguCard —— 关着开关时那个模块连加载都不加载
  // （见 case "validate" 里的动态 import），所以「关掉」= 这块功能完全不存在。
  if(extras && typeof extras.auditYubagu === "function"){
    const yb = extras.auditYubagu(card);
    if(yb && Array.isArray(yb.issues)) yb.issues.forEach(function(it){ cons.issues.push(it); });
  }
  // 0.22.0：时间锚定（宿主侧补全）—— 以前只有模型调 cc_validate 才查，工坊「校验」看不到。
  // 等级与工具侧一致（error）：旧卡确实缺防漂移字段，工坊报告里会把「结构」与「内容」分开显示。
  const anchors = auditAnchors(card);
  anchors.issues.forEach(function(it){ cons.issues.push(it); });
  // 0.22.0：世界书条目质量 —— 与 cc_lint_lorebook 共用 group-layer 的 auditLoreEntries（同一把尺子），
  // 但宿主侧**降为 warning**：它影响的是运行期命中率，不影响导出的合法性；旧卡里
  // 「keys 只有维度名」很常见，不该让工坊校验一片红。工具侧保留原等级（创作期更严）。
  const bookEntries = (card && card.data && card.data.character_book && Array.isArray(card.data.character_book.entries))
    ? card.data.character_book.entries : [];
  if(bookEntries.length){
    auditLoreEntries([{ source: "card", entries: bookEntries }]).issues.forEach(function(it){
      cons.issues.push({ level: "warning", code: it.code, message: it.message, refs: it.contentKeys || [] });
    });
    // 0.29.5（Issue #7）：五维与对应 auto 条目正文漂移 —— 与预设半 cc_validate / cc_lint_lorebook
    // 共用同一份判定（lib/group-layer.js）。宿主侧同样是 warning：不影响导出合法性，但会导致
    // 「改了条目、工坊五维面板不跟着变」这类看起来像「改了没生效」的现象。
    auditWorldEntryDrift(card).issues.forEach(function(it){
      cons.issues.push({ level: "warning", code: it.code, message: it.message, refs: it.entries || [] });
    });
  }
  cons.issues.forEach(function(it){
    if(it.level === "error") errors.push(it.message);
    else warnings.push(it.message);
  });
  const errorCount = cons.issues.filter(i => i.level === "error").length;
  return { valid: errors.length===0, errors, warnings,
    // 写盘门禁只看结构（见 validateCard 顶部注释）
    // 0.23.1：结构类 warning 也单独回给客户端 —— 体检报告要把「结构」与「内容体检」分成两组，
    // 混在 warnings 字符串里就分不出来了（errors/warnings 仍原样保留，导出弹层与旧调用方不受影响）。
    structural: { valid: st.valid, errors: st.errors, warnings: st.warnings },
    consistency: { issues: cons.issues, errorCount, canonCount: cons.canonCount, canonSource: cons.source },
    canon: canonDigest(card) };
}

export { validateStructure, validateCard };
