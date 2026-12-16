      // [S4.4] 锁 · 只读 · 五维 · 预览 —— setLock / isReadOnly / stripDecorators / worldOfData / setWorldDim / setLlmDraft / enterPreview
      function setLock(lock){
        var next = (lock && typeof lock==="object") ? lock : null;
        try{ if(JSON.stringify(next)===JSON.stringify(state.lock||null)) return; }catch(e){}
        set({lock:next});
      }
      /** LLM 是否正持有这把会话槽的创作锁（且用户没关保护）。stale = 超过 TTL 未写入 → 视为可编辑。 */
      function isLockActive(){
        return !!state.draftLock && !!state.lock && state.lock.owner==="llm" && !state.lock.stale;
      }
      /** 只读 = LLM 锁生效 或 正在只读预览。所有会动草稿的 store 动作都先问这一句。 */
      function isReadOnly(){
        return isLockActive() || !!state.preview;
      }
      /* —— 五维单一存储（0.30.0）——
         下面四个函数与 lib/group-layer.js 的 leadingDecorators / worldEntryOf / worldOfData / setWorldDim
         **同构**（同样的输入必须得到同样的输出）：手写 bundle 不能 import 本仓模块（AGENTS §2），
         所以只能各留一份，由 tests/world-single-source.test.mjs 做行为对照。改动任意一侧都要同步。
         为什么要改：五维（extensions.cc_world）与 autoLorebook 生成的条目是两份逐字重复的数据，
         谁都能写，于是「工坊里改了、对话里没变」反复出现（Issue #7）。现在**读**统一成「有承载
         条目就取条目正文，没有才回退 cc_world」；**写**也落到同一处，界面不再直接改 cc_world。 */
      var CC_WORLD_DIMS = ["timeline","factions","geo","power","daily"];
      function stripDecorators(content){
        var lines = String(content == null ? "" : content).split("\n");
        var i = 0;
        while(i < lines.length && String(lines[i]).slice(0, 2) === "@@") i++;
        while(i < lines.length && !String(lines[i]).trim()) i++;
        return lines.slice(i).join("\n");
      }
      function leadingDecorators(content){
        var lines = String(content == null ? "" : content).split("\n");
        var i = 0;
        while(i < lines.length && String(lines[i]).slice(0, 2) === "@@") i++;
        return lines.slice(0, i).map(function(s){ return String(s).trim(); });
      }
      function worldEntryOf(d, dim){
        var entries = (d && d.character_book && d.character_book.entries && d.character_book.entries.length) ? d.character_book.entries : [];
        for(var i = 0; i < entries.length; i++){
          var x = entries[i];
          if(x && x.extensions && x.extensions.cc_world_ref === dim) return x;
        }
        return null;
      }
      function worldOfData(d){
        var ext = (d && d.extensions && typeof d.extensions.cc_world === "object" && d.extensions.cc_world) || {};
        var out = {};
        CC_WORLD_DIMS.forEach(function(dim){
          var e = worldEntryOf(d, dim);
          var fromEntry = e ? stripDecorators(e.content) : "";
          out[dim] = fromEntry ? fromEntry : (typeof ext[dim] === "string" ? ext[dim] : "");
        });
        return out;
      }
      function setWorldDim(d, dim, text){
        var s = String(text == null ? "" : text);
        var e = worldEntryOf(d, dim);
        if(e){
          var decor = leadingDecorators(e.content);
          var next = decor.length ? decor.join("\n") + "\n" + s : s;
          var changed = String(e.content == null ? "" : e.content) !== next;
          e.content = next;
          var ext = (d.extensions && typeof d.extensions.cc_world === "object") ? d.extensions.cc_world : null;
          if(ext && ext[dim] !== undefined && String(ext[dim] || "") !== s) ext[dim] = s;
          return { changed: changed, target: "entry" };
        }
        d.extensions = d.extensions || {};
        var w = (d.extensions.cc_world && typeof d.extensions.cc_world === "object") ? d.extensions.cc_world : {};
        var ch = String(w[dim] || "") !== s;
        w[dim] = s;
        d.extensions.cc_world = w;
        return { changed: ch, target: "world" };
      }
      /**
       * 预览期间宿主草稿（LLM 那份）的最新副本：只写 llm*，**绝不碰正在显示的 draft**。
       * 不比较 ageSec 之类的易变字段，比较整份 JSON —— 没变就不 emit，免得每 4s 白重渲染一次工坊。
       */
      function setLlmDraft(draft, status){
        var st = status || null;
        var lw = worldOfData(draft && draft.data);   // 0.30.0：与面板同一口径（条目优先、cc_world 兜底）
        var up = {};
        try{ if(JSON.stringify(draft)!==JSON.stringify(state.llmDraft)) up.llmDraft = draft; }catch(e){ up.llmDraft = draft; }
        try{ if(JSON.stringify(st)!==JSON.stringify(state.llmDraftStatus||null)) up.llmDraftStatus = st; }catch(e){ up.llmDraftStatus = st; }
        if(lw && JSON.stringify(lw)!==JSON.stringify(state.llmWorld)) up.llmWorld = lw;
        if(up.llmDraft!==undefined || up.llmDraftStatus!==undefined || up.llmWorld!==undefined) set(up);
      }
      function previewNameOf(prev){
        try{
          var meta = prev && prev.meta;
          var d = prev && prev.draft && prev.draft.data;
          var name = (meta && meta.name) || (d && d.name) || "";
          return String(name).trim() || t("workshop.library.unnamed");
        }catch(e){ return t("workshop.library.unnamed"); }
      }
      /**
       * 进入只读预览：宿主在锁 active 时**不写草稿**，只回「假如载入/导入会变成什么」。
       * 三条自律：
       *   ① 首次进入时把 LLM 那份草稿/五维/状态整份存进 llm*（连续预览第二张只换预览卡，
       *      否则第一张就被第二张的快照顶掉，退出预览会回错版本）；
       *   ② currentLibraryId 与当前分组**不动** —— 预览不是载入，退出后必须原样回到 LLM 的上下文；
       *   ③ 显示用 setDraftFromHost 换上预览卡（五维跟着草稿走；0.30.0 起优先取 cc_world_ref 条目正文）。
       */
      function enterPreview(prev){
        if(!prev || !prev.draft) return;
        var first = !state.preview;
        var up = { preview:{ id:(prev.id==null? "": String(prev.id)), name:previewNameOf(prev), meta:prev.meta||null, upgradedFrom:prev.upgradedFrom||null } };
        if(first){ up.llmDraft = state.draft; up.llmWorld = state.world; up.llmDraftStatus = state.draftStatus; }
        set(up);
        setDraftFromHost(prev.draft, state.draftStatus||null);
      }
      /** 退出预览：把 LLM 那份草稿恢复成显示内容（期间轮询到的最新版本在 llmDraft 里）。 */
      function exitPreview(){
        if(!state.preview) return;
        var draft = state.llmDraft;
        var world = state.llmWorld;
        var st = state.llmDraftStatus;
        set({preview:null, llmDraft:null, llmWorld:null, llmDraftStatus:null});
        if(draft) setDraftFromHost(draft, st||null);
        if(world) set({world: world});
        set({lastMsg: t("lock.msg.exitPreview")});
      }
      /**
       * 设置页关掉「LLM 创作保护」= 完全旧行为：所有写类 RPC 显式带 force:true，
       * 宿主据此跳过锁检查（并顺手清掉那把锁）。读类请求（cc_getDraft 等）不带。
       */
      function forceArgs(args, hard){
        var out = Object.assign({}, args||{});
        // hard = 调用方已确认过的破坏性动作（目前只有「删除草稿对应的那张库卡」）。
        // 用户点删除时已经过二次确认，意图明确；锁保护的是「模型正在写的这一轮草稿」，
        // 而删除意味着用户放弃它。不硬放行就会退化成 0.25.1 的死锁（见 deleteFromLibrary）。
        if(hard || !state.draftLock) out.force = true;
        return out;
      }
      // 把另一把槽的内容迁进当前会话槽（用户点「迁入当前会话槽」时调用）
      async function migrateSlot(from){
        // 迁移会整份覆盖当前槽的草稿 —— 锁定/预览期间绝不能做（宿主也会拦，这里先一步不发请求）
        if(isReadOnly()) return;
        var to = state.currentSessionId || null;
        if(!from || !to) return;
        set({busy:"migrate"});
        try{
          var res=await rpc("cc_migrateDraft", forceArgs({from: from, to: to, sessionId: to}));
          if(res && res.ok && res.value && res.value.draft){
            setDraftFromHost(res.value.draft, res.value.draftStatus||null);
            // 迁过一次就不再重复提示「盘上还有一份 default 草稿」——源槽内容不删（不做破坏性操作），
            // 但每开一个新会话都弹一次同样的横幅只会变成噪音。
            if(from==="default"){ try{ localStorage.setItem("dsh-cc-studio-legacy-notice","1"); }catch(e){} }
            set({busy:null, slotWarn:null, alternateSlots:null, currentLibraryId:null,
              lastMsg: t("workshop.slot.migrated",{key:from, n:String((res.value.moved && res.value.moved.entries)||0)})});
          } else {
            set({busy:null, lastMsg: t("workshop.slot.migrateFailed") + (res && res.error ? (" — "+String(res.error.message)) : "")});
          }
        }catch(e){ set({busy:null, lastMsg: t("workshop.slot.migrateFailed")+" — "+String(e.message)}); }
      }
