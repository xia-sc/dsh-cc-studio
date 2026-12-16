    // [S5.3] store hooks —— useStoreSnapshot（先订阅后探测）/ useCcPreset（会话归属）
    function useStoreSnapshot(store){
      if(store && typeof React.useSyncExternalStore === "function"){
        return React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      }
      var r = React.useState(function(){ return store ? store.getSnapshot() : null; });
      React.useEffect(function(){
        if(!store) return;
        return store.subscribe(function(){ r[1](store.getSnapshot()); });
      }, [store]);
      return r[0];
    }
    /**
     * 探测 CC 模式并写入 store，返回本实例所属的会话 id。
     *
     * 0.12.3：**会话域实例（有 ownId）是唯一的权威判定者**；根域实例（shell.overlay）只读，
     * 外加「没有会话上下文时按预设芯片开关胶囊」。这条分界线不再靠调用点的 `canConclude`
     * 约定，而是由 store 的写入门（applyCcVerdict / applyChromeCc）在数据层拦住越权写入 ——
     * issue #5 的胶囊闪退从结构上就不可能再发生。
     */
    function useCcPreset(store, props, t){
      // ownId：本组件自己绑定的会话 id（跨渲染稳定）。shell.overlay 是根域，没有会话绑定 → null。
      var ownId = ccSessionIdOfProps(props);
      var ccLabel=(typeof t==="function" ? t("preset.ccLabel") : "") || "";
      // 来源 ①：会话自身投影（dsh ≥ 0.2.2 的标准 props.useProjection）。undefined = 宿主没有这个投影。
      // 它绑定的是「本 slot 当前所属的会话」，切换会话时自动跟随，不需要我们先知道会话 id。
      var useProjection = props.useProjection;
      var ownPreset = useProjection ? useProjection("agentPreset") : undefined;
      // 来源 ②：会话列表投影（全版本可用）。selector 必须返回**原始值**（string / null / undefined）——
      // 返回新对象会破坏 uSES 的引用比较，变成每帧都「变了」的无限重渲染。
      var useSessions = props.useSessions;
      var listedPreset = useSessions ? useSessions(function(s){
        try{
          var sid = ownId || store.getSnapshot().currentSessionId || null;
          if(!sid) return undefined;
          var sess = s && s.byId && s.byId[sid];
          var pv = sess && sess.projectionValues;
          if(!pv || typeof pv!=="object" || !Object.prototype.hasOwnProperty.call(pv,"agentPreset")) return undefined;
          var v = pv.agentPreset;
          return (v === null || typeof v === "string") ? v : undefined;
        }catch(e){ return undefined; }
      }) : undefined;
      // 合并两个投影来源：useProjection 的 undefined 表示「这个途径不可用」，不能盖掉列表来源的结论。
      var preset = ccPresetOfValue(ownPreset);
      if(!preset.known){
        var listed = ccPresetOfValue(listedPreset);
        if(listed.known) preset = listed;
      }
      var evaluate=React.useCallback(function(){
        var snap = store.getSnapshot();
        // 同一会话已经拿到过的主机结论：只有归属一致才算数（切会话后旧结论必须失效）。
        var hostVerdict = (ownId && snap.ccSessionId === ownId) ? !!snap.isCcMode : null;
        var decision = decideCcVerdict({
          sessionId: ownId,
          presetKnown: preset.known,
          presetId: preset.preset,
          hostVerdict: hostVerdict,
          domVerdict: ccModeFromDom(ccLabel)
        });
        if(ownId){
          if(decision.verdict !== null) store.applyCcVerdict(ownId, decision.verdict, decision.source);
        } else if(decision.verdict !== null){
          // 根域：只在「没有会话上下文」时表达结论（新会话页的预设芯片）
          store.applyChromeCc(decision.verdict);
        }
        return !!store.getSnapshot().isCcMode;
      }, [store, ownId, preset.known, preset.preset, ccLabel]);
      // 会话域：会话一换就作废旧结论并重新判定。**这是 bug 的修复点** ——
      // 旧代码把「发布会话 id」和「判定 CC 模式」放在两个互不相干的 effect 里，且 setSessionId
      // 从不清理 isCcMode，于是切到非 CC 会话后旧结论一直留着，直到某次切换投影恰好可用。
      React.useEffect(function(){
        if(!ownId) return;
        store.setSessionId(ownId);              // id 变化时 store 会把旧结论清成「待定」
        var isCc = evaluate();
        if(isCc){ if(store._pullDraft) store._pullDraft(ownId); }
        // 本地投影拿不到 → **必须**问主机。旧代码只在 `!isCcMode` 时才问，从「是」切到「不是」
        // 这条路径永远问不到；这里反过来：只要没有本地结论就查（force 绕过 5s 节流）。
        // 主机侧 composedPreset 在会话刚打开时可能还没就绪（agents.get 尚未建立），所以有限重试；
        // 一旦拿到主机结论（ccSessionId === ownId && ccSource === host）就不再打扰。
        var timers=[];
        if(!preset.known){
          store.checkIsCcMode(ownId, true);
          timers=[700,2000,4500].map(function(ms){
            return setTimeout(function(){
              try{
                var snap=store.getSnapshot();
                if(snap.currentSessionId !== ownId) return;
                if(snap.ccSessionId === ownId && snap.ccSource === "host") return;
                store.checkIsCcMode(ownId, true);
              }catch(e){}
            }, ms);
          });
        }
        return function(){ timers.forEach(function(x){ clearTimeout(x); }); };
      }, [ownId, preset.known, preset.preset, evaluate]);
      // 根域实例：没有会话上下文，只在「无会话」时按预设芯片开关胶囊（applyChromeCc 会拦住越权写入）。
      React.useEffect(function(){
        if(ownId) return;
        evaluate();
      }, [ownId, evaluate]);
      // 新会话页切换芯片不会改变会话（此时还没有会话），只能靠轮询 DOM 捕获。
      // 纯本地文本扫描，不打 RPC；判定结果不变时 store 内部不会触发重渲染。
      React.useEffect(function(){
        if(typeof setInterval!=="function") return;
        var timer=setInterval(function(){ try{ evaluate(); }catch(e){} }, 1000);
        return function(){ clearInterval(timer); };
      }, [evaluate]);
      // 会话域实例卸载 = 没有当前会话了（切到新会话页 / 关闭会话）：把 currentSessionId 清成 null，
      // 否则根域实例会一直拿上一个会话的 id 判定，新会话页的预设芯片永远接管不了（旧代码从不写 null）。
      // 只在会话域注册这个清理：根域实例重挂时不能把会话域刚发布的 id 抹掉。
      React.useEffect(function(){
        return function(){ if(ownId){ try{ store.setSessionId(null); }catch(e){} } };
      }, [store, ownId]);
      return ownId || store.getSnapshot().currentSessionId || null;
    }

