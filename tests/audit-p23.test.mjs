/**
 * 审计 P2 / P3 回归测试（0.29.6，不随插件发布）。
 *
 * 覆盖：
 *   · 分组 id 严格校验（外部传入的 `"a/b"` 不再被清洗成 `ab` 撞进别人的组）
 *   · 共享世界书不再为不存在的分组建孤儿书
 *   · 库保存 / 载入 / 单条读取都补齐卡片形状（normalizeCardShape）
 *   · JSON 导入的体积与条目上限（此前只有 PNG / CHARX 有）
 *   · 分组 rev 的 CAS（检查与写入必须基于同一次读盘）
 *   · cc_patchDraft 的类型守卫（对象不再变成 "[object Object]"）
 *   · PNG 块长度非法时报「结构损坏」而不是「不是 CCv3 PNG」
 *   · yubagu 一段里多处比较句都计入
 *   · 客户端折叠面板惰性 body、visibilitychange 清理、中文 lore 计数
 *
 * 运行：node tests/audit-p23.test.mjs   （全绿退出码 0）
 */
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-p23-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const host = await import('../lib/index.js');
const agent = await import('../lib/agent.js');
const core = await import('../lib/compat/core.js');
const yubagu = await import('../lib/yubagu.js');

import { check, finish, readRepo, readAgentSource, readHostSource} from './harness.mjs';

const hostSrc = readHostSource();
const agentSrc = readAgentSource();
const clientSrc = readRepo('lib/client.js');

// —— 宿主半：走真实 dispatch（与 rpc-channel 同一套脚手架）——
let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => { route = null; }; } } },
});
async function call(method, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'p23-' + method + '-' + Math.random(), method, payload: { args: args || {} } }),
  }));
  const json = JSON.parse(await res.text());
  return json.result;
}
const SID = { sessionId: 'p23-host' };
/** 宿主端点的失败帧：`{ok:false, error:{code:"internal", message, details:{code:...}}}` ——
 *  端点自己的语义码在 `error.details.code`（`error.code` 恒为 internal，见 dispatch 的 fail()）。 */
const failCode = (r) => (r && r.error && r.error.details && r.error.details.code) || "";

// ————————————————————————————————————————————————————————————
// 1) 分组 id 严格校验 + 孤儿书
// ————————————————————————————————————————————————————————————
{
  const bad = await call('cc_patchGroup', { ...SID, id: 'a/b', ops: [{ op: 'addNode', name: '甲' }] });
  check('① cc_patchGroup 拒绝被清洗后撞名的 id（"a/b" 不再落到 ab.json）',
    bad.ok === false && failCode(bad) === 'invalid-group', JSON.stringify(bad.error || bad));

  const empty = await call('cc_patchGroup', { ...SID, id: '///', ops: [] });
  check('①b 全非法字符的 id 同样拒绝（以前会读成 <dir>/.json）',
    empty.ok === false && failCode(empty) === 'invalid-group', JSON.stringify(empty.error || empty));

  const orphan = await call('cc_patchBook', { ...SID, groupId: 'nosuchgroup-abc', name: '孤儿书' });
  check('② cc_patchBook 对不存在的分组返回 not-found（不再新建没人认领的孤儿书）',
    orphan.ok === false && failCode(orphan) === 'not-found', JSON.stringify(orphan.error || orphan));

  // 反向自检：正常 id 仍能建组与改书
  const g = await call('cc_createGroup', { ...SID, name: 'P23 组' });
  check('②b 正常 id 仍能建组（严格校验没误伤）', g.ok === true && !!g.value.group.id, JSON.stringify(g.value || g));
  const bookOk = await call('cc_patchBook', { ...SID, groupId: g.value.group.id, name: 'P23 共享设定' });
  check('②c 存在的分组照常能建/改共享书', bookOk.ok === true && bookOk.value.book.data.name === 'P23 共享设定', JSON.stringify(bookOk.value || bookOk));
}

