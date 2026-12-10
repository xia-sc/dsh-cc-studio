/**
 * 五维单一存储（0.30.0）—— 双源合并的第 1 步：读派生、写落点、两半与客户端同构。
 *
 * 为什么要有这个文件：`extensions.cc_world`（定义）与 autoLorebook 生成的条目（定义在卡内世界书里的
 * 物化投影）曾经是两份逐字重复的数据，谁都能写，于是「工坊里改了、对话里没变」反复出现（Issue #7）。
 * 0.30.0 把**读**收成一条（有承载条目就取条目正文，没有才回退 cc_world），把**写**落到同一处。
 *
 * 这里钉住四件事：
 *   ① 派生读值的四种情形（条目 / cc_world / 混合 / 空正文兜底）；
 *   ② 写入落点（有条目改条目并保留装饰器、无条目才写 cc_world）；
 *   ③ canon 的两处读点（fingerprint / derive）不看存储位置 —— 删掉 cc_world 不该改变指纹；
 *   ④ 客户端那份同构实现的行为与 group-layer 逐字一致。
 *
 * 运行：node tests/world-single-source.test.mjs   （全绿退出码 0）
 */
import { check, finish, loadClient } from './harness.mjs';
import {
  WORLD_DIMS, worldOfData, worldEntryOf, setWorldDim, leadingDecorators, stripDecorators,
} from '../lib/group-layer.js';
import { canonFingerprint, deriveCanonDraft } from '../lib/consistency.js';

/** 造一张最小卡：`world` 是 extensions.cc_world，`entries` 是 character_book.entries。 */
function makeCard(world, entries) {
  return {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '五维测试卡', description: '', personality: '', scenario: '',
      first_mes: '', mes_example: '', tags: [],
      extensions: world === undefined ? {} : { cc_world: world },
      character_book: { entries: entries || [] },
    },
  };
}
/** 造一条五维承载条目（正文带装饰器行，与真实 auto 条目同形）。 */
function dimEntry(dim, body, extra) {
  return Object.assign({
    id: dim.length, keys: [], content: '@@depth 4\n' + body, enabled: true,
    insertion_order: 0, case_sensitive: false, use_regex: false, constant: false,
    name: dim, priority: 5, cc_auto: true,
    extensions: { cc_auto: true, cc_world_ref: dim },
  }, extra || {});
}

// —— ① 派生读值 ——
{
  const onlyEntry = makeCard({}, [dimEntry('timeline', '条目正文')]);
  check('①a 有承载条目 → 取条目正文（装饰器行剥掉）',
    worldOfData(onlyEntry.data).timeline === '条目正文',
    JSON.stringify(worldOfData(onlyEntry.data).timeline));

  const onlyWorld = makeCard({ timeline: 'cc_world 正文' }, []);
  check('①b 没有承载条目 → 回退 extensions.cc_world',
    worldOfData(onlyWorld.data).timeline === 'cc_world 正文',
    JSON.stringify(worldOfData(onlyWorld.data).timeline));

  const mixed = makeCard({ timeline: '旧值', geo: '地理正文' }, [dimEntry('timeline', '新值')]);
  const w = worldOfData(mixed.data);
  check('①c 混合态：有条目的维取条目、没有的维取 cc_world',
    w.timeline === '新值' && w.geo === '地理正文',
    JSON.stringify(w));

  const emptyEntry = makeCard({ timeline: '不该被抢走' }, [dimEntry('timeline', '')]);
  check('①d 条目正文为空（只有装饰器）→ 不抢，回退 cc_world（面板内容不会凭空消失）',
    worldOfData(emptyEntry.data).timeline === '不该被抢走',
    JSON.stringify(worldOfData(emptyEntry.data).timeline));

  const disabled = makeCard({ timeline: '旧值' }, [dimEntry('timeline', '禁用的条目正文', { enabled: false })]);
  check('①e enabled:false 的条目仍算承载条目（enabled 是注入策略，不是定义位置）',
    worldOfData(disabled.data).timeline === '禁用的条目正文',
    JSON.stringify(worldOfData(disabled.data).timeline));

  // 旧数据（0.5.0 之前）没有 cc_world_ref，只有 cc_auto —— 不能误认成承载条目，
  // 否则「五维面板」会拿到一条其实属于另一维的正文（甚至拿错维）。
  const legacy = makeCard({ timeline: '旧卡五维' }, [{
    id: 9, keys: ['timeline'], content: '@@depth 4\n旧卡条目', enabled: true, name: '年表',
    cc_auto: true, extensions: { cc_auto: true },
  }]);
  check('①f 没有 cc_world_ref 的旧条目不算承载条目 → 回退 cc_world',
    worldOfData(legacy.data).timeline === '旧卡五维',
    JSON.stringify(worldOfData(legacy.data).timeline));

  check('①g 空卡派生结果是五个空串（界面拿它当受控输入，不是 undefined）',
    WORLD_DIMS.every((d) => worldOfData({})[d] === ''),
    JSON.stringify(worldOfData({})));
}

