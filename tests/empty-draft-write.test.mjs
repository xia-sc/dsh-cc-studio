/**
 * 清空草稿必须**真的落盘**（0.35.1，用户报告）。
 *
 * 现象：删除库里的最后一张卡 → 界面清空 → 重启 dsh 再进工坊，那张卡又回到草稿里。
 * 日志证据（用户提供的那份）：
 *   `draft.clear force=true`
 *   `library.delete id=… originCleared=false wasCurrent=true`
 *   `rpc ep=cc_setDraft ok=false code=invalid-card`   ← 清空那一次写入被拒
 *
 * 根因：`clearDraft` 用 `makeDraft()` 的空卡（`data.name` 是空串），而宿主 `cc_setDraft` 的写盘门禁用
 * `validateStructure`，里面 **`data.name` 必填** —— 空卡必然被拒；客户端只对 `draft-locked` 给提示，
 * 于是「界面清了、盘上还是旧卡」，重启后旧卡复活。
 *
 * 这里用**真宿主 + 真客户端**跑一遍完整链路（不是 mock 一个恒 ok 的 RPC —— 旧测试正是这么漏掉的）：
 *   · 删除库卡后，盘上草稿真的变成空卡（读盘断言，不是「调了没调」）；
 *   · 宿主仍拒绝畸形卡（放宽的只有「空名字」这一条）；
 *   · 客户端遇到写盘失败会说出来（不再静默）。
 *
 * 运行：node tests/empty-draft-write.test.mjs   （全绿退出码 0）
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-empty-write-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const host = await import('../lib/index.js');

import { check, finish, loadClient, installClientRpc } from './harness.mjs';

// —— 真宿主：走真实 dispatch（与 rpc-channel / st-import 同一套脚手架）——
let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => {}; } } },
});
/** 直接打宿主的一个端点（args 是端点的参数对象，信封由这里包）。 */
async function realRpc(endpoint, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'e-' + endpoint, method: endpoint, payload: { args: args || {} } }),
  }));
  return (JSON.parse(await res.text())).result;
}
/**
 * 给客户端用：`installClientRpc` 的 handler 收到的是**客户端 rpc() 发出去的 payload**，
 * 而它已经是 `{args: …}` 的形状（见 lib/client.js 的 rpc）—— 这里解一层再打宿主。
 */
const clientHandler = (endpoint, payload) => realRpc(endpoint, (payload && payload.args) || {});

