/**
 * 0.42.3：删除当前卡后客户端只消费宿主权威结果（删卡级联收口）。
 *
 * 历史：0.25.1 / 0.27.2 / 0.27.3 / 0.35.1 / 0.42.2 反复修「删了卡草稿还在」。
 * 根因是清理逻辑分散在客户端 / 宿主 / 工具三层：客户端按内存 currentLibraryId 与宿主
 * originCleared 取或，自己 clearDraft(true) 再推空卡；宿主删卡 RPC 还不带 sessionId。
 *
 * 现在：
 *   · 删卡级联只在服务端做（lib/card-deletion.js），回包带 draftCleared + 权威草稿快照；
 *   · 客户端删除后只 applyDeleteResult：draftCleared=true → 应用空草稿快照，不再本地猜、
 *     不调用 clearDraft(true)、不额外发 cc_setDraft / cc_setOrigin；
 *   · draftCleared=false → 当前草稿（含未推送的本地编辑）与草稿锁保持，只同步来源信息；
 *   · 删除 RPC 带当前 sessionId；回包期间切了会话则丢弃草稿快照（不画进新会话）。
 *
 * 运行：node tests/delete-current-card.test.mjs   （全绿退出码 0）
 */
import { check, finish, loadClient, readRepo, installClientRpc } from './harness.mjs';

const src = readRepo('lib/client.js');

