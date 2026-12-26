/**
 * GitHub Issue #25 回归测试（0.43.0）。
 *
 * 现象：`cc_patch_world({ autoLorebook: true, loreKeys })` 生成 5 条带实体触发词/装饰器的自动条目后，
 *   workflow 仍把世界书标成 partial，并催模型补「手动共创条目」才能校验 —— 与「未授权不得编造」冲突。
 * 修法：世界书「结构完成」与「共创」拆开 ——
 *   · `structuralReady` / `state.lore` 只看 validate 的硬门槛（合计 ≥5 条）；
 *   · `coCreationPending`（无手动条目且自动条目也没有实体触发词）只作提示，不阻塞校验；
 *   · `loreGaps` 给出准确缺项（条数差额 / constant / @@decorator / 泛词 keys / 预算），非阻塞项不拦流程；
 *   · persona / 工具 description / 客户端进度徽章同步新口径。
 *
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issue-25.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-25-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-25' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);
const desc = (n) => String((tools.get(n) || {}).description || '');

const WORLD5 = {
  timeline: '失色之年后旧钟楼停止报时，城里人靠估时过日子。',
  factions: '时序观测站与市档案馆共同维护旧钟楼的记录。',
  geo: '旧钟楼立在广场北侧，校准井在其地下。',
  power: '时砂能让短暂的偏差被读出来，但无法改变已经发生的事。',
  daily: '值班的人习惯用热可可配交接班记录。',
};
const KEYS5 = {
  timeline: ['失色之年', '旧钟楼'],
  factions: ['时序观测站', '市档案馆'],
  geo: ['旧钟楼', '校准井'],
  power: ['时砂'],
  daily: ['热可可', '交接班'],
};

async function fillCharacter() {
  await call('cc_patch_character', {
    name: '试作角色',
    description: '旧钟楼的守钟人，谨慎而守时。',
    personality: '冷静、守时。',
    scenario: '旧钟楼顶层。',
    system_prompt: agent.TIME_SYSTEM_PROMPT,
    post_history_instructions: agent.TIME_POST_HISTORY,
  });
}
async function fillGreetings() {
  return call('cc_patch_greetings', {
    first_mes: '[时间：2026-11-09 08:00]\n旧钟楼的钟声刚响过。',
    alternate_greetings: ['清晨的校准。', '黄昏的交接班。'],
    group_only_greetings: ['群聊里的旧钟楼。'],
  });
}

// ——————————————————————————————————————————————————————————————
// ① 实测场景：自动条目 + 显式 loreKeys，无任何手动条目 → 结构已齐可直接校验
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
let r = await call('cc_patch_world', Object.assign({ autoLorebook: true, loreKeys: KEYS5 }, WORLD5));
check('①a 5 条自动条目 + 显式 loreKeys、0 条手动条目：structuralReady=true / state.lore=ok / 不再标 partial',
  r.workflow.structuralReady === true && r.workflow.state.lore === 'ok' && r.workflow.loreTotal === 5
    && r.workflow.manualLoreCount === 0 && r.workflow.manualLoreTotal === 0,
  JSON.stringify({ ready: r.workflow.structuralReady, state: r.workflow.state, total: r.workflow.loreTotal, manual: r.workflow.manualLoreCount }));
check('①b 用户提供/确认的 loreKeys 计入共创口径：coCreationPending=false（不再被当「未共创」）',
  r.workflow.coCreationPending === false && r.workflow.coCreationHint === '',
  JSON.stringify({ pending: r.workflow.coCreationPending, hint: r.workflow.coCreationHint }));
check('①c 结构达标直接进入第 5 步（问候语），next 不再要求 cc_add_lorebook_entries、不再提「手动条目满足共创」',
  r.workflow.step === 5 && r.workflow.readyToValidate === false
    && /cc_patch_greetings/.test(r.workflow.next)
    && !/cc_add_lorebook_entries/.test(r.workflow.next)
    && !/仍需手动条目满足共创|不满足共创要求|共创要求/.test(r.workflow.next),
  String(r.workflow.next).slice(0, 140));
check('①d 结构齐全且带装饰器/常驻无其他缺项：loreGaps 为空（不误报）',
  Array.isArray(r.workflow.loreGaps) && r.workflow.loreGaps.length === 0,
  JSON.stringify(r.workflow.loreGaps));

r = await fillGreetings();
check('①e 补完问候语后 step=6 / readyToValidate=true，可进入 cc_validate',
  r.workflow.step === 6 && r.workflow.readyToValidate === true && /cc_validate/.test(r.workflow.next)
    && r.workflow.structuralReady === true && r.workflow.coCreationPending === false,
  JSON.stringify({ step: r.workflow.step, ready: r.workflow.readyToValidate, next: String(r.workflow.next).slice(0, 80) }));

const gc = await call('cc_get_card');
check('①f cc_get_card 的 workflow 同样带 structuralReady / coCreationPending / loreGaps / coCreationHint',
  gc.workflow && gc.workflow.structuralReady === true && gc.workflow.coCreationPending === false
    && Array.isArray(gc.workflow.loreGaps) && typeof gc.workflow.coCreationHint === 'string',
  JSON.stringify({ structuralReady: gc.workflow && gc.workflow.structuralReady, coCreationPending: gc.workflow && gc.workflow.coCreationPending }));

const val = await call('cc_validate', {
  autoSave: false,
  canon: [{ subject: '试作角色', fact: '试作角色是旧钟楼的守钟人。' }],
});
check('①g 没有任何手动条目也能通过 cc_validate：valid/done=true、step=7，errors 无世界书/共创项',
  val.valid === true && val.done === true && val.workflow.step === 7
    && val.errors.length === 0
    && !(val.warnings || []).some(w => /共创提示/.test(w)),
  JSON.stringify({ valid: val.valid, errors: val.errors, warnings: (val.warnings || []).slice(0, 5) }));
check('①h cc_validate 顶层与 workflow 均回传新字段',
  val.structuralReady === true && val.coCreationPending === false
    && val.workflow.structuralReady === true && val.workflow.coCreationPending === false,
  JSON.stringify({ top: { structuralReady: val.structuralReady, coCreationPending: val.coCreationPending } }));

// ——————————————————————————————————————————————————————————————
// ② 纯自动、未传 loreKeys、无手动条目 → 共创只提示，不阻塞校验
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', Object.assign({ autoLorebook: true }, WORLD5));
check('②a 5 条自动条目（只有维度名兜底）+ 0 手动：structuralReady=true，共创只标 coCreationPending=true',
  r.workflow.structuralReady === true && r.workflow.state.lore === 'ok'
    && r.workflow.coCreationPending === true
    && /共创提示（不阻塞）/.test(String(r.workflow.coCreationHint || '')),
  JSON.stringify({ ready: r.workflow.structuralReady, pending: r.workflow.coCreationPending, hint: r.workflow.coCreationHint }));
check('②b 泛词 keys 进 loreGaps（准确缺项），但不再挡住流程：step=5 且 next 指向问候语',
  r.workflow.step === 5 && /cc_patch_greetings/.test(r.workflow.next)
    && r.workflow.loreGaps.some(g => /^5 条自动条目仍只用维度名/.test(g)),
  JSON.stringify({ step: r.workflow.step, gaps: r.workflow.loreGaps }));
check('②c 第 5 步 next 附带共创提示（只提示、不催补），且不出现 cc_add_lorebook_entries',
  /共创提示（不阻塞）/.test(r.workflow.next) && !/cc_add_lorebook_entries/.test(r.workflow.next),
  String(r.workflow.next).slice(-140));

r = await fillGreetings();
check('②d 补完问候语 → step=6，next 列出非阻塞缺项（准确点名维度名兜底）并再次给共创提示',
  r.workflow.step === 6 && r.workflow.readyToValidate === true
    && /世界书非阻塞缺项/.test(r.workflow.next) && /自动条目仍只用维度名/.test(r.workflow.next)
    && /共创提示（不阻塞）/.test(r.workflow.next),
  String(r.workflow.next).slice(-220));

const val2 = await call('cc_validate', {
  autoSave: false,
  canon: [{ subject: '试作角色', fact: '试作角色是旧钟楼的守钟人。' }],
});
check('②e 纯自动世界书通过 cc_validate：valid/done=true、step=7；共创只在 warnings 提示（不阻塞）',
  val2.valid === true && val2.done === true && val2.workflow.step === 7
    && val2.coCreationPending === true && val2.workflow.coCreationPending === true
    && !val2.errors.some(e => /共创|世界书/.test(e))
    && (val2.warnings || []).some(w => /共创提示（不阻塞）/.test(w)),
  JSON.stringify({ valid: val2.valid, pending: val2.coCreationPending, errors: val2.errors, warn: (val2.warnings || []).filter(w => /共创/.test(w)) }));

// ——————————————————————————————————————————————————————————————
// ③ 结构未齐：五维只填 3 项 → 自动条目 3 条；缺项准确，validate 报结构 error
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
r = await call('cc_patch_world', {
  autoLorebook: true,
  timeline: WORLD5.timeline, factions: WORLD5.factions, geo: WORLD5.geo,
});
check('③a 五维 3 项 → 自动条目 3 条：structuralReady=false / state.lore=partial / 仍在第 4 步',
  r.workflow.structuralReady === false && r.workflow.state.lore === 'partial'
    && r.workflow.step === 4 && r.workflow.readyToValidate === false && r.workflow.loreTotal === 3,
  JSON.stringify({ ready: r.workflow.structuralReady, state: r.workflow.state, step: r.workflow.step, total: r.workflow.loreTotal }));
check('③b loreGaps 准确点名「合计 3 条、至少 5 条、还差 2 条」与「缺至少 1 条 constant」（不笼统催共创）',
  r.workflow.loreGaps.some(g => /世界书合计 3 条/.test(g) && /至少需要 5 条/.test(g) && /还差 2 条/.test(g))
    && r.workflow.loreGaps.some(g => /缺至少 1 条 constant 常驻条目/.test(g))
    && !r.workflow.loreGaps.some(g => /共创/.test(g)),
  JSON.stringify(r.workflow.loreGaps));
check('③c 第 4 步 next 指向 cc_add_lorebook_entries，保留写卡前置确认门禁，并给出准确缺项',
  /cc_add_lorebook_entries/.test(r.workflow.next) && r.workflow.next.includes('ask_user_question')
    && r.workflow.next.includes('一次只问一项') && r.workflow.next.includes('还差 2 条')
    && r.workflow.next.includes('不得为凑条数编造'),
  String(r.workflow.next).slice(0, 160));

const g3 = await fillGreetings();
check('③d 问候语写齐也不能越过结构硬门槛：仍停在第 4 步；cc_patch_greetings 的 warning 准确报结构缺口，不再提共创门槛',
  g3.workflow.step === 4 && g3.workflow.structuralReady === false
    && (g3.warnings || []).some(w => /世界书结构未齐/.test(w) && /还差 2 条/.test(w))
    && !(g3.warnings || []).some(w => /至少 1 条共创|未达.*共创/.test(w)),
  JSON.stringify({ step: g3.workflow.step, warnings: (g3.warnings || []).filter(w => /世界书/.test(w)) }));

const val3 = await call('cc_validate', { autoSave: false });
check('③e validate 按结构判 error：卡内 3 + 共享 0 = 合计 3、还差 2 条，并指引用 ask_user_question 逐项确认',
  val3.valid === false
    && val3.errors.some(e => e.includes('卡内 3 条 + 共享书 0 条 = 合计 3 条') && e.includes('还差 2 条') && e.includes('ask_user_question') && e.includes('不得自行编造'))
    && !val3.errors.some(e => /共创/.test(e)),
  JSON.stringify(val3.errors));

r = await call('cc_add_lorebook_entries', { entries: [
  { name: '旧钟楼', keys: ['旧钟楼', '钟楼'], content: '@@depth 4\n旧钟楼立在广场北侧。', constant: false },
  { name: '值守总则', keys: [], content: '@@position after_desc\n值守时必须记录交接班。', constant: true },
] });
check('③f 用户授权后补 2 条条目（合计 5 条、含常驻）→ structuralReady=true、进入第 6 步；泛词 keys 仍作为非阻塞缺项保留',
  r.workflow.structuralReady === true && r.workflow.state.lore === 'ok' && r.workflow.step === 6
    && r.workflow.readyToValidate === true && r.workflow.manualLoreCount === 2
    && r.workflow.coCreationPending === false
    && !r.workflow.loreGaps.some(g => /世界书合计|缺至少 1 条 constant/.test(g))
    && r.workflow.loreGaps.some(g => /^3 条自动条目仍只用维度名/.test(g)),
  JSON.stringify({ state: r.workflow.state, step: r.workflow.step, gaps: r.workflow.loreGaps }));

const val4 = await call('cc_validate', {
  autoSave: false,
  canon: [{ subject: '试作角色', fact: '试作角色是旧钟楼的守钟人。' }],
});
check('③g 补结构后 validate 通过；泛词 keys 仅 warning（不阻塞）',
  val4.valid === true && val4.done === true && val4.workflow.step === 7
    && (val4.warnings || []).some(w => /维度名/.test(w)),
  JSON.stringify({ valid: val4.valid, errors: val4.errors }));

// ——————————————————————————————————————————————————————————————
// ④ 结构条数够但缺 constant / @@decorator：给出准确缺项、仍不阻塞校验（保持原 warning 级严格度）
// ——————————————————————————————————————————————————————————————
await call('cc_new_card', { confirm: true });
await fillCharacter();
await call('cc_patch_world', Object.assign({ autoLorebook: false }, WORLD5));
r = await call('cc_add_lorebook_entries', { entries: [
  { name: '年表', keys: ['失色之年'], content: '失色之年后旧钟楼停止报时。' },
  { name: '势力', keys: ['时序观测站'], content: '时序观测站维护旧钟楼记录。' },
  { name: '地理', keys: ['校准井'], content: '校准井在旧钟楼地下。' },
  { name: '力量', keys: ['时砂'], content: '时砂能读出短暂偏差。' },
  { name: '日常', keys: ['热可可'], content: '值班的人爱喝热可可。' },
] });
check('④a 5 条手动条目不缺条数：structuralReady=true、coCreationPending=false（有手动条目）',
  r.workflow.structuralReady === true && r.workflow.state.lore === 'ok' && r.workflow.coCreationPending === false,
  JSON.stringify({ ready: r.workflow.structuralReady, pending: r.workflow.coCreationPending }));
check('④b loreGaps 准确点出「缺 constant」与「缺 @@decorator」，不再说条数不够',
  r.workflow.loreGaps.some(g => /缺至少 1 条 constant 常驻条目/.test(g))
    && r.workflow.loreGaps.some(g => /缺 @@decorator 装饰器/.test(g))
    && !r.workflow.loreGaps.some(g => /还差 \d+ 条/.test(g)),
  JSON.stringify(r.workflow.loreGaps));

r = await fillGreetings();
check('④c step=6 的 next 把两项缺项列为「非阻塞缺项（建议补，不补也可直接校验）」',
  r.workflow.step === 6 && r.workflow.readyToValidate === true
    && /世界书非阻塞缺项/.test(r.workflow.next)
    && /缺至少 1 条 constant 常驻条目/.test(r.workflow.next)
    && /缺 @@decorator 装饰器/.test(r.workflow.next),
  String(r.workflow.next).slice(-200));

const val5 = await call('cc_validate', { autoSave: false });
check('④d validate 仍按原严格度通过（valid=true），constant/@@decorator 只在 warnings 里准确提示，不升级成 error',
  val5.valid === true && val5.done === true
    && !val5.errors.some(e => /constant|decorator/.test(e))
    && (val5.warnings || []).some(w => /constant 常驻条目/.test(w))
    && (val5.warnings || []).some(w => /@@decorator/.test(w))
    && val5.workflow.structuralReady === true && val5.workflow.state.lore === 'ok',
  JSON.stringify({ valid: val5.valid, errors: val5.errors, warn: (val5.warnings || []).filter(w => /constant|decorator/.test(w)) }));

// ——————————————————————————————————————————————————————————————
// ⑤ 源码 / 文案守卫：persona、工具 description、客户端进度徽章同步新口径
// ——————————————————————————————————————————————————————————————
const patch = readRepo('presets/cc.patch.yml');
const workflowSrc = readRepo('lib/agent-workflow.js');
const analysisSrc = readRepo('lib/tools/analysis.js');
const clientSrc = readRepo('src/client/072-s7.3-workshop-form.js');
const clientBuild = readRepo('lib/client.js');

check('⑤a persona 第 4 步不再要求「至少 1 条是你与用户共创的（纯 autoLorebook 不算）」，改为结构不足才补、不为凑数硬补',
  !patch.includes('至少 1 条是你与用户共创的') && !patch.includes('纯 autoLorebook 不算')
    && /4\) cc_add_lorebook_entries — 仅世界书合计不足 5 条/.test(patch)
    && patch.includes('不为凑数硬补') && patch.includes('自动条目已达标可直接进入下一步')
    && patch.includes('严禁跳过 3 步、或世界书合计未达 5 条就写问候语'),
  '');
check('⑤b cc_add_lorebook_entries description 标为按需、不再写「必调」或补共创；仍保留写卡前置确认门禁',
  !/必调/.test(desc('cc_add_lorebook_entries'))
    && desc('cc_add_lorebook_entries').includes('只在世界书结构未齐（合计 <5 条）或用户明确想补条目时调用')
    && desc('cc_add_lorebook_entries').includes('不要为凑数硬补')
    && desc('cc_add_lorebook_entries').includes('写卡前置确认')
    && desc('cc_patch_world').includes('workflow.next'),
  desc('cc_add_lorebook_entries').slice(0, 90));
check('⑤c 工具源码：旧的「未完成共创」error 与 manualLoreTotal 门槛已移除；workflow 用 structuralReady + coCreationPending + loreGaps',
  !analysisSrc.includes('未完成共创') && !analysisSrc.includes('至少再补 1 条')
    && analysisSrc.includes('wf.structuralReady') && analysisSrc.includes('wf.coCreationPending')
    && workflowSrc.includes('const structuralReady = loreTotal >= 5')
    && workflowSrc.includes('const coCreationPending = userManualTotal === 0 && autoEntityCount === 0')
    && !/loreTotal >= 5 && manualLoreTotal >= 1/.test(workflowSrc),
  '');
check('⑤d 客户端进度徽章：世界书完成只按条数三态（three(entries.length,5)），不再要求 manual>=1；产物已重建',
  clientSrc.includes('state: three(entries.length,5)') && !/entries\.length>=5 && manual>=1/.test(clientSrc)
    && clientBuild.includes('state: three(entries.length,5)') && !/entries\.length>=5 && manual>=1/.test(clientBuild),
  '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
