/**
 * 五维单一存储 · 第 2 步「停写 + 保存自愈」（0.31.0）。
 *
 * 第 1 步（0.30.0）把**读**收成一条（有承载条目就取条目正文），第 2 步让**写**也只剩一份：
 * 两份逐字一致时，保存（工具的 setDraft / 宿主的 cc_setDraft / cc_saveToLibrary）会把
 * `extensions.cc_world` 里那一维摘掉；不一致时**不动**（留给 world-entry-drift 报）。
 *
 * 这个文件钉住六件事：
 *   ① pruneWorldMirror 的三态（一致删 / 不一致留 / 无条目留）；
 *   ② cc_patch_world 生成条目后 cc_world 不再存那一维，但派生读值仍是全量；
 *   ③ skip 场景（autoLorebook:false）正文必须留在 cc_world —— 否则内容就丢了；
 *   ④ 二次重建不能因为 cc_world 只剩部分维度而把其余维的条目删掉（本版实测踩过）；
 *   ⑤ 删 auto 条目时正文退回 cc_world（转移，不是丢弃）；
 *   ⑥ 宿主 cc_setDraft 保存时同样自愈，且不一致的维度不猜。
 *
 * 运行：node tests/world-single-source-step2.test.mjs
 * 隔离：DSH_HOME / HOME / USERPROFILE 全部指向临时目录（见 AGENTS.md）。
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-world-step2-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const agent = await import('../lib/agent.js');
const host = await import('../lib/index.js');
const gl = await import('../lib/group-layer.js');

import { check, finish } from './harness.mjs';

const { worldOfData, pruneWorldMirror } = gl;

// —— 工具半脚手架 ——
const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(def) { tools.set(def.name, def); } } });
const exec = { agent: { session: { id: 'session-step2' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);
const draftOf = async () => (await call('cc_get_card')).draft;

// —— 宿主半脚手架（真实 dispatch）——
let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => { route = null; }; } } },
});
async function hostCall(method, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 's2-' + method, method, payload: { args: args || {} } }),
  }));
  return (JSON.parse(await res.text())).result;
}
const HSID = { sessionId: 'step2-host' };

// ————————————————————————————————————————————————————————————
// ① pruneWorldMirror 的三态（纯函数）
// ————————————————————————————————————————————————————————————
{
  const card = (world, entries) => ({
    data: {
      extensions: world === undefined ? {} : { cc_world: world },
      character_book: { entries: entries || [] },
    },
  });
  const entry = (dim, body) => ({
    id: 1, name: dim, keys: [], constant: false, enabled: true, content: '@@depth 4\n' + body,
    extensions: { cc_auto: true, cc_world_ref: dim },
  });

  const same = card({ timeline: '甲', geo: '乙' }, [entry('timeline', '甲')]);
  const r1 = pruneWorldMirror(same.data);
  check('①a 两份一致 → 删掉 cc_world 里那一维，另一维（没有条目）保留',
    r1.removed.indexOf('timeline') >= 0 && r1.kept.indexOf('geo') >= 0
    && same.data.extensions.cc_world.timeline === undefined
    && same.data.extensions.cc_world.geo === '乙',
    JSON.stringify(r1));

  const drift = card({ timeline: '旧正文' }, [entry('timeline', '新正文')]);
  const r2 = pruneWorldMirror(drift.data);
  check('①b 两份不一致 → 不动（不猜谁对），记进 drifted',
    r2.drifted.indexOf('timeline') >= 0 && drift.data.extensions.cc_world.timeline === '旧正文',
    JSON.stringify({ r: r2, kept: drift.data.extensions.cc_world.timeline }));

  const skip = card({ geo: '只存在五维里' }, []);
  const r3 = pruneWorldMirror(skip.data);
  check('①c 没有承载条目 → 保留（autoLorebook:false / 共享书覆盖时它是唯一存储）',
    r3.kept.indexOf('geo') >= 0 && skip.data.extensions.cc_world.geo === '只存在五维里',
    JSON.stringify(r3));

  const pad = card({ timeline: ' 甲 \n\n乙 ' }, [entry('timeline', '甲\n乙')]);
  pruneWorldMirror(pad.data);
  check('①d 只差空白也算一致（与 auditWorldEntryDrift 同口径，否则永远清不掉）',
    pad.data.extensions.cc_world.timeline === undefined, '');

  const emptyEntry = card({ timeline: '不能丢' }, [entry('timeline', '')]);
  pruneWorldMirror(emptyEntry.data);
  check('①e 条目正文为空 → 不删（worldOfData 这时回退 cc_world，删了就真没了）',
    emptyEntry.data.extensions.cc_world.timeline === '不能丢', '');
}

// ————————————————————————————————————————————————————————————
// ② cc_patch_world 生成条目后不再存第二份
// ————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
let w = await call('cc_patch_world', { timeline: '十年前那场大火之后，学校再没招过新生。', geo: '旧校舍、广播室、天台。' });
let d = await draftOf();
check('②a 写五维 + 生成条目后，cc_world 里不再保留已物化的两维',
  !d.data.extensions.cc_world || (d.data.extensions.cc_world.timeline === undefined && d.data.extensions.cc_world.geo === undefined),
  JSON.stringify(d.data.extensions.cc_world || null));
check('②b 派生读值仍是全量（面板照常显示两条正文）',
  worldOfData(d.data).timeline === '十年前那场大火之后，学校再没招过新生。'
  && worldOfData(d.data).geo === '旧校舍、广播室、天台。',
  JSON.stringify(worldOfData(d.data)));
check('②c 工作流五维计数按派生值算（不会因为 cc_world 被摘掉而显示 0/5）',
  w.workflow.worldFilled === 2, String(w.workflow.worldFilled));

// ————————————————————————————————————————————————————————————
// ③ 二次重建不能丢维（本版实测踩过的真 bug）
// ————————————————————————————————————————————————————————————
w = await call('cc_patch_world', { daily: '白日抄经、认字。' });
d = await draftOf();
const auto = d.data.character_book.entries.filter((e) => e.extensions && e.extensions.cc_world_ref);
check('③a 只改 daily 的第二次重建仍保留 timeline / geo 的条目（cc_world 只剩 daily，剩下两维从条目派生）',
  auto.length === 3 && auto.some((e) => e.extensions.cc_world_ref === 'timeline')
  && auto.some((e) => e.extensions.cc_world_ref === 'geo'),
  JSON.stringify(auto.map((e) => e.extensions.cc_world_ref)));
check('③b 重建后 cc_world 仍只剩「没有承载条目」的维（这里应当空）',
  Object.keys(d.data.extensions.cc_world || {}).length === 0,
  JSON.stringify(d.data.extensions.cc_world));

// ————————————————————————————————————————————————————————————
// ④ skip 场景：正文必须留在 cc_world
// ————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
w = await call('cc_patch_world', { timeline: '第五条时间线正文，够六个字。', autoLorebook: false });
d = await draftOf();
check('④a autoLorebook:false → 没有条目，正文留在 cc_world（不丢）',
  d.data.character_book.entries.length === 0
  && (d.data.extensions.cc_world || {}).timeline === '第五条时间线正文，够六个字。',
  JSON.stringify({ entries: d.data.character_book.entries.length, w: d.data.extensions.cc_world }));
check('④b 同一张卡上派生读值与 cc_world 一致',
  worldOfData(d.data).timeline === '第五条时间线正文，够六个字。', '');

// ————————————————————————————————————————————————————————————
// ⑤ 删 auto 条目 → 正文退回 cc_world
// ————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_patch_world', { factions: '夜巡与学生会在抢旧校舍。', geo: '旧校舍在天台下面。' });
d = await draftOf();
const geoEntry = d.data.character_book.entries.find((e) => e.extensions && e.extensions.cc_world_ref === 'geo');
const del = await call('cc_delete_lorebook_entries', { ids: [geoEntry.id] });
d = await draftOf();
check('⑤a 删掉承载条目后正文退回 cc_world（不再随条目一起消失）',
  (d.data.extensions.cc_world || {}).geo === '旧校舍在天台下面。',
  JSON.stringify(d.data.extensions.cc_world));
check('⑤b 返回里报了 worldReturned，用户/模型知道正文没丢',
  Array.isArray(del.worldReturned) && del.worldReturned.indexOf('geo') >= 0,
  JSON.stringify(del.worldReturned));

// ————————————————————————————————————————————————————————————
// ⑥ 宿主 cc_setDraft 保存时同样自愈（且不一致不猜）
// ————————————————————————————————————————————————————————————
{
  const mk = (world, body) => ({
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '自愈测试卡', nickname: '', description: '', personality: '', scenario: '',
      first_mes: '', mes_example: '', system_prompt: '', post_history_instructions: '',
      creator: '', character_version: '', tags: [], alternate_greetings: [], group_only_greetings: [],
      extensions: { cc_world: world },
      character_book: { entries: [{
        id: 1, name: '年表', keys: [], constant: false, enabled: true, content: '@@depth 4\n' + body,
        extensions: { cc_auto: true, cc_world_ref: 'timeline' },
      }] },
    },
  });

  const sameDraft = mk({ timeline: '一致的正文' }, '一致的正文');
  const r = await hostCall('cc_setDraft', { ...HSID, draft: sameDraft });
  check('⑥a 宿主保存：两份一致 → cc_world 那一维被摘掉',
    r.ok === true && (r.value.draft.data.extensions.cc_world || {}).timeline === undefined,
    JSON.stringify(r.value ? r.value.draft.data.extensions.cc_world : r.error));

  const driftDraft = mk({ timeline: '旧版留下的旧正文' }, '条目里的新正文');
  const r2 = await hostCall('cc_setDraft', { ...HSID, draft: driftDraft });
  check('⑥b 宿主保存：两份不一致 → 不动（留给 world-entry-drift）',
    r2.ok === true && r2.value.draft.data.extensions.cc_world.timeline === '旧版留下的旧正文',
    JSON.stringify(r2.value ? r2.value.draft.data.extensions.cc_world : r2.error));
}

// ————————————————————————————————————————————————————————————
// ⑦ 导出干跑逐维回答「这一维存哪儿」（0.32.0，第 3 步收口）
// ————————————————————————————————————————————————————————————
// 第 2 步之后「五维会不会导出」不再是 yes/no：卡内条目里的会进世界书，只有 cc_world 的不会。
// 这是用户最容易误解的一点（「我写了五维，ST 里怎么没有」），所以干跑必须逐维说清。
{
  await call('cc_new_card', { confirm: true });
  // timeline 生成条目；geo 走 autoLorebook:false 只留在 cc_world —— 两个来源同时出现
  await call('cc_patch_world', { timeline: '十年前那场大火之后，学校再没招过新生。', autoLorebook: true });
  await call('cc_patch_world', { geo: '旧校舍、广播室、天台，全都封着。', autoLorebook: false });
  const p = await call('cc_preview_export');
  const byDim = {};
  (p.worldStorage || []).forEach((x) => { byDim[x.dim] = x; });
  check('⑦a 干跑给出逐维存储位置：timeline 在条目里、geo 只在五维里',
    byDim.timeline && byDim.timeline.inEntry === true
    && byDim.geo && byDim.geo.inEntry === false && byDim.geo.inWorld === true,
    JSON.stringify(p.worldStorage));
  check('⑦b worldOnlyDims 只列「已填但没有条目」的维度（这里应当是地理）',
    Array.isArray(p.worldOnlyDims) && p.worldOnlyDims.length === 1 && p.worldOnlyDims[0] === '地理',
    JSON.stringify(p.worldOnlyDims));
  check('⑦c message 明说这一维不会变成世界书条目（用户不会以为「写了就等于 ST 里有」）',
    /不会变成世界书条目/.test(String(p.message || '')), String(p.message || '').slice(-80));

  // 反向：全部维度都有承载条目时，worldOnlyDims 为空、message 走「已全部合并」那条
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_world', { timeline: '第二条时间线正文，够六个字。', geo: '第二条地理正文，够六个字。' });
  const p2 = await call('cc_preview_export');
  check('⑦d 全部维度都有条目时 worldOnlyDims 为空（没有会误导人的「不导出」清单）',
    Array.isArray(p2.worldOnlyDims) && p2.worldOnlyDims.length === 0,
    JSON.stringify(p2.worldOnlyDims));
}

// ————————————————————————————————————————————————————————————
// ⑨ cc_patch_world 只写「没有承载条目」的维（0.32.2：字面意义上的停写）
// ————————————————————————————————————————————————————————————
// 以前是「先写全量 cc_world、再由 setDraft 的 pruneWorldMirror 摘掉」——最终结果一样，
// 但落盘前有一瞬间是两份，读代码也看不出「一条正文只存一处」。
{
  // 全部维度都有条目 → 卡里不该再留 cc_world（连空对象都不该有）
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_world', { timeline: '全部有条目时的年表正文。', geo: '全部有条目时的地理正文。' });
  const dAll = await draftOf();
  check('⑨a 全部维度都有承载条目 → 卡里不再有 extensions.cc_world',
    dAll.data.extensions.cc_world === undefined,
    JSON.stringify(dAll.data.extensions.cc_world === undefined) + ' keys=' + Object.keys(dAll.data.extensions).join(','));

  // skip 场景（无条目）→ 正文必须留在 cc_world
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_world', { timeline: '只有五维、没有条目的正文。', autoLorebook: false });
  const dSkip = await draftOf();
  check('⑨b 没有承载条目的维度照常写进 cc_world（skip 场景是唯一存储）',
    (dSkip.data.extensions.cc_world || {}).timeline === '只有五维、没有条目的正文。',
    JSON.stringify(dSkip.data.extensions.cc_world));

  // 混合：一维有条目、一维 skip —— 只有 skip 那一维留在 cc_world
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_world', { geo: '有条目的地理正文。', autoLorebook: true });
  await call('cc_patch_world', { factions: '只写五维的势力正文。', autoLorebook: false });
  const dMix = await draftOf();
  const wMix = dMix.data.extensions.cc_world || {};
  check('⑨c 混合场景：只有 skip 那一维留在 cc_world（geo 在条目里、factions 在五维里）',
    wMix.geo === undefined && wMix.factions === '只写五维的势力正文。',
    JSON.stringify(wMix));
}

// ————————————————————————————————————————————————————————————
// ⑧ 载入 / 导入路径也必须自愈（0.32.1：自愈挪进 setDraftFor 这个写盘单点）
// ————————————————————————————————————————————————————————————
// 0.31.0 只把 pruneWorldMirror 挂在 cc_setDraft / cc_saveToLibrary / cc_patchDraft 三个端点上，
// 而槽迁移、载入库卡、三种导入都直接调 setDraftFor —— 「导入一张旧卡」根本不会迁移。
// 现在自愈在 setDraftFor 里，这条测试钉住「载入」这条最容易漏的路径。
{
  const legacy = {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '旧卡', nickname: '', description: '', personality: '', scenario: '',
      first_mes: '', mes_example: '', system_prompt: '', post_history_instructions: '',
      creator: '', character_version: '', tags: [], alternate_greetings: [], group_only_greetings: [],
      extensions: { cc_world: { timeline: '旧卡的年表正文' } },
      character_book: { entries: [{
        id: 1, name: '年表', keys: [], constant: false, enabled: true,
        content: '@@depth 4\n旧卡的年表正文',
        extensions: { cc_auto: true, cc_world_ref: 'timeline' },
      }] },
    },
  };
  const lib = await host.saveLibraryEntry(legacy, {});
  const r = await hostCall('cc_loadFromLibrary', { ...HSID, id: lib.id });
  check('⑧a 载入一张两份都在的旧卡：回包里已经清掉 cc_world 那一维',
    r.ok === true && ((r.value.draft.data.extensions.cc_world || {}).timeline === undefined),
    JSON.stringify(r.ok ? r.value.draft.data.extensions : r.error));
  const onDisk = host.loadPersistedDraftSync(HSID.sessionId);
  check('⑧b 回包与落盘是同一份（不会出现「盘上自愈了、内存还拿着旧对象」）',
    JSON.stringify(r.value.draft.data.extensions) === JSON.stringify(onDisk.data.extensions),
    JSON.stringify(onDisk.data.extensions));
  check('⑧c 派生读值没有丢（清理的是冗余副本，不是正文）',
    gl.worldOfData(onDisk.data).timeline === '旧卡的年表正文',
    JSON.stringify(gl.worldOfData(onDisk.data).timeline));
}

finish();
