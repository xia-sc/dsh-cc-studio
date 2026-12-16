      // [S4.8] 世界编辑 · 弹框 · 分组 —— setWorldPatch / addEntry / editingText / openGroupAdmin / openRelations / syncDraftAfterPromote
      function setWorldPatch(k,v){ if(isReadOnly()) return; var w=Object.assign({}, state.world); w[k]=String(v); set({world:w}); updateDraft(function(d){ setWorldDim(d, k, String(v)); }); }
      // 世界观大框：打开时记下快照，「取消」据此回滚（大框是输入即同步，没有未提交缓冲区）
      function setEditingWorld(k){
        if(!k){ set({editingWorld:null, editingWorldRevert:null}); return; }
        var snap=String(state.world[k]||"");
        set({ editingWorld:k, editingWorldRevert:function(){
          var w=Object.assign({}, state.world); w[k]=snap; set({world:w});
          updateDraft(function(d){ setWorldDim(d, k, snap); });
        }});
      }
      function cancelEditingWorld(){
        var revert=state.editingWorldRevert;
        set({editingWorld:null, editingWorldRevert:null});
        if(typeof revert==="function"){ try{ revert(); }catch(e){ set({lastMsg:t("store.errRollbackFailed",{msg:String(e&&e.message||e)})}); } }
      }
      function setEditingText(title, value, setter, revert){ set({editingText: {title, value, setter, revert}}); }
      function clearEditingText(){ set({editingText: null}); }
      // 「取消」= 回滚到打开时的值，而不是像「完成」那样落盘
      function cancelEditingText(){
        var et=state.editingText;
        set({editingText: null});
        if(et && typeof et.revert==="function"){ try{ et.revert(); }catch(e){ set({lastMsg:t("store.errRollbackFailed",{msg:String(e&&e.message||e)})}); } }
      }
      function updateEditingText(v){
        var et=state.editingText;
        if(!et) return;
        set({editingText: {title: et.title, value: v, setter: et.setter, revert: et.revert}});
        try{ et.setter(v); }catch(e){}
      }
      function addEntry(){
        updateDraft(function(d){
          d.character_book.entries.push({ enabled:true, insertion_order:d.character_book.entries.length, use_regex:false, constant:false, name:t("store.newEntryName"), keys:[t("store.newEntryKey")], content:t("store.newEntryContent"), priority:5, id: Date.now() });
        });
      }
      function setLibraryQuery(v){ set({libraryQuery: String(v).slice(0,40)}); }
      // ———————————————— 0.8.0 人物关系图谱 / 群聊分组 ————————————————
      // 关系数据活在宿主侧（<DSH_HOME>/cc-groups/），前端只通过 RPC 读写；「卡属于哪个组」由库条目
      // 的 meta.groupId 决定（分组文件里不存成员），所以这里每次入组/移组后都要 refreshLibrary。
      function setCurrentGroupId(id){
        var gid = String(id || "");
        set({currentGroupId: gid});
        // "" = 全部（不过滤）、"__none" = 只看未分组：这两个都不是真分组，没有图谱可载
        if(gid && gid !== "__none"){ loadGroup(gid); loadBook(gid); } else { set({relations:null, book:null}); }
      }
      async function refreshGroups(){
        try{
          var res = await rpc("cc_listGroups", {});
          if(res && res.ok && res.value){ set({groups: res.value.groups||[]}); return; }
          // 宿主半还是旧代码时这里会拿到 unknown-endpoint —— 那是「只刷新了页面、没重启 dsh」的典型信号，
          // 直接说人话，别让用户对着一堆没反应的按钮猜（0.8.1）。
          var code = res && res.error && res.error.details && res.error.details.code;
          if(code === "unknown-endpoint"){ set({lastMsg: t("workshop.group.needRestart")}); return; }
          set({lastMsg: String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
      }
      // 0.39.0：左栏头部的「分组」入口打开管理弹层。打开时清掉上一轮动作留下的提示，
      // 并顺手刷新一次列表（别的窗口 / 模型改了组，打开就能看到最新的）。
      function openGroupAdmin(){ set({groupAdminOpen:true, groupAdminMsg:null}); refreshGroups(); }
      function closeGroupAdmin(){ set({groupAdminOpen:false, groupAdminMsg:null}); }
      /** 从某个分组面板直接进关系视图（折叠面板标题上的「关系」按钮用它）。 */
      function openRelationsFor(gid){
        var id = String(gid || "");
        if(!id || id === "__none"){ set({lastMsg: t("workshop.rel.pickGroup")}); return; }
        set({currentGroupId: id, cur: 4});
        loadGroup(id);
      }
      /** 0.8.1：从侧栏进关系视图。未选具体分组时**给一句提示**，而不是把按钮静默禁用（用户会以为坏了）。 */
      function openRelations(){
        var gid = String(state.currentGroupId || "");
        if(!gid || gid === "__none"){ set({lastMsg: t("workshop.rel.pickGroup")}); return; }
        set({cur: 4});
        loadGroup(gid);
      }
      async function loadGroup(id){
        var gid = String(id || state.currentGroupId || "");
        if(!gid){ set({relations:null, relIssues:null}); return; }
        set({relBusy:"load"});
        try{
          var res = await rpc("cc_getGroup", {id: gid});
          // 换了组就把上一次的体检清单清掉：留着会让用户以为新组也有那些问题（0.10.0）
          if(res && res.ok && res.value) set({relations: res.value, relIssues:null, relByCheck:null});
          else set({relations:null, relIssues:null, relByCheck:null, lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      // ——— 0.9.0 组级共享世界书：一组一份，成员卡里只留私有条目 ———
      async function loadBook(groupId){
        var gid = String(groupId || state.currentGroupId || "");
        if(!gid){ set({book:null}); return; }
        set({bookBusy:"load"});
        try{
          var res = await rpc("cc_getBook", {groupId: gid});
          if(res && res.ok && res.value) set({book: res.value});
          else set({book:null, lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      async function patchBook(args){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy:"patch"});
        try{
          var res = await rpc("cc_patchBook", Object.assign({groupId: gid}, args||{}));
          if(res && res.ok && res.value){ await loadBook(gid); set({lastMsg:t("book.saved",{rev:String(res.value.rev)})}); }
          else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      /**
       * 提升之后同步**界面里的草稿**（与工具半 syncDraftAfterPromote 同一套判据）。
       *
       * 宿主半 `cc_promoteBook` 删的是**库里的卡**，界面里这份草稿是另一个副本 —— 不同步的话，
       * 用户接着点「保存当前」就会把刚删掉的重复条目原样写回去，去重白做且毫无提示。
       * 三条自律：① 只对「这次真的被删过条目、且正是当前编辑的那张卡」动手；
       * ② 只认**内容逐字相符**（用户在界面里改过内容的条目一律不动）；
       * ③ 共享书没读到（state.book 为空）时什么都不做 —— 宁可不同步，也不猜着删。
       */
      function syncDraftAfterPromote(v){
        // 预览/锁定时界面里的草稿不是 LLM 那份：这时去删条目 = 改错对象
        if(isReadOnly()) return 0;
        try{
          var cid = String(state.currentLibraryId||"");
          if(!cid) return 0;
          var touched = ((v && Array.isArray(v.perCard)) ? v.perCard : []).filter(function(c){
            return c && !c.error && c.removed > 0 && String(c.id) === cid;
          });
          if(!touched.length) return 0;
          var bk = state.book;
          var bookEntries = (bk && bk.book && bk.book.data && Array.isArray(bk.book.data.entries)) ? bk.book.data.entries : [];
          var contents = {};
          bookEntries.forEach(function(e){ var c = String((e && e.content)==null? "" : e.content); if(c.trim()) contents[c] = true; });
          var d = state.draft;
          var entries = (d && d.data && d.data.character_book && Array.isArray(d.data.character_book.entries)) ? d.data.character_book.entries : [];
          var removed = 0;
          entries.forEach(function(e){ if(contents[String((e && e.content)==null? "": e.content)]) removed++; });
          if(!removed) return 0;
          updateDraft(function(data){
            var cb = data.character_book;
            if(!cb || !Array.isArray(cb.entries)) return;
            cb.entries = cb.entries.filter(function(e){ return !contents[String((e && e.content)==null? "": e.content)]; });
          });
          return removed;
        }catch(e){ return 0; }
      }
      /** 提升去重：`apply` 为假时只扫描预览（宿主半默认也是 dryRun，两边都不写盘）。 */
      async function promoteBook(keys, apply){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy: apply? "promote" : "scan"});
        try{
          var res = await rpc("cc_promoteBook", {groupId: gid, apply: !!apply, keys: (keys && keys.length)? keys : undefined});
          if(res && res.ok && res.value){
            var v = res.value;
            var msg = v.dryRun
              ? t("book.promotePreview",{n:String(v.wouldPromote||0), m:String(v.removedTotal||0)})
              : t("book.promoteDone",{n:String(v.promoted||0), m:String(v.removedTotal||0)});
            set({lastMsg: msg});
            await loadBook(gid);
            if(!v.dryRun){
              var synced = syncDraftAfterPromote(v);   // 必须在 loadBook 之后：那时 state.book 才是提升后的新书
              if(synced) set({lastMsg: msg + " · " + t("book.promoteSyncedDraft",{n:String(synced)})});
              await refreshLibrary(); await loadGroup(gid);
            }
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      async function applyBook(cardId){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy:"apply"});
        try{
          var res = await rpc("cc_applyBook", {groupId: gid, cardId: cardId||undefined});
          if(res && res.ok && res.value){
            var v = res.value;
            set({lastMsg: v.added ? t("book.applyDone",{n:String(v.added)}) : t("book.applyNone")});
            await refreshLibrary();
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      /** 文本类导出物（JSON / 世界书）：宿主返回 {filename,mime,content}，客户端只负责下载。 */
