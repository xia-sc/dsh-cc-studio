      // [S4.6] 草稿推送与 CC 探测 —— pushDraftToHost / refreshFromHostForLock / checkIsCcMode / updateDraft
      function pushDraftToHost(force){
        // 第二道闸：UI 已经只读（输入框 readOnly / 按钮 disabled），这里防的是「锁在两次轮询之间
        // 突然出现」与程序化调用 —— 锁定时把本地草稿推上去，等于替 LLM 覆盖它正在写的内容。
        // force = 用户已经确认放弃这张卡（删除路径）：此时必须真的写进去，否则界面上清空了、
        // 盘上还是旧草稿，下一次轮询就把它画回来（「删不干净」）。
        if(isReadOnly() && !force) return;
        try{
          var sid = state.currentSessionId || null;
          var args = sid ? {draft: state.draft, sessionId: sid} : {draft: state.draft};
          rpc("cc_setDraft", forceArgs(args, !!force)).then(function(res){
            // 「拉草稿」与「写草稿」之间的窗口里 LLM 上了锁：宿主明确拒绝（details.code=draft-locked）。
            // 拉一次 cc_getDraft 把锁与盘上真实草稿拉回来，并把「这次修改没写进去」说清楚 ——
            // 否则用户只会看到刚打的字过几秒自己变回去，完全不知道发生了什么。
            if(res && res.ok===false && res.error && res.error.details && res.error.details.code==="draft-locked"){
              set({lastMsg: t("lock.msg.writeBlocked")});
              refreshFromHostForLock();
            } else if(res && res.ok===false){
              // 0.35.1：**任何**写盘失败都要说出来，不能只认 draft-locked。
              // 用户报的「删了库卡、重启后那张卡又回到草稿」就是这里静默吞掉了 invalid-card
              // （清空后的空卡没有名字，被宿主的写盘门禁拒了；界面清了、盘上还是旧卡）。
              var code = String((res.error && res.error.details && res.error.details.code) || (res.error && res.error.code) || "unknown");
              var detail = String((res.error && res.error.message) || "").slice(0, 120);
              set({ lastMsg: t("store.writeFailed", { code: code, detail: detail }) });
            }
          }).catch(function(){});
        }catch(e){}
      }
      /** 写被锁拒绝后的补救：拉一次 cc_getDraft，刷新锁（顺带同步盘上真实草稿）。没有会话 id 就不拉（铁律）。 */
      function refreshFromHostForLock(){
        var sid = state.currentSessionId || null;
        if(!sid) return Promise.resolve();
        return rpc("cc_getDraft", {sessionId: sid}).then(function(res){
          if(!res || !res.ok || !res.value) return;
          var st = res.value.draftStatus || null;
          if(st) setLock(st.lock || null);
          if(!res.value.draft) return;
          if(state.preview) setLlmDraft(res.value.draft, st);
          else setDraftFromHost(res.value.draft, st);
        }).catch(function(){});
      }
      // —— 主机侧的 CC 模式确认（0.12.3 重写）——
      // 旧实现有三个坑叠在一起：
      //   ① 响应没有会话归属校验：切会话期间晚到的 cc_isCcMode 会把上一个会话的结论写到新会话上；
      //   ② _ccCheckInflight 直接丢弃「同会话的第二次请求」，于是切换过程中最重要的一次确认消失；
      //   ③ 唯一的调用点带着 `if(!isCcMode)` 的前置条件 —— 从「是」切到「不是」的路径**永远问不到主机**，
      //      而这条路径正是用户报的 bug（切到非 CC 会话胶囊不消失）。
      // 现在：查询序号 + 当前会话归属双重校验；失败一律不写（宁可不显示，也不写假结论）。
      var _ccCheckAt = {};
      var _ccSeq = 0;
      function checkIsCcMode(sessionId, force){
        var key = (typeof sessionId==="string" && sessionId) ? sessionId : null;
        if(!key) return Promise.resolve(false);
        var now = Date.now();
        // 同一会话 5s 内最多查一次；force 绕过（会话刚切换时必须立刻查）
        if(!force && _ccCheckAt[key] && now - _ccCheckAt[key] < 5000) return Promise.resolve(false);
        _ccCheckAt[key] = now;
        var seq = ++_ccSeq;
        return rpc("cc_isCcMode", {sessionId: key}).then(function(res){
          if(seq !== _ccSeq) return false;                          // 已经有更新的一次查询
          if((state.currentSessionId||null) !== key) return false;   // 已经切走了
          if(!res || !res.ok) return false;                          // 查询失败：保持现状，不写假结论
          return applyCcVerdict(key, !!(res.value && res.value.isCc), "host");
        }).catch(function(){ return false; });
      }
      function updateDraft(mut){
        // 只读（LLM 锁定 / 预览）时连本地草稿都不改：改了不落盘，下一次轮询就会被宿主版本覆盖 ——
        // 用户看到的是「刚打的字凭空消失」，比一开始就拦下来更费解。
        if(isReadOnly()) return;
        var d=JSON.parse(JSON.stringify(state.draft));
        mut(d.data);
        // 无实际改动则不落盘、不推宿主、不动 modification_date：
        // 否则「打开大框 → 取消」这类空操作也会刷新修改时间并触发一次宿主写入
        if(JSON.stringify(d.data)===JSON.stringify(state.draft.data)) return;
        d.data.modification_date=nowSec();
        set({draft:d});
        setTimeout(pushDraftToHost, 120);
      }
      // 注：expandIdea / expandWorld 两个 RPC 的前身由宿主侧 mock 提供，已在 67172fd 随示例数据一并删除；
      // 宿主 dispatch 无此 endpoint（会返回 unknown-endpoint），且五维/角色扩写已由 CC 预设的
      // cc_patch_world / cc_patch_character 工具承担，故此处客户端死代码一并移除。
      /**
       * 让模型修（0.24.0）：把拼好的提示词发进当前会话。
       * 前置条件全部在客户端先挡一遍（会话 / CC 模式 / 非空），因为它们决定「发出去有没有用」：
       * 非 CC 模式下模型没有 cc_* 工具，消息发了也只会聊两句。
       */
      async function promptModel(payload){
        var sid = state.currentSessionId || null;
        if(!sid){ set({ lastMsg: t("workshop.fixModel.noSession") }); return false; }
        if(!state.isCcMode){ set({ lastMsg: t("workshop.fixModel.noCc") }); return false; }
        var text = String((payload && payload.text) || "").trim();
        if(!text){ set({ lastMsg: t("workshop.fixModel.empty") }); return false; }
        set({ busy:"promptModel" });
        try{
          var res = await rpc("cc_promptSession", { sessionId: sid, text: text });
          if(res && res.ok && res.value && res.value.accepted){
            set({ busy:null, lastMsg: t("workshop.fixModel.sent") });
            return true;
          }
          set({ busy:null, lastMsg: promptModelError(res) });
          return false;
        }catch(e){
          set({ busy:null, lastMsg: String((e && e.message) || e) });
          return false;
        }
      }
      /** 把宿主 / Remote 的错误码翻成一句人话（未知码保留原文，不吞细节）。 */
      function promptModelError(res){
        var err = (res && res.error) || {};
        var details = err.details || {};
        var code = String(details.code || "");
        var remote = String(details.remoteCode || "");
        if(code === "no-session-controller") return t("workshop.fixModel.noController");
        if(code === "no-session") return t("workshop.fixModel.noSession");
        if(code === "empty-prompt") return t("workshop.fixModel.empty");
        if(code === "prompt-too-long") return t("workshop.fixModel.tooLong");
        if(code === "prompt-failed"){
          if(remote === "session/not-found") return t("workshop.fixModel.sessionGone");
          if(remote === "session/agent-busy") return t("workshop.fixModel.busy");
          return t("workshop.fixModel.failed", { msg: String(err.message || remote || "unknown") });
        }
        return t("workshop.fixModel.failed", { msg: String(err.message || code || "unknown") });
      }
      async function validate(){
        set({busy:"validate"});
        try{
          // [DEEPSEEK-TUNING] 开关（默认关）只影响「这份体检报告要不要多一段鱼八股」：
          // 关着时宿主不加载 lib/yubagu.js，报告与 0.28.x 完全一致。
          // 0.29.5（审计 P1）：**发请求前**先记下这份报告属于哪张卡 / 哪个 rev。
          // 以前在响应到达时才取 reportKeyOf()：这期间用户切了卡，A 的 errors/warnings 会被
          // 记成「属于 B」，而 B 自己的自动体检看到 key 已匹配就直接跳过 —— B 永远得不到自己的报告。
          var reqKey = reportKeyOf();
          var res=await rpc("validate", { card: state.draft, deepseekTuning: !!state.deepseekTuning });
          if(res && res.ok){
            // 请求期间切了卡 → 这份结论属于上一张卡，**丢掉**（只收尾 busy）。
            // 记到当前卡上正是 0.24.2 之后残留的「切角色还显示上一张卡的必须修」的另一条路径。
            if(reqKey !== reportKeyOf()){ set({busy:null}); return; }
            set({busy:null, valid: res.value, lastMsg: res.value.valid? t("store.validatePassed"):t("store.validateFailed"),
            // 0.19.0：把一致性清单留在 store 里给工具栏面板用（只存本次结果，不累积）。
            // 0.23.1：体检报告要按「结构 / 内容」分组，所以把 structural 与 valid 一起留在快照里
            // （以前只留 consistency + canon，结构错误只能去导出弹层看平铺字符串）。
            validationReport: { at: Date.now(),
              key: reqKey,
              valid: !!res.value.valid,
              errors: res.value.errors || [],
              warnings: res.value.warnings || [],
              structural: res.value.structural || null,
              consistency: res.value.consistency || null,
              canon: res.value.canon || null } }); }
          else set({busy:null, lastMsg: String(res.error.message)});
        }catch(e){ set({busy:null, lastMsg:String(e.message)}); }
      }
