/**
 * GitHub Issues #16 / #17 回归测试（0.42.5）。
 *
 *   #17 priority 仍由自动条目与设定铁律写入（0.42.x 仅把 lint 提示降为 info）。
 *       0.42.5 起：五维自动条目、时间锚定、设定铁律默认**不再写 priority**；
 *       priority 只在显式 `loreFlags[dim].priority` / 手动条目显式传 / `cc_update_lorebook_entry` 传时写入；
 *       已有旧卡里的 priority 在重建自动条目、或 canon 内容刷新时被清掉；lint 的 info 提示仍可用于手动条目。
 *   #16 0.42.x 修复后旧卡自动条目仍保留泛词 keys，重建时沿用旧 keys 不会自动清洗。
 *       0.42.5 起：`cc_patch_world` 重建旧自动条目时会清洗**本维**的旧泛词（中文维度名 / 英文别名），
 *       同时保留用户真正手工添加的实体词；显式传 `loreKeys` 时清洗所有维度默认词（同 #12）；
 *       模拟器不再因旧泛词误触发。
 *
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issues-16-17.test.mjs
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issues-16-17-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
const cons = await import('../lib/consistency.js');
const layer = await import('../lib/group-layer.js');
const compat = await import('../lib/compat/index.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issues-16-17' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

/** 从外部改草稿的唯一真实路径：写回磁盘 + 递增 rev，下一次调用以盘为准重载。 */
function patchDraftOnDisk(mutate) {
  const dir = agent.draftDirs()[0];
  const f = join(dir, readdirSync(dir).filter(x => x.endsWith('.json')
    && !x.endsWith('.origin.json') && !x.endsWith('.lock.json'))[0]);
  const obj = JSON.parse(readFileSync(f, 'utf8'));
  obj.rev = (obj.rev || 1) + 1;
  mutate(obj.draft);
  writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
  return f;
}
const draftOf = async () => (await call('cc_get_card')).draft;
const ENTRIES = (d) => d.data.character_book.entries;
const byName = (d, name) => ENTRIES(d).find(e => e.name === name);
const hasPrio = (e) => Object.prototype.hasOwnProperty.call(e, 'priority');
const ownOf = (dim) => ({ timeline: ['年表', 'timeline'], factions: ['势力', 'faction'], geo: ['地理', 'geography'], power: ['力量体系', 'power'], daily: ['日常', 'daily'] })[dim];

async function fillCharacter() {
  await call('cc_patch_character', {
    name: '时栖',
    description: '旧钟楼的守时人，小心谨慎。',
    personality: '冷静、守时。',
    scenario: '旧钟楼的顶层。',
    system_prompt: agent.TIME_SYSTEM_PROMPT,
    post_history_instructions: agent.TIME_POST_HISTORY,
  });
}

const LORE_KEYS = {
  timeline: ['失色之年', '时序七年', '建站', '停摆'],
  factions: ['时序观测站', '市档案馆', '拾刻人'],
  geo: ['旧钟楼', '校准井', '倒行巷'],
  power: ['时砂', '读时', '偏差读数', '时间残影'],
  daily: ['值班', '热可可', '交接班', '观测簿'],
};
const WORLD = {
  timeline: '失色之年、时序七年、建站与停摆共同构成年表。',
  factions: '时序观测站、市档案馆与拾刻人三方并立。',
  geo: '旧钟楼、校准井与倒行巷都在城中。',
  power: '时砂、读时、偏差读数与时间残影是力量体系。',
  daily: '值班、热可可、交接班与观测簿是日常。',
};
const DIM_NAMES = { timeline: '年表', factions: '势力', geo: '地理', power: '力量体系', daily: '日常' };

// ——————————————————————————————————————————————————————————————
// ① Issue #17：插件默认不再写 priority（自动条目 / 时间锚定 / 设定铁律）
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
let r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
let d = await draftOf();
const autoEntries = ENTRIES(d).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto));
check('① Issue #17：5 条自动条目（含默认常驻的力量体系）都不再带 priority 字段',
  autoEntries.length === 5 && autoEntries.every(e => !hasPrio(e)),
  JSON.stringify(autoEntries.map(e => ({ name: e.name, hasPriority: hasPrio(e) }))));
