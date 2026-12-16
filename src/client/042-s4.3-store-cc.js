      // [S4.3] CC 模式与会话归属 —— applyCcVerdict / applyChromeCc / setSessionId / reportKey
      function applyCcVerdict(sessionId, isCc, source){
        var sid = (typeof sessionId==="string" && sessionId) ? sessionId : null;
        if(!sid || sid !== (state.currentSessionId||null)) return false;   // 不属于当前会话：丢弃
        var next = !!isCc;
        var src = source || "none";
        if(next === state.isCcMode && state.ccSessionId === sid && state.ccSource === src) return false;
        set({ isCcMode: next, ccSessionId: sid, ccSource: src });
        return true;
      }
      function applyChromeCc(isCc){
        if((state.currentSessionId||null) !== null) return false;          // 会话域在管：根域无权表态
        if((state.ccSessionId||null) !== null) return false;               // 当前结论属于某个会话：不许覆盖
        var next = !!isCc;
        if(next === state.isCcMode) return false;
        // 「熄灭」只熄根域自己点亮的那一个：投影 / 主机得出的结论（哪怕 currentSessionId 一时
        // 还没发布、看起来像「没有会话」）不能被根域的 DOM 判断冲掉。
        if(!next && state.ccSource !== "dom") return false;
        set({ isCcMode: next, ccSource: "dom" });
        return true;
      }
      // 兼容旧调用（导出面 + 既有测试）：等价于根域的受限写入口。
      function setIsCcMode(v){ return applyChromeCc(v); }
      /**
       * 体检结果属于「哪张卡 + 哪个 rev」。换卡 / 草稿被模型改过之后，上一次的结论就不再属于这张卡。
       * 0.24.2 修复：以前 validationReport 只在点「校验」时更新，左栏切卡后总览还显示上一张卡的
       * 「3 个必须修」（用户截图）—— 现在 result 带上 key，过期立刻作废并由 effect 重跑。
       */
      function reportKeyFor(st){
        st = st || {};
        return String(state.currentLibraryId || st.cardId || "") + "#" + String(st.rev == null ? 0 : st.rev);
      }
      function reportKeyOf(){ return reportKeyFor(state.draftStatus); }
      /** 对外暴露的名字（store.reportKey()）——测试要求导出的方法都有同名函数声明。 */
      function reportKey(){ return reportKeyOf(); }
      function setDraftFromHost(draft, status){
        // 新快照的 key 与上次体检的 key 不一致 → 旧结论作废（valid 徽标沿用，等自动体检刷新）。
        try{
          var nextKey = reportKeyFor(status);
          var rep0 = state.validationReport;
          if(rep0 && rep0.key && rep0.key !== nextKey) set({ validationReport: null });
        }catch(e0){}
        try{ var j=JSON.stringify(draft); var curJ=JSON.stringify(state.draft); var stJ=JSON.stringify(status||null); var curStJ=JSON.stringify(state.draftStatus||null); if(stJ!==curStJ) set({draftStatus: status||null}); if(j!==curJ){ var nw=worldOfData(draft&&draft.data); var curW=state.world; if(JSON.stringify(nw)!==JSON.stringify(curW)) set({draft: draft, world: nw}); else set({draft: draft}); } }catch(e){ try{ set({draft: draft, world: worldOfData(draft&&draft.data)}); }catch(e2){ set({draft: draft}); } } }
      /**
       * 发布「当前会话」。**会话一变，CC 模式的结论立刻作废**（0.12.3 的核心修复）。
       *
       * 旧实现只在有 id 时写、从不写 null，也从不碰 isCcMode：
       *   ① 从 CC 会话切到非 CC 会话时，isCcMode 还是上一个会话的 true，胶囊赖着不走；
       *      能不能翻回 false 完全取决于「那一瞬间会话投影恰好可用」——用户看到的是
       *      「再切一次才消失」（第二次切换时投影才到）。
       *   ② 切到新会话页（此时没有会话）时 currentSessionId 永远停在上一个会话，根域实例
       *      继续拿旧会话 id 判定，新会话页的预设芯片永远接管不了。
       * 现在：id 变化 = 旧结论与旧会话一起进入「待定」（isCcMode=false + ccSessionId=null），
       * 由会话投影或主机 RPC 重新确认（见 useCcPreset）。宁可短暂不显示，也不显示错的。
       */
      function setSessionId(id){
        var next = (typeof id==="string" && id) ? id : null;
        if(next === (state.currentSessionId||null)) return;
        var up = {
          currentSessionId: next,
          isCcMode: false,
          ccSessionId: null,
          ccSource: next ? "pending" : "none"
        };
        // 0.25.4：**换了会话**（两边都有 id 且不同）时，草稿的「来源卡 id」与两个「已保存基线」
        // 都属于旧会话那把草稿槽，必须一起清掉 —— 否则新会话里第一次切卡会拿旧会话的基线去比，
        // 直接弹「还没保存到角色库」（用户反馈：新建会话 → 开工坊 → 切角色，必弹）。
        // 只清基线、不动 `draft`：正在显示的草稿由紧随其后的 pullDraft 覆盖；而「只读预览」
        // 期间不该被清空（预览是用户主动打开的一张卡，不属于会话切换的语义）。
        if(next && state.lastSessionId && state.lastSessionId !== next){
          ccLog("info", "session.switch", { from: id8(state.lastSessionId), to: id8(next) });
          up.currentLibraryId = null;
          up.savedFingerprint = null;
          up.originFingerprint = null;
        }
        if(next) up.lastSessionId = next;
        set(up);
      }
      /** 宿主回传的「库卡内容指纹」基线（0.25.4）：只参与「未保存」判定，不参与渲染。 */
      function setOriginFingerprint(fp){
        var next = (typeof fp==="string" && fp) ? fp : null;
        if(next === (state.originFingerprint||null)) return;
        set({originFingerprint: next});
      }
      // 草稿槽不一致告警（issue #5）：主机回传的 key 与我们要的不是同一把时，绝不把它当当前草稿画出来。
      function setSlotWarn(w){ set({slotWarn: w||null}); }
      function setAlternateSlots(list){ set({alternateSlots: (list && list.length)? list : null}); }
      // ———————————————— 0.11.0 LLM 草稿锁：只读 / 只读预览 ————————————————
      // 锁的状态来自宿主 cc_getDraft 的 draftStatus.lock（不另开端点）：轮询本来就在跑，
      // 多一条 RPC 只会多出一个「客户端与宿主对锁看法不一致」的窗口。
      // 判定必须只用宿主给的字段（stale / active 由宿主按自己的时钟算好）：客户端再算一遍时间，
      // 一旦两边时钟/时区有偏差，就会出现「宿主说锁着、界面说能写」的裂缝。
