/**
 * 客户端「体检报告归属」与只读写守卫（0.29.5，审计 P1）。
 *
 * 三个缺陷：
 *   ① 宿主 `draftStatusFor` 从不返回 `rev`，客户端的报告 key 是「卡 id#rev」→ 恒为 `id#0`，
 *      模型用 cc_* 改完草稿后旧结论**不作废**，总览继续显示改之前的「必须修」。
 *   ② `validate()` 在响应到达时才取 key —— 请求期间切了卡，A 的结论被记成 B 的，
 *      而 B 自己的自动体检看到 key 已匹配就跳过，B 永远拿不到自己的报告。
 *   ③ `saveCurrentToLibrary` 没有 `isReadOnly()` 守卫：LLM 锁着时点「保存当前」会把半成品
 *      存进库，并把 currentLibraryId 指过去（之后 cc_validate 自动落库覆盖同一张）。
 *
 * 运行：node tests/client-state.test.mjs   （全绿退出码 0）
 */
import { check, finish, loadClient, readRepo, installClientRpc, readHostSource} from './harness.mjs';

const src = readRepo('lib/client.js');
const host = readHostSource();

// —— ① 宿主 draftStatus 带 rev；客户端 reportKey 真的会跟着 rev 变 ——
check('①a 宿主 draftStatusFor 返回 rev（`draftRevOnDisk(key)`）',
  /function draftStatusFor\(key, draft\)\{[\s\S]{0,1500}rev: draftRevOnDisk\(key\)/.test(host), '');
check('①b 客户端 reportKey 仍按「id#rev」拼（rev 缺省才回落 0）',
  /function reportKeyFor\(st\)\{[\s\S]{0,200}st\.rev == null \? 0 : st\.rev/.test(src), '');

// —— ② validate 竞态：请求前取 key、响应时不一致就丢弃 ——
check('②a validate 在发请求**之前**记下 reqKey',
  /async function validate\(\)\{[\s\S]{0,900}var reqKey = reportKeyOf\(\);\s*\n\s*var res=await rpc\("validate"/.test(src), '');
check('②b 响应期间切了卡 → 只收尾 busy、不写 validationReport',
  /if\(reqKey !== reportKeyOf\(\)\)\{ set\(\{busy:null\}\); return; \}/.test(src), '');
check('②c 写入的 key 用 reqKey（不是响应到达时的 key）',
  /validationReport: \{ at: Date\.now\(\),\s*\n\s*key: reqKey,/.test(src), '');

// —— ③ 只读时不许保存到库 ——
check('③a saveCurrentToLibrary 入口先过 isReadOnly()',
  /async function saveCurrentToLibrary\(\)\{[\s\S]{0,400}if\(isReadOnly\(\)\)\{ set\(\{lastMsg:t\("store\.readOnlySave"\)\}\); return; \}/.test(src), '');
check('③b 按钮本身也按 readOnly 禁用（不再是只按 previewing）',
  /disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function\(\)\{ store\.saveCurrentToLibrary\(\); \}/.test(src), '');
check('③c 词表里两语言都有 readOnlySave（UI 不许出现硬编码中文）',
  /"store\.readOnlySave":"[^"]+"/.test(src)
  && (src.match(/"store\.readOnlySave":"/g) || []).length === 2,
  JSON.stringify((src.match(/"store\.readOnlySave":"/g) || []).length));

// —— 行为：锁 active 时保存被拦下，且给出提示 ——
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
{
  const { registration, React } = loadClient({ timers: 'drop' });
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
  const mod = registration.factory((id) => {
    if (id === 'react') return React;
    throw new Error('unexpected require: ' + id);
  });
  await mod.apply(fakeCtx);
  const store = registered['conversation.input.dock'].opts.inject('warmup').store;

  // 默认空卡没有名字 → 会先被 needName 拦；先给它一个名字，才测得到只读守卫
  store.setDraftFromHost({
    spec: 'chara_card_v3', spec_version: '3.0',
    data: { name: '只读测试卡', description: '', personality: '', first_mes: '', tags: [], character_book: { entries: [] } },
  }, { rev: 3 });
  store.setLock({ owner: 'llm', active: true, stale: false, at: Math.floor(Date.now() / 1000) });
  await store.saveCurrentToLibrary();
  await flush();
  check('④ 锁 active 时「保存当前」不发出 cc_saveToLibrary（不会把半成品存进库）',
    calls.filter((c) => c.endpoint === 'cc_saveToLibrary').length === 0,
    JSON.stringify(calls.map((c) => c.endpoint)));
  check('④b 并且提示是「只读」而不是「没填名字」（用户知道该等模型写完）',
    String(store.getSnapshot().lastMsg || '').indexOf('store.readOnlySave') >= 0
    || /只读/.test(String(store.getSnapshot().lastMsg || '')),
    String(store.getSnapshot().lastMsg || '').slice(0, 40));
  delete globalThis.window;
}

finish();