check('① Issue #17：自动条目的常驻/装饰器/正文都没受影响（力量体系仍 constant+@@activate，日常仍 @@depth 5）',
  byName(d, '力量体系').constant === true && String(byName(d, '力量体系').content).startsWith('@@activate\n')
    && byName(d, '地理').content.startsWith('@@position scenario\n')
    && byName(d, '日常').content.startsWith('@@depth 5\n'),
  JSON.stringify(autoEntries.map(e => ({ name: e.name, constant: e.constant, first: String(e.content).split('\n')[0] }))));
check('① Issue #17：显式 loreKeys 仍按原样写入（不受 priority 清理影响）',
  JSON.stringify(byName(d, '地理').keys) === JSON.stringify(LORE_KEYS.geo),
  JSON.stringify(byName(d, '地理').keys));

// 时间锚定条目（timeLore:true）同样不写 priority
r = await call('cc_patch_world', { timeLore: true });
d = await draftOf();
const timeLore = byName(d, '时间锚定');
check('① Issue #17：时间锚定常驻条目也不再写 priority，且仍为 constant',
  !!timeLore && timeLore.constant === true && !hasPrio(timeLore),
  JSON.stringify(timeLore && { constant: timeLore.constant, hasPriority: hasPrio(timeLore) }));

// 显式 loreFlags[dim].priority 才写 priority（AgnAI 兼容字段保留给需要的人）
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreFlags: { power: { priority: 4 } } }, WORLD));
d = await draftOf();
check('① Issue #17：只有 loreFlags[dim].priority 显式给出数字时才写（power=4），其余维不写',
  byName(d, '力量体系').priority === 4 && !hasPrio(byName(d, '年表')) && !hasPrio(byName(d, '地理')),
  JSON.stringify(ENTRIES(d).map(e => ({ name: e.name, priority: e.priority, has: hasPrio(e) }))));
// 重建时显式 priority 会被保留（每次调用都要重新显式传，否则不再写）
r = await call('cc_patch_world', { autoLorebook: true, loreFlags: { power: { priority: 4 } } });
d = await draftOf();
check('① Issue #17：再次重建并显式传 loreFlags.priority 时仍写 4',
  byName(d, '力量体系').priority === 4, JSON.stringify(byName(d, '力量体系').priority));
r = await call('cc_patch_world', { daily: 'D2' });
d = await draftOf();
check('① Issue #17：后续不带 loreFlags 的普通重建不再把 priority 带回来（旧条目上的 priority 不继承）',
  !hasPrio(byName(d, '力量体系')) && !hasPrio(byName(d, '日常')),
  JSON.stringify(ENTRIES(d).map(e => ({ name: e.name, has: hasPrio(e) }))));

// 设定铁律：新建不写 priority；旧铁律条目内容刷新时顺手清掉 priority
const canonCard = await call('cc_get_card');
let applied = cons.applyCanon(canonCard.draft, {
  rules: [{ subject: '时栖', fact: '时栖是旧钟楼的守时人。' }],
  source: 'model', explicit: true,
}, { loreEntry: true });
const canonNew = ENTRIES(applied.card).find(e => e.name === cons.CANON_ENTRY_NAME);
check('① Issue #17：applyCanon 新建「设定铁律」常驻条目不带 priority',
  !!canonNew && canonNew.constant === true && !hasPrio(canonNew),
  JSON.stringify(canonNew && { constant: canonNew.constant, hasPriority: hasPrio(canonNew) }));
