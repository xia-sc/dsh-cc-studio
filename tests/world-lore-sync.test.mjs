/**
 * 世界书 ↔ 五维 同步与统计口径回归（0.29.5，Issue #7 / #8 / #9）。
 *
 * 背景：三个 issue 都出在 cc_patch_world / cc_update_lorebook_entry 这一对工具上 ——
 * 五维（`extensions.cc_world`，工坊面板的唯一数据源）与 autoLorebook 生成的条目正文是
 * **两份逐字重复**的数据，但只有一个方向能写（五维 → 条目），于是：
 *   · Issue #7：改条目不回写五维 → 面板显示旧内容，用户「改了没生效、反复改」
 *   · Issue #8：五维被硬截断在 1000 字且不报警 → 长年表静默丢结尾
 *   · Issue #9：`autoLoreAdded` 回的是卡内存量 → `autoLorebook:false` 时报「新增 5 条」，误导调用方
 *
 * 运行：node tests/world-lore-sync.test.mjs
 * 隔离：DSH_HOME / HOME / USERPROFILE 全部指向临时目录（见 AGENTS.md）。
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-world-sync-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const mod = await import('../lib/agent.js');
const { worldOfData } = await import('../lib/group-layer.js');

import { check, finish, readRepo, readAgentSource } from './harness.mjs';

const tools = new Map();
mod.apply({
  get() { return null; },
  tools: { register(def) { tools.set(def.name, def); } },
});
const exec = { agent: { session: { id: 'session-world-sync' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

/** 从外部改草稿的唯一真实路径：写回磁盘 + 递增 rev，下一次调用以盘为准重载。 */
function patchDraftOnDisk(mutate) {
  const dir = mod.draftDirs()[0];
  const f = join(dir, readdirSync(dir).filter(x => x.endsWith('.json')
    && !x.endsWith('.origin.json') && !x.endsWith('.lock.json'))[0]);
  const obj = JSON.parse(readFileSync(f, 'utf8'));
  obj.rev = (obj.rev || 1) + 1;
  mutate(obj.draft);
  writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
  return f;
}
const draftOf = async () => (await call('cc_get_card')).draft;

// ——————————————————————————————————————————————————————————————
// ① Issue #7：cc_update_lorebook_entry 回写 extensions.cc_world
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_patch_world', { timeline: '十年前那场大火之后，学校再没招过新生。', daily: '白日抄经、认字。' });
let d = await draftOf();
const dailyEntry = d.data.character_book.entries.find(e => e.name === '日常');
check('①a 前置：autoLorebook 生成的条目带 cc_world_ref=daily，五维与条目正文一致',
  !!dailyEntry && dailyEntry.extensions && dailyEntry.extensions.cc_world_ref === 'daily'
    && dailyEntry.content === '@@depth 5\n白日抄经、认字。',
  dailyEntry ? JSON.stringify(dailyEntry.extensions) : 'missing');

let up = await call('cc_update_lorebook_entry', {
  id: dailyEntry.id, content: '@@depth 5\n夜里喂黄雀、剥松子，不再抄经。',
});
// 0.32.2：新卡上这里不再「写进去再被摘掉」—— 条目就是五维，什么都不写、也不再谎报 changed
check('①b 改 auto 条目正文 → 回执标出这是五维条目（worldRef=daily），且不再谎报改了 extensions.cc_world',
  up.ok === true && up.worldRef === 'daily' && up.changed.indexOf('extensions.cc_world.daily') < 0,
  JSON.stringify({ changed: up.changed, worldRef: up.worldRef, aligned: up.worldAligned }));
check('①b2 message 明说「工坊五维面板读的就是这条正文」（取代已不成立的「回写 cc_world」）',
  /五维面板读的就是这条正文/.test(String(up.message || '')), String(up.message || '').slice(0, 60));

d = await draftOf();
// 0.31.0：五维的「值」走派生读（有承载条目就以条目为准），不再要求它还存在 cc_world 里
check('①c 五维派生值已是新正文，且**不含** @@ 装饰器行（装饰器只属于条目）',
  worldOfData(d.data).daily === '夜里喂黄雀、剥松子，不再抄经。',
  JSON.stringify(worldOfData(d.data).daily));
// 0.31.0（双源合并第 2 步）：两份一致时 cc_world 里那一维已被摘掉 —— 卡里不再存第二份
check('①c2 保存自愈：一致的维度已从 extensions.cc_world 摘掉（不再双写）',
  !d.data.extensions.cc_world || d.data.extensions.cc_world.daily === undefined,
  JSON.stringify(d.data.extensions.cc_world));

