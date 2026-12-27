      // [S7.3] 表单与阅读辅助 —— foldPanel / field / greetingList / draftProgress / stateDot
      function foldPanel(id, title, badge, body){
        var open = !!openFold[id];
        return h("section",{style:S.fold},
          h("button",{type:"button", style:S.foldHead, "aria-expanded": open? "true": "false", onMouseDown:stopFocusSteal,
            onClick:function(){ setOpenFold(function(prev){ var nx=Object.assign({}, prev); nx[id]=!nx[id]; return nx; }); }},
            h("span",null, (open? "▾ " : "▸ ")+title),
            badge||null),
          // 0.29.6（审计 P3）：`body` 支持传函数 = **展开时才求值**。
          // 以前实参在调用 foldPanel 之前就算完了 —— 默认全部收起，却每帧都把整份草稿
          // JSON.stringify 一遍（每次按键 / 每次 4 秒轮询 emit 都算），大卡打字明显掉帧。
          open? h("div",{style:S.foldBody}, typeof body==="function"? body(): body): null);
      }
      // —— 阅读态字段（0.4.0 重构的核心构件）——
      // 标签（+ 可选工具）+ 无边框输入控件；textarea 用 field-sizing:content 按内容自动撑高，
      // 所以默认视图看起来就是排好版的正文，点进去直接改。长文仍可走 ⛶ 大框（带打开时快照，「取消」真回滚）。
      function field(title, key, opts){
        opts=opts||{};
        var ro = !!opts.readOnly || readOnly;
        var raw = opts.value!==undefined ? opts.value : s.draft.data[key];
        var val = raw==null? "" : String(raw);
        var write = opts.onChange || function(v){ store.updateDraft(function(d){ d[key]=v; }); };
        var tools=[];
        if(opts.tools) tools=tools.concat(opts.tools);
        if(opts.bigBox!==false) tools.push(h("button",{key:"bigbox", type:"button", style: ro? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), "aria-label":t("action.expand"), disabled: ro, onMouseDown:stopFocusSteal,
          onClick:function(){
            if(ro) return;                    // 只读：大框也不开（大框里同样改不了，开了只会让人以为能写）
            var snapshot=s.draft.data[key];   // 「取消」回滚用
            store.setEditingText(title, val,
              function(v){ store.updateDraft(function(d){ d[key]=v; }); },
              function(){ store.updateDraft(function(d){ d[key]=snapshot; }); });
          }}, "⛶"));
        return h("div",{key:opts.rowKey, style:Object.assign({}, S.fieldRow, opts.style)},
          h("div",{style:S.fieldLabel},
            h("label",{style:S.fieldName}, title),
            tools.length? h("div",{style:S.fieldTools}, tools): null),
          opts.input
            ? h("input",{"data-cc-ref":"data."+key, style:Object.assign({}, S.readInput, ro? {color:"var(--dsw-alias-label-secondary)"}:{}), value:val, readOnly:ro, placeholder:opts.placeholder||t("workshop.field.empty"), onChange:function(e){ write(e.target.value); }})
            : h("textarea",{"data-cc-ref":"data."+key, style:S.readText, value:val, readOnly:ro, placeholder:opts.placeholder||t("workshop.field.empty"), onChange:function(e){ write(e.target.value); }})
        );
      }
      // 每条问候语一段正文（元素内部换行原样保留，不做「每行一条」的序列化）；阅读态 + 逐条 ⛶ / 删除
      function greetingList(key, title, hint){
        var arr = Array.isArray(s.draft.data[key]) ? s.draft.data[key] : [];
        var atMax = arr.length >= GREETING_MAX;
        return h("div",{style:S.fieldRow},
          h("div",{style:S.fieldLabel},
            h("label",{style:S.fieldName}, title),
            h("div",{style:S.fieldTools},
              h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, hint+" · "+arr.length+"/"+GREETING_MAX),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"3px 10px", fontSize:11, minHeight:28}), disabled:atMax||readOnly, onMouseDown:stopFocusSteal,
                onClick:function(){ if(readOnly) return; store.updateDraft(function(d){ d[key]=appendGreeting(d[key]); }); }}, atMax? t("workshop.greeting.atMax",{max:GREETING_MAX}):t("workshop.greeting.add")))
          ),
          arr.length===0
            // 0.47.1 走查修复：原虚线框是旧扁平样式，改成新拟态凹陷槽（与输入框同一套内阴影语言）。
            ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)", borderRadius:12, padding:"12px", textAlign:"center"}}, t("workshop.greeting.empty"))
            : arr.map(function(text, i){
                var label=t("workshop.greeting.entryLabel",{title:title, n:(i+1)});
                return h("div",{key:i, style:{borderRadius:12, padding:"8px 10px", marginBottom:8, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"}},
                  h("div",{style:S.fieldLabel},
                    h("span",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)"}}, label),
                    h("div",{style:S.fieldTools},
                      h("button",{type:"button", style: readOnly? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), "aria-label":t("action.expand"), disabled:readOnly, onMouseDown:stopFocusSteal,
                        onClick:function(){
                          if(readOnly) return;
                          store.setEditingText(label, String(text==null? "": text),
                            function(v){ store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, v); }); },
                            function(){ store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, text); }); });
                        }}, "⛶"),
                      h("button",{type:"button", style:Object.assign({}, S.iconBtn, {color:"var(--cc-danger-ink)"}), disabled:readOnly, onMouseDown:stopFocusSteal,
                        onClick:function(){ if(readOnly) return; store.updateDraft(function(d){ d[key]=removeGreetingAt(d[key], i); }); }}, t("common.delete")))
                  ),
                  h("textarea",{"data-cc-ref":key+"["+i+"]", style:S.readText, value:String(text==null? "": text), readOnly:readOnly, placeholder:t("workshop.field.empty"),
                    onChange:function(e){ var v=e.target.value; store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, v); }); }}));
              })
        );
      }
      // 0.9.0 总览用的进度行：与工具半 workflow.state 同口径（三态），但纯客户端算 —— 省一次 RPC，
      // 也保证「左侧导航的徽章」和「总览页」永远一致（同一个函数算出来的）。
      // 0.43.0（Issue #25）：世界书「完成」只看结构（与工具半 structuralReady 同为 ≥5 条）；
      // 手动/共创条数不再是完成条件（工具半把它拆成 coCreationPending，只作提示）。
      function draftProgress(s2){
        var d = s2.draft.data;
        var entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
        var filled = function(v){ return String(v==null? "": v).trim().length > 0; };
        var charN = [d.name, d.description, d.personality, d.scenario].filter(filled).length;
        var worldN = ["timeline","factions","geo","power","daily"].filter(function(k){ return filled(s2.world[k]); }).length;
        var alt = (d.alternate_greetings||[]).length, grp = (d.group_only_greetings||[]).length;
        var firstOk = filled(d.first_mes);
        var three = function(n, need){ return n>=need ? "ok" : (n>0 ? "partial" : "missing"); };
        return [
          { cur:1, title:t("step.char"), state: three(charN,4), note: charN+"/4" },
          { cur:0, title:t("step.world"), state: three(worldN,3), note: worldN+"/5" },
          { cur:2, title:t("step.lore"), state: three(entries.length,5),
            note: t("common.entries",{n:String(entries.length)}) },
          { cur:6, title:t("step.greetings"), state: (firstOk && alt>=2 && grp>=1) ? "ok" : ((firstOk||alt||grp) ? "partial" : "missing"),
            note: (firstOk?1:0)+"+"+alt+"+"+grp },
        ];
      }
      function stateDot(state){
        return { color: state==="ok" ? "var(--cc-ok-ink)" : (state==="partial" ? "var(--cc-warn-ink)" : "var(--dsw-alias-label-secondary)"),
          text: state==="ok" ? "✓" : (state==="partial" ? "◐" : "○") };
      }
      /**
       * 远程导入区块（0.15.0）：按宿主 `cc_listTargets` 里带 `remote` 的目标渲染 ——
       * 平台名、默认地址、是否支持都来自 adapter（客户端不写死 SillyTavern）。
       * 状态只来自 store.stProbe；点「导入」走 store.importToSt()（由宿主代理 ST 请求）。
       */
