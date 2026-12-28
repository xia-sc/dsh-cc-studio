/**
 * GitHub Issue #27 回归测试（0.47.0）：世界书页「试一句」+ 常驻 token 可视化 + 修改触发词自动复测 diff。
 *
 * 覆盖两层：
 *   ① 宿主端点 cc_lorePreview（真实 lib/index.js + lib/host/lore-preview.js）：
 *      复用 lib/group-layer.js 的 token / worstCaseTrigger / auditGenericKeys / auditLoreEntries 口径；
 *      命中（常驻 + 按 key / use_regex）、共享书计入、停用条目排除、预算 over/near/ok、
 *      泛词风险、无 keys 死条目、空文本与非法入参、只读不写盘。
 *   ② 真实客户端 store + Workshop 假 React 渲染：
 *      进入世界书页自动跑一次试一句；结果/常驻/最坏情况/风险/条目编辑 UI 渲染；
 *      删触发词 / 加实体词 / 停用条目后自动重调 cc_lorePreview 并更新命中与 diff。
 *
 * 运行：node tests/issue-27.test.mjs   （全绿退出码 0）
 */
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-27-'));
process.env.DSH_HOME = tmpHome; process.env.HOME = tmpHome; process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const host = await import('../lib/index.js');
const { estimateTokens } = await import('../lib/group-layer.js');
const { loreEndpoints } = await import('../lib/host/lore-preview.js');
const { check, finish, loadClient, installClientRpc, readRepo } = await import('./harness.mjs');

let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => {}; } } },
});
async function rpc(endpoint, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'i27-' + endpoint, method: endpoint, payload: { args: args || {} } }),
  }));
  return (await res.json()).result;
}

// ———————————————— ① 宿主端点 ————————————————
const CARD_ENTRIES = [
  { id: 1, name: '常驻甲', content: '恒常规则说明一段。'.repeat(8), constant: true, enabled: true, keys: [] },
  { id: 2, name: '常驻乙', content: '停用常驻不应计入。'.repeat(8), constant: true, enabled: false, keys: [] },
  { id: 3, name: '年表', content: '年表正文内容，讲述旧港的历史。'.repeat(8), constant: false, enabled: true, keys: ['年表', '旧港'] },
  { id: 4, name: '守卫', content: '守卫在正则命中时触发。'.repeat(7), constant: false, enabled: true, keys: ['守卫'], use_regex: true },
  { id: 5, name: '空条目', content: '没有触发词。', constant: false, enabled: true, keys: [] },
  { id: 6, name: '停用条目', content: '停用不应命中。'.repeat(6), constant: false, enabled: false, keys: ['旧港'] },
  { id: 7, name: '坏正则', content: '坏正则应被忽略。', constant: false, enabled: true, keys: ['(未闭合'], use_regex: true },
];
const SHARED_ENTRIES = [
  { id: 's1', name: '共享常驻', content: '共享常驻内容。'.repeat(8), constant: true, enabled: true, keys: [] },
  { id: 's2', name: '潮汐历', content: '潮汐历正文，讲述潮汐。'.repeat(6), constant: false, enabled: true, keys: ['潮汐'] },
];
const all = CARD_ENTRIES.concat(SHARED_ENTRIES);
const tok = (e) => estimateTokens(e.content);
const HIT_NAMES = ['常驻甲', '共享常驻', '年表', '潮汐历'];
const HIT_TOKENS = all.filter((e) => HIT_NAMES.includes(e.name)).reduce((n, e) => n + tok(e), 0);
const CONST_TOKENS = all.filter((e) => e.name === '常驻甲' || e.name === '共享常驻').reduce((n, e) => n + tok(e), 0);
const WORST_TOKENS = all.filter((e) => e.enabled !== false && (e.constant || (e.keys || []).length > 0)).reduce((n, e) => n + tok(e), 0);

