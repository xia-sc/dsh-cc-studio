      // [S4.10] 卡库与草稿轮询 —— toggleLibraryCollapsed / refreshDraft / setCurrentLibraryId / clearDraft / retryHost
      function toggleLibraryCollapsed(){ set({libraryCollapsed: !state.libraryCollapsed}); }
      async function refreshLibrary(){
        set({libraryBusy:"refresh"});
        try{
          var res=await rpc("cc_listLibrary", {});
          if(res && res.ok && res.value && Array.isArray(res.value.entries)) set({library: res.value.entries, libraryLoaded:true});
          // 读不到 ≠ 空库：失败时**保留**上一份列表并标 libraryLoaded=false，左栏会显示「读不到角色库」
          // 而不是「还没有已存角色」——后者会让用户以为自己把卡删光了（0.27.3 的教训）。
          else set({libraryLoaded:false});
        }catch(e){ set({libraryLoaded:false, lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      // 0.25.0：手动刷新草稿。
      // 用户反馈：LLM 写完后工坊里还是历史版本（心跳被关掉 / 这一轮轮询被节流或丢响应时都会这样）。
      // 这里强制按当前会话再拉一次（跳过 500ms 节流），并把结果说出来。
      function setDraftPuller(fn){ draftPuller = fn; }
      /**
       * 0.27.3：「重试连接」。清掉失败横幅，重新拉一次草稿 + 角色库 —— 用户升级/重启 dsh 后
       * 不用整页刷新就能继续干活；仍然失败的话横幅会立刻再出现（不装作成功）。
       */
      function retryHost(){
        ccLog("info", "host.retry", {});
        set({ rpcError:null, lastMsg: t("host.retrying") });
        var sid = state.currentSessionId || null;
        if(sid && draftPuller){ try{ draftPuller(sid); }catch(e){} }
        refreshLibrary();
      }
      function refreshDraft(){
        var sid = state.currentSessionId || null;
        if(!sid){ set({lastMsg:t("store.refreshNoSession")}); return Promise.resolve(); }
        if(!draftPuller){ set({lastMsg:t("store.refreshFailed")}); return Promise.resolve(); }
        set({busy:"refreshDraft"});
        var p = null;
        try{ p = draftPuller(sid); }catch(e){}
        return Promise.resolve(p).then(function(){
          var msg = state.preview ? t("store.refreshedPreview") : t("store.refreshed");
          set({busy:null, lastMsg: msg});
        }).catch(function(){
          set({busy:null, lastMsg:t("store.refreshFailed")});
        });
      }
      async function saveCurrentToLibrary(){
        // 0.29.5（审计 P1）：只读时不许把 LLM 写了一半的草稿存进库 —— CC 模式里模型每写一次
        // 草稿就上锁 30 分钟，此时「保存当前」会把半成品落库、并把 currentLibraryId 指过去
        // （之后 cc_validate 自动落库会覆盖同一张）。AGENTS 的硬规则是「写入口先过 isReadOnly()」。
        if(isReadOnly()){ set({lastMsg:t("store.readOnlySave")}); return; }
        if(!state.draft || !state.draft.data || !state.draft.data.name || !String(state.draft.data.name).trim()){
          set({lastMsg:t("store.needName")});
          return;
        }
        set({libraryBusy:"save"});
        try{
          var sid=state.currentSessionId || null;
          var isUpdate = !!state.currentLibraryId;
          var args = {draft: state.draft};
          if(sid) args.sessionId=sid;
          if(isUpdate) args.id=state.currentLibraryId;
          var res=await rpc("cc_saveToLibrary", args);
          if(res && res.ok){
            ccLog("info", "library.save", { id: id8(res.value.id), action: String(res.value.action || ""), update: isUpdate });
            set({lastMsg:t(isUpdate?"store.updated":"store.savedToSidebar",{name:(res.value.meta.name||res.value.id)}), currentLibraryId: res.value.id, savedFingerprint: draftFingerprint(state.draft), originFingerprint: null});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errSaveFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      // 0.23.0：删除 saveAsNewToLibrary（「另存为新」）—— 它与「保存当前」共用 cc_saveToLibrary，
      // 唯一区别是少传 id；入口一删，这条旁路就没有调用者了（留着等于「同一次保存有两套行为」）。
      /**
       * 只改「当前草稿的来源 id」（不写宿主）。pullDraft 在 apply() 的作用域里跑，
       * 那里没有 createStore 内部的 `set` —— 旧代码直接调 `set({currentLibraryId: originId})`
       * 会在 originId 非空时抛 ReferenceError，被尾部的 .catch 吞掉，于是**来源 sidecar 永远恢复不了**，
       * 同一次响应里的 setDraftFromHost 也跟着不执行（0.11.0 集成时发现并修）。
       */
      function setCurrentLibraryId(id){
        var v = (typeof id === "string" && id) ? id : null;
        if(v === state.currentLibraryId) return;
        set({ currentLibraryId: v });
      }
      function clearCurrentLibraryId(){
        set({currentLibraryId:null, lastMsg:t("store.switchedNew")});
        // 同步清掉宿主侧的来源 id（sidecar）：否则下次保存又会按旧来源「更新」那一张
        try{ rpc("cc_setOrigin", forceArgs({ sessionId: state.currentSessionId||null, id: null })); }catch(e){}
      }
      // 清空当前角色卡：整份草稿换回空卡（makeDraft），并解除「跟已存角色的关联」——
      // 否则清空后点「保存当前」会把库里那张卡覆盖成空卡（要删卡请用右侧列表的删除）。
      // 落盘与其它写入走同一条路（pushDraftToHost）：刷新页面、模型侧读到的都是空卡。
      // 二次确认由调用方负责（工坊底部那枚按钮），这里只管状态本身。
      function clearDraft(force){
        // 清空是破坏性动作：锁定/预览期间清空 = 抹掉 LLM 正在写的内容，直接拒绝（按钮侧也已禁用）。
        // force = 调用方已确认过（删除库卡）：必须清，否则盘上草稿还在、轮询又把它画回来。
        if(isReadOnly() && !force) return;
        var up = {
          draft: makeDraft(),
          world: { timeline:"", factions:"", geo:"", power:"", daily:"" },
          valid: {valid:true, errors:[], warnings:[]},
          validationReport: null,
          editingWorld:null, editingWorldRevert:null, editingText:null,
          currentLibraryId:null,
          savedFingerprint:null,
          originFingerprint:null,
          lastMsg: t("store.cleared")
        };
        // 强制清空（删除库卡）时把只读预览也一起撤掉：预览横幅属于「刚才看的那张卡」，
        // 卡都删了还挂着横幅，用户会以为界面卡住了。
        if(force){
          up.preview = null;
          up.llmDraft = null;
          up.llmWorld = null;
          up.llmDraftStatus = null;
          up.lock = null;
        }
        set(up);
        ccLog("info", "draft.clear", { force: !!force });
        // 清空 = 与已存卡脱钩：宿主侧的来源 id（sidecar）也要清，否则下次保存会「更新」原来那张卡（把它覆盖成空卡）
        try{ rpc("cc_setOrigin", forceArgs({ sessionId: state.currentSessionId||null, id: null }, !!force)); }catch(e){}
        setTimeout(function(){ pushDraftToHost(!!force); }, 80);
      }
      // 0.24.3：切角色 / 导入前拦一下未保存的草稿 —— 用户反馈「模型写完没落盘，切卡就没了」。
      // 宿主有备份（cc-drafts/backups，保留 20 份）但没有恢复入口，等于丢；所以先给「先保存」的机会，
      // 再问「确定直接覆盖吗」，拿不到确认框就中止（绝不动数据）。
      async function confirmBeforeDiscardDraft(){
        if(!draftIsUnsaved(state.draft, state.currentLibraryId, state.savedFingerprint, state.originFingerprint)) return true;
        // 锁 active 时宿主只把载入结果当「只读预览」，不写草稿 —— 没有可覆盖的东西，不必打扰。
        if(isLockActive()) return true;
        var canConfirm = false;
        try{ canConfirm = typeof window!=="undefined" && typeof window.confirm==="function"; }catch(e){}
        if(!canConfirm){ set({lastMsg:t("store.unsavedNoConfirm")}); return false; }
        if(window.confirm(t("store.unsavedBeforeLoad"))){
          await saveCurrentToLibrary();
          return true;
        }
        return window.confirm(t("store.unsavedConfirmOverwrite"));
      }
      async function loadFromLibrary(id){
        if(!id) return;
        if(!(await confirmBeforeDiscardDraft())) return;
        set({libraryBusy:"load:"+id});
        try{
          var sid=state.currentSessionId||null;
          var args = forceArgs(sid ? {id:id, sessionId:sid} : {id:id});
          var res=await rpc("cc_loadFromLibrary", args);
          // 锁 active（且用户没关保护）：宿主**不写草稿**，只回「假如载入会变成什么」。
          // 这时进只读预览 —— 绝不能 setDraftFromHost 成当前草稿，那等于替 LLM 覆盖它的创作。
          if(res && res.ok && res.value && res.value.locked===true && res.value.preview){
            // 响应里带的锁要同步进 store：预览期间轮询可能还没跑到，退出预览后必须立刻保持只读，
            // 不能留下「退出预览后到下一次 4s 轮询之间可以编辑」的裂缝（那时宿主仍会拦，但体验是白打一次字）。
            setLock(res.value.lock || null);
            enterPreview(Object.assign({id:id}, res.value.preview));
            set({lastMsg: t("lock.msg.loadedPreview",{name: previewNameOf(res.value.preview)})});
          } else if(res && res.ok && res.value && res.value.draft){
            // 正常载入（无锁 / 锁已超时 / 设置里关掉了保护）：先退出预览，再按旧逻辑整份替换草稿。
            if(state.preview) exitPreview();
            setDraftFromHost(res.value.draft);
            set({currentLibraryId: id, savedFingerprint: draftFingerprint(res.value.draft), originFingerprint: null});
            // 0.9.0：载入一张卡就**跟着切到它所属的分组**。实机反馈：右边载入了陆昭，中间「人物关系」
            // 却还停在江晚那个「测试」组，必须再点一次那个组的「关系」按钮才会切过去 —— 非常费解。
            // 关系视图与共享世界书都是**按组**看的，所以「换卡」必须带着组一起换（没有组就清空）。
            ccLog("info", "library.load", { id: id8(id), entries: (res.value.draft.data.character_book && res.value.draft.data.character_book.entries || []).length });
            setCurrentGroupId((res.value.meta && res.value.meta.groupId) ? String(res.value.meta.groupId) : "");
            set({lastMsg:t("store.loadedCard",{name:(res.value.meta.name||id), n:(res.value.draft.data.character_book.entries.length||0), id:id.slice(0,8)})});
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errLoadFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
async function deleteFromLibrary(id){
if(!id) return;
// 0.29.5：拿不到确认框一律中止（见 confirmDestructive 的注释）—— 删卡不可恢复，
// 而且下面还会 clearDraft(true) 把草稿一起清掉，绝不能「确认块被跳过就照删」。
if(!confirmDestructive("store.confirmDelete", t)){ set({lastMsg:t("store.unsavedNoConfirm")}); return; }
        set({libraryBusy:"delete:"+id});
        try{
          // 0.42.2：必须把当前会话 id 带给宿主 —— 否则 HTTP 侧 currentInitiator 为空、宿主回退
          // default 槽，`originCleared` 对真实会话槽恒为 false；刷新后 currentLibraryId 还没恢复时
          // 就错过「删的是当前卡」这个判断（注释下面依赖它，却从来没把 id 传过去）。
          var res=await rpc("cc_deleteFromLibrary", {id:id, sessionId: state.currentSessionId||null});
          if(res && res.ok){
            var wasCurrent = state.currentLibraryId===id;
            // 宿主按草稿 sidecar 判「删的是不是草稿的来源卡」：内存里的 currentLibraryId 可能还没跟宿主
            // 对齐（刷新页面后、只读预览期间它是 null），两个条件取或，别只信内存那一个。
            var wasOrigin = !!(res.value && res.value.originCleared);
            if(wasCurrent || wasOrigin){
              set({currentLibraryId:null, savedFingerprint:null, originFingerprint:null});
              // 0.25.1：删除的是**当前载入**的卡 → 草稿也清空。
              // 否则工坊中间还挂着已删除的卡：切卡会被「未保存」拦（草稿有内容、来源 id 已清），
              // 而 currentLibraryId 已清 → 动作栏「删除」disabled → 最后一张卡永远删不掉（用户反馈的死锁）。
              //
              // 0.27.2：改成**无条件强制清**（clearDraft(true)，无视创作锁）。0.25.1 写的是「只读时只提示」，
              // 而 CC 模式里模型每写一次草稿就自动上锁（30 分钟 TTL），于是删除时几乎总是只读 →
              // 草稿清不掉、删除按钮又已 disabled，用户看到的就是「卡删了，中间那张还在，怎么都删不净」。
              // 点删除前已经二次确认过，用户意图明确；宿主 backupDraftSync 还留着覆盖前备份，可接受。
              clearDraft(true);
            }
            ccLog("info", "library.delete", { id: id8(id), remaining: (res.value && res.value.remaining) || 0, originCleared: !!wasOrigin, wasCurrent: wasCurrent });
            set({lastMsg:t("store.deleted")});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errDeleteFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      async function renameCurrentInLibrary(newName){
        if(!state.currentLibraryId){ set({lastMsg:t("store.needLoadFirst")}); return; }
        // 0.23.0：名字由顶部「重命名」弹框传进来（与 0.8.1 的分组输入同一个理由 ——
        // 内嵌 webview 会拦掉 window.prompt，点了像「没反应」）。空名字在弹框里已被禁用，这里再兜一层。
        var n=String(newName||"").trim();
        if(!n) return;
        set({libraryBusy:"rename:"+state.currentLibraryId});
        try{
          var res=await rpc("cc_renameInLibrary", {id: state.currentLibraryId, name: n});
          if(res && res.ok){
            set({lastMsg:t("store.renamed",{name:n})});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errRenameFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      // 0.4.1：这里原本还有一个 exportLibraryEntry —— 直接下载某张已存角色的 JSON。
      // 三个导出入口归一之后，卡片上的「导出」改成切到导出页，导出动作只剩导出页那一套实现，
      // 这条旁路就没有调用者了（留着它等于「同一次导出有两套行为」），故删除。
      return { getSnapshot:getSnapshot, subscribe:subscribe, setCur:setCur, setPanel:setPanel, setSideExpanded:setSideExpanded, setIsCcMode:setIsCcMode, applyCcVerdict:applyCcVerdict, applyChromeCc:applyChromeCc, setDraftFromHost:setDraftFromHost, setSessionId:setSessionId, setSlotWarn:setSlotWarn, setAlternateSlots:setAlternateSlots, setLock:setLock, setLlmDraft:setLlmDraft, enterPreview:enterPreview, exitPreview:exitPreview, isLockActive:isLockActive, isReadOnly:isReadOnly, setDraftLock:setDraftLock, migrateSlot:migrateSlot, checkIsCcMode:checkIsCcMode, setPollEnabled:setPollEnabled, setPollInterval:setPollInterval, setAutoValidate:setAutoValidate, setAutoSaveOnImport:setAutoSaveOnImport, updateDraft:updateDraft, validate:validate, reportKey:reportKey, promptModel:promptModel, exportJSON:exportJSON, exportPNG:exportPNG, embedIntoPng:embedIntoPng, exportCharx:exportCharx, importJSON:importJSON, importAny:importAny, setWorldPatch:setWorldPatch, setEditingWorld:setEditingWorld, cancelEditingWorld:cancelEditingWorld, setEditingText:setEditingText, clearEditingText:clearEditingText, cancelEditingText:cancelEditingText, updateEditingText:updateEditingText, addEntry:addEntry, setLibraryQuery:setLibraryQuery, toggleLibraryCollapsed:toggleLibraryCollapsed, refreshLibrary:refreshLibrary, saveCurrentToLibrary:saveCurrentToLibrary, refreshDraft:refreshDraft, setDraftPuller:setDraftPuller, retryHost:retryHost, setLogLevel:setLogLevel, refreshLogInfo:refreshLogInfo, exportLogs:exportLogs, flushLogsToHost:flushLogsToHost, setOriginFingerprint:setOriginFingerprint, clearCurrentLibraryId:clearCurrentLibraryId, setCurrentLibraryId:setCurrentLibraryId, clearDraft:clearDraft, loadFromLibrary:loadFromLibrary, deleteFromLibrary:deleteFromLibrary, renameCurrentInLibrary:renameCurrentInLibrary, setCurrentGroupId:setCurrentGroupId, refreshGroups:refreshGroups, createGroup:createGroup, renameGroup:renameGroup, openGroupAdmin:openGroupAdmin, closeGroupAdmin:closeGroupAdmin, loadGroup:loadGroup, assignGroup:assignGroup, deleteGroup:deleteGroup, patchRelations:patchRelations, checkGroupNow:checkGroupNow, renderRelationsToCard:renderRelationsToCard, openRelations:openRelations, openRelationsFor:openRelationsFor, loadBook:loadBook, patchBook:patchBook, promoteBook:promoteBook, applyBook:applyBook, refreshTargets:refreshTargets, exportBook:exportBook, openExport:openExport, closeExport:closeExport, exportLibraryCard:exportLibraryCard, exportScope:exportScope, exportGroupName:exportGroupName, exportBookFile:exportBookFile, exportBookStFile:exportBookStFile, setBookMerge:setBookMerge, remoteTarget:remoteTarget, stBaseUrl:stBaseUrl, setStBaseUrl:setStBaseUrl, setStAutoProbe:setStAutoProbe, setStWorldMode:setStWorldMode, setStOverwriteCard:setStOverwriteCard, setStOverwriteAvatar:setStOverwriteAvatar, setStUser:setStUser, setStPass:setStPass, setStShowAuth:setStShowAuth, probeSt:probeSt, importToSt:importToSt, pickStCover:pickStCover, clearStCover:clearStCover };
    }
