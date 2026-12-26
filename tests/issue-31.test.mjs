/**
 * GitHub Issue #31 回归测试（0.45.0）：JSON / PNG / CHARX 导出 → 实际文件 → 回导 round-trip golden。
 *
 * 现状：已有各格式结构 / 映射测试，但没有「真实文件导出 → 读回解析 → 回导成草稿 → 字段逐项等价」的闭环。
 * 本测试用去匿名化的原创 fixture（tests/fixtures/export-roundtrip-card.json）走宿主真实导出/导入端点：
 *   cc_exportJson / cc_exportPng / cc_exportCharx → 写到临时文件 → readFileSync 读回 →
 *   cc_importFromJson / cc_importFromPng / cc_importFromCharx → 逐项比对四件套、问候语、system/post、tags、
 *   depth_prompt / cc_canon / cc_validation、character_book 元信息与每条 entries 的 keys / content（含装饰器行）/
 *   constant / enabled / insertion_order / use_regex / extensions。另验默认目标（SillyTavern）PNG 的 chara+ccv3 双块可回导。
 * 零子进程：全部在测试进程内调用，临时文件落在 mkdtemp 目录，结束清理。
 * 运行：node tests/issue-31.test.mjs   （全绿退出码 0）
 */
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const originalHome = process.env.HOME, originalUserProfile = process.env.USERPROFILE, originalDshHome = process.env.DSH_HOME;
const sandboxHome = mkdtempSync(join(tmpdir(), 'dsh-cc-studio-issue-31-'));
process.env.HOME = sandboxHome; process.env.USERPROFILE = sandboxHome; process.env.DSH_HOME = sandboxHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const host = await import('../lib/index.js');
const compat = await import('../lib/compat/index.js');
import { check, finish, readRepo } from './harness.mjs';

const outDir = join(sandboxHome, 'exports'); mkdirSync(outDir, { recursive: true });
const fixture = JSON.parse(readRepo('tests/fixtures/export-roundtrip-card.json'));
const EXPECTED_NAME = fixture.data.name;

// 宿主真实路由（同 compat-adapter.test.mjs 的 fakeCtx / rpc）
let route = null;
const fakeCtx = {
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => { route = null; }; } } },
};
await host.apply(fakeCtx);
const rpc = async (method, args) => {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'rt-' + method, method, payload: { args } }),
  }));
  return (JSON.parse(await res.text()) || {}).result || {};
};

// —— 逐项比对用的投影：只取导出契约承诺保留的字段（modification_date 由导出刷新、资产等另行管理，不计）——
const DATA_FIELDS = ['name', 'nickname', 'description', 'personality', 'scenario', 'first_mes', 'mes_example', 'creator_notes',
  'system_prompt', 'post_history_instructions', 'alternate_greetings', 'group_only_greetings', 'tags', 'creator', 'character_version'];
