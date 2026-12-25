/**
 * 0.42.2 宿主半回归：`cc_deleteFromLibrary` 删除当前草稿的来源卡时，自己把草稿清空并落盘。
 *
 * 背景：工具半 `cc_delete_from_library` 与客户端 `deleteFromLibrary` 都改了；宿主端点以前只清
 * 来源 sidecar、靠浏览器再清草稿。但删除 RPC 过去不带 sessionId，HTTP 侧只能回退 default 槽，
 * `originCleared` 对真实会话槽实际不可靠。现在：
 *   · 客户端删卡 RPC 带上当前 sessionId（见 delete-current-card / empty-draft-write）；
 *   · 宿主在 wasOrigin 时直接 setDraftFor(空卡) + 清锁 + 清来源，并返回 draftCleared:true；
 *   · 删无关卡时草稿正文 / 来源 / 锁都不动。
 *
 * 运行：node tests/delete-host-draft.test.mjs   （全绿退出码 0）
 * 隔离：DSH_HOME / HOME / USERPROFILE 指向临时目录，CC_NO_LEGACY_ROOTS=1。
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-delete-host-draft-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;
process.env.CC_NO_LEGACY_ROOTS = '1';

const host = await import('../lib/index.js');
const drafts = await import('../lib/host/drafts.js');
import { check, finish } from './harness.mjs';

let route = null;
await host.apply({
  effect(fn) { fn(); return () => {}; },
  get() { return undefined; },
  connection: { fetch: { register(r) { route = r; return () => {}; } } },
});
async function realRpc(endpoint, args) {
  const res = await route.fetch(new Request('http://local/api/cc-studio', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'client-request', rpcId: 'h-' + endpoint, method: endpoint, payload: { args: args || {} } }),
  }));
  return (JSON.parse(await res.text())).result;
}

const SID = 'delete-host-draft-session';
function card(name) {
  return {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name,
      nickname: '', description: '用于验证删来源卡清空草稿的正文。', personality: '安静。', scenario: '测试场景。',
      system_prompt: '', post_history_instructions: '', first_mes: '[时间：2026-01-01 08:00]\n开场。',
      alternate_greetings: [], group_only_greetings: [], mes_example: '', creator: '', tags: [],
      creator_notes: '', creator_notes_multilingual: {}, source: [], character_version: '0.1',
      assets: [{ type: 'icon', uri: 'ccdefault:', name: 'main', ext: 'png' }],
      creation_date: 1, modification_date: 1,
      character_book: { name: '测试书', description: '', scan_depth: 4, token_budget: 1200, recursive_scanning: false, extensions: {}, entries: [
        { id: 1, name: '旧钟楼', keys: ['旧钟楼'], content: '@@depth 4\n旧钟楼在城里。', enabled: true, constant: false, insertion_order: 0 },
      ] },
    },
  };
}
function putLock() {
  const now = Math.floor(Date.now() / 1000);
  drafts.writeDraftLockSync(SID, { key: SID, owner: 'llm', since: now, updatedAt: now, rev: 1, cardName: '甲卡' });
}

// —— ① 宿主自己清掉来源卡对应的草稿（不依赖客户端再调 cc_setDraft）——
let r = await realRpc('cc_setDraft', { sessionId: SID, draft: card('甲卡'), force: true });
check('① 前置：宿主草稿槽写入甲卡', r.ok === true && host.getDraftFor(SID).data.name === '甲卡', JSON.stringify(r.ok));
r = await realRpc('cc_saveToLibrary', { sessionId: SID });
const id1 = r.ok && r.value && r.value.id;
check('①b 存库后来源 sidecar 指向 id1', !!id1 && drafts.readDraftOrigin(SID).libraryId === id1, JSON.stringify(r.ok ? r.value : r.error));
putLock();
check('①c 前置：草稿锁文件存在且 active',
  !!drafts.readDraftLockSync(SID) && drafts.draftStatusFor(SID, host.getDraftFor(SID)).lock.active === true, '');

r = await realRpc('cc_deleteFromLibrary', { id: id1, sessionId: SID });
check('①d 带 sessionId 删除来源卡：originCleared / draftCleared 为 true、remaining 0',
  r.ok === true && r.value.remaining === 0 && r.value.originCleared === true && r.value.draftCleared === true,
  JSON.stringify(r.ok ? { remaining: r.value.remaining, originCleared: r.value.originCleared, draftCleared: r.value.draftCleared } : r.error));
check('①d2 回包带删除后的权威草稿快照：空卡草稿 / draftStatus / originId=null / originFingerprint=null / groupsTouched 数组',
  !!r.value.draft && !String(r.value.draft.data.name || '').trim()
    && !!r.value.draftStatus && r.value.draftStatus.lock === null
    && r.value.originId === null && r.value.originFingerprint === null
    && Array.isArray(r.value.groupsTouched),
  JSON.stringify({ draftName: r.value.draft && r.value.draft.data.name, lock: r.value.draftStatus && r.value.draftStatus.lock,
    originId: r.value.originId, originFingerprint: r.value.originFingerprint, groupsTouched: r.value.groupsTouched }));
const memDraft = host.getDraftFor(SID);
const diskDraft = host.loadPersistedDraftSync(SID);
check('①e 宿主内存与盘上草稿都是空卡（正文与世界书清空），来源 sidecar 已删，草稿锁已释放',
  !String(memDraft.data.name || '').trim() && memDraft.data.character_book.entries.length === 0
    && !!diskDraft && !String(diskDraft.data.name || '').trim() && diskDraft.data.character_book.entries.length === 0
    && drafts.readDraftOrigin(SID) === null && drafts.readDraftLockSync(SID) === null,
  JSON.stringify({ memName: memDraft.data.name, diskName: diskDraft && diskDraft.data.name, origin: drafts.readDraftOrigin(SID), lock: !!drafts.readDraftLockSync(SID) }));
r = await realRpc('cc_getDraft', { sessionId: SID });
check('①f 重新读草稿（轮询 / 刷新）拿到的也是空卡、来源 id 为 null',
  r.ok === true && !String(r.value.draft.data.name || '').trim() && r.value.originId === null,
  JSON.stringify(r.ok ? { name: r.value.draft.data.name, originId: r.value.originId } : r.error));

// —— ② 删除无关卡：当前草稿 / 来源 / 锁都不碰 ——
r = await realRpc('cc_setDraft', { sessionId: SID, draft: card('丙卡'), force: true });
r = await realRpc('cc_saveToLibrary', { sessionId: SID });
const idC = r.ok && r.value && r.value.id;
const other = await realRpc('cc_saveToLibrary', { sessionId: 'other-session', draft: card('另一张') });
const idOther = other.ok && other.value && other.value.id;
putLock();
r = await realRpc('cc_deleteFromLibrary', { id: idOther, sessionId: SID });
check('② 删无关卡：草稿内容 / 来源 id / 草稿锁全部保持，返回 draftCleared:false',
  r.ok === true && r.value.originCleared === false && r.value.draftCleared === false && r.value.remaining === 1
    && host.getDraftFor(SID).data.name === '丙卡'
    && drafts.readDraftOrigin(SID).libraryId === idC
    && drafts.readDraftLockSync(SID) !== null,
  JSON.stringify({ ok: r.ok, value: r.ok ? { originCleared: r.value.originCleared, draftCleared: r.value.draftCleared, remaining: r.value.remaining } : r.error,
    name: host.getDraftFor(SID).data.name, origin: drafts.readDraftOrigin(SID) && drafts.readDraftOrigin(SID).libraryId, lock: !!drafts.readDraftLockSync(SID) }));
check('②b 删无关卡的回包快照仍是当前草稿（丙卡）、来源 id 仍是 idC，客户端可安全对齐而不清草稿',
  !!r.value.draft && r.value.draft.data.name === '丙卡' && r.value.originId === idC && r.value.draftCleared === false,
  JSON.stringify({ draftName: r.value.draft && r.value.draft.data.name, originId: r.value.originId }));

rmSync(tmpHome, { recursive: true, force: true });
finish();