const dataDirs = () => readdirSync(tmpHome, { recursive: true }).map(String).filter((p) => !p.startsWith('cc-logs')).join('|');
const dirBefore = dataDirs();
const r1 = await rpc('cc_lorePreview', { text: '旧港的潮汐要涨了，年表上也这么写。', cardEntries: CARD_ENTRIES, sharedEntries: SHARED_ENTRIES, tokenBudget: 300 });
check('①a cc_lorePreview 成功：命中 4 条（2 常驻 + 年表 + 潮汐历），共享书条目一并计入；停用条目/空 keys/坏正则不命中',
  r1.ok === true && r1.value.hitCount === 4 && r1.value.hits.map((h) => h.name).sort().join(',') === ['年表', '常驻甲', '潮汐历', '共享常驻'].sort().join(',')
    && r1.value.hits.filter((h) => h.constant).length === 2 && r1.value.hits.some((h) => h.source === 'shared' && h.name === '潮汐历')
    && !r1.value.hits.some((h) => h.name === '常驻乙' || h.name === '停用条目' || h.name === '空条目' || h.name === '坏正则'),
  JSON.stringify({ ok: r1.ok, hits: r1.ok ? r1.value.hits.map((h) => h.name) : r1.error }));
check('①b 命中 token 与逐条 tokens 相加一致（与 group-layer 的 estimateTokens 同口径），且区分 card / shared',
  r1.ok && r1.value.tokens === HIT_TOKENS
    && r1.value.hits.reduce((n, h) => n + h.tokens, 0) === HIT_TOKENS
    && r1.value.cardTokens === all.filter((e) => e.name === '常驻甲' || e.name === '年表').reduce((n, e) => n + tok(e), 0)
    && r1.value.sharedTokens === all.filter((e) => e.name === '共享常驻' || e.name === '潮汐历').reduce((n, e) => n + tok(e), 0)
    && r1.value.tokenSplit.total === all.filter((e) => e.enabled !== false).reduce((n, e) => n + tok(e), 0),
  JSON.stringify(r1.ok ? { tokens: r1.value.tokens, split: r1.value.tokenSplit } : r1.error));
check('①c 常驻成本来源：只算启用中的 constant，按 token 降序（2 条，合计与 worstCase 的 constantTokens 一致）',
  r1.ok && r1.value.constant.count === 2 && r1.value.constant.tokens === CONST_TOKENS
    && r1.value.constant.entries.length === 2 && r1.value.constant.entries[0].tokens >= r1.value.constant.entries[1].tokens
    && !r1.value.constant.entries.some((e) => e.name === '常驻乙'),
  JSON.stringify(r1.ok ? r1.value.constant : r1.error));
check('①d 最坏情况 = 全部启用且可触发（有非空 key）+ 常驻（空 keys 死条目与停用条目不计）；超预算 300 时 overBudget=true、nearBudget=false',
  r1.ok && r1.value.worst.tokens === WORST_TOKENS && r1.value.budget === 300
    && r1.value.overBudget === (HIT_TOKENS > 300) && r1.value.nearBudget === (HIT_TOKENS <= 300 && HIT_TOKENS / 300 >= 0.85)
    && r1.value.pct === Math.round(HIT_TOKENS / 300 * 100),
  JSON.stringify(r1.ok ? { hit: HIT_TOKENS, worst: r1.value.worst, expectedWorst: WORST_TOKENS, over: r1.value.overBudget, near: r1.value.nearBudget } : r1.error));
check('①e 泛词风险点名「年表」与具体泛词（年表），死条目点名「空条目」（停用条目不报）；其余字段齐全（missedCount / disabledCount / risks / dead）',
  r1.ok && r1.value.risks.some((r) => r.entry === '年表' && r.source === 'card' && r.keys.includes('年表'))
    && r1.value.dead.length === 1 && r1.value.dead[0] === '空条目'
    && !r1.value.risks.some((r) => r.entry === '空条目') && r1.value.missedCount === 3 && r1.value.disabledCount === 2,
  JSON.stringify(r1.ok ? { risks: r1.value.risks, dead: r1.value.dead, missed: r1.value.missedCount, disabled: r1.value.disabledCount } : r1.error));
