    // ══════════════════════════════════════════════════════════════════
    // [S8] SettingsView —— 插件详情页设置面板
    // ══════════════════════════════════════════════════════════════════

    function SettingsView(props){
      var t=props.t || function(k){ return zh[k]||en[k]||k; };
      var store=props.store;
      // subscribe store (language follows global locale via locale:NS + t, no manual switch)
      // 0.12.4：统一走 useStoreSnapshot（useSyncExternalStore 优先）—— 手写 useState + 订阅
      // 会在「订阅建立前的 emit」上丢更新（见 useStoreSnapshot 注释）。
      var snap = useStoreSnapshot(store);
      function tr(key, vars){
        var s=t(key);
        if(vars && typeof vars==="object"){ for(var k in vars){ s=s.split("{"+k+"}").join(String(vars[k])); } }
        return s;
      }
      var libCount = snap && Array.isArray(snap.library) ? snap.library.length : null;
      var pollEnabled = snap ? !!snap.pollEnabled : true;
      var autoValidate = snap ? !!snap.autoValidate : true;
      var autoSaveOnImport = snap ? !!snap.autoSaveOnImport : false;
      var draftLock = snap ? snap.draftLock!==false : true;
      // 0.28.0：诊断日志（等级 / 目录 / 导出）。日志落盘在宿主，客户端只负责上报与触发导出。
      var logLevel = snap && snap.logLevel ? String(snap.logLevel) : "info";
      var logInfo = snap ? snap.logInfo : null;
      var buildInfo = snap ? snap.buildInfo : null;
      // 0.48.0：设置页与工坊共用 .cc-scope 主题作用域 —— 根节点不挂它时，--cc-* 在暗色宿主页里
      // 仍解析成 :root 的亮色值，下拉框 / 次级按钮就会出现「浅色底深色字」的突兀块。
      var theme = snap && snap.theme ? snap.theme : "light";
      var cardStyle = {marginTop:12, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", border:"1px solid var(--cc-hairline)", borderRadius:18, padding:"14px 16px", boxShadow:"var(--cc-raised-sm)", color:"var(--cc-text)"};
      // 新拟态开关：凹陷槽轨道 + 凸起滑块；role=switch / aria-checked 让读屏知道当前状态。
      function switchButton(value, onToggle, label){
        return h("button",{type:"button", role:"switch", "aria-checked": value? "true":"false", "aria-label": label,
          onClick:function(){ onToggle(!value); },
          style:{flex:"none", width:46, height:26, borderRadius:999, border:0, padding:0, position:"relative", cursor:"pointer",
            background: value? "var(--cc-primary-soft)":"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)", transition:"background .15s ease"}},
          h("span",{"aria-hidden":"true", style:{position:"absolute", top:3, left: value?23:3, width:20, height:20, borderRadius:999,
            background: value? "linear-gradient(145deg,var(--cc-primary-hi),var(--cc-primary))":"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))",
            boxShadow:"var(--cc-flat)", transition:"left .15s ease"}})
        );
      }
      // 进设置页时顺手拉一次日志目录/大小与 build 信息（失败静默：拿不到就显示「—」）。
      React.useEffect(function(){
        try{ if(store && store.refreshLogInfo) store.refreshLogInfo(); if(store && store.refreshBuildInfo) store.refreshBuildInfo(true); }catch(e){}
      }, []);
      function ToggleRow(label, desc, value, setter){
        return h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 0", borderTop:"1px solid var(--cc-hairline)", gap:12}},
          h("div",{style:{flex:1, minWidth:0}},
            h("div",{style:{fontSize:12, fontWeight:600, color:"var(--cc-text)"}}, label),
            h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:2, lineHeight:1.4}}, desc)
          ),
          switchButton(value, setter, label)
        );
      }
      return h("div",{className:"cc-scope", "data-cc-theme": theme, style:{padding:"16px 20px", maxWidth:720, color:"var(--cc-text)"}},
        h("h2",{style:{margin:"0 0 8px", fontSize:18, color:"var(--cc-text)"}}, "🎭 "+t("settings.title")),
        h("div",{style:{color:"var(--cc-text-2)", fontSize:13, lineHeight:1.6}}, t("settings.desc")),
        h("div",{style:cardStyle},
          h("h3",{style:{margin:"0 0 8px", fontSize:13, color:"var(--cc-text)"}}, t("settings.status.title")),
          h("div",{style:{fontSize:12, color:"var(--cc-text)"}}, t("settings.status.count"), libCount===null ? "—" : String(libCount)+t("settings.status.suffix"), libCount!==null ? h("span",{style:{color:"var(--cc-text-2)", marginLeft:8}}, t("settings.status.path")) : null),
          h("div",{style:{fontSize:12, color:"var(--cc-text-2)", marginTop:8}}, t("settings.status.hint")),
          h("div",{style:{fontSize:12, color:"var(--cc-text-2)", marginTop:6}}, t("settings.status.spec"), h("a",{href:"https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md", target:"_blank", style:{color:"var(--cc-primary)"}}, "CCv3 SPEC")),
          h("div",{style:{fontSize:12, color:"var(--cc-text-2)", marginTop:6}}, t("settings.status.impExp")),
          store && store.refreshLibrary ? h("button",{type:"button", style:Object.assign({}, S.btn, {marginTop:10, padding:"6px 10px", fontSize:12}), onClick:function(){ store.refreshLibrary(); }}, t("settings.status.refresh")) : null
        ),
        h("div",{style:cardStyle},
          h("h3",{style:{margin:"0 0 8px", fontSize:13, color:"var(--cc-text)"}}, t("settings.behavior.title")),
          (function(){
            var interval = snap ? (Number(snap.pollInterval)||0) : 4;
            return h("div",{style:{display:"flex", flexDirection:"column", padding:"8px 0", borderTop:"1px solid var(--cc-hairline)", gap:8}},
              h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:12}},
                h("div",{style:{flex:1, minWidth:0}},
                  h("div",{style:{fontSize:12, fontWeight:600, color:"var(--cc-text)"}}, t("settings.behavior.pollTitle")),
                  h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:2, lineHeight:1.4}}, interval===0 ? t("hint.pollOff") : tr("hint.pollOn",{n:interval}))
                ),
                switchButton(pollEnabled, function(){ store.setPollEnabled(!pollEnabled); }, t("settings.behavior.pollTitle"))
              ),
              pollEnabled ? h("div",{style:{display:"flex", alignItems:"center", gap:8}},
                h("span",{style:{fontSize:11, color:"var(--cc-text-2)"}}, t("settings.behavior.interval")),
                h("input",{type:"range", min:1, max:30, step:1, value:String(interval), style:{flex:1, accentColor:"var(--cc-primary)"}, onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("input",{type:"number", min:1, max:30, step:1, value:String(interval), style:Object.assign({}, S.input, {width:56, padding:"4px 6px", fontSize:12, textAlign:"center"}), onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("span",{style:{fontSize:11, color:"var(--cc-text-2)"}}, t("settings.behavior.seconds")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 8px", fontSize:11, minHeight:28}), onClick:function(){ store.setPollInterval(4); }}, t("settings.behavior.reset"))
              ) : null
            );
          })(),
          ToggleRow(t("settings.behavior.autoValidate"), t("settings.behavior.autoValidateDesc"), autoValidate, function(v){ store.setAutoValidate(v); }),
          ToggleRow(t("settings.behavior.autoSave"), t("settings.behavior.autoSaveDesc"), autoSaveOnImport, function(v){ store.setAutoSaveOnImport(v); }),
          // 0.11.0：默认开。关掉 = 客户端所有写 RPC 带 force:true、锁不再置只读 —— 完全旧行为。
          ToggleRow(t("settings.behavior.draftLock"), t("settings.behavior.draftLockDesc"), draftLock, function(v){ store.setDraftLock(v); }),
          h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:8}}, t("settings.behavior.storageHint"))
        ),
        h("div",{style:cardStyle},
          h("h3",{style:{margin:"0 0 8px", fontSize:13, color:"var(--cc-text)"}}, "🩺 "+t("settings.log.title")),
          h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", padding:"6px 0", borderTop:"1px solid var(--cc-hairline)"}},
            h("span",{style:{fontSize:12, fontWeight:600, color:"var(--cc-text)"}}, t("settings.log.level")),
            h("select",{value:logLevel, onChange:function(e){ store.setLogLevel(e.target.value); },
              style:Object.assign({}, S.select, {fontSize:12})},
              ["off","error","warn","info","debug"].map(function(lv){
                return h("option",{key:lv, value:lv}, t("settings.log.level."+lv));
              }))),
          h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:6, lineHeight:1.6}}, t("settings.log.levelDesc")),
          h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:8, display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
            h("span",null, t("settings.log.dir")+": "+(logInfo && logInfo.dir ? String(logInfo.dir) : "—")),
            h("span",null, "·"),
            h("span",null, tr("settings.log.size", { n: logInfo && typeof logInfo.bytes==="number" ? logInfo.bytes : 0 })),
            store && store.refreshLogInfo ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"2px 8px", fontSize:11, minHeight:26}), onClick:function(){ store.refreshLogInfo(); }}, t("settings.log.refresh")) : null
          ),
          h("div",{style:{fontSize:11, color:"var(--cc-text-2)", marginTop:8, lineHeight:1.6}},
            "🔖 "+t("settings.log.buildInfo")+": "+(buildInfo && buildInfo.build ? "v"+buildInfo.build : "—")
              +(buildInfo && buildInfo.diskVersion ? " · "+t("diag.diskVersion")+" v"+buildInfo.diskVersion : "")),
          (buildInfo && buildInfo.needsReload) ? h("div",{style:{fontSize:11, color:"var(--cc-warn-ink)", marginTop:4, lineHeight:1.6}}, t("build.stale").replace("{disk}", String(buildInfo.diskVersion || "?")).replace("{build}", String(buildInfo.build || "?"))) : null,
          h("div",{style:{marginTop:10, display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}},
            store && store.copyDiagnostics ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"6px 10px", fontSize:12}), onClick:function(){ store.copyDiagnostics(); }}, t("settings.log.copyDiag")) : null,
            store && store.exportLogs ? h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"6px 10px", fontSize:12}), disabled: !!(snap && snap.busy==="exportLogs"), onClick:function(){ store.exportLogs(); }}, t("settings.log.export")) : null,
            h("span",{style:{fontSize:11, color:"var(--cc-text-2)"}}, t("settings.log.exportHint")),
            (snap && snap.lastMsg) ? h("span",{style:{fontSize:11, color:"var(--cc-text)"}}, String(snap.lastMsg)) : null
          )
        ),
        h("div",{style:cardStyle},
          h("h3",{style:{margin:"0 0 8px", fontSize:13, color:"var(--cc-text)"}}, t("settings.tips.title")),
          h("div",{style:{fontSize:12, color:"var(--cc-text-2)", lineHeight:1.6}}, t("settings.tips.body"))
        )
      );
    }
