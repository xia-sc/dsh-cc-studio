    // ══════════════════════════════════════════════════════════════════
    // [S4] createStore —— 状态与全部动作（本文件最大的一块）
    // ══════════════════════════════════════════════════════════════════

    function createStore(ctx){
      var draft=makeDraft();
      // store 层也需要取词（lastMsg 状态文案）。ctx.locale.bind(NS) 返回的函数在**调用时**才读当前语言，
      // 因此这里捕获一次即可随语言切换生效；locale 缺失时回退到内置词表，保证 store 不会因取词失败而崩。
      var t=(function(){
        try{ var f=ctx.locale.bind(NS); return function(k,p){ return f(k,p); }; }
        catch(e){ return function(k){ return zh[k]!==undefined? zh[k] : (en[k]!==undefined? en[k] : k); }; }
      })();
      // [S4.1] store 底座 —— loadSettings / emit / getSnapshot / subscribe / set（改这里会影响全部动作）
      function loadSettings(){
        try{
          var s=JSON.parse(localStorage.getItem("dsh-cc-studio-settings")||"null");
          if(s && typeof s==="object") return {
            poll: s.poll!==false,
            pollInterval: typeof s.pollInterval==="number" ? Math.max(0, Math.min(30, Math.round(s.pollInterval))) : 4,
            autoValidate: s.autoValidate!==false,
            autoSaveOnImport: !!s.autoSaveOnImport,
            // 默认开：升级上来的老设置里没有这个键，`!==false` 才会把默认值定成 true（旧行为只在新用户里成立）。
            draftLock: s.draftLock!==false,
            // 0.15.0 远程导入：地址默认留空，取宿主 cc_listTargets 里 remote.defaultBaseUrl（不在这里写死平台端口）。
            stBaseUrl: typeof s.stBaseUrl==="string" ? s.stBaseUrl : "",
            stAutoProbe: s.stAutoProbe!==false,
            stWorldMode: s.stWorldMode==="overwrite" ? "overwrite" : "skip",
            // 0.27.1：默认不覆盖（ST 里同名卡可能正是用户想保留的那张）；勾选才传 preserved_name。
            stOverwriteCard: s.stOverwriteCard===true,
            stUser: typeof s.stUser==="string" ? s.stUser : "",
            // 0.28.0 诊断日志等级（off/error/warn/info/debug）；客户端与宿主同一套值。
            // 0.42.0：0.29.0 那个「DeepSeek 专项优化」开关随整块功能删除，读设置时不再取它 ——
            // 老用户 localStorage 里留着的旧键会被自然忽略，不需要迁移，也不会报错。
            logLevel: (function(v){ return ["off","error","warn","info","debug"].indexOf(v)>=0 ? v : "info"; })(s.logLevel)
          };
        }catch(e){}
        return { poll:true, pollInterval:4, autoValidate:true, autoSaveOnImport:false, draftLock:true,
          stBaseUrl:"", stAutoProbe:true, stWorldMode:"skip", stOverwriteCard:false, stUser:"", logLevel:"info" };
      }
      var _saved = loadSettings();
      setClientLogLevel(_saved.logLevel);   // 客户端等级与设置项同步（rpc 埋点从第一刻起就按它过滤）
      // 兼容旧开关：poll=false 视为 0 秒
      if(_saved.poll===false) _saved.pollInterval = 0;
      // 0.12.3：CC 模式状态必须带「归属」（ccSessionId）。isCcMode 只是一个显示位，
      // 没有归属时它会在切会话的瞬间把上一个会话的结论当成新会话的结论 ——
      // 这就是「从 CC 会话切到非 CC 会话，胶囊不消失、要再切一次才消失」的根因。
      var draftPuller = null;   // 由 apply() 注入的「立即拉草稿」函数（手动刷新用，不节流）
      // 0.47.0（Issue #32）：工坊主题（Soft UI Evolution 亮 / 暗）；只存本地偏好，不写宿主。
      var _theme = "light"; try{ if(localStorage.getItem("dsh-cc-studio-theme") === "dark") _theme = "dark"; }catch(e){}
      var state={ draft: draft, draftStatus: null, cur:0, panelOpen:false, sideExpanded:false, isCcMode:false, ccSessionId:null, ccSource:"none", currentSessionId:null, slotWarn:null, alternateSlots:null, world:{ timeline:"", factions:"", geo:"", power:"", daily:"" }, busy:null, valid:{valid:true,errors:[],warnings:[]}, validationReport:null, lastMsg:null, library:[], libraryQuery:"", libraryCollapsed:false, libraryBusy:null, deletedSnapshots:[], theme:_theme, loreText:"", loreResult:null, loreDiff:null, loreBusy:false, loreError:null, groups:[], groupAdminOpen:false, groupAdminMsg:null, currentGroupId:"", relations:null, relBusy:null, relIssues:null, relByCheck:null, currentLibraryId:null, savedFingerprint:null, originFingerprint:null, lastSessionId:null, rpcError:null, libraryLoaded:false, logLevel:_saved.logLevel, logInfo:null, buildInfo:null, book:null, bookBusy:null, bookMerge:false, editingWorld:null, editingWorldRevert:null, editingText:null, pollEnabled:_saved.poll, pollInterval:_saved.pollInterval, autoValidate:_saved.autoValidate, autoSaveOnImport:_saved.autoSaveOnImport, draftLock:_saved.draftLock, lock:null, preview:null, llmDraft:null, llmWorld:null, llmDraftStatus:null, targets:null, exportOpen:false, exportTarget:null, exportBook:null, exportBookBusy:false,
        // 0.15.0 远程导入（SillyTavern）：地址/自动探测/同名书策略/认证都放 store；
        // 密码只在本次会话内存（stPass），绝不写 localStorage。
        stBaseUrl:_saved.stBaseUrl, stAutoProbe:_saved.stAutoProbe, stWorldMode:_saved.stWorldMode,
        stOverwriteCard:_saved.stOverwriteCard,
      stUser:_saved.stUser, stPass:"", stShowAuth:false, stProbe:null, stBusy:null, stResult:null,
      stCandidates:null,
        stImageB64:null, stImageName:null };
      var listeners=new Set();
      function emit(){ listeners.forEach(function(fn){ try{fn();}catch(e){console.error(e);} }); }
      function getSnapshot(){ return state; }
      function subscribe(fn){ listeners.add(fn); return function(){ listeners.delete(fn); }; }
      function set(up){ state=Object.assign({}, state, up); emit(); }
      // 0.27.3：传输层失败订阅（见文件开头的 rpc()）。只把「最近一次」失败放进 state，
      // 工坊顶部据此显示红色横幅 —— 失败绝不允许静默（0.27.0 迁移后失联时界面照常渲染本地草稿，
      // 用户看到的是「删不干净/存不上」，我们这边却一个字都没有）。
      onRpcFailure(function(info){
        if(!info){ if(state.rpcError) set({rpcError:null}); return; }
        var next={ endpoint:String(info.endpoint||""), code:String(info.code||""), status:Number(info.status||0), message:String(info.message||"") };
        var prev=state.rpcError;
        if(prev && prev.endpoint===next.endpoint && prev.code===next.code && prev.status===next.status) return;
        set({rpcError:next});
      });
