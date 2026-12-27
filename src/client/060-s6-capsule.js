    // ══════════════════════════════════════════════════════════════════
    // [S6] Capsule —— dock 常驻胶囊（首帧就要渲染，别挪进 chunk）
    // ══════════════════════════════════════════════════════════════════

    function Capsule(props){
      var store=props.store; var t=props.t;
      // 0.12.4：**先**订阅快照、再跑探测。顺序是硬约束 —— useCcPreset 的 effect 会写 store
      // （切会话时清掉 isCcMode），订阅必须先于那次写入建立，否则这次 emit 直接被丢掉，
      // 组件就停在首帧的旧快照上（胶囊不消失）。详见 useStoreSnapshot 注释。
      var s = useStoreSnapshot(store);
      var currentId = useCcPreset(store, props, t);
      // 结论必须归属于**当前会话**：切会话那一帧 store 里还是上一个会话的 isCcMode=true，
      // 不能拿它点亮胶囊（少一帧错误显示，也不依赖订阅是否跟上）。
      var sameSession = !!currentId && s.currentSessionId === currentId;
      if((!s.isCcMode || !sameSession) && !s.panelOpen) return null;
      var draft=s.draft; var loreCount=draft.data.character_book.entries.length;
      var valid=s.valid && s.valid.valid;
      // 计数文案走词表。注：dsh 的 t(key, params?) **是支持 `{name}` 插值的**（0.1.6 / 0.1.7 都支持），
      // 这里手写 replace 只因为这些键历史上就不带参数；新键请直接用 t(key, {n: ...})，
      // 千万别对同一个键既传 params 又手写 replace（会替换两次）。
      var loreText=t("common.loreCount").replace("{n}", String(loreCount));
      var text=(t("capsule.open")+" · "+loreText+" · "+ (valid? t("capsule.exported"): t("capsule.draft")) + (s.slotWarn? (" · "+t("capsule.slotWarn")): ""));
      // 0.47.1 走查修复：空白草稿没有卡名，原来直接拼 "lore · name · v…" 会露出「0 条世界书 · · v0.47.0」的双分隔点。
      var metaParts=[loreText];
      var cardName=String(draft.data.name||"").trim();
      if(cardName) metaParts.push(cardName);
      if(s.buildInfo && s.buildInfo.build) metaParts.push("v"+s.buildInfo.build);
      var dotColor=valid? "var(--cc-accent)":"var(--cc-primary)";
      return h("div",{style:S.dockWrap, "data-dsh-cc-studio":"dock-row", className:"cc-scope", "data-cc-theme": s.theme},
        h("button",{type:"button", style:S.capsule, title: t("hint.capsule"), "data-cc-capsule":"1", onClick:function(){ store.setPanel(true); }},
          h("span",{style:{width:7,height:7,borderRadius:50, background:dotColor, boxShadow:"0 0 8px "+dotColor, display:"inline-block", flex:"none"}}),
          h("span",{style:{overflow:"hidden", textOverflow:"ellipsis"}}, text),
          h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:11}}, "— "+(s.panelOpen? t("capsule.expanded"): t("capsule.collapseHint")))
        ),
        h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginLeft:8}}, metaParts.join(" · "))
      );
    }

    // 破坏性操作的二次确认：拿不到确认框（或它抛错）一律当「没确认」——
    // 宁可什么都不做，也不静默清掉用户的数据。
function confirmClear(t){
try{
if(typeof window==="undefined" || typeof window.confirm!=="function") return false;
return !!window.confirm(t("store.confirmClear"));
}catch(e){ return false; }
}
/**
 * 通用的破坏性操作确认（0.29.5，审计 P0）。
 *
 * 规则：**拿不到确认框（或它抛错）一律当「没确认」** —— 宁可什么都不做，也不静默执行不可逆动作。
 * 为什么单独抽出来：此前只有「清空卡」按这条写，「删除库卡」「删除分组」写成
 * `if(window.confirm){ … }` —— 内嵌 webview / 受限 iframe 里没有 window.confirm（本文件 1851 行
 * 已承认会被拦），于是确认块整块跳过、直接删，连草稿一起清掉且不可恢复。
 * 三处（清空 / 删卡 / 删组）从此共用这一个判定，别再各写一份。
 *
 * ⚠️ 本函数与 confirmClear 一样在**模块级**（工厂外），拿不到闭包里的 `t` 与 `set` ——
 * `t` 必须由调用方传进来，提示文案也由调用方负责（别在这里 set，工厂外没有那个 set）。
 */
function confirmDestructive(messageKey, t){
try{
if(typeof window==="undefined" || typeof window.confirm!=="function") return false;
return !!window.confirm(t(messageKey));
}catch(e){ return false; }
}

    /** 0.46.0（Issue #22）：和 confirmDestructive 同一套「拿不到确认框一律当没确认」规则，但允许传动态文案（删除影响摘要）。 */
    function confirmDestructiveText(message, t){
      try{
        if(typeof window === "undefined" || typeof window.confirm !== "function") return false;
        return !!window.confirm(String(message));
      }catch(e){ return false; }
    }

    // 键盘焦点判定：只有 :focus-visible（键盘 Tab 进来）才画焦点环；鼠标点出来的焦点不画。
    // 老浏览器没有 :focus-visible 时按「有焦点」处理 —— 宁可多画一环，不可让键盘用户失去位置感。
    function isFocusVisible(e){
      try{
        var el=e && e.currentTarget;
        if(!el || typeof el.matches!=="function") return true;
        return !!el.matches(":focus-visible");
      }catch(err){ return true; }
    }
