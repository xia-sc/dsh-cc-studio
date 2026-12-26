      // [S7.6] 模型修复 —— modelFixTarget / modelFixRulesText / buildFixPrompt / buildCustomPrompt / modelFixDialog
      function modelFixTarget(){
        var data = (s.draft && s.draft.data) || {};
        return { cardName: String(data.name || ""), cardId: String(s.currentLibraryId || "") };
      }
      /** 不能发的原因（空串 = 可以发）。禁用态与弹框里的红字共用这一处判定。 */
      function modelFixBlockedReason(){
        if(!s.currentSessionId) return t("workshop.fixModel.noSession");
        if(!s.isCcMode) return t("workshop.fixModel.noCc");
        if(s.busy === "promptModel") return t("workshop.fixModel.sending");
        return "";
      }
      function modelFixRulesText(){
        return MODEL_FIX_RULES.map(function(k, i){ return (i + 1) + ". " + t(k); }).join("\n");
      }
      function modelFixTail(){
        return [t("workshop.fixModel.rules"), modelFixRulesText()].join("\n");
      }
      /**
       * 体检条目的「让模型修」：问题 + 参考 + 建议方向 + 规则。
       * 规则第 2 条（只改这一处、不要重写整张卡）是这段能力的质量核心 —— 删了它模型就会顺手重写全卡。
       */
      function buildFixPrompt(o){
        o = o || {};
        var target = modelFixTarget();
        var lines = [];
        lines.push(t("workshop.fixModel.headFix"));
        lines.push("");
        lines.push(t("workshop.fixModel.card") + "：" + (String(o.cardName || target.cardName) || t("workshop.library.unnamed"))
          + (String(o.cardId || target.cardId) ? "（cardId=" + String(o.cardId || target.cardId) + "）" : ""));
        if(o.section) lines.push(t("workshop.fixModel.section") + "：" + o.section);
        lines.push(t("workshop.fixModel.problem") + "：" + String(o.message || ""));
        if(o.refs && o.refs.length) lines.push(t("workshop.fixModel.refs") + "：" + o.refs.join("   "));
        if(o.hint) lines.push(t("workshop.fixModel.suggest") + "：" + o.hint);
        lines.push("");
        lines.push(modelFixTail());
        return lines.join("\n");
      }
      /** 「✨ 让模型改」弹框：用户自己的描述 + 当前章节 + 同一套规则。 */
      function buildCustomPrompt(o){
        o = o || {};
        var target = modelFixTarget();
        var lines = [];
        lines.push(t("workshop.fixModel.headCustom"));
        lines.push("");
        lines.push(t("workshop.fixModel.card") + "：" + (String(o.cardName || target.cardName) || t("workshop.library.unnamed"))
          + (String(o.cardId || target.cardId) ? "（cardId=" + String(o.cardId || target.cardId) + "）" : ""));
        if(o.section) lines.push(t("workshop.fixModel.section") + "：" + o.section);
        if(o.quote){
          lines.push(t("workshop.fixModel.quote") + "：" + String(o.quote));
          if(o.ref) lines.push(t("workshop.fixModel.quoteAt") + "：" + String(o.ref));
          lines.push(t("workshop.fixModel.quoteHint"));
        }
        lines.push(t("workshop.fixModel.request") + "：" + String(o.request || ""));
        lines.push("");
        lines.push(modelFixTail());
        return lines.join("\n");
      }
      /** 点体检条目的「让模型修」。 */
      function sendModelFix(it, sec){
        var code = String((it && it.code) || "");
        var hintKey = code && AUDIT_FIX[code] ? t(AUDIT_FIX[code]) : "";
        store.promptModel({ text: buildFixPrompt({
          section: sectionNameOf(sec),
          message: String((it && it.message) || ""),
          refs: ((it && it.refs) || []).slice(0, 5),
          hint: hintKey
        }) });
      }
      /** 「✨ 让模型改」弹框：一个多行输入 + 发送。 */
      function modelFixDialog(){
        var canSend = String(modelFixText || "").trim().length > 0 && !modelFixBlockedReason();
        function close(){ setModelFixOpen(false); setQuoteTarget(null); setSelQuote(null); }
        function submit(){
          if(!canSend) return;
          var q = quoteTarget || null;
          var text = buildCustomPrompt({ section: sectionNameOf(s.cur), request: String(modelFixText || "").trim(),
            quote: q ? String(q.text || "") : "", ref: q ? String(q.ref || "") : "" });
          store.promptModel({ text: text });
          close(); setModelFixText(""); setQuoteTarget(null);
        }
        var why = modelFixBlockedReason();
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:44}), onClick:function(e){ if(e.target === e.currentTarget) close(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.fixModel.title"), onKeyDown:function(ev){ trapModalKey(ev, close); }},
          h("div",{style:{width:"min(560px, 94vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.fixModel.title")),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.closeX"))),
            h("div",{style:{fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)", marginBottom:8}},
              t("workshop.fixModel.dialogHint", { card: modelFixTarget().cardName || t("workshop.library.unnamed"), section: sectionNameOf(s.cur) })),
            quoteTarget ? h("div",{style:{marginBottom:8, padding:"8px 10px", borderLeft:"2px solid var(--cc-primary)", background:"var(--dsw-alias-bg-base)", borderRadius:6}},
              h("div",{style:{fontSize:10.5, color:"var(--cc-primary-ink)", marginBottom:3}}, quoteTarget.ref ? (t("workshop.fixModel.quoteAt") + "：" + quoteTarget.ref) : t("workshop.fixModel.quote")),
              h("div",{style:{fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)", maxHeight:110, overflow:"auto", whiteSpace:"pre-wrap", wordBreak:"break-word"}}, String(quoteTarget.text || ""))) : null,
            h("textarea",{value:modelFixText, rows:5, placeholder:t("workshop.fixModel.placeholder"), "aria-label":t("workshop.fixModel.placeholder"), autoFocus:true,
              style:{width:"100%", boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"8px 9px", fontSize:12, lineHeight:1.7, fontFamily:"inherit", resize:"vertical"},
              onChange:function(ev){ setModelFixText(ev.target.value); }}),
            why ? h("div",{style:{marginTop:8, fontSize:11.5, color:"var(--cc-danger-ink)", lineHeight:1.6}}, why) : null,
            h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"flex-end"}},
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.cancel")),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), disabled:!canSend, onMouseDown:stopFocusSteal, onClick:submit}, t("workshop.fixModel.send")))));
      }

      // ── 体检报告（0.23.1）────────────────────────────────────────────────
      // 目标：把「哪里错」升级成「怎么改」—— 每条 issue 带一句修法 + 「去修 →」跳章节；
      // 结构错误（宿主 structural.*）也纳入报告，不再只在导出弹层里当平铺字符串。
      // 判定口径一律不变：真正的检查在宿主 validateCard 与卡组层，这里只做归类与文案。
      var AUDIT_FIX = {
        "anchor-system-missing": "workshop.fix.anchor-system-missing",
        "anchor-system-format":  "workshop.fix.anchor-system-format",
        "anchor-post-missing":   "workshop.fix.anchor-post-missing",
        "anchor-post-format":    "workshop.fix.anchor-post-format",
        "anchor-first-missing":  "workshop.fix.anchor-first-missing",
        "anchor-first-format":   "workshop.fix.anchor-first-format",
        "canon-missing":         "workshop.fix.canon-missing",
        "canon-too-long":        "workshop.fix.canon-too-long",
        "canon-duplicate-subject":"workshop.fix.canon-duplicate-subject",
        "canon-coverage-gap":    "workshop.fix.canon-coverage-gap",
        "canon-polarity-suspect":"workshop.fix.canon-polarity-suspect",
        "canon-derived":         "workshop.fix.canon-derived",
        "canon-stale":           "workshop.fix.canon-stale",
        "lore-duplicate-name":   "workshop.fix.lore-duplicate-name",
        "unsettled-hook":        "workshop.fix.unsettled-hook",
        "no-keys":               "workshop.fix.no-keys",
        "dim-only-keys":         "workshop.fix.dim-only-keys",
        "key-not-in-content":    "workshop.fix.key-not-in-content",
        "duplicate-keys":        "workshop.fix.duplicate-keys",
        // 0.29.5 新增的兜底体检：以前没登记，报告会把它归到「其他」且没有「去修 →」
        "world-entry-drift":     "workshop.fix.world-entry-drift"
      };
      var AUDIT_LORE_CODES = ["no-keys", "dim-only-keys", "key-not-in-content", "duplicate-keys", "world-entry-drift"];
      /**
       * 把一份 validate 响应切成「结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他」六组。
       * 空组直接丢掉（不渲染 0 条的标题）。顺序 = 修的紧迫度，不是字典序。
       */
