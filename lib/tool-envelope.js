/**
 * 工具返回信封（0.34.0 从 lib/agent.js 拆出）：**所有 33 个 cc_* 工具的统一收口**。
 *
 * 它做四件事，缺一件都会在实测里出问题：
 *   ① expectedRev 不符 → 直接拒绝（别拿过期前提写草稿）；
 *   ② 不传 expectedRev 时也检测「两次调用之间别人写过」→ revDrift（结构化中性同步信息；0.44.0 / Issue #26 起不再写 warning）；
 *   ③ 每个返回补 cardName / cardId / draftStatus（工坊与模型都靠它知道自己动的是哪张卡）；
 *   ④ 出门前统一 sanitizeJson —— 一个 undefined 就会让整次工具调用失败。
 *
 * 改这里 = 改所有工具的行为，改完跑 tests/tools-contract.test.mjs 与 tests/draft-lock.test.mjs。
 */
import { keyFor, draftMeta, draftRevOnDisk, getDraft, draftStatusFor, sanitizeJson,
  readDraftLockSync, externalChangeNotice, freshNotice } from "./agent-runtime.js";

export function makeTool(ctx, build){
  return (def) => {
    const raw = def.execute;
    def.execute = async function(args, exec){
      const k = keyFor(ctx, exec);
      const meta = draftMeta(k);
      const expected = (args && typeof args.expectedRev === "number") ? args.expectedRev : null;
      const beforeRev = draftRevOnDisk(k);
      // 0.11.0 流程引导：记下本次调用前有没有锁。第一次建立锁时给模型一条明确提示 ——
      // 只靠 cc_validate 终态的 next 提醒，弱模型经常「写完直接总结」而不调 cc_release_draft，
      // 工坊就一直只读。让它第一次写草稿时就知道「完成时必须交还」。
      const lockBefore = readDraftLockSync(k);
      // S1 补充（0.7.1）：把「本次调用开始前工具半记着的盘上版本」捕下来，返回里一并报出 ——
      // 模型可以随时对账：`watchedRev ≠ rev` 就说明这两次调用之间有别人写过。第五轮实测里，
      // 测试者想验证「不传 expectedRev 也能发现漂移」，却在工具序列内造不出漂移（自己写的 rev
      // 会被记成自己的），有了这个字段它就能自己看懂机制，不必靠猜。
      const watchedRevAtStart = (typeof meta.rev === "number") ? meta.rev : null;
      // —— S1（0.7.0）：不传 expectedRev 时的「被动提醒」——
      // 上次调用结束时我记着的 rev（meta.rev）与盘上现在的不一致，说明**在我两次动手之间别人写过**：
      // 工坊界面点了保存、host 恢复、或另一个会话在动同一把槽。弱模型不会主动传 expectedRev，
      // 但它至少该知道自己手上的前提过期了 —— 第四轮实测里 LLM 就是在这里完全无感知的。
      // 自己不传 expectedRev 的写调用不算漂移（rev 由本次自己推进，后置会同步回 meta.rev）。
      // 0.19.0 反馈 8：`meta.rev` 可能是 `undefined`（draftMeta 的初始对象里没有这个键），
      // 而 `undefined !== null` 为 true —— 于是每次 cc_get_card 都报「草稿已被外部修改
      // （rev undefined → 75）」。只有**真的持有过一个数字版本号**时才谈得上漂移。
      const driftFrom = (expected === null && typeof meta.rev === "number" && beforeRev !== null && beforeRev !== meta.rev) ? meta.rev : null;
      if(expected !== null){
        const actual = beforeRev;
        if(actual !== null && actual !== expected){
          const d = getDraft(ctx, exec);
          const st = draftStatusFor(k, d);
          return sanitizeJson({ ok:false, staleRev:true, expectedRev:expected, actualRev:actual, build: build,
            cardName: st.cardName, cardId: st.cardId, draftStatus: st,
            error:"草稿已被外部修改（期望 rev=" + expected + "，实际 rev=" + actual + "）—— 你手上的前提过期了。请先 cc_get_card 确认当前卡片（当前卡名：「" + (st.cardName || "未命名") + "」）再决定要不要重试。" });
        }
      }
      const res = await raw(args, exec);
      try{
        const d = getDraft(ctx, exec);
        const st = draftStatusFor(k, d);
        const afterRev = draftRevOnDisk(k);
        if(afterRev !== null) meta.rev = afterRev;   // 记下「本次调用结束时我见到的版本」，供下一次比对
        if(res && typeof res === "object"){
          if(!res.draftStatus) res.draftStatus = st;
          res.draftStatus.watchedRev = watchedRevAtStart;
          res.cardName = st.cardName;
          res.cardId = st.cardId;
          res.build = build;   // 版本标识：测试者能一眼确认「我测的是不是最新代码」（第五轮流程建议）
          if(driftFrom !== null){
            // 0.44.0（Issue #26）：不带 expectedRev 的被动 rev 漂移通常是工坊界面保存 / 载入 / 删除、host 恢复或另一个会话
            // 写过草稿，且本工具已按盘上最新内容继续 —— 自动同步成功，不是数据冲突。改放结构化 revDrift（synced:true +
            // 中性 message），不再塞进 warnings 制造「故障」错觉。真正的版本冲突（expectedRev 不符）仍在上面以 staleRev
            // 硬拒绝；可能丢内容的提示（freshNotice / recovered / 首次上锁）保持原样。
            res.revDrift = { from: driftFrom, to: beforeRev, synced: true, message: externalChangeNotice(k, d, driftFrom, beforeRev) };
          }
          // S2（0.7.0）：新草稿提示只在这里出一次 —— `pendingFresh` 由 getDraft 在「内存与磁盘都
          // 没有草稿、现建了一张空卡」时打上，cc_new_card 主动重置则清掉它（有意重置 ≠ 内容丢失）。
          const freshReason = meta.pendingFresh;
          if(freshReason){
            meta.pendingFresh = null;
            const note = freshNotice({ pendingFresh: freshReason });
            if(note && !(Array.isArray(res.warnings) && res.warnings.indexOf(note) >= 0)){
              res.warnings = (Array.isArray(res.warnings) ? res.warnings : []).concat([note]);
            }
          }
          // 首次上锁的流程引导（见函数开头 lockBefore 的注释）：只在「无锁 → 有锁」这一次出现，
          // 之后每次写只是续期，不再刷屏。
          if(!lockBefore){
            const lockAfter = readDraftLockSync(k);
            if(lockAfter){
              const lockNote = "🔒 已为当前草稿建立创作锁（工坊在此期间只读、用户载入只进预览）。创作完成时（cc_validate 通过后）**必须调用 cc_release_draft 交还草稿编辑权**，否则用户无法在工坊微调；你继续写会自动续期，不会重复锁。";
              if(!(Array.isArray(res.warnings) && res.warnings.indexOf(lockNote) >= 0)){
                res.warnings = (Array.isArray(res.warnings) ? res.warnings : []).concat([lockNote]);
              }
            }
          }
        }
        // 0.44.0（Issue #19）：默认精简返回 —— 删除 workflow.metrics（约 300 字符的纯数字明细，工具内部逻辑早已算完）；
        // 传 verbose:true 时保留（连同完整 workflow.next 与 metrics）。真正变化的字段（ok/changed/rev/warnings）不受影响。
        if(!(args && args.verbose === true) && res && typeof res === "object" && res.workflow && typeof res.workflow === "object" && Object.prototype.hasOwnProperty.call(res.workflow, "metrics")){
          res.workflow = Object.assign({}, res.workflow);
          delete res.workflow.metrics;
        }
      }catch(e){}
      // B1 的第二道防线：无论各工具返回什么，出门前统一过一遍 JSON 往返，绝不把 `undefined`
      // 留给 DSH 的 lossless-JSON 校验（一个 undefined 就会让整次工具调用报错）。
      return sanitizeJson(res);
    };
    return ctx.tools.register(def);
  };
}