// —— ② 写入落点 ——
{
  const withEntry = makeCard({ timeline: '旧值' }, [dimEntry('timeline', '旧值')]);
  const r = setWorldDim(withEntry.data, 'timeline', '新正文');
  check('②a 有承载条目 → 改条目正文，且装饰器行原样保留',
    withEntry.data.character_book.entries[0].content === '@@depth 4\n新正文',
    JSON.stringify(withEntry.data.character_book.entries[0].content));
  check('②b 同一次写入同步刷新 cc_world（0.30.0 仍是双写一致，第 2 步才停写自愈）',
    withEntry.data.extensions.cc_world.timeline === '新正文',
    JSON.stringify(withEntry.data.extensions.cc_world));
  check('②c 写入回执标出落点 target=entry 且 changed=true',
    r.changed === true && r.target === 'entry', JSON.stringify(r));

  const noEntry = makeCard({ geo: '旧地理' }, []);
  const r2 = setWorldDim(noEntry.data, 'geo', '新地理');
  check('②d 没有承载条目 → 写 cc_world，绝不凭空新增条目',
    noEntry.data.extensions.cc_world.geo === '新地理' && noEntry.data.character_book.entries.length === 0,
    JSON.stringify(noEntry.data));
  check('②e 写入回执标出落点 target=world', r2.target === 'world', JSON.stringify(r2));

  const same = makeCard({}, [dimEntry('daily', '一样')]);
  setWorldDim(same.data, 'daily', '一样');
  check('②f 内容没变 → changed=false（不伪装成一次写入）',
    setWorldDim(same.data, 'daily', '一样').changed === false, '');

  const multi = makeCard({}, [dimEntry('power', '正文', { content: '@@activate\n@@depth 4\n正文' })]);
  setWorldDim(multi.data, 'power', '改过');
  check('②g 多行装饰器全部保留（@@activate 不能被顺手吃掉）',
    multi.data.character_book.entries[0].content === '@@activate\n@@depth 4\n改过',
    JSON.stringify(multi.data.character_book.entries[0].content));

  const stray = makeCard(undefined, []);
  setWorldDim(stray.data, 'factions', '势力正文');
  check('②h 卡里本来没有 extensions → 写 cc_world 时自动建出 extensions',
    stray.data.extensions && stray.data.extensions.cc_world.factions === '势力正文', '');
}

// —— ③ 装饰器互逆 ——
{
  const body = '第一行\n第二行';
  const decorated = '@@activate\n@@depth 4\n' + body;
  check('③a stripDecorators 剥掉开头连续的 @@ 行',
    stripDecorators(decorated) === body, JSON.stringify(stripDecorators(decorated)));
  check('③b leadingDecorators 取出同一批 @@ 行（与 strip 互逆）',
    leadingDecorators(decorated).join('\n') === '@@activate\n@@depth 4',
    JSON.stringify(leadingDecorators(decorated)));
  check('③c 正文中间的 @@ 不是装饰器（只认开头连续的那一段）',
    leadingDecorators(body + '\n@@like 中间的').length === 0, '');
}

// —— ④ canon 两处读点不看存储位置 ——
{
  // 同一份内容、两种存储形态：A 两份都有但一致；B 只有条目（0.30.0 之后的目标形态，
  // 也就是第 2 步「保存自愈」删掉 cc_world 之后的样子）。指纹必须相同 —— 否则那一步会让
  // 所有存量卡一次性变成 canon-stale。
  const a = makeCard({ timeline: '甲事件发生在三年前' }, [dimEntry('timeline', '甲事件发生在三年前')]);
  const b = makeCard({}, [dimEntry('timeline', '甲事件发生在三年前')]);
  check('④a cc_world 存不存着不影响指纹（删掉它不该让所有卡变 stale）',
    canonFingerprint(a) === canonFingerprint(b),
    canonFingerprint(a) + ' / ' + canonFingerprint(b));

  const drifted = makeCard({ timeline: '甲事件发生在三年前' }, [dimEntry('timeline', '甲事件发生在五年前')]);
  check('④b 两份不一致 → 指纹跟着条目走（以运行时真正注入的那份为准）',
    canonFingerprint(drifted) === canonFingerprint(makeCard({}, [dimEntry('timeline', '甲事件发生在五年前')])),
    canonFingerprint(drifted));

  const da = deriveCanonDraft(a);
  const db = deriveCanonDraft(b);
  check('④c canon 派生：五维来自条目时也能派生（不再依赖 cc_world 非空）',
    db.rules.length === 1 && db.rules[0].subject === '年表' && db.rules[0].fact === '甲事件发生在三年前',
    JSON.stringify(db.rules));
  check('④d 两种存储形态派生结果一致', JSON.stringify(da.rules) === JSON.stringify(db.rules),
    JSON.stringify(da.rules) + ' / ' + JSON.stringify(db.rules));
}

