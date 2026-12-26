/**
 * 写卡前置确认门禁回归测试（0.41.0；0.41.1 起改为逐项询问）。
 *
 * 背景：0.41.0 的门禁让模型把缺失项一次性列成大段清单，用户不知道该从哪儿答。
 * 0.41.1 改为使用当前 DSH 提供的 ask_user_question（@deepseek-ai/dsh-tool-ask-user；
 * 本预设的 tool-ask-user 行未设 mode，按默认阻塞式 schema；Web 问答卡片支持选项与
 * 自由文本，回答里的 selected 与 custom 都会回传）：
 *   · 缺失项拆成小问题，一次只问一项（questions 数组只放 1 个问题），答完一项再问下一项；
 *   · 每题先给模型的具体建议选项（首项推荐并标 (Recommended)），同时接受卡片自由输入；
 *   · 不在回复正文里堆问题列表，不把缺失清单一次性倒出来；
 *   · 全部确认前不写卡、不调写工具、不自行设定/填写、不输出草稿；选项只是待确认建议。
 * persona（每轮生效）/ 5 个写工具 description / workflow.next 三处都钉住；保留 0.41.0 的
 * “缺信息先问、按项授权、写明照原样、未提及不补写”约束，旧清单式措辞不得回流。
 *
 * 工具名与 schema 已对照当前桌面版 dsh 0.3.0-rc.4 的 Host Tool 列表，以及安装树内
 * @deepseek-ai/dsh-tool-ask-user 与 @deepseek-ai/dsh-client-ui-user-questions 的源码/README 核对。
 *
 * 不做的事：不假装能自动评测真实模型行为。这里只验证提示词契约实际注册/返回的文案；
 * 真实会话里是否按此发问仍需人工复测。
 *
 * 运行：node tests/confirmation-gate.test.mjs   （全绿退出码 0）
 * 隔离：DSH_HOME / HOME / USERPROFILE 指向临时目录，CC_NO_LEGACY_ROOTS=1，跑完删除。
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, finish, readRepo } from './harness.mjs';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-confirmation-gate-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const mod = await import('../lib/agent.js');

// 工具端只注册、只调用框架自带的读路径与临时草稿；不会碰真实用户数据。
const tools = new Map();
mod.apply({
  get() { return null; },
  tools: { register(def) { tools.set(def.name, def); } },
});
const exec = { agent: { session: { id: 'session-confirmation-gate-test' } } };
const call = (name, args) => tools.get(name).execute(args || {}, exec);
const desc = (name) => String((tools.get(name) || {}).description || '');

// —— persona：从预设声明里取 prefix 正文（与 tests/persona-budget.test.mjs 同一口径）——
const patchText = readRepo('presets/cc.patch.yml').replace(/\r\n/g, '\n');
const patchLines = patchText.split('\n');
const personaAt = patchLines.findIndex((l) => /^\s*- id: persona$/.test(l));
let personaEnd = personaAt + 1;
while (personaEnd < patchLines.length) {
  const line = patchLines[personaEnd];
  if (line.trim() !== '' && line.search(/\S/) <= patchLines[personaAt].search(/\S/)) break;
  personaEnd += 1;
}
const personaBlock = patchLines.slice(personaAt, personaEnd);
const prefixAt = personaBlock.findIndex((l) => /^\s*prefix:\s*\|/.test(l));
const bodyLines = personaBlock.slice(prefixAt + 1)
  .filter((l) => l.trim() !== '' && !l.trimStart().startsWith('#'));
const bodyIndent = bodyLines.length ? Math.min(...bodyLines.map((l) => l.search(/\S/))) : 0;
const persona = bodyLines.map((l) => l.slice(bodyIndent)).join('\n').trim();

// —— ⓪ 询问组件来源：预设必须仍挂 DSH 自带的 tool-ask-user（模型侧工具名 ask_user_question）——
check('预设仍挂载 @deepseek-ai/dsh-tool-ask-user（ask_user_question 的来源）',
  /- id: tool-ask-user\s*\n\s*name: '@deepseek-ai\/dsh-tool-ask-user'/.test(patchText), '');

// —— ① persona：检查 → 逐项用询问卡片问 → 用户授权 → 再生成 ——
check('persona 把写卡前置确认标为最高优先级', persona.includes('写卡前置确认（最高优先级）'), '');
check('检查：开始写角色卡前逐项核对姓名、性别等基础信息是否写明',
  /开始写角色卡[^\n]*前，先逐项核对用户需求：姓名、性别等基础信息哪些已写明、哪些没写明/.test(persona), '');
check('询问：任一基础信息未写明就停下，用 DSH 的 ask_user_question 逐项询问并等回复',
  persona.includes('只要有一项基础信息没写明，必须停下，用 `ask_user_question` 逐项询问并等回复'), '');
check('询问期间：全部确认前不写卡 / 不调写工具 / 不自行设定或填写 / 不输出草稿',
  ['全部确认前不写卡', '不调用任何写工具', '不自行设定或填写', '不输出角色卡草稿'].every((s) => persona.includes(s)), '');
check('拆分问题：把缺失项拆成小问题，一次只问一项、一次调用只放 1 个问题',
  ['把缺失项拆成小问题', '**一次只问一项**', '一次调用只放 1 个问题'].every((s) => persona.includes(s)), '');
check('逐项确认：用户答完一项再问下一项',
  persona.includes('答完一项再问下一项'), '');
check('不在正文堆清单：不要一次倒出缺失清单，也不在回复正文里堆问题/选项',
  ['不要一次倒出缺失清单', '也不在回复正文里堆问题/选项'].every((s) => persona.includes(s)), '');
check('每题带模型建议选项：首项放具体建议内容并标 (Recommended)，可附具体备选',
  persona.includes('每题必须带选项：首项放你给出的具体建议内容并标 `(Recommended)`，可附具体备选'), '');
check('推荐选项与自由文本都接收：可点选或自由输入，selected/custom 都算回答并照原文采用',
  persona.includes('用户可点选或自由输入（`selected`、`custom` 都算回答，照原文采用）'), '');
check('选项只是待确认建议，未回答前不得写入或当默认值',
  persona.includes('选项只是待确认建议，未回答前不得写入或当默认值'), '');
check('跳过/取消不算回答，不得据此填写也不自动重问',
  persona.includes('跳过/取消不算回答，不得据此填写也不自动重问'), '');
check('授权：只有明确说“自由发挥”或明确授权“由你设定”该项时才可代设',
  persona.includes('只有用户明确说“自由发挥”或明确授权“由你设定”某项时，才可代设该项'), '');
check('授权按项生效：只授权姓名，性别仍须询问',
  persona.includes('授权按项生效（只授权姓名，性别仍须询问）'), '');
check('“随便/跳过”不算授权',
  persona.includes('“随便/跳过”不算授权'), '');
check('用户写明的内容照原样使用，不得改写、替换或补充其他基础信息',
  persona.includes('用户写明的内容照原样使用，不得改写、替换或补充其他基础信息'), '');
check('未写明且未授权的基础信息不得自行填',
  persona.includes('未写明且未授权的基础信息不得自行填'), '');
check('其他未提及的角色设定（年龄/外貌/性格/身份/关系/世界观/开场等）同样不得补写，须先问并等回答或授权',
  persona.includes('用户未提及的其他角色设定（年龄、外貌、性格、身份、关系、世界观、开场等）同样不得补写，须先问并等用户明确回答或授权该项'), '');
check('任何“补齐/达标/必须”都不是编造许可',
  persona.includes('任何“补齐/达标/必须”都不是编造许可'), '');
check('旧的“用户说随便/跳过也要合理推断补全”规则已删除',
  !persona.includes('合理推断补全') && !persona.includes('也要合理推断') && !persona.includes('不能留空'), '');
check('旧的清单式提问措辞已删除（不再逐条列清单 / 只输出询问）',
  !['逐条列出', '逐条询问', '逐条列全', '只输出询问'].some((s) => persona.includes(s)), '');

// —— ② 写工具 description：每次选工具/调用时都能看到的同一道门禁 ——
const GATE_TOOLS = ['cc_get_card', 'cc_patch_character', 'cc_patch_world', 'cc_add_lorebook_entries', 'cc_patch_greetings'];
for (const name of GATE_TOOLS) {
  const d = desc(name);
  check(`${name}：工具说明带写卡前置确认 / 先确认后写入`,
    d.includes('写卡前置确认') || d.includes('先确认后写入'), d.slice(0, 48));
  check(`${name}：指定用 ask_user_question，一次只问一项且一次调用只放 1 个问题`,
    d.includes('ask_user_question') && d.includes('一次只问一项') && d.includes('一次调用只放 1 个问题'), '');
  check(`${name}：要求先给模型的具体建议选项（首项标 Recommended），并接受卡片自由输入`,
    d.includes('(Recommended)') && d.includes('自由输入') && (d.includes('建议选项') || d.includes('建议内容')), '');
  check(`${name}：要求答完一项再问下一项，不一次倒出缺失清单`,
    d.includes('答完一项再问下一项') && (d.includes('不要一次倒出') || d.includes('不要把缺失清单一次性倒出来') || d.includes('不要把缺失')) , '');
  check(`${name}：用户写明的内容照原样用，不得改写、替换或补充`,
    d.includes('不得改写、替换或补充'), '');
  check(`${name}：未提及的内容不得补写、不得编造或凑数（达标不是编造许可）`,
    d.includes('未提及') && /不得/.test(d) && /补写|编造|凑数/.test(d), '');
  check(`${name}：不再有“拿到偏好后再填/写/生成”的弱确认诱导`,
    !/拿到.{0,4}偏好后再/.test(d), '');
  check(`${name}：旧的“逐条列出/逐条询问/先逐条问”清单式措辞已移除`,
    !/逐条列出|逐条询问|先逐条问|逐条列全/.test(d), '');
}
check('cc_get_card：门禁用 ask_user_question 逐项问；把缺失项拆成小问题、一次只问一项，不把清单倒出来',
  desc('cc_get_card').includes('用 `ask_user_question` 逐项询问并等回复')
    && desc('cc_get_card').includes('一次只问一项')
    && desc('cc_get_card').includes('不要把缺失清单一次性倒出来，也不在回复正文里堆问题列表'), '');
check('cc_get_card：全部确认前不调写工具、不自行设定、不输出草稿；跳过/取消不算回答',
  desc('cc_get_card').includes('全部确认前不调用任何写工具、不自行设定或填写、不输出角色卡草稿；跳过/取消不算回答'), '');
check('cc_get_card：选项只是待确认建议，未回答前不得写入或当默认值',
  desc('cc_get_card').includes('选项只是待确认建议，未回答前不得写入或当默认值'), '');
check('cc_patch_character：缺任一项就用 ask_user_question 逐项问；不得自行起名、设性别或补写未提及的设定',
  desc('cc_patch_character').includes('缺任一项就用 `ask_user_question` 逐项询问')
    && desc('cc_patch_character').includes('不得自行起名、设性别或补写用户未提及的设定'), '');
check('cc_patch_character：授权按项生效，“随便/跳过”不算授权',
  desc('cc_patch_character').includes('授权按项生效') && desc('cc_patch_character').includes('“随便/跳过”不算授权'), '');
check('cc_patch_world：不再一次问“哪几维最想展开？有无私设要加？”两个问题',
  !desc('cc_patch_world').includes('哪几维最想展开？有无私设要加？')
    && desc('cc_patch_world').includes('先问“最想先展开哪一维？”'), '');
check('cc_patch_greetings：逐项问清开场场景/关系阶段/群聊与私聊区分/起始时间，一次只问一项',
  desc('cc_patch_greetings').includes('逐项问清开场场景/关系阶段/群聊与私聊区分/起始时间')
    && desc('cc_patch_greetings').includes('一次只问一项'), '');
check('cc_validate：失败后也用 ask_user_question 逐项确认，不替用户编造设定',
  desc('cc_validate').includes('用 `ask_user_question` 逐项与用户确认还缺什么')
    && desc('cc_validate').includes('一次只问一项')
    && desc('cc_validate').includes('不替用户编造设定'), '');
check('cc_validate：canon 只归纳用户已确认的内容，不新增设定',
  desc('cc_validate').includes('只归纳用户已确认的内容，不新增设定'), '');

// —— ③ workflow.next：每次工具返回都会重新给模型看的“下一步” ——
let r = await call('cc_get_card');
const step2Next = String((r.workflow && r.workflow.next) || '');
check('空卡 workflow.next 指向 cc_patch_character 且先过前置确认',
  r.workflow.step === 2 && step2Next.includes('cc_patch_character') && step2Next.includes('写卡前置确认'), step2Next.slice(0, 80));
check('workflow.next：逐项核对姓名/性别等基础信息；缺了用 ask_user_question 把缺失项拆成小问题逐项确认',
  ['姓名、性别等基础信息', 'ask_user_question', '把缺失项拆成小问题逐项确认', '等用户回复'].every((s) => step2Next.includes(s)), '');
check('workflow.next：一次只问一项（一次调用只放 1 个问题），答完一项再问下一项',
  ['一次只问一项（一次调用只放 1 个问题）', '答完一项再问下一项'].every((s) => step2Next.includes(s)), '');
check('workflow.next：先给具体建议选项（首项标 Recommended），也接受卡片自由输入（selected/custom 都算回答）',
  ['先给具体建议选项', '(Recommended)', '自由输入', 'selected、custom 都算回答'].every((s) => step2Next.includes(s)), '');
check('workflow.next：不把缺失清单一次倒出来，不在回复正文里堆问题/选项',
  ['不要把缺失清单一次性倒出来', '也不在回复正文里堆问题/选项'].every((s) => step2Next.includes(s)), '');
check('workflow.next：全部确认前不得调写工具 / 自行设定或填写 / 输出角色卡草稿',
  ['全部确认前不得调用任何写工具', '不得自行设定或填写', '不得输出角色卡草稿'].every((s) => step2Next.includes(s)), '');
check('workflow.next：选项只是待确认建议；跳过/取消不算回答',
  ['选项只是待确认建议，未回答前不得写入或当默认值', '跳过/取消不算回答'].every((s) => step2Next.includes(s)), '');
check('workflow.next：明确授权才可代设、授权按项生效、随便/跳过不算授权',
  step2Next.includes('明确说“自由发挥/由你设定”才可代设该项')
    && step2Next.includes('授权按项生效（只授权姓名时性别仍须询问；“随便/跳过”不算授权）'), '');
check('workflow.next：写明内容照原样用；未写明/未提及且未授权的不得填/补写；达标不是编造许可',
  ['照原样用', '不得改写、替换或补充', '未写明且未获授权的基础信息不得自行填', '用户未提及的其他角色设定同样不得补写', '都不是编造许可'].every((s) => step2Next.includes(s)), '');
check('旧的第 2 步 next（逐条列出缺什么 / 只输出询问）已被替换',
  !step2Next.includes('逐条列出缺什么') && !step2Next.includes('只输出询问') && !step2Next.includes('先与用户讨论角色定位'), '');

r = await call('cc_patch_character', {
  name: '前置确认测试卡', description: '仅用于回归验证工作流返回的提示，不进入任何真实角色库。',
  personality: '保持安静。', scenario: '隔离测试环境。',
});
const step3Next = String((r.workflow && r.workflow.next) || '');
check('角色写入后 workflow.next 指向 cc_patch_world，并要求五维只写用户提供/授权的内容',
  r.workflow.step === 3 && step3Next.includes('cc_patch_world') && step3Next.includes('只写用户明确提供或对相应维度明确授权'), step3Next.slice(0, 80));
check('world 的 next：用 ask_user_question 逐项问、一次只问一项，先给建议选项并接受自由输入',
  ['ask_user_question', '一次只问一项', '先给具体建议选项', '(Recommended)', '自由输入', '答完再问下一项'].every((s) => step3Next.includes(s)), '');
check('world 的 next：未提及且未授权的不补写、不凑数；写明内容照原样用；基础信息未确认先回到前置确认',
  ['未提及且未授权的不得补写、不凑数', '照原样用', '不得改写、替换或补充', '若姓名、性别等基础信息尚未经用户写明或授权，先回到前置确认'].every((s) => step3Next.includes(s)), '');

// 0.43.0（Issue #25）：自动条目满 5 条时结构已完成（step 5 → 问候语），不再停在第 4 步催手动条目。
// 这里先用 autoLorebook:false 让世界书为空，才能测到「结构未齐 → 第 4 步」的确认门禁文案；随后重建自动条目。
const FIVE_DIMS = {
  timeline: '测试纪元年表只用于验证流程提示。', factions: '测试势力只用于验证流程提示。',
  geo: '测试地点只用于验证流程提示。', power: '测试力量体系只用于验证流程提示。',
  daily: '测试日常只用于验证流程提示。',
};
r = await call('cc_patch_world', Object.assign({ autoLorebook: false }, FIVE_DIMS));
const step4Next = String((r.workflow && r.workflow.next) || '');
check('五维齐、世界书结构未齐（0 条）时 workflow.next 指向 cc_add_lorebook_entries（先确认后写入），并给出准确缺项',
  r.workflow.step === 4 && r.workflow.structuralReady === false && r.workflow.manualLoreCount === 0
    && step4Next.includes('cc_add_lorebook_entries') && step4Next.includes('还差 5 条'), step4Next.slice(0, 120));
check('lore 的 next：用 ask_user_question 逐项问、一次只问一项，先给建议选项并接受自由输入',
  ['ask_user_question', '一次只问一项', '先给具体建议选项', '(Recommended)', '自由输入', '逐项问用户想补哪些条目/触发词/常驻偏好'].every((s) => step4Next.includes(s)), '');
check('lore 的 next：等用户明确回答/授权；未授权不得补写或为凑条数编造；写明内容照原样用',
  ['等用户明确回答或对相应内容明确授权', '未提及且未授权的不得补写', '不得为凑条数编造', '照原样用'].every((s) => step4Next.includes(s)), '');

r = await call('cc_validate', {});
check('validate 的世界书缺口提示也用 ask_user_question 逐项问用户、先获明确授权再补，不诱导直接编造',
  Array.isArray(r.errors) && r.errors.some((e) => e.includes('世界书未齐') && e.includes('还差 5 条') && e.includes('ask_user_question') && e.includes('逐项问用户') && e.includes('不得自行编造')),
  (r.errors || []).find((e) => e.includes('世界书')) || '');

// 重建自动条目：5 条（含装饰器与常驻条目）→ 结构达标，直接进入第 5 步；手动共创只作提示。
r = await call('cc_patch_world', Object.assign({ autoLorebook: true }, FIVE_DIMS));
check('自动条目补齐到 5 条后 structuralReady=true、直接进入第 5 步（共创只作提示，不阻塞）',
  r.workflow.step === 5 && r.workflow.structuralReady === true && r.workflow.state.lore === 'ok'
    && r.workflow.coCreationPending === true && String(r.workflow.next).includes('cc_patch_greetings'),
  JSON.stringify({ step: r.workflow.step, structuralReady: r.workflow.structuralReady, coCreationPending: r.workflow.coCreationPending }));

r = await call('cc_add_lorebook_entries', {
  entries: [{ name: '前置确认测试条目', keys: ['前置确认测试'], content: '@@depth 4\n仅用于验证流程提示的测试条目。' }],
});
const step5Next = String((r.workflow && r.workflow.next) || '');
check('世界书齐后 workflow.next 指向 cc_patch_greetings',
  r.workflow.step === 5 && step5Next.includes('cc_patch_greetings'), step5Next.slice(0, 90));
check('greetings 的 next：用 ask_user_question 逐项问、一次只问一项，先给建议选项并接受自由输入',
  ['ask_user_question', '一次只问一项', '先给具体建议选项', '(Recommended)', '自由输入', '逐项问用户开场场景/关系阶段/群聊与私聊区分/故事起始时间'].every((s) => step5Next.includes(s)), '');
check('greetings 的 next：不一次列出全部问题；未提及的问候语/示例不得补写、凑条数；写明内容照原样用',
  ['答完一项再问下一项', '不要一次列出全部问题', '未提及且未授权的问候语/示例不得补写', '不得为凑条数编造', '照原样用'].every((s) => step5Next.includes(s)), '');
check('gate：不再出现旧的清单式提问 / “随便/跳过也要合理推断补全”文案',
  ![step2Next, step3Next, step4Next, step5Next].some((n) => /逐条列出|逐条询问|先逐条问|只输出询问|合理推断补全|不能留空/.test(n)), '');

r = await call('cc_patch_greetings', {
  first_mes: '[时间：2026-01-01 08:00]\n仅用于回归验证的开场白。',
  alternate_greetings: ['仅用于回归验证的备选一。', '仅用于回归验证的备选二。'],
  group_only_greetings: ['仅用于回归验证的群聊开场。'],
});
check('补全问候语后 workflow.next 指向第 6 步 cc_validate（原六步流程仍成立）',
  r.workflow.step === 6 && String(r.workflow.next || '').includes('cc_validate'), String(r.workflow.next || '').slice(0, 80));

rmSync(tmpHome, { recursive: true, force: true });
finish();
