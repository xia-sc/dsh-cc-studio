      // [S7.7] 体检报告 —— auditGroups / auditCounts / auditFixText / auditRow / auditReport / quoteBubble / auditDigest
      function auditGroups(rep){
        var issues = (rep && rep.consistency && rep.consistency.issues) || [];
        var st = (rep && rep.structural) || { errors: [], warnings: [] };
        function structuralItem(level, message){ return { level: level, message: message, code: "", refs: [] }; }
        var structure = (st.errors || []).map(function(m){ return structuralItem("error", m); })
          .concat((st.warnings || []).map(function(m){ return structuralItem("warning", m); }));
        function pick(pred){ return issues.filter(function(it){ return pred(String(it.code || "")); }); }
        var anchorItems = pick(function(c){ return c.indexOf("anchor-") === 0; });
        var canonItems  = pick(function(c){ return c.indexOf("canon-") === 0 || c === "lore-duplicate-name"; });
        var hookItems   = pick(function(c){ return c === "unsettled-hook"; });
        // [DEEPSEEK-TUNING] 鱼八股单独成组：它只在「DeepSeek 专项优化」打开时才会出现（宿主不返回就没有）。
        var styleItems  = pick(function(c){ return c === "yubagu"; });
        var loreItems   = pick(function(c){ return AUDIT_LORE_CODES.indexOf(c) >= 0; });
        var otherItems  = issues.filter(function(it){
          return anchorItems.indexOf(it) < 0 && canonItems.indexOf(it) < 0
            && hookItems.indexOf(it) < 0 && styleItems.indexOf(it) < 0 && loreItems.indexOf(it) < 0;
        });
        var buckets = [
          { id: "structure", key: "workshop.audit.structure", sec: 1, items: structure },
          { id: "anchor",    key: "workshop.audit.anchor",    sec: 1, items: anchorItems },
          { id: "canon",     key: "workshop.audit.canon",     sec: 2, items: canonItems },
          { id: "hook",      key: "workshop.audit.hook",      sec: 6, items: hookItems },
          { id: "style",     key: "workshop.audit.style",     sec: 6, items: styleItems },   // [DEEPSEEK-TUNING]
          { id: "lore",      key: "workshop.audit.lore",      sec: 2, items: loreItems },
          { id: "other",     key: "workshop.audit.other",     sec: 0, items: otherItems }
        ];
        return buckets.filter(function(b){ return b.items.length > 0; });
      }
      function auditCounts(buckets){
        var e = 0, w = 0;
        buckets.forEach(function(b){ b.items.forEach(function(it){ if(it.level === "error") e++; else w++; }); });
        return { e: e, w: w };
      }
      function auditHasError(bucket){
        for(var i=0;i<bucket.items.length;i++){ if(bucket.items[i].level === "error") return true; }
        return false;
      }
      function auditFixText(code){
        var key = AUDIT_FIX[String(code || "")];
        return key ? t(key) : "";
      }
      /** 点「去修 →」：从导出弹层点要先收起弹层，否则滚动的还是弹层后面的页面。 */
      function auditGoTo(sec){
        if(s.exportOpen) closeExportPanel();
        scrollToSection(sec);
      }
      /** 单条 issue：图标 + 消息 + refs + 「这样改」一句 + 「去修 →」。 */
      function auditRow(it, bucketId, i, sec){
        var isErr = it.level === "error";
        var fix = auditFixText(it.code);
        return h("div",{key: "cc-issue-" + bucketId + "-" + i, style:{ paddingTop: i? 6 : 0, marginTop: i? 6 : 0, borderTop: i? "1px solid rgba(127,127,127,.14)" : "none" }},
          h("div",{style:{ display:"flex", gap:8, alignItems:"flex-start" }},
            h("span",{style:{ fontSize:11, lineHeight:"18px", flexShrink:0, color: isErr? "#e8a6a6" : "var(--dsw-alias-label-secondary)" }}, isErr? "✗" : "•"),
            h("div",{style:{ flex:1, minWidth:0 }},
              h("div",{style:{ fontSize:12, lineHeight:1.65, color: isErr? "#e8a6a6" : "var(--dsw-alias-label-primary)", wordBreak:"break-word" }}, String(it.message || "")),
              (it.refs && it.refs.length)
                ? h("div",{style:{ fontSize:11, opacity:0.75, marginTop:2, wordBreak:"break-word" }}, it.refs.map(function(r){ return "↳ " + String(r); }).join("   "))
                : null,
              fix
                ? h("div",{style:{ fontSize:11.5, lineHeight:1.7, marginTop:3, color:"#9ecbff", wordBreak:"break-word" }}, t("workshop.audit.howto") + "：" + fix)
                : null)),
          h("div",{style:{ paddingLeft:18, marginTop:5, display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }},
            h("button",{type:"button", style:{ padding:"2px 10px", fontSize:10.5, borderRadius:6, border:"1px solid rgba(124,92,255,.55)", background:"rgba(124,92,255,.12)", color:"#b7a7ff", cursor:"pointer" },
              disabled: !!modelFixBlockedReason(), title: modelFixBlockedReason() || t("workshop.fixModel.tooltip"),
              onMouseDown:stopFocusSteal, onClick:function(){ sendModelFix(it, sec); }}, t("workshop.fixModel.fixThis")),
            h("button",{type:"button", style:{ padding:"1px 2px", fontSize:10.5, borderRadius:6, border:0, background:"transparent", color:"var(--dsw-alias-label-secondary)", cursor:"pointer" },
              onMouseDown:stopFocusSteal, onClick:function(){ auditGoTo(sec); }}, t("workshop.audit.goto") + " →")));
      }
      /**
       * 体检报告（总览页用）。`opts.jump` 控制是否显示「去修 →」（导出弹层的摘要不带跳转）。
       * 未校验时给一个「立即体检」入口 —— 不能只显示一片空白让用户以为卡没问题。
       */
      function auditStale(){
        var rep = s.validationReport;
        if(!rep) return true;
        if(!rep.key) return false;                     // 旧快照（无 key）不变更判定
        try{ return rep.key !== store.reportKey(); }catch(e){ return false; }
      }
      function auditReport(){
        var rep = s.validationReport;
        if(!rep || auditStale()){
          return h("div",{style:{ display:"flex", alignItems:"center", gap:10, fontSize:12, color:"var(--dsw-alias-label-secondary)" }},
            h("span",null, t("workshop.audit.notRun")),
            h("button",{type:"button", style:Object.assign({}, S.btn, { padding:"3px 12px", fontSize:12 }), disabled: s.busy === "validate", onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }},
              s.busy === "validate" ? t("action.validating") : t("action.validate")));
        }
        var buckets = auditGroups(rep);
        var c = auditCounts(buckets);
        var canExport = !!rep.valid;
        return h("div",null,
          h("div",{style:{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:8 }},
            h("span",{style:Object.assign({}, S.badge, canExport
              ? { color:"#a6e8c8", borderColor:"rgba(166,232,200,.45)" }
              : { color:"#e8a6a6", borderColor:"rgba(232,166,166,.45)" })},
              canExport ? t("workshop.audit.canExport") : t("workshop.audit.cannotExport", { n: String(c.e) })),
            h("span",{style:S.badge}, t("workshop.audit.summary", { e: String(c.e), w: String(c.w) })),
            (rep.canon && rep.canon.source === "derived") ? h("span",{style:S.badge}, t("workshop.consistency.derived")) : null,
            h("button",{type:"button", style:Object.assign({}, S.btnGhost, { marginLeft:"auto", padding:"3px 10px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)" }),
              disabled: s.busy === "validate", onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }},
              s.busy === "validate" ? t("action.validating") : t("workshop.audit.rerun"))),
          buckets.length
            ? buckets.map(function(b){
                var err = auditHasError(b);
                return h("details",{key:"audit-"+b.id, open:true, style:{ border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, marginBottom:6, background:"var(--dsw-alias-bg-base)" }},
                  h("summary",{style:{ cursor:"pointer", padding:"6px 10px", fontSize:12, fontWeight:600, outline:"none", display:"flex", alignItems:"center", gap:7 }},
                    h("span",{style:{ width:6, height:6, borderRadius:3, flexShrink:0, background: err? "#e05555" : "var(--dsw-alias-label-secondary)" }}),
                    h("span",null, t(b.key)),
                    h("span",{style:{ fontWeight:400, color:"var(--dsw-alias-label-secondary)" }}, "(" + b.items.length + ")")),
                  h("div",{style:{ padding:"0 10px 8px"}}, b.items.map(function(it, i){ return auditRow(it, b.id, i, b.sec); })));
              })
            : h("div",{style:{ fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7 }}, t("workshop.audit.allOk")));
      }
      /**
       * 选中文字后浮出的小按钮（0.24.0）。位置用 fixed 跟随选区上方，左右夹在视口内。
       * onMouseDown preventDefault 是必需的：不拦的话点按钮会先清掉选区，视觉上像「引用丢了」。
       */
      function quoteBubble(){
        var q = selQuote;
        if(!q) return null;
        var scTop = q.scrollTop || 0, scLeft = q.scrollLeft || 0;
        var viewW = q.viewW || 0, viewH = q.viewH || 0;
        var left = (q.left || 0) - 56;
        if(viewW){ left = Math.min(left, scLeft + viewW - 150); left = Math.max(left, scLeft + 8); }
        var top = (q.top || 0) - 38;
        // 选区贴着容器顶部时翻到下方，别被 overflow 裁掉
        if(viewH && top < scTop + 4) top = (q.top || 0) + (q.height || 18) + 6;
        return h("div",{style:{position:"absolute", left:Math.round(left), top:Math.round(top), zIndex:5}, onMouseDown:stopFocusSteal},
          h("button",{type:"button", style:{appearance:"none", boxSizing:"border-box", padding:"4px 10px", font:"inherit", fontSize:11.5, lineHeight:1.5, cursor:"pointer", borderRadius:8, background:"#2a2740", border:"1px solid rgba(124,92,255,.65)", color:"#e6e0ff", boxShadow:"var(--dsw-shadow-lv3, 0 6px 18px rgba(0,0,0,.35))", whiteSpace:"nowrap"},
            onMouseDown:stopFocusSteal,
            onClick:function(){ setQuoteTarget(q); setSelQuote(null); setModelFixOpen(true); },
            title:modelFixBlockedReason() || t("workshop.fixModel.quoteTooltip")}, "✨ " + t("workshop.fixModel.quoteBtn")));
      }
      /**
       * 导出弹层里的体检摘要（0.23.1）：这里不再平铺 errors/warnings 字符串 ——
       * 同一份清单在两个地方各铺一遍，用户不知道该看哪；详细分组与修法统一放总览页。
       */
      function auditDigest(){
        var rep = s.validationReport;
        if(!rep || auditStale()) return null;
        var buckets = auditGroups(rep);
        var c = auditCounts(buckets);
        var flat = [];
        buckets.forEach(function(b){ b.items.forEach(function(it){ flat.push(it); }); });
        return h("div",{style:{ border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, padding:"8px 10px", marginBottom:8, background:"var(--dsw-alias-bg-base)" }},
          h("div",{style:{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }},
            h("span",{style:{ fontSize:12, fontWeight:600 }}, t("workshop.audit.title")),
            h("span",{style:Object.assign({}, S.badge, rep.valid ? { color:"#a6e8c8", borderColor:"rgba(166,232,200,.45)" } : { color:"#e8a6a6", borderColor:"rgba(232,166,166,.45)" })},
              rep.valid ? t("workshop.audit.canExport") : t("workshop.audit.cannotExport", { n: String(c.e) })),
            h("span",{style:S.badge}, t("workshop.audit.summary", { e: String(c.e), w: String(c.w) }))),
          flat.length
            ? h("div",{style:{ marginTop:6, fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)" }},
                flat.slice(0, 3).map(function(it, i){ return h("div",{key:"dg-"+i}, (it.level === "error" ? "✗ " : "• ") + String(it.message || "")); }),
                flat.length > 3 ? h("div",null, t("workshop.audit.more", { n: String(flat.length - 3) })) : null)
            : h("div",{style:{ marginTop:6, fontSize:11.5, color:"var(--dsw-alias-label-secondary)" }}, t("workshop.audit.allOk")),
          h("div",{style:{ marginTop:6, fontSize:11, color:"var(--dsw-alias-label-secondary)" }}, t("workshop.audit.seeOverview")));
      }

      /** 导出弹层外壳（0.14.0）：遮罩 + 面板 + 关闭；内容全部来自 exportPanel()。 */
      function exportDialog(){
        function close(){ closeExportPanel(); }
        var closeStyle={ position:"absolute", top:10, right:10, zIndex:2, appearance:"none", boxSizing:"border-box",
          width:30, height:30, display:"flex", alignItems:"center", justifyContent:"center", padding:0, font:"inherit",
          fontSize:15, lineHeight:1, cursor:"pointer", borderRadius:8,
          background: hoverKey==="export-close"? "#e05555":"transparent",
          border:"1px solid "+(hoverKey==="export-close"? "#e05555":"var(--dsw-alias-border-l1)"),
          color: hoverKey==="export-close"? "#fff":"var(--dsw-alias-label-primary)",
          transition:"background .12s ease, border-color .12s ease, color .12s ease" };
        return h("div",{style:Object.assign({}, S.overlay, {background:"rgba(0,0,0,.58)", zIndex:45}),
          onClick:function(e){ if(e.target===e.currentTarget) close(); }},
          h("div",{style:{position:"relative", width:"min(900px, 94vw)", maxHeight:"86vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("button",{type:"button", title:t("export.close"), "aria-label":t("export.close"), style:closeStyle,
              onMouseDown:stopFocusSteal,
              onMouseEnter:function(){ setHoverKey("export-close"); },
              onMouseLeave:function(){ setHoverKey(null); },
              onClick:close}, "✕"),
            h("div",{style:{overflow:"auto", flex:1, minHeight:0, paddingRight:4}}, exportPanel(s.exportTarget))));
      }
      // 0.22.0：单页滚动 —— 七个章节**常驻渲染**，按固定顺序拼成一列；
      // 锚点栏只负责「滚到哪一节 / 高亮哪一节」，不再决定「渲染哪一节」。
      var secs={};
      var SECTION_ORDER=[5,1,0,2,6,4,7];
      // 0.22.0：每个章节统一带「序号 + 章节名」头（与原型一致），内容仍由原来的分支渲染。
