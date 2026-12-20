/**
 * 写卡前置确认门禁回归测试（0.41.0）。
 *
 * 背景：模型写角色卡时会未经确认自行编造角色姓名、性别等基础信息。只在 persona 里
 * 加一句“先问用户”不够：工具说明和 workflow.next 里的“补齐/达标/拿到偏好后再填”
 * 会与它相互稀释。本文件把四层提示词钉在一起：
 *   ① persona（每轮生效）：检查 → 逐条询问 → 按项授权 → 再生成；
 *   ② 第 1/2/3/4/5 步写工具的 description（模型选工具时可见）；
 *   ③ workflow.next（每次工具返回都会重新注入）；
 *   ④ 旧的冲突规则（“用户说随便/跳过也要合理推断补全”）不得回流。
 *
 * 不做的事：不假装能自动评测真实模型行为。这里只验证提示词契约实际注册/返回的文案
 * 含有门禁，且旧诱导语已删除。真实会话里模型是否遵守，需按 README/ROADMAP 的人工场景复核。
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

// —— ① persona：检查 → 询问 → 用户授权 → 再生成 ——
check('persona 把写卡前置确认标为最高优先级', persona.includes('写卡前置确认（最高优先级）'), '');
check('检查：开始写角色卡前逐项核对姓名、性别等基础信息是否写明',
  /开始写角色卡[^\n]*前，先逐项核对用户需求：姓名、性别等基础信息哪些已写明、哪些没写明/.test(persona), '');
check('询问：任一基础信息未写明就停下，逐条列出缺什么、请用户提供什么并等回复',
  persona.includes('只要有一项基础信息没写明，必须停下，逐条列出缺什么、请用户提供什么并等回复'), '');
check('询问期间：不写卡 / 不调写工具 / 不自行设定或填写 / 不输出草稿，只输出询问',
  ['回复前不写卡', '不调用任何写工具', '不自行设定或填写', '不输出角色卡草稿，只输出询问'].every((s) => persona.includes(s)), '');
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

// —— ② 写工具 description：每次选工具/调用时都能看到的同一道门禁 ——
const GATE_TOOLS = ['cc_get_card', 'cc_patch_character', 'cc_patch_world', 'cc_add_lorebook_entries', 'cc_patch_greetings'];
for (const name of GATE_TOOLS) {
  const d = desc(name);
  check(`${name}：工具说明带写卡前置确认 / 先确认后写入`,
    d.includes('写卡前置确认') || d.includes('先确认后写入'), d.slice(0, 48));
  check(`${name}：用户写明的内容照原样用，不得改写、替换或补充`,
    d.includes('不得改写、替换或补充'), '');
  check(`${name}：未提及的内容不得补写、不得编造或凑数（达标不是编造许可）`,
    d.includes('未提及') && /不得/.test(d) && /补写|编造|凑数/.test(d), '');
  check(`${name}：不再有“拿到偏好后再填/写/生成”的弱确认诱导`,
    !/拿到.{0,4}偏好后再/.test(d), '');
}
check('cc_get_card：门禁阶段等用户回复，不调写工具、不自行设定、不输出草稿，只输出询问',
  desc('cc_get_card').includes('回复前不调用任何写工具、不自行设定或填写、不输出角色卡草稿、只输出询问'), '');
check('cc_patch_character：缺任一项先逐条询问并等回复；不得自行起名、设性别或补写未提及的设定',
  desc('cc_patch_character').includes('缺任一项先逐条询问并等用户回复，不得自行起名、设性别或补写用户未提及的设定'), '');
check('cc_patch_character：授权按项生效，“随便/跳过”不算授权',
  desc('cc_patch_character').includes('授权按项生效') && desc('cc_patch_character').includes('“随便/跳过”不算授权'), '');
check('cc_validate：不替用户编造设定，只写用户明确提供或授权的内容',
  desc('cc_validate').includes('不替用户编造设定') && desc('cc_validate').includes('只写用户明确提供或授权的内容'), '');
check('cc_validate：canon 只归纳用户已确认的内容，不新增设定',
  desc('cc_validate').includes('只归纳用户已确认的内容，不新增设定'), '');

// —— ③ workflow.next：每次工具返回都会重新给模型看的“下一步” ——
let r = await call('cc_get_card');
const step2Next = String((r.workflow && r.workflow.next) || '');
check('空卡 workflow.next 指向 cc_patch_character 且先过前置确认',
  r.workflow.step === 2 && step2Next.includes('cc_patch_character') && step2Next.includes('写卡前置确认'), step2Next.slice(0, 80));
check('workflow.next：逐项核对姓名/性别等基础信息，缺了逐条列出并等回复',
  ['姓名、性别等基础信息', '逐条列出缺什么', '等用户回复'].every((s) => step2Next.includes(s)), '');
check('workflow.next：回复前不得调写工具 / 自行设定或填写 / 输出角色卡草稿，只输出询问',
  ['不得调用任何写工具', '不得自行设定或填写', '不得输出角色卡草稿', '只输出询问'].every((s) => step2Next.includes(s)), '');
check('workflow.next：明确授权才可代设、授权按项生效、随便/跳过不算授权',
  step2Next.includes('明确说“自由发挥/由你设定”才可代设该项')
    && step2Next.includes('授权按项生效（只授权姓名时性别仍须询问；“随便/跳过”不算授权）'), '');
check('workflow.next：写明内容照原样用；未写明/未提及且未授权的不得填/补写；达标不是编造许可',
  ['照原样用', '不得改写、替换或补充', '未写明且未获授权的基础信息不得自行填', '用户未提及的其他角色设定同样不得补写', '都不是编造许可'].every((s) => step2Next.includes(s)), '');
check('旧的第 2 步 next（先讨论角色定位再补齐 / 严禁直接推断填满）已被替换',
  !step2Next.includes('先与用户讨论角色定位') && !step2Next.includes('再补齐 name/description/personality/scenario'), '');

r = await call('cc_patch_character', {
  name: '前置确认测试卡', description: '仅用于回归验证工作流返回的提示，不进入任何真实角色库。',
  personality: '保持安静。', scenario: '隔离测试环境。',
});
const step3Next = String((r.workflow && r.workflow.next) || '');
check('角色写入后 workflow.next 指向 cc_patch_world，并要求五维只写用户提供/授权的内容',
  r.workflow.step === 3 && step3Next.includes('cc_patch_world') && step3Next.includes('只写用户明确提供或对相应维度明确授权'), step3Next.slice(0, 80));
check('world 的 next：未提及且未授权的不补写、不凑数；写明内容照原样用',
  ['未提及且未授权的不得补写、不凑数', '照原样用', '不得改写、替换或补充'].every((s) => step3Next.includes(s)), '');

r = await call('cc_patch_world', {
  timeline: '测试纪元年表只用于验证流程提示。', factions: '测试势力只用于验证流程提示。',
  geo: '测试地点只用于验证流程提示。', power: '测试力量体系只用于验证流程提示。',
  daily: '测试日常只用于验证流程提示。',
});
const step4Next = String((r.workflow && r.workflow.next) || '');
check('五维齐、只有自动条目时 workflow.next 指向 cc_add_lorebook_entries（先确认后写入）',
  r.workflow.step === 4 && r.workflow.manualLoreCount === 0 && step4Next.includes('cc_add_lorebook_entries'), step4Next.slice(0, 100));
check('lore 的 next：先逐条问用户并等明确回答/授权；未授权不得补写或为凑条数编造',
  ['先逐条问用户想补哪些条目/触发词/常驻偏好', '等用户明确回答或对相应内容明确授权', '未提及且未授权的不得补写', '不得为凑条数编造', '照原样用'].every((s) => step4Next.includes(s)), '');

r = await call('cc_add_lorebook_entries', {
  entries: [{ name: '前置确认测试条目', keys: ['前置确认测试'], content: '@@depth 4\n仅用于验证流程提示的测试条目。' }],
});
const step5Next = String((r.workflow && r.workflow.next) || '');
check('世界书齐后 workflow.next 指向 cc_patch_greetings',
  r.workflow.step === 5 && step5Next.includes('cc_patch_greetings'), step5Next.slice(0, 90));
check('greetings 的 next：先逐项问并等回答/授权；未提及的问候语/示例不得补写、凑条数',
  ['先逐项问用户开场场景/关系阶段/群聊与私聊区分/故事起始时间', '等用户回答或对相应内容明确授权', '未提及且未授权的问候语/示例不得补写', '不得为凑条数编造', '照原样用'].every((s) => step5Next.includes(s)), '');
check('gate：不再出现旧的“用户说随便/跳过也要合理推断补全”文案',
  ![step2Next, step3Next, step4Next, step5Next].some((n) => n.includes('合理推断补全') || n.includes('不能留空')), '');

r = await call('cc_patch_greetings', {
  first_mes: '[时间：2026-01-01 08:00]\n仅用于回归验证的开场白。',
  alternate_greetings: ['仅用于回归验证的备选一。', '仅用于回归验证的备选二。'],
  group_only_greetings: ['仅用于回归验证的群聊开场。'],
});
check('补全问候语后 workflow.next 指向第 6 步 cc_validate（原六步流程仍成立）',
  r.workflow.step === 6 && String(r.workflow.next || '').includes('cc_validate'), String(r.workflow.next || '').slice(0, 80));

rmSync(tmpHome, { recursive: true, force: true });
finish();