// ————————————————————————————————————————————————————————————
// 2) 分组 rev CAS
// ————————————————————————————————————————————————————————————
{
  const g = await call('cc_createGroup', { ...SID, name: 'CAS 组' });
  const rev = g.value.group.rev;
  const stale = await call('cc_patchGroup', { ...SID, id: g.value.group.id, expectedRev: rev + 5, ops: [{ op: 'addNode', name: '甲' }] });
  check('③ expectedRev 不符 → stale-rev（CAS 在写入那次读盘上做）',
    stale.ok === false && failCode(stale) === 'stale-rev' && stale.error.details.staleGroupRev === true,
    JSON.stringify(stale.error || stale));
  const good = await call('cc_patchGroup', { ...SID, id: g.value.group.id, expectedRev: rev, ops: [{ op: 'addNode', name: '乙' }] });
  check('③b expectedRev 相符 → 写入成功且 rev 递增',
    good.ok === true && good.value.changed === true && good.value.group.rev === rev + 1,
    JSON.stringify({ ok: good.ok, rev: good.value && good.value.group && good.value.group.rev }));
  check('③c 两半的 writeGroup / writeBook 都接受 expectedRev（源码守卫）',
    /async function writeGroup\(group, expectedRev\)/.test(hostSrc) && /async function writeGroup\(group, expectedRev\)/.test(agentSrc)
    && /async function writeBook\(groupId, book, expectedBookRev\)/.test(hostSrc) && /async function writeBook\(groupId, book, expectedBookRev\)/.test(agentSrc), '');
}

// ————————————————————————————————————————————————————————————
// 3) cc_patchDraft 类型守卫
// ————————————————————————————————————————————————————————————
{
  // 用一张**结构完整**的卡（cc_setDraft 有结构门禁，缺字段会被拒、草稿根本不会写进去）
  const FULL = {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '原名字', nickname: '', description: '', personality: '', scenario: '',
      system_prompt: '', post_history_instructions: '', first_mes: '', alternate_greetings: [],
      group_only_greetings: [], mes_example: '', creator_notes: '', creator: '', character_version: '0.1',
      tags: [], creation_date: 1, modification_date: 1,
      character_book: { name: '', description: '', scan_depth: 4, token_budget: 2000, recursive_scanning: false, extensions: {}, entries: [] },
    },
  };
  const seeded = await call('cc_setDraft', { ...SID, draft: FULL });
  check('④前置 结构完整的卡能写进草稿', seeded.ok === true, JSON.stringify(seeded.error || seeded));
  const badName = await call('cc_patchDraft', { ...SID, patch: { name: { a: 1 } } });
  check('④ 传对象当 name → 被忽略（不再是 "[object Object]"）',
    badName.ok === true && badName.value.draft.data.name === '原名字',
    JSON.stringify(badName.value.draft.data.name));

  const worldPatch = await call('cc_patchDraft', { ...SID, patch: { world: { geo: 123, timeline: '十年前那场大火。' } } });
  const w = worldPatch.value.draft.data.extensions.cc_world || {};
  check('④b patch.world 只接受字符串值（数字不会变成 "123"）',
    w.timeline === '十年前那场大火。' && w.geo === undefined, JSON.stringify(w));

  const arrPatch = await call('cc_patchDraft', { ...SID, patch: { alternate_greetings: [{ x: 1 }, '第二开场'] } });
  check('④c 数组字段过滤掉非字符串元素',
    JSON.stringify(arrPatch.value.draft.data.alternate_greetings) === JSON.stringify(['第二开场']),
    JSON.stringify(arrPatch.value.draft.data.alternate_greetings));
}

