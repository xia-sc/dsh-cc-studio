/**
 * GitHub Issue #28 回归测试（0.43.1）。
 *
 * 现象：`cc_get_card({ digest: true })` 对每条条目的 keys 固定 `slice(0,6)`；
 *   7+ 个 keys 的条目摘要只显示前 6 个（keysTruncated:true），后面的泛词仍在触发却看不到，
 *   排查时只能改调 `fields:["character_book"]` 拉回全部正文。
 * 修法：digest 默认返回该条目全部 keys（原顺序）；新增可选 `keysLimit`（仅 digest 生效）显式限制每条上限；
 *   `keysTotal` 始终为实际总数，`keysTruncated` 仅在本次真的截断时为 true；正文仍只给 chars 长度，摘要保持小体积。
 *
 * 隔离：DSH_HOME / HOME / USERPROFILE 全指向临时目录，并设 CC_NO_LEGACY_ROOTS=1。
 * 运行：node tests/issue-28.test.mjs
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-issue-28-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const agent = await import('../lib/agent.js');
import { check, finish, readRepo } from './harness.mjs';

const tools = new Map();
agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-issue-28' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

const KEYS9 = ['热可可', '交接班', '观测簿', '方糖', '日常', 'daily', '值班', '钟楼', '校准井'];
const BODY = '@@depth 4\n' + 'BODY_SHOULD_NOT_LEAK '.repeat(30) + '尾巴。';

await call('cc_new_card', { confirm: true });
let r = await call('cc_add_lorebook_entries', { entries: [
  { name: '九键条目', keys: KEYS9, content: BODY },
  { name: '无键常驻', keys: [], content: '@@position after_desc\n常驻说明。', constant: true },
] });
check('① setup：9 个 keys 的条目 + 空 keys 常驻条目已写入草稿',
  r.ok === true && r.manualLoreCount === 2,
  JSON.stringify({ ok: r.ok, manual: r.manualLoreCount }));

const entryOf = (res, name) => ((res.fieldBrief && res.fieldBrief.book && res.fieldBrief.book.entries) || []).find(x => x.name === name);

// —— ① 默认：digest 返回全部 keys（原顺序），正文仍不进摘要 ——
r = await call('cc_get_card', { digest: true });
let e9 = entryOf(r, '九键条目');
let e0 = entryOf(r, '无键常驻');
check('①a 默认 digest 返回全部 9 个 keys 且顺序不变；keysTotal=9、keysTruncated=false（不再固定截到 6 个）',
  !!e9 && e9.keys.length === 9 && e9.keys.join('|') === KEYS9.join('|')
    && e9.keysTotal === 9 && e9.keysTruncated === false,
  JSON.stringify(e9 && { keys: e9.keys, total: e9.keysTotal, trunc: e9.keysTruncated }));
check('①b 摘要仍不回吐正文：无 draft、fieldBrief 不含正文标记、条目只给 chars 不给 content，chars 为实际字数',
  r.digest === true && !r.draft && !JSON.stringify(r.fieldBrief).includes('BODY_SHOULD_NOT_LEAK')
    && !Object.prototype.hasOwnProperty.call(e9, 'content')
    && !!e9 && e9.chars === BODY.length,
  JSON.stringify({ digest: r.digest, hasDraft: !!r.draft, chars: e9 && e9.chars, bodyLen: BODY.length }));
check('①c fieldBrief 体积仍很小（keys 全量不把正文带回来）',
  JSON.stringify(r.fieldBrief).length < 1500, String(JSON.stringify(r.fieldBrief).length));
check('①d 空 keys 条目：keys=[]、keysTotal=0、keysTruncated=false',
  !!e0 && Array.isArray(e0.keys) && e0.keys.length === 0 && e0.keysTotal === 0 && e0.keysTruncated === false,
  JSON.stringify(e0));

// —— ② keysLimit 显式限流：只返回前 N 个，准确标出总数与是否截断 ——
r = await call('cc_get_card', { digest: true, keysLimit: 3 });
e9 = entryOf(r, '九键条目');
check('② keysLimit:3 → 只返回前 3 个 keys（原顺序），keysTotal=9、keysTruncated=true，其余 6 个不出现',
  !!e9 && e9.keys.join('|') === KEYS9.slice(0, 3).join('|')
    && e9.keysTotal === 9 && e9.keysTruncated === true
    && !JSON.stringify(e9.keys).includes('daily') && !JSON.stringify(e9.keys).includes('校准井'),
  JSON.stringify({ keys: e9 && e9.keys, total: e9 && e9.keysTotal, trunc: e9 && e9.keysTruncated }));

r = await call('cc_get_card', { digest: true, keysLimit: 1 });
e9 = entryOf(r, '九键条目');
check('②b keysLimit:1 → 只返回第 1 个 key，keysTotal=9、keysTruncated=true',
  !!e9 && e9.keys.length === 1 && e9.keys[0] === KEYS9[0] && e9.keysTotal === 9 && e9.keysTruncated === true,
  JSON.stringify({ keys: e9 && e9.keys, total: e9 && e9.keysTotal, trunc: e9 && e9.keysTruncated }));

r = await call('cc_get_card', { digest: true, keysLimit: 9 });
e9 = entryOf(r, '九键条目');
check('②c keysLimit:9（等于总数）→ 返回全部 9 个，keysTruncated=false',
  !!e9 && e9.keys.length === 9 && e9.keysTotal === 9 && e9.keysTruncated === false,
  JSON.stringify({ len: e9 && e9.keys.length, total: e9 && e9.keysTotal, trunc: e9 && e9.keysTruncated }));

r = await call('cc_get_card', { digest: true, keysLimit: 20 });
e9 = entryOf(r, '九键条目');
check('②d keysLimit:20（大于总数）→ 仍只返回实际 9 个，keysTruncated=false（不会补空位）',
  !!e9 && e9.keys.length === 9 && e9.keysTotal === 9 && e9.keysTruncated === false,
  JSON.stringify({ len: e9 && e9.keys.length, total: e9 && e9.keysTotal, trunc: e9 && e9.keysTruncated }));

// —— ③ keysLimit 只影响 digest；非 digest 模式仍返回完整 draft ——
r = await call('cc_get_card', { keysLimit: 3 });
const draftEntry = ((r.draft && r.draft.data && r.draft.data.character_book && r.draft.data.character_book.entries) || []).find(x => x.name === '九键条目');
check('③ 不带 digest 时 keysLimit 不生效：仍返回整份 draft，条目保留全部 9 个 keys',
  !r.digest && !!draftEntry && Array.isArray(draftEntry.keys) && draftEntry.keys.length === 9
    && draftEntry.keys.join('|') === KEYS9.join('|'),
  JSON.stringify({ digest: r.digest, len: draftEntry && draftEntry.keys && draftEntry.keys.length }));

// —— ④ 工具 schema / 描述 / 源码守卫 ——
const g = tools.get('cc_get_card');
const props = (g && g.parameters && g.parameters.properties) || {};
check('④a cc_get_card schema 暴露 keysLimit（integer，minimum 1）且 digest 说明写清默认完整返回、可用 keysLimit 限制',
  !!props.keysLimit && props.keysLimit.type === 'integer' && props.keysLimit.minimum === 1
    && /默认完整返回/.test(String(props.digest && props.digest.description || ''))
    && /keysLimit/.test(String(props.digest && props.digest.description || '')),
  JSON.stringify({ keysLimit: props.keysLimit, digestDesc: String(props.digest && props.digest.description || '').slice(-90) }));
const src = readRepo('lib/tools/character.js');
check('④b 源码不再固定 slice(0,6) / keys.length > 6 截断；keysTruncated 按实际返回长度判断、默认全量',
  !src.includes('slice(0, 6)') && !src.includes('slice(0,6)') && !src.includes('keys.length > 6')
    && src.includes('const keys = keysLimit > 0 ? keysAll.slice(0, keysLimit) : keysAll')
    && src.includes('keysTruncated: keys.length < keysAll.length')
    && src.includes('keysTotal: keysAll.length'),
  '');

rmSync(tmpHome, { recursive: true, force: true });
finish();
