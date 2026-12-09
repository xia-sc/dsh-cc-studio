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

import { check, finish, readRepo } from './harness.mjs';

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
check('①b 改 auto 条目正文 → changed 里出现 extensions.cc_world.daily（回写发生）',
  up.ok === true && up.changed.indexOf('extensions.cc_world.daily') >= 0 && up.worldRef === 'daily',
  JSON.stringify(up.changed));

d = await draftOf();
check('①c 五维已是新正文，且**不含** @@ 装饰器行（装饰器只属于条目）',
  d.data.extensions.cc_world.daily === '夜里喂黄雀、剥松子，不再抄经。',
  JSON.stringify(d.data.extensions.cc_world.daily));

// ①d 没有 cc_world_ref 的手工条目：不回写，也不凭空造出维度
await call('cc_add_lorebook_entries', { entries: [{ name: '旧校舍', keys: ['旧校舍'], content: '@@depth 4\n西楼封了。' }] });
d = await draftOf();
const manualEntry = d.data.character_book.entries.find(e => e.name === '旧校舍');
up = await call('cc_update_lorebook_entry', { id: manualEntry.id, content: '@@depth 4\n西楼还开着。' });
d = await draftOf();
check('①d 手工条目（无 cc_world_ref）改正文不回写五维、也不会凭空造出 geo 维度',
  up.changed.indexOf('extensions.cc_world.geo') < 0 && up.worldRef === null
    && !d.data.extensions.cc_world.geo,
  JSON.stringify({ changed: up.changed, worldRef: up.worldRef, geo: d.data.extensions.cc_world.geo }));

// ①e 兜底探针：绕过工具直接改条目 → lint / validate 报 world-entry-drift（不再静默）
patchDraftOnDisk(x => {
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
  d.data.extensions.cc_world.timeline.length === 4000,
  String(d.data.extensions.cc_world.timeline.length));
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
check('③c 显式传 loreKeys 时新词优先、旧词仍保留、维度名固定收尾（兜底）',
  geoEntry2.keys[0] === '西侧楼梯' && geoEntry2.keys.indexOf('广播室') >= 0
    && geoEntry2.keys[geoEntry2.keys.length - 1] === 'geography',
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
  const agentSrc = readRepo('lib/agent.js');
  check('⑤b 漂移判定也只有一份：agent 侧调用 auditWorldEntryDrift，不自己比对',
    agentSrc.indexOf('auditWorldEntryDrift(') >= 0
      && layerSrc.indexOf('function auditWorldEntryDrift(') >= 0,
    '');
}

// —— 收尾：清掉临时落盘根 ——
rmSync(tmpHome, { recursive: true, force: true });

finish();