// ①d 没有 cc_world_ref 的手工条目：不回写，也不凭空造出维度
await call('cc_add_lorebook_entries', { entries: [{ name: '旧校舍', keys: ['旧校舍'], content: '@@depth 4\n西楼封了。' }] });
d = await draftOf();
const manualEntry = d.data.character_book.entries.find(e => e.name === '旧校舍');
up = await call('cc_update_lorebook_entry', { id: manualEntry.id, content: '@@depth 4\n西楼还开着。' });
d = await draftOf();
check('①d 手工条目（无 cc_world_ref）改正文不回写五维、也不会凭空造出 geo 维度',
  up.changed.indexOf('extensions.cc_world.geo') < 0 && up.worldRef === null
    && !(d.data.extensions.cc_world || {}).geo,
  JSON.stringify({ changed: up.changed, worldRef: up.worldRef, geo: (d.data.extensions.cc_world || {}).geo }));

// ①e 兜底探针：**存量卡**（两份都在且不一致）→ lint / validate 报 world-entry-drift（不再静默）
// 0.31.0 之后，新卡里条目是唯一真值、不存在第二份可漂移的东西，所以这里手工把第二份放回去 ——
// 这正是旧版插件留下的卡的样子，也是这个探针唯一还需要管的情形。
patchDraftOnDisk(x => {
  x.data.extensions = x.data.extensions || {};
  x.data.extensions.cc_world = Object.assign({}, x.data.extensions.cc_world, { daily: '旧版插件留下的旧正文。' });
  const e = x.data.character_book.entries.find(y => y.extensions && y.extensions.cc_world_ref === 'daily');
  if (e) e.content = '@@depth 5\n外部改写后的正文。';
});
let lint = await call('cc_lint_lorebook');
check('①e 条目与五维不一致时 cc_lint_lorebook 报 world-entry-drift（warning，不阻塞）',
  lint.ok === true && lint.issues.some(i => i.code === 'world-entry-drift' && i.level === 'warn'),
  JSON.stringify(lint.issues.filter(i => i.code === 'world-entry-drift')));
let val = await call('cc_validate');
check('①f cc_validate 也带 world-entry-drift，且它是 warning（不进 errors）',
  (val.consistency.issues || []).some(i => i.code === 'world-entry-drift' && i.level === 'warning')
    && !(val.errors || []).some(e => /五维.*不一致/.test(e)),
  JSON.stringify((val.consistency.issues || []).filter(i => i.code === 'world-entry-drift')));

// ——————————————————————————————————————————————————————————————
// ② Issue #8：五维上限 4000（不再静默截在 1000）
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
const LONG = '年表'.repeat(2500);              // 5000 字
let r = await call('cc_patch_world', { timeline: LONG, autoLorebook: false });
d = await draftOf();
check('②a 5000 字的年表写入后保留 4000 字（旧版是 1000，且没有任何提示）',
  (d.data.extensions.cc_world || {}).timeline.length === 4000,
  String((d.data.extensions.cc_world || {}).timeline.length));
check('②b 截断必须报警：返回 warning 说清原长与上限，并给结构化 worldTruncated',
  r.worldTruncated && r.worldTruncated.timeline
    && r.worldTruncated.timeline.from === 5000 && r.worldTruncated.timeline.to === 4000
    && (r.warnings || []).some(w => /截断/.test(w) && /4000/.test(w)),
  JSON.stringify({ truncated: r.worldTruncated, warnings: (r.warnings || []).map(w => String(w).slice(0, 40)) }));

r = await call('cc_patch_world', { geo: '旧校舍分三层。', autoLorebook: false });
check('②c 没超限时不报截断（别让常态变噪音）',
  Object.keys(r.worldTruncated).length === 0 && !(r.warnings || []).some(w => /截断/.test(w)),
  JSON.stringify(r.worldTruncated));

// ——————————————————————————————————————————————————————————————
// ③ Issue #8 附带：重建自动条目时保留手工改过的 keys
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_patch_world', { geo: '旧校舍与天台。', autoLorebook: true, loreKeys: { geo: ['旧校舍'] } });
patchDraftOnDisk(x => {                       // 模拟用户在工坊里把触发词改成实体词
  const e = x.data.character_book.entries.find(y => y.name === '地理');
  if (e) e.keys = ['旧校舍', '天台', '广播室'];
});
r = await call('cc_patch_world', { geo: '旧校舍与天台，西侧楼梯封了。' });
d = await draftOf();
const geoEntry = d.data.character_book.entries.find(e => e.name === '地理');
check('③a 重建时沿用原先手工改过的触发词（0.29.5 之前会被重置回「地理/geography」）',
  r.autoLoreKeysKept >= 1 && geoEntry.keys.indexOf('广播室') >= 0 && geoEntry.keys[0] === '旧校舍',
  JSON.stringify({ kept: r.autoLoreKeysKept, keys: geoEntry.keys }));
