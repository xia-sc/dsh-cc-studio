/**
 * GitHub Issue #23 回归测试（0.45.0）：移除手动条目 priority 的入口，让世界书 info 提示可归零。
 *
 * 现象：手动条目新建默认写 priority:5（工具 / 宿主两处 / 客户端新建三处）；cc_update_lorebook_entry 只能把 priority
 *   改成另一个数字、不能移除，旧卡里带 priority 的手动条目让 lint 永远留着 st-priority-unsupported info。
 * 修法：手动条目不再默认写 priority（仅显式传 number 才写，AgnAI 兼容）；cc_update_lorebook_entry 新增
 *   removePriority:true（也接受 priority:null）删除字段；工坊条目卡片对带 priority 的条目显示「移除 priority」按钮。
 * 运行：node tests/issue-23.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-23-'));
process.env.DSH_HOME = tmpHome; process.env.HOME = tmpHome; process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-23' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);
const entriesOf = async () => (await call('cc_get_card')).draft.data.character_book.entries;
const hasPrio = (e) => Object.prototype.hasOwnProperty.call(e, 'priority');
const prioInfo = (lint) => (lint.issues || []).find(i => i.code === 'st-priority-unsupported');

await call('cc_new_card', { confirm: true });
let r = await call('cc_add_lorebook_entries', { entries: [
  { name: '普通条目甲', keys: ['甲'], content: '@@depth 4\n没有传 priority 的手动条目。' },
  { name: '常驻乙', keys: [], content: '@@position after_desc\n也没有传 priority 的常驻条目。', constant: true },
] });
let ents = await entriesOf();
check('① 新建手动条目（未传 priority）不再默认写 priority:5 —— 两条都没有 priority 字段',
  r.ok === true && ents.length === 2 && ents.every(e => !hasPrio(e)),
  JSON.stringify(ents.map(e => ({ name: e.name, has: hasPrio(e), p: e.priority }))));
let lint = await call('cc_lint_lorebook');
check('①b 没有 priority 的干净卡 lint 不再有 st-priority-unsupported（infoCount=0）',
  !prioInfo(lint) && lint.infoCount === 0, JSON.stringify({ info: lint.infoCount, codes: (lint.issues || []).map(i => i.code) }));

// 显式 priority 的 AgnAI 兼容行为保留
r = await call('cc_add_lorebook_entries', { entries: [
  { name: '带优先级丙', keys: ['丙'], content: '@@depth 4\n显式 priority 的手动条目。', priority: 8 },
] });
ents = await entriesOf();
const eC = ents.find(e => e.name === '带优先级丙');
lint = await call('cc_lint_lorebook');
const pi = prioInfo(lint);
check('② 显式传 priority:8 仍写入；lint 只给 info 且点名该条（infoCount=1）',
  !!eC && eC.priority === 8 && !!pi && pi.level === 'info' && (pi.entries || []).includes('带优先级丙') && lint.infoCount === 1,
  JSON.stringify({ p: eC && eC.priority, entries: pi && pi.entries, info: lint.infoCount }));

// removePriority:true 就地移除
r = await call('cc_update_lorebook_entry', { id: eC.id, removePriority: true });
ents = await entriesOf();
const eAfter = ents.find(e => e.name === '带优先级丙');
lint = await call('cc_lint_lorebook');
check('③ cc_update_lorebook_entry({removePriority:true}) 删除 priority 字段；changed 报 priority；lint infoCount 归零',
  r.ok === true && r.changed && r.changed.includes('priority') && !!eAfter && !hasPrio(eAfter) && !prioInfo(lint) && lint.infoCount === 0,
  JSON.stringify({ ok: r.ok, changed: r.changed, has: eAfter && hasPrio(eAfter), info: lint.infoCount }));

// 再调一次 removePriority（字段已不存在）→ 幂等成功、不报错、changed 不含 priority
r = await call('cc_update_lorebook_entry', { id: eC.id, removePriority: true });
check('④ 对没有 priority 的条目再 removePriority：仍成功、changed 不含 priority（幂等）',
  r.ok === true && Array.isArray(r.changed) && !r.changed.includes('priority'), JSON.stringify({ ok: r.ok, changed: r.changed }));

// priority:null 也按移除处理（对旧调用方的防御性兼容）
r = await call('cc_update_lorebook_entry', { id: eC.id, priority: 5 });
check('⑤a 重新写入数字 priority:5（仍支持 AgnAI 兼容字段）', r.ok === true && (await entriesOf()).find(e => e.id === eC.id).priority === 5, '');
r = await call('cc_update_lorebook_entry', { id: eC.id, priority: null });
ents = await entriesOf();
check('⑤b priority:null 也移除字段（与 removePriority:true 等价）', r.ok === true && !hasPrio(ents.find(e => e.id === eC.id)), JSON.stringify(r.changed));
r = await call('cc_update_lorebook_entry', { id: eC.id, priority: 4 });
check('⑤c 移除后仍可显式再设 priority:4（想保留 AgnAI 字段的用户行为不变）',
  r.ok === true && (await entriesOf()).find(e => e.id === eC.id).priority === 4, '');
r = await call('cc_update_lorebook_entry', { id: eC.id, priority: 9, removePriority: true });
check('⑤d 同时传数字 priority 与 removePriority:true → 以移除为准', r.ok === true && !hasPrio((await entriesOf()).find(e => e.id === eC.id)), '');

// 工具 schema / 描述
const g = tools.get('cc_update_lorebook_entry');
const props = g.parameters.properties || {};
check('⑥ schema 暴露 removePriority（boolean）并说明与 priority 的关系；cc_add_lorebook_entries 的 priority 描述改为可选/仅显式写入',
  !!props.removePriority && props.removePriority.type === 'boolean'
    && /移除|删除/.test(String(props.removePriority.description || ''))
    && /可选/.test(String(props.priority.description || ''))
    && /仅显式传入/.test(String(tools.get('cc_add_lorebook_entries').parameters.properties.entries.items.properties.priority.description || '')),
  JSON.stringify({ removePriority: props.removePriority, priority: props.priority }));

// 源码守卫：三处默认 priority:5 都已去掉；UI 有移除按钮
const worldSrc = readRepo('lib/tools/world.js');
const hostSrc = readRepo('lib/host/dispatch.js');
const addSrc = readRepo('src/client/047-s4.8-store-world.js');
const secSrc = readRepo('src/client/077-s7.8-workshop-sections.js');
const zhSrc = readRepo('src/client/020-s2.1-i18n-zh.js');
const enSrc = readRepo('src/client/021-s2.2-i18n-en.js');
const clientBuild = readRepo('lib/client.js');
check('⑦ 源码：world.js 手动新建不默认写 priority；宿主 dispatch 两处不再默认 priority:5；客户端新建条目不带 priority',
  !/priority: typeof e\.priority==="number"\? e\.priority: 5/.test(worldSrc)
    && !/priority: typeof e\.priority==="number"\? e\.priority : 5/.test(hostSrc)
    && !/priority\s*:\s*5/.test(addSrc)
    && worldSrc.includes('args.removePriority === true || args.priority === null')
    && hostSrc.includes('...(typeof e.priority==="number" ? { priority: e.priority } : {})'),
  '');
check('⑧ 工坊：带 priority 的条目卡片渲染「移除 priority」按钮（按条目 id 删除字段）；中英词表都有 workshop.lore.removePriority；构建产物已同步',
  clientBuild.includes('data-cc-remove-priority') && clientBuild.includes('delete f.priority') && clientBuild.includes('workshop.lore.removePriority')
    && zhSrc.includes('"workshop.lore.removePriority"') && enSrc.includes('"workshop.lore.removePriority"')
    && clientBuild.includes('data-cc-remove-priority') && clientBuild.includes('delete f.priority'),
  '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
