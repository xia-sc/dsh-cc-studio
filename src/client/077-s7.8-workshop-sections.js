      // [S7.8] 章节渲染 —— SECTION_META / sectionWrap / overviewEmptyCard / 七个章节的内容分支
      var SECTION_META = {
        5:{ n:1, key:"step.overview" }, 1:{ n:2, key:"step.char" }, 0:{ n:3, key:"step.world" },
        2:{ n:4, key:"step.lore" }, 6:{ n:5, key:"step.greetings" }, 4:{ n:6, key:"step.rel" }, 7:{ n:7, key:"step.book" },
      };
      function sectionWrap(cur, inner){
        var meta = SECTION_META[cur] || { n:0, key:"" };
        return h("section",{key:"cc-sec-"+cur, id:"cc-sec-"+cur, "data-cur":String(cur), style:{scrollMarginTop:8, marginBottom:14}},
          h("div",{style:{display:"flex", alignItems:"center", gap:8, padding:"0 2px 6px"}},
            h("span",{style:{display:"inline-flex", alignItems:"center", justifyContent:"center", width:18, height:18, borderRadius:5, background:"rgba(124,92,255,.16)", color:"#7c5cff", fontSize:10, fontWeight:700}}, String(meta.n)),
            h("span",{style:{fontSize:13, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t(meta.key))),
          inner);
      }
      {   // 章节 0
        // 五维世界观：默认直接读全文（无边框 textarea 自动撑高），⛶ 仍可放大框写长文
        function worldField(key, title){
          var val = s.world[key]||"";
          // 0.32.2：这一维的正文现在可能就存在**卡内条目**里（读派生优先取条目）。引用路径不能
          // 再说「extensions.cc_world.<dim>」—— 模型拿到它去改，会走 cc_patch_world 整维重建（换 id）。
          // 有承载条目就给条目位置 + 名字；没有（autoLorebook:false / 共享书已覆盖）才回退到五维字段。
          var ref = "extensions.cc_world."+key+" (no card entry)";
          try{
            var ents = (s.draft && s.draft.data && s.draft.data.character_book && s.draft.data.character_book.entries) || [];
            for(var ei=0; ei<ents.length; ei++){
              if(ents[ei] && ents[ei].extensions && ents[ei].extensions.cc_world_ref === key){
                ref = "character_book.entries["+ei+"] · "+(String(ents[ei].name||"").trim()||title)+" · world."+key;
                break;
              }
            }
          }catch(e){}
          return h("div",{key:key, style:S.fieldRow},
            h("div",{style:S.fieldLabel},
              h("label",{style:S.fieldName}, title),
              h("div",{style:S.fieldTools},
                h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.world.chars",{n:String(val.length)})),
                h("button",{type:"button", style: readOnly? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ if(!readOnly) store.setEditingWorld(key); }}, "⛶"))),
            h("textarea",{"data-cc-ref":ref, style:S.readText, value:String(val), readOnly:readOnly, placeholder:t("workshop.world.empty"),
              onChange:function(e){ store.setWorldPatch(key, e.target.value); }}));
        }
        secs[0]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.world.title")),
            h("div",{style:S.readHint},t("workshop.world.hint")),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
              worldField("timeline", t("workshop.world.timeline")),
              worldField("factions", t("workshop.world.factions")),
              worldField("geo", t("workshop.world.geo")),
              worldField("power", t("workshop.world.power")),
              h("div",{style:{gridColumn:"span 2", display:"grid"}}, worldField("daily", t("workshop.world.daily")))
            ),
            h("div",{style:{display:"flex", gap:8, marginTop:6}},
              h("button",{type:"button", style: Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, onClick:function(){ store.setCur(1); }}, t("action.nextChar"))
            ),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null
          )
        );
      }
      {   // 章节 1
        secs[1]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.char.sixTitle")),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
              field("name","name",{rowKey:"name", input:true}),
              field(t("workshop.field.nickname"),"nickname",{rowKey:"nickname", input:true})
            ),
            field(t("workshop.field.tags"),"tags",{rowKey:"tags", input:true, bigBox:false, value:(s.draft.data.tags||[]).join(", "), onChange:function(v){ store.updateDraft(function(d){ d.tags=v.split(",").map(function(x){return x.trim();}).filter(Boolean); }); }}),
            // N1（0.7.0）：data.creator 此前**没有任何写入路径**（工具侧与工坊都改不了），
            // 而 cc_validate 每次都警告它为空。这里补上人工入口，工具侧对应 cc_patch_character 的 creator。
            field(t("workshop.field.creator"),"creator",{rowKey:"creator", input:true, bigBox:false}),
            field("description","description",{rowKey:"desc"}),
            field("personality","personality",{rowKey:"pers"}),
            field("scenario","scenario",{rowKey:"scen"}),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10}},
              field("system_prompt","system_prompt",{rowKey:"sys"}),
              field("post_history_instructions","post_history_instructions",{rowKey:"phi"})
            ),
            // 0.17.0：Character's Note（ST 扩展字段 data.extensions.depth_prompt）只读展示 ——
            // ST 会把它每轮注入在最近消息内；工坊这边只让用户看到「卡里带了什么」，改动交给 CC 模式。
            (function(){
              var dp = s.draft.data.extensions && s.draft.data.extensions.depth_prompt;
              var txt = dp && String(dp.prompt||"").trim();
              if(!txt) return null;
              return h("div",{style:S.fieldRow},
                h("div",{style:S.fieldLabel},
                  h("label",{style:S.fieldName}, t("workshop.field.depthNote")),
                  h("div",{style:S.fieldTools}, h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.field.depthHint")))),
                h("div",{"data-cc-ref":"extensions.depth_prompt", style:{fontSize:12, color:"var(--dsw-alias-label-primary)", whiteSpace:"pre-wrap", lineHeight:1.7, padding:"6px 8px", margin:"0 -8px", border:"1px dashed var(--dsw-alias-border-l1)", borderRadius:8}}, txt));
            })()
          )
        );
      }
      // 0.25.2：空草稿（没载入卡、模型也没写过）时的空状态引导。
      // 之前这里直接铺「校验未通过 / 4 个必须修 / 结构·时间锚定·铁律」的一屏报错 ——
      // 用户什么都没做就看到一屏红字，只会以为插件坏了。空状态改成三个入口：让模型开始写 / 导入 / 看库。
      function overviewEmptyCard(){
        var canPrompt = !!(s.isCcMode && s.currentSessionId);
        return h("div",{style:S.readCard},
          h("div",{style:{textAlign:"center", padding:"26px 16px 6px"}},
            h("div",{style:{fontSize:34, lineHeight:1.2}}, "🎭"),
            h("div",{style:{fontSize:15, fontWeight:600, marginTop:10}}, t("workshop.empty.title")),
            h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:8, lineHeight:1.8, maxWidth:540, margin:"8px auto 0"}}, t("workshop.empty.hint"))),
          h("div",{style:{display:"flex", gap:8, justifyContent:"center", flexWrap:"wrap", marginTop:16}},
            h("button",{type:"button",
              style: canPrompt ? S.btn : Object.assign({}, S.btn, {opacity:0.5, cursor:"not-allowed"}),
              disabled:!canPrompt, "aria-disabled":!canPrompt,
              title: canPrompt ? "" : t("workshop.empty.startDisabled"),
              onMouseDown:stopFocusSteal,
              onClick:function(){ if(canPrompt) store.promptModel(t("workshop.empty.startPrompt")); }},
              t("workshop.empty.start")),
            h("button",{type:"button", style:S.btnGhost, onMouseDown:stopFocusSteal,
              onClick:function(){ store.importAny(); }}, t("workshop.empty.import")),
            h("button",{type:"button", style:S.btnGhost, onMouseDown:stopFocusSteal,
              onClick:function(){ if(s.libraryCollapsed) store.toggleLibraryCollapsed(); }}, t("workshop.empty.library"))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", textAlign:"center", marginTop:14, paddingBottom:8}}, t("workshop.empty.hint2"))
        );
      }
      {   // 章节 5
        // ── 总览（0.9.0 新增）：一眼看完整张卡 + 快捷动作。写作已交给 LLM，工坊的入口应该是「状态」。
        var prog=draftProgress(s);
        // 0.25.2：空草稿不展示体检报错（用户什么都没做，一屏红字只会让人以为坏了），改空状态引导。
        var emptyDraft = !draftHasContent(s.draft) && !s.preview;
        secs[5]=emptyDraft ? overviewEmptyCard() : h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("step.overview"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}},
                "· "+(String(s.draft.data.name||"").trim() || t("workshop.library.unnamed")))),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:10}},
              (s.draft.data.tags||[]).map(function(tg){ return h("span",{key:String(tg), style:S.badge}, String(tg)); }),
              String(s.draft.data.creator||"").trim()? h("span",{style:S.badge}, "✎ "+String(s.draft.data.creator)) : null,
              (s.draftStatus && s.draftStatus.cardId)? h("span",{style:S.badge}, "ID:"+String(s.draftStatus.cardId).slice(0,8)) : null),
              // 0.22.0：进度改成横排胶囊（原型里的样子），点击滚到对应章节。
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, marginBottom:10}},
                prog.map(function(row){
                  var dot=stateDot(row.state);
                  return h("button",{key:"prog-"+row.cur, type:"button",
                    style:{display:"inline-flex", alignItems:"center", gap:7, padding:"6px 10px", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, cursor:"pointer", color:"var(--dsw-alias-label-primary)", font:"inherit", fontSize:11.5},
                    onMouseDown:stopFocusSteal, onClick:function(){ scrollToSection(row.cur); }},
                    h("span",{style:{color:dot.color}}, dot.text),
                    h("span",null, row.title),
                    h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:10.5}}, row.note));
                })),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg):null,
            // —— 设定铁律 / 一致性清单（0.19.0）——
            // 点「校验」后把宿主返回的 consistency 摊在这里：用户不必从模型回复里猜哪里冲突。
            // 能力边界：这里显示的是可计算检查（长度/同实体/覆盖/极性可疑），不是语义矛盾检测。
            auditReport())
        );
      }
      {   // 章节 7
        // ── 共享世界书（0.9.0）：一组一份，成员卡里只留角色私有条目 ──
        var bk = s.book;
        var gidB = String(s.currentGroupId||"");
        var bookReady = !!(bk && bk.exists && bk.book);
        var dup = (bk && bk.scan && bk.scan.candidates) ? bk.scan.candidates : [];
        // 第二类重复：卡里的条目与共享书**逐字相同**（`cc_apply_shared_book` 回填进卡的副本）。
        // 界面从前也看不见它 —— 卡片间没重复、书里也没重复，于是那几份副本静静躺着准备双重插入。
        var dupeBook = (bk && bk.scan && bk.scan.bookDupes) ? bk.scan.bookDupes : [];
        secs[7]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("book.title"),
              bookReady? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, "rev "+bk.rev) : null,
              (bk && bk.group)? h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}}, "· "+bk.group.name) : null),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("book.hint")),
            !gidB
              ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, t("book.noGroup"))
              : h("div",null,
                  // 书级参数：defaultValue + onBlur 提交 —— 不随每次击键发 RPC
                  h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.name"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? bk.book.data.name : "", placeholder:t("workshop.field.empty"),
                        onBlur:function(ev){ if(bookReady && ev.target.value !== bk.book.data.name) store.patchBook({name: ev.target.value}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.budget"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? String(bk.book.data.token_budget) : "", placeholder:"2000",
                        onBlur:function(ev){ var n=Number(ev.target.value); if(bookReady && n>0 && n!==bk.book.data.token_budget) store.patchBook({token_budget:n}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.depth"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? String(bk.book.data.scan_depth) : "", placeholder:"4",
                        onBlur:function(ev){ var n=Number(ev.target.value); if(bookReady && n>0 && n!==bk.book.data.scan_depth) store.patchBook({scan_depth:n}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.desc"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? bk.book.data.description : "", placeholder:t("workshop.field.empty"),
                        onBlur:function(ev){ if(bookReady && ev.target.value !== bk.book.data.description) store.patchBook({description: ev.target.value}); }}))),
                  h("div",{style:{marginTop:12, marginBottom:6, fontSize:12, fontWeight:600}},
                    t("book.entries",{n:String(bookReady? bk.book.data.entries.length : 0)}),
                    bookReady? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, t("book.tokens",{n:String(bk.tokens||0)})) : null),
                  // ⚠️ 宿主端点给的是**原始文档**（book.data.entries）—— 预览与长度在客户端算、删除按 index 定位。
                  // 别再读成顶层字段：关系视图就是这么踩过一次（数据在 group 里、界面却显示 0 条）。
                  bookReady? h("div",null, bk.book.data.entries.map(function(e, ei){
                    var txt = String(e.content||"");
                    return h("div",{key:ei, style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"8px 10px", marginBottom:8, background:"var(--dsw-alias-bg-base)"}},
                      h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
                        h("span",{style:{fontWeight:600, fontSize:12}}, e.name||"—"),
                        h("span",{style:Object.assign({}, S.badge, {fontSize:10})}, e.constant? t("book.constant") : ((e.keys||[]).join(", ")||"—")),
                        h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, String(txt.length)+" chars"),
                        h("button",{type:"button", style:Object.assign({}, S.btnGhost, {marginLeft:"auto", padding:"2px 8px", fontSize:11, border:"1px solid #3a2a2a", color:"#e8a6a6", background:"transparent"}), onMouseDown:stopFocusSteal,
                          onClick:function(){ store.patchBook({ops:[{op:"removeEntry", index:ei}]}); }}, t("common.delete"))),
                      h("div",{style:{fontSize:12, lineHeight:1.7, marginTop:4, whiteSpace:"pre-wrap", wordBreak:"break-word", color:"var(--dsw-alias-label-secondary)"}}, txt.slice(0,80).replace(/\s+/g," ") + (txt.length>80? " …":"")));
                  })) : null,
                  // 新条目：内联表单（不用 window.prompt —— 内嵌 webview 会拦掉原生对话框，表现为「点了没反应」）
                  h("div",{style:{marginTop:6, paddingTop:10, borderTop:"1px dashed var(--dsw-alias-border-l1)"}},
                    h("div",{style:{display:"flex", gap:6, flexWrap:"wrap", alignItems:"center"}},
                      h("input",{placeholder:t("book.entryName"), value:bookForm.name, style:{width:120, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px", fontSize:12}, onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {name: ev.target.value})); }}),
                      h("input",{placeholder:t("book.entryKeys"), value:bookForm.keys, style:{width:180, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px", fontSize:12}, onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {keys: ev.target.value})); }}),
                      h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onMouseDown:stopFocusSteal,
                        disabled: s.bookBusy==="patch",
                        onClick:function(){
                          var content=String(bookForm.content||"").trim();
                          if(!content) return;
                          store.patchBook({ops:[{op:"addEntry", entry:{ name:String(bookForm.name||"").trim(),
                            keys:String(bookForm.keys||"").split(",").map(function(x){ return x.trim(); }).filter(Boolean), content: content }}]});
                          setBookForm({name:"", keys:"", content:""});
                        }}, s.bookBusy==="patch"? "…" : t("action.addEntry"))),
                    h("textarea",{placeholder:t("book.entryContent"), value:bookForm.content, style:Object.assign({}, S.textarea, {minHeight:70, marginTop:6}),
                      onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {content: ev.target.value})); }})),
                  // 成员卡之间的重复条目 → 一键提升（去重的正解）
                  h("div",{style:{marginTop:14, paddingTop:10, borderTop:"1px dashed var(--dsw-alias-border-l1)"}},
                    h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}}, t("book.dupTitle")),
                    dup.length===0
                      ? h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("book.dupNone"))
                      : h("div",null,
                          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:6, lineHeight:1.7}}, t("book.promoteHint")),
                          dup.map(function(c, i){
                            return h("div",{key:c.signature||i, style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"8px 10px", marginBottom:6, background:"var(--dsw-alias-bg-base)"}},
                              h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
                                h("span",{style:{fontWeight:600, fontSize:12}}, c.name||"—"),
                                h("span",{style:Object.assign({}, S.badge, {fontSize:10})}, t("book.dupItem",{n:String(c.cards), chars:String(c.savedChars||0)})),
                                (c.nameMismatch||c.keysMismatch)? h("span",{style:Object.assign({}, S.badge, {fontSize:10, color:"#ffc46b", borderColor:"#ffc46b"})}, t("book.dupMismatch")) : null),
                              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:4, whiteSpace:"pre-wrap", wordBreak:"break-word"}}, c.preview));
                          }),
                          h("div",{style:{display:"flex", gap:8, marginTop:8, flexWrap:"wrap"}},
                            h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onMouseDown:stopFocusSteal,
                              disabled: !!(s.bookBusy==="scan"||s.bookBusy==="promote"),
                              onClick:function(){ store.promoteBook(null, true); }}, (s.bookBusy==="promote")? "…" : t("book.promote")))))),
                  dupeBook.length
                    ? h("div",{style:{fontSize:11, color:"#ffc46b", marginTop:8, lineHeight:1.7}}, t("book.dupBook", {n:String(dupeBook.length)}))
                    : null,
                  s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg):null),
          (gidB && bookReady) ? h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("export.book.title")),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("export.book.hint")),
            h("div",{style:{display:"flex", gap:8, flexWrap:"wrap"}},
              bookTargetButtons(),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, disabled: s.bookBusy==="apply", onClick:function(){ store.applyBook(); }}, s.bookBusy==="apply"? "…" : t("book.applyCard")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, onClick:function(){ store.loadBook(); }}, t("book.refresh"))),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null) : null
        );
      }
      {   // 章节 6
        // 0.9.0：开场与示例从「角色」页拆出来 —— 左侧导航改按**卡片结构**排（角色 / 世界观 / 世界书 /
        // 开场与示例 / 关系与分组 / 共享世界书），不再按「写作第几步」排：写作已交给 LLM，
        // 工坊现在的职责是「看 + 微调 + 导出」，按结构分页比按步骤分页好找。
        secs[6]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.char.openingTitle")),
            field("first_mes","first_mes",{rowKey:"first"}),
            greetingList("alternate_greetings", t("workshop.greeting.altTitle"), t("workshop.greeting.altHint")),
            greetingList("group_only_greetings", t("workshop.greeting.groupTitle"), t("workshop.greeting.groupHint")),
            field(t("workshop.field.mesExample"),"mes_example",{rowKey:"mes"})
          )
        );
      }
      {   // 章节 2
        var entries=s.draft.data.character_book.entries;
        secs[2]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:8}},
              h("div",{style:S.secSubTitle},t("workshop.lore.title")),
              h("span",{style:S.badge}, "scan_depth "+s.draft.data.character_book.scan_depth+" · token_budget "+s.draft.data.character_book.token_budget+" · "+t("common.entries",{n:entries.length}))
            ),
            h("div",null, entries.map(function(e, ei){
              return h("div",{key:e.id, style:{display:"grid", gridTemplateColumns:"1fr auto", gap:8, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:10, marginBottom:8}},
                h("div",null,
                  h("div",{style:{fontWeight:600, fontSize:12}}, e.name, h("span",{style:Object.assign({}, S.badge, {marginLeft:6})}, e.constant? "constant": ((e.keys||[]).join(", ")||"—")), h("span",{style:Object.assign({}, S.badge, {marginLeft:6})}, "order "+e.insertion_order), Object.prototype.hasOwnProperty.call(e,"priority") ? h("button",{style:Object.assign({}, S.btnGhost, {padding:"2px 6px", fontSize:11, marginLeft:6, border:"1px solid var(--dsw-alias-border-l1)"}), disabled:readOnly, "data-cc-remove-priority":String(e.id), onClick:function(){ store.updateDraft(function(d){ var f=d.character_book.entries.find(function(x){return x.id===e.id;}); if(f) delete f.priority; }); }}, t("workshop.lore.removePriority")+" ("+e.priority+")") : null),
                  h("div",{"data-cc-ref":"character_book.entries["+ei+"] · "+(e.name||""), style:{fontSize:13, lineHeight:1.8, color:"var(--dsw-alias-label-primary)", marginTop:4, whiteSpace:"pre-wrap", wordBreak:"break-word"}}, e.content),
                  h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginTop:6}}, h("span",{style:S.badge},"@@depth/@@position"), h("span",{style:S.badge},"CBS: {{char}}"))
                ),
                h("div",{style:{display:"flex", flexDirection:"column", gap:6}}, h("label",{style:{fontSize:12}}, h("input",{type:"checkbox", checked:e.enabled, disabled:readOnly, onChange:function(ev){ store.updateDraft(function(d){ var f=d.character_book.entries.find(function(x){return x.id===e.id;}); if(f) f.enabled=ev.target.checked; }); }}), " enabled"), h("button",{style: Object.assign({}, S.btn, S.btnGhost, {padding:"4px 8px", fontSize:12}), disabled:readOnly, onClick:function(){ store.updateDraft(function(d){ d.character_book.entries=d.character_book.entries.filter(function(x){return x.id!==e.id;}); }); }}, t("common.delete")))
              );
            })),
            h("div",{style:{display:"flex", gap:8, marginTop:10}},
              h("button",{style:S.btn, disabled:readOnly, onClick:function(){ store.addEntry(); }}, t("action.addEntry")),
              h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", alignSelf:"center"}}, t("workshop.lore.addHint"))
            ),
            s.lastMsg? h("div",{style:{marginTop:8, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null
          )
        );
      }
      {   // 章节 3
        // 0.14.0：导出已改成独立弹层（见 exportPanel 与渲染树末尾的弹层）。
        // cur=3 只是旧状态残留（热更新 / 内存里的历史值），中栏不再渲染这一页；
        // 配套 effect 会把它归一到「总览」并打开弹层。
        secs[3]=h("div",null);
      }
      {   // 章节 4（关系）
        // ── 关系视图（s.cur === 4）──
        // 与导出页同属「不在左侧导航里的视图」：入口是右侧分组选择器旁的「关系」按钮。
        // 这里编辑的是**插件侧图谱**（<DSH_HOME>/cc-groups/）；只有「渲染到当前卡」才会把关系写进 description。
        // ⚠️ 节点与边在 `relations.group` **里面** —— 宿主半 cc_getGroup 的返回是 { group, members, rev }。
        // 曾经按工具半 cc_get_relations 的形状读顶层的 s.relations.nodes / .edges，于是**永远读到空数组**：
        // 界面显示「关系 · 0」、NPC 名字区空白，而 rev 与成员数正常（一个在 group 里、一个在顶层）——
        // 看起来像「卡里的关系没读到」，实际是客户端读错了返回形状。
        var relGroup = (s.relations && s.relations.group) || null;
        var relNodes = (relGroup && relGroup.nodes) || [];
        var relEdges = (relGroup && relGroup.edges) || [];
        var relMembers = (s.relations && s.relations.members) || [];
        var gid = String(s.currentGroupId || "");
        var canEdit = !!gid && gid !== "__none";
        var relTypes = ["family","romance","mentor","friend","colleague","rival","enemy","debt","superior","other"];
        var nodeName = function(id){ var hit = relNodes.filter(function(x){ return x.id === id; })[0]; return hit ? hit.name : id; };
        var setF = function(patch){ setRelForm(Object.assign({}, relForm, patch)); };
        var smallSel = {fontSize:11, background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:6, color:"var(--dsw-alias-label-primary)", padding:"1px 4px"};
        // 「当前卡」在组里的节点（用来在成员区标出「我」、并给「添加关系」挑默认的 from）
        var myNode = relNodes.filter(function(n){ return n.kind === "card" && n.cardId === String(s.currentLibraryId||""); })[0];
        var myNodeId = myNode ? myNode.id : "";
        var relLabelOf = function(e){ return (e && e.label && String(e.label).trim()) ? String(e.label).trim() : t("rel.type."+((e && e.type) || "other")); };
        /**
         * 关系编辑的二级弹窗（添加 / 修改共用）。
         * 为什么挪出来：原来每行关系都摆着「类型 / 强度 / 方向」三个下拉 + ✕，12 条关系就把整页占满，
         * 读起来也不像「关系表」。现在列表是一行只读文本 + 一枚「编辑」，改哪条点哪条。
         * 弹窗用 position:fixed 明确覆盖全屏（不依赖 S.overlay 的定位方式，因为它可能挂在主区里）。
         */
        function relDialog(titleKey, val, setVal, onSave, onDelete, withNodes){
          var setV = function(patch){ setVal(Object.assign({}, val, patch)); };
          var selStyle = {fontSize:12, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px"};
          var labStyle = {fontSize:11, color:"var(--dsw-alias-label-secondary)"};
          var close = function(){ setVal(null); };
          return h("div",{style:{position:"fixed", inset:0, background:"rgba(0,0,0,.55)", zIndex:45, display:"flex", alignItems:"center", justifyContent:"center"},
            onClick:function(e){ if(e.target===e.currentTarget) close(); }},
            h("div",{style:{width:"min(470px, 92vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
              h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
                h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t(titleKey)),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.closeX"))),
              withNodes ? h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:10}},
                h("label",{style:labStyle}, t("workshop.rel.from"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.from, onChange:function(ev){ setV({from:ev.target.value}); }},
                    relNodes.map(function(n){ return h("option",{key:n.id, value:n.id}, n.name); }))),
                h("label",{style:labStyle}, t("workshop.rel.to"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.to, onChange:function(ev){ setV({to:ev.target.value}); }},
                    relNodes.map(function(n){ return h("option",{key:n.id, value:n.id}, n.name); })))) : null,
              h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:10}},
                h("label",{style:labStyle}, t("workshop.rel.typeLabel"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.type, onChange:function(ev){ setV({type:ev.target.value}); }},
                    relTypes.map(function(ty){ return h("option",{key:ty, value:ty}, t("rel.type."+ty)); }))),
                h("label",{style:labStyle}, t("workshop.rel.strength"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:String(val.strength), onChange:function(ev){ setV({strength:Number(ev.target.value)}); }},
                    [1,2,3,4,5].map(function(n){ return h("option",{key:n, value:String(n)}, n+"/5"); }))),
                h("label",{style:labStyle}, t("workshop.rel.dirLabel"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.direction, onChange:function(ev){ setV({direction:ev.target.value}); }},
                    h("option",{value:"one-way"}, t("workshop.rel.dirOneWay")),
                    h("option",{value:"mutual"}, t("workshop.rel.dirMutual"))))),
              h("input",{placeholder:t("workshop.rel.note"), value:val.note||"", style:Object.assign({}, selStyle, {width:"100%", boxSizing:"border-box", marginTop:10}), onChange:function(ev){ setV({note:ev.target.value}); }}),
              h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"space-between"}},
                onDelete ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid rgba(224,85,85,.55)", color:"#e05555", background:"transparent", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:onDelete}, t("common.delete")) : h("span",null),
                h("div",{style:{display:"flex", gap:8}},
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.cancel")),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), onMouseDown:stopFocusSteal, onClick:function(){ onSave(val); }}, t("action.done"))))));
        }
        secs[4]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("workshop.rel.title"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}}, "· " + ((relGroup && relGroup.name) || t("workshop.rel.noGroup"))),
              relGroup ? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, "rev " + relGroup.rev) : null,
              // 0.9.0：把「这是哪张卡的视角」写在标题上 —— 关系是按组看的，很容易看错对象
              myNode ? h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"#7c5cff"}}, t("workshop.rel.myCard") + "：" + nodeName(myNodeId)) : null),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("workshop.rel.hint")),
            // 0.23.0：0.22.0 改成平铺列表时，分组面板标题上的「关系」按钮随折叠视图一起下线，
            // 关系章节只剩一句「先在左侧选分组」—— 而左侧已经没有分组选择器了（死路）。
            // 这里把「看哪个组的关系」做成下拉：选中即加载该组（与原来的 openRelationsFor 同一个入口）。
            h("div",{style:{display:"flex", alignItems:"center", gap:8, marginBottom:10}},
              h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.pickGroupShort")),
              h("select",{value:gid, title:t("workshop.rel.pickGroupShort"), style:smallSel, onChange:function(ev){ var v=String(ev.target.value||""); if(v) store.openRelationsFor(v); }},
                h("option",{value:""}, t("workshop.rel.pickGroupShort")),
                (s.groups||[]).map(function(g){ return h("option",{key:g.id, value:g.id}, g.name); }))),
            !canEdit ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.pickGroup")) : h("div",null,
              h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}}, t("workshop.rel.members") + " · " + relMembers.length),
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:14, alignItems:"center"}},
                relMembers.map(function(m){
                  var isMe = String(m.id) === String(s.currentLibraryId||"");
                  return h("span",{key:m.id, style:Object.assign({}, S.badge, isMe? {borderColor:"#7c5cff", color:"#7c5cff"}:{})}, m.name + (isMe? " · " + t("workshop.rel.myCard") : ""));
                }),
                relMembers.length===0 ? h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.noMember")) : null),
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:14, alignItems:"center"}},
                relNodes.filter(function(n){ return n.kind === "npc"; }).map(function(n){ return h("span",{key:n.id, style:S.badge}, n.name); }),
                h("input",{placeholder:t("workshop.rel.nodePrompt"), value:npcDraft, style:{width:150, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"2px 6px", fontSize:11},
                  onChange:function(ev){ setNpcDraft(ev.target.value); },
                  onKeyDown:function(ev){ var v=String(npcDraft||"").trim(); if(ev.key==="Enter" && v){ store.patchRelations([{op:"addNode", kind:"npc", name:v}]); setNpcDraft(""); } }}),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"2px 8px", fontSize:11}), onClick:function(){
                  var name = String(npcDraft||"").trim();
                  if(name){ store.patchRelations([{op:"addNode", kind:"npc", name:name}]); setNpcDraft(""); }
                }}, t("workshop.rel.addNode"))),
              h("div",{style:{display:"flex", alignItems:"center", gap:8, marginBottom:6}},
                h("div",{style:{fontSize:12, fontWeight:600, flex:1}}, t("workshop.rel.edges") + " · " + relEdges.length),
                // 「添加关系」挪进二级弹窗：原来那张内联表单要占两行，把列表挤得很长
                h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"3px 10px", fontSize:11}), onMouseDown:stopFocusSteal,
                  onClick:function(){
                    var fromId = myNodeId || ((relNodes[0] && relNodes[0].id) || "");
                    var other = relNodes.filter(function(n){ return n.id !== fromId; })[0];
                    setRelForm({ from: fromId, to: other ? other.id : "", type: "friend", strength: 3, direction: "one-way", note: "" });
                    setRelAddOpen(true);
                  }}, t("workshop.rel.add"))),
              relEdges.length===0 ? h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10}}, t("workshop.rel.noEdge")) :
              // 一行只读 + 一枚「编辑」：类型/强度/方向/备注都在弹窗里改，列表因此回到「关系表」的样子
              h("div",null, relEdges.map(function(e){
                return h("div",{key:e.id, style:{display:"flex", alignItems:"center", gap:8, padding:"5px 0", borderBottom:"1px solid var(--dsw-alias-border-l1)"}},
                  h("span",{style:{fontSize:12, flexShrink:0}}, nodeName(e.from)),
                  h("span",{style:{color:"#7c5cff", flexShrink:0}}, e.direction === "mutual" ? "⇄" : "→"),
                  h("span",{style:{fontSize:12, flexShrink:0}}, nodeName(e.to)),
                  h("span",{style:Object.assign({}, S.badge, {fontSize:10, flexShrink:0})}, relLabelOf(e)),
                  h("span",{style:Object.assign({}, S.badge, {fontSize:10, flexShrink:0})}, e.strength+"/5"),
                  h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, e.note||""),
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {flexShrink:0, padding:"2px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)", background:"transparent"}), onMouseDown:stopFocusSteal,
                    onClick:function(){ setRelEdit({ edgeId:e.id, from:e.from, to:e.to, type:e.type, strength:e.strength, direction:e.direction, note:e.note||"" }); }}, t("workshop.rel.edit")));
              })),
              h("div",{style:{display:"flex", gap:8, marginTop:14, flexWrap:"wrap"}},
                h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onClick:function(){ store.renderRelationsToCard(); }, disabled: readOnly || s.relBusy==="render"}, s.relBusy==="render" ? "…" : t("workshop.rel.render")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.checkGroupNow(); }, disabled: s.relBusy==="check"}, s.relBusy==="check" ? "…" : t("workshop.rel.check")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.loadGroup(gid); }}, t("action.refresh")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid #3a2a2a", background:"transparent", color:"#e8a6a6", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.deleteGroup(gid); }}, t("common.delete")))),
            // —— 体检清单（0.10.0）：按 error / warn 分组显示，每条前面挂检查类别 ——
            // 界面上原本只有一行拼接文本；加上跨卡一致性检查以后问题可能十来条，一行会糊成一片。
            // 这里只负责**显示**宿主返回的 issues / byCheck，不参与任何统计口径（数字都在卡组层算好了）。
            (function(){
              var issues = s.relIssues;
              if(!issues || !issues.length) return null;
              var errs = issues.filter(function(i){ return i.level === "error"; });
              var warns = issues.filter(function(i){ return i.level !== "error"; });
              function row(i, key){
                return h("div",{key:key, style:{display:"flex", gap:6, alignItems:"flex-start", padding:"2px 0", lineHeight:1.6}},
                  h("span",{style:Object.assign({}, S.badge, {flexShrink:0, fontSize:10, opacity:0.85})}, String(i.check || "")),
                  h("span",{style:{fontSize:11.5, color: i.level === "error" ? "#e8a6a6" : "var(--dsw-alias-label-secondary)"}}, String(i.message || "")));
              }
              return h("div",{style:{marginTop:12, borderTop:"1px solid var(--dsw-alias-border-l1)", paddingTop:10}},
                h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}},
                  t("workshop.rel.checkStats", {e: String(errs.length), w: String(warns.length)})),
                errs.map(function(i, idx){ return row(i, "ce" + idx); }),
                warns.map(function(i, idx){ return row(i, "cw" + idx); }));
            })(),
            s.lastMsg ? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg) : null,
            // —— 二级弹窗：改一条关系 / 加一条关系（列表只读，动作都在这里）——
            relEdit ? relDialog("workshop.rel.editTitle", relEdit, setRelEdit,
              function(v){ store.patchRelations([{op:"updateEdge", edgeId:v.edgeId, type:v.type, strength:v.strength, direction:v.direction, note:v.note}]); setRelEdit(null); },
              function(){ store.patchRelations([{op:"removeEdge", edgeId:relEdit.edgeId}]); setRelEdit(null); }, false) : null,
            relAddOpen ? relDialog("workshop.rel.addTitle", relForm,
              function(v){ if(v===null){ setRelAddOpen(false); return; } setRelForm(v); },
              function(v){ if(!v.from || !v.to || v.from===v.to) return; store.patchRelations([{op:"addEdge", from:v.from, to:v.to, type:v.type, strength:v.strength, direction:v.direction, note:v.note}]); setRelAddOpen(false); }, null, true) : null)
        );
      }
      var filteredLibrary = (function(){
        var base = s.library;
        var q = String(s.libraryQuery||"").trim().toLowerCase();
        if(!q) return base;
        return base.filter(function(e){
          var nameMatch = String(e.name||"").toLowerCase().indexOf(q)>=0;
          var tagMatch = Array.isArray(e.tags) && e.tags.some(function(t){ return String(t).toLowerCase().indexOf(q)>=0; });
          var loreMatch = String(e.loreCount||"").indexOf(q)>=0;
          return nameMatch || tagMatch || loreMatch;
        });
      })();
      // 0.22.0：左栏 = 角色库（250px，折叠时 40px），右侧 = 单页滚动的内容区。
      // ⚠️ 这里别再写回三列（200px 1fr 268px）—— 那会把内容区右侧空出一列。
      // 折叠宽度照原型 56px（40px 塞不下 34px 头像 + 左右留白）
      var bodyStyle = Object.assign({}, S.body, {gridTemplateColumns: s.libraryCollapsed ? "56px 1fr" : "250px 1fr"});
      /** 组 id → 组名（列表分节的 tooltip 与卡片提示共用；找不到就返回空串，不抛错）。 */