check('③b message 里说明有几条沿用了旧触发词（模型据此知道自己的键没白改）',
  /沿用/.test(String(r.message)), String(r.message).slice(0, 80));

r = await call('cc_patch_world', { geo: '旧校舍与天台。', loreKeys: { geo: ['西侧楼梯'] } });
d = await draftOf();
const geoEntry2 = d.data.character_book.entries.find(e => e.name === '地理');
check('③c 显式传 loreKeys 时新词优先、旧词仍保留、不再附加维度名/英文别名（Issue #12）',
  geoEntry2.keys[0] === '西侧楼梯' && geoEntry2.keys.indexOf('广播室') >= 0
    && geoEntry2.keys.indexOf('地理') < 0 && geoEntry2.keys.indexOf('geography') < 0,
  JSON.stringify(geoEntry2.keys));

// ——————————————————————————————————————————————————————————————
// ④ Issue #9：autoLoreAdded = 本次新增，autoLoreTotal = 存量
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
r = await call('cc_patch_world', { timeline: 'T', factions: 'F', geo: 'G' });
check('④a 首次生成 3 条：autoLoreAdded=3 且 autoLoreTotal=3',
  r.autoLoreAdded === 3 && r.autoLoreTotal === 3,
  JSON.stringify({ added: r.autoLoreAdded, total: r.autoLoreTotal }));

r = await call('cc_patch_world', { geo: 'G2' });
check('④b 再次重建：autoLoreAdded 仍是本次新增数（3），autoLoreReplaced=3（被替换的旧条目）',
  r.autoLoreAdded === 3 && r.autoLoreTotal === 3 && r.autoLoreReplaced === 3,
  JSON.stringify({ added: r.autoLoreAdded, total: r.autoLoreTotal, replaced: r.autoLoreReplaced }));

r = await call('cc_patch_world', { geo: 'G3', autoLorebook: false });
check('④c autoLorebook:false：autoLoreAdded=0（不是存量 3）、跳过原因是 caller-disabled',
  r.autoLoreAdded === 0 && r.autoLoreTotal === 3
    && r.autoLoreSkipped === true && r.autoLoreSkipReason === 'caller-disabled',
  JSON.stringify({ added: r.autoLoreAdded, total: r.autoLoreTotal, skipped: r.autoLoreSkipped, reason: r.autoLoreSkipReason }));
check('④d message 不再把存量说成「自动生成 N 条」，而是说「按调用方要求没有生成」',
  /没有/.test(String(r.message)) && /autoLorebook:false/.test(String(r.message)),
  String(r.message).slice(0, 90));

// ——————————————————————————————————————————————————————————————
// ⑤ 源码守卫：装饰器剥离只有一份实现（Issue #7 差点抄出第三份）
// ——————————————————————————————————————————————————————————————
{
  const layerSrc = readRepo('lib/group-layer.js');
  const coreSrc = readRepo('lib/compat/core.js');
  const consSrc = readRepo('lib/consistency.js');
  check('⑤a stripDecorators 只在 lib/group-layer.js 定义（compat/core 与 consistency 都改为 import）',
    layerSrc.indexOf('function stripDecorators(') >= 0
      && coreSrc.indexOf('function stripDecorators(') < 0
      && consSrc.indexOf('function stripDecorators(') < 0,
    JSON.stringify({ layer: layerSrc.indexOf('function stripDecorators(') >= 0,
      core: coreSrc.indexOf('function stripDecorators(') >= 0,
      consistency: consSrc.indexOf('function stripDecorators(') >= 0 }));
  const agentSrc = readAgentSource();
  check('⑤b 漂移判定也只有一份：agent 侧调用 auditWorldEntryDrift，不自己比对',
    agentSrc.indexOf('auditWorldEntryDrift(') >= 0
      && layerSrc.indexOf('function auditWorldEntryDrift(') >= 0,
    '');
}