// ————————————————————————————————————————————————————————————
// 4) JSON 导入上限
// ————————————————————————————————————————————————————————————
{
  const huge = 'x'.repeat(8 * 1024 * 1024 + 1);
  const tooBig = await call('cc_importFromJson', { ...SID, json: huge });
  check('⑤ 超过 8MB 的 JSON 直接拒绝（不再是「只受 48MB 请求体兜底」）',
    tooBig.ok === false && failCode(tooBig) === 'too-large', JSON.stringify(tooBig.error || tooBig));

  const manyEntries = {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: { name: '条目超限', character_book: { entries: Array.from({ length: 201 }, (_, i) => ({ keys: ['k' + i], content: 'c' + i })) } },
  };
  const tooMany = await call('cc_importFromJson', { ...SID, json: manyEntries });
  check('⑤b 卡内世界书超过 200 条 → too-large',
    tooMany.ok === false && failCode(tooMany) === 'too-large', JSON.stringify(tooMany.error || tooMany));

  const normal = await call('cc_importFromJson', { ...SID, json: { spec: 'chara_card_v3', spec_version: '3.0', data: { name: '正常导入', character_book: { entries: [{ keys: ['a'], content: 'b' }] } } } });
  check('⑤c 正常卡照常导入（上限没误伤）', normal.ok === true && normal.value.draft.data.name === '正常导入', JSON.stringify(normal.value && normal.value.upgradedFrom));
}

// ————————————————————————————————————————————————————————————
// 5) 库保存 / 载入 / 单条读取都补形状
// ————————————————————————————————————————————————————————————
{
  // 直接往库里写一份「缺 character_book / 缺 tags」的畸形卡
  mkdirSync(join(tmpHome, 'cc-library'), { recursive: true });
  const badId = 'p23-malformed-1';
  writeFileSync(join(tmpHome, 'cc-library', badId + '.json'),
    JSON.stringify({ id: badId, meta: { id: badId, name: '畸形卡', updatedAt: 1 }, draft: { spec: 'chara_card_v3', spec_version: '3.0', data: { name: '畸形卡' } } }), 'utf8');

  const got = await call('cc_getLibraryEntry', { ...SID, id: badId });
  const gd = got.ok && got.value.draft && got.value.draft.data;
  check('⑥ cc_getLibraryEntry 回传的卡补齐了 character_book / tags 等缺失键',
    !!gd && !!gd.character_book && Array.isArray(gd.character_book.entries) && Array.isArray(gd.tags),
    JSON.stringify(gd && Object.keys(gd)));

  const loaded = await call('cc_loadFromLibrary', { ...SID, id: badId });
  const ld = loaded.ok && loaded.value.draft && loaded.value.draft.data;
  check('⑥b cc_loadFromLibrary 载入后草稿同样补齐（不再把 undefined 带进工坊）',
    !!ld && !!ld.character_book && Array.isArray(ld.character_book.entries), JSON.stringify(ld && Object.keys(ld)));

  const saved = await call('cc_saveToLibrary', { ...SID, draft: { spec: 'chara_card_v3', spec_version: '3.0', data: { name: '形状补全卡' } } });
  const backId = saved.ok && saved.value.id;
  const back = backId ? await call('cc_getLibraryEntry', { ...SID, id: backId }) : { ok: false };
  check('⑥c cc_saveToLibrary 落库前补齐形状（缺 character_book 的 draft 不会原样进库）',
    !!back.ok && !!back.value.draft.data.character_book, JSON.stringify(back.ok && Object.keys(back.value.draft.data)));
}

// ————————————————————————————————————————————————————————————
// 6) 工具半：共享书的严格 id（不再撞进别人的组）
// ————————————————————————————————————————————————————————————
{
  const tools = new Map();
  await agent.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
  const exec = { agent: { session: { id: 'p23-agent' } } };
  const r = await tools.get('cc_patch_shared_book').execute({ groupId: 'a/b', ops: [] }, exec);
  check('⑦ 工具半 cc_patch_shared_book 拒绝被清洗后撞名的 groupId',
    r.ok === false, JSON.stringify(r).slice(0, 120));
}