check('①f 预算阈值：预算 = 命中 token → 不超但 near=true；预算 = 命中 token + 50 → 富余 ok；预算 = 命中 token - 50 → over=true',
  (await rpc('cc_lorePreview', { text: '旧港的潮汐要涨了，年表上也这么写。', cardEntries: CARD_ENTRIES, sharedEntries: SHARED_ENTRIES, tokenBudget: HIT_TOKENS })).value.nearBudget === true
    && (await rpc('cc_lorePreview', { text: '旧港的潮汐要涨了，年表上也这么写。', cardEntries: CARD_ENTRIES, sharedEntries: SHARED_ENTRIES, tokenBudget: HIT_TOKENS })).value.overBudget === false
    && (await rpc('cc_lorePreview', { text: '旧港的潮汐要涨了，年表上也这么写。', cardEntries: CARD_ENTRIES, sharedEntries: SHARED_ENTRIES, tokenBudget: HIT_TOKENS * 2 })).value.nearBudget === false
    && (await rpc('cc_lorePreview', { text: '旧港的潮汐要涨了，年表上也这么写。', cardEntries: CARD_ENTRIES, sharedEntries: SHARED_ENTRIES, tokenBudget: HIT_TOKENS - 50 })).value.overBudget === true);
check('①g 空文本 / 非法入参：分别回 empty-text / invalid-args 失败帧，不抛错',
  (await rpc('cc_lorePreview', { text: '   ', cardEntries: [], sharedEntries: [] })).error.details.code === 'empty-text'
    && (await rpc('cc_lorePreview', { text: 'x', cardEntries: 'oops', sharedEntries: [] })).error.details.code === 'invalid-args');
check('①h 端点纯只读：不向 DSH_HOME 写任何数据文件/目录（cc-logs 由宿主 RPC 日志写入，不在其列）',
  dataDirs() === dirBefore, dataDirs().slice(0, 160));