// 旧卡残留：手工在已有铁律条目上补 priority → 再 applyCanon 同内容一次 → 清理
const legacyCard = JSON.parse(JSON.stringify(applied.card));
const legacyRule = ENTRIES(legacyCard).find(e => e.name === cons.CANON_ENTRY_NAME);
legacyRule.priority = 10;
const applied2 = cons.applyCanon(legacyCard, {
  rules: [{ subject: '时栖', fact: '时栖是旧钟楼的守时人。' }],
  source: 'model', explicit: true,
}, { loreEntry: true });
const canonLegacy = ENTRIES(applied2.card).find(e => e.name === cons.CANON_ENTRY_NAME);
check('① Issue #17：旧卡铁律条目上的 priority 在再次 applyCanon 时被清掉（内容与 constant 仍正确）',
  !hasPrio(canonLegacy) && canonLegacy.constant === true && canonLegacy.content.startsWith('@@position after_desc\n【设定铁律】'),
  JSON.stringify({ hasPriority: hasPrio(canonLegacy), constant: canonLegacy.constant }));

// 手动条目显式传 priority 仍保留（AgnAI 兼容字段留给手动条目）
await call('cc_new_card', { confirm: true });
await call('cc_add_lorebook_entries', { entries: [
  { name: '值守总则', keys: [], content: '@@activate\n值守时必须完成交接班记录。', constant: true, priority: 8 },
] });
d = await draftOf();
check('① Issue #17：手动条目显式传 priority 仍写入（8）',
  byName(d, '值守总则').priority === 8, JSON.stringify(byName(d, '值守总则').priority));
const lintManual = await call('cc_lint_lorebook');
const prioIssue = lintManual.issues.find(i => i.code === 'st-priority-unsupported');
check('① Issue #17：手动条目带 priority 时 lint 仍给出 info 提示并点名该条',
  prioIssue && prioIssue.level === 'info' && Array.isArray(prioIssue.entries) && prioIssue.entries.includes('值守总则')
    && lintManual.errorCount === 0 && lintManual.infoCount === 1
    && lintManual.issues.every(i => i.code !== 'st-priority-unsupported' || i.level === 'info'),
  JSON.stringify({ issues: lintManual.issues.map(i => i.level + ':' + i.code), entries: prioIssue && prioIssue.entries }));

// ST 导出能力审计：带 priority 的条目仍会报出来（历史卡需要可见），无 priority 的干净卡不报
const stIssues = compat.auditForTarget('sillytavern', { entries: [{ name: '手动条目', keys: ['旧校舍'], use_regex: false, priority: 7, content: '旧校舍', extensions: {} }] });
check('① Issue #17：兼容层 st-priority-unsupported 仍能报出（只对真正带 priority 的手动/历史条目）',
  stIssues.some(i => i.code === 'st-priority-unsupported'), JSON.stringify(stIssues.map(i => i.code)));

// ——————————————————————————————————————————————————————————————
// ② Issue #16：旧卡自动条目重建时清洗旧泛词 keys，保留真正的手工词
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
// 模拟升级前的旧草稿：旧版自动条目 keys 含 0.41.1 自动追加的维度名/英文别名（并带旧 priority）
patchDraftOnDisk(x => {
  for (const e of ENTRIES(x)) {
    if (!(e.cc_auto || (e.extensions && e.extensions.cc_auto))) continue;
    const dim = e.extensions && e.extensions.cc_world_ref;
    const extra = dim === 'timeline' ? ['年表', 'timeline']
      : dim === 'factions' ? ['势力', 'faction']
      : dim === 'geo' ? ['地理', 'geography']
      : dim === 'power' ? ['力量体系', 'power']
      : ['日常', 'daily'];
    e.keys = e.keys.filter(k => extra.indexOf(k) < 0 && LORE_KEYS[dim].indexOf(k) < 0).concat(LORE_KEYS[dim], extra);
    e.priority = 10;
  }
});
let oldDraft = await draftOf();
check('② prep：旧草稿上 5 条 auto 的 keys 都带回了旧泛词，且带旧 priority=10',
  ENTRIES(oldDraft).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto)).every(e =>
    (e.extensions.cc_world_ref === 'geo' ? ['地理', 'geography'] : e.extensions.cc_world_ref === 'power' ? ['力量体系', 'power'] : ['年表', 'timeline']).some(k => e.keys.includes(k)) || e.keys.some(k => ['日常', 'daily', '势力', 'faction'].includes(k)))
    && ENTRIES(oldDraft).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto)).every(e => e.priority === 10),
  JSON.stringify(ENTRIES(oldDraft).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto)).map(e => ({ n: e.name, keys: e.keys }))));

