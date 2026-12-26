    // ══════════════════════════════════════════════════════════════════
    // [S7] Workshop —— overlay 工坊（七个章节常驻渲染在同一页）
    // ══════════════════════════════════════════════════════════════════

    // [S7.1] Workshop 骨架 —— 局部 state / effects（滚动高亮、轮询、选区） / 章节切换 / 主区装配
    function Workshop(props){
      var store=props.store; var t=props.t;
      // 0.12.4：同样「先订阅、后探测」（理由见 useStoreSnapshot / Capsule 注释）。
      var s = useStoreSnapshot(store);
      var currentId = useCcPreset(store, props, t);
      // 悬停 / 键盘焦点是纯局部视觉状态，不进 store：否则鼠标每移动一次都要重渲染整棵工坊树（右侧预览是整份 JSON）。
      var hoverRef=React.useState(null); var hoverKey=hoverRef[0], setHoverKey=hoverRef[1];
      var focusRef=React.useState(null); var focusKey=focusRef[0], setFocusKey=focusRef[1];
      // 主区底部三块阅读辅助（实时预览 / CBS 速查 / 融合说明）默认全收起：占地方、但不常看
      var foldRef=React.useState({}); var openFold=foldRef[0], setOpenFold=foldRef[1];
      // 从「已存角色」卡片跳进导出页时的来源卡（几秒后自动清掉）：用来给那枚按钮一个即时反馈，
      // 并在导出页把「导出的仍是工坊里这张、你点的那张还没载入」说清楚。清空后回到常态提示。
      var jumpRef=React.useState(null); var jumpFrom=jumpRef[0], setJumpFrom=jumpRef[1];
      // 0.14.0：导出改成**独立弹层**（不再占用中栏一整页）。中栏是「读卡」的地方，
      // 导出是「把卡交出去」的动作 —— 两者混在一页里，用户滑一段正文就会撞见一排下载按钮，
      // 而且离开导出页之后那页的内容（校验错误清单）也跟着消失。弹层让它们各归各位。
      // 开关状态在 store（exportOpen），组件只负责渲染（入口/热更新残留/测试都走同一处）。
      // 0.8.0 关系视图的「添加关系」表单（局部状态，不进 store：它只是草稿输入）
            var relFormRef=React.useState({from:"", to:"", type:"friend", strength:3, direction:"one-way", note:""}); var relForm=relFormRef[0], setRelForm=relFormRef[1];
      // 0.9.0：关系的「添加 / 编辑」改成二级弹窗（列表回到只读的「关系表」形态）
      var relEditRef=React.useState(null); var relEdit=relEditRef[0], setRelEdit=relEditRef[1];
      var relAddRef=React.useState(false); var relAddOpen=relAddRef[0], setRelAddOpen=relAddRef[1];
      // 0.8.1：NPC 名改用内联输入（不再用 window.prompt —— 内嵌 webview 会拦掉它）
      // 0.23.0：重命名 / 新建分组改成弹框（null = 关着，字符串 = 正在输入的草稿）。
      var renameDraftRef=React.useState(null); var renameDraft=renameDraftRef[0], setRenameDraft=renameDraftRef[1];
      // 0.39.0：分组管理弹层的输入草稿（gaEdit = 正在重命名的组 {id,name}；gaNew = 新建分组输入框）——
      // 只是输入草稿，不进 store；开关在 store（groupAdminOpen）方便统一关闭。
      var gaEditRef=React.useState(null); var gaEdit=gaEditRef[0], setGaEdit=gaEditRef[1];
      var gaNewRef=React.useState(""); var gaNew=gaNewRef[0], setGaNew=gaNewRef[1];
      // 0.24.0「让模型改」弹框：开关 + 用户描述（局部状态，不进 store —— 它只是草稿输入）
      var modelFixRef=React.useState(false); var modelFixOpen=modelFixRef[0], setModelFixOpen=modelFixRef[1];
      var modelFixTextRef=React.useState(""); var modelFixText=modelFixTextRef[0], setModelFixText=modelFixTextRef[1];
      // 0.24.0「选中即引用」：在正文里选中一段 → 浮出「✨ 让模型改」→ 弹框写「哪里不好」。
      // selQuote = 正在浮出的选区（null = 没有）；quoteTarget = 已锁定、正在弹框里显示的那一段。
      var selQuoteRef=React.useState(null); var selQuote=selQuoteRef[0], setSelQuote=selQuoteRef[1];
      var quoteTargetRef=React.useState(null); var quoteTarget=quoteTargetRef[0], setQuoteTarget=quoteTargetRef[1];
            var npcDraftRef=React.useState(""); var npcDraft=npcDraftRef[0], setNpcDraft=npcDraftRef[1];
      // 0.9.0 共享世界书的「＋ 新条目」表单（局部状态，不进 store：只是草稿输入）
      var bookFormRef=React.useState({name:"", keys:"", content:""}); var bookForm=bookFormRef[0], setBookForm=bookFormRef[1];
      // 0.24.2：一个 key 只自动试一次（失败也不反复打 RPC）
      var autoValidateKeyRef = React.useRef("");
      var panelElRef = React.useRef(null);
      var panelWasOpenRef = React.useRef(false);
      var loreScopeRef = React.useRef("");
      var subPrevRef = React.useRef("");
      var subTriggerRef = React.useRef(null);
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(s.busy === "validate") return;
        var key = "";
        try{ key = store.reportKey(); }catch(e){ return; }
        if(!key) return;
        var rep = s.validationReport;
        if(rep && rep.key === key) return;             // 体检结果就是这张卡这一版
        if(autoValidateKeyRef.current === key) return; // 这个 key 已经试过
        autoValidateKeyRef.current = key;
        store.validate();
      }, [s.panelOpen, s.currentLibraryId, s.draftStatus && s.draftStatus.rev, s.validationReport, s.busy]);
      React.useEffect(function(){
        if(s.panelOpen){
          store.refreshLibrary(); store.refreshGroups(); store.refreshTargets();
          // 0.9.0：面板一开就把当前组的共享世界书拉回来（左侧徽章与共享书视图都靠它）
          if(String(s.currentGroupId||"") && s.currentGroupId !== "__none") store.loadBook();
        }
      }, [s.panelOpen]);
      // 0.47.0（Issue #27）：世界书页打开（或切卡 / 宿主草稿 rev 变化）时自动跑一次「试一句」，
      // 用户不用先点按钮就能看到命中与常驻开销；失败只进 loreError，不污染 lastMsg。
      React.useEffect(function(){
        if(!s.panelOpen){ loreScopeRef.current = ""; return; }
        if(s.cur !== 2) return;
        var scope = String(s.currentSessionId || "") + "|" + String(s.currentLibraryId || "");
        if(loreScopeRef.current === scope) return;
        loreScopeRef.current = scope;
        // 首次进入世界书 / 切卡 / 切会话时重跑，并清掉上一份草稿留下的 diff；
        // 不随滚动高亮回切或轮询 rev 反复重跑（否则用户刚改完 key 的命中 diff 会被冲成「命中无变化」）。
        if(!s.loreText){ try{ store.clearLoreResult(); }catch(e){} return; }
        store.runLorePreview(s.loreText, true);
      }, [s.panelOpen, s.cur, s.currentLibraryId, s.currentSessionId]);
      // 0.24.0：选中正文一段文字 → 浮出「✨ 让模型改」。
      // 只认 #cc-scroller 内的选区（工坊正文），且至少 4 个字 —— 单击、拖动滚动条、
      // 选中卡片标题这种都不该弹。mouseup 管鼠标，keyup 管 Shift+方向键。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(typeof document === "undefined" || !document.addEventListener) return;
        function readSelection(){
          try{
            var sel = window.getSelection && window.getSelection();
            if(!sel || !sel.rangeCount){ setSelQuote(null); return; }
            var text = String(sel.toString() || "").replace(/\s+/g, " ").trim();
            if(text.length < 4){ setSelQuote(null); return; }
            var sc = document.getElementById("cc-scroller");
            var range = sel.getRangeAt(0);
            var node = range.commonAncestorContainer;
            var el = node && node.nodeType === 3 ? node.parentNode : node;
            if(!sc || !el || !sc.contains || !sc.contains(el)){ setSelQuote(null); return; }
            // 向上找最近的 data-cc-ref 标记：告诉模型这段文字属于哪个字段 / 条目。
            var ref = "", cur = el;
            while(cur && cur !== sc){
              if(cur.getAttribute){ var m = cur.getAttribute("data-cc-ref"); if(m){ ref = String(m); break; } }
              cur = cur.parentNode;
            }
            // 定位一律换到**滚动容器的内容坐标**：overlay 的 backdrop-filter 会把 position:fixed
            // 的包含块改成 overlay 自己，浮条会飘到窗口左上角（0.24.0 实测踩到）。
            var scRect = sc.getBoundingClientRect ? sc.getBoundingClientRect() : { left: 0, top: 0 };
            var tail = { left: 0, top: 0, height: 0 };
            var isField = !!(el && el.tagName && (el.tagName === "TEXTAREA" || el.tagName === "INPUT"));
            if(!isField){
              var rr = range.getBoundingClientRect ? range.getBoundingClientRect() : null;
              // textarea / input 内的选区在 Chrome 里 rect 全 0 —— 所以字段一律回退到元素自身。
              if(rr && (rr.width || rr.height)) tail = { left: rr.left, top: rr.top, height: rr.height };
            }
            if(!tail.height){ var er = el.getBoundingClientRect ? el.getBoundingClientRect() : null; if(er) tail = { left: er.left, top: er.top, height: er.height }; }
            var scrollLeft = sc.scrollLeft || 0, scrollTop = sc.scrollTop || 0;
            setSelQuote({
              text: text.slice(0, 600), ref: ref,
              left: tail.left - scRect.left + scrollLeft,
              top: tail.top - scRect.top + scrollTop,
              height: tail.height || 18,
              scrollTop: scrollTop, scrollLeft: scrollLeft,
              viewW: sc.clientWidth || 0, viewH: sc.clientHeight || 0
            });
          }catch(e){ setSelQuote(null); }
        }
        document.addEventListener("mouseup", readSelection);
        document.addEventListener("keyup", readSelection);
        return function(){
          document.removeEventListener("mouseup", readSelection);
          document.removeEventListener("keyup", readSelection);
        };
      }, [s.panelOpen]);
      // 0.14.0：cur=3 是「导出页」时代的热更新残留值 —— 归一到总览并打开弹层，中栏不再有空白页。
      React.useEffect(function(){
        if(s.cur===3){ store.setCur(5); store.openExport(); }
      }, []);   // 空依赖：只绑一次；当前 cur 从 store.getSnapshot() 读，不靠闭包
      // 0.22.0：滚轮滚动时反推「当前章节」（锚点高亮）。点击锚点走 scrollToSection，这里处理手动滚动。
      // 判定用「顶部 24px 内最先贴顶的那一节」——用「视口中线」会漏掉短章节（开场只有 ~300px 高）。
      //
      // 0.22.1 修复（用户截图）：现象 —— 打开工坊后滚下方正文，顶部锚点高亮一动不动（但点锚点能跳）。
      // 根因 —— 这个 effect 原来依赖 [s.cur]，而 Workshop 关着时也一直挂在 shell.overlay 上：
      //   首帧渲染时 #cc-scroller 还没进 DOM，effect 里 getElementById 拿到 null 就 return；
      //   打开面板时 cur 通常没变（默认 0），effect 不重跑 → scroll 监听器一次都没装上。
      // 修法 —— 依赖改成 [s.panelOpen]（开了才绑、关了自动解绑），回调里用 getSnapshot 读 cur，
      //   不再让「章节变化」重建监听器。
      var scrollLockRef = React.useRef(0);   // 点击锚点后的平滑滚动窗口：期间不反推，否则高亮会一路被改写
      React.useEffect(function(){
        if(!s.panelOpen) return;             // 面板关着没有滚动容器，绑了也是空转
        if(typeof document==="undefined" || typeof document.getElementById!=="function") return;
        var sc = document.getElementById("cc-scroller");
        if(!sc) return;
        var timer = 0;
        function onScroll(){
          if(timer) return;
          timer = setTimeout(function(){
            timer = 0;
            try{
              if(Date.now() < scrollLockRef.current) return;   // 平滑滚动中：高亮由点击本身决定
              var list = sc.querySelectorAll("section[data-cur]");
              if(!list.length) return;
              var scTop = sc.getBoundingClientRect().top;
              var best = null, bestAbs = Infinity;
              for(var i=0;i<list.length;i++){
                var off = list[i].getBoundingClientRect().top - scTop;
                if(off <= 24 && Math.abs(off) < bestAbs){ bestAbs = Math.abs(off); best = list[i]; }
              }
              // 已滚到底：最后一节（共享书）常常够不到顶部，这时直接认最后一个章节，
              // 否则「滚到底」反而永远亮着上一节。
              if((sc.scrollTop + sc.clientHeight) >= (sc.scrollHeight - 2)) best = list[list.length - 1];
              if(best){
                var c = Number(best.getAttribute("data-cur"));
                if(c !== store.getSnapshot().cur) store.setCur(c);
              }
            }catch(e){}
          }, 90);
        }
        // 用户一旦自己滚（滚轮 / 触摸 / 按键），立刻解除平滑滚动窗口，反推马上恢复
        function releaseLock(){ scrollLockRef.current = 0; }
        sc.addEventListener("scroll", onScroll, { passive: true });
        sc.addEventListener("wheel", releaseLock, { passive: true });
        sc.addEventListener("touchstart", releaseLock, { passive: true });
        sc.addEventListener("keydown", releaseLock);
        return function(){
          try{ sc.removeEventListener("scroll", onScroll); }catch(e){}
          try{ sc.removeEventListener("wheel", releaseLock); }catch(e){}
          try{ sc.removeEventListener("touchstart", releaseLock); }catch(e){}
          try{ sc.removeEventListener("keydown", releaseLock); }catch(e){}
          if(timer){ try{ clearTimeout(timer); }catch(e){} }
        };
      }, [s.panelOpen]);

      // 0.22.0：打开工坊自动跑一次校验（只读），总览里的体检报告一进来就有内容 ——
      // 否则用户要先点一次「校验」才看得到，而总览正是「这张卡怎么样」的入口。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(s.validationReport) return;
        try{ store.validate(); }catch(e){}
      }, [s.panelOpen]);
      // 0.47.0（Issue #32）：工坊打开时把焦点移入对话框；关闭后把焦点还给打开它的胶囊。
      React.useEffect(function(){
        var was = !!panelWasOpenRef.current;
        panelWasOpenRef.current = !!s.panelOpen;
        if(typeof document === "undefined") return;
        if(s.panelOpen && !was){
          var el = panelElRef.current;
          if(el && typeof el.focus === "function"){ try{ el.focus({preventScroll:true}); }catch(e){ try{ el.focus(); }catch(e2){} } }
          // 工坊重新挂载时滚动容器回到顶部；把内容滚到 store 记住的章节，避免「高亮在世界书、画面在总览」。
          try{ scrollToSection(Number(s.cur) || 0); }catch(e){}
        } else if(!s.panelOpen && was){
          var cap = document.querySelector && document.querySelector("[data-cc-capsule]");
          if(cap && typeof cap.focus === "function"){ try{ cap.focus(); }catch(e){} }
        }
      }, [s.panelOpen]);
      // 0.47.0（Issue #32）：Esc 逐层关闭（子弹窗 → 工坊）；Tab 在工坊主面板内循环（子弹窗自己捕获）。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(typeof document === "undefined" || !document.addEventListener) return;
        function onKey(ev){
          if(!ev) return;
          if(ev.key === "Escape"){
            if(modelFixOpen){ setModelFixOpen(false); return; }
            if(s.exportOpen){ try{ closeExportPanel(); }catch(e){} return; }
            if(relEdit){ setRelEdit(null); return; }
            if(relAddOpen){ setRelAddOpen(false); return; }
            if(renameDraft !== null){ setRenameDraft(null); return; }
            if(s.groupAdminOpen){ try{ store.closeGroupAdmin(); }catch(e){} return; }
            if(s.editingWorld){ try{ store.setEditingWorld(null); }catch(e){} return; }
            if(s.editingText){ try{ store.clearEditingText(); }catch(e){} return; }
            if(selQuote){ setSelQuote(null); return; }
            try{ store.setPanel(false); }catch(e){}
            return;
          }
          if(ev.key !== "Tab") return;
          var target = ev.target;
          if(target && target.closest && target.closest("[data-cc-submodal]")) return;
          var root = panelElRef.current; if(!root || !root.querySelectorAll) return;
          var nodes = root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
          var list = []; for(var i=0;i<nodes.length;i++){ var n=nodes[i]; if(n.offsetParent !== null || (n.getClientRects && n.getClientRects().length)) list.push(n); }
          if(!list.length){ if(ev.preventDefault) ev.preventDefault(); return; }
          var first=list[0], last=list[list.length-1];
          if(ev.shiftKey && (target === first || target === root || list.indexOf(target) < 0)){ if(ev.preventDefault) ev.preventDefault(); try{ last.focus(); }catch(e){} }
          else if(!ev.shiftKey && target === last){ if(ev.preventDefault) ev.preventDefault(); try{ first.focus(); }catch(e){} }
        }
        document.addEventListener("keydown", onKey);
        return function(){ try{ document.removeEventListener("keydown", onKey); }catch(e){} };
      }, [s.panelOpen, s.exportOpen, s.groupAdminOpen, s.editingWorld, s.editingText, renameDraft, relEdit, relAddOpen, modelFixOpen, selQuote]);
      // 0.47.0（Issue #32）：子弹窗打开时记下触发元素，关闭后把焦点还回去（Esc/Tab 由子弹窗 trapModalKey 负责）。
      var subKey = (s.exportOpen ? "e" : "") + (s.groupAdminOpen ? "g" : "") + (s.editingWorld ? "w" : "") + (s.editingText ? "t" : "")
        + (renameDraft !== null ? "r" : "") + (relEdit ? "E" : "") + (relAddOpen ? "A" : "") + (modelFixOpen ? "m" : "");
      React.useEffect(function(){
        var prev = subPrevRef.current; subPrevRef.current = subKey;
        if(typeof document === "undefined") return;
        if(!prev && subKey){ subTriggerRef.current = document.activeElement || null; }
        else if(prev && !subKey && subTriggerRef.current){
          var tEl = subTriggerRef.current; subTriggerRef.current = null;
          if(!document.contains || document.contains(tEl)){ try{ if(tEl.focus) tEl.focus(); }catch(e){} }
        }
      }, [subKey]);
      if(!s.panelOpen) return null;
      // 只读判定：LLM 锁 active（且设置里没关保护）或正在只读预览时，所有写草稿的控件禁用。
      // 用 store.isReadOnly() 而不是在这里重算一遍 —— 渲染与 store 守卫必须是同一个判据，
      // 否则会出现「按钮亮着、点了却没反应」或者反过来（能点却被拦）。
      var readOnly = store.isReadOnly();
      var previewing = !!s.preview;
      // 0.13.0：共享书导出按钮 = 宿主注册的目标（cc_listTargets）；新平台不用改客户端。
      // 宿主没回目标（旧宿主 / RPC 失败）时回退内置两枚，界面与旧版一致。
