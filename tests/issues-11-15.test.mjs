/**
 * GitHub Issues #11–#15 回归测试（0.42.1）。
 *
 *   #11 cc_lint_lorebook 的 worstCase 低报：独立实体词同时命中多条时，上界必须覆盖整本可触发条目。
 *   #12 显式传 loreKeys 的维度仍附加维度名/英文别名 → 普通对话误触发。
 *   #13 cc_lint_lorebook 把插件自己写的 priority 报成未解决 warning，且 entries 为空。
 *   #14 cc_validate 通过并 release 后，cc_get_card 的 workflow 回退 step 6 / readyToValidate=true。
 *   #15 loreKeys 生效后 workflow.next / message 仍断言「以维度名当触发词」。
 *
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issues-11-15.test.mjs
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issues-11-15-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issues-11-15' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

// 复现 issue 里那种「每一维都显式给实体名」的五维 + loreKeys。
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
const dimsOf = (draft) => draft.data.character_book.entries.filter(e => e.cc_auto || (e.extensions && e.extensions.cc_auto));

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

// ——————————————————————————————————————————————————————————————
// ① Issue #12 + #15：显式 loreKeys 不再附加维度名/英文别名，提示文案按事实写
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
let r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
check('① setup：五维齐、生成 5 条带实体触发词的 auto 条目 → 结构达标直接到第 5 步（Issue #25：共创 0 条不再阻塞）',
  r.workflow.step === 5 && r.autoLoreAdded === 5 && r.autoLoreTotal === 5
    && r.workflow.structuralReady === true && r.workflow.coCreationPending === false,
  JSON.stringify({ step: r.workflow.step, added: r.autoLoreAdded, total: r.autoLoreTotal, structuralReady: r.workflow.structuralReady, coCreationPending: r.workflow.coCreationPending }));

let draft = (await call('cc_get_card')).draft;
let keysOk = true;
let keysDetail = '';
for (const dim of Object.keys(LORE_KEYS)) {
  const e = dimsOf(draft).find(x => x.name === DIM_NAMES[dim]);
  if (!e || JSON.stringify(e.keys) !== JSON.stringify(LORE_KEYS[dim])) {
    keysOk = false;
    keysDetail = dim + ': ' + JSON.stringify(e && e.keys);
    break;
  }
}
check('① Issue #12：显式 loreKeys 成为唯一起始触发词，不再追加维度中文名或英文别名（5 维逐字核对）',
  keysOk, keysDetail);

let sim = await call('cc_simulate_trigger', { texts: ['今天挺日常的，就随便聊聊。', '这份 daily 报表里有个 power 指标，顺便看下 timeline。'] });
check('① Issue #12：普通中文句与中英混杂句不再被泛词拉入设定条目（只剩常驻的「力量体系」）',
  sim.results.every(x => x.hits.length === 1 && x.hits[0].name === '力量体系' && x.hits[0].constant === true),
  JSON.stringify(sim.results.map(x => ({ text: x.text, hitCount: x.hitCount, hits: x.hits.map(h => h.name) }))));

check('① Issue #15 / #25：loreKeys 生效后 next 直接指向问候语，不再断言「以维度名当触发词」也不再催手动共创',
  r.workflow.step === 5 && r.workflow.structuralReady === true && r.workflow.coCreationPending === false
    && /cc_patch_greetings/.test(r.workflow.next) && !/以维度名当触发词/.test(r.workflow.next)
    && !/手动条目满足共创|共创要求|cc_add_lorebook_entries/.test(r.workflow.next),
  String(r.workflow.next).slice(0, 180));
check('① Issue #15 / #19：message 只保留短状态（不再复述 workflow.next），也不再出现「以维度名当触发词」',
  !/以维度名当触发词/.test(r.message) && !String(r.message).includes(String(r.workflow.next)) && /^已写入五维/.test(String(r.message)),
  String(r.message).slice(0, 120));

// 未传 loreKeys：保留旧的兜底 + 警告。
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', Object.assign({}, WORLD));
const dimDraft = (await call('cc_get_card')).draft;
const defaultGeo = dimsOf(dimDraft).find(e => e.name === '地理');
check('① 未传 loreKeys：仍保留维度名+英文兜底；warnings 与 loreGaps 照实警告泛词，但结构达标不再阻塞 next',
  defaultGeo && defaultGeo.keys.indexOf('地理') >= 0 && defaultGeo.keys.indexOf('geography') >= 0
    && (r.warnings || []).some(w => /维度名/.test(w))
    && r.workflow.step === 5 && r.workflow.structuralReady === true && r.workflow.coCreationPending === true
    && r.workflow.loreGaps.some(g => /条自动条目仍只用维度名/.test(g))
    && !/以维度名当触发词/.test(r.workflow.next),
  JSON.stringify({ keys: defaultGeo && defaultGeo.keys, next: String(r.workflow.next).slice(0, 90), gaps: r.workflow.loreGaps }));

// 只给部分维度 loreKeys：其余维度照实警告，提示区分已采用/仍兜底的数量。
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', Object.assign({}, WORLD, {
  autoLorebook: true, loreKeys: { geo: LORE_KEYS.geo, daily: LORE_KEYS.daily },
}));
check('① 部分维度给了 loreKeys：warnings 与 loreGaps 仍分别点出 2 条实体触发词与 3 条维度名兜底，不把剩余死条目藏掉',
  (r.warnings || []).some(w => /自动生成的 3 条世界书条目只用了维度名当触发词/.test(w))
    && r.workflow.step === 5 && r.workflow.structuralReady === true && r.workflow.coCreationPending === false
    && r.workflow.loreGaps.some(g => /^3 条自动条目仍只用维度名/.test(g)),
  JSON.stringify({ next: String(r.workflow.next).slice(0, 130), warnings: r.warnings, gaps: r.workflow.loreGaps }));

// ——————————————————————————————————————————————————————————————
// ② Issue #13 + #11：8 条世界书（5 auto + 2 manual + 1 canon）的体检
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: LORE_KEYS }, WORLD));
const added = await call('cc_add_lorebook_entries', { entries: [
  { name: '值守总则', keys: [], content: '@@activate\n值守时必须完成交接班记录。', constant: true, priority: 8 },
  { name: '拾刻人的暗语', keys: ['暗语', '旧怀表'], content: '@@depth 4\n暗语与旧怀表是拾刻人的暗号。', priority: 5 },
] });
check('② setup：手动补 2 条后合计 7 条（尚未注入 canon），共创数 2',
  added.loreCount === 7 && added.manualLoreCount === 2,
  JSON.stringify({ loreCount: added.loreCount, manualLoreCount: added.manualLoreCount }));
await call('cc_patch_book_meta', { name: '时栖设定集', description: 'Issue #11/#13 回归用书', token_budget: 1500 });
await call('cc_patch_greetings', {
  first_mes: '[时间：2026-01-01 08:00]\n旧钟楼的钟声响起。',
  alternate_greetings: ['黎明前的校准。', '黄昏时的交接班。'],
  group_only_greetings: ['群聊里的旧钟楼。'],
  mes_example: '{{user}}: 旧钟楼现在几点？\n{{char}}: 失色之年后，钟就不再走了。',
});

const val = await call('cc_validate', { canon: [
  { subject: '时栖', fact: '时栖是旧钟楼的守时人。' },
  { subject: '失色之年', fact: '失色之年之后时序观测站停摆。' },
] });
check('② setup：带 canon 校验通过并注入「设定铁律」常驻条目（合计 8 条）',
  val.valid === true && val.workflow.step === 7 && val.loreTotal === 8 && val.canon.injected.loreEntry === true,
  JSON.stringify({ valid: val.valid, errors: val.errors, loreTotal: val.loreTotal, injected: val.canon && val.canon.injected }));

const lint = await call('cc_lint_lorebook');
const prio = lint.issues.find(i => i.code === 'st-priority-unsupported');
check('② Issue #13/#17/#20：新卡体检无 priority warning（仅手动条目带 priority 时为 info）；另有 1 条 generic-key-risk 警告（键「值班」过泛）',
  lint.errorCount === 0 && lint.warningCount === 1
    && lint.issues.some(i => i.code === 'generic-key-risk' && i.level === 'warn' && i.entries.includes('日常'))
    && prio && prio.level === 'info' && Array.isArray(prio.entries)
    && ['值守总则', '拾刻人的暗语'].every(n => prio.entries.includes(n))
    && !['年表', '势力', '地理', '力量体系', '日常', '设定铁律'].some(n => prio.entries.includes(n))
    && lint.infoCount === 1,
  JSON.stringify({ errorCount: lint.errorCount, warningCount: lint.warningCount, infoCount: lint.infoCount, issues: lint.issues.map(i => i.level + ':' + i.code), prio: prio && prio.entries }));

const sentence = '听说失色之年旧钟楼里拾刻人用热可可换旧怀表，还问暗语，市档案馆知道吗？';
const simAll = await call('cc_simulate_trigger', { text: sentence });
const hitAll = simAll.results[0];
check('② Issue #11 前置：同一句话实际命中全部 8 条（互不共享触发词的条目也会同时触发）',
  hitAll.hitCount === 8 && hitAll.missed.length === 0,
  JSON.stringify({ hitCount: hitAll.hitCount, missed: hitAll.missed }));
check('② Issue #11：worstCase.tokens 不再低报 —— 等于整本合计 token，且 >= 同一句实测命中 token',
  lint.worstCase.tokens === lint.lorebookTokens
    && lint.worstCase.tokens === hitAll.tokens
    && lint.worstCase.tokens >= lint.worstCase.constantTokens
    && lint.worstCase.constantTokens > 0 && val.constantEntries.total === 3,
  JSON.stringify({ worstCase: lint.worstCase, lorebookTokens: lint.lorebookTokens, simTokens: hitAll.tokens }));
check('② Issue #11：worstCase.entries 列出整本 8 条（报告可对账，不再只列「最长一条 + 常驻」）',
  lint.worstCase.entries.length === 8
    && ['年表', '势力', '地理', '力量体系', '日常', '值守总则', '拾刻人的暗语', '设定铁律'].every(n => lint.worstCase.entries.includes(n)),
  JSON.stringify(lint.worstCase.entries));

// ——————————————————————————————————————————————————————————————
// ③ Issue #14：校验完成态随草稿持久化，release / 读回 / 重复校验 / 再编辑
// ——————————————————————————————————————————————————————————————
const revAfterValidate = val.draftStatus.rev;
const draftDir = agent.draftDirs()[0];
const draftFiles = readdirSync(draftDir).filter(x => x.endsWith('.json') && !x.endsWith('.origin.json') && !x.endsWith('.lock.json'));
const rawDraft = JSON.parse(readFileSync(join(draftDir, draftFiles[0]), 'utf8'));
const marker = rawDraft.draft.data.extensions && rawDraft.draft.data.extensions.cc_validation;
check('③ Issue #14：通过校验的完成标记已写入草稿落盘文件（cc_validation.done + 内容指纹）',
  rawDraft.draft.data.extensions && marker && marker.done === true
    && typeof marker.fingerprint === 'string' && marker.fingerprint.length > 0,
  JSON.stringify({ files: draftFiles, marker: marker && { done: marker.done, fpLen: marker.fingerprint && marker.fingerprint.length } }));

let rel = await call('cc_release_draft', {});
check('③ setup：释放草稿锁 released=true', rel.released === true, JSON.stringify({ released: rel.released, rev: rel.rev }));

let gc = await call('cc_get_card', { fields: ['character_book'] });
check('③ Issue #14：release 后再读 cc_get_card（含 fields 精简路径）仍是 step 7 / done:true / readyToValidate:false',
  gc.workflow.step === 7 && gc.workflow.done === true && gc.workflow.readyToValidate === false,
  JSON.stringify({ step: gc.workflow.step, done: gc.workflow.done, ready: gc.workflow.readyToValidate, hint: gc.workflow.hint }));
check('③ Issue #14：已交还锁的完成态不再催 cc_release_draft，也不再指向 cc_validate；message 不再写「下一步」',
  gc.workflow.releaseRequired === false && !/cc_release_draft/.test(gc.workflow.next)
    && !/cc_validate/.test(gc.workflow.next) && !/下一步：/.test(gc.message),
  JSON.stringify({ releaseRequired: gc.workflow.releaseRequired, next: String(gc.workflow.next).slice(0, 80), message: String(gc.message).slice(0, 80) }));

// 第二步：不重传 canon，幂等校验；应仍 valid/done，且没有改动 → 不落盘、不涨 rev、不重新上锁。
const val2 = await call('cc_validate', {});
check('③ Issue #14：不重传 canon 的二次校验 valid/done，canon 保留 source=model，库卡走 updated',
  val2.valid === true && val2.done === true && val2.workflow.step === 7
    && val2.canon.source === 'model' && val2.savedToLibrary && val2.savedToLibrary.action === 'updated',
  JSON.stringify({ valid: val2.valid, done: val2.done, step: val2.workflow.step, canon: val2.canon && { source: val2.canon.source, changed: val2.canon.changed }, saved: val2.savedToLibrary }));
check('③ Issue #14：二次校验内容未变 → 不落盘、不涨 rev（此前会 rev+1 又重新上锁，形成多余循环）',
  val2.draftStatus.rev === revAfterValidate,
  'before=' + revAfterValidate + ' after=' + val2.draftStatus.rev);
check('③ 二次校验后未产生新锁（draftStatus.lock 为 null）', val2.draftStatus.lock === null, JSON.stringify(val2.draftStatus.lock));

await call('cc_release_draft', {});
gc = await call('cc_get_card', {});
check('③ Issue #14：再次 release 后读全量草稿仍是完成态 step7/done/ready=false，canonDigest 仍完整',
  gc.workflow.step === 7 && gc.workflow.done === true && gc.workflow.readyToValidate === false
    && /** @type {any} */(gc.canonDigest) && gc.canonDigest.source === 'model' && gc.canonDigest.count === 2,
  JSON.stringify({ step: gc.workflow.step, done: gc.workflow.done, canon: { source: gc.canonDigest && gc.canonDigest.source, count: gc.canonDigest && gc.canonDigest.count } }));