// 直接 cc_patch_world({ autoLorebook: true, loreKeys }) 重建（与 issue 复现一致）
r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
d = await draftOf();
const fresh = ENTRIES(d).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto));
const allClean = Object.keys(DIM_NAMES).every(dim => {
  const e = fresh.find(x => x.name === DIM_NAMES[dim]);
  return e && JSON.stringify(e.keys) === JSON.stringify(LORE_KEYS[dim]);
});
check('② Issue #16：旧卡直接重建后 5 条 auto 的 keys 逐字只剩显式 loreKeys，旧泛词（中文名/英文别名）被清洗',
  allClean && fresh.every(e => !hasPrio(e)),
  JSON.stringify(fresh.map(e => ({ n: e.name, keys: e.keys, hasPrio: hasPrio(e) }))));

// 旧卡（有旧泛词 + 旧 priority）重建后，模拟器不再复现旧误触发
let sim = await call('cc_simulate_trigger', { texts: ['这份 daily 报表里有个 power 指标，顺便看下 timeline。', '今天挺日常的，就随便聊聊。'] });
check('② Issue #16：旧误触发句子不再命中 年表/力量体系/日常 —— 只命中常驻的力量体系与设定铁律',
  sim.results.every(x => x.hits.every(h => h.constant === true)
    && !x.hits.some(h => ['年表', '势力', '地理', '日常'].includes(h.name))),
  JSON.stringify(sim.results.map(x => ({ text: x.text, hitCount: x.hitCount, hits: x.hits.map(h => h.name) }))));

// 真正的手工触发词要保留：把 geo 的 keys 人工改为 ['旧校舍','天台','广播室']（旧版无泛词），重建不传 loreKeys
patchDraftOnDisk(x => {
  const e = ENTRIES(x).find(y => y.name === '地理');
  if (e) e.keys = ['旧校舍', '天台', '广播室', '地理', 'geography'];
});
r = await call('cc_patch_world', { geo: '旧校舍与天台。', autoLorebook: true });
d = await draftOf();
const geo = byName(d, '地理');
check('② Issue #20：旧卡重建（不传 loreKeys）保留真正手工词（旧校舍/天台/广播室），清掉本维旧泛词且不再补回维度名兜底',
  geo && geo.keys.includes('旧校舍') && geo.keys.includes('天台') && geo.keys.includes('广播室')
    && !geo.keys.includes('地理') && !geo.keys.includes('geography')
    && !geo.keys.includes('日常') && !geo.keys.includes('daily'),
  JSON.stringify(geo && geo.keys));

// 不传 loreKeys + 旧卡自动条目只有纯旧泛词（无手工词）：重建后只剩本维兜底，不再带跨维泛词
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
patchDraftOnDisk(x => {
  for (const e of ENTRIES(x)) {
    if (!(e.cc_auto || (e.extensions && e.extensions.cc_auto))) continue;
    const dim = e.extensions.cc_world_ref;
    const extra = dim === 'timeline' ? ['年表', 'timeline'] : dim === 'factions' ? ['势力', 'faction'] : dim === 'geo' ? ['地理', 'geography'] : dim === 'power' ? ['力量体系', 'power'] : ['日常', 'daily'];
    e.keys = LORE_KEYS[dim].concat(['日常', 'daily', 'power', 'timeline', '力量体系'], extra);
  }
});
r = await call('cc_patch_world', { autoLorebook: true });
d = await draftOf();
const noNewKeys = ENTRIES(d).filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto));
// 0.45.0（Issue #20）：不传 loreKeys 重建旧卡时，旧自动条目里的维度名/英文别名（含跨维默认词）都清掉，
// 手工实体词（LORE_KEYS）保留；不再补回维度名兜底（只有全新生成的维度或 legacyLoreFallback:true 才兜底）。
check('② Issue #20：旧卡重建不传 loreKeys：每条 auto 只保留手工实体词，旧泛词/跨维默认词全部清掉且不再补维度名兜底',
  noNewKeys.length === 5 && noNewKeys.every(e => JSON.stringify(e.keys) === JSON.stringify(LORE_KEYS[e.extensions.cc_world_ref]))
    && !!r.migration && Array.isArray(r.migration.cleaned) && r.migration.cleaned.length >= 1,
  JSON.stringify({ keys: noNewKeys.map(e => ({ n: e.name, keys: e.keys })), migration: r.migration }));
