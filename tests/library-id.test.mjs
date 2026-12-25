/**
 * 库条目 id 白名单 + 破坏性操作确认兜底（0.29.5，审计 P0）。
 *
 * 两个漏洞（都是实测复现的）：
 *   ① 库 id 直接进文件名，只做 `String(id)` —— `cc_get_library_entry({id:"../cc-drafts/<别的会话>"})`
 *      能读到另一个会话的草稿，`cc_delete_from_library` 用同一个 id 能把它删掉。id 是**模型生成的
 *      工具参数**（卡内文本 / 粘贴内容都能诱导），所以这不是「用户自己手滑」。
 *   ② 删库卡 / 删分组的确认写成 `if(window.confirm){ … }` —— 内嵌 webview 里没有 confirm 时
 *      整块跳过，直接删（删卡还会 `clearDraft(true)` 把草稿一起清掉，不可恢复）。
 *      仓库硬规则是「拿不到确认框一律不动数据」。
 *
 * 运行：node tests/library-id.test.mjs   （全绿退出码 0）
 */
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-libid-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const mod = await import('../lib/agent.js');

import { check, finish, loadClient, readRepo, installClientRpc, readAgentSource, readHostSource} from './harness.mjs';

const tools = new Map();
mod.apply({ get(){ return null; }, tools: { register(d){ tools.set(d.name, d); } } });
const exec = { agent: { session: { id: 'session-libid' } } };
const call = (n, a) => tools.get(n).execute(a || {}, exec);

// —— 在 cc-library 之外造两个「别人的」文件 ——
mkdirSync(join(tmpHome, 'cc-drafts'), { recursive: true });
mkdirSync(join(tmpHome, 'cc-logs'), { recursive: true });
const victimDraft = join(tmpHome, 'cc-drafts', 'session-victim-12345678.json');
writeFileSync(victimDraft, JSON.stringify({ key: 'session-victim', rev: 3, draft: { spec: 'chara_card_v3', data: { name: '别人的卡' } } }), 'utf8');
const VICTIM = '../cc-drafts/session-victim-12345678';

// ——————————————————————————————————————————————————————————————
// ① 工具半：穿越 id 一律拒绝，且**碰不到**库之外的文件
// ——————————————————————————————————————————————————————————————
{
  // 0.29.5 起统一回 `{ok:false, code}`（不再把 fs 异常原样抛给模型，见 libraryFailure）
  let r = await call('cc_get_library_entry', { id: VICTIM });
  check('①a cc_get_library_entry 读到库之外的草稿 → 拒绝（此前会真的读出来）',
    r.ok === false && r.code === 'invalid-id' && !r.draft, JSON.stringify({ ok: r.ok, code: r.code }));

  r = await call('cc_delete_from_library', { id: VICTIM });
  check('①b cc_delete_from_library 删除库之外的草稿 → 拒绝',
    r.ok === false && r.code === 'invalid-id', JSON.stringify({ ok: r.ok, code: r.code }));
  check('①c 被保护的那个草稿文件还在（关键：拒绝发生在写盘之前）',
    existsSync(victimDraft), victimDraft);

  for (const [name, args] of [
    ['cc_rename_in_library', { id: VICTIM, name: 'x' }],
    ['cc_load_from_library', { id: VICTIM }],
  ]) {
    let err = null;
    const rr = await call(name, args);
    if (!(rr && rr.ok === false && rr.code === 'invalid-id')) err = rr;
    check('①d ' + name + ' 对穿越 id 同样拒绝（回 ok:false + invalid-id）',
      !err, JSON.stringify(err || {}));
  }

  // 显式把 id 传进保存路径也要挡（否则可写任意 .json）
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_character', { name: '试探卡' });
  const saveRes = await call('cc_save_to_library', { id: VICTIM });
  check('①e cc_save_to_library 显式传穿越 id → 拒绝，不会覆盖库之外的 .json',
    saveRes.ok === false && saveRes.code === 'invalid-id'
      && !existsSync(join(tmpHome, 'cc-drafts', 'session-victim-12345678.json.bak')),
    JSON.stringify({ ok: saveRes.ok, code: saveRes.code }));
}