// ———————————————— ② 真实客户端 store + UI ————————————————
const CLIENT_CARD = [
  { id: 'c-iron', name: '设定铁律', content: '铁律正文内容，不可违背。'.repeat(8), constant: true, enabled: true, keys: [], insertion_order: 0 },
  { id: 'c-duty', name: '日常', content: '日常正文，港口生活的节奏。'.repeat(6), constant: false, enabled: true, keys: ['日常', '值班'], insertion_order: 1 },
  { id: 'c-timeline', name: '年表', content: '年表正文，旧港的历史。'.repeat(6), constant: false, enabled: true, keys: ['年表'], insertion_order: 2 },
  { id: 'c-dead', name: '空条目', content: '没有触发词。', constant: false, enabled: true, keys: [], insertion_order: 3 },
];
const CLIENT_SHARED = [
  { id: 's-const', name: '共享常驻', content: '共享常驻内容。'.repeat(6), constant: true, enabled: true, keys: [], insertion_order: 0 },
  { id: 's-tide', name: '潮汐历', content: '潮汐历正文，讲潮汐。'.repeat(5), constant: false, enabled: true, keys: ['潮汐'], insertion_order: 1 },
];
const DRAFT = {
  spec: 'chara_card_v3', spec_version: '3.0',
  data: { name: '测试卡', description: '', personality: '', scenario: '', first_mes: '', alternate_greetings: [],
    group_only_greetings: [], mes_example: '', system_prompt: '', post_history_instructions: '', tags: [], creator: '', character_version: '',
    character_book: { name: '测试书', description: '', scan_depth: 4, token_budget: 480, recursive_scanning: false, extensions: {}, entries: CLIENT_CARD }, extensions: {} },
};
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = function () { return 1; };
globalThis.clearTimeout = function () {};
globalThis.setInterval = function () { return 1; };
globalThis.clearInterval = function () {};
const storage = new Map();
globalThis.localStorage = { getItem(k) { return storage.has(k) ? storage.get(k) : null; }, setItem(k, v) { storage.set(k, String(v)); }, removeItem(k) { storage.delete(k); } };
const { registration, React, effectQueue, hooks, storage: clientStorage } = loadClient();
// loadClient 覆盖了 setTimeout；重新固定为不执行的队列，避免自动推送/轮询干扰。
globalThis.setTimeout = function () { return 1; };
const registered = {};
const fakeCtx = {
  effect(fn) { try { fn(); } catch (e) { console.log('FAIL  effect 抛错: ' + e.message); } return () => {}; },
  locale: { register() { return () => {}; }, bind() { return (k) => k; } },
  slots: { inject(name, cb) { cb(); return () => {}; }, register(opts, comp) { registered[opts.name] = { opts, comp }; return () => {}; } },
};
const calls = installClientRpc((endpoint, payload) => {
  const args = payload && payload.args ? payload.args : {};
  if (endpoint === 'cc_lorePreview') return Promise.resolve(loreEndpoints.cc_lorePreview(null, args));
  if (endpoint === 'cc_getBook') return Promise.resolve({ ok: true, value: { exists: true, groupId: 'g27', book: { spec: 'lorebook_v3', data: { name: '共享书', entries: CLIENT_SHARED, token_budget: 480 } }, rev: 1, tokens: 10, scan: null } });
  if (endpoint === 'cc_getGroup') return Promise.resolve({ ok: true, value: { group: { id: 'g27', name: '组', nodes: [], edges: [] }, members: [], rev: 1 } });
  if (endpoint === 'cc_listGroups') return Promise.resolve({ ok: true, value: { groups: [{ id: 'g27', name: '组', memberCount: 0, nodeCount: 0, edgeCount: 0, hasBook: true, bookEntries: 2 }] } });
  if (endpoint === 'cc_listLibrary') return Promise.resolve({ ok: true, value: { entries: [] } });
  if (endpoint === 'cc_listDeletedLibrary') return Promise.resolve({ ok: true, value: { snapshots: [] } });
  if (endpoint === 'cc_listTargets') return Promise.resolve({ ok: true, value: { defaultTarget: 'ccv3', targets: [] } });
  if (endpoint === 'cc_setDraft' || endpoint === 'cc_setOrigin') return Promise.resolve({ ok: true, value: {} });
  return Promise.resolve({ ok: false, error: { code: 'internal', message: 'no handler' } });
});
const mod = registration.factory((id) => { if (id === 'react') return React; throw new Error('unexpected require: ' + id); });
await mod.apply(fakeCtx);
const overlay = registered['shell.overlay'];
const store = registered['conversation.input.dock'].opts.inject('warmup').store;
const t = (k) => k;
const tick = async () => { await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)); };
function render() { hooks.idx = 0; effectQueue.length = 0; const tree = overlay.comp({ store, t }); const effects = effectQueue.slice(); effectQueue.length = 0; return { tree, effects }; }
function run(effects) { effects.forEach((fn) => { try { fn(); } catch (e) { console.log('FAIL  effect 抛错: ' + e.message); } }); }
function redraw() { return render().tree; }
function flatten(node, out) {
  out = out || [];
  if (Array.isArray(node)) { node.forEach((n) => flatten(n, out)); return out; }
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  (node.children || []).forEach((c) => flatten(c, out));
  return out;
}

store.setSessionId('sess-27');
store.setDraftFromHost(DRAFT, { rev: 2 });
store.setCurrentGroupId('g27');
await tick();
function simInputOf(tr) {
  return flatten(tr).filter((n) => n.type === 'input' && n.props && n.props.placeholder === 'workshop.lore.simPlaceholder')[0];
}
store.setPanel(true);
store.setCur(2);
run(render().effects);
await tick(); await tick();
let tree0 = redraw();
const inp0 = simInputOf(tree0);
check('②a 打开世界书页且试一句为空：不自动用示例句试跑；输入框初始为空；示例句子行已移除',
  calls.filter((c) => c.endpoint === 'cc_lorePreview').length === 0
    && !!inp0 && inp0.props.value === ''
    && !flatten(tree0).some((n) => n.children && n.children[0] === 'workshop.lore.sampleRow')
    && !flatten(tree0).some((n) => n.type === 'button' && typeof n.children[0] === 'string' && n.children[0].includes('值班到几点')),
  JSON.stringify({ calls: calls.filter((c) => c.endpoint === 'cc_lorePreview').length, value: inp0 && inp0.props.value }));