// ————————————————————————————————————————————————————————————
// 6b) 条目 id 必须唯一（0.29.8：CI 偶发失败的根因）
// ————————————————————————————————————————————————————————————
{
  // 固定 Math.random —— 修复前 `Date.now()+random(10000)` 在同一毫秒连发时，5 条会拿到同一个 id；
  // 撞了之后 `find(x => x.id === id)` 命中另一条：「按 id 更新」改到别人身上（canon ⑲b 那次偶发红）。
  const realRandom = Math.random;
  Math.random = () => 0.4242;
  try {
    const t2 = new Map();
    await agent.apply({ get() { return null; }, tools: { register(d) { t2.set(d.name, d); } } });
    const e2 = { agent: { session: { id: 'p23-ids' } } };
    const c2 = (n, a) => t2.get(n).execute(a || {}, e2);
    await c2('cc_new_card', { confirm: true });
    await c2('cc_add_lorebook_entries', { entries: [
      { name: '甲', keys: ['甲'], content: 'a' },
      { name: '乙', keys: ['乙'], content: 'b' },
      { name: '丙', keys: ['丙'], content: 'c' },
      { name: '丁', keys: ['丁'], content: 'd' },
      { name: '戊', keys: ['戊'], content: 'e' },
    ] });
    const dd = (await c2('cc_get_card')).draft;
    const ids = dd.data.character_book.entries.map((x) => String(x.id));
    check('⑦b 同毫秒 + 同随机连续添加 5 条也拿到 5 个不同 id（修复前会全撞）',
      ids.length === 5 && new Set(ids).size === 5, JSON.stringify(ids));
  } finally {
    Math.random = realRandom;
  }
}