// —— ⑤ 客户端同构：同一组输入，行为逐字一致 ——
const flush = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); };
{
  const { registration, React } = loadClient({ timers: 'drop' });
  const registered = {};
  globalThis.fetch = async (_u, init) => {
    const req = JSON.parse(init.body);
    return { status: 200, text: async () => JSON.stringify({ type: 'server-response', rpcId: req.rpcId, result: { ok: true, value: {} } }) };
  };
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
  await flush();
  const store = registered['conversation.input.dock'].opts.inject('warmup').store;

  // 读：条目优先（与 group-layer 的派生结果逐字相等）
  const withEntry = makeCard({ timeline: '旧值', geo: '地理' }, [dimEntry('timeline', '条目正文')]);
  store.setDraftFromHost(withEntry, { rev: 1 });
  const snapWorld = store.getSnapshot().world;
  check('⑤a 客户端的五维面板读值与 worldOfData 逐字一致',
    JSON.stringify(snapWorld) === JSON.stringify(worldOfData(withEntry.data)),
    JSON.stringify(snapWorld));

  // 写：有条目时改条目（装饰器保留），两侧产出的 draft 相同
  store.setWorldPatch('timeline', '面板改的新值');
  await flush();
  const clientData = store.getSnapshot().draft.data;
  const hostData = makeCard({ timeline: '旧值', geo: '地理' }, [dimEntry('timeline', '条目正文')]).data;
  setWorldDim(hostData, 'timeline', '面板改的新值');
  check('⑤b 客户端写入落点与 setWorldDim 一致（改的是条目正文，不是 cc_world 单写）',
    clientData.character_book.entries[0].content === hostData.character_book.entries[0].content,
    JSON.stringify(clientData.character_book.entries[0].content) + ' / ' + JSON.stringify(hostData.character_book.entries[0].content));
  check('⑤c 客户端同样保留 @@ 装饰器行',
    clientData.character_book.entries[0].content === '@@depth 4\n面板改的新值',
    JSON.stringify(clientData.character_book.entries[0].content));
  check('⑤d 客户端也同步了 cc_world（两份一致，组体检不会立刻报漂移）',
    clientData.extensions.cc_world.timeline === '面板改的新值',
    JSON.stringify(clientData.extensions.cc_world));

  // 写：无条目的维仍然写 cc_world（不会凭空新增条目）
  store.setWorldPatch('factions', '势力新值');
  await flush();
  const d2 = store.getSnapshot().draft.data;
  check('⑤e 没有承载条目的维 → 客户端写 cc_world、且不新增条目',
    d2.extensions.cc_world.factions === '势力新值' && d2.character_book.entries.length === 1,
    JSON.stringify(d2.extensions.cc_world) + ' entries=' + d2.character_book.entries.length);

  delete globalThis.window;
}

// —— ⑥ 源码守卫：同构实现两侧都在（防止只在一边改） ——
{
  const { src: clientSrc } = loadClient({ timers: 'drop' });
  check('⑥a 客户端有 worldOfData 的同构实现',
    /function worldOfData\(d\)\{/.test(clientSrc), '');
  check('⑥b 客户端有 setWorldDim 的同构实现',
    /function setWorldDim\(d, dim, text\)\{/.test(clientSrc), '');
  check('⑥c 客户端仍导出 setWorldPatch（界面写入口不变）',
    /setWorldPatch:setWorldPatch/.test(clientSrc), '');
  // 0.32.2：五维的正文可能就存在卡内条目里，"选中即引用" 给模型的定位不能再说 extensions.cc_world.<dim>
  // —— 模型按那个路径去改会走 cc_patch_world 整维重建（换 id、重建全部条目）。
  check('⑥d 五维面板的引用路径指向承载条目（character_book.entries[i]），不再写 extensions.cc_world.<dim>',
    /"data-cc-ref":ref/.test(clientSrc)
    && /character_book\.entries\["\+ei\+"\]/.test(clientSrc)
    && !/"data-cc-ref":"extensions\.cc_world\."\+key/.test(clientSrc), '');
  check('⑥e 只读时 setWorldPatch 直接返回（不再「先改 state.world 再被下一次轮询弹回」）',
    /function setWorldPatch\(k,v\)\{ if\(isReadOnly\(\)\) return;/.test(clientSrc), '');
  delete globalThis.window;
}

finish();
