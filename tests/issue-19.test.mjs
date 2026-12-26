/**
 * GitHub Issue #19 回归测试（0.44.0）：精简工具返回体，降低重复 workflow 提示噪音。
 *
 * 现象：每次工具调用的 message 又把 workflow.next 整段复述一遍；同一 step 内每次调用都返回完整长 next；
 *   workflow.metrics 每次带约 300 字符数字明细；模型真正要看的 ok/changed/rev/warnings 被淹没。
 * 修法（工具语义、校验严格度、workflow 推进规则不变）：
 *   1) message 只保留本次操作状态摘要，不再拼接 workflow.next；
 *   2) workflow.next 在同一「状态签名」（code/done/ready/release/state/loreGaps/coCreationPending）重复时
 *      换成 1 行 nextBrief（仍点名下一条工具）；首次 / 签名变化时给完整 next；`verbose:true` 强制完整；
 *      workflow 新增 machine-readable `code` 与 `nextBrief`、`nextAbbreviated`；
 *   3) workflow.metrics 默认不返回（~300 字符/次），`verbose:true` 时保留；
 *   4) canonDigest 写法不变（写前对账仍可用），cc_validate 终态的 code / nextAbbreviated 同步为 release_draft / false。
 *
 * 体积实测（同一串 11 次典型调用，JSON 字符数）：改动前 33,917 → 改动后约 27.5k（约 −19%）；写类单次降幅 18–32%。
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issue-19.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-19-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-19' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

const WORLD = {
  timeline: '很多年前，这座海边小城的灯塔曾连续亮了上百年。',
  factions: '灯塔守护会与海港档案馆共同维护旧灯。',
  geo: '旧灯塔立在小城东侧的海岬上，地下有蓄水池。',
  power: '灯芯能让短暂的偏差被读出来。',
  daily: '守塔的人习惯用热可可配交接班记录。',
};
const KEYS = { timeline: ['旧灯塔'], factions: ['灯塔守护会'], geo: ['旧灯塔', '蓄水池'], power: ['灯芯'], daily: ['热可可', '交接班'] };
const noNextInMessage = (r) => !/已写入|已新增|已删除|当前进度|已更新/.test(String(r.message || '')) || !String(r.workflow && r.workflow.next ? r.message : '').includes(String(r.workflow.next));

// ——————————————————————————————————————————————————————————————
// ① 新会话：cc_new_card 给完整 next；随后同状态 cc_get_card 给短 nextBrief，verbose:true 可取全文
// ——————————————————————————————————————————————————————————————
let r = await call('cc_new_card', { confirm: true });
check('①a cc_new_card 后（新会话首次）workflow.code=patch_character，nextAbbreviated=false 且 next 是完整门禁指引',
  r.workflow && r.workflow.code === 'patch_character' && r.workflow.nextAbbreviated === false
    && r.workflow.next.includes('写卡前置确认') && r.workflow.next.includes('ask_user_question')
    && r.workflow.next.includes('不是编造许可') && typeof r.workflow.nextBrief === 'string',
  JSON.stringify({ code: r.workflow && r.workflow.code, abbrev: r.workflow && r.workflow.nextAbbreviated, nextLen: r.workflow && r.workflow.next.length }));
const fullStep2 = r.workflow.next;

const brief = await call('cc_get_card', {});
check('①b 同状态再次调用默认精简：nextAbbreviated=true、next 换成 1 行 nextBrief（仍点明 cc_patch_character 与写卡前置确认），不再重复长门禁全文',
  brief.workflow.nextAbbreviated === true && brief.workflow.code === 'patch_character'
    && brief.workflow.next === brief.workflow.nextBrief
    && brief.workflow.next.length < 130 && brief.workflow.next.includes('cc_patch_character') && brief.workflow.next.includes('写卡前置确认')
    && !brief.workflow.next.includes('不是编造许可'),
  JSON.stringify({ next: brief.workflow.next, briefLen: brief.workflow.next.length, fullLen: fullStep2.length }));
check('①c 默认 workflow 不再带 metrics（~300 字符数字明细），state / 计数 / loreGaps 等结构化字段仍在',
  brief.workflow.metrics === undefined && brief.workflow.state && typeof brief.workflow.loreCount === 'number'
    && Array.isArray(brief.workflow.loreGaps) && typeof brief.workflow.loreTotal === 'number',
  JSON.stringify({ metrics: brief.workflow.metrics, keys: Object.keys(brief.workflow) }));
check('①d cc_get_card 的 message 只给进度，不再复述 workflow.next（不再有「下一步：…」全文）',
  /^当前进度：/.test(brief.message) && !String(brief.message).includes(brief.workflow.next) && brief.message.length < 80,
  String(brief.message).slice(0, 120));

const full = await call('cc_get_card', { verbose: true });
check('①e verbose:true 强制完整：nextAbbreviated=false、next 与首次全文逐字相同、workflow.metrics 回来（只带数字）',
  full.workflow.nextAbbreviated === false && full.workflow.next === fullStep2
    && full.workflow.metrics && full.workflow.metrics.card && full.workflow.metrics.shared && full.workflow.metrics.total
    && full.workflow.metrics.all === undefined && full.workflow.metrics.card.entries === 0
    && /^当前进度：/.test(full.message) && !String(full.message).includes(full.workflow.next),
  JSON.stringify({ abbrev: full.workflow.nextAbbreviated, hasMetrics: !!full.workflow.metrics, sameNext: full.workflow.next === fullStep2 }));

// ——————————————————————————————————————————————————————————————
// ② 状态推进：签名变化给完整 next，同一状态内的重复调用给短 next；message 从不复述 next
// ——————————————————————————————————————————————————————————————
const pc = await call('cc_patch_character', {
  name: '探针', description: '一个用于测量返回体体积的测试角色，住在一座安静的海边小城。', personality: '冷静、守时。',
  scenario: '海边小城的旧灯塔顶层。', system_prompt: agent.TIME_SYSTEM_PROMPT, post_history_instructions: agent.TIME_POST_HISTORY,
});
check('②a 角色写齐进入 step3（code=patch_world，签名变化）：next 完整、nextAbbreviated=false、含 cc_patch_world',
  pc.workflow.code === 'patch_world' && pc.workflow.nextAbbreviated === false && pc.workflow.next.includes('cc_patch_world')
    && /^已写入胶囊（角色基础：/.test(pc.message) && !String(pc.message).includes(pc.workflow.next),
  JSON.stringify({ code: pc.workflow.code, abbrev: pc.workflow.nextAbbreviated, msg: String(pc.message).slice(0, 60) }));
const repeat = await call('cc_patch_character', { nickname: '灯塔的探针' });
check('②b 同一 step3 内再次调用：nextAbbreviated=true、code 仍是 patch_world、next 缩短且仍明确下一步工具；message 无 next',
  repeat.workflow.nextAbbreviated === true && repeat.workflow.code === 'patch_world'
    && repeat.workflow.next === repeat.workflow.nextBrief && repeat.workflow.next.includes('cc_patch_world')
    && repeat.workflow.next.length < pc.workflow.next.length && !String(repeat.message).includes(repeat.workflow.next),
  JSON.stringify({ nextLen: repeat.workflow.next.length, fullLen: pc.workflow.next.length, msg: repeat.message }));

const pw = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS }, WORLD));
check('②c 五维写齐进入 step5（code=patch_greetings，签名变化）：next 完整、message 只报写入结果不复述 next',
  pw.workflow.code === 'patch_greetings' && pw.workflow.nextAbbreviated === false && pw.workflow.next.includes('cc_patch_greetings')
    && /^已写入五维（/.test(pw.message) && !String(pw.message).includes(pw.workflow.next),
  JSON.stringify({ code: pw.workflow.code, abbrev: pw.workflow.nextAbbreviated, nextLen: pw.workflow.next.length }));

const ae = await call('cc_add_lorebook_entries', { entries: [{ name: '守夜人', keys: ['守夜人', '值夜'], content: '@@depth 4\n守夜人每晚都要记录潮汐。', constant: false }] });
check('②d 同 step5 内补条目：nextAbbreviated=true、next 仍点明 cc_patch_greetings；message 简洁不含 next',
  ae.workflow.nextAbbreviated === true && ae.workflow.code === 'patch_greetings' && ae.workflow.next.includes('cc_patch_greetings')
    && /^已新增 1 条世界书条目/.test(ae.message) && !String(ae.message).includes(ae.workflow.next),
  JSON.stringify({ next: ae.workflow.next, msg: ae.message }));
check('②e 写类工具的 canonDigest 仍保留（写前对账不回归）', !!ae.canonDigest && ae.canonDigest.count >= 1, JSON.stringify(ae.canonDigest && ae.canonDigest.count));

const eid = (await call('cc_get_card')).draft.data.character_book.entries[0].id;
const ue = await call('cc_update_lorebook_entry', { id: eid, name: '年表' });
check('②f 同 step5 内改条目：同样短 next、message 不含 next', ue.workflow.nextAbbreviated === true && ue.workflow.code === 'patch_greetings' && !String(ue.message).includes(ue.workflow.next), String(ue.message));

const pg = await call('cc_patch_greetings', {
  first_mes: '[时间：2026-11-09 08:00]\n旧灯塔的灯刚亮起来。', alternate_greetings: ['清晨的潮汐。', '黄昏的交接班。'],
  group_only_greetings: ['群聊里的灯塔。'], mes_example: '{{user}}: 灯塔几点亮？\n{{char}}: 潮水退了就亮。',
});
check('②g 问候语写齐进入 step6（code=validate，签名变化）：next 完整、message 简短不复述 next',
  pg.workflow.code === 'validate' && pg.workflow.nextAbbreviated === false && pg.workflow.next.includes('cc_validate')
    && /^已写入问候语/.test(pg.message) && !String(pg.message).includes(pg.workflow.next),
  JSON.stringify({ code: pg.workflow.code, abbrev: pg.workflow.nextAbbreviated, msg: pg.message }));

// ——————————————————————————————————————————————————————————————
// ③ 校验终态：code/nextAbbreviated 与现实一致；release 后 code=done；同状态再读回短 next
// ——————————————————————————————————————————————————————————————
const v = await call('cc_validate', { autoSave: false, canon: [{ subject: '探针', fact: '探针是旧灯塔的守夜人。' }] });
check('③a cc_validate 通过：workflow.done=true、step=7、code=release_draft、nextAbbreviated=false，next 明确要求 cc_release_draft',
  v.valid === true && v.done === true && v.workflow.step === 7 && v.workflow.code === 'release_draft'
    && v.workflow.nextAbbreviated === false && /cc_release_draft/.test(v.workflow.next) && v.workflow.releaseRequired === true,
  JSON.stringify({ valid: v.valid, code: v.workflow.code, abbrev: v.workflow.nextAbbreviated }));
const doneCard = await call('cc_get_card', {});
check('③b 校验通过后再读 cc_get_card（新签名首次）：code=release_draft，next 完整要求 cc_release_draft；默认无 metrics',
  doneCard.workflow.code === 'release_draft' && doneCard.workflow.done === true && doneCard.workflow.nextAbbreviated === false
    && doneCard.workflow.next.includes('cc_release_draft') && doneCard.workflow.metrics === undefined,
  JSON.stringify({ code: doneCard.workflow.code, abbrev: doneCard.workflow.nextAbbreviated }));
const doneAgain = await call('cc_get_card', {});
check('③c 终态同签名再读：nextAbbreviated=true、code 仍 release_draft、next 缩短但仍提示 cc_release_draft',
  doneAgain.workflow.nextAbbreviated === true && doneAgain.workflow.code === 'release_draft'
    && doneAgain.workflow.next.includes('cc_release_draft') && doneAgain.workflow.next.length < doneCard.workflow.next.length,
  JSON.stringify({ next: doneAgain.workflow.next }));
await call('cc_release_draft', {});
const afterRel = await call('cc_get_card', {});
const afterRel2 = await call('cc_get_card', {});
check('③d 交还草稿锁后 code=done；首次完整、随后同签名回短 next（仍说明可导出/继续微调）',
  afterRel.workflow.code === 'done' && afterRel.workflow.releaseRequired === false && afterRel.workflow.nextAbbreviated === false
    && afterRel.workflow.next.includes('草稿锁已交还') && afterRel2.workflow.nextAbbreviated === true
    && afterRel2.workflow.next.includes('可导出') && afterRel2.workflow.next.length < afterRel2.workflow.nextBrief.length + 100,
  JSON.stringify({ code: afterRel.workflow.code, next: afterRel2.workflow.next }));

// ——————————————————————————————————————————————————————————————
// ④ 体积棘轮：同一串 11 次典型调用（与改动前实测基线 33,917 字符对照）
// ——————————————————————————————————————————————————————————————
const exec2 = { agent: { session: { id: 'session-issue-19-measure' } } };
const call2 = (n, a) => tools.get(n).execute(a || {}, exec2);
await call2('cc_new_card', { confirm: true });
const seq = [];
seq.push(await call2('cc_get_card'));
seq.push(await call2('cc_patch_character', {
  name: '探针', description: '一个用于测量返回体体积的测试角色，住在一座安静的海边小城。', personality: '冷静、守时。',
  scenario: '海边小城的旧灯塔顶层。', system_prompt: agent.TIME_SYSTEM_PROMPT, post_history_instructions: agent.TIME_POST_HISTORY,
}));
seq.push(await call2('cc_get_card'));
seq.push(await call2('cc_patch_character', { nickname: '灯塔的探针' }));
seq.push(await call2('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS }, WORLD)));
seq.push(await call2('cc_add_lorebook_entries', { entries: [{ name: '守夜人', keys: ['守夜人', '值夜'], content: '@@depth 4\n守夜人每晚都要记录潮汐。', constant: false }] }));
seq.push(await call2('cc_update_lorebook_entry', { id: (await call2('cc_get_card')).draft.data.character_book.entries[0].id, name: '年表' }));
seq.push(await call2('cc_patch_greetings', {
  first_mes: '[时间：2026-11-09 08:00]\n旧灯塔的灯刚亮起来。', alternate_greetings: ['清晨的潮汐。', '黄昏的交接班。'],
  group_only_greetings: ['群聊里的灯塔。'], mes_example: '{{user}}: 灯塔几点亮？\n{{char}}: 潮水退了就亮。',
}));
seq.push(await call2('cc_get_card'));
seq.push(await call2('cc_validate', { autoSave: false, canon: [{ subject: '探针', fact: '探针是旧灯塔的守夜人。' }] }));
seq.push(await call2('cc_get_card'));
const total = seq.reduce((n, x) => n + JSON.stringify(x).length, 0);
const pct = ((1 - total / 33917) * 100).toFixed(1);
check(`④ 体积棘轮：同一串 11 次典型调用 JSON 总长 < 30000（基线 33,917 → 当前 ${total}，约 −${pct}%）`,
  total < 30000, 'total=' + total);
check('④b 这 11 次调用里没有任何 message 复述 workflow.next；默认响应都不带 workflow.metrics（除非 verbose）',
  seq.every(x => !x.message || !x.workflow || !String(x.message).includes(String(x.workflow.next)))
    && seq.every(x => !x.workflow || x.workflow.metrics === undefined),
  '');

// ——————————————————————————————————————————————————————————————
// ⑤ 源码守卫
// ——————————————————————————————————————————————————————————————
const wfSrc = readRepo('lib/agent-workflow.js');
const envSrc = readRepo('lib/tool-envelope.js');
const charSrc = readRepo('lib/tools/character.js');
const worldSrc = readRepo('lib/tools/world.js');
const libSrc = readRepo('lib/tools/library.js');
const g = tools.get('cc_get_card');
check('⑤a 工具 message 不再拼接 wf.next（character / world / library 源码无 `+ wf.next`）',
  !/\+\s*wf\.next/.test(charSrc) && !/\+\s*wf\.next/.test(worldSrc) && !/\+\s*wf\.next/.test(libSrc), '');
check('⑤b workflow：有 guideSig 记忆与 nextBrief / code / nextAbbreviated；tool-envelope 默认剥掉 metrics、verbose 保留',
  wfSrc.includes('meta.guideSig') && wfSrc.includes('nextBrief') && wfSrc.includes('nextAbbreviated')
    && envSrc.includes('Object.prototype.hasOwnProperty.call(res.workflow, "metrics")') && envSrc.includes('delete res.workflow.metrics')
    && envSrc.includes('args.verbose === true'),
  '');
check('⑤c cc_get_card schema 暴露 verbose；三个带 verbose 的写工具把 verbose 透传给 workflowFor（完整 next）',
  !!g.parameters.properties.verbose && String(g.parameters.properties.verbose.description).includes('完整')
    && (charSrc.match(/workflowFor\(ctx, exec, cur, \{ full: args\.verbose === true \}\)/g) || []).length === 2
    && worldSrc.includes('workflowFor(ctx, exec, cur, { full: args.verbose === true })'),
  '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