function pick(d) {
  const data = d.data || {}, book = data.character_book || {}, ext = data.extensions || {};
  return {
    spec: d.spec, spec_version: d.spec_version,
    data: Object.fromEntries(DATA_FIELDS.map(k => [k, data[k]])),
    book: { name: book.name, description: book.description, scan_depth: book.scan_depth, token_budget: book.token_budget, recursive_scanning: book.recursive_scanning },
    entries: (book.entries || []).map(e => ({
      name: e.name, keys: e.keys, content: e.content, constant: !!e.constant, enabled: e.enabled !== false,
      insertion_order: e.insertion_order, use_regex: !!e.use_regex, extensions: e.extensions || {},
    })),
    extensions: { depth_prompt: ext.depth_prompt, cc_canon: ext.cc_canon, cc_validation: ext.cc_validation },
  };
}
function diff(a, b, path = '') {
  const out = [];
  if (a === b) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return [path + ': expected ' + JSON.stringify(a) + ' got ' + JSON.stringify(b)];
  if (Array.isArray(a) !== Array.isArray(b)) return [path + ': array vs object'];
  if (Array.isArray(a)) {
    if (a.length !== b.length) out.push(path + '.length: expected ' + a.length + ' got ' + b.length);
    for (let i = 0; i < Math.min(a.length, b.length); i++) out.push(...diff(a[i], b[i], path + '[' + i + ']'));
    return out;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out.push(...diff(a[k], b[k], path + '.' + k));
  return out;
}
const expected = pick(fixture);

// 播种 golden 草稿
const seeded = await rpc('cc_setDraft', { sessionId: 'rt-src', draft: fixture });
check('① 播种 golden fixture 草稿成功', seeded.ok === true && seeded.value && seeded.value.draft && seeded.value.draft.data.name === EXPECTED_NAME, JSON.stringify(seeded).slice(0, 120));

// ——————————————————————————————————————————————————————————————
// ② JSON：导出 → 写 .json 文件 → 读回 → JSON.parse → cc_importFromJson → 投影等价
// ——————————————————————————————————————————————————————————————
const expJson = await rpc('cc_exportJson', { sessionId: 'rt-src', target: 'ccv3' });
check('②a cc_exportJson(target=ccv3) 成功并返回 JSON 文本与文件名', expJson.ok === true && typeof expJson.value.content === 'string' && /\.json$/.test(expJson.value.filename), JSON.stringify(expJson.error || expJson.value && expJson.value.filename));
const jsonFile = join(outDir, 'roundtrip-card.json');
writeFileSync(jsonFile, expJson.value.content, 'utf8');
const jsonRaw = readFileSync(jsonFile, 'utf8');
const parsedJson = JSON.parse(jsonRaw);
check('②b 文件真实落盘且可解析：spec=chara_card_v3、名字 / 问候语 / 占位符 / 引号括号 emoji 文本原样',
  statSync(jsonFile).size === Buffer.byteLength(expJson.value.content, 'utf8')
    && parsedJson.spec === 'chara_card_v3' && parsedJson.data.name === EXPECTED_NAME
    && parsedJson.data.first_mes === fixture.data.first_mes && parsedJson.data.description === fixture.data.description
    && parsedJson.data.alternate_greetings.length === 3, '');
const impJson = await rpc('cc_importFromJson', { sessionId: 'rt-json', json: jsonRaw });
const jsonDraft = impJson.value && impJson.value.draft;
const dJson = diff(expected, pick(jsonDraft || {}));
check('②c JSON 回导：四件套 / 问候语 / system·post / tags / extensions / 世界书 6 条 entries 逐项等价（含装饰器行、constant、enabled、insertion_order、keys、extensions）',
  impJson.ok === true && dJson.length === 0, dJson.slice(0, 4).join(' | '));

// ——————————————————————————————————————————————————————————————
// ③ PNG(target=ccv3)：导出 → 写 .png 文件 → 读回 → 解码校验 → cc_importFromPng → 投影等价
// ——————————————————————————————————————————————————————————————
const expPng = await rpc('cc_exportPng', { sessionId: 'rt-src', target: 'ccv3' });
check('③a cc_exportPng(target=ccv3) 成功并返回 base64 PNG', expPng.ok === true && typeof expPng.value.b64 === 'string' && expPng.value.b64.length > 200, JSON.stringify(expPng.error || expPng.value && expPng.value.filename));
const pngBytes = Buffer.from(expPng.value.b64, 'base64');
const pngFile = join(outDir, 'roundtrip-card.png');
writeFileSync(pngFile, pngBytes);
const pngRead = readFileSync(pngFile);
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
check('③b PNG 文件真实落盘：签名正确、含 IHDR/IEND 块、字节数一致', pngRead.length === pngBytes.length && statSync(pngFile).size === pngBytes.length
  && pngRead.subarray(0, 8).equals(PNG_SIG) && pngRead.includes(Buffer.from('IHDR')) && pngRead.includes(Buffer.from('IEND')), 'bytes=' + pngRead.length);
let pngCard = null;
try { pngCard = compat.extractCardFromPngBytes(pngRead); } catch (e) {}
check('③c 从 PNG 文件字节直接解析出 ccv3 卡：spec 与名字对、6 条 entries 都在', !!pngCard && pngCard.spec === 'chara_card_v3' && pngCard.data.name === EXPECTED_NAME
  && pngCard.data.character_book && pngCard.data.character_book.entries.length === 6, pngCard ? String(pngCard.spec) : 'parse failed');
const impPng = await rpc('cc_importFromPng', { sessionId: 'rt-png', b64: pngRead.toString('base64') });
const dPng = diff(expected, pick((impPng.value && impPng.value.draft) || {}));
check('③d PNG 回导：与 golden fixture 投影逐项等价（装饰器行 / entries 字段 / extensions 全保真）',
  impPng.ok === true && dPng.length === 0, dPng.slice(0, 4).join(' | '));

// ——————————————————————————————————————————————————————————————
// ④ CHARX：导出 → 写 .charx 文件 → 读回 → zip 结构校验（card.json）→ cc_importFromCharx → 投影等价
// ——————————————————————————————————————————————————————————————
const expCharx = await rpc('cc_exportCharx', { sessionId: 'rt-src', target: 'ccv3' });
check('④a cc_exportCharx(target=ccv3) 成功并返回 base64 CHARX', expCharx.ok === true && typeof expCharx.value.b64 === 'string' && expCharx.value.b64.length > 200, JSON.stringify(expCharx.error || expCharx.value && expCharx.value.filename));
const charxBytes = Buffer.from(expCharx.value.b64, 'base64');
const charxFile = join(outDir, 'roundtrip-card.charx');
writeFileSync(charxFile, charxBytes);
const charxRead = readFileSync(charxFile);
const zipEntries = compat.parseZipEntries(charxRead);
const cardEntry = zipEntries.find(e => e.name === 'card.json' || e.name.endsWith('/card.json'));
let charxCard = null;
try { charxCard = cardEntry ? JSON.parse(Buffer.from(cardEntry.data).toString('utf8')) : null; } catch (e) {}
check('④b CHARX 文件真实落盘：zip 可解析、含 card.json、可解析出名字与 6 条 entries', charxRead.length === charxBytes.length && statSync(charxFile).size === charxBytes.length
  && !!cardEntry && !!charxCard && charxCard.data && charxCard.data.name === EXPECTED_NAME
  && charxCard.data.character_book.entries.length === 6, 'entries=' + zipEntries.map(e => e.name).join(','));
const impCharx = await rpc('cc_importFromCharx', { sessionId: 'rt-charx', b64: charxRead.toString('base64') });
const dCharx = diff(expected, pick((impCharx.value && impCharx.value.draft) || {}));
check('④c CHARX 回导：与 golden fixture 投影逐项等价（装饰器行 / entries 字段 / extensions 全保真）',
  impCharx.ok === true && dCharx.length === 0, dCharx.slice(0, 4).join(' | '));

// ——————————————————————————————————————————————————————————————
// ⑤ 默认目标（SillyTavern）PNG：chara + ccv3 双块、真实可回导核心字段
// ——————————————————————————————————————————————————————————————
const expSt = await rpc('cc_exportPng', { sessionId: 'rt-src' });
let pngChunks = [];
if (expSt.ok && expSt.value) {
  const bytes = Buffer.from(expSt.value.b64, 'base64'); let off = 8;
  while (off + 8 <= bytes.length) {
    const len = (bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3];
    const type = String.fromCharCode(bytes[off + 4], bytes[off + 5], bytes[off + 6], bytes[off + 7]);
    if (type === 'tEXt') { const data = bytes.slice(off + 8, off + 8 + len); const zero = data.indexOf(0); pngChunks.push(String.fromCharCode.apply(null, Array.from(data.slice(0, zero)))); }
    if (type === 'IEND') break; off += 12 + len;
  }
}
check('⑤a 默认目标（SillyTavern）PNG 同时带 chara（V2 回填）与 ccv3 两个块', expSt.ok === true && pngChunks.includes('chara') && pngChunks.includes('ccv3'), JSON.stringify(pngChunks));
const impSt = await rpc('cc_importFromPng', { sessionId: 'rt-st-png', b64: expSt.ok ? expSt.value.b64 : '' });
const stDraft = impSt.value && impSt.value.draft;
check('⑤b 默认目标 PNG 回导成功：名字 / first_mes / alternate_greetings / cc_canon rules 保真',
  impSt.ok === true && !!stDraft && stDraft.data.name === EXPECTED_NAME
    && stDraft.data.first_mes === fixture.data.first_mes
    && JSON.stringify(stDraft.data.alternate_greetings) === JSON.stringify(fixture.data.alternate_greetings)
    && JSON.stringify(stDraft.data.extensions.cc_canon.rules) === JSON.stringify(fixture.data.extensions.cc_canon.rules),
  JSON.stringify(impSt.error || { name: stDraft && stDraft.data.name }).slice(0, 120));

// ——————————————————————————————————————————————————————————————
// ⑥ 导出物互不污染：三种导出之后源草稿槽（rt-src）仍保持原样
// ——————————————————————————————————————————————————————————————
const back = await rpc('cc_getDraft', { sessionId: 'rt-src' });
const srcDraft = back.value && back.value.draft;
const dSrc = diff(expected, pick(srcDraft || {}));
check('⑥ 导出不改源草稿：四种导出跑完后 rt-src 仍与 golden 投影等价（modification_date 除外）', back.ok === true && dSrc.length === 0, dSrc.slice(0, 3).join(' | '));

rmSync(sandboxHome, { recursive: true, force: true });
finish();
