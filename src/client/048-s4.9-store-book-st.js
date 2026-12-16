      // [S4.9] 共享书与 ST 远程 —— downloadTextExport / exportBook / refreshTargets / setSt* / stErrorText / 封面
      function downloadTextExport(res, fallbackName, mime){
        if(!(res && res.ok && res.value && typeof res.value.content === "string")) return false;
        var blob = new Blob([res.value.content], {type: res.value.mime || mime || "application/json"});
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
        a.download = res.value.filename || fallbackName;
        a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 800);
        return true;
      }
      /**
       * 导出共享世界书（0.13.0：转换在宿主 lib/compat/adapters 里，按钮按宿主注册的目标渲染）。
       * `targetId` 来自 `cc_listTargets`（ccv3 / sillytavern / 未来新平台）；文件名以宿主返回为准，
       * 只有宿主没给 filename 时才按目标类型回退（ST 用 `<书名>.json`，CCv3 用 `.lorebook.json`）。
       */
      function exportBook(targetId){
        // 0.14.2：跟随导出作用域 —— 库卡模式导出的是**那张卡所属分组**的共享书。
        var sc = exportScope();
        var gid = sc.gid;
        var b = sc.book && sc.book.book;
        if(!b || !gid) return;
        var name = String((b.data && b.data.name) || "").trim() || "shared-lorebook";
        var isSt = targetId === "sillytavern";
        rpc("cc_exportBook", { groupId: gid, target: targetId }).then(function(res){
          if(downloadTextExport(res, name + (isSt? ".json" : ".lorebook.json"), "application/json")){
            set({lastMsg: isSt? t("book.exportedSt",{name:name}) : t("book.exported",{name:name})});
          } else set({lastMsg: String((res && res.error && res.error.message) || "")});
        }).catch(function(e){ set({lastMsg:String(e && e.message || e)}); });
      }
      // 兼容旧调用点/测试：两个薄包装（真实目标列表来自宿主 cc_listTargets）
      function exportBookFile(){ return exportBook("ccv3"); }
      function exportBookStFile(){ return exportBook("sillytavern"); }
      /** 拉取宿主注册的导出目标（0.13.0）：共享书导出按钮按它渲染；失败时界面回退内置两枚。
       *  0.15.0：返回 Promise（远程导入要先等目标表拿到 remote 描述 / 默认地址）。 */
      function refreshTargets(){
        return rpc("cc_listTargets", {}).then(function(res){
          if(res && res.ok && res.value && Array.isArray(res.value.targets) && res.value.targets.length){
            set({targets: res.value.targets});
            return res.value.targets;
          }
          return null;
        }).catch(function(){ return null; });
      }
      function setBookMerge(v){ set({bookMerge: !!v}); }
      // ———————————————— 0.15.0 远程导入（SillyTavern） ————————————————
      // 为什么在宿主做：ST 默认 CORS 只放行 origin "null"、methods 仅 OPTIONS —— 浏览器跨域
      // POST 必被拦；宿主是 Node 进程，不受 CORS 约束，CSRF token/session cookie 也留在宿主。
      // 客户端只负责：地址/认证/策略、按 `cc_listTargets` 里带 `remote` 的目标渲染区块、
      // 调 `cc_stProbe` / `cc_stImport`，并把结果说人话。平台名/默认端口来自 adapter，不写死在这里。
      /** 声明了远程导入能力的目标（目前只有 ST；新平台有 remote 描述就自动出现）。 */
      function remoteTarget(){
        var list = state.targets || [];
        for(var i=0;i<list.length;i++){ if(list[i] && list[i].remote) return list[i]; }
        return null;
      }
      /** 当前 ST 地址：用户填过就用它，否则用 adapter 的 defaultBaseUrl。 */
      function stBaseUrl(){
        var own = String(state.stBaseUrl||"").trim();
        if(own) return own;
        var tg = remoteTarget();
        return (tg && tg.remote && tg.remote.defaultBaseUrl) ? String(tg.remote.defaultBaseUrl) : "";
      }
      function setStBaseUrl(v){ set({ stBaseUrl:String(v==null?"":v), stProbe:null }); saveSettings(); }
      function setStAutoProbe(v){ set({ stAutoProbe: !!v }); saveSettings(); }
      function setStWorldMode(v){ set({ stWorldMode: v==="overwrite" ? "overwrite" : "skip" }); saveSettings(); }
      function setStOverwriteCard(v){ set({ stOverwriteCard: !!v, stOverwriteAvatar:null, stCandidates:null }); saveSettings(); }
      /** 多张同名卡时选中一张（0.38.0）：显式指名要覆盖的那张，宿主才放行。 */
      function setStOverwriteAvatar(v){ set({ stOverwriteAvatar: String(v == null ? "" : v) || null }); }
      function setStUser(v){ set({ stUser:String(v==null?"":v) }); saveSettings(); }
      function setStPass(v){ set({ stPass:String(v==null?"":v) }); } // 密码只在本次会话内存，绝不落 localStorage
      function setStShowAuth(v){ set({ stShowAuth: !!v }); }
      function stErrorText(code){
        var c = String(code||"");
        if(c==="st-auth") return t("st.errAuth");
        if(c==="st-forbidden") return t("st.errForbidden");
        if(c==="st-csrf") return t("st.errCsrf");
        if(c==="st-book-failed") return t("st.errBookFailed");
        if(c==="st-bad-url") return t("st.errBadUrl");
        if(c==="st-bad-response") return t("st.errBadResponse");
        if(c==="st-import-failed") return t("st.errImportFailed");
        if(c==="too-large") return t("st.errTooLarge");
        if(c==="bad-cover") return t("st.errCover");
        if(c==="build-failed") return t("st.errBuild");
        if(c==="no-remote") return t("st.errNoRemote");
        // 未知错误码不要再冒充「未检测到 ST」——0.15.1 的封面失败就是这么被误报的。
        return t("st.errImportFailed");
      }
      /** 探测本机 ST 是否在线；60s 内同地址复用结果（打开弹层不重复打网络），force 才强制重探。 */
      async function probeSt(force){
        if(!state.targets || !state.targets.length){ try{ await refreshTargets(); }catch(e){} }
        var tg = remoteTarget();
        if(!tg) return false;
        var base = stBaseUrl();
        if(!base) return false;
        var prev = state.stProbe;
        if(!force && prev && prev.baseUrl === base && (Date.now() - (prev.at||0)) < 60000) return prev.status === "online";
        if(prev && prev.status === "probing") return false;
        set({ stProbe:{ status:"probing", baseUrl:base, version:null, worlds:null, error:null, at:Date.now() } });
        var res;
        try{
          res = await rpc("cc_stProbe", { baseUrl:base, target:tg.id,
            username: state.stUser || undefined, password: state.stPass || undefined });
        }catch(e){
          if(stBaseUrl() !== base) return false;              // 晚到响应：地址已经改了，丢弃
          set({ stProbe:{ status:"offline", baseUrl:base, version:null, worlds:null,
            error:{code:"st-offline", message:String(e&&e.message||e)}, at:Date.now() } });
          return false;
        }
        if(stBaseUrl() !== base) return false;
        var v = (res && res.ok && res.value) ? res.value : null;
        if(!v){
          set({ stProbe:{ status:"offline", baseUrl:base, version:null, worlds:null,
            error:{code:"st-bad-response", message:String((res&&res.error&&res.error.message)||"")}, at:Date.now() } });
          return false;
        }
        var status = v.online ? (v.auth === "basic-required" ? "auth" : (v.auth === "forbidden" ? "forbidden" : "online")) : "offline";
        set({ stProbe:{ status:status, baseUrl:base, version:v.version||null,
          worlds:(typeof v.worlds === "number" ? v.worlds : null), error:v.error||null, at:Date.now() } });
        return status === "online";
      }
      /**
       * 选一张底图作为 ST 卡的封面（可选）。
       * PNG 直通；JPG / WebP 等先用 canvas 转成 PNG（最长边 1024）—— ST 的卡 PNG 必须是
       * 真 PNG，直接把 JPG 字节塞进去会得到「缺少 PNG 签名」而失败（0.15.1 用户实机）。
       */
      function pickStCover(){
        try{
          var inp = document.createElement("input");
          inp.type = "file"; inp.accept = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
          inp.onchange = function(){
            var f = inp.files && inp.files[0];
            if(!f) return;
            if(f.size > 12 * 1024 * 1024){ set({ lastMsg: t("store.errImageTooLarge") }); return; }
            var png = /^image\/png$/i.test(String(f.type || "")) || /\.png$/i.test(String(f.name || ""));
            if(png){ readCoverAsPng(f); return; }
            var url = null;
            try{ url = URL.createObjectURL(f); }catch(e){ url = null; }
            if(!url){ set({ lastMsg: t("store.errReadImageFailed") }); return; }
            var img = new Image();
            img.onload = function(){
              try{
                var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                if(!w || !h) throw new Error("bad image");
                var max = 1024;
                var scale = Math.min(1, max / Math.max(w, h));
                var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
                var canvas = document.createElement("canvas");
                canvas.width = cw; canvas.height = ch;
                canvas.getContext("2d").drawImage(img, 0, 0, cw, ch);
                var dataUrl = String(canvas.toDataURL("image/png"));
                var b64 = dataUrl.indexOf(",") >= 0 ? dataUrl.slice(dataUrl.indexOf(",") + 1) : "";
                if(!b64) throw new Error("cover-convert-failed");
                set({ stImageB64: b64, stImageName: String(f.name || "") });
              }catch(e){ set({ lastMsg: t("st.errCover") }); }
              finally{ try{ URL.revokeObjectURL(url); }catch(e){} }
            };
            img.onerror = function(){
              try{ URL.revokeObjectURL(url); }catch(e){}
              set({ lastMsg: t("st.errCover") });
            };
            img.src = url;
          };
          inp.click();
        }catch(e){ set({ lastMsg: String(e && e.message || e) }); }
      }
      function readCoverAsPng(f){
        var reader = new FileReader();
        reader.onload = function(){
          try{ set({ stImageB64: arrayBufferToB64(reader.result), stImageName: String(f.name || "") }); }
          catch(e){ set({ lastMsg: String(e && e.message || e) }); }
        };
        reader.onerror = function(){ set({ lastMsg: t("store.errReadImageFailed") }); };
        reader.readAsArrayBuffer(f);
      }
      function clearStCover(){ set({ stImageB64:null, stImageName:null }); }
      /** 一键导入：把当前导出对象（库卡或草稿）连同作用域里的共享书推给本机 ST。 */
      async function importToSt(){
        if(state.stBusy) return false;
        var tg = remoteTarget();
        if(!tg){ set({ lastMsg: t("st.errOffline") }); return false; }
        var base = stBaseUrl();
        var tgt = state.exportTarget;
        var sc = exportScope();
        var args = { baseUrl: base, target: tg.id };
        if(sc.gid) args.groupId = sc.gid;
        var bound = exportWorldName();
        if(bound) args.stWorld = bound;
        if(tgt && tgt.id) args.cardId = tgt.id;
        else if(state.currentSessionId) args.sessionId = state.currentSessionId;
        if(state.stWorldMode === "overwrite") args.worldMode = "overwrite";
        if(state.stOverwriteCard) args.overwriteCard = true;
        // 多张同名时用户从候选里点过一张：显式指名，宿主的「拒绝自动选」才会放行（0.38.0）。
        if(state.stOverwriteCard && state.stOverwriteAvatar) args.overwriteAvatar = state.stOverwriteAvatar;
        if(state.stUser) args.username = state.stUser;
        if(state.stPass) args.password = state.stPass;
        if(state.stImageB64) args.imageB64 = state.stImageB64;
        set({ stBusy:"import", stResult:null, lastMsg:null });
        try{
          var res = await rpc("cc_stImport", args);
          if(res && res.ok && res.value){
            var v = res.value;
            var cardFile = String((v.card && v.card.fileName) || "");
            var worldName = String((v.world && v.world.name) || "—");
            // 0.27.1：同名卡。覆盖 → 明确说「已覆盖」；未覆盖 → 说清「另存成了哪个文件」，
            // 不然用户只会在 ST 里看到两张同名卡。
            // 覆盖成功时把「被替换掉的那张卡长什么样」说出来（0.38.0）：字段是全量替换，
            // ST 的 importFromPng 会重建整卡 —— 用户需要知道丢的是哪些东西。聊天记录在
            // chats/<stem>/ 下独立保留，writeCharacterData 不碰它。
            var rep = v.card && v.card.replaced;
            var importedMsg = (v.card && v.card.overwritten)
              ? t("st.importedOverwritten", { card: cardFile, world: worldName })
                + (rep ? t("st.replacedNote", { chars: String(rep.descriptionChars), n: String(rep.loreEntries) }) : "")
              : (v.card && v.card.existing)
                ? t("st.importedConflict", { card: cardFile, n: String((v.card.existing && v.card.existing.count) || 1), world: worldName })
                : t("st.imported", { card: cardFile, world: worldName });
            set({ stBusy:null, stResult:v, lastMsg: importedMsg });
            return true;
          }
          var err = (res && res.error) || {};
          var code = String((err.details && err.details.code) || err.code || "st-import-failed");
          var detail = String(err.message || "");
          // 多张同名卡（0.38.0）：宿主拒绝自动选，把候选带回界面让用户点一张再导。
          var cands = (err.details && Array.isArray(err.details.candidates)) ? err.details.candidates : null;
          if(code === "st-card-ambiguous" && cands && cands.length){
            set({ stBusy:null, stCandidates:cands, stResult:{ error:{ code:code, message:detail } },
              lastMsg: t("st.ambiguous", { n: String(cands.length) }) });
            return false;
          }
          set({ stBusy:null, stResult:{ error:{ code:code, message:detail } },
            lastMsg: stErrorText(code) + (detail ? "（" + detail + "）" : "") });
          // 认证/拒绝类错误直接把认证栏展开：用户少点一次
          if(code === "st-auth" || code === "st-forbidden" || code === "st-csrf") set({ stShowAuth:true });
          return false;
        }catch(e){
          set({ stBusy:null, lastMsg: stErrorText("st-offline") + "（" + String(e && e.message || e) + "）" });
          return false;
        }
      }
      async function createGroup(nameArg){
        // 0.8.1：不再依赖 window.prompt（内嵌 webview 会拦掉原生对话框 → 用户看到的是「点了没反应」）。
        // 0.39.1：新建分组只在分组管理弹层里进行 —— 动作栏的「＋ 组」与它的输入弹框已删除；
        // 新建后当前分组保持不变（正在看的关系视图不会被新组拽走）。
        var name = String(nameArg == null ? "" : nameArg).trim();
        if(!name) return false;
        set({relBusy:"new"});
        try{
          var res = await rpc("cc_createGroup", {name: name});
          if(res && res.ok && res.value){
            await refreshGroups();
            // 管理弹层的成功提示只放在弹层里（groupAdminMsg）；不再写全局 lastMsg ——
            // lastMsg 会在七个章节里各渲染一遍，弹层关掉后整页都是这条消息。
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminCreated",{name: String((res.value.group && res.value.group.name) || name)})});
            return true;
          }
          var cerr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:cerr, groupAdminMsg:cerr});
          return false;
        }catch(e){ var cex = String(e && e.message || e); set({relBusy:null, lastMsg:cex, groupAdminMsg:cex}); return false; }
      }
      /** 0.39.0：重命名分组（宿主端点 cc_renameGroup 早就有，客户端此前没有入口）。 */
      async function renameGroup(id, nameArg){
        var gid = String(id || "");
        var name = String(nameArg == null ? "" : nameArg).trim();
        if(!gid || !name) return false;
        set({relBusy:"rename:"+gid});
        try{
          var res = await rpc("cc_renameGroup", {id: gid, name: name});
          if(res && res.ok && res.value){
            await refreshGroups();
            // 当前关系视图显示的组名来自 cc_getGroup；正在看这个组时重新拉一次，标题才会跟着变。
            if(String(state.currentGroupId||"") === gid) await loadGroup(gid);
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminRenamed",{name: name})});
            return true;
          }
          var rerr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:rerr, groupAdminMsg:rerr});
          return false;
        }catch(e){ var rex = String(e && e.message || e); set({relBusy:null, lastMsg:rex, groupAdminMsg:rex}); return false; }
      }
      async function deleteGroup(id){
        // 删组的确认文案要**专用**（原来复用了「确定删除该角色？」）—— 而且必须提共享世界书：
        // 那是用户可能整理了很久的东西，删掉不可恢复（第二轮报告 4.1 的同一条信息完整性要求）。
        // 0.29.5：与删卡同一判定 —— 拿不到确认框就中止（以前是 confirm 不存在时直接删组）。
        if(!confirmDestructive("relations.confirmDeleteGroup", t)){
          var nmsg = t("store.unsavedNoConfirm");
          set({lastMsg:nmsg, groupAdminMsg:nmsg});
          return false;
        }
        var gid = String(id || "");
        if(!gid) return false;
        var gname = "";
        (state.groups||[]).forEach(function(g){ if(String(g.id) === gid) gname = String(g.name||""); });
        set({relBusy:"del"});
        try{
          var res = await rpc("cc_deleteGroup", {id: gid});
          if(res && res.ok){
            // 0.39.0：只在删的是当前分组时才清当前分组与关系/共享书 —— 删别的组不该把正在看的关系页清空。
            // 顺手清掉 book：共享书随组一起删了，留着上一份会让共享书页显示已删除组的书。
            if(String(state.currentGroupId||"") === gid) set({currentGroupId:"", relations:null, relIssues:null, relByCheck:null, book:null, bookBusy:null});
            await refreshGroups();
            await refreshLibrary();
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminDeleted",{name: gname || gid})});
            return true;
          }
          var derr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:derr, groupAdminMsg:derr});
          return false;
        }catch(e){ var dex = String(e && e.message || e); set({relBusy:null, lastMsg:dex, groupAdminMsg:dex}); return false; }
      }
      async function assignGroup(cardId, groupId){
        if(!cardId) return;
        set({libraryBusy:"group:"+cardId});
        try{
          var res = await rpc("cc_setCardGroup", {cardId: cardId, groupId: groupId || null});
          if(res && res.ok){
            await refreshLibrary();
            await refreshGroups();
            if(state.currentGroupId) await loadGroup(state.currentGroupId);
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      /** 改图谱：ops 与 cc_patch_relations 同构（addNode/updateNode/removeNode/addEdge/updateEdge/removeEdge）。 */
      async function patchRelations(ops){
        var gid = state.currentGroupId;
        if(!gid){ set({lastMsg:t("workshop.rel.pickGroup")}); return; }
        set({relBusy:"patch"});
        try{
          var args = { id: gid, ops: ops };
          var rev = state.relations && state.relations.group ? state.relations.group.rev : null;
          if(typeof rev === "number") args.expectedRev = rev;
          var res = await rpc("cc_patchGroup", args);
          if(res && res.ok && res.value){
            set({lastMsg: t("workshop.rel.saved", {rev: String(res.value.group.rev)})});
            await loadGroup(gid);
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      async function checkGroupNow(){
        var gid = state.currentGroupId;
        if(!gid){ set({lastMsg:t("workshop.rel.pickGroup")}); return; }
        set({relBusy:"check"});
        try{
          var res = await rpc("cc_groupCheck", {id: gid});
          if(res && res.ok && res.value){
            var issues = res.value.issues || [];
            // 0.10.0：清单存进 state 由下面分组渲染（不再把十来个问题挤成一行 lastMsg —— 加了跨卡一致性检查以后
            // 一行文本会长到没法读）；lastMsg 只留一句计数，兼容旧观感。
            set({relIssues: issues, relByCheck: res.value.byCheck || null,
              lastMsg: issues.length ? t("workshop.rel.checkResult", {n: String(issues.length)}) : t("workshop.rel.checkOk")});
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      /** 把图谱里「我对别人的看法」渲染进当前卡的 description（固定标记区，重复渲染是替换）。 */
      async function renderRelationsToCard(){
        // 渲染会改当前草稿的 description —— 锁定/预览期间不动（宿主也会拦，这里先不发请求）
        if(isReadOnly()) return;
        if(!state.currentLibraryId){ set({lastMsg:t("workshop.rel.needLoad")}); return; }
        set({relBusy:"render"});
        try{
          var sid = state.currentSessionId || null;
          var args = { cardId: state.currentLibraryId };
          if(state.currentGroupId) args.groupId = state.currentGroupId;
          if(sid) args.sessionId = sid;
          var res = await rpc("cc_renderRelations", forceArgs(args));
          if(res && res.ok && res.value){
            // 宿主改了草稿文件 → 重新拉一次，否则工坊里看到的还是旧 description
            var dres = await rpc("cc_getDraft", sid ? {sessionId: sid} : {});
            if(dres && dres.ok && dres.value && dres.value.draft) setDraftFromHost(dres.value.draft, dres.value.draftStatus || null);
            set({lastMsg: t("workshop.rel.rendered", {n: String(res.value.outgoing || 0)})});
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
