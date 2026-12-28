    // ══════════════════════════════════════════════════════════════════
    // [S9] apply —— 三个挂载点注册
    // ══════════════════════════════════════════════════════════════════

    function apply(ctx){
      ensureNeumoTheme();
      ctx.effect(function(){ return ctx.locale.register(NS, { zh:zh, en:en }); }, "cc-studio:locale");
      var store=createStore(ctx);
      // 0.48.0：工坊主题跟随 DSH（Appearance 的 light / dark / system 由宿主解析）。
      // 真源是客户端 theme 服务：active.colorScheme 才是最终亮暗（preference 可能是 system，
      // 不能拿 preference 或主题 id 判断）；theme/change 在用户切换或系统配色变化时都会触发。
      // 服务晚到 / 旧版 DSH 没有该服务时，退回读 ui-layout 与 boot 脚本写在 DOM 上的解析结果：
      // body[data-ds-dark-theme] 存在 = 暗色，html[data-ds-theme-source] = light / dark / system。
      ctx.effect(function(){
        var stopped = false;
        var themeSvc = null;
        try{ if(typeof ctx.get === "function") themeSvc = ctx.get("theme"); }catch(e){}
        try{ if(!themeSvc && ctx.theme) themeSvc = ctx.theme; }catch(e){}
        function syncFromHost(snapshot){
          if(stopped) return;
          var next = null;
          try{
            if(snapshot && snapshot.active && (snapshot.active.colorScheme === "dark" || snapshot.active.colorScheme === "light")){
              next = snapshot.active.colorScheme;
            }
          }catch(e){}
          if(!next) next = hostColorScheme(themeSvc);
          if(store.getSnapshot().theme !== next) store.setTheme(next);
          else applyCcTheme(next);
        }
        syncFromHost();
        var offTheme = null;
        try{ if(typeof ctx.on === "function") offTheme = ctx.on("theme/change", syncFromHost); }catch(e){}
        // theme 服务可能晚于本插件就绪：用 Cordis 的 inject 等它就绪后补一次同步（事件监听已在上面挂好）。
        if(!themeSvc){
          try{
            if(typeof ctx.inject === "function"){
              ctx.inject(["theme"], function(scope){
                try{ themeSvc = scope.theme; }catch(e){}
                syncFromHost();
              });
            }
          }catch(e){}
        }
        // DOM 兜底：宿主把解析结果写到 body / html 属性上（含 system 随 OS 变化）。
        var mo = null;
        try{
          if(typeof MutationObserver === "function" && typeof document !== "undefined"){
            mo = new MutationObserver(function(){ syncFromHost(); });
            if(document.body) mo.observe(document.body, { attributes:true, attributeFilter:["data-ds-dark-theme"] });
            if(document.documentElement) mo.observe(document.documentElement, { attributes:true, attributeFilter:["data-ds-theme-source"] });
          }
        }catch(e){}
        // 最后兜底：system 偏好 + 没有 DOM 属性可观察时，直接听系统配色。
        var mq = null, onMq = null;
        try{
          if(typeof matchMedia === "function"){
            mq = matchMedia("(prefers-color-scheme: dark)");
            onMq = function(){ syncFromHost(); };
            if(mq && mq.addEventListener) mq.addEventListener("change", onMq);
            else if(mq && mq.addListener) mq.addListener(onMq);
          }
        }catch(e){}
        return function(){
          stopped = true;
          try{ if(typeof offTheme === "function") offTheme(); }catch(e){}
          try{ if(mo) mo.disconnect(); }catch(e){}
          try{
            if(mq){
              if(mq.removeEventListener) mq.removeEventListener("change", onMq);
              else if(mq.removeListener) mq.removeListener(onMq);
            }
          }catch(e){}
        };
      }, "cc-studio:theme-follow");
      // 0.28.0：把客户端保存的日志等级同步给宿主（宿主持久化到 cc-logs/settings.json，RPC 埋点也按它过滤）。
      try{ rpc("cc_setLogLevel", { level: store.getSnapshot().logLevel || "info" }).catch(function(){}); }catch(e){}
      // 页面隐藏时把队列里的客户端日志推上去 —— 用户关窗口前的那几条往往正是线索。
      // 0.29.6（审计 P3）：收进 ctx.effect 并返回清理函数。以前注册后从不移除 ——
      // 插件被禁用 / 热替换之后，旧闭包仍会在页面隐藏时调 flushLogsNow()，指向已卸载的 store。
      ctx.effect(function(){
        try{
          if(typeof document === "undefined" || !document.addEventListener) return;
          var onVisibility = function(){
            try{ if(document.visibilityState === "hidden") flushLogsNow(); }catch(e){}
          };
          document.addEventListener("visibilitychange", onVisibility);
          return function(){ try{ document.removeEventListener("visibilitychange", onVisibility); }catch(e){} };
        }catch(e){}
      });
      // CC 模式检测 + 草稿同步：会话切换触发 + CC 模式下按设置间隔轻量轮询。
      // 铁律：拉草稿必须带会话 id（见 pullDraft 注释，issue #5），绝不拿 default 槽顶替。
      ctx.effect(function(){
        var lastHostJson="";
        var lastHostStatusJson="";
        var lastHostKey=null;
        // 拉一份草稿。**必须带 key**：没有会话 id 就什么都不拉。
        // 旧代码在 args={} 时照样发请求，主机在 HTTP 上下文里拿不到 currentInitiator()，
        // draftKeyFrom 回退成 "default" —— 于是「模型写 session-<id>、工坊画 default」两槽并存，
        // 用户看到空壳以为草稿丢了（issue #5）。宁可什么都不画，也不画错槽。
        function pullDraft(sessionId){
          var key = (typeof sessionId==="string" && sessionId) ? sessionId : null;
          if(!key) return Promise.resolve();
          store.setSessionId(key);
          return rpc("cc_getDraft", {sessionId:key}).then(function(res){
            if(!res || !res.ok || !res.value || !res.value.draft) return;
            var gotKey = (typeof res.value.key==="string" && res.value.key) ? res.value.key : null;
        // 期间用户切了会话：这次响应已经过期，丢掉（否则会把上一个会话的草稿画进新会话）
        var cur = store.getSnapshot().currentSessionId;
        // 0.29.5（审计 P1）：`cur` 为 null（切到新会话页，会话域组件卸载）时也要丢弃 ——
        // 原来写成 `if(cur && ...)`，null 会放行，于是旧会话的草稿被画进新会话页。
        if(cur !== key) return;
            // 主机回的槽和我们点名的槽不是同一把：**不渲染**，只把不一致摆到台面上。
            // 正常情况下不该发生（我们总是显式传 sessionId）；留着是为了让这类错位几秒内可见。
            if(gotKey && gotKey !== key){
              ccLog("warn", "draft.slot.mismatch", { req: id8(key), got: id8(gotKey), src: String(res.value.keySource||"") });
              store.setSlotWarn({ requested:key, got:gotKey, source: res.value.keySource||null });
              return;
            }
            store.setSlotWarn(null);
            var alts = res.value.alternateSlots || null;
            // 只对「老版本遗留的 default 槽」做一次性提示：迁过一次就别再每开一个新会话弹一遍
            if(alts && alts.length===1 && alts[0].key==="default"){
              try{ if(localStorage.getItem("dsh-cc-studio-legacy-notice")==="1") alts = null; }catch(e){}
            }
            store.setAlternateSlots(alts);
            // 锁状态每次轮询都刷新（宿主把它放在 draftStatus.lock；无锁 = null）。
            // 预览期间也要刷：LLM 释放后横幅要能变回「可编辑」，但显示的那张预览卡不能因此被换掉。
            store.setLock((res.value.draftStatus && res.value.draftStatus.lock) ? res.value.draftStatus.lock : null);
            var draft=res.value.draft;
            var draftStatus=res.value.draftStatus||null;
            // 预览中：宿主这份草稿是 LLM 的，只更新快照（退出预览时恢复），绝不画到当前草稿上 ——
            // 否则每 4s 轮询就会把用户正在看的预览卡覆盖回 LLM 的卡，预览等于「自己退出」。
            if(store.getSnapshot().preview){
              store.setLlmDraft(draft, draftStatus);
              return;
            }
            // 载入来源 id（0.5.0）：宿主把「这份草稿是从哪张已存卡载入的」落在盘上（sidecar），
            // 刷新页面后据此恢复「已载入 ID」—— 否则内存里的 currentLibraryId 一丢，
            // 再点保存就会新建一张同名重复卡（LLM 侧回环测试抓到的 P0-4）。
            var originId = (typeof res.value.originId==="string" && res.value.originId) ? res.value.originId : null;
            // 0.27.3：来源 id 指向一张**已经不在库里**的卡（删卡时别的会话槽没清 origin，或删除时通信半途失败）
            // → 当成「没有来源」。否则动作栏「删除」会拿着一个不存在的 id，点下去必然失败 ——
            // 用户看到的就是「点了删除，卡还在」（0.27.2 之前最典型的「删不净」）。
            if(originId){
              var snapLib = store.getSnapshot();
              if(snapLib.libraryLoaded){
                var inLib = false;
                var arr = snapLib.library || [];
                for(var li=0; li<arr.length; li++){ if(String(arr[li] && arr[li].id)===originId){ inLib=true; break; } }
                if(!inLib) originId = null;
              }
            }
            if(originId !== store.getSnapshot().currentLibraryId) store.setCurrentLibraryId(originId);
            // 0.25.4：宿主的权威基线（库卡内容指纹）。刷新页面 / 新开会话后前端没有内存基线，
            // 「未保存」判定只能靠它 —— 少了这一步，任何一次切卡都会被误判成「未保存」。
            store.setOriginFingerprint((typeof res.value.originFingerprint==="string" && res.value.originFingerprint) ? res.value.originFingerprint : null);
            try{
              var j=JSON.stringify(draft);
              var stJ=JSON.stringify(draftStatus);
              // 换 key 时缓存必须失效，否则「内容恰好相同」的两把槽之间会互相吞掉更新
              if(j!==lastHostJson || stJ!==lastHostStatusJson || gotKey!==lastHostKey){
                lastHostJson=j;
                lastHostStatusJson=stJ;
                lastHostKey=gotKey;
                var curJ=JSON.stringify(store.getSnapshot().draft);
                var curStJ=JSON.stringify(store.getSnapshot().draftStatus||null);
                if(j!==curJ || stJ!==curStJ){
                  ccLog("debug", "draft.pull", { key: id8(gotKey), rev: (draftStatus && draftStatus.rev) || 0, changed: true });
                  store.setDraftFromHost(draft, draftStatus);
                }
              }
            }catch(e){}
          }).catch(function(){});
        }
        var lastPullAt = 0;
        var lastPullKey = null;
        function pullDraftThrottled(sid){
          var key = (typeof sid==="string" && sid) ? sid : null;
          if(!key) return;                                              // 没有会话 id 就不拉（见 pullDraft 注释）
          // 只节流「同一把 key」的重复请求：旧代码一把全局时间戳会在启动时把
          // 「会话就绪后的第一次正式拉取」直接吞掉（apply 里的初始 pullDraft(null) 先占了坑），
          // 于是 store.currentSessionId 永远没人写 → 轮询永远读 default 槽。
          var now = Date.now();
          if(key === lastPullKey && now - lastPullAt < 500) return;
          lastPullAt = now;
          lastPullKey = key;
          return pullDraft(key);
        }
        // 暴露给 Capsule/Workshop 按会话触发（带节流）
        store._pullDraft = pullDraftThrottled;
        // 手动「刷新」按钮：跳过 500ms 节流，用户点了就必须真拉一次。
        store.setDraftPuller(pullDraft);
        // 注意：这里**不再**做「初始拉一次 default」。启动时还没有会话，拉了只会把 default 槽
        // 的空壳画进工坊；store 里本来就有一份本地空白草稿，够新会话页用了。
        // CC 模式下轻量轮询，保证 LLM 的 cc_* Tool 写入后胶囊实时同步（切换会话时会自动更新 currentSessionId）
        // 仅 CC 模式下以 4s 心跳拉取，标准模式/未触发时不请求
        var timer = setInterval(function(){
          var s = store.getSnapshot();
          var intervalSec = Number(s.pollInterval)||0;
          if(!s.isCcMode || intervalSec===0) return;
          var sid = s.currentSessionId || null;
          if(!sid) return;                                             // 会话 id 未知：不拿 default 顶替
          var elapsed = Date.now() - lastPullAt;
          if(elapsed < intervalSec*1000) return;
          pullDraftThrottled(sid);
        }, 1000);
        return function(){ clearInterval(timer); };
      }, "cc-studio:cc-mode-poll");
      ctx.slots.inject("conversation.input.dock", function(){
        return ctx.slots.register({
          name:"conversation.input.dock",
          id:"dsh-cc-studio-pill",
          order:20,
          locale:NS,
          inject: function(sessionId){ return {store:store, sessionId: sessionId}; }
        }, Capsule);
      });
      ctx.slots.inject("shell.overlay", function(){
        return ctx.slots.register({
          name:"shell.overlay",
          id:"dsh-cc-studio-overlay",
          order:10,
          locale:NS,
          inject: function(){ return {store:store}; }
        }, Workshop);
      });
      // 0.28.2：设置面板改挂插件详情页（keyed by 包名），不再占「设置」导航里的独立一页。
      // 插件页面在 bundle 的 description 与 rows 之间渲染它（view:'page'）。
      ctx.slots.inject("plugins.bundle.config", function(){
        return ctx.slots.register({
          name:"plugins.bundle.config",
          key:"@xia-sc/dsh-cc-studio",
          locale: NS,
          inject: function(){ return {store: store, locale: ctx.locale}; }
        }, SettingsView);
      });
    }
