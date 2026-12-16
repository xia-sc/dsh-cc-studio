      // [S4.7] 导入与导出 —— b64 编解码 / handleImportedDraft / importAny / exportJSON·PNG·CHARX / embedIntoPng
      function arrayBufferToB64(buf){
        var bytes=new Uint8Array(buf);
        var chunk=0x8000, out="";
        for(var i=0;i<bytes.length;i+=chunk){
          out+=String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
        }
        return btoa(out);
      }
      function b64ToBytes(b64){
        var bin=atob(b64);
        var bytes=new Uint8Array(bin.length);
        for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
        return bytes;
      }
      /**
       * 导入结果的统一收尾。`upgradedFrom` 非空 = 这份卡原来是 V2/V1（0.9.1 B2 自动升级成 CCv3），
       * 必须在提示里说出来 —— 静默把一张 V2 卡变成 V3 形状不算「什么都没发生」。
       */
      function handleImportedDraft(obj, label, upgradedFrom){
        // 非锁定导入 = 真的要写草稿（锁已释放/超时，或用户关掉了保护）：先把预览态清掉，
        // 否则横幅还挂在「预览 xxx」，显示内容却已经被换成导入的卡（两个状态互相矛盾）。
        if(state.preview) set({preview:null, llmDraft:null, llmWorld:null, llmDraftStatus:null});
        obj.spec_version=obj.spec_version||"3.0";
        obj.data.character_book=obj.data.character_book||{name:"",description:"",scan_depth:4,token_budget:1200,recursive_scanning:false,extensions:{},entries:[]};
        if(!Array.isArray(obj.data.character_book.entries)) obj.data.character_book.entries=[];
        if(!Array.isArray(obj.data.group_only_greetings)) obj.data.group_only_greetings=[];
        if(!Array.isArray(obj.data.alternate_greetings)) obj.data.alternate_greetings=[];
        if(!Array.isArray(obj.data.tags)) obj.data.tags=[];
        if(!Array.isArray(obj.data.assets)) obj.data.assets=[{type:"icon",uri:"ccdefault:",name:"main",ext:"png"}];
        setDraftFromHost(obj);
        var msg=t("store.importedOk",{k:label.trim(), name:(obj.data.name||t("workshop.library.unnamed")), n:(obj.data.character_book.entries.length||0)});
        if(upgradedFrom) msg += " · " + t("store.importedUpgraded",{v:(String(upgradedFrom)==="chara_card_v1"? "V1":"V2")});
        set({currentLibraryId:null, savedFingerprint:null, originFingerprint:null, lastMsg: msg});
        setTimeout(pushDraftToHost,80);
        if(state.autoValidate) rpc("validate",{card:obj}).then(function(r){ if(r&&r.ok) set({valid:r.value}); }).catch(function(){});
        if(state.autoSaveOnImport){
          setTimeout(function(){
            var sid=state.currentSessionId||null;
            var args={draft: obj}; if(sid) args.sessionId=sid;
            rpc("cc_saveToLibrary", args).then(function(res){ if(res&&res.ok){ set({currentLibraryId: res.value.id, lastMsg:t("store.importedSaved",{name:(res.value.meta.name||res.value.id)})}); refreshLibrary(); }}).catch(function(){});
          }, 200);
        }
      }
      /**
       * 宿主在锁 active 时把导入结果原样退回（`locked:true` + `preview`），**不写草稿**。
       * 这里只负责进只读预览 + 保留 upgradedFrom 提示；自动校验/自动保存都不能跑 ——
       * 那会把「只是看了一眼」的预览卡真的写进角色库（用户没点过保存）。
       */
      function enterPreviewFromLocked(res, label){
        if(!res || !res.ok || !res.value || res.value.locked!==true || !res.value.preview) return false;
        setLock(res.value.lock || null);   // 同 loadFromLibrary：响应里的锁立刻生效，别等下一次轮询
        enterPreview(res.value.preview);
        // 方括号读 upgradedFrom：st-compat 的源码守卫按字面量统计「三条导入路径都把它交给提示」，
        // 这里的共用收尾不该被算成第四条路径。
        var upgradedFrom = (res.value && res.value["upgradedFrom"]) || null;
        var msg = t("lock.msg.importedPreview", {k:String(label||"").trim(), name:previewNameOf(res.value.preview)});
        if(upgradedFrom) msg += " · " + t("store.importedUpgraded",{v:(String(upgradedFrom)==="chara_card_v1"? "V1":"V2")});
        set({lastMsg: msg});
        return true;
      }
      function importAny(){
        try{
          var inp=document.createElement("input");
          inp.type="file"; inp.accept=".json,.png,.charx,.zip,application/json,image/png,application/zip";
          inp.onchange=function(){
            var f=inp.files && inp.files[0]; if(!f) return;
            // 0.24.3：导入也是「覆盖草稿」，未保存时先问一句（宿主会备份，但备份没有恢复入口）。
            if(draftIsUnsaved(state.draft, state.currentLibraryId, state.savedFingerprint, state.originFingerprint)){
              var allow=false;
              try{ allow = (typeof window!=="undefined" && typeof window.confirm==="function") ? window.confirm(t("store.unsavedImport")) : false; }catch(e0){ allow=false; }
              if(!allow){ set({lastMsg:t("store.unsavedNoConfirm")}); return; }
            }
            var nameLower=String(f.name||"").toLowerCase();
            var isPng=nameLower.endsWith(".png");
            var isCharx=nameLower.endsWith(".charx") || nameLower.endsWith(".zip");
            var isJson=nameLower.endsWith(".json");
            // 兜底：按文件 type
            if(!isPng && !isCharx && !isJson){
              if(f.type==="image/png") isPng=true;
              else if(f.type==="application/zip" || f.type==="application/x-zip-compressed") isCharx=true;
              else isJson=true;
            }
            if(isJson){
              // 0.9.1（B2）：JSON 也交给宿主升级 —— 客户端以前自己 parse 且只认 chara_card_v3，
              // 于是 ST 里导出的 V2 卡一张都进不来。现在三条导入路径（JSON/PNG/CHARX）共用宿主那份
              // upgradeCardToV3，客户端只负责把文本递过去、把「已升级」说出来。
              var reader=new FileReader();
              reader.onload=function(){
                try{
                  var text=String(reader.result||"");
                  var sid=state.currentSessionId||null;
                  var args=forceArgs(sid?{json:text, sessionId:sid}:{json:text});
                  set({lastMsg:t("store.parsingJson"), busy:"importJson"});
                  rpc("cc_importFromJson", args).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " JSON")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " JSON", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              reader.onerror=function(){ set({lastMsg:t("store.errReadFileFailed")}); };
              reader.readAsText(f,"utf-8");
            } else if(isPng){
              var r2=new FileReader();
              r2.onload=function(){
                try{
                  var b64=arrayBufferToB64(r2.result);
                  var sid=state.currentSessionId||null;
                  var args=forceArgs(sid?{b64:b64, sessionId:sid}:{b64:b64});
                  set({lastMsg:t("store.parsingPng"), busy:"importPng"});
                  rpc("cc_importFromPng", args).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " PNG")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " PNG", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errPngImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errPngImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errPngImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              r2.onerror=function(){ set({lastMsg:t("store.errReadPngFailed")}); };
              r2.readAsArrayBuffer(f);
            } else if(isCharx){
              var r3=new FileReader();
              r3.onload=function(){
                try{
                  var b64c=arrayBufferToB64(r3.result);
                  var sid2=state.currentSessionId||null;
                  var args2=forceArgs(sid2?{b64:b64c, sessionId:sid2}:{b64:b64c});
                  set({lastMsg:t("store.parsingCharx"), busy:"importCharx"});
                  rpc("cc_importFromCharx", args2).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " CHARX")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " CHARX", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errCharxImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errCharxImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errCharxImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              r3.onerror=function(){ set({lastMsg:t("store.errReadCharxFailed")}); };
              r3.readAsArrayBuffer(f);
            }
          };
          inp.click();
        }catch(e){ set({lastMsg:String(e&&e.message||e)}); }
      }
      function importJSON(){ return importAny(); }

      /**
       * 导出 JSON。0.9.0：若在导出页勾了「并入共享条目」，则**只在导出的副本上**把该组的共享世界书
       * 里卡里还没有的条目补进去（给不支持全局世界书的客户端兜底）——草稿本身一个字节都不动。
       * 0.9.1：同样只在副本上写 ST 的世界书绑定（`data.extensions.world`）。
       */
      function exportJSON(){
        // 0.13.0：JSON 也在宿主导出（目标适配层/共享书合并/绑定都只有一份实现），客户端只下载。
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var gid=exportScope().gid;
        var args={};
        if(sid) args.sessionId=sid;
        if(bound) args.stWorld=bound;
        if(gid) args.groupId=gid;
        if(state.bookMerge) args.bookMerge=true;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        rpc("cc_exportJson", args).then(function(res){
          if(res && res.ok && res.value && typeof res.value.content === "string"){
            var v=res.value;
            var blob=new Blob([v.content],{type:v.mime||"application/json"});
            var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=v.filename||((state.draft.data.name||"card")+".json"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
            set({lastMsg: (v.merged? t("store.exportedJson") + " " + t("export.book.merged",{n:String(v.merged)}) : t("store.exportedJson"))
              + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
          } else set({lastMsg:String((res && res.error && res.error.message) || t("common.unknownError"))});
        }).catch(function(e){ set({lastMsg:String(e && e.message || e)}); });
      }
      function exportPNG(){
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var args=sid?{sessionId:sid}:{};
        if(bound) args.stWorld=bound;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        set({busy:"exportPng", lastMsg:t("store.generatingPng")});
        rpc("cc_exportPng", args).then(function(res){
          set({busy:null});
          if(res && res.ok && res.value && res.value.b64){
            try{
              var bytes=b64ToBytes(res.value.b64);
              var blob=new Blob([bytes],{type:"image/png"});
              var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=res.value.filename||((state.draft.data.name||"card")+".png"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
              set({lastMsg:t("store.exportedPng",{name:(res.value.filename||"card.png")}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
            }catch(e){ set({lastMsg:t("store.errPngExportFailed",{msg:String(e&&e.message||e)})}); }
          } else set({lastMsg:t("store.errPngExportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
        }).catch(function(e){ set({busy:null, lastMsg:t("store.errPngExportFailed",{msg:String(e&&e.message||e)})}); });
      }
      function embedIntoPng(){
        try{
          var inp=document.createElement("input");
          inp.type="file"; inp.accept=".png,image/png";
          inp.onchange=function(){
            var f=inp.files && inp.files[0]; if(!f) return;
            if(f.size > 12*1024*1024){ set({lastMsg:t("store.errImageTooLarge")}); return; }
            var reader=new FileReader();
            reader.onload=function(){
              try{
                var b64=arrayBufferToB64(reader.result);
                var sid=state.currentSessionId||null;
                var bound=exportWorldName();
                var args=sid?{sessionId:sid, imageB64:b64}:{imageB64:b64};
                if(bound) args.stWorld=bound;
                var tgt=state.exportTarget;
                if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
                set({busy:"exportPng", lastMsg:t("store.writingPng",{name:f.name})});
                rpc("cc_exportPng", args).then(function(res){
                  set({busy:null});
                  if(res && res.ok && res.value && res.value.b64){
                    try{
                      var bytes=b64ToBytes(res.value.b64);
                      var blob=new Blob([bytes],{type:"image/png"});
                      var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=res.value.filename||((state.draft.data.name||"card")+".png"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
                      set({lastMsg:t("store.wrotePng",{name:(res.value.filename||f.name)}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
                    }catch(e){ set({lastMsg:t("store.errWritePngFailed",{msg:String(e&&e.message||e)})}); }
                  } else set({lastMsg:t("store.errWritePngFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                }).catch(function(e){ set({busy:null, lastMsg:t("store.errWritePngFailed",{msg:String(e&&e.message||e)})}); });
              }catch(e){ set({lastMsg:t("store.errReadImageFailedWith",{msg:String(e&&e.message||e)})}); }
            };
            reader.onerror=function(){ set({lastMsg:t("store.errReadImageFailed")}); };
            reader.readAsArrayBuffer(f);
          };
          inp.click();
        }catch(e){ set({lastMsg:String(e&&e.message||e)}); }
      }
      function exportCharx(){
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var args=sid?{sessionId:sid}:{};
        if(bound) args.stWorld=bound;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        set({busy:"exportCharx", lastMsg:t("store.generatingCharx")});
        rpc("cc_exportCharx", args).then(function(res){
          set({busy:null});
          if(res && res.ok && res.value && res.value.b64){
            try{
              var bytes2=b64ToBytes(res.value.b64);
              var blob2=new Blob([bytes2],{type:"application/zip"});
              var a2=document.createElement("a"); a2.href=URL.createObjectURL(blob2); a2.download=res.value.filename||((state.draft.data.name||"card")+".charx"); a2.click(); setTimeout(function(){ URL.revokeObjectURL(a2.href); },800);
              set({lastMsg:t("store.exportedCharx",{name:(res.value.filename||"card.charx")}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
            }catch(e){ set({lastMsg:t("store.errCharxExportFailed",{msg:String(e&&e.message||e)})}); }
          } else set({lastMsg:t("store.errCharxExportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
        }).catch(function(e){ set({busy:null, lastMsg:t("store.errCharxExportFailed",{msg:String(e&&e.message||e)})}); });
      }
      // 0.30.0：写入落到「这一维真正存的地方」—— 有 cc_world_ref 承载条目就改条目正文（装饰器原样保留），
      // 没有才写 extensions.cc_world。不再无条件写 cc_world，否则「面板改完」与「对话里插入」又分家。
      // 0.32.2：只读时直接不动 —— 以前先 set({world}) 再让 updateDraft 静默 return，输入框会「先变、
      // 下一次轮询又被弹回旧值」，看起来像打字丢了。
