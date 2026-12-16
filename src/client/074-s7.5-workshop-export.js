      // [S7.5] 导出弹层 —— exportPanel / sectionNameOf（导出页主体，含 ST 区块与摘要）
      function exportPanel(target){
        var v=s.valid;
        // 0.14.1：导出对象可以是「角色库里那张已存卡」（点哪张导哪张）——显示与动作都围绕它，
        // 不写回工坊草稿；只有草稿模式才显示校验徽章/错误清单（那是当前草稿的状态）。
        var tgt = target || null;
        var card = (tgt && tgt.card) ? tgt.card : s.draft;
        var data = card.data || {};
        var draftMode = !tgt;
        return h("div",null,
          h("div",{style:S.readCard},
            // 标题后面挂上「现在导的是哪张卡」
            h("h3",{style:Object.assign({}, S.readTitle, {paddingRight:38})}, t("workshop.export.title"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}},
                "· "+(String(data.name||"").trim() || t("workshop.library.unnamed")))),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, marginBottom:8}},
              draftMode ? h("span",{style: Object.assign({}, S.badge, v.valid? {borderColor:"var(--dsw-alias-state-success-primary)", color:"#a6e8c8", background:"color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-base))"}:{borderColor:"var(--dsw-alias-state-error-primary)", color:"#e8a6a6", background:"color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-base))"})}, v.valid? t("workshop.export.passed"):t("workshop.export.failed")) : null,
              h("span",{style:S.badge},t("common.groupGreetings",{n:(data.group_only_greetings||[]).length})),
              h("span",{style:S.badge}, "assets: "+(data.assets? data.assets.length:0))
            ),
            draftMode ? auditDigest() : null,
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, margin:"12px 0"}},
              // 预览时它们导出的是「别人卡的一份影像」，不是工坊里的卡 —— 全部禁用（锁 active 但未预览时允许导出）
              h("button",{style:S.btn, disabled:previewing, onClick:function(){ store.exportJSON(); }}, t("action.exportJson")),
              h("button",{style: Object.assign({}, S.btn, {background:"#e05555"}), disabled:previewing, onClick:function(){ store.exportPNG(); }}, s.busy==="exportPng"? t("action.generating"):t("action.exportPng")),
              h("button",{style: Object.assign({}, S.btn, {background:"#e05555", opacity:0.92}), disabled:previewing, onClick:function(){ store.embedIntoPng(); }}, s.busy==="exportPng"? t("action.writing"):t("action.embedPng")),
              h("button",{style: Object.assign({}, S.btn, {background:"#2e86de"}), disabled:previewing, onClick:function(){ store.exportCharx(); }}, s.busy==="exportCharx"? t("action.generating"):t("action.exportCharx")),
              draftMode ? h("button",{style: Object.assign({}, S.btn, S.btnGhost), onClick:function(){ store.validate(); }}, s.busy==="validate"? t("action.validating"): t("action.validate")) : null,
              h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:11, alignSelf:"center"}}, t("workshop.export.hint2"))
            ),
            // 0.9.0：组级共享世界书 —— 导出独立文件（零重复的做法），或按需把共享条目并进这张卡
            // 0.14.2：作用域跟随导出目标（库卡 = 那张卡自己的分组；草稿 = 当前分组），不再固定读工坊当前组
            (function(){
              var sc = store.exportScope();
              if(tgt && sc.other && s.exportBookBusy){
                return h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-secondary)"}},
                  t("export.book.title") + " · " + t("export.book.loading"));
              }
              var bk=sc.book, gid=sc.gid;
              var ready=!!(bk && bk.exists && bk.book);
              if(!gid || !ready){
                return h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-secondary)"}},
                  t("export.book.title") + " · " + t("export.book.none"));
              }
              return h("div",{style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"10px 12px", margin:"-4px 0 12px", background:"var(--dsw-alias-bg-base)"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("strong",{style:{fontSize:12}}, t("export.book.title")),
                  // ⚠️ 端点给的是**原始文档**（book.data.*）。这里曾经写成 `bk.book.entries` —— 于是
                  // 任何「当前组有共享书」的卡一进导出页就抛 TypeError，整个工坊闪退、连 dsh 一起卡死
                  // （0.8.2 实机事故；同一形状错误在关系视图与导航徽章上各犯过一次，别再读顶层）。
                  h("span",{style:S.badge}, bk.book.data.name||"—"),
                  h("span",{style:S.badge}, t("book.entries",{n:String(bk.book.data.entries.length)})),
                  h("span",{style:S.badge}, t("book.tokens",{n:String(bk.tokens||0)})),
                  sc.other ? h("span",{style:Object.assign({}, S.badge, {borderColor:"rgba(96,165,250,.55)", color:"#9ecbff"})}, "· " + store.exportGroupName(gid)) : null),
                h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"6px 0 8px", lineHeight:1.7}}, t("export.book.hint")),
                h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
                  bookTargetButtons(),
                  h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
                    h("input",{type:"checkbox", checked:!!s.bookMerge, onChange:function(ev){ store.setBookMerge(ev.target.checked); }}),
                    t("export.book.merge"))));
            })(),
            // 0.15.0：直接导入本机 SillyTavern（探测 → 先书后卡）。目标/地址/认证来自 adapter 的 remote 描述。
            // 0.29.0：DeepSeek 专项优化（默认关）。只在开关打开时出现 —— 关着的用户导出弹层与以前一模一样。
            s.deepseekTuning ? h("div",{style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"10px 12px", margin:"0 0 12px", background:"var(--dsw-alias-bg-base)"}},
              h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                h("strong",{style:{fontSize:12}}, t("export.yubagu.title")),
                h("span",{style:S.badge}, t("export.yubagu.count"))),
              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"6px 0 8px", lineHeight:1.7}}, t("export.yubagu.hint")),
              h("button",{style:Object.assign({}, S.btn, S.btnGhost, {padding:"6px 10px", fontSize:12}), disabled: s.busy==="exportYubagu", onClick:function(){ store.exportYubaguScripts(); }}, t("export.yubagu.download"))
            ) : null,
            stImportBlock(),
            // 0.14.1：导出与「载入」解绑 —— 目标卡由 tgt 决定；草稿模式才提示「导出的是工坊这张」。
            tgt
              ? h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-primary)", background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", borderRadius:8, padding:"6px 10px"}},
                  t("workshop.export.savedCardHint",{name:(tgt.name||t("workshop.library.unnamed"))}))
              : h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"-4px 0 10px", lineHeight:1.7}}, t("workshop.export.currentHint")),
            draftMode ? field(t("workshop.export.creatorNotes"),"creator_notes",{rowKey:"notes"}) : null,
            draftMode ? h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10}},
              field("creation_date","creation_date",{rowKey:"cdate", input:true, readOnly:true, bigBox:false, value:String(data.creation_date)}),
              field(t("workshop.export.modificationDate"),"modification_date",{rowKey:"mdate", input:true, readOnly:true, bigBox:false, value:String(data.modification_date)})
            ) : null,
            s.lastMsg? h("div",{style:{marginTop:8, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null
          )
        );
      }
      // ── 让模型修（0.24.0）─────────────────────────────────────────────────
      // 把工坊里的一条体检问题 / 用户的一句诉求，变成**用户消息**发进当前会话，让 CC 模式的模型自己
      // 调工具去改。通道是宿主 cc_promptSession → sessionController.prompt（等价用户在输入框打字）。
      //
      // ⚠️ 提示模板只有这一份。别在按钮文案、工具描述、README 里再写一遍规则 —— 口径一漂，
      //    模型收到的约束就会随入口不同而不同（体检按钮与「✨ 让模型改」弹框必须同源）。
      var MODEL_FIX_RULES = [
        "workshop.fixModel.rule1",
        "workshop.fixModel.rule2",
        "workshop.fixModel.rule3",
        "workshop.fixModel.rule4",
        "workshop.fixModel.rule5"
      ];
      /** 章节显示名（提示词里告诉模型「问题在哪一节」）。 */
      function sectionNameOf(sec){ var meta = SECTION_META[sec]; return meta ? t(meta.key) : ""; }
      /** 当前卡名 / 卡 id（提示词里的「目标」）。 */