const SID = 'e2e-empty';
const CARD = {
  spec: 'chara_card_v3', spec_version: '3.0',
  data: {
    name: '沈昭雪', nickname: '', description: '【身份】青云山剑宗内门首徒。', personality: '', scenario: '',
    first_mes: '[时间：2026-01-01 08:00]\n开场。', mes_example: '', tags: ['仙侠'], creator: 'CC 模式工坊',
    group_only_greetings: [], alternate_greetings: [],
    assets: [{ type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' }],
    character_book: { name: '', description: '', scan_depth: 4, token_budget: 1200, creating_date: 1, entries: [] },
  },
};

// —— ① 宿主层：空卡能写、畸形卡仍被拒 ——
{
  const empty = {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '', nickname: '', tags: [], creator: '', character_version: '0.1',
      description: '', personality: '', scenario: '', system_prompt: '', post_history_instructions: '',
      first_mes: '', alternate_greetings: [], group_only_greetings: [], mes_example: '',
      creator_notes: '', creator_notes_multilingual: {}, source: [],
      assets: [{ type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' }],
      creation_date: 1, modification_date: 1,
      character_book: { name: '', description: '', scan_depth: 4, token_budget: 1200, recursive_scanning: false, extensions: {}, entries: [] },
    },
  };
  const r = await realRpc('cc_setDraft', { sessionId: SID, draft: empty });
  check('①a 空名字的空卡可以落盘（写盘门禁不再要求 name 非空）', r.ok === true,
    JSON.stringify(r.ok ? r.value.draftStatus : r.error));

  const bad = JSON.parse(JSON.stringify(empty));
  bad.spec = 'nope';
  const r2 = await realRpc('cc_setDraft', { sessionId: SID, draft: bad });
  check('①b 畸形卡仍被写盘门禁拒绝（只放宽了「空名字」这一条）',
    r2.ok === false && (r2.error.details && r2.error.details.code) === 'invalid-card',
    JSON.stringify(r2.ok ? r2.value : r2.error && r2.error.details));

  // 导出级校验仍然要求 name（空卡不能导出 / 不能存库）
  const v = await realRpc('validate', { sessionId: SID });
  check('①c 导出门禁不变：空名字在 validate 里仍是错误',
    v.ok === true && v.value.valid === false && (v.value.errors || []).some((e) => /name/.test(e)),
    JSON.stringify(v.ok ? v.value.errors : v.error));
}

// —— ② 端到端：删除库卡 → 盘上草稿真的空了 ——
{
  const { registration, React, timers } = loadClient({ timers: 'queue', windowExtra: { confirm: () => true } });
  const registered = {};
  const calls = installClientRpc(clientHandler);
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
  store.setSessionId(SID);

  // 先把「沈昭雪」写进草稿槽，再走真正的「从库里载入」——
  // 只有载入过（currentLibraryId / origin 指向它）才算用户报的那个场景：删除的是**当前这张卡**。
  await realRpc('cc_setDraft', { sessionId: SID, draft: JSON.parse(JSON.stringify(CARD)), force: true });
  store.setDraftFromHost(JSON.parse(JSON.stringify(CARD)), { rev: 1 });   // 内存也要是它，否则存的是空卡
  const saved = await store.saveCurrentToLibrary();
  // 保存到库走的是宿主端点；拿 id 从库列表里取（store 的 saveCurrentToLibrary 不直接回 id）
  const lib = await realRpc('cc_listLibrary', {});
  const id = lib.ok && lib.value.entries[0] && lib.value.entries[0].id;
  // 把客户端状态摆成「刚从库里载入了这张卡」：内存草稿 + currentLibraryId + 宿主的 origin sidecar。
  // （这里不调 loadFromLibrary，是为了把这条用例的变量收敛到「删除 + 清空落盘」一件事上。）
  store.setCurrentLibraryId(id);
  await realRpc('cc_setOrigin', { sessionId: SID, id: id, force: true });
  check('②a 前置：卡已存进库，且盘上草稿就是这张卡',
    !!id && host.getDraftFor(SID).data.name === '沈昭雪' && store.getSnapshot().currentLibraryId === id,
    JSON.stringify({ id: id, disk: host.getDraftFor(SID).data.name, cur: store.getSnapshot().currentLibraryId, saved: saved }));

  timers.length = 0;
  const callsBeforeDelete = calls.length;
  await store.deleteFromLibrary(id);
  timers.forEach((t) => { try { t.fn(); } catch (e) {} });
  for (let i = 0; i < 12; i += 1) await Promise.resolve();

  check('②b 删除后内存里的草稿是空的', !String(store.getSnapshot().draft.data.name || '').trim(),
    JSON.stringify(store.getSnapshot().draft.data.name));

  // —— 关键断言：**盘上**真的空了（旧测试只看客户端发没发请求，所以漏了这个 bug）——
  const onDisk = host.loadPersistedDraftSync(SID);
  check('②c 盘上的草稿真的变成空卡（否则重启后这张卡会复活）',
    !!onDisk && !String(onDisk.data && onDisk.data.name || '').trim(),
    JSON.stringify(onDisk && onDisk.data && onDisk.data.name));

  const reloaded = await realRpc('cc_getDraft', { sessionId: SID });
  check('②d 重新读草稿（= 重启后的第一次读）拿到的也是空卡',
    reloaded.ok === true && !String(reloaded.value.draft.data.name || '').trim(),
    JSON.stringify(reloaded.ok ? reloaded.value.draft.data.name : reloaded.error));

  const extraWrites = calls.slice(callsBeforeDelete)
    .filter((c) => c.endpoint === 'cc_setDraft' || c.endpoint === 'cc_setOrigin');
  check('②e 0.42.3：宿主删卡级联直接清空并落盘，客户端不再补发 cc_setDraft / cc_setOrigin',
    extraWrites.length === 0, JSON.stringify(extraWrites.map((c) => c.endpoint)));
  const delCall = calls.filter((c) => c.endpoint === 'cc_deleteFromLibrary').pop();
  check('②f 客户端删卡 RPC 带当前 sessionId（宿主的 originCleared 才能按真实会话槽判定）',
    !!delCall && delCall.payload && delCall.payload.args && delCall.payload.args.sessionId === SID,
    delCall ? JSON.stringify({ args: delCall.payload.args }) : '(没发)');
  delete globalThis.window;
}

// —— ③ 写盘失败必须可见（不再只认 draft-locked）——
{
  const { registration, React, timers } = loadClient({ timers: 'queue', windowExtra: { confirm: () => true } });
  const registered = {};
  installClientRpc(async (endpoint, payload) => {
    if (endpoint === 'cc_setDraft') {
      return { ok: false, error: { code: 'internal', message: '校验未通过: data.name 必填', details: { code: 'invalid-card' } } };
    }
    return { ok: true, value: {} };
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
  store.setSessionId(SID);
  store.setDraftFromHost(JSON.parse(JSON.stringify(CARD)), { rev: 1 });

  timers.length = 0;
  store.updateDraft(function (d) { d.description = '改一笔，触发一次写盘'; });
  timers.forEach((t) => { try { t.fn(); } catch (e) {} });
  for (let i = 0; i < 12; i += 1) await Promise.resolve();

  check('③ 写盘被拒时界面会说出来（不再静默吞掉 invalid-card）',
    /store\.writeFailed/.test(String(store.getSnapshot().lastMsg || '')),
    String(store.getSnapshot().lastMsg || '').slice(0, 60));
  delete globalThis.window;
}

finish();
