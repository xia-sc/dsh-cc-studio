      // [S4.2] 导航与面板 —— setCur / openExport·closeExport / exportScope / setPanel · setSideExpanded
      function setCur(i){ set({cur:i}); }
      // 0.14.0：导出是「一次动作」，不是「一个页面」——弹层开关放 store，入口/测试/热更新残留都能统一控制。
      // 0.14.1：`exportTarget` = 「这次导出哪张卡」：null = 当前工坊草稿；`{id,name,card}` = 角色库里那张已存卡
      // （点哪张导哪张，不要求先载入）。导出动作把 `id` 作为 `cardId` 传给宿主，由宿主按 id 读盘。
      /**
       * 打开导出弹层（0.14.2）：`target.groupId` 若指向**另一个分组**，顺带把那个组的共享书取回来
       * （`exportBook`）—— 弹层里的共享书块/导出动作都按这张卡自己的分组走，而不是工坊当前分组。
       */
      function openExport(target){
        var tgt = target || null;
        var cur = String(state.currentGroupId || "");
        var gid = tgt ? String(tgt.groupId || "") : "";
        var needOther = !!gid && gid !== "__none" && gid !== cur;
        set({ exportOpen:true, exportTarget:tgt, exportBook:null, exportBookBusy: needOther });
        // 0.15.0：打开弹层时顺手探测本机 ST（失败静默，60s 内复用结果；按钮旁边有「重新检测」）
        if(state.stAutoProbe) probeSt(false);
        if(!needOther) return;
        var wantId = tgt && tgt.id;
        rpc("cc_getBook", { groupId: gid }).then(function(res){
          // 晚到的响应（用户已经关掉弹层 / 换了目标）直接丢弃，不能让旧书覆盖新目标
          if(!(state.exportTarget && String(state.exportTarget.id) === String(wantId))) return;
          var bk = (res && res.ok && res.value) ? res.value : null;
          set({ exportBookBusy:false, exportBook: bk && bk.exists ? bk : { exists:false } });
        }).catch(function(){
          if(state.exportTarget && String(state.exportTarget.id) === String(wantId)){
            set({ exportBookBusy:false, exportBook:{ exists:false } });
          }
        });
      }
      function closeExport(){ set({exportOpen:false, exportTarget:null, exportBook:null, exportBookBusy:false}); }
      /** 当前导出作用域：目标组 id 与对应的共享书（库卡模式可能来自另一个分组）。 */
      function exportScope(){
        var tgt = state.exportTarget;
        var cur = String(state.currentGroupId || "");
        if(tgt){
          var gid = String(tgt.groupId || "");
          if(!gid || gid === "__none") return { gid:"", book:null, other:false };
          if(gid === cur) return { gid:gid, book:state.book, other:false };
          return { gid:gid, book:state.exportBook, other:true };
        }
        return { gid:cur, book:state.book, other:false };
      }
      /** 导出副本要写进 `data.extensions.world` 的世界书名 —— 跟随导出作用域（库卡可能是别的组的书）。 */
      function exportWorldName(){
        var sc = exportScope();
        var bk = sc.book;
        if(!bk || !bk.exists) return "";
        return String((bk.book && bk.book.data && bk.book.data.name) || "").trim();
      }
      /** 目标组名（弹层里显示「按该卡所属分组读取」）；找不到时退回 id。 */
      function exportGroupName(gid){
        var list = state.groups || [];
        for(var i=0;i<list.length;i++){ if(String(list[i].id) === String(gid)) return String(list[i].name || gid); }
        return String(gid || "");
      }
      /** 0.14.1：点卡片「导出」= 只读地取回这张库卡并打开导出弹层（不碰草稿槽、不要求先载入）。 */
      function exportLibraryCard(entry){
        var id = String((entry && entry.id) || "");
        if(!id) return Promise.resolve(false);
        return rpc("cc_getLibraryEntry", { id: id }).then(function(res){
          if(res && res.ok && res.value && res.value.draft){
            var name = String((res.value.meta && res.value.meta.name) || (entry && entry.name) || "");
            openExport({ id: id, name: name, card: res.value.draft, groupId: String((res.value.meta && res.value.meta.groupId) || "") });
            return true;
          }
          set({lastMsg:String((res && res.error && res.error.message) || t("common.unknownError"))});
          return false;
        }).catch(function(e){ set({lastMsg:String(e && e.message || e)}); return false; });
      }
      function setPanel(o){ set({panelOpen: !!o}); if(o && typeof refreshBuildInfo==="function"){ try{ refreshBuildInfo(); }catch(e){} } }
      function setSideExpanded(v){ set({sideExpanded: !!v}); }
      // 原 trigger()/triggered 已删除：trigger() 无任何调用点；而 triggered 的唯一写入者是 setIsCcMode，
      // 写值恒等于 isCcMode，因此渲染条件里的 !s.triggered 是冗余项（删除前后行为完全一致）。
      //
      // —— 0.12.3：CC 模式状态的两个写入口（**只有这两个**，组件层不许直接写 isCcMode）——
      // ① applyCcVerdict：会话域实例（Capsule，拿得到会话 id）用。结论必须归属于**当前会话**，
      //    否则丢弃 —— 切会话期间晚到的 cc_isCcMode 响应会把上一个会话的结论写到新会话上。
      // ② applyChromeCc：根域实例（Workshop，shell.overlay 拿不到会话 id）用。只允许在
      //    「没有会话上下文」时表达结论（新会话页的预设芯片），**绝不覆盖会话域的结论** ——
      //    这就是 issue #5「根域每秒 evaluate 把会话域判定清掉 → 胶囊一闪一闪」的结构性修法：
      //    以前靠调用点的 canConclude 变量绕，现在根域根本没有改会话域结论的能力。
