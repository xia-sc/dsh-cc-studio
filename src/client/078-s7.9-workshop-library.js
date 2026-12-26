      // [S7.9] 左栏角色库 —— groupNameOf / renderCardEntry / menuItem / inputDialog / groupBuckets / renderLibrary
      function groupNameOf(e){
        var gid = String((e && e.groupId) || "");
        if(!gid) return "";
        for(var gi=0; gi<(s.groups||[]).length; gi++){ if(String(s.groups[gi].id) === gid) return s.groups[gi].name; }
        return "";
      }
      // 单张已存卡的渲染（抽成函数：分组折叠面板与搜索结果共用）
      // 0.22.0：卡片按原型简化 —— 头像 + 名字 + 一行副标题（lore 数 · 更新日期），
      // **整块可点 = 载入**；导出 / 删除 / 分组都收到顶部动作区，不再挤在每张卡上。
      // 0.23.1：副标题不再拼组名 —— 组名改由组首那行小字统一交代，一张卡里说两遍太啰嗦。
      function renderCardEntry(entry){
        var isBusy = s.libraryBusy && String(s.libraryBusy).indexOf(entry.id)>=0;
        var isCurrent = s.currentLibraryId===entry.id;
        // 照原型：默认**不画描边**，只在 hover 时显一圈细边，选中用品牌紫。
        // 之前把 `border:1px solid var(--dsw-alias-border-l1)` 静态挂在每张卡上，暗色主题下
        // 那圈浅白描边在深底上格外扎眼 —— 用户看别人卡时是一排白框（"选中再离开会留白边"）。
        // hover 直接改 DOM 样式，不走 React state：鼠标每划过一张卡就重渲染整页 7 个章节太贵。
        var itemStyle = Object.assign({}, S.libraryItem, {
          display:"flex", alignItems:"center", gap:9, cursor:"pointer", padding:"8px",
          outline:"none",
          border:"1px solid " + (isCurrent ? "#7c5cff" : "transparent"),
          transition:"border-color .12s ease, background .12s ease"
        }, isCurrent ? {background:"color-mix(in srgb, #7c5cff 8%, var(--dsw-alias-bg-layer-2))"} : {});
        return h("div",{key:entry.id, style:itemStyle, title:String(entry.name||"") + (groupNameOf(entry) ? " · " + groupNameOf(entry) : ""),
          onMouseDown:stopFocusSteal,
          onMouseEnter:function(e){ if(!isCurrent && e && e.currentTarget && e.currentTarget.style){ e.currentTarget.style.borderColor = "var(--dsw-alias-border-l1)"; } },
          onMouseLeave:function(e){ if(!isCurrent && e && e.currentTarget && e.currentTarget.style){ e.currentTarget.style.borderColor = "transparent"; } },
          onClick:function(){ if(!isBusy) store.loadFromLibrary(entry.id); }},
          h("div",{style:S.libraryAvatar}, String(entry.name||"?").slice(0,1)),
          h("div",{style:{minWidth:0, flex:1}},
            h("div",{style:{fontSize:12, fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, entry.name),
            h("div",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}},
              t("workshop.library.loreLine", {n:String(entry.loreCount)}))),
          isBusy ? h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, "…") : null);
      }
      /** 左栏「⋯」菜单里的一项。 */
      function menuItem(label, onClick, disabled){
        return h("button",{type:"button", disabled:!!disabled, onMouseDown:stopFocusSteal, onClick:onClick,
          style:{textAlign:"left", padding:"5px 8px", fontSize:12, background:"transparent", border:0, borderRadius:6, font:"inherit",
            color: disabled? "var(--dsw-alias-label-secondary)" : "var(--dsw-alias-label-primary)", cursor: disabled? "default":"pointer", opacity: disabled? .5:1}},
          label);
      }
      /**
       * 0.23.0：通用「输入一个名字」的小弹框（重命名 / 新建分组共用）。
       * 不用 window.prompt —— 内嵌 webview 会把它拦掉，用户看到的是「点了没反应」（0.8.1 的教训）。
       */
      function inputDialog(opts){
        var value = String(opts.value == null ? "" : opts.value);
        var canOk = !!value.trim();
        function submit(){ if(canOk) opts.onOk(value.trim()); }
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) opts.onClose(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":String(opts.title || ""), onKeyDown:function(ev){ trapModalKey(ev, opts.onClose); }},
          h("div",{style:{width:"min(380px, 92vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, opts.title),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:opts.onClose}, t("action.closeX"))),
            h("input",{autoFocus:true, value:value, placeholder:opts.placeholder||"", "aria-label":String(opts.placeholder || opts.title || ""),
              style:{width:"100%", boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"7px 9px", fontSize:12},
              onChange:function(ev){ opts.onChange(ev.target.value); },
              onKeyDown:function(ev){ if(ev.key==="Enter") submit(); if(ev.key==="Escape") opts.onClose(); }}),
            h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"flex-end"}},
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:opts.onClose}, t("action.cancel")),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), disabled:!canOk, onMouseDown:stopFocusSteal, onClick:submit}, t("action.done")))));
      }
      /** 过滤 + 排序后的库条目：平铺列表与折叠头像条共用（折叠时搜索框隐藏，但过滤结果仍然生效）。 */
      function libraryEntries(){
        var q = String(s.libraryQuery||"").trim().toLowerCase();
        var all = (s.library || []).slice();
        if(q){
          all = all.filter(function(e){
            var nameMatch = String(e.name||"").toLowerCase().indexOf(q)>=0;
            var tagMatch = Array.isArray(e.tags) && e.tags.some(function(x){ return String(x).toLowerCase().indexOf(q)>=0; });
            var loreMatch = String(e.loreCount||"").indexOf(q)>=0;
            return nameMatch || tagMatch || loreMatch;
          });
        }
        var order = {};
        (s.groups||[]).forEach(function(g, i){ order[String(g.id)] = i; });
        return all.sort(function(a, b){
          var oa = order[String(a.groupId||"")], ob = order[String(b.groupId||"")];
          oa = (oa === undefined) ? 999 : oa; ob = (ob === undefined) ? 999 : ob;
          return oa - ob || String(a.name||"").localeCompare(String(b.name||""));
        });
      }
      /**
       * 组首那行小字（0.23.1）：`组名 ———— 张数`，不可折叠、没有按钮，高度只有一行。
       * 0.22.0 把分组节标题整块删掉后，平铺列表看不出哪几张卡是一组（用户："卡分组关系没法直观体现"）。
       * 这里只补回最轻的一层：它是**视觉分隔**，不是折叠面板 —— 别再加折叠箭头与「打开关系」按钮。
       */
      function groupHead(name, count, hasBook){
        return h("div",{style:{display:"flex", alignItems:"center", gap:8, padding:"8px 2px 0"}},
          h("span",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}, String(name)),
          hasBook ? h("span",{"aria-hidden":"true", style:{fontSize:10, color:"var(--cc-primary-ink)", flexShrink:0}}, "📖") : null,
          h("span",{style:{flex:1, height:1, background:"var(--dsw-alias-border-l1)"}}),
          h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", flexShrink:0}}, String(count)));
      }
      /**
       * 按分组分桶：组顺序 = `s.groups` 的顺序，未分组垫底；空组 / 搜索没命中直接跳过。
       * 库里没有分组时返回单桶（调用方据此走纯平铺 / 不画分隔线）。
       * 展开列表与折叠头像条都用它 —— 两处分组口径必须一致。
       */
      function groupBuckets(){
        var all = libraryEntries();
        var groups = s.groups || [];
        if(!groups.length) return [{ g:null, items:all }];
        var byGroup = {};
        all.forEach(function(e){ var gid = String(e.groupId||""); (byGroup[gid] = byGroup[gid] || []).push(e); });
        var buckets = [];
        groups.forEach(function(g){
          var items = byGroup[String(g.id)];
          if(items && items.length) buckets.push({ g:g, items:items });
        });
        var rest = byGroup[""];
        if(rest && rest.length) buckets.push({ g:null, items:rest });
        return buckets;
      }
      /**
       * 卡片列表（0.23.1）：按分组分节，组内卡片照常平铺。
       * - 库里根本没有分组 → 纯平铺（不为「未分组」也画一行标题）；
       * - 搜索时同样分节，标题上的张数是**命中数**；空组 / 没命中不占位置（空组在关系章节里管）。
       */
      function renderFlatList(){
        var all = libraryEntries();
        if(!all.length){
          var q0 = String(s.libraryQuery||"").trim();
          // 0.27.3：读不到角色库 ≠ 角色库是空的（通信失败时以前也显示「还没有已存角色」，
          // 用户会以为自己把卡删光了 —— 那句话必须只代表「真的空」。
          var emptyMsg = q0 ? t("workshop.library.noMatch") : (s.libraryLoaded ? t("workshop.library.empty") : t("workshop.library.unreachable"));
          return h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", textAlign:"center", padding:"24px 8px", whiteSpace:"pre-line"}}, emptyMsg);
        }
        if(!(s.groups||[]).length){
          return h("div",{style:{display:"flex", flexDirection:"column", gap:6}}, all.map(renderCardEntry));
        }
        var out = [];
        groupBuckets().forEach(function(b){
          out.push(h("div",{key:"gh:"+(b.g ? String(b.g.id) : "none")}, groupHead(b.g ? b.g.name : t("workshop.group.none"), b.items.length, b.g ? !!b.g.hasBook : false)));
          b.items.forEach(function(e){ out.push(renderCardEntry(e)); });
        });
        return h("div",{style:{display:"flex", flexDirection:"column", gap:6}}, out);
      }
      /**
       * 折叠态（照原型）：56px 条 = 顶部「»」展开按钮 + 一列头像方块，点头像 = 载入。
       * 不写竖排标题（40px 时那样会把「角色库」挤成竖排字，反而比展开态更吵）。
       * 组与组之间插一条 20px 短横线：56px 放不下组名，但「这条线以上是一组」仍看得出来。
       */
      function renderCollapsedLibrary(){
        var items = [];
        groupBuckets().forEach(function(b, bi){
          if(bi > 0) items.push(h("div",{key:"sep:"+bi, style:{width:20, height:1, flexShrink:0, margin:"1px 0", background:"var(--dsw-alias-border-l1)"}}));
          b.items.forEach(function(entry){
            var isCurrent = s.currentLibraryId===entry.id;
            var isBusy = s.libraryBusy && String(s.libraryBusy).indexOf(entry.id)>=0;
            items.push(h("div",{key:entry.id, title:String(entry.name||"") + (b.g ? " · " + b.g.name : ""),
              style:Object.assign({}, S.libraryAvatar, {boxShadow: isCurrent ? "0 0 0 2px #7c5cff" : "none", opacity: isBusy ? .5 : 1}),
              onClick:function(){ if(!isBusy) store.loadFromLibrary(entry.id); }},
              String(entry.name||"?").slice(0,1)));
          });
        });
        return h("div",{style:S.library},
          h("div",{style:{display:"flex", alignItems:"center", justifyContent:"center", padding:"10px 0", borderBottom:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", flexShrink:0}},
            h("button",{type:"button", title:t("workshop.library.expand"), "aria-label":t("workshop.library.expand"),
              style:{appearance:"none", boxSizing:"border-box", width:28, height:28, display:"flex", alignItems:"center", justifyContent:"center",
                padding:0, font:"inherit", fontSize:13, lineHeight:1, cursor:"pointer", borderRadius:8,
                background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)"},
              onMouseDown:stopFocusSteal,
              onClick:function(){ store.toggleLibraryCollapsed(); }}, "»")),
          h("div",{style:{flex:1, overflowY:"auto", padding:"8px 6px", display:"flex", flexDirection:"column", gap:6, alignItems:"center"}}, items));
      }

      function renderLibrary(){
        if(s.libraryCollapsed) return renderCollapsedLibrary();
        return h("div",{style:S.library},
          h("div",{style:S.libraryHead},
            h("div",{style:{display:"flex", alignItems:"center", gap:6}},
              h("strong",{style:{fontSize:13}}, t("workshop.library.title")),
              h("span",{style:S.badge}, String(s.library.length))),
            h("div",{style:{display:"flex", gap:6, alignItems:"center"}},
              // 0.39.0：分组管理入口（左栏头部、⋯ 菜单左边）。分组此前只有动作栏的「＋ 组」，
              // 改名 / 删除藏在关系章节底部，用户找不到；现在新建 / 重命名 / 删除都收进这一处弹层。
              // 图标按钮（📁 文件夹 = 分组）：250px 左栏在英文界面下放不下第三枚文字按钮，
              // 标题 + aria-label 给出完整说明（悬停可读）。
              h("button",{type:"button", title:t("workshop.group.manageTip"), "aria-label":t("workshop.group.manageTitle"),
                style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"1px 5px", fontSize:13, lineHeight:"20px", cursor:"pointer"}),
                onMouseDown:stopFocusSteal,
                onClick:function(){ setGaEdit(null); setGaNew(""); store.openGroupAdmin(); }}, "📁"),
              // ⋯ 菜单：0.23.0 起只留「导入」。重命名 / 新建分组搬到动作栏并改成弹框，
              // 「另存为新」整条删除（与「保存当前」共用同一个端点，入口留着只会让两条路径行为分叉）。
              h("details",{style:{position:"relative"}},
                h("summary",{title:t("workshop.library.actions"), "aria-label":t("workshop.library.actions"), style:{listStyle:"none", cursor:"pointer", padding:"2px 7px", fontSize:14, lineHeight:"20px", color:"var(--dsw-alias-label-secondary)", borderRadius:6, border:"1px solid var(--dsw-alias-border-l1)", outline:"none"}}, "⋯"),
                h("div",{style:{position:"absolute", right:0, top:"calc(100% + 6px)", zIndex:5, minWidth:150, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:6, boxShadow:"var(--dsw-shadow-lv3, 0 8px 24px rgba(0,0,0,.25))", display:"flex", flexDirection:"column", gap:2}},
                  menuItem(t("workshop.library.import"), function(){ store.importAny(); }, s.libraryBusy==="import"))),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"4px 6px", fontSize:11, cursor:"pointer"}), onClick:function(){ store.toggleLibraryCollapsed(); }, title:t("workshop.library.collapse"), "aria-label":t("workshop.library.collapse")}, "«"))),
          h("div",{style:{padding:"8px", borderBottom:"1px solid var(--dsw-alias-border-l1)"}},
            h("input",{placeholder:t("workshop.library.searchPlaceholder"), "aria-label":t("workshop.library.searchPlaceholder"), style:{width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"8px 10px", fontSize:12, boxShadow:"var(--cc-pressed-sm)"}, value:s.libraryQuery, onChange:function(e){ store.setLibraryQuery(e.target.value); }})),
          h("div",{style:S.libraryList}, renderFlatList()),
          (function(){
            var ds = s.deletedSnapshots || [];
            if(!ds.length) return null;
            return h("div",{"data-cc-deleted-list":"1", style:{padding:"8px", borderTop:"1px solid var(--dsw-alias-border-l1)", flexShrink:0}},
              h("div",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)", marginBottom:4}}, t("workshop.library.deletedTitle")+" ("+ds.length+")"),
              ds.slice(0,5).map(function(sn){
                return h("div",{key:String(sn.snapshotId||""), style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:6, padding:"2px 0"}},
                  h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}, title:String(sn.name||"")}, String(sn.name||"?")+" · "+String(sn.entries||0)),
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"2px 6px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), disabled:!!s.libraryBusy, "data-cc-restore":String(sn.snapshotId||""), onClick:function(){ store.restoreDeleted(sn.snapshotId); }}, t("workshop.library.restoreDeleted")));
              }));
          })());
      }
      /**
       * 0.39.0：分组管理弹层。入口在左栏头部「分组」。
       * 列表带每组的卡数 / 共享书条数；每行可以重命名或删除，顶部可以直接新建。
       * 删除走 store.deleteGroup（保留 confirmDestructive 口径：拿不到确认框一律中止，绝不静默删）。
       */
