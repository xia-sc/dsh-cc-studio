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
      // 0.29.0：DeepSeek 专项优化（默认关，纯客户端设置）。
      var deepseekTuning = snap ? !!snap.deepseekTuning : false;
      // 0.28.0：诊断日志（等级 / 目录 / 导出）。日志落盘在宿主，客户端只负责上报与触发导出。
      var logLevel = snap && snap.logLevel ? String(snap.logLevel) : "info";
      var logInfo = snap ? snap.logInfo : null;
      // 进设置页时顺手拉一次日志目录/大小（失败静默：拿不到就显示「—」）。
      React.useEffect(function(){
        try{ if(store && store.refreshLogInfo) store.refreshLogInfo(); }catch(e){}
      }, []);
      function ToggleRow(label, desc, value, setter){
        return h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 0", borderTop:"1px solid var(--dsw-alias-border-l1)", gap:12}},
          h("div",{style:{flex:1, minWidth:0}},
            h("div",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, label),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2, lineHeight:1.4}}, desc)
          ),
          h("button",{onClick:function(){ setter(!value); }, style:{flex:"none", width:44, height:24, borderRadius:999, border:"1px solid "+(value?"#7c5cff":"var(--dsw-alias-border-l1)"), background: value?"#7c5cff":"var(--dsw-alias-bg-layer-2)", position:"relative", cursor:"pointer", transition:"all .15s"}},
            h("span",{style:{position:"absolute", top:2, left: value?22:2, width:18, height:18, borderRadius:999, background:"#fff", boxShadow:"0 1px 3px rgba(0,0,0,.2)", transition:"left .15s"}})
          )
        );
      }
      return h("div",{style:{padding:"16px 20px", maxWidth:720}},
        h("h2",{style:{margin:"0 0 8px", fontSize:18}}, "🎭 "+t("settings.title")),
        h("div",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:13, lineHeight:1.6}}, t("settings.desc")),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.status.title")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-primary)"}}, t("settings.status.count"), libCount===null ? "—" : String(libCount)+t("settings.status.suffix"), libCount!==null ? h("span",{style:{color:"var(--dsw-alias-label-secondary)", marginLeft:8}}, t("settings.status.path")) : null),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:8}}, t("settings.status.hint")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:6}}, t("settings.status.spec"), h("a",{href:"https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md", target:"_blank", style:{color:"#7c5cff"}}, "CCv3 SPEC")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:6}}, t("settings.status.impExp")),
          store && store.refreshLibrary ? h("button",{style:Object.assign({}, S.btn, {marginTop:10, padding:"6px 10px", fontSize:12}), onClick:function(){ store.refreshLibrary(); }}, t("settings.status.refresh")) : null
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.behavior.title")),
          (function(){
            var interval = snap ? (Number(snap.pollInterval)||0) : 4;
            return h("div",{style:{display:"flex", flexDirection:"column", padding:"8px 0", borderTop:"1px solid var(--dsw-alias-border-l1)", gap:8}},
              h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:12}},
                h("div",{style:{flex:1, minWidth:0}},
                  h("div",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t("settings.behavior.pollTitle")),
                  h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2, lineHeight:1.4}}, interval===0 ? t("hint.pollOff") : tr("hint.pollOn",{n:interval}))
                ),
                h("button",{onClick:function(){ store.setPollEnabled(!pollEnabled); }, style:{flex:"none", width:44, height:24, borderRadius:999, border:"1px solid "+(pollEnabled?"#7c5cff":"var(--dsw-alias-border-l1)"), background: pollEnabled?"#7c5cff":"var(--dsw-alias-bg-layer-2)", position:"relative", cursor:"pointer", transition:"all .15s"}},
                  h("span",{style:{position:"absolute", top:2, left: pollEnabled?22:2, width:18, height:18, borderRadius:999, background:"#fff", boxShadow:"0 1px 3px rgba(0,0,0,.2)", transition:"left .15s"}})
                )
              ),
              pollEnabled ? h("div",{style:{display:"flex", alignItems:"center", gap:8}},
                h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.behavior.interval")),
                h("input",{type:"range", min:1, max:30, step:1, value:String(interval), style:{flex:1}, onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("input",{type:"number", min:1, max:30, step:1, value:String(interval), style:{width:56, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:6, padding:"4px 6px", fontSize:12, color:"var(--dsw-alias-label-primary)"}, onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.behavior.seconds")),
                h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.setPollInterval(4); }}, t("settings.behavior.reset"))
              ) : null
            );
          })(),
          ToggleRow(t("settings.behavior.autoValidate"), t("settings.behavior.autoValidateDesc"), autoValidate, function(v){ store.setAutoValidate(v); }),
          ToggleRow(t("settings.behavior.autoSave"), t("settings.behavior.autoSaveDesc"), autoSaveOnImport, function(v){ store.setAutoSaveOnImport(v); }),
          // 0.11.0：默认开。关掉 = 客户端所有写 RPC 带 force:true、锁不再置只读 —— 完全旧行为。
          ToggleRow(t("settings.behavior.draftLock"), t("settings.behavior.draftLockDesc"), draftLock, function(v){ store.setDraftLock(v); }),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:8}}, t("settings.behavior.storageHint"))
        ),
        // 0.29.0：DeepSeek 专项优化 —— 默认关；开了只多「参数提示 + 导出正则」，不改任何导出产物。
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, "🐋 "+t("settings.deepseek.title")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.6}}, t("settings.deepseek.desc")),
          ToggleRow(t("settings.deepseek.toggle"), t("settings.deepseek.toggleDesc"), deepseekTuning, function(v){ store.setDeepseekTuning(v); }),
          deepseekTuning ? h("div",{style:{marginTop:8, borderTop:"1px solid var(--dsw-alias-border-l1)", paddingTop:8}},
            h("div",{style:{fontSize:12, fontWeight:600, marginBottom:6}}, t("settings.deepseek.paramTitle")),
            [1,2,3].map(function(i){
              return h("div",{key:"dsp"+i, style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, "· "+t("settings.deepseek.param"+i));
            }),
            // [DEEPSEEK-TUNING] 制卡侧的说明单独一行 —— 否则用户只看到「ST 参数 + 导出」，不知道校验报告里多了东西。
            h("div",{style:{fontSize:11, color:"#9ecbff", lineHeight:1.7, marginTop:6}}, t("settings.deepseek.authoringHint")),
            h("div",{style:{marginTop:10, display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}},
              h("button",{style:Object.assign({}, S.btn, {padding:"6px 10px", fontSize:12}), disabled: !!(snap && snap.busy==="exportYubagu"), onClick:function(){ store.exportYubaguScripts(); }}, t("settings.deepseek.export")),
              h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.deepseek.exportHint"))
            )
          ) : null
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, "🩺 "+t("settings.log.title")),
          h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", padding:"6px 0", borderTop:"1px solid var(--dsw-alias-border-l1)"}},
            h("span",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t("settings.log.level")),
            h("select",{value:logLevel, onChange:function(e){ store.setLogLevel(e.target.value); },
              style:{background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, padding:"4px 8px", fontSize:12, color:"var(--dsw-alias-label-primary)"}},
              ["off","error","warn","info","debug"].map(function(lv){
                return h("option",{key:lv, value:lv}, t("settings.log.level."+lv));
              }))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:6, lineHeight:1.6}}, t("settings.log.levelDesc")),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:8, display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
            h("span",null, t("settings.log.dir")+": "+(logInfo && logInfo.dir ? String(logInfo.dir) : "—")),
            h("span",null, "·"),
            h("span",null, tr("settings.log.size", { n: logInfo && typeof logInfo.bytes==="number" ? logInfo.bytes : 0 })),
            store && store.refreshLogInfo ? h("button",{style:Object.assign({}, S.btnGhost, {padding:"2px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.refreshLogInfo(); }}, t("settings.log.refresh")) : null
          ),
          h("div",{style:{marginTop:10, display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}},
            store && store.exportLogs ? h("button",{style:Object.assign({}, S.btn, {padding:"6px 10px", fontSize:12}), disabled: !!(snap && snap.busy==="exportLogs"), onClick:function(){ store.exportLogs(); }}, t("settings.log.export")) : null,
            h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.log.exportHint"))
          )
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.tips.title")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.6}}, t("settings.tips.body"))
        )
      );
    }

