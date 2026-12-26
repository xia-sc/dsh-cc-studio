/**
 * GitHub Issue #26 回归测试（0.44.0）：降低 revDrift / ST Main Prompt 覆盖等提示的告警噪音。
 *
 * 现象：
 *   1) 在工坊里正常保存 / 删除 / 载入后，下一次工具读取会收到 `⚠️ 草稿已被外部修改…已自动同步…` 的 warning，
 *      语气像数据冲突，实际是用户自己的正常操作后的自动同步。
 *   2) 每次 `cc_validate` 都对默认模板的 system_prompt 提示「会在 SillyTavern 里替换 Main Prompt」，是固有说明。
 * 修法：
 *   1) 无 expectedRev 的被动 rev 漂移不再进 warnings，改放结构化 `revDrift = { from, to, synced:true, message:<中性说明> }`；
 *      expectedRev 不符仍是 staleRev 硬拒绝，fresh / recovered / 首次上锁等可能丢内容的提示保持原样。
 *   2) ST Main Prompt 说明不再每次 validate 刷 warning；保留在 cc_patch_character 参数描述与 README 文档里。
 *
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issue-26.test.mjs
 */
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-26-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-26' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

const draftFile = () => {
  const dir = agent.draftDirs()[0];
  return join(dir, readdirSync(dir).filter(f => f.endsWith('.json') && !f.endsWith('.origin.json') && !f.endsWith('.lock.json'))[0]);
};
function bumpDisk(mutate) {
  const f = draftFile();
  const o = JSON.parse(readFileSync(f, 'utf8'));
  o.rev = (o.rev || 1) + 1;
  mutate(o.draft);
  writeFileSync(f, JSON.stringify(o, null, 2), 'utf8');
  return o.rev;
}

// ——————————————————————————————————————————————————————————————
// ① 被动 rev 漂移：自动同步成功 → 结构化中性 revDrift，不写进 warnings
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_patch_character', { name: '同步探针', description: '验证 rev 漂移的中性同步提示。' });
let base = await call('cc_get_card');
const revBefore = base.draftStatus.rev;
const bumped = bumpDisk(d => { d.data.nickname = '工坊里改的'; });
let r = await call('cc_get_card');
check('①a 外部写盘后读取：以盘为准重载，并给出结构化 revDrift（synced:true、from→to、中性 message）',
  r.cardName === '同步探针' && r.draft.data.nickname === '工坊里改的'
    && !!r.revDrift && r.revDrift.synced === true && r.revDrift.from === revBefore && r.revDrift.to === bumped
    && r.revDrift.to === r.revDrift.from + 1
    && /^已同步最新草稿（rev /.test(String(r.revDrift.message || '')),
  JSON.stringify({ revBefore, bumped, draftStatusRev: r.draftStatus && r.draftStatus.rev, revDrift: r.revDrift }));
check('①b 这次同步不再以 warning 出现：warnings 没有「已被外部修改 / ⚠️」，不制造数据冲突错觉',
  !(r.warnings || []).some(w => /已被外部修改|⚠️/.test(String(w))),
  JSON.stringify(r.warnings));
check('①c 紧随其后的再次读取不再带 revDrift（中性同步信息只在漂移那一次给）',
  (await call('cc_get_card')).revDrift === undefined, '');

// ——————————————————————————————————————————————————————————————
// ② 真实冲突（expectedRev 不符）仍然硬拒绝，提示保持原样
// ——————————————————————————————————————————————————————————————
const curRev = (await call('cc_get_card')).draftStatus.rev;
bumpDisk(d => { d.data.description = '再次被外部改动。'; });
r = await call('cc_patch_character', { nickname: '冲突写入', expectedRev: curRev });
check('② expectedRev 不符（真实前提过期）仍直接拒绝：ok=false / staleRev=true，error 保留「草稿已被外部修改」',
  r.ok === false && r.staleRev === true && /草稿已被外部修改/.test(String(r.error || '')),
  JSON.stringify({ ok: r.ok, staleRev: r.staleRev, error: String(r.error || '').slice(0, 80) }));

await call('cc_get_card');   // 重新对齐到盘上最新版本（会带来一次 revDrift）
r = await call('cc_patch_character', { nickname: '同步后继续写' });
check('③ 重新对齐后继续写：正常写入成功，且这次不再带 revDrift（自己的写入不算漂移）',
  r.ok === true && r.changed.indexOf('nickname') >= 0 && r.revDrift === undefined,
  JSON.stringify({ ok: r.ok, changed: r.changed, revDrift: r.revDrift }));

// ——————————————————————————————————————————————————————————————
// ④ ST Main Prompt 覆盖说明不再每次 validate 刷 warning；说明保留在参数与 README
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await call('cc_patch_character', {
  name: '提示探针', description: '默认模板不再每次校验刷 Main Prompt 告警。', personality: '冷静。', scenario: '测试房间。',
  system_prompt: agent.TIME_SYSTEM_PROMPT, post_history_instructions: agent.TIME_POST_HISTORY,
});
await call('cc_patch_world', {
  autoLorebook: true,
  timeline: '提示探针所在城市的旧钟楼已经停摆很多年。',
  factions: '时钟维护会与市档案馆共同管理旧钟楼。',
  geo: '旧钟楼在广场北侧，地下有校准井。',
  power: '时砂能让短暂的偏差被读出来。',
  daily: '值班的人习惯用热可可配交接班记录。',
});
await call('cc_patch_greetings', {
  first_mes: '[时间：2026-11-09 08:00]\n旧钟楼的钟声刚响过。',
  alternate_greetings: ['清晨的校准。', '黄昏的交接班。'],
  group_only_greetings: ['群聊里的旧钟楼。'],
});
const val = await call('cc_validate', { autoSave: false, canon: [{ subject: '提示探针', fact: '提示探针是旧钟楼的守钟人。' }] });
check('④a validate 通过且 warnings 不再包含「system_prompt 替换 Main Prompt」的常驻 warning',
  val.valid === true && val.errors.length === 0 && !(val.warnings || []).some(w => /Main Prompt/.test(String(w))),
  JSON.stringify({ valid: val.valid, mainPromptWarn: (val.warnings || []).filter(w => /Main Prompt/.test(String(w))) }));
check('④b 说明仍在：cc_patch_character 的 system_prompt 参数描述与 README 提到 ST Main Prompt / prefer_character_prompt',
  String(tools.get('cc_patch_character').parameters.properties.system_prompt.description || '').includes('Main Prompt')
    && readRepo('README.md').includes('Main Prompt')
    && readRepo('README_EN.md').includes('Main Prompt'),
  '');

// ——————————————————————————————————————————————————————————————
// ⑤ 源码守卫：revDrift 结构化、不再 concat 到 warnings
// ——————————————————————————————————————————————————————————————
const env = readRepo('lib/tool-envelope.js');
const runtime = readRepo('lib/agent-runtime.js');
check('⑤ 源码守卫：revDrift 带 synced:true 与中性 message，不再 concat externalChangeNotice 到 warnings；说明文案不含 ⚠️',
  env.includes('res.revDrift = { from: driftFrom, to: beforeRev, synced: true, message: externalChangeNotice(k, d, driftFrom, beforeRev) }')
    && !/res\.warnings = [^\n]*externalChangeNotice/.test(env)
    && !/externalChangeNotice[\s\S]{0,400}⚠️/.test(runtime),
  '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