inp0.props.onChange({ target: { value: '今天值班到几点？' } });
const inp1 = simInputOf(redraw());
inp1.props.onChange({ target: { value: '' } });
const inp2 = simInputOf(redraw());
check('②a2 输入框删到最后一个字后保持为空字符串（不回退成默认例句）',
  inp1 && inp1.props.value === '今天值班到几点？' && inp2 && inp2.props.value === '',
  JSON.stringify({ typed: inp1 && inp1.props.value, cleared: inp2 && inp2.props.value }));
// 关闭 → 带着已有测试句重开：effect 在 scope 变化时自动调用 cc_lorePreview
store.setPanel(false);
run(render().effects);
store.setLoreText('今天值班到几点？');
store.setPanel(true);
run(render().effects);
await tick(); await tick();
const loreCallsAtOpen = calls.filter((c) => c.endpoint === 'cc_lorePreview');
check('②a3 关闭后带着已有测试句重开世界书页（cur=2）自动调用 cc_lorePreview：带草稿条目、当前组共享书条目、token_budget 与测试句',
  loreCallsAtOpen.length >= 1 && loreCallsAtOpen[0].payload.args.text === '今天值班到几点？'
    && Array.isArray(loreCallsAtOpen[0].payload.args.cardEntries) && loreCallsAtOpen[0].payload.args.cardEntries.length === 4
    && Array.isArray(loreCallsAtOpen[0].payload.args.sharedEntries) && loreCallsAtOpen[0].payload.args.sharedEntries.length === 2
    && loreCallsAtOpen[0].payload.args.tokenBudget === 480,
  loreCallsAtOpen.length ? JSON.stringify({ text: loreCallsAtOpen[0].payload.args.text, card: loreCallsAtOpen[0].payload.args.cardEntries.length, shared: loreCallsAtOpen[0].payload.args.sharedEntries.length, budget: loreCallsAtOpen[0].payload.args.tokenBudget }) : 'no call');

await store.runLorePreview('今天值班到几点？');
await tick(); await tick();
let snap = store.getSnapshot();
check('②b 试一句「今天值班到几点？」：命中常驻 2 条 + 日常 1 条 = 3 条；共享书常驻已计入；与上次自动模拟有 diff',
  !!snap.loreResult && snap.loreResult.hitCount === 3
    && snap.loreResult.hits.some((h) => h.name === '日常' && !h.constant)
    && snap.loreResult.hits.filter((h) => h.constant).length === 2
    && snap.loreResult.hits.some((h) => h.name === '共享常驻' && h.source === 'shared')
    && !!snap.loreDiff && snap.loreDiff.prevCount !== undefined,
  JSON.stringify(snap.loreResult ? { hits: snap.loreResult.hits.map((h) => h.name), diff: snap.loreDiff } : snap.loreError));

let tree = redraw();
const flat = flatten(tree);
const entryRows = flat.filter((n) => n.props && n.props['data-cc-entry-id'] !== undefined);
const liveRegions = flat.filter((n) => n.props && n.props['aria-live'] === 'polite');
check('②c 世界书面板渲染：指标/常驻/试一句/条目（4 条真实条目）齐全；试一句结果区 aria-live=polite；泛词与死条目风险提示出现',
  entryRows.length === 4 && flat.some((n) => n.children && n.children[0] === 'workshop.lore.costTitle')
    && flat.some((n) => n.children && n.children[0] === 'workshop.lore.entriesTitle' + ' · ' || (n.children && String(n.children[0]).indexOf('workshop.lore.entriesTitle') === 0))
    && liveRegions.length >= 1
    && flat.some((n) => n.children && String(n.children[0]).indexOf('workshop.lore.risksTitle') === 0)
    && flat.some((n) => n.children && String(n.children[0]).indexOf('workshop.lore.deadTitle') === 0)
    && flat.some((n) => n.children && String(n.children[0]).indexOf('workshop.lore.simSummary') === 0),
  JSON.stringify({ rows: entryRows.length, live: liveRegions.length, texts: flat.filter((n) => n.children && typeof n.children[0] === 'string' && n.children[0].indexOf('workshop.lore.') === 0).map((n) => n.children[0]).slice(0, 12) }));

