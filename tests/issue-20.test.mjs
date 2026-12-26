/**
 * GitHub Issue #20 回归测试（0.45.0）：旧卡泛词自动迁移 + 泛词风险 lint。
 *
 * 背景：#16 只修了「显式传 loreKeys 才清洗」；不传 loreKeys 重建旧卡仍会把维度名/英文别名兜底补回，
 *   旧卡依旧被 daily / power / timeline / 日常 等泛词误触发。且手动条目里的泛词没有人提醒。
 * 修法（0.45.0）：
 *   · cc_patch_world 重建旧自动条目时默认清洗所有维度默认泛词（中文维度名 + 英文别名 / 跨维默认词），
 *     保留手工实体词；旧自动条目不再补回维度名兜底（keys 可能变空并给 warning）；**全新生成的维度**仍保留维度名兜底；
 *     `legacyLoreFallback:true` 恢复旧兜底语义（兼容开关）。
 *   · `migrateLegacyLore:true`：不重建条目，只就地清理旧自动条目的默认泛词 keys，返回 migration { cleaned, kept, restored }。
 *   · cc_lint_lorebook 新增 generic-key-risk 警告：任何启用条目的 keys 里混入过宽词（哪怕还有实体词）都点名提醒。
 * 运行：node tests/issue-20.test.mjs
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-20-'));
process.env.DSH_HOME = tmpHome; process.env.HOME = tmpHome; process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-20' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);
const draftOf = async () => (await call('cc_get_card')).draft;
const autoEntries = (d) => d.data.character_book.entries.filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto));
const byName = (d, n) => d.data.character_book.entries.find(e => e.name === n);
const GENERIC = ['年表', '势力', '地理', '力量体系', '日常', 'timeline', 'faction', 'factions', 'geography', 'power', 'daily'];
function patchDraftOnDisk(mutate) {
  const dir = agent.draftDirs()[0];
  const f = join(dir, readdirSync(dir).filter(x => x.endsWith('.json') && !x.endsWith('.origin.json') && !x.endsWith('.lock.json'))[0]);
  const obj = JSON.parse(readFileSync(f, 'utf8')); obj.rev = (obj.rev || 1) + 1; mutate(obj.draft);
  writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
}
const WORLD = {
  timeline: '很多年前，海边小城的旧灯塔曾连续亮了上百年。', factions: '灯塔守护会与海港档案馆共同维护旧灯。',
  geo: '旧灯塔立在小城东侧的海岬上，地下有蓄水池。', power: '灯芯能让短暂的偏差被读出来。',
  daily: '守塔的人习惯用热可可配交接班记录。',
};
const KEYS = { timeline: ['旧灯塔', '停摆之年'], factions: ['灯塔守护会', '海港档案馆'], geo: ['旧灯塔', '蓄水池'], power: ['灯芯'], daily: ['热可可', '交接班'] };
async function fillCharacter() {
  await call('cc_patch_character', {
    name: '迁移探针', description: '只用于 Issue #20 回归的原创角色。', personality: '冷静、守时。', scenario: '海边小城的旧灯塔。',
    system_prompt: agent.TIME_SYSTEM_PROMPT, post_history_instructions: agent.TIME_POST_HISTORY,
  });
}
const genericRisk = (lint) => (lint.issues || []).filter(i => i.code === 'generic-key-risk');

// ——————————————————————————————————————————————————————————————
// ① 全新生成的维度：不传 loreKeys 仍保留旧的维度名兜底（只对没有旧自动条目的新维度）；泛词 lint 会提醒
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
let r = await call('cc_patch_world', Object.assign({ autoLorebook: true }, WORLD));
let d = await draftOf();
let auto = autoEntries(d);
check('①a 全新卡不传 loreKeys：每条新自动条目仍按旧兜底生成维度名/英文别名（兼容全新维度，不破坏既有行为）',
  auto.length === 5 && auto.every(e => e.keys.includes(e.name)) && byName(d, '地理').keys.includes('geography') && byName(d, '年表').keys.includes('timeline'),
  JSON.stringify(auto.map(e => ({ n: e.name, keys: e.keys }))));
let lint = await call('cc_lint_lorebook');
let risk = genericRisk(lint);
check('①b 泛词风险 lint：混入维度名的自动条目被 generic-key-risk 警告点名（entries 含 年表/地理/日常 等，信息里列出过泛词）',
  risk.length >= 4 && risk.every(i => i.level === 'warn') && risk.some(i => i.entries.includes('日常') && /日常|daily/.test(i.message)),
  JSON.stringify(risk.map(i => ({ e: i.entries, m: String(i.message).slice(0, 38) }))));

// 全新卡显式 loreKeys：只用实体词 → 不再有泛词风险
await call('cc_new_card', { confirm: true }); await fillCharacter();
r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS }, WORLD));
d = await draftOf();
lint = await call('cc_lint_lorebook');
check('①c 显式 loreKeys 的全新卡：5 条只含实体词，lint 无 generic-key-risk',
  autoEntries(d).every(e => e.keys.every(k => !GENERIC.includes(k))) && genericRisk(lint).length === 0,
  JSON.stringify({ keys: autoEntries(d).map(e => e.keys), risk: genericRisk(lint).length }));

// ——————————————————————————————————————————————————————————————
// ② 旧卡重建（不传 loreKeys）：清洗旧泛词、保留手工实体词、不再补回维度名兜底；空 keys 给 warning
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true }); await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS }, WORLD));
patchDraftOnDisk(x => {
  const set = (name, keys) => { const e = byName(x, name); if (e) e.keys = keys; };
  set('年表', ['年表', 'timeline']);                                   // 只剩旧泛词（无手工实体词）
  set('地理', ['地理', 'geography']);
  set('日常', ['日常', 'daily']);
  set('势力', ['灯塔守护会', '海港档案馆', '势力', 'faction']);        // 手工实体词 + 旧泛词混排
  set('力量体系', ['灯芯', '力量体系', 'power']);
});
r = await call('cc_patch_world', { autoLorebook: true });
d = await draftOf();
const m = r.migration || {};
check('②a 旧卡重建不传 loreKeys：所有旧自动条目的维度名/英文别名全部清掉（含跨维默认词）',
  autoEntries(d).every(e => e.keys.every(k => !GENERIC.includes(k))),
  JSON.stringify(autoEntries(d).map(e => ({ n: e.name, keys: e.keys }))));
check('②b 手工实体词保留（势力 2 个 / 力量体系 灯芯）；纯泛词的 年表/地理/日常 变成空 keys（不再补回维度名兜底）',
  JSON.stringify(byName(d, '势力').keys) === JSON.stringify(KEYS.factions)
    && JSON.stringify(byName(d, '力量体系').keys) === JSON.stringify(KEYS.power)
    && byName(d, '年表').keys.length === 0 && byName(d, '地理').keys.length === 0 && byName(d, '日常').keys.length === 0,
  JSON.stringify(autoEntries(d).map(e => ({ n: e.name, keys: e.keys }))));
check('②c 返回 migration {cleaned, kept, restored}：cleaned 点名 5 条被清泛词，kept 列出保留后的 keys',
  Array.isArray(m.cleaned) && m.cleaned.length === 5 && Array.isArray(m.kept) && m.kept.length === 5 && Array.isArray(m.restored)
    && m.cleaned.some(x => x.name === '地理' && x.removed.includes('地理') && x.removed.includes('geography'))
    && m.kept.some(x => x.name === '势力' && JSON.stringify(x.keys) === JSON.stringify(KEYS.factions)),
  JSON.stringify(m).slice(0, 200));
check('②d warnings 明确告知「旧卡自动条目已清洗维度名兜底、非常驻条目 keys 为空」并给出补实体词 / legacyLoreFallback 的出路',
  (r.warnings || []).some(w => /旧卡自动条目已清洗维度名兜底/.test(w) && /keys 为空/.test(w) && /legacyLoreFallback:true/.test(w)),
  JSON.stringify((r.warnings || []).map(w => String(w).slice(0, 42))));
const sim = await call('cc_simulate_trigger', { texts: ['这份 daily 报表里有个 power 指标，顺便看下 timeline。', '今天挺日常的，就随便聊聊。', '年表、势力、地理、日常都聊一聊。'] });
check('②e 旧泛词句不再拉入非常驻自动条目（只剩常驻的力量体系等 constant 命中）',
  sim.results.every(x => x.hits.every(h => h.constant === true) && !x.hits.some(h => ['年表', '地理', '日常'].includes(h.name))),
  JSON.stringify(sim.results.map(x => ({ text: x.text.slice(0, 14), hits: x.hits.map(h => h.name) }))));

// 再次重建（不传 loreKeys）也不会把兜底加回来：空 keys 的状态被记住
r = await call('cc_patch_world', { autoLorebook: true });
d = await draftOf();
check('②f 再重建一次仍保持空 keys（不会「这次清掉、下次补回」）；manual 实体词仍在',
  byName(d, '年表').keys.length === 0 && byName(d, '地理').keys.length === 0
    && JSON.stringify(byName(d, '力量体系').keys) === JSON.stringify(KEYS.power), JSON.stringify(autoEntries(d).map(e => e.keys)));

// 兼容开关：legacyLoreFallback:true 恢复旧兜底
r = await call('cc_patch_world', { autoLorebook: true, legacyLoreFallback: true });
d = await draftOf();
check('②g 兼容开关 legacyLoreFallback:true：未给 loreKeys 时恢复旧兜底 —— 5 条重新带上维度名/英文别名，同时保留手工实体词',
  ['年表', '势力', '地理', '力量体系', '日常'].every(n => byName(d, n).keys.includes(n))
    && byName(d, '地理').keys.includes('geography') && byName(d, '日常').keys.includes('daily')
    && byName(d, '势力').keys.includes('灯塔守护会') && byName(d, '力量体系').keys.includes('灯芯'),
  JSON.stringify(autoEntries(d).map(e => ({ n: e.name, keys: e.keys }))));

// ——————————————————————————————————————————————————————————————
// ③ 显式迁移 migrateLegacyLore:true：不重建、只清旧自动条目的泛词；手动条目不碰
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true }); await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS }, WORLD));
await call('cc_add_lorebook_entries', { entries: [
  { name: '日常手记', keys: ['日常', '热可可', '交接班'], content: '@@depth 4\n守塔人的手记里常提到热可可与交接班。' },
] });
const beforeIds = {}, beforeContent = {};
patchDraftOnDisk(x => {
  for (const e of autoEntries(x)) { beforeIds[e.name] = e.id; beforeContent[e.name] = e.content; }
  byName(x, '年表').keys = ['旧灯塔', '停摆之年', '年表', 'timeline'];
  byName(x, '地理').keys = ['旧灯塔', '蓄水池', '地理', 'geography'];
  byName(x, '日常').keys = ['热可可', '交接班', '日常', 'daily'];
  byName(x, '势力').keys = ['灯塔守护会', '海港档案馆', '势力', 'faction'];   // 手工实体词
  byName(x, '力量体系').keys = ['灯芯', '力量体系', 'power'];
});
const beforeMig = await draftOf();
r = await call('cc_patch_world', { migrateLegacyLore: true });
d = await draftOf();
const mig = r.migration || {};
check('③a 显式迁移成功：migrated=true、cleaned=5 个自动条目（列出被清掉的泛词）、kept 保留手工实体词、restored 为数组',
  r.ok === true && r.migrated === true && mig.cleaned.length === 5 && mig.kept.length === 5 && Array.isArray(mig.restored)
    && mig.cleaned.some(x => x.name === '年表' && x.removed.includes('年表') && x.removed.includes('timeline'))
    && mig.kept.some(x => x.name === '地理' && JSON.stringify(x.keys) === JSON.stringify(KEYS.geo)),
  JSON.stringify(mig).slice(0, 220));
check('③b 只清自动条目的默认泛词（自动条目 keys 只剩手工实体词）；条目 id / 正文不变（没有重建条目）',
  ['年表', '势力', '地理', '力量体系', '日常'].every(n => byName(d, n).keys.every(k => !GENERIC.includes(k))
    && byName(d, n).keys.length > 0 && byName(d, n).id === beforeIds[n] && byName(d, n).content === beforeContent[n])
    && JSON.stringify(byName(d, '年表').keys) === JSON.stringify(KEYS.timeline)
    && JSON.stringify(byName(d, '地理').keys) === JSON.stringify(KEYS.geo),
  JSON.stringify(autoEntries(d).map(e => ({ n: e.name, keys: e.keys }))));
check('③c 手动条目（日常手记）不归自动迁移管：keys 原样保留（包含泛词「日常」），由 lint / 用户自己决定改不改',
  JSON.stringify(byName(d, '日常手记').keys) === JSON.stringify(['日常', '热可可', '交接班'])
    && JSON.stringify(byName(d, '日常手记').keys) === JSON.stringify(byName(beforeMig, '日常手记').keys), '');
lint = await call('cc_lint_lorebook');
risk = genericRisk(lint);
check('③d 迁移后 lint：自动条目不再报 generic-key-risk；手动条目「日常手记」因「日常」仍被点名（手动条目也会提醒）',
  risk.length === 1 && risk[0].entries.includes('日常手记') && (risk[0].genericKeys || []).includes('日常')
    && !risk.some(i => i.entries.includes('年表') || i.entries.includes('地理')),
  JSON.stringify(risk.map(i => ({ e: i.entries, keys: i.genericKeys }))));

// ——————————————————————————————————————————————————————————————
// ④ 手动条目泛词 lint：混合 keys 也提醒；改成具体词后风险消失；停用条目不吵
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_add_lorebook_entries', { entries: [
  { name: '混排条目', keys: ['热可可', '值班', '交接班'], content: '@@depth 4\n值班时喝热可可并交接班。' },
  { name: '具体条目', keys: ['旧怀表', '暗语'], content: '@@depth 4\n旧怀表上刻着暗语。' },
  { name: '停用泛词条目', keys: ['日常'], content: '@@depth 4\n这条停用了。', enabled: false },
] });
const dis = byName(await draftOf(), '停用泛词条目');
await call('cc_update_lorebook_entry', { id: dis.id, enabled: false });
lint = await call('cc_lint_lorebook');
risk = genericRisk(lint);
check('④a 手动条目混排 keys 里含泛词「值班」也会被 generic-key-risk 点名（不只查纯泛词）；具体词条目与停用条目不报',
  risk.length === 1 && risk.some(i => i.entries.includes('混排条目') && (i.genericKeys || []).includes('值班'))
    && !risk.some(i => i.entries.includes('具体条目') || i.entries.includes('停用泛词条目')),
  JSON.stringify(risk.map(i => ({ e: i.entries, k: i.genericKeys }))));
const mixed = byName(await draftOf(), '混排条目');
await call('cc_update_lorebook_entry', { id: mixed.id, keys: ['热可可', '交接班', '夜班'] });
lint = await call('cc_lint_lorebook');
check('④b 把泛词换成具体词（夜班）后 generic-key-risk 消失', genericRisk(lint).length === 0, JSON.stringify(genericRisk(lint).map(i => i.message)));

rmSync(tmpHome, { recursive: true, force: true });
finish();
