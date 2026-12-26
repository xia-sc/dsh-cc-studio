      // [S7.2] 导航与滚动 —— bookTargets / navItem / tabBtn / scrollToSection / jumpToExport / openExportPanel
      function bookTargets(){
        return (s.targets && s.targets.length)? s.targets : [
          {id:"ccv3", label:"CCv3"}, {id:"sillytavern", label:"SillyTavern"}
        ];
      }
      function bookTargetLabel(tg){
        // 内置两枚沿用既有词表（中文/英文界面都不会退化）；新目标优先 `export.book.target.<id>`，
        // 没有词条时退回适配器自己的 label（来自宿主数据，不是 UI 字面量，不触发 i18n 源码守卫）。
        if(tg.id==="ccv3") return t("export.book.button");
        if(tg.id==="sillytavern") return t("export.book.buttonSt");
        var key="export.book.target."+tg.id;
        var v=t(key);
        return (v===key)? String(tg.label||tg.id) : v;
      }
      function bookTargetButtons(){
        return bookTargets().map(function(tg, i){
          return h("button",{key:"bookTarget:"+tg.id, type:"button",
            style: i===0? S.btn : Object.assign({}, S.btn, S.btnGhost),
            onMouseDown:stopFocusSteal,
            onClick:function(){ store.exportBook(tg.id); }}, bookTargetLabel(tg));
        });
      }
      // 顶部胶囊（会话域那几个快捷入口）：0.9.0 起跟左侧新结构走，取最常看的三处 ——
      // 总览（整卡状态）/ 角色 / 世界书。其余入口都在左侧导航里，胶囊不追求全。
      var steps=[{cur:5, key:"step.overview"}, {cur:1, key:"step.char"}, {cur:2, key:"step.lore"}];
      // 步骤项的三个视觉状态严格互斥：选中(active) / 键盘焦点(focus-visible) / 悬停(hover)。
      // 鼠标点击走 onMouseDown preventDefault，不把焦点抢到按钮上 —— 否则旧项的焦点环会留在原地，
      // 与新的选中项同时发亮，看起来像「同时选中了两个」（这是本次修的问题）。
      function navItem(cur, title, desc, prog){
        var active=s.cur===cur;
        var hovered=hoverKey==="nav:"+cur;
        var focused=focusKey==="nav:"+cur;
        var dot = prog ? stateDot(prog.state) : null;
        return h("button",{key:"step:"+cur, type:"button", "aria-current": active? "step": undefined,
          style: Object.assign({}, S.navBtn, hovered&&!active? S.navBtnHover:{}, focused? S.navBtnFocus:{}, active? S.navBtnActive:{}),
          onMouseDown:function(e){ if(e && e.preventDefault) e.preventDefault(); },
          onMouseEnter:function(){ setHoverKey("nav:"+cur); },
          onMouseLeave:function(){ setHoverKey(null); },
          onFocus:function(e){ setFocusKey(isFocusVisible(e)? "nav:"+cur : null); },
          onBlur:function(){ setFocusKey(null); },
          onClick:function(){ store.setCur(cur); }
        }, title,
          dot? h("span",{style:{fontSize:11, color:dot.color, marginLeft:6}}, dot.text) : null,
          (prog && prog.note)? h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", marginLeft:6}}, prog.note) : null,
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2}}, desc));
      }
      // 顶部横向锚点（0.22.0）：替代原来的左侧 200px 导航列。
      // 三个视觉状态仍然严格互斥（选中 / 键盘焦点 / 悬停）—— 0.4.0/0.10.x 修过的「两处看起来都像选中」不能再回来。
      // 点击 = 设 cur + 平滑滚到对应 section；滚动时由 effect 反推 cur（见 cc-scroller 的 scroll 监听）。
      function tabBtn(cur, title, prog){
        var active=s.cur===cur;
        var hovered=hoverKey==="tab:"+cur;
        var focused=focusKey==="tab:"+cur;
        var dot = prog ? stateDot(prog.state) : null;
        return h("button",{key:"tab:"+cur, type:"button", "aria-current": active? "step": undefined,
          style: Object.assign({}, S.tab, hovered&&!active? S.tabHover:{}, focused? S.tabFocus:{}, active? S.tabActive:{}),
          onMouseDown:function(e){ if(e && e.preventDefault) e.preventDefault(); },
          onMouseEnter:function(){ setHoverKey("tab:"+cur); },
          onMouseLeave:function(){ setHoverKey(null); },
          onFocus:function(e){ setFocusKey(isFocusVisible(e)? "tab:"+cur : null); },
          onBlur:function(){ setFocusKey(null); },
          onClick:function(){ scrollToSection(cur); }
        }, title,
          dot? h("span",{style:{fontSize:10, color:dot.color, marginLeft:5}}, dot.text) : null);
      }
      /** 滚到某个章节：rect 差算位置（不能用 offsetTop —— offsetParent 不是滚动容器，实测差几十像素）。 */
      function scrollToSection(cur){
        store.setCur(cur);
        // 0.22.1：平滑滚动要几百毫秒，途中会依次经过中间章节 —— 先让反推闭嘴，
        // 否则高亮会「跳过去又跳回来」。用户一滚轮/触摸/按键就解锁（见 cc-scroller 的 releaseLock）。
        scrollLockRef.current = Date.now() + 1000;
        try{
          if(typeof document==="undefined") return;
          var sc=document.getElementById("cc-scroller");
          var el=document.getElementById("cc-sec-"+cur);
          if(!sc || !el) return;
          var top = sc.scrollTop + (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - 8;
          sc.scrollTo({ top: Math.max(0, top), behavior:"smooth" });
        }catch(e){}
      }
      // 工具按钮（⛶ / 删除…）鼠标按下就拦掉默认行为：别把焦点抢走，否则又留下一圈焦点描边
      function stopFocusSteal(e){ if(e && e.preventDefault) e.preventDefault(); }
      /** 当前载入的库条目（没有就 null）—— 动作栏的重命名预填与分组下拉共用。 */
      function currentLibraryEntry(){
        for(var i=0;i<s.library.length;i++){ if(s.library[i].id === s.currentLibraryId) return s.library[i]; }
        return null;
      }
      // 卡片上的「导出」= **直接导出这张已存卡**（0.14.1 与「载入」解绑）：先按 id 取回那份
      // draft（只读、不写草稿槽），再打开弹层把 `exportTarget` 指过去；按钮 6s「已打开 ✓」反馈保留。
      function jumpToExport(entry){
        var id = String((entry&&entry.id)||"");
        if(!id) return;
        store.exportLibraryCard(entry).then(function(ok){
          if(!ok) return;
          setJumpFrom({ id: id, name: String((entry && entry.name) || "") });
          try{ setTimeout(function(){ setJumpFrom(null); }, 6000); }catch(e){}
        });
      }
      /** 普通入口：打开导出弹层，导出当前工坊草稿（顺手清掉上一次卡片跳转留下的按钮反馈）。 */
      function openExportPanel(){
        setJumpFrom(null);
        store.openExport(null);
      }
      function closeExportPanel(){
        store.closeExport();
        setJumpFrom(null);
      }
      // 折叠区：主区底部那几块「阅读辅助」（实时 CCv3 预览 / CBS 速查 / 融合说明）。
      // 默认全部收起 —— 它们不常看，收起来只占一行标题，阅读区因此能拿到整幅宽度。

      /** 0.47.0（Issue #32）：子弹窗键盘契约 —— Esc 关闭 + Tab 在弹窗内循环。挂到带 data-cc-submodal 的遮罩上。 */
      function trapModalKey(ev, onClose){
        if(!ev) return;
        if(ev.key === "Escape"){ if(ev.stopPropagation) ev.stopPropagation(); if(ev.preventDefault) ev.preventDefault(); if(onClose) onClose(); return; }
        if(ev.key !== "Tab") return;
        var root = ev.currentTarget; if(!root || !root.querySelectorAll) return;
        var nodes = root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var list = []; for(var i=0;i<nodes.length;i++){ var n=nodes[i]; if(n.offsetParent !== null || (n.getClientRects && n.getClientRects().length)) list.push(n); }
        if(!list.length) return;
        var first=list[0], last=list[list.length-1];
        var active = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : ev.target;
        if(ev.shiftKey && (active === first || active === root)){ if(ev.preventDefault) ev.preventDefault(); try{ last.focus(); }catch(e){} }
        else if(!ev.shiftKey && active === last){ if(ev.preventDefault) ev.preventDefault(); try{ first.focus(); }catch(e){} }
      }