// —— 删掉「日常」的「值班」触发词 → 自动重测 + diff 显示 − 日常 ——
const dutyRow = entryRows.filter((n) => n.props['data-cc-entry-id'] === 'c-duty')[0];
const removeBtns = flatten(dutyRow).filter((n) => n.type === 'button' && n.props && n.props['aria-label'] === 'workshop.lore.removeKeyAria');
const beforeCalls = calls.filter((c) => c.endpoint === 'cc_lorePreview').length;
removeBtns[1].props.onClick({});
await tick(); await tick();
snap = store.getSnapshot();
const lastPayload = calls.filter((c) => c.endpoint === 'cc_lorePreview').slice(-1)[0].payload.args;
const dutySent = lastPayload.cardEntries.filter((e) => e.id === 'c-duty')[0];
tree = redraw();
check('②d 删掉「值班」触发词：自动重调 cc_lorePreview（带新 keys），命中 3→2 条，diff.removed 含「日常」，UI 显示 − 日常 与 diff 文案',
  calls.filter((c) => c.endpoint === 'cc_lorePreview').length === beforeCalls + 1
    && dutySent && dutySent.keys.join(',') === '日常'
    && snap.loreResult.hitCount === 2 && snap.loreDiff && snap.loreDiff.removed.map((x) => x.name).includes('日常')
    && flatten(tree).some((n) => n.children && n.children[0] === '− 日常')
    && flatten(tree).some((n) => n.children && n.children[0] === 'workshop.lore.diffLine'),
  JSON.stringify({ keys: dutySent && dutySent.keys, hits: snap.loreResult && snap.loreResult.hitCount, diff: snap.loreDiff }));

// —— 给「年表」加实体词「灯塔」→ 自动重测；再试一句包含「灯塔」 → 命中年表 ——
tree = redraw();
const timelineRow = flatten(tree).filter((n) => n.props && n.props['data-cc-entry-id'] === 'c-timeline')[0];
const addInput = flatten(timelineRow).filter((n) => n.type === 'input' && n.props && n.props['aria-label'] === 'workshop.lore.addKeyAria')[0];
const fakeInput = { value: '灯塔', preventDefault() {} };
addInput.props.onKeyDown({ key: 'Enter', target: fakeInput, preventDefault() {} });
await tick(); await tick();
snap = store.getSnapshot();
const timelineSent = calls.filter((c) => c.endpoint === 'cc_lorePreview').slice(-1)[0].payload.args.cardEntries.filter((e) => e.id === 'c-timeline')[0];
check('②e 给「年表」添加实体词「灯塔」：草稿 keys 更新并自动重测（输入框清空）；未改句子时命中最多为常驻 2 条',
  timelineSent && timelineSent.keys.join(',') === '年表,灯塔' && fakeInput.value === ''
    && snap.loreResult.hitCount === 2,
  JSON.stringify({ keys: timelineSent && timelineSent.keys, value: fakeInput.value, hits: snap.loreResult && snap.loreResult.hitCount }));

await store.runLorePreview('灯塔在哪里？');
await tick(); await tick();
snap = store.getSnapshot();
check('②f 试一句「灯塔在哪里？」：命中常驻 2 条 + 年表 1 条（新加实体词生效）；与上一次 2 条相比 diff.added 含「年表」',
  snap.loreResult.hitCount === 3 && snap.loreResult.hits.some((h) => h.name === '年表' && h.source === 'card')
    && snap.loreDiff && snap.loreDiff.added.map((x) => x.name).includes('年表'),
  JSON.stringify({ hits: snap.loreResult.hits.map((h) => h.name), diff: snap.loreDiff }));

