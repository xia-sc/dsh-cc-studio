      // [S7.10] 分组管理弹层 —— groupAdminDialog（新建 / 重命名 / 删除）
      function groupAdminDialog(){
        var groups = s.groups || [];
        var anyBusy = !!s.relBusy;
        function closeDialog(){ setGaEdit(null); setGaNew(""); store.closeGroupAdmin(); }
        function submitNew(){
          var name = String(gaNew||"").trim();
          if(!name || anyBusy) return;
          Promise.resolve(store.createGroup(name)).then(function(ok){ if(ok) setGaNew(""); });
        }
        function submitRename(){
          if(!gaEdit || anyBusy) return;
          var name = String(gaEdit.name||"").trim();
          if(!name) return;
          Promise.resolve(store.renameGroup(gaEdit.id, name)).then(function(ok){ if(ok) setGaEdit(null); });
        }
        var rowBtn = {font:"inherit", fontSize:11, padding:"2px 8px", borderRadius:8, background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)", cursor:anyBusy? "default":"pointer", opacity:anyBusy? .5:1, flexShrink:0};
        var rowStyle = {display:"flex", alignItems:"center", gap:8, padding:"8px 10px", borderRadius:10, border:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)"};
        var inputStyle = {flex:1, minWidth:0, boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"5px 8px", fontSize:12};
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) closeDialog(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.group.manageTitle"), onKeyDown:function(ev){ trapModalKey(ev, closeDialog); }},
          h("div",{style:{width:"min(460px, 92vw)", maxHeight:"82vh", display:"flex", flexDirection:"column", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.group.manageTitle")),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:closeDialog}, t("action.closeX"))),
            h("div",{style:{display:"flex", gap:8, marginBottom:12}},
              h("input",{value:gaNew, placeholder:t("workshop.group.adminNewPlaceholder"), autoFocus:true, "aria-label":t("workshop.group.adminNewPlaceholder"),
                style:{flex:1, minWidth:0, boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"6px 9px", fontSize:12},
                onChange:function(ev){ setGaNew(ev.target.value); },
                onKeyDown:function(ev){ if(ev.key==="Enter") submitNew(); if(ev.key==="Escape") closeDialog(); }}),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px", flexShrink:0}), disabled:!String(gaNew||"").trim() || anyBusy, onMouseDown:stopFocusSteal, onClick:submitNew}, t("workshop.group.adminCreate"))),
            h("div",{style:{flex:1, overflowY:"auto", display:"flex", flexDirection:"column", gap:6}},
              groups.length ? groups.map(function(g){
                var gid = String(g.id);
                var editing = !!(gaEdit && String(gaEdit.id) === gid);
                if(editing){
                  return h("div",{key:gid, style:rowStyle},
                    h("input",{value:String(gaEdit.name||""), autoFocus:true, "aria-label":t("workshop.group.adminRename"),
                      style:inputStyle,
                      onChange:function(ev){ setGaEdit({id:gid, name:ev.target.value}); },
                      onKeyDown:function(ev){ if(ev.key==="Enter") submitRename(); if(ev.key==="Escape") setGaEdit(null); }}),
                    h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"3px 10px", fontSize:11, flexShrink:0}), disabled:!String(gaEdit.name||"").trim() || anyBusy, onMouseDown:stopFocusSteal, onClick:submitRename}, t("workshop.group.adminSave")),
                    h("button",{type:"button", style:rowBtn, disabled:anyBusy, onMouseDown:stopFocusSteal, onClick:function(){ setGaEdit(null); }}, t("workshop.group.adminCancel")));
                }
                var meta = t("workshop.group.adminMeta", {n: String((g.memberCount!=null ? g.memberCount : 0))})
                  + (g.hasBook ? " · " + t("workshop.group.adminBook", {n: String(g.bookEntries||0)}) : "");
                var isCur = String(s.currentGroupId||"") === gid;
                return h("div",{key:gid, style:Object.assign({}, rowStyle, {border:"1px solid " + (isCur ? "var(--cc-primary)" : "var(--dsw-alias-border-l1)")})},
                  h("div",{style:{flex:1, minWidth:0}},
                    h("div",{style:{fontSize:12, fontWeight:600, color:isCur? "var(--cc-primary-ink)":"var(--dsw-alias-label-primary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, String(g.name||"")),
                    h("div",{style:{fontSize:10.5, marginTop:2, color:"var(--dsw-alias-label-secondary)"}}, meta)),
                  h("button",{type:"button", title:t("workshop.group.adminRenameTip"), style:rowBtn, disabled:anyBusy, onMouseDown:stopFocusSteal,
                    onClick:function(){ setGaEdit({id:gid, name:String(g.name||"")}); }}, t("workshop.group.adminRename")),
                  h("button",{type:"button", title:t("workshop.group.adminDeleteTip"), style:Object.assign({}, rowBtn, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:anyBusy, onMouseDown:stopFocusSteal,
                    onClick:function(){ store.deleteGroup(gid); }}, t("common.delete")));
              }) : h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", padding:"12px 4px", textAlign:"center", lineHeight:1.6}}, t("workshop.group.adminEmpty"))),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:12, lineHeight:1.6}}, t("workshop.group.adminHint")),
            s.groupAdminMsg ? h("div",{style:{fontSize:11.5, color:"var(--dsw-alias-label-primary)", marginTop:8, lineHeight:1.6}}, s.groupAdminMsg) : null));
      }
      return h("div",{style:S.overlay, className:"cc-scope", "data-cc-theme": s.theme,
        onClick:function(e){ if(e.target===e.currentTarget) store.setPanel(false); },
        // 鼠标一操作就收起键盘焦点环：否则「键盘 Tab 聚焦 A → 鼠标点顶部胶囊切步」时，
        // A 的光环会一直挂在那儿，看起来又是一个「选中」。这里只清我们自己的环，不抢焦点
        // （输入框/文本域照常能点进去）。
        onMouseDown:function(){ if(focusKey) setFocusKey(null); }},
        h("div",{style:S.workshop, role:"dialog", "aria-modal":"true", "aria-label":t("panel.title"), ref:panelElRef, tabIndex:-1},
          h("div",{style:S.head},
            h("div",{style:{display:"flex", gap:12, alignItems:"center", flexWrap:"wrap"}},
              h("strong",null, "🎭 "+t("panel.title")),
              h("span",{style:S.badge}, t("panel.badge") + ((s.buildInfo && s.buildInfo.build) ? " · v" + s.buildInfo.build : "")),
              (s.buildInfo && s.buildInfo.needsReload) ? h("span",{style:{fontSize:11, color:"var(--cc-warn-ink)"}, "data-cc-stale-build":"1"}, t("build.stale").replace("{disk}", String(s.buildInfo.diskVersion || "?")).replace("{build}", String(s.buildInfo.build || "?"))) : null,
            ),
            // 工具条右侧只留关闭：这里原本还有一枚「⬇ 导出 JSON」（与导出页里的「⬇ JSON」重复，0.4.1 归一）。
            // 关闭做成 ✕ 图标按钮：不再占「收起」两个字的宽度，悬停给红底 —— 红色是「离开 / 收起」的通用暗示，
            // 平时保持低调的描边样式。hover 用局部 state（内联样式没有伪类），鼠标按下仍不抢焦点（同步骤项）。
            h("div",{style:{display:"flex", alignItems:"center", gap:8, flex:"none"}},
              h("button",{type:"button", title:t(s.theme==="dark"?"theme.toLight":"theme.toDark"), "aria-label":t(s.theme==="dark"?"theme.toLight":"theme.toDark"),
                style:{appearance:"none", border:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", color:"var(--dsw-alias-label-primary)", borderRadius:999, height:30, padding:"0 11px", fontSize:11.5, fontWeight:700, cursor:"pointer", boxShadow:"var(--cc-flat, none)", fontFamily:"inherit"},
                onMouseDown:stopFocusSteal, onClick:function(){ store.toggleTheme(); }}, t(s.theme==="dark"?"theme.lightShort":"theme.darkShort")),
              h("button",{type:"button", title:t("action.close"), "aria-label":t("action.close"),
                style:{ appearance:"none", boxSizing:"border-box", width:30, height:30, display:"flex", alignItems:"center", justifyContent:"center",
                  padding:0, font:"inherit", fontSize:15, lineHeight:1, cursor:"pointer", borderRadius:8,
                  background: hoverKey==="close"? "#e05555" : "transparent",
                  border:"1px solid "+(hoverKey==="close"? "#e05555" : "var(--dsw-alias-border-l1)"),
                  color: hoverKey==="close"? "#fff" : "var(--dsw-alias-label-primary)",
                  transition:"background .12s ease, border-color .12s ease, color .12s ease" },
                onMouseDown:stopFocusSteal,
                onMouseEnter:function(){ setHoverKey("close"); },
                onMouseLeave:function(){ setHoverKey(null); },
                onClick:function(){ store.setPanel(false); }}, "✕")
            )
          ),
          (function(){
            var st = s.draftStatus;
            // 0.27.3：客户端 ↔ 宿主失联（端点不存在 / 认证失效 / 网络异常）时，界面上的角色库、草稿、
            // 删除与保存全都只是本地内存态。这条必须排在最前面 —— 它一出现，下面所有提示都不可信。
            if(s.rpcError){
              var rp = s.rpcError;
              var detail = String(rp.code || (rp.status ? ("HTTP " + rp.status) : "transport"));
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(224,85,85,.14)", border:"1px solid rgba(224,85,85,.6)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("host.bar.failed",{ep:String(rp.endpoint||"?"), code:detail})),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), onMouseDown:stopFocusSteal, onClick:function(){ store.retryHost(); }}, t("host.retry"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("host.bar.failedHint")));
            }
            // 0.27.3：草稿有内容、但角色库里一张卡都没有、也没有「已载入」的来源 —— 这是一份孤儿草稿。
            // 删除角色库里的卡不会删它（它不属于任何卡），用户就会觉得「最后一张删不干净」；这里给出口。
            if(!s.preview && s.libraryLoaded && (s.library||[]).length===0 && !s.currentLibraryId && draftHasContent(s.draft)){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(124,92,255,.10)", border:"1px solid rgba(124,92,255,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("host.bar.orphan")),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), disabled:readOnly, onMouseDown:stopFocusSteal,
                    onClick:function(){ if(!readOnly && confirmClear(t)) store.clearDraft(); }}, t("host.orphanClear"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("host.bar.orphanHint")));
            }
            // —— 0.11.0 草稿锁横幅（预览优先显示）——
            // 预览：用户在看「假如载入会变成什么」。它必须在最前面说清楚，否则用户会以为工坊里就是这张卡。
            if(s.preview){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("lock.bar.preview",{name:String(s.preview.name||t("workshop.library.unnamed"))})),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), onMouseDown:stopFocusSteal, onClick:function(){ store.exitPreview(); }}, t("lock.preview.exit"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("lock.bar.previewHint")));
            }
            // 锁 active：工坊只读。分钟数用宿主算好的 ageSec 换算 —— 客户端不重算时间，免得与宿主时钟打架。
            var lk = s.lock;
            if(s.draftLock && lk && lk.owner==="llm"){
              var mins = Math.max(1, Math.round((Number(lk.ageSec)||0)/60));
              if(lk.stale){
                // 超时 = 自动解锁（安全阀）：只提示，不置只读 —— LLM 再写会自动重新上锁。
                return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(127,127,127,.10)", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-secondary)", flex:"none"}},
                  t("lock.bar.stale",{n:String(mins)}));
              }
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",null, t("lock.bar.active",{name:(String(lk.cardName||"").trim()||t("workshop.library.unnamed")), n:String(mins)})),
                h("div",{style:{fontSize:11, marginTop:2, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("lock.bar.activeHint")));
            }
            // 草稿槽不一致 / 发现别的槽有内容时的提示（issue #5）：把「不一致」变成看得见的东西，
            // 并给一个真的能把内容捞回来的按钮 —— 用户看到空壳时的第一反应是「草稿丢了」。
            if(s.slotWarn){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(232,120,120,.12)", border:"1px solid rgba(232,120,120,.5)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                t("workshop.slot.mismatch",{got:String(s.slotWarn.got||""), want:String(s.slotWarn.requested||"")}));
            }
            if(s.alternateSlots && s.alternateSlots.length){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",null, t("workshop.slot.recover",{name:String(s.alternateSlots[0].name||"—"), n:String(s.alternateSlots[0].entries||0), key:String(s.alternateSlots[0].key||"")})),
                h("div",{style:{marginTop:8, display:"flex", gap:8, flexWrap:"wrap"}},
                  s.alternateSlots.map(function(slot){
                    return h("button",{key:String(slot.key), style:Object.assign({}, S.btn, {padding:"4px 10px", fontSize:11}),
                      disabled: readOnly || s.busy==="migrate",
                      onClick:function(){ store.migrateSlot(String(slot.key)); }},
                      t("workshop.slot.migrateOne",{key:String(slot.key), n:String(slot.entries||0)}));
                  })
                ));
            }
            if(!st) return null;
            if(st.isNew) return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}}, t("workshop.draft.fresh"));
            if(st.recovered){
              var msg = String(t("workshop.draft.recovered")||"");
              msg = msg.split("{date}").join(String(st.creation_date==null?"—":st.creation_date));
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}}, msg);
            }
            return null;
          })(),
          h("div",{style:S.anchorbar, role:"navigation", "aria-label":t("workshop.aria.sections")},
            (function(){
              var prog = draftProgress(s);
              var byCur = {};
              prog.forEach(function(p){ byCur[p.cur] = p; });
              var curGid = String(s.currentGroupId||"");
              var curGroup = null;
              for(var i=0;i<s.groups.length;i++){ if(String(s.groups[i].id)===curGid) curGroup = s.groups[i]; }
              var relProg = (s.relations && s.relations.group)
                ? { state: (((s.relations.group.edges||[]).length)? "ok":"partial"), note: "" }
                : { state: "missing", note: "" };
              var bookProg = (curGroup && curGroup.hasBook)
                ? { state: (curGroup.bookEntries? "ok":"partial"), note: "" }
                : { state: "missing", note: "" };
              return [
                tabBtn(5, t("step.overview"), null),
                tabBtn(1, t("step.char"), byCur[1]),
                tabBtn(0, t("step.world"), byCur[0]),
                tabBtn(2, t("step.lore"), byCur[2]),
                tabBtn(6, t("step.greetings"), byCur[6]),
                tabBtn(4, t("step.rel"), relProg),
                tabBtn(7, t("step.book"), bookProg)
              ];
            })(),
          ),
          h("div",{style:bodyStyle},
            renderLibrary(),
            h("div",{id:"cc-scroller", style:S.main},
              SECTION_ORDER.map(function(c){ return sectionWrap(c, secs[c]); }),
              selQuote ? quoteBubble() : null,
              // 三块阅读辅助收到主区底部、默认收起：它们原来占着右侧 360px 一整栏，把阅读区压得很窄
              foldPanel("preview", t("workshop.preview.title"),
                h("span",{style:{display:"flex", gap:6, alignItems:"center", flexShrink:0}},
                  h("span",{style:S.badge}, t("common.spec")),
                  h("span",{style:Object.assign({}, S.badge, s.valid.valid? {color:"var(--cc-ok-ink)", borderColor:"var(--dsw-alias-state-success-primary)"}:{color:"var(--cc-danger-ink)", borderColor:"var(--dsw-alias-state-error-primary)"})}, s.valid.valid? t("common.passed"):t("common.failed"))),
                function(){ return h("pre",{style:{whiteSpace:"pre-wrap", wordBreak:"break-all", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:12, maxHeight:420, overflow:"auto", margin:0, fontSize:11, lineHeight:1.6}}, JSON.stringify(s.draft, null, 2)); }),
              foldPanel("cbs", t("workshop.preview.cbsTitle"), null,
                function(){ return h("div",null,
                  h("div",{style:{display:"flex", flexWrap:"wrap", gap:6}}, ["{{char}}","{{user}}","{{random:A,B}}","{{roll:d6}}",t("workshop.preview.cbsComment")].map(function(c){ return h("span",{key:c, style:S.chip}, c); })),
                  h("div",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:12, marginTop:8}}, t("workshop.preview.cbsHint"))); }),
            ),
          ),
          h("footer",{style:S.actionbar, "aria-label": t("workshop.footer.aria")},
            h("div",{role:"status", "aria-live":"polite", style:{display:"flex", alignItems:"center", gap:8, minWidth:0, maxWidth:"100%", marginRight:"auto", fontSize:11.5, fontWeight:600, color:"var(--cc-text-2)"}},
              h("span",{style:S.statusDot, "aria-hidden":"true"}),
              h("span",{style:{overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, s.lastMsg || t("workshop.footer.ready"))),
            h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
              h("button",{type:"button", title:t("action.refreshDraftHint"), "aria-label":t("action.refreshDraft"), style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), onMouseDown:stopFocusSteal, onClick:function(){ store.refreshDraft(); }}, s.busy==="refreshDraft"? t("action.refreshing") : t("action.refreshDraft")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }}, s.busy==="validate"? t("action.validating") : t("action.validate")),
              h("button",{type:"button", style:S.btn, onMouseDown:stopFocusSteal, onClick:function(){ openExportPanel(); }}, t("step.export")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), disabled:!s.currentLibraryId || !!s.libraryBusy || previewing, onMouseDown:stopFocusSteal, onClick:function(){ var ce = currentLibraryEntry(); if(ce) setRenameDraft(String(ce.name||"")); }}, t("workshop.library.rename")),
              (function(){
                var ce = currentLibraryEntry();
                var dis = !s.currentLibraryId || !!s.libraryBusy;
                return h("select",{disabled:dis, value: ce ? String(ce.groupId||"") : "", title:t("workshop.group.assign"), "aria-label":t("workshop.group.assign"),
                  style:{background:"var(--cc-surface-lo)", border:"1px solid var(--cc-hairline)", borderRadius:10, color: ce && ce.groupId ? "var(--cc-primary-ink)" : "var(--cc-text-2)", fontSize:11.5, padding:"6px 8px", maxWidth:130, minHeight:36, fontFamily:"inherit"},
                  onChange:function(ev){ if(s.currentLibraryId) store.assignGroup(s.currentLibraryId, ev.target.value||null); }},
                  h("option",{value:""}, t("workshop.group.none")),
                  (s.groups||[]).map(function(g){ return h("option",{key:g.id, value:g.id}, g.name); }));
              })(),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:!s.currentLibraryId || !!s.libraryBusy, onMouseDown:stopFocusSteal, onClick:function(){ if(s.currentLibraryId) store.deleteFromLibrary(s.currentLibraryId); }}, t("common.delete")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ if(!readOnly && confirmClear(t)) store.clearDraft(); }}, t("action.clear")),
              h("button",{type:"button", style:S.actionPrimary, disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ store.saveCurrentToLibrary(); }}, t("workshop.library.save")),
            )
          )
        ),
        s.editingWorld ? h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) store.setEditingWorld(null); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.edit.title",{title:({timeline:t("workshop.world.timeline"), factions:t("workshop.world.factions"), geo:t("workshop.world.geo"), power:t("workshop.world.power"), daily:t("workshop.world.daily")}[s.editingWorld] || s.editingWorld)}), onKeyDown:function(ev){ trapModalKey(ev, function(){ store.setEditingWorld(null); }); }},
          h("div",{style:{width:"min(720px, 92vw)", maxHeight:"82vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.edit.title",{title:({timeline:t("workshop.world.timeline"), factions:t("workshop.world.factions"), geo:t("workshop.world.geo"), power:t("workshop.world.power"), daily:t("workshop.world.daily")}[s.editingWorld] || s.editingWorld)})),
              h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onClick:function(){ store.setEditingWorld(null); }}, t("action.closeX"))
            ),
            h("textarea",{style:Object.assign({}, S.textarea, {minHeight:320, flex:1, maxHeight:"60vh"}), value: s.world[s.editingWorld]||"", readOnly: readOnly, onChange:function(e){ store.setWorldPatch(s.editingWorld, e.target.value); }, autoFocus:true, placeholder:t("workshop.world.placeholder"), "aria-label":t("workshop.world.placeholder")}),
            h("div",{style:{display:"flex", gap:8, marginTop:12, justifyContent:"space-between", alignItems:"center"}},
              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.world.charsHint",{n:String((s.world[s.editingWorld]||"").length)})),
              h("div",{style:{display:"flex", gap:8}},
                h("button",{style:S.btn, onClick:function(){ store.setEditingWorld(null); }}, t("action.done")),
                h("button",{style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.cancelEditingWorld(); }}, t("action.cancel"))
              )
            )
          )
        ) : null,
            s.editingText ? h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) store.clearEditingText(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.edit.title",{title:(s.editingText.title||t("workshop.edit.fallbackTitle"))}), onKeyDown:function(ev){ trapModalKey(ev, function(){ store.clearEditingText(); }); }},
              h("div",{style:{width:"min(720px, 92vw)", maxHeight:"82vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
                h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
                  h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.edit.title",{title:(s.editingText.title||t("workshop.edit.fallbackTitle"))})),
                  h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onClick:function(){ store.clearEditingText(); }}, t("action.closeX"))
                ),
                h("textarea",{style:Object.assign({}, S.textarea, {minHeight:320, flex:1, maxHeight:"60vh"}), value: s.editingText.value||"", readOnly: readOnly, onChange:function(e){ store.updateEditingText(e.target.value); }, autoFocus:true, placeholder:t("workshop.edit.placeholder"), "aria-label":t("workshop.edit.placeholder")}),
                h("div",{style:{display:"flex", gap:8, marginTop:12, justifyContent:"space-between", alignItems:"center"}},
                  h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.edit.charsSync",{n:String((s.editingText.value||"").length)})),
                  h("div",{style:{display:"flex", gap:8}},
                    h("button",{style:S.btn, onClick:function(){ store.clearEditingText(); }}, t("action.done")),
                    h("button",{style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.cancelEditingText(); }}, t("action.cancel"))
                  )
                )
              )
            ) : null,
        s.groupAdminOpen ? groupAdminDialog() : null,
        s.exportOpen ? exportDialog() : null,
        modelFixOpen ? modelFixDialog() : null,
        // 0.23.0：动作栏「重命名」的输入弹框（空名字时「完成」禁用）。新建分组的弹框 0.39.1 已删，
        // 改由 groupAdminDialog 里的行内输入承担。
        renameDraft !== null ? inputDialog({
          title: t("workshop.library.renameTitle"),
          placeholder: t("store.promptRename"),
          value: renameDraft,
          onChange: setRenameDraft,
          onOk: function(name){ store.renameCurrentInLibrary(name); setRenameDraft(null); },
          onClose: function(){ setRenameDraft(null); }
        }) : null
      );
    }