// —— ① 源码守卫：客户端不再持有删卡清草稿的策略 ——
check('① 客户端删卡不再本地 clearDraft(true) / 不再用 wasCurrent || wasOrigin 猜',
  !/clearDraft\(true\)\s*;/.test(src) && !/var wasCurrent = state\.currentLibraryId/.test(src)
    && !/var wasOrigin = !!\(res\.value/.test(src), '');
check('①b 客户端删卡消费服务端 draftCleared，并把回包快照交给 setDraftFromHost',
  /function applyDeleteResult\(v\)\{[\s\S]{0,1200}var cleared = v\.draftCleared === true/.test(src)
    && /applyDeleteResult\(res\.value\)/.test(src),
  '');
check('①c forceArgs 不再有 hard 删卡旁路；pushDraftToHost 不再接受 force（删卡清空由宿主完成）',
  /function forceArgs\(args\)\{[\s\S]{0,200}if\(!state\.draftLock\) out\.force = true;/.test(src)
    && /function pushDraftToHost\(\)\{[\s\S]{0,400}if\(isReadOnly\(\)\) return;/.test(src)
    && !/forceArgs\(args,\s*!!?force\)/.test(src), '');
check('①d 删卡 RPC 带当前 sessionId（宿主才能按真实会话槽判定来源草稿）',
  /rpc\("cc_deleteFromLibrary", \{id:id, sessionId: sid\}\)/.test(src), '');

// —— 行为脚手架：只 mock RPC，不 mock store 内部，客户端逻辑真跑 ——
const DRAFT = (name) => ({
  spec: 'chara_card_v3', spec_version: '3.0',
  data: {
    name, description: '设定', personality: '安静',
    first_mes: '[时间：2026-01-01 08:00]\n开场。',
    character_book: { entries: [] },
  },
});
const EMPTY = {
  spec: 'chara_card_v3', spec_version: '3.0',
  data: {
    name: '', description: '', personality: '', scenario: '', first_mes: '', alternate_greetings: [],
    group_only_greetings: [], character_book: { entries: [] },
  },
};
const EMPTY_STATUS = { isNew: true, recovered: false, creation_date: 1, cardId: null, rev: 4, lock: null };
const STATUS_ACTIVE = (cardId) => ({ isNew: false, recovered: false, creation_date: 1, cardId, rev: 7,
  lock: { owner: 'llm', active: true, stale: false, ageSec: 1, ttlSec: 1800 } });
const flush = async () => { for (let i = 0; i < 16; i += 1) await Promise.resolve(); };

async function boot({ respond, sessionId = 'sess-delete-1' } = {}) {
  const { registration, React, timers } = loadClient({ timers: 'queue' });
  const confirmed = { n: 0 };
  globalThis.window.confirm = function () { confirmed.n += 1; return true; };
  const registered = {};
  const calls = installClientRpc((endpoint, payload) => {
    const args = payload && payload.args ? payload.args : {};
    if (endpoint === 'cc_loadFromLibrary') {
      return Promise.resolve({ ok: true, value: {
        draft: DRAFT(args.id === 'lib-2' ? '乙卡' : '甲卡'),
        meta: { name: args.id === 'lib-2' ? '乙卡' : '甲卡' },
        originId: args.id,
        draftStatus: { rev: 1 },
      } });
    }
    if (endpoint === 'cc_deleteFromLibrary') {
      return Promise.resolve({ ok: true, value: respond ? respond(args) : {
        id: args.id, remaining: 0, originCleared: true, draftCleared: true, draftDetached: true,
        groupsTouched: [], draft: EMPTY, draftStatus: EMPTY_STATUS, originId: null, originFingerprint: null,
      } });
    }
    if (endpoint === 'cc_listLibrary') return Promise.resolve({ ok: true, value: { entries: [] } });
    if (endpoint === 'cc_setDraft' || endpoint === 'cc_setOrigin') return Promise.resolve({ ok: true, value: {} });
    return Promise.resolve({ ok: false, error: { code: 'internal', message: 'no handler' } });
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
  store.setSessionId(sessionId);
  return { store, calls, timers, confirmCount: () => confirmed.n };
}

const writesDuringDelete = (calls) => calls.filter((c) => c.endpoint === 'cc_setDraft' || c.endpoint === 'cc_setOrigin');

// —— ② 服务端说 draftCleared:true（创作锁 active 也一样）→ 应用权威空草稿快照，不本地补写 ——
{
  const { store, calls, timers, confirmCount } = await boot();
  await store.loadFromLibrary('lib-1');
  store.updateDraft(function (d) { d.description = '刚改的一笔'; });
  timers.length = 0;                         // 丢弃待推送的 120ms 写；只验证删卡本身
  store.setLock({ owner: 'llm', active: true, stale: false, ageSec: 1, ttlSec: 1800 });
  check('② 前置：载入甲卡后 currentLibraryId 指向 lib-1，草稿有内容且锁 active（只读）',
    store.getSnapshot().currentLibraryId === 'lib-1' && store.getSnapshot().draft.data.name === '甲卡'
      && store.isReadOnly() === true, JSON.stringify({ id: store.getSnapshot().currentLibraryId, ro: store.isReadOnly() }));

  const beforeCalls = calls.length;
  await store.deleteFromLibrary('lib-1');
  const s = store.getSnapshot();
  check('②b draftCleared:true → 草稿被服务端快照清空，草稿锁 / 只读 / 两条基线一起复位',
    !String(s.draft.data.name || '').trim() && !String(s.draft.data.description || '').trim()
      && s.currentLibraryId === null && s.savedFingerprint === null && s.originFingerprint === null
      && s.lock === null && s.preview === null && store.isReadOnly() === false,
    JSON.stringify({ name: s.draft.data.name, desc: s.draft.data.description, id: s.currentLibraryId, lock: !!s.lock, ro: store.isReadOnly() }));

  const del = calls.slice(beforeCalls).find((c) => c.endpoint === 'cc_deleteFromLibrary');
  check('②c 删除 RPC 带了当前 sessionId',
    !!del && del.payload.args.sessionId === 'sess-delete-1', JSON.stringify(del && del.payload.args));
  const extraWrites = writesDuringDelete(calls.slice(beforeCalls));
  check('②d 客户端删卡后不再补发 cc_setDraft / cc_setOrigin（不再二次清空或强制写）',
    extraWrites.length === 0, JSON.stringify(extraWrites.map((c) => c.endpoint)));
  check('②e 删除路径没有留下延迟推送（timers 为空）', timers.length === 0, JSON.stringify(timers.length));
  check('②f 删除成功提示仍是 store.deleted', s.lastMsg === 'store.deleted' || /store\.deleted/.test(String(s.lastMsg || '')), String(s.lastMsg));
  delete globalThis.window;
}

// —— ③ 内存 currentLibraryId 未对齐（刷新后丢了）：服务端 draftCleared:true 仍要清 ——
{
  const { store, calls } = await boot();
  check('③ 前置：没载入过，内存 currentLibraryId 是 null，但内存渲染着旧草稿',
    store.getSnapshot().currentLibraryId === null && store.getSnapshot().draft.data.name === '', '');
  store.setDraftFromHost(DRAFT('甲卡'), { rev: 1 });
  await store.deleteFromLibrary('lib-1');
  const s = store.getSnapshot();
  check('③b 只凭服务端 draftCleared 清空（不再要求本地 wasCurrent / originCleared）',
    !String(s.draft.data.name || '').trim() && s.currentLibraryId === null
      && writesDuringDelete(calls).length === 0,
    JSON.stringify({ name: s.draft.data.name, writes: writesDuringDelete(calls).length }));
  delete globalThis.window;
}

// —— ④ 服务端说 draftCleared:false（删的是无关卡）→ 本地未推送编辑、来源、锁都保持 ——
{
  const { store, calls, timers, confirmCount } = await boot({
    respond: (args) => ({
      id: args.id, remaining: 1, originCleared: false, draftCleared: false, draftDetached: false,
      groupsTouched: [], draft: DRAFT('乙卡'), draftStatus: STATUS_ACTIVE('lib-2'),
      originId: 'lib-2', originFingerprint: 'fp-origin-2',
    }),
  });
  await store.loadFromLibrary('lib-2');
  store.updateDraft(function (d) { d.description = '乙卡还没推给宿主的本地编辑'; });
  timers.length = 0;
  store.setLock({ owner: 'llm', active: true, stale: false, ageSec: 1, ttlSec: 1800 });
  const before = store.getSnapshot();
  const savedFpBefore = before.savedFingerprint;
  const beforeCalls = calls.length;
  await store.deleteFromLibrary('lib-other');

  const s = store.getSnapshot();
  check('④ 删无关卡：本地未推送的草稿编辑原样保留（不被宿主快照覆盖），currentLibraryId 与草稿锁不动',
    s.draft.data.name === '乙卡' && s.draft.data.description === '乙卡还没推给宿主的本地编辑'
      && s.currentLibraryId === 'lib-2' && s.lock && s.lock.active === true,
    JSON.stringify({ name: s.draft.data.name, desc: s.draft.data.description, id: s.currentLibraryId, lock: !!(s.lock && s.lock.active) }));
  check('④b 删无关卡：savedFingerprint 保持，originFingerprint 用服务端权威基线更新；无二次写请求',
    s.savedFingerprint === savedFpBefore && s.originFingerprint === 'fp-origin-2'
      && writesDuringDelete(calls.slice(beforeCalls)).length === 0,
    JSON.stringify({ saved: s.savedFingerprint === savedFpBefore, origin: s.originFingerprint, writes: writesDuringDelete(calls.slice(beforeCalls)).length }));
  check('④c 删无关卡仍只弹一次确认', confirmCount() === 1, 'confirm=' + confirmCount());
  delete globalThis.window;
}

// —— ⑤ 回包期间切了会话：旧会话的草稿快照不能画进新会话 ——
{
  let releaseDelete = null;
  const { store, timers } = await boot({
    respond: () => ({
      id: 'lib-1', remaining: 0, originCleared: true, draftCleared: true, draftDetached: true,
      groupsTouched: [], draft: EMPTY, draftStatus: EMPTY_STATUS, originId: null, originFingerprint: null,
    }),
  });
  await store.loadFromLibrary('lib-1');
  timers.length = 0;
  // 扣住删除响应，模拟等待期间用户切换会话
  const original = globalThis.fetch;
  globalThis.fetch = async function (url, init) {
    const req = JSON.parse(init.body);
    if (req.method === 'cc_deleteFromLibrary') { await new Promise((r) => { releaseDelete = r; }); }
    return original(url, init);
  };
  const p = store.deleteFromLibrary('lib-1');
  while (!releaseDelete) await Promise.resolve();
  store.setSessionId('sess-delete-2');       // 切走：新会话
  releaseDelete();
  await p;
  const s = store.getSnapshot();
  check('⑤ 删除回包到达时已切会话：不把旧会话的空草稿/来源快照画进新会话',
    s.draft.data.name === '甲卡' && s.currentSessionId === 'sess-delete-2',
    JSON.stringify({ name: s.draft.data.name, session: s.currentSessionId }));
  delete globalThis.window;
}

finish();