// —— 停用常驻「设定铁律」→ 自动重测；constant 只剩 1 条（共享常驻） ——
tree = redraw();
const ironRow = flatten(tree).filter((n) => n.props && n.props['data-cc-entry-id'] === 'c-iron')[0];
const checkbox = flatten(ironRow).filter((n) => n.type === 'input' && n.props && n.props.type === 'checkbox')[0];
checkbox.props.onChange({ target: { checked: false } });
await tick(); await tick();
snap = store.getSnapshot();
const ironSent = calls.filter((c) => c.endpoint === 'cc_lorePreview').slice(-1)[0].payload.args.cardEntries.filter((e) => e.id === 'c-iron')[0];
check('②g 停用常驻「设定铁律」：自动重测；constant.count 降为 1（共享常驻），命中降为 2 条（共享常驻 + 年表）',
  ironSent && ironSent.enabled === false && snap.loreResult.constant.count === 1
    && snap.loreResult.hitCount === 2 && snap.loreResult.hits.map((h) => h.name).sort().join(',') === '共享常驻,年表'.split(',').sort().join(','),
  JSON.stringify({ enabled: ironSent && ironSent.enabled, constCount: snap.loreResult.constant.count, hits: snap.loreResult.hits.map((h) => h.name) }));

// —— 空文本：不调 RPC，给出提示；随后恢复规范请求 ——
const callsBeforeEmpty = calls.filter((c) => c.endpoint === 'cc_lorePreview').length;
const emptyRes = await store.runLorePreview('   ');
check('②h 空测试句不调用宿主，loreError 给出「请先输入一句要测试的话」提示',
  emptyRes === false && calls.filter((c) => c.endpoint === 'cc_lorePreview').length === callsBeforeEmpty
    && store.getSnapshot().loreError === 'workshop.lore.needText',
  String(store.getSnapshot().loreError));

const finalClient = readRepo('lib/client.js');
check('②j 真机走查回归：worstNear 用 {pct}、共享书计数走词表、自动试一句用 scope ref + resetDiff、输入框值不再 || 默认例句且示例行已移除',
  finalClient.includes('t("workshop.lore.worstNear",{pct:String(lore.worst.pct)})')
    && !finalClient.includes('t("workshop.lore.worstNear",{n:String(lore.worst.pct)})')
    && finalClient.includes('t("workshop.lore.sharedCount"') && !/String\(bookEntries\.length\) \+ " shared"/.test(finalClient)
    && finalClient.includes('var loreScopeRef = React.useRef("")')
    && finalClient.includes('store.runLorePreview(s.loreText, true)')
    && finalClient.includes('if(!s.loreText){ try{ store.clearLoreResult(); }catch(e){} return; }')
    && finalClient.includes('var text = s.loreText || ""') && finalClient.includes('clearLoreResult:clearLoreResult')
    && !finalClient.includes('workshop.lore.sampleRow') && !finalClient.includes('workshop.lore.sample1')
    && /\}, \[s\.panelOpen, s\.cur, s\.currentLibraryId, s\.currentSessionId\]\);/.test(finalClient),
  '');
// —— 主题跟随 DSH（0.48.0）与重建产物同步 ——
store.setTheme('dark');
const darkState = store.getSnapshot().theme;
store.setTheme('light');
check('②i 主题跟随 DSH：setTheme 按宿主解析结果切换、不写本地偏好，store 不再暴露 toggleTheme',
  darkState === 'dark' && store.getSnapshot().theme === 'light'
    && !clientStorage.has('dsh-cc-studio-theme')
    && typeof store.toggleTheme === 'undefined');

rmSync(tmpHome, { recursive: true, force: true });
globalThis.setTimeout = realSetTimeout;
finish();