// ——————————————————————————————————————————————————————————————
// ⑥ Issue #10：重建继承 constant / priority / enabled / 装饰器（不只是 keys）
// ——————————————————————————————————————————————————————————————
{
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_world', { timeline: 'T', factions: 'F', geo: 'G', power: 'P', daily: 'D', autoLorebook: true });

  // 模拟用户为省 token 手工把「力量体系」改成命中才触发（它默认常驻，每轮都花钱）
  patchDraftOnDisk(x => {
    const e = x.data.character_book.entries.find(y => y.name === '力量体系');
    // 0.32.2：五维的正文取派生值（条目优先）—— cc_world 里这时已经没有这一维了
    if (e) { e.constant = false; e.priority = 3; e.content = '@@depth 5\n' + worldOfData(x.data).power; }
    // 再造一条常驻（地理）当基线 —— 否则「常驻总数不变」在 0→0 时没有区分度，
    // 而 issue 里出事的正是「3 条变 4 条」（power 被改回常驻）。
    const g = x.data.character_book.entries.find(y => y.name === '地理');
    if (g) g.constant = true;
  });
  const before = await draftOf();
  const constBefore = before.data.character_book.entries.filter(e => e.constant === true).length;
  check('⑥前置 基线里恰有 1 条常驻（地理），力量体系已改非常驻',
    constBefore === 1 && before.data.character_book.entries.some(e => e.name === '力量体系' && e.constant === false),
    String(constBefore));

  let r6 = await call('cc_patch_world', { daily: 'D2' });            // 只改日常，触发重建
  let d6 = await draftOf();
  const pw = d6.data.character_book.entries.find(e => e.name === '力量体系');
  check('⑥a 重建保留 constant=false（不再静默改回「每轮常驻」）',
    pw && pw.constant === false, JSON.stringify(pw && { constant: pw.constant }));
  check('⑥b Issue #17：重建不再继承旧 priority，不再写 priority 字段（SillyTavern 不读它，统一用 insertion_order）',
    pw && !Object.prototype.hasOwnProperty.call(pw, 'priority'), JSON.stringify(pw && { priority: pw.priority, has: Object.prototype.hasOwnProperty.call(pw, 'priority') }));
  check('⑥c 重建保留装饰器前缀 @@depth 5（不再是 @@activate）',
    pw && String(pw.content).startsWith('@@depth 5\n'), String(pw && pw.content).slice(0, 30));
  check('⑥d 常驻条目总数没有增加（就是用户看到的 980→1383 tokens 那个回归）',
    d6.data.character_book.entries.filter(e => e.constant === true).length === constBefore,
    JSON.stringify({ before: constBefore, after: d6.data.character_book.entries.filter(e => e.constant === true).length }));
  check('⑥e 返回里报出「有几条沿用了非默认形态」',
    r6.autoLoreFlagsKept >= 1 && Array.isArray(r6.autoLoreFlagsKeptDims) && r6.autoLoreFlagsKeptDims.indexOf('power') >= 0,
    JSON.stringify({ kept: r6.autoLoreFlagsKept, dims: r6.autoLoreFlagsKeptDims }));

  // 反向：把默认非常驻的「日常」手工设成常驻（群聊卡常这么干）
  patchDraftOnDisk(x => {
    const e = x.data.character_book.entries.find(y => y.name === '日常');
    if (e) e.constant = true;
  });
  r6 = await call('cc_patch_world', { geo: 'G2' });
  d6 = await draftOf();
  const dl = d6.data.character_book.entries.find(e => e.name === '日常');
  check('⑥f 手工设成常驻的维度重建后仍常驻，且自动补上 @@activate',
    dl && dl.constant === true && String(dl.content).split('\n')[0] === '@@activate',
    JSON.stringify(dl && { constant: dl.constant, first: String(dl.content).split('\n')[0] }));

  // 显式覆盖：loreFlags 优先于继承
  r6 = await call('cc_patch_world', { power: 'P2', loreFlags: { power: { constant: false, priority: 4, decorator: '@@depth 6' } } });
  d6 = await draftOf();
  const pw2 = d6.data.character_book.entries.find(e => e.name === '力量体系');
  check('⑥g loreFlags 显式覆盖优先于继承旧条目',
    pw2 && pw2.constant === false && pw2.priority === 4 && String(pw2.content).startsWith('@@depth 6\n'),
    JSON.stringify(pw2 && { constant: pw2.constant, priority: pw2.priority, first: String(pw2.content).split('\n')[0] }));

  // 回归：新卡首次生成仍用默认形态（力量体系常驻 + @@activate），且默认不写 priority
  await call('cc_new_card', { confirm: true });
  r6 = await call('cc_patch_world', { power: 'P', timeline: 'T' });
  d6 = await draftOf();
  const pw3 = d6.data.character_book.entries.find(e => e.name === '力量体系');
  check('⑥h 新卡首次生成仍按默认：力量体系 constant=true / @@activate，且默认不写 priority（Issue #17）',
    pw3 && pw3.constant === true && !Object.prototype.hasOwnProperty.call(pw3, 'priority') && String(pw3.content).startsWith('@@activate\n'),
    JSON.stringify(pw3 && { constant: pw3.constant, hasPriority: Object.prototype.hasOwnProperty.call(pw3, 'priority'), first: String(pw3.content).split('\n')[0] }));
  check('⑥i 首次生成不报「沿用了非默认形态」（没有旧条目可继承）',
    r6.autoLoreFlagsKept === 0, String(r6.autoLoreFlagsKept));
}

// —— 收尾：清掉临时落盘根 ——
rmSync(tmpHome, { recursive: true, force: true });

finish();
