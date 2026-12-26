/**
 * 宿主半 · 世界书「试一句」与常驻 / 最坏情况指标（0.47.0 / Issue #27）。
 *
 * 纯计算、不读写草稿：客户端把当前草稿条目与当前组共享书条目（只含必要字段）传来，
 * 统一复用 lib/group-layer.js 的 lorebookTokens / lorebookMetrics / worstCaseTrigger /
 * auditLoreEntries / auditGenericKeys —— token 估算与触发规则只维护这一份，客户端不复制第二份。
 * 挂到 lib/host/dispatch.js 的 ENDPOINTS（对象展开），避免把 dispatch.js 撑过行数预算。
 */
import { ok, fail } from "./shared.js";
import { estimateTokens, lorebookMetrics, worstCaseTrigger, auditLoreEntries, auditGenericKeys } from "../group-layer.js";

const MAX_ENTRIES = 200;

function safeText(v, max){ return String(v == null ? "" : v).slice(0, max); }
function safeEntry(raw){
  const e = raw && typeof raw === "object" ? raw : {};
  const keys = Array.isArray(e.keys) ? e.keys
    .filter(k => typeof k === "string" && k.trim())
    .slice(0, 40)
    .map(k => k.slice(0, 100)) : [];
  const out = {
    name: safeText(e.name, 120), content: safeText(e.content, 20000), keys,
    constant: e.constant === true, enabled: e.enabled !== false, use_regex: e.use_regex === true,
  };
  if(e.id != null) out.id = safeText(e.id, 80);
  return out;
}
/** undefined / null → []；非数组 → null（调用方回 invalid-args）。 */
function safeEntries(list){
  if(list === undefined || list === null) return [];
  if(!Array.isArray(list)) return null;
  return list.slice(0, MAX_ENTRIES).map(safeEntry);
}
const percentOf = (n, budget) => (budget > 0 ? Math.round((n / budget) * 100) : 0);
const nearOf = (n, budget) => budget > 0 && n <= budget && n / budget >= 0.85;

const loreEndpoints = {
  "cc_lorePreview": async (ctx, args, signal) => {
    const a = args && typeof args === "object" ? args : {};
    const text = typeof a.text === "string" ? a.text.trim().slice(0, 2000) : "";
    if(!text) return fail("empty-text", "text 必填：给一句要测试的对话");
    const cardEntries = safeEntries(a.cardEntries);
    const sharedEntries = safeEntries(a.sharedEntries);
    if(!cardEntries || !sharedEntries) return fail("invalid-args", "cardEntries / sharedEntries 必须是数组");
    const budget = Math.max(0, Math.floor(Number(a.tokenBudget) || 0));

    // 只有启用中的条目会注入 / 触发；停用条目不进命中、不计常驻与最坏情况。
    const eCard = cardEntries.filter(e => e.enabled !== false);
    const eShared = sharedEntries.filter(e => e.enabled !== false);
    const pool = eCard.map((e, index) => ({ e, source: "card", index }))
      .concat(eShared.map((e, index) => ({ e, source: "shared", index })));
    const metrics = lorebookMetrics(eCard, eShared);

    const lower = text.toLowerCase();
    const hits = pool.filter(({ e }) => {
      if(e.constant) return true;
      return e.keys.some(k => {
        if(e.use_regex){ try{ return new RegExp(k, "i").test(text); }catch(err){ return false; } }
        return lower.indexOf(k.toLowerCase()) >= 0;
      });
    });
    const hitRows = hits.map(h => ({
      id: h.e.id == null ? null : String(h.e.id), name: h.e.name, source: h.source, index: h.index,
      constant: h.e.constant, keys: h.e.keys, tokens: estimateTokens(h.e.content),
    }));
    const sumTokens = (list) => list.reduce((n, h) => n + h.tokens, 0);
    const tokens = sumTokens(hitRows);
    const cardTokens = sumTokens(hitRows.filter(h => h.source === "card"));
    const sharedTokens = sumTokens(hitRows.filter(h => h.source === "shared"));

    const constRows = pool.filter(p => p.e.constant)
      .map(p => ({ name: p.e.name, source: p.source, tokens: estimateTokens(p.e.content) }))
      .sort((x, y) => y.tokens - x.tokens);
    const constantTokens = sumTokens(constRows);
    const wc = worstCaseTrigger(eCard.concat(eShared));
    const generic = auditGenericKeys([{ source: "card", entries: cardEntries }, { source: "shared", entries: sharedEntries }]);
    const audit = auditLoreEntries([{ source: "card", entries: cardEntries }, { source: "shared", entries: sharedEntries }]);
    const noKeys = audit.issues.filter(i => i.code === "no-keys")[0];

    return ok({
      text,
      hits: hitRows,
      hitCount: hitRows.length,
      tokens, cardTokens, sharedTokens,
      budget, pct: percentOf(tokens, budget),
      overBudget: budget > 0 && tokens > budget,
      nearBudget: nearOf(tokens, budget),
      missedCount: pool.length - hitRows.length,
      constant: {
        count: constRows.length, tokens: constantTokens, pct: percentOf(constantTokens, budget),
        overBudget: budget > 0 && constantTokens > budget, entries: constRows,
      },
      worst: {
        tokens: wc.tokens, pct: percentOf(wc.tokens, budget),
        overBudget: budget > 0 && wc.tokens > budget, nearBudget: nearOf(wc.tokens, budget), entries: wc.entries,
      },
      risks: generic.map(g => ({ entry: g.entries[0], source: g.source, keys: g.genericKeys })),
      dead: noKeys ? noKeys.entries : [],
      lorebookTokens: metrics.total.tokens,
      tokenSplit: { card: metrics.card.tokens, shared: metrics.shared.tokens, total: metrics.total.tokens },
      disabledCount: (cardEntries.length - eCard.length) + (sharedEntries.length - eShared.length),
    });
  },
};

export { loreEndpoints };
