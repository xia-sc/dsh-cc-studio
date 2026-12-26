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
        var loreItems   = pick(function(c){ return AUDIT_LORE_CODES.indexOf(c) >= 0; });
        var otherItems  = issues.filter(function(it){
          return anchorItems.indexOf(it) < 0 && canonItems.indexOf(it) < 0
            && hookItems.indexOf(it) < 0 && loreItems.indexOf(it) < 0;
        });
        var buckets = [
          { id: "structure", key: "workshop.audit.structure", sec: 1, items: structure },
          { id: "anchor",    key: "workshop.audit.anchor",    sec: 1, items: anchorItems },
          { id: "canon",     key: "workshop.audit.canon",     sec: 2, items: canonItems },
          { id: "hook",      key: "workshop.audit.hook",      sec: 6, items: hookItems },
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
            h("span",{style:{ fontSize:11, lineHeight:"18px", flexShrink:0, color: isErr? "var(--cc-danger-ink)" : "var(--dsw-alias-label-secondary)" }}, isErr? "✗" : "•"),
            h("div",{style:{ flex:1, minWidth:0 }},
              h("div",{style:{ fontSize:12, lineHeight:1.65, color: isErr? "var(--cc-danger-ink)" : "var(--dsw-alias-label-primary)", wordBreak:"break-word" }}, String(it.message || "")),
              (it.refs && it.refs.length)
                ? h("div",{style:{ fontSize:11, opacity:0.75, marginTop:2, wordBreak:"break-word" }}, it.refs.map(function(r){ return "↳ " + String(r); }).join("   "))
                : null,
              fix
                ? h("div",{style:{ fontSize:11.5, lineHeight:1.7, marginTop:3, color:"var(--cc-primary-ink)", wordBreak:"break-word" }}, t("workshop.audit.howto") + "：" + fix)
                : null)),
          h("div",{style:{ paddingLeft:18, marginTop:5, display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }},
            h("button",{type:"button", style:{ padding:"2px 10px", fontSize:10.5, borderRadius:6, border:"1px solid rgba(124,92,255,.55)", background:"rgba(124,92,255,.12)", color:"var(--cc-primary-ink)", cursor:"pointer" },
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
              ? { color:"var(--cc-ok-ink)", borderColor:"var(--cc-ok-soft)" }
              : { color:"var(--cc-danger-ink)", borderColor:"var(--cc-danger-soft)" })},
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
                    h("span",{style:{ width:6, height:6, borderRadius:3, flexShrink:0, background: err? "var(--cc-danger)" : "var(--dsw-alias-label-secondary)" }}),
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
            h("span",{style:Object.assign({}, S.badge, rep.valid ? { color:"var(--cc-ok-ink)", borderColor:"var(--cc-ok-soft)" } : { color:"var(--cc-danger-ink)", borderColor:"var(--cc-danger-soft)" })},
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
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:45}),
          onClick:function(e){ if(e.target===e.currentTarget) close(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.export.title"), onKeyDown:function(ev){ trapModalKey(ev, close); }},
          h("div",{style:{position:"relative", width:"min(900px, 94vw)", maxHeight:"86vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("button",{type:"button", title:t("export.close"), "aria-label":t("export.close"), style:closeStyle, autoFocus:true,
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
      // ————————————————————————————————————————————————————————————————
      // 0.47.0（Issue #27）：世界书页「试一句」+ 常驻 / 最坏情况指标 + 内联触发词编辑。
      // 计算全部由宿主 cc_lorePreview 提供（lib/group-layer.js 单一实现）；这里只负责渲染与
      // 把编辑动作交给 store（改完自动重跑上一次测试句并显示与上次的命中 diff）。
      // ————————————————————————————————————————————————————————————————
      function loreBar(pct, tone){
        var w = Math.max(0, Math.min(100, Number(pct) || 0));
        var fill = tone === "over" ? "linear-gradient(90deg,#B53333,#E25B5B)" : tone === "warn" ? "linear-gradient(90deg,#B8730F,#E2A03C)" : "linear-gradient(90deg,var(--cc-primary),var(--cc-primary-hi))";
        return h("div",{style:{height:8, marginTop:6, borderRadius:999, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)", overflow:"hidden"}, "aria-hidden":"true"},
          h("i",{style:{display:"block", height:"100%", width:w+"%", borderRadius:999, background:fill}}));
      }
      function loreRing(pct){
        var v = Math.max(0, Math.min(100, Number(pct) || 0));
        var dash = (v * 3.016).toFixed(1) + " 301.6";
        return h("div",{style:{position:"relative", width:112, height:112, flex:"none"}, role:"img", "aria-label": t("workshop.lore.costRing") + " " + v + "%"},
          h("svg",{viewBox:"0 0 120 120", width:112, height:112, "aria-hidden":"true", style:{transform:"rotate(-90deg)"}},
            h("circle",{cx:60, cy:60, r:48, fill:"none", stroke:"var(--cc-surface-lo)", strokeWidth:11}),
            h("circle",{cx:60, cy:60, r:48, fill:"none", stroke:"var(--cc-primary)", strokeWidth:11, strokeLinecap:"round", strokeDasharray:dash})),
          h("div",{style:{position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:0}},
            h("strong",{style:{fontSize:22, fontWeight:800, letterSpacing:"-.5px", lineHeight:1.1, color:"var(--cc-text)"}}, v + "%"),
            h("span",{style:{fontSize:9.5, fontWeight:700, color:"var(--cc-text-3)", textAlign:"center"}}, t("workshop.lore.costRing"))));
      }
      function loreTag(label, tone){
        var c = tone === "over" ? ["var(--cc-danger-ink)","var(--cc-danger-soft)"] : tone === "warn" ? ["var(--cc-warn-ink)","var(--cc-warn-soft)"] : tone === "ok" ? ["var(--cc-ok-ink)","var(--cc-ok-soft)"] : ["var(--cc-text-2)","var(--cc-surface-lo)"];
        var st = {display:"inline-flex", alignItems:"center", gap:4, minHeight:22, padding:"1px 8px", borderRadius:999, fontSize:10.5, fontWeight:800, whiteSpace:"nowrap", color:c[0], background:c[1]};
        if(tone === "muted" || !tone) st.boxShadow = "var(--cc-flat)";
        return h("span",{style:st}, label);
      }
      function loreTone(over, near){ return over ? "over" : near ? "warn" : "ok"; }
      function loreCallout(tone, title, body, extra){
        var c = tone === "warn" ? ["var(--cc-warn-soft)","var(--cc-warn-ink)"] : tone === "danger" ? ["var(--cc-danger-soft)","var(--cc-danger-ink)"] : ["var(--cc-ok-soft)","var(--cc-ok-ink)"];
        return h("div",{style:{display:"flex", alignItems:"flex-start", gap:8, marginTop:10, padding:"10px 12px", borderRadius:14, background:c[0], color:c[1], fontSize:12, lineHeight:1.65, fontWeight:500}},
          h("div",{style:{flex:1, minWidth:0}},
            h("strong",{style:{fontWeight:800}}, title),
            body ? h("div",{style:{marginTop:2}}, body) : null,
            extra ? h("div",{style:{marginTop:4, display:"flex", flexWrap:"wrap", gap:5}}, extra) : null));
      }
      function loreSimBody(lore, diff, err, busy){
        if(busy && !lore) return h("div",{style:{fontSize:12, color:"var(--cc-text-2)"}}, t("workshop.lore.testing"));
        if(err && !lore) return h("div",{role:"alert", style:{fontSize:12, color:"var(--cc-danger-ink)"}}, err);
        if(!lore) return h("div",{style:{fontSize:12, color:"var(--cc-text-2)"}}, t("workshop.lore.metricEmpty"));
        var over = !!lore.overBudget, near = !!lore.nearBudget, tone = loreTone(over, near);
        var out = [];
        out.push(h("p",{key:"sum", style:{margin:0, fontSize:12.5, fontWeight:500, lineHeight:1.7, color:"var(--cc-text-2)"}},
          t("workshop.lore.simSummary",{ text:String(lore.text || ""), n:String(lore.hitCount), tok:String(lore.tokens), budget:String(lore.budget), pct:String(lore.pct) })));
        out.push(h("div",{key:"tags", style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center"}},
          loreTag(over ? t("workshop.lore.overBudget",{n:String(lore.tokens - lore.budget)}) : near ? t("workshop.lore.nearBudget") : t("workshop.lore.withinBudget"), tone),
          loreTag(t("workshop.lore.missed",{n:String(lore.missedCount)}), "muted")));
        out.push(h("div",{key:"bar"}, loreBar(lore.pct, tone)));
        if(diff){
          var diffLine = t("workshop.lore.diffLine",{ prev:String(diff.prevCount), now:String(lore.hitCount), prevTok:String(diff.prevTokens), tok:String(lore.tokens) });
          var diffChips = [];
          (diff.added || []).forEach(function(hit, i){ diffChips.push(loreTag("+ " + String(hit.name || ""), "ok")); });
          (diff.removed || []).forEach(function(hit, i){ diffChips.push(loreTag("− " + String(hit.name || ""), "over")); });
          out.push(h("div",{key:"diff", style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center", fontSize:11.5, fontWeight:600, color:"var(--cc-text-2)"}},
            h("span",null, diffLine),
            diffChips.length ? h("span",{style:{display:"inline-flex", flexWrap:"wrap", gap:5}}, diffChips) : loreTag(t("workshop.lore.diffNone"), "muted")));
        }
        var constHits = [], trigHits = [];
        (lore.hits || []).forEach(function(hit){ (hit.constant ? constHits : trigHits).push(hit); });
        function hitGroup(label, list){
          if(!list.length) return null;
          return h("div",{style:{display:"flex", flexDirection:"column", gap:5}},
            h("div",{style:{fontSize:10, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, label),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:6}}, list.map(function(hit, i){
              return h("span",{key:"hit:" + String(hit.source || "") + ":" + String(hit.id != null ? hit.id : hit.name) + ":" + i,
                style:{display:"inline-flex", alignItems:"center", gap:6, minHeight:30, padding:"3px 10px", borderRadius:999, background:"var(--cc-surface)", boxShadow:"var(--cc-flat)", fontSize:11.5, fontWeight:700, color:"var(--cc-text)"}},
                h("span",{style:{width:7, height:7, borderRadius:"50%", flex:"none", background: hit.constant ? "var(--cc-accent)" : "var(--cc-primary)"}, "aria-hidden":"true"}),
                String(hit.name || ""),
                h("small",{style:{fontSize:10.5, fontWeight:600, color:"var(--cc-text-3)"}}, String(hit.tokens || 0) + " tok"));
            })));
        }
        out.push(hitGroup(t("workshop.lore.hitConstant"), constHits));
        out.push(hitGroup(t("workshop.lore.hitTriggered"), trigHits));
        if(!(lore.hits || []).length) out.push(loreCallout("warn", t("workshop.lore.noHits"), "", null));
        return h("div",{style:{display:"flex", flexDirection:"column", gap:9}}, out);
      }
      function loreEntryRow(e, ei, lore, readOnly){
        var hits = (lore && lore.hits) || [];
        var hit = hits.some(function(h){ return h.source === "card" && (String(h.id) === String(e.id) || (!h.id && String(h.name) === String(e.name || ""))); });
        var dead = !!(lore && !e.constant && (lore.dead || []).indexOf(String(e.name || "")) >= 0);
        var keys = Array.isArray(e.keys) ? e.keys : [];
        var keyRisk = {};
        ((lore && lore.risks) || []).forEach(function(r){ if(r.source === "card" && String(r.entry) === String(e.name || "")) (r.keys || []).forEach(function(k){ keyRisk[String(k)] = true; }); });
        var off = e.enabled === false;
        var rowStyle = {borderRadius:15, padding:"11px 12px", marginBottom:9, border:"1px solid var(--cc-hairline)", background: hit ? "linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))" : "var(--cc-surface-lo)", boxShadow: hit ? "var(--cc-raised-sm)" : "var(--cc-pressed-sm)", borderLeft: hit ? "3px solid var(--cc-accent)" : "1px solid var(--cc-hairline)"};
        var keyBtns = keys.map(function(k){
          var ris = !!keyRisk[String(k)];
          return h("span",{key:"k:" + String(k), style:{display:"inline-flex", alignItems:"center", gap:2, minHeight:30, padding:"0 2px 0 9px", borderRadius:999, background:"var(--cc-surface-hi)", boxShadow:"var(--cc-flat)", fontSize:11.5, fontWeight:700, whiteSpace:"nowrap", color: ris ? "var(--cc-warn-ink)" : "var(--cc-text)"}},
            String(k),
            readOnly ? null : h("button",{type:"button", "aria-label": t("workshop.lore.removeKeyAria",{key:String(k), name:String(e.name || "")}), title: t("workshop.lore.removeKeyAria",{key:String(k), name:String(e.name || "")}), style:{width:24, height:24, padding:0, border:0, borderRadius:"50%", background:"transparent", color:"var(--cc-text-3)", cursor:"pointer", lineHeight:1}, onClick:function(){ store.removeLoreKey(e.id, k); }}, "×"));
        });
        return h("div",{key: String(e.id != null ? e.id : ("entry" + ei)), "data-cc-entry-id": String(e.id), style:rowStyle},
          h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
            h("span",{style:{fontSize:13, fontWeight:800, color: off ? "var(--cc-text-2)" : "var(--cc-text)"}}, String(e.name || "")),
            loreTag(e.constant ? t("workshop.lore.constant") : t("workshop.lore.triggerTag"), e.constant ? "ok" : "muted"),
            hit ? loreTag(t("workshop.lore.hitTag"), "ok") : null,
            dead ? loreTag(t("workshop.lore.noKeysTag"), "over") : null,
            h("span",{style:{marginLeft:"auto", display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
              h("label",{style:{display:"inline-flex", alignItems:"center", gap:4, fontSize:11, fontWeight:600, color:"var(--cc-text-2)", cursor:"pointer"}},
                h("input",{type:"checkbox", checked: e.enabled !== false, disabled: readOnly, "aria-label": t("workshop.lore.entryAria",{name:String(e.name || "")}), onChange:function(ev){ store.setEntryEnabled(e.id, !!(ev && ev.target && ev.target.checked)); }}),
                t("workshop.lore.enabled")),
              Object.prototype.hasOwnProperty.call(e, "priority") ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"2px 6px", fontSize:11, border:"1px solid var(--cc-hairline)", color:"var(--cc-text)"}), disabled:readOnly, "data-cc-remove-priority":String(e.id), onClick:function(){ store.updateDraft(function(d){ var f=d.character_book.entries.find(function(x){return x.id===e.id;}); if(f) delete f.priority; }); }}, t("workshop.lore.removePriority") + " (" + e.priority + ")") : null,
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 8px", fontSize:11}), disabled:readOnly, onClick:function(){ store.removeLoreEntry(e.id); }}, t("workshop.lore.delete")))),
          h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center", marginTop:8}},
            keyBtns,
            readOnly ? null : h("span",{style:{display:"inline-flex", alignItems:"center", gap:2, padding:2, borderRadius:999, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"}},
              h("input",{type:"text", maxLength:100, placeholder:t("workshop.lore.addKeyPlaceholder"), "aria-label": t("workshop.lore.addKeyAria",{name:String(e.name || "")}), style:{width:96, height:28, minWidth:0, padding:"0 8px", border:0, outline:"none", background:"transparent", color:"var(--cc-text)", fontSize:11.5}, onKeyDown:function(ev){ if(ev && ev.key === "Enter"){ if(ev.preventDefault) ev.preventDefault(); var v = String((ev.target && ev.target.value) || ""); if(store.addLoreKey(e.id, v) && ev.target) ev.target.value = ""; } }}),
              h("button",{type:"button", "aria-label": t("workshop.lore.addKeyAria",{name:String(e.name || "")}), style:{width:26, height:26, padding:0, borderRadius:"50%", border:0, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", boxShadow:"var(--cc-flat)", color:"var(--cc-text-2)", cursor:"pointer", lineHeight:1}, onClick:function(ev){ var p = ev && ev.currentTarget && ev.currentTarget.parentNode; var inp = p && p.querySelector ? p.querySelector("input") : null; var v = inp ? String(inp.value || "") : ""; if(store.addLoreKey(e.id, v) && inp) inp.value = ""; }}, "+"))),
          h("div",{"data-cc-ref":"character_book.entries[" + ei + "] · " + String(e.name || ""), style:{fontSize:12.5, lineHeight:1.8, fontWeight:500, color: off ? "var(--cc-text-3)" : "var(--cc-text-2)", marginTop:6, whiteSpace:"pre-wrap", wordBreak:"break-word", display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden"}}, String(e.content || "")));
      }
      function loreLab(){
        var book = (s.draft && s.draft.data && s.draft.data.character_book) || {};
        var entries = Array.isArray(book.entries) ? book.entries : [];
        var bookEntries = (s.book && s.book.data && Array.isArray(s.book.data.entries)) ? s.book.data.entries : [];
        var lore = s.loreResult;
        var budget = lore ? Number(lore.budget) || 0 : (Number(book.token_budget) || 0);
        var busy = !!s.loreBusy, err = s.loreError || "";
        var diff = s.loreDiff, readOnly = store.isReadOnly();
        var text = s.loreText || t("workshop.lore.sample1");
        var metricGrid = {display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(190px, 1fr))", gap:12, marginBottom:12};
        function metricBox(label, value, sub, pct, tone, note){
          var color = tone === "over" ? "var(--cc-danger-ink)" : tone === "warn" ? "var(--cc-warn-ink)" : "var(--cc-text)";
          return h("div",{style:{display:"flex", flexDirection:"column", gap:4, minWidth:0, padding:"13px 14px", borderRadius:18, border:"1px solid var(--cc-hairline)", background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", boxShadow:"var(--cc-raised-sm)"}},
            h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, label),
            h("div",{style:{display:"flex", alignItems:"baseline", gap:6, flexWrap:"wrap", fontSize:25, fontWeight:800, letterSpacing:"-.6px", lineHeight:1.25, color:color}},
              value, sub ? h("small",{style:{fontSize:11.5, fontWeight:700, color:"var(--cc-text-2)", letterSpacing:0}}, sub) : null),
            pct == null ? null : loreBar(pct, tone),
            note ? h("p",{style:{margin:0, fontSize:11.5, fontWeight:500, lineHeight:1.55, color: tone === "over" ? "var(--cc-danger-ink)" : "var(--cc-text-2)"}}, note) : null);
        }
        var mConstant = lore
          ? metricBox(t("workshop.lore.constantLabel"), String(lore.constant.tokens), "/ " + budget + " tok · " + lore.constant.pct + "%", lore.constant.pct, lore.constant.overBudget ? "over" : "", t("workshop.lore.constantNote",{ n:String(lore.constant.count), pct:String(lore.constant.pct) }))
          : metricBox(t("workshop.lore.constantLabel"), "—", "", null, "", t("workshop.lore.metricEmpty"));
        var mWorst = lore
          ? metricBox(t("workshop.lore.worstLabel"), String(lore.worst.tokens), "/ " + budget + " tok · " + lore.worst.pct + "%", lore.worst.pct, loreTone(lore.worst.overBudget, lore.worst.nearBudget), lore.worst.overBudget ? t("workshop.lore.worstOver",{n:String(lore.worst.tokens - budget)}) : lore.worst.nearBudget ? t("workshop.lore.worstNear",{pct:String(lore.worst.pct)}) : t("workshop.lore.worstOk"))
          : metricBox(t("workshop.lore.worstLabel"), "—", "", null, "", t("workshop.lore.costHint"));
        var mSim = lore
          ? metricBox(t("workshop.lore.simLabel"), String(lore.tokens), "/ " + budget + " tok · " + lore.pct + "%", lore.pct, loreTone(lore.overBudget, lore.nearBudget), t("workshop.lore.simMetricNote",{ n:String(lore.hitCount), c:String((lore.hits||[]).filter(function(h){return h.constant;}).length), t:String((lore.hits||[]).filter(function(h){return !h.constant;}).length) }))
          : metricBox(t("workshop.lore.simLabel"), busy ? "…" : "—", "", null, "", busy ? t("workshop.lore.testing") : t("workshop.lore.metricEmpty"));

        var samples = ["sample1","sample2","sample3"].map(function(k){
          var v = t("workshop.lore." + k);
          return h("button",{key:k, type:"button", style:Object.assign({}, S.chip, {cursor:"pointer", font:"inherit", fontSize:11.5, fontWeight:600}), onClick:function(){ store.setLoreText(v); store.runLorePreview(v); }}, v);
        });
        var callouts = [];
        if(lore){
          var risks = lore.risks || [], dead = lore.dead || [];
          if(risks.length){
            callouts.push(loreCallout("warn", t("workshop.lore.risksTitle"), t("workshop.lore.risksHint"),
              risks.map(function(r, i){
                return h("span",{key:"risk:" + i, style:{display:"inline-flex", alignItems:"center", gap:4, minHeight:22, padding:"1px 8px", borderRadius:999, background:"var(--cc-surface)", color:"var(--cc-text)", boxShadow:"var(--cc-flat)", fontSize:10.5, fontWeight:700, whiteSpace:"nowrap"}}, String(r.entry || "") + " · " + (r.keys || []).join(" / "));
              }).concat((function(){ return risks.some(function(r){ return r.source === "shared"; }) ? [h("div",{key:"shared-risk", style:{fontSize:11, fontWeight:600}}, t("workshop.lore.sharedRiskHint"))] : []; })())));
          }
          if(dead.length){
            callouts.push(loreCallout("danger", t("workshop.lore.deadTitle",{n:String(dead.length)}), t("workshop.lore.deadHint"), [h("div",{key:"dead-names", style:{fontSize:11, fontWeight:700}}, dead.join("、"))]));
          }
          if(!risks.length && !dead.length) callouts.push(loreCallout("ok", t("workshop.lore.clean"), "", null));
        }
        var simPanel = h("div",{style:Object.assign({}, S.readCard, {marginBottom:0, padding:"16px 18px"})},
          h("div",{style:{display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:8, marginBottom:8}},
            h("div",{style:{minWidth:0}},
              h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:3})}, t("workshop.lore.simTitle")),
              h("div",{style:S.readHint}, t("workshop.lore.simHint"))),
            loreTag(busy ? t("workshop.lore.testing") : t("workshop.lore.simLabel"), "muted")),
          h("form",{style:{display:"flex", gap:8, flexWrap:"wrap"}, onSubmit:function(ev){ if(ev && ev.preventDefault) ev.preventDefault(); store.runLorePreview(s.loreText || ""); }},
            h("input",{type:"text", value:text, maxLength:200, placeholder:t("workshop.lore.simPlaceholder"), "aria-label":t("workshop.lore.simPlaceholder"), style:Object.assign({}, S.input, {flex:"1 1 220px", minWidth:0, minHeight:42, borderRadius:12}), onChange:function(ev){ store.setLoreText(ev && ev.target ? ev.target.value : ""); }}),
            h("button",{type:"submit", style:Object.assign({}, S.btn, {flex:"none", borderRadius:12}), disabled:busy}, t("workshop.lore.simButton"))),
          h("div",{style:{display:"flex", gap:6, flexWrap:"wrap", alignItems:"center", marginTop:8}},
            h("span",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".5px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, t("workshop.lore.sampleRow")),
            samples),
          h("div",{role:"region", "aria-label":t("workshop.lore.simTitle"), "aria-live":"polite", style:{marginTop:12, paddingTop:12, boxShadow:"inset 0 1px 0 var(--cc-hairline)"}},
            err ? h("div",{role:"alert", style:{fontSize:12, fontWeight:600, color:"var(--cc-danger-ink)", marginBottom:8}}, err) : null,
            loreSimBody(lore, diff, err, busy)),
          callouts.length ? h("div",{key:"callouts"}, callouts) : null);

        var costCard = h("div",{style:Object.assign({}, S.readCard, {marginBottom:0, padding:"16px 18px"})},
          h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:3})}, t("workshop.lore.costTitle")),
          h("div",{style:S.readHint}, t("workshop.lore.costHint")),
          lore ? h("div",null,
            h("div",{style:{display:"flex", alignItems:"center", gap:14, flexWrap:"wrap", marginTop:10}},
              loreRing(lore.constant.pct),
              h("div",{style:{flex:1, minWidth:130}},
                h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, t("workshop.lore.constantLabel")),
                h("div",{style:{fontSize:27, fontWeight:800, letterSpacing:"-.7px", lineHeight:1.2}}, String(lore.constant.tokens) + " ", h("small",{style:{fontSize:12, fontWeight:700, color:"var(--cc-text-2)"}}, "tok")),
                h("div",{style:{fontSize:11.5, fontWeight:500, color:"var(--cc-text-2)", lineHeight:1.55}}, t("workshop.lore.constantNote",{ n:String(lore.constant.count), pct:String(lore.constant.pct) })))),
            h("div",{style:{marginTop:10}},
              h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)", marginBottom:2}}, t("workshop.lore.costTop")),
              (lore.constant.entries || []).slice(0, 5).map(function(c, i){
                return h("div",{key:"cost:" + i, style:{display:"flex", justifyContent:"space-between", gap:10, padding:"5px 0", fontSize:12, boxShadow:"inset 0 -1px 0 var(--cc-hairline)"}},
                  h("span",{style:{fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, String(c.name || "") + (c.source === "shared" ? " (" + t("step.book") + ")" : "")),
                  h("span",{style:{flex:"none", fontWeight:700, color:"var(--cc-text-2)"}}, String(c.tokens || 0) + " tok"));
              })),
            h("div",{style:{marginTop:12, paddingTop:12, boxShadow:"inset 0 1px 0 var(--cc-hairline)"}},
              h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", fontSize:11.5, fontWeight:700, color:"var(--cc-text-2)", marginBottom:0}},
                h("span",null, t("workshop.lore.costBar")),
                h("strong",{style:{fontSize:12.5, fontWeight:800, color:"var(--cc-text)"}}, String(lore.worst.tokens) + " / " + budget + " tok")),
              loreBar(lore.worst.pct, loreTone(lore.worst.overBudget, lore.worst.nearBudget)),
              h("p",{style:{margin:"7px 0 0", fontSize:11.5, fontWeight:500, lineHeight:1.55, color: lore.worst.overBudget ? "var(--cc-danger-ink)" : "var(--cc-text-2)"}},
                lore.worst.overBudget ? t("workshop.lore.worstOver",{n:String(lore.worst.tokens - budget)}) : lore.worst.nearBudget ? t("workshop.lore.worstNear",{pct:String(lore.worst.pct)}) : t("workshop.lore.worstOk"))))
            : h("div",{style:{fontSize:12, fontWeight:500, color:"var(--cc-text-2)", marginTop:8}}, err || t("workshop.lore.metricEmpty")));

        var entriesCard = h("div",{style:Object.assign({}, S.readCard, {marginTop:12, marginBottom:0, padding:"16px 18px"})},
          h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", marginBottom:4}},
            h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:0})}, t("workshop.lore.entriesTitle") + " · " + t("common.entries",{n:String(entries.length)})),
            h("span",{style:S.badge}, "scan_depth " + String(book.scan_depth == null ? "" : book.scan_depth) + " · token_budget " + String(book.token_budget == null ? "" : book.token_budget) + " · " + t("workshop.lore.sharedCount",{n:String(bookEntries.length)}))),
          h("div",{style:S.readHint}, t("workshop.lore.entriesHint")),
          entries.length ? entries.map(function(e, ei){ return loreEntryRow(e, ei, lore, readOnly); }) : h("div",{style:S.readHint}, t("workshop.lore.empty")),
          h("div",{style:{display:"flex", gap:8, marginTop:10, flexWrap:"wrap", alignItems:"center"}},
            h("button",{type:"button", style:S.btn, disabled:readOnly, onClick:function(){ store.addEntry(); }}, t("action.addEntry")),
            h("span",{style:{fontSize:11, fontWeight:500, color:"var(--cc-text-3)", alignSelf:"center"}}, t("workshop.lore.addHint"))),
          s.lastMsg ? h("div",{role:"status", style:{marginTop:8, fontSize:12, color:"var(--cc-text-2)", lineHeight:1.7}}, s.lastMsg) : null);

        return h("div",null,
          h("div",{style:metricGrid}, mConstant, mWorst, mSim),
          h("div",{style:{display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))", gap:12, alignItems:"start"}}, simPanel, costCard),
          entriesCard);
      }