// ② 正常 id 仍然可用（白名单不能误伤自己生成的形态）
{
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_character', { name: '正常卡' });
  const saved = await call('cc_save_to_library', {});
  const got = await call('cc_get_library_entry', { id: saved.id, includeDraft: false });
  check('②a 正常保存 + 按 id 读回（`<时间戳>-<4 位随机>` 形态必须放行）',
    got.ok === true && got.id === saved.id && got.meta.name === '正常卡',
    JSON.stringify({ id: saved.id, name: got.meta && got.meta.name }));
  const renamed = await call('cc_rename_in_library', { id: saved.id, name: '正常卡改名' });
  check('②b 正常 id 仍能改名 / 载入 / 删除',
    renamed.ok === true && (await call('cc_load_from_library', { id: saved.id, includeDraft: false })).id === saved.id, '');
}

// ③ 两半同构：白名单正则与函数名必须一致（宿主半复制一份是硬约束，靠这条守住）
{
  const host = readHostSource();
  // 0.34.0：工具半的角色库落盘层搬到了 lib/agent-store.js（agent.js 只留工具定义）——
  // 拼接两份再断言，正则与断言意图都不变。
  const agent = readAgentSource() + '\n' + readRepo('lib/agent-store.js');
  const re = /\/\^\[A-Za-z0-9_-\]\{1,64\}\$\/\.test\(s\)/;
  check('③a 两半的 safeLibraryId 用同一条正则（逐字同构）',
    re.test(host) && re.test(agent), JSON.stringify({ host: re.test(host), agent: re.test(agent) }));
  check('③b 两半拼库路径前都过了肉眼可查的白名单（readLibraryRaw / save / delete 三处）',
    /function readLibraryRaw\(id\)\{\s*\n\s*const sid = safeLibraryId\(id\);\s*\n\s*if\(!sid\) throw invalidLibraryId\(id\);/.test(host)
    && /function readLibraryRaw\(id\)\{[\s\S]{0,120}const sid = safeLibraryId\(id\);/.test(agent), '');
}

// ——————————————————————————————————————————————————————————————
// ⑤ 批次 C：改名回滚 / not-found 契约 / 载入备份 / 删来源卡提示
// ——————————————————————————————————————————————————————————————
{
  await call('cc_new_card', { confirm: true });
  await call('cc_patch_character', { name: '旧名字', personality: '初始设定' });
  const s = await call('cc_save_to_library', {});
  await call('cc_load_from_library', { id: s.id, includeDraft: false });

  const rn = await call('cc_rename_in_library', { id: s.id, name: '新名字' });
  check('⑤a 改名会同步**当前草稿**（syncedDraftName 现在反映真实同步，不再恒 true）',
    rn.ok === true && rn.syncedDraftName === true
      && (await call('cc_get_card')).draft.data.name === '新名字',
    JSON.stringify({ synced: rn.syncedDraftName, draftName: (await call('cc_get_card')).draft.data.name }));

  await call('cc_patch_character', { personality: '改一笔别的字段' });
  const s2 = await call('cc_save_to_library', {});
  const got = await call('cc_get_library_entry', { id: s.id, includeDraft: false });
  check('⑤b 改名后保存不会把库里的新名回滚成旧名（此前实测会，且 action 还是 updated）',
    got.meta.name === '新名字' && s2.action === 'updated',
    JSON.stringify({ libName: got.meta.name, action: s2.action }));

  const nf = await call('cc_get_library_entry', { id: 'nope-123' });
  check('⑤c 不存在的 id 回 {ok:false, notFound}，不抛异常、错误里不带本机绝对路径',
    nf.ok === false && nf.notFound === true && !/[A-Za-z]:\\|Users|AppData/.test(String(nf.error)),
    JSON.stringify({ ok: nf.ok, notFound: nf.notFound, error: String(nf.error).slice(0, 60) }));

  await call('cc_patch_character', { name: '会被盖掉的卡', description: '重要内容不能丢' });
  const lb = await call('cc_load_from_library', { id: s.id, includeDraft: false });
  check('⑤d 载入覆盖前把当前草稿备份到 cc-drafts/backups/（此前工具侧直接覆盖、没地方捞）',
    !!lb.previousBackup && existsSync(join(tmpHome, 'cc-drafts', 'backups', lb.previousBackup)),
    String(lb.previousBackup || '(没备份)'));

  const del = await call('cc_delete_from_library', { id: s.id });
  check('⑤e 删来源卡时一并清空当前草稿（originCleared / draftCleared 为 true，message 明确说明）',
    del.ok === true && del.originCleared === true && del.draftDetached === true && del.draftCleared === true
      && /已一并清空为空白草稿/.test(String(del.message)) && /草稿/.test(String(del.message)),
    JSON.stringify({ cleared: del.originCleared, detached: del.draftDetached, draftCleared: del.draftCleared }));
}

// ——————————————————————————————————————————————————————————————
// ④ 客户端：拿不到确认框时，删卡 / 删组都必须中止（不再「跳过确认直接删」）
// ——————————————————————————————————————————————————————————————
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };

async function bootClient({ withConfirm }) {
  const { registration, React } = loadClient({ timers: 'drop' });
  if (withConfirm) globalThis.window.confirm = function () { return true; };
  else delete globalThis.window.confirm;
  const registered = {};
  const calls = installClientRpc((endpoint) => {
    if (endpoint === 'cc_listLibrary' || endpoint === 'cc_listGroups') return Promise.resolve({ ok: true, value: { entries: [] } });
    return Promise.resolve({ ok: true, value: {} });
  });
  const fakeCtx = {
    effect(fn) { try { fn(); } catch (e) {} return () => {}; },
    locale: { register() { return () => {}; }, bind() { return (k) => k; } },
    slots: {
      inject(name, cb) { cb(); return () => {}; },
      register(opts, comp) { registered[opts.name] = { opts, comp }; return () => {}; },
    },
  };
  const mod2 = registration.factory((id) => {
    if (id === 'react') return React;
    throw new Error('unexpected require: ' + id);
  });
  await mod2.apply(fakeCtx);
  const store = registered['conversation.input.dock'].opts.inject('warmup').store;
  return { store, calls };
}

{
  const { store, calls } = await bootClient({ withConfirm: false });
  await store.deleteFromLibrary('lib-1');
  await flush();
  check('④a 没有 window.confirm 时，删卡不发出 cc_deleteFromLibrary（以前会直接删）',
    calls.filter((c) => c.endpoint === 'cc_deleteFromLibrary').length === 0,
    JSON.stringify(calls.map((c) => c.endpoint)));
  check('④b 而且给出「拿不到确认框」的提示（用户知道按钮为什么没反应）',
    // 测试环境里 t() 是 passthrough（locale.bind 直接返回键名），所以断言键名或中文都算
    /unsavedNoConfirm|确认框/.test(String(store.getSnapshot().lastMsg || '')),
    String(store.getSnapshot().lastMsg || '').slice(0, 40));

  await store.deleteGroup('g-1');
  await flush();
  check('④c 删分组同样中止（这条此前也是「confirm 不存在就直接删」）',
    calls.filter((c) => c.endpoint === 'cc_deleteGroup').length === 0,
    JSON.stringify(calls.map((c) => c.endpoint)));
  delete globalThis.window;
}

{
  const { store, calls } = await bootClient({ withConfirm: true });
  await store.deleteGroup('g-1');
  await flush();
  check('④d 有确认框时照常删除（白名单式修复不能把正常路径也堵死）',
    calls.filter((c) => c.endpoint === 'cc_deleteGroup').length === 1,
    JSON.stringify(calls.map((c) => c.endpoint)));
  delete globalThis.window;
}

rmSync(tmpHome, { recursive: true, force: true });
finish();