// ————————————————————————————————————————————————————————————
// 6c) 宿主 cc_patchDraft 也走同一个 newEntryId（0.30.1）
// ————————————————————————————————————————————————————————————
// 0.29.8 只修了预设半的三处；宿主这两处仍是旧写法（其中 `lorebookEntry` 的随机范围只有 1000，
// 比当初 CI 崩掉的那次更容易撞）。0.30.1 把 newEntryId 搬进卡组层，两半 + 宿主端点共用一份。
{
  const gl = await import('../lib/group-layer.js');
  const realRandom = Math.random;
  Math.random = () => 0.4242;
  try {
    await call('cc_setDraft', { ...SID, draft: {
      spec: 'chara_card_v3', spec_version: '3.0',
      data: { name: 'id 测试卡', description: '', personality: '', first_mes: '', tags: [],
        character_book: { entries: [] } },
    } });
    const r = await call('cc_patchDraft', { ...SID, patch: { lorebookEntries: [
      { name: '甲', content: 'a' }, { name: '乙', content: 'b' }, { name: '丙', content: 'c' },
      { name: '丁', content: 'd' }, { name: '戊', content: 'e' },
    ] } });
    const ids = ((r && r.value && r.value.draft && r.value.draft.data.character_book.entries) || []).map((x) => String(x.id));
    check('⑦c 宿主 cc_patchDraft 批量加 5 条也拿到 5 个不同 id（以前是 random(10000)，同毫秒会撞）',
      ids.length === 5 && new Set(ids).size === 5, JSON.stringify(ids));

    // 纯函数层：同一毫秒 + 同一随机数，连发也不重复
    const used = [];
    for (let i = 0; i < 20; i += 1) used.push(String(gl.newEntryId(used.map((id) => ({ id })))));
    check('⑦d newEntryId 自身对已有条目去重（连发 20 个也全不同）',
      new Set(used).size === 20, JSON.stringify(used));
  } finally {
    Math.random = realRandom;
  }

  const glSrc = readRepo('lib/group-layer.js');
  check('⑦e newEntryId 只有一份实现（卡组层），两半与宿主端点都 import 它',
    (glSrc.match(/function newEntryId\(/g) || []).length === 1
    && !/function newEntryId\(/.test(hostSrc) && !/function newEntryId\(/.test(agentSrc)
    && /newEntryId/.test(hostSrc) && /newEntryId/.test(agentSrc)
    && !/Date\.now\(\)\+Math\.floor\(Math\.random/.test(hostSrc),
    'host=' + /newEntryId/.test(hostSrc) + ' agent=' + /newEntryId/.test(agentSrc));
}

// ————————————————————————————————————————————————————————————
// 7) PNG 块长度非法 → 明确错误
// ————————————————————————————————————————————————————————————
{
  const png = new Uint8Array(16);
  png[0] = 0x89; png[1] = 0x50; png[2] = 0x4E; png[3] = 0x47;
  png[8] = 0xFF; png[9] = 0xFF; png[10] = 0xFF; png[11] = 0x7F;   // 长度字段 = 超大
  let err = '';
  try { core.extractCardFromPngBytes(png); } catch (e) { err = e.message; }
  check('⑧ 块长度非法时报「块结构损坏」而不是「不是 CCv3 PNG」',
    err.indexOf('块结构损坏') >= 0, err);

  // 对照：只有签名、没有块 → 仍然报「未找到」（st-compat ⑤d 的契约）
  let err2 = '';
  try { core.extractCardFromPngBytes(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])); } catch (e) { err2 = e.message; }
  check('⑧b 对照：没有卡片块的正常 PNG 仍报「未找到 ccv3/chara 块」', err2.indexOf('未找到') >= 0, err2);
}

// ————————————————————————————————————————————————————————————
// 8) yubagu：一段里多处比较句都计入
// —————————————————————————————————————————————  70 ———————
{
  const card = { data: { first_mes: '他声音比刚才沉了。另一句里，语气比先前稳了。' } };
  const r = yubagu.auditYubaguCard(card);
  check('⑨ 一段里两处比较句 → count 至少 2（以前只算第一个）', r.count >= 2, JSON.stringify({ count: r.count, phrases: r.hits.map(h => h.phrases) }));
  const clean = yubagu.auditYubaguCard({ data: { first_mes: '他起身，把窗关上了。' } });
  check('⑨b 干净文本照常不报', clean.count === 0, String(clean.count));
}

// ————————————————————————————————————————————————————————————
// 9) 客户端：折叠面板惰性 body / visibilitychange 清理 / 中文 lore 计数
// ————————————————————————————————————————————————————————————
{
  check('⑩ foldPanel 支持惰性 body（展开时才求值）',
    /typeof body==="function"\? body\(\): body/.test(clientSrc), '');
  check('⑩b 预览块传的是函数（不再每帧 JSON.stringify 整卡）',
    /function\(\)\{ return h\("pre",[\s\S]{0,800}JSON\.stringify\(s\.draft, null, 2\)/.test(clientSrc), '');
  check('⑩c visibilitychange 监听收进 ctx.effect 并返回移除函数',
    /document\.addEventListener\("visibilitychange", onVisibility\)/.test(clientSrc)
    && /document\.removeEventListener\("visibilitychange", onVisibility\)/.test(clientSrc), '');
  const zhBlock = clientSrc.slice(clientSrc.indexOf('var zh='), clientSrc.indexOf('var en='));
  check('⑩d 中文 lore 计数统一成「{n} 条世界书」（en 仍是 {n} lore）',
    /"common\.loreCount":"\{n\} 条世界书"/.test(zhBlock)
    && /"store\.loadedCard":"已载入：\{name\} · \{n\} 条世界书/.test(zhBlock), '');
}

// ————————————————————————————————————————————————————————————
// 10) 源码守卫：promote 的 partial 回执与导入常量
// ————————————————————————————————————————————————————————————
{
  check('⑪ 两半 promote 都有预检失败记录与 partial 回执',
    /preflightFailed/.test(hostSrc) && /partial, preflightFailed/.test(hostSrc)
    && /preflightFailed/.test(agentSrc) && /partial, preflightFailed/.test(agentSrc), '');
  check('⑪b JSON 导入上限常量只在宿主半定义，且被真实使用',
    /const IMPORT_MAX_JSON_CHARS/.test(hostSrc) && /const IMPORT_MAX_ENTRIES/.test(hostSrc)
    && /raw\.length > IMPORT_MAX_JSON_CHARS/.test(hostSrc) && /entries\.length > IMPORT_MAX_ENTRIES/.test(hostSrc), '');
  check('⑪c 工具半的 writeGroup / writeBook 已改原子写（不再裸 writeFile）',
    !/await writeFile\(bookPath\(gid\)/.test(agentSrc) && !/await writeFile\(groupPath\(cur\.id\)/.test(agentSrc), '');
}

rmSync(tmpHome, { recursive: true, force: true });
finish();