// 编辑内容 → 完成标记失效：回到 step 6 待校验；重新校验后恢复 done，并产生新的落盘。
let edit = await call('cc_patch_character', { nickname: '新昵称' });
check('③ Issue #14：校验后真实修改内容 → 完成态立即失效（step 6 / done:false / readyToValidate:true）',
  edit.ok === true && edit.workflow.step === 6 && edit.workflow.done === false && edit.workflow.readyToValidate === true,
  JSON.stringify({ changed: edit.changed, step: edit.workflow.step, done: edit.workflow.done, ready: edit.workflow.readyToValidate }));

const val3 = await call('cc_validate', {});
check('③ Issue #14：编辑后重新校验 → 再次 valid/done，rev 推进（新内容重新写入完成标记）',
  val3.valid === true && val3.done === true && val3.workflow.step === 7
    && val3.draftStatus.rev > revAfterValidate,
  JSON.stringify({ valid: val3.valid, done: val3.done, revBefore: revAfterValidate, revAfter: val3.draftStatus.rev }));
await call('cc_release_draft', {});
gc = await call('cc_get_card', {});
check('③ Issue #14：重新通过并 release 后读回仍是 step7/done/ready=false',
  gc.workflow.step === 7 && gc.workflow.done === true && gc.workflow.readyToValidate === false
    && gc.workflow.releaseRequired === false,
  JSON.stringify({ step: gc.workflow.step, done: gc.workflow.done, ready: gc.workflow.readyToValidate }));

rmSync(tmpHome, { recursive: true, force: true });
finish();