// 显式 loreKeys 清洗后（上面第一种情形）：旧泛词句不再命中任何非常驻条目；原句常见命中（旧版 4-5 条）已收敛为常驻 1 条
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
patchDraftOnDisk(x => {
  for (const e of ENTRIES(x)) {
    if (!(e.cc_auto || (e.extensions && e.extensions.cc_auto))) continue;
    const dim = e.extensions.cc_world_ref;
    const extra = dim === 'timeline' ? ['年表', 'timeline'] : dim === 'factions' ? ['势力', 'faction'] : dim === 'geo' ? ['地理', 'geography'] : dim === 'power' ? ['力量体系', 'power'] : ['日常', 'daily'];
    e.keys = LORE_KEYS[dim].concat(extra);
  }
});
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
sim = await call('cc_simulate_trigger', { texts: ['这份 daily 报表里有个 power 指标，顺便看下 timeline。', '今天挺日常的，就随便聊聊。'] });
check('② Issue #16：旧卡重建后旧泛词句不再命中非常驻条目（只剩常驻的力量体系）',
  sim.results.every(x => x.hits.every(h => h.constant === true)),
  JSON.stringify(sim.results.map(x => ({ hits: x.hits.map(h => h.name), hitCount: x.hitCount }))));

// 提示文案（显式 loreKeys 重建）：workflow / warning 按实际条目如实说，不谎报全都采用实体名
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
check('② Issue #16：显式 loreKeys 重建后 5 条 auto 只含实体词（不含任何维度默认词）',
  ENTRIES((await draftOf())).filter(e => e.extensions && e.extensions.cc_world_ref)
    .every(e => e.keys.every(k => !Object.values(ownOf(e.extensions.cc_world_ref)).includes(k) && !['年表', '势力', '势力', '地理', '力量体系', '日常', 'timeline', 'faction', 'geography', 'power', 'daily'].includes(k))),
  '');

// 全部旧 auto 条目只有旧泛词（不足以构成人工调整）→ autoLoreKeysKept 不再虚报
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
patchDraftOnDisk(x => {
  for (const e of ENTRIES(x)) {
    if (!(e.cc_auto || (e.extensions && e.extensions.cc_auto))) continue;
    const dim = e.extensions.cc_world_ref;
    e.keys = (dim === 'timeline' ? ['年表', 'timeline'] : dim === 'factions' ? ['势力', 'faction'] : dim === 'geo' ? ['地理', 'geography'] : dim === 'power' ? ['力量体系', 'power'] : ['日常', 'daily']);
  }
});
r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
check('② Issue #16：旧 keys 只有本维默认泛词时不再计入 autoLoreKeysKept（没有人工调整可谈）',
  r.autoLoreKeysKept === 0, String(r.autoLoreKeysKept));

// 源码守卫：旧注释/定义不再把 priority 当作自动条目默认形态写死
{
  const worldSrc = readRepo('lib/tools/world.js');
  const constSrc = readRepo('lib/world-consts.js');
  check('② 源码守卫：DIM_DEFAULT 不含 priority；cc_patch_world 只有显式 loreFlags 分支才给 priority 赋值',
    !/priority:\s*\d/.test(constSrc)
      && /typeof f\.priority === "number"\) entry\.priority = f\.priority/.test(worldSrc)
      && !/priority:\s*f\.priority/.test(worldSrc),
    '');
}

// layer 纯函数（group-layer）本身没变，这里确认导出仍正常（防止重构破坏）
check('② group-layer 导出仍包含 isAutoEntry / looksLikeLegacyAuto / worldOfData',
  typeof layer.isAutoEntry === 'function' && typeof layer.looksLikeLegacyAuto === 'function' && typeof layer.worldOfData === 'function', '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
