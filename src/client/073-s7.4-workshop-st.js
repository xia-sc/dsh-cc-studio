      // [S7.4] ST 导入与核对 —— stImportBlock / verifyBlock（先书后卡、回读核对结果在这里渲染）
      function stImportBlock(){
        var tg = store.remoteTarget ? store.remoteTarget() : null;
        if(!tg) return null;
        var remote = tg.remote || {};
        var label = String(remote.label || tg.label || tg.id);
        var probe = s.stProbe;
        var statusText = t("st.offline");
        var dotColor = "var(--dsw-alias-label-secondary)";
        var online = false;
        if(probe && probe.status === "probing") statusText = t("st.probing");
        else if(probe && probe.status === "online"){
          online = true; dotColor = "var(--cc-ok-ink)";
          statusText = t("st.online") + (probe.version ? (" · " + label + " " + probe.version) : "");
        } else if(probe && probe.status === "auth"){ dotColor = "var(--cc-warn-ink)"; statusText = t("st.needAuth"); }
        else if(probe && probe.status === "forbidden"){ dotColor = "var(--cc-danger-ink)"; statusText = t("st.forbidden"); }
        var busy = s.stBusy === "import";
        var canImport = online && !busy && !previewing;
        var base = store.stBaseUrl ? store.stBaseUrl() : "";
        var authOpen = !!s.stShowAuth || (probe && probe.status === "auth");
        return h("div",{style:{borderRadius:14, padding:"10px 12px", margin:"0 0 12px", background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"}},
          h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
            h("strong",{style:{fontSize:12}}, t("st.title",{label:label})),
            h("span",{style:Object.assign({}, S.badge, online? {color:"var(--cc-ok-ink)", background:"var(--cc-ok-soft)"} : {color:dotColor})}, "● "+statusText),
            h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"3px 10px", fontSize:11, minHeight:28}), disabled:busy, onMouseDown:stopFocusSteal,
              onClick:function(){ if(store.probeSt) store.probeSt(true); }}, t("st.probe"))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"6px 0 8px", lineHeight:1.7}}, t("st.hint")),
          h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
            h("input",{type:"text", style:Object.assign({}, S.input, {flex:"1 1 220px", minWidth:160}), value:base,
              placeholder: remote.defaultBaseUrl || "", spellCheck:false,
              onChange:function(ev){ store.setStBaseUrl(ev.target.value); }}),
            h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"3px 10px", fontSize:11, minHeight:28}), onMouseDown:stopFocusSteal,
              onClick:function(){ store.setStShowAuth(!authOpen); }}, authOpen? t("st.hideAuth") : t("st.showAuth"))),
          authOpen
            ? h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", marginTop:6}},
                h("input",{type:"text", style:Object.assign({}, S.input, {flex:"1 1 140px", minWidth:120}), value:String(s.stUser||""),
                  placeholder:t("st.user"), autoComplete:"off", onChange:function(ev){ store.setStUser(ev.target.value); }}),
                h("input",{type:"password", style:Object.assign({}, S.input, {flex:"1 1 140px", minWidth:120}), value:String(s.stPass||""),
                  placeholder:t("st.pass"), autoComplete:"off", onChange:function(ev){ store.setStPass(ev.target.value); }}))
            : null,
          h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", marginTop:8}},
            h("button",{type:"button",
              style: canImport? S.btn : Object.assign({}, S.btn, {opacity:0.45, cursor:"default"}),
              disabled: !canImport, onMouseDown:stopFocusSteal,
              onClick:function(){ if(canImport && store.importToSt) store.importToSt(); }},
              busy? t("st.importing") : t("st.import")),
            h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
              h("input",{type:"checkbox", checked:s.stWorldMode === "overwrite", onChange:function(ev){ store.setStWorldMode(ev.target.checked? "overwrite" : "skip"); }}),
              t("st.overwrite")),
            h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
              h("input",{type:"checkbox", checked:!!s.stOverwriteCard, onChange:function(ev){ store.setStOverwriteCard(ev.target.checked); }}),
              t("st.overwriteCard")),
            // 多张同名卡（0.38.0）：宿主不会替你猜，必须点一张；选中后再次导入就覆盖它。
            (s.stCandidates && s.stCandidates.length) ? h("div",{style:{display:"flex", flexDirection:"column", gap:4, marginTop:4, padding:"6px 8px", borderRadius:10, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"}},
              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("st.pickCard")),
              s.stCandidates.map(function(c){
                var av = String(c.avatar || "");
                var picked = s.stOverwriteAvatar === av;
                return h("button",{key:av, type:"button", title:av,
                  style:Object.assign({}, S.btnGhost, {padding:"2px 8px", fontSize:11, textAlign:"left", justifyContent:"flex-start",
                    color: picked ? "var(--cc-primary-ink)" : "var(--cc-text-2)", boxShadow: picked ? "var(--cc-pressed-sm)" : "var(--cc-flat)"}),
                  onClick:function(){ store.setStOverwriteAvatar(av); }},
                  (picked ? "✓ " : "") + String(c.name || av) + "  (" + av + ")");
              })) : null,
            h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"3px 10px", fontSize:11, minHeight:28}), disabled:busy, onMouseDown:stopFocusSteal,
              onClick:function(){ if(store.pickStCover) store.pickStCover(); }}, t("st.cover")),
            s.stImageName? h("span",{style:S.badge}, s.stImageName) : null,
            s.stImageName? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"3px 8px", fontSize:11, minHeight:28}), disabled:busy, onMouseDown:stopFocusSteal,
              title:t("st.coverClear"), onClick:function(){ if(store.clearStCover) store.clearStCover(); }}, "✕") : null),
          verifyBlock(),
          h("div",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", marginTop:6, lineHeight:1.6}}, t("st.footnote",{label:label}))
        );
      }
      /**
       * 回读核对结果（0.35.0）：导入成功后逐项说明「ST 里确实有」。
       *
       * 三条自律：
       *   ① 只报告、不重导 —— ST 里那张卡可能已被用户改过，重导会覆盖他的修改；
       *   ② 失败项按 level 分色：error 红、warning 黄（卡名被 sanitize 属 warning）；
       *   ③ 没跑起来（verify.readback.card=false 且 checks 为空）就说「没跑起来」，别假装通过。
       */
      function verifyBlock(){
        var v = s.stResult;
        if(!v || !v.card || !v.verify) return null;
        var vf = v.verify;
        var checks = Array.isArray(vf.checks) ? vf.checks : [];
        if(!vf.checked && !checks.length){
          return h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"8px 0 0"}}, t("st.verifySkipped"));
        }
        var failed = checks.filter(function(c){ return !c.pass; });
        var okAll = failed.length === 0;
        var headText = okAll
          ? t("st.verifyOk",{ n:String(vf.checked || checks.length) })
          : t("st.verifyFail",{
              n:String(failed.length),
              fields: failed.map(function(c){ return String(c.field || ""); }).filter(Boolean).join(" / "),
            });
        return h("div",{style:{display:"block", marginTop:8, padding:"7px 11px", borderRadius:12, lineHeight:1.7, fontSize:11.5, fontWeight:600,
          color: okAll ? "var(--cc-ok-ink)" : "var(--cc-danger-ink)",
          background: okAll ? "var(--cc-ok-soft)" : "var(--cc-danger-soft)", boxShadow:"var(--cc-pressed-sm)",
        }}, headText,
          failed.length
            ? h("ul",{style:{margin:"4px 0 0 16px", padding:0, fontSize:11, color:"var(--dsw-alias-label-secondary)"}},
                failed.map(function(c){ return h("li",{key:String(c.field)}, String(c.message || c.field)); }))
            : null,
          (Array.isArray(vf.notes) ? vf.notes : []).map(function(n, i){
            return h("div",{key:"n"+i, style:{marginTop:4, fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, String(n));
          })
        );
      }
      /**
       * 导出面板（0.14.0 从「中栏一整页」整体搬进独立弹层）。
       * 现在只有弹层调它：三个入口（左下角「校验导出」/ 总览页按钮 / 已存角色卡片上的「导出」）
       * 一律 store.openExport()，不再改 cur —— 导出不再是「一个页面」，而是一次动作。
       */
