    // ══════════════════════════════════════════════════════════════════
    // [S5] S 样式表 · CC 模式探测 · hooks
    // ══════════════════════════════════════════════════════════════════

    // [S5.1] 样式表 —— S 对象（CSS 字符串；改外观先找 key，如 S.capsule / S.overlay）
    var S={
      overlay:{ position:"fixed", inset:0, background:"rgba(0,0,0,.45)", backdropFilter:"blur(8px)", display:"flex", alignItems:"center", justifyContent:"center", padding:"18px", zIndex:30 },
      workshop:{ width:"min(1360px, 96vw)", height:"min(860px, 92vh)", background:"var(--dsw-alias-bg-layer-1, #fff)", border:"1px solid var(--dsw-alias-border-l1, rgba(0,0,0,.1))", borderRadius:18, overflow:"hidden", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3, 0 20px 80px rgba(0,0,0,.2))" },
      head:{ height:56, display:"flex", alignItems:"center", justifyContent:"space-between", padding:"0 16px", borderBottom:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2, #f9fafb)" },
      step:{ padding:"6px 10px", borderRadius:999, fontSize:12, border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-secondary)", background:"var(--dsw-alias-bg-layer-2)", cursor:"pointer", outline:"none", transition:"background .12s ease, border-color .12s ease, color .12s ease" },
      stepActive:{ background:"#7c5cff", borderColor:"#7c5cff", color:"#fff" },
      stepHover:{ background:"var(--dsw-alias-bg-layer-1)", borderColor:"rgba(124,92,255,.55)", color:"var(--dsw-alias-label-primary)" },
      body:{ flex:1, display:"grid", gridTemplateColumns:"250px 1fr", minHeight:0, background:"var(--dsw-alias-bg-base)" },
      // 0.22.0：左侧改成「角色库列表」（选对象），章节导航移到顶部横向锚点（选章节）。
      // 之前 200px 左列放的是低频的章节导航，把黄金横向空间全吃掉了。
      anchorbar:{ display:"flex", alignItems:"center", gap:2, padding:"0 8px", borderBottom:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", flex:"none", overflowX:"auto", scrollbarWidth:"none" },
      tab:{ position:"relative", flex:"0 0 auto", padding:"11px 12px 10px", background:"transparent", border:0, color:"var(--dsw-alias-label-secondary)", font:"inherit", fontSize:12.5, cursor:"pointer", whiteSpace:"nowrap", outline:"none", borderRadius:"6px 6px 0 0", transition:"background .12s ease, color .12s ease" },
      tabHover:{ color:"var(--dsw-alias-label-primary)", background:"var(--dsw-alias-bg-layer-2)" },
      tabActive:{ color:"var(--dsw-alias-label-primary)", background:"rgba(124,92,255,.12)", boxShadow:"inset 0 -2px 0 0 #7c5cff" },
      tabFocus:{ outline:"2px solid #7c5cff", outlineOffset:-2 },
      nav:{ borderRight:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-1)", padding:"12px", display:"flex", flexDirection:"column", gap:8 },
      navBtn:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", textAlign:"left", padding:"10px 12px", borderRadius:10, border:"1px solid transparent", background:"transparent", color:"var(--dsw-alias-label-secondary)", cursor:"pointer", outline:"none", transition:"background .12s ease, border-color .12s ease, color .12s ease" },
      navBtnHover:{ background:"var(--dsw-alias-bg-layer-2)", color:"var(--dsw-alias-label-primary)" },
      navBtnFocus:{ outline:"2px solid #7c5cff", outlineOffset:2 },
      navBtnActive:{ background:"rgba(124,92,255,.16)", borderColor:"rgba(124,92,255,.5)", color:"var(--dsw-alias-label-primary)", boxShadow:"inset 3px 0 0 0 #7c5cff" },
      main:{ padding:"18px 20px 28px", overflow:"auto", minWidth:0, background:"var(--dsw-alias-bg-base)", position:"relative" },
      // —— 阅读态排版（0.4.0 重构）——
      // 字段默认以「文档」形态呈现：无边框 textarea + field-sizing:content（Chrome 123+ 按内容自动撑高），
      // 点进去就能改；长文仍可走右上角 ⛶ 大框（带快照回滚）。手动编辑从「满屏输入框」退成次要入口。
      readCard:{ background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:14, padding:"16px 18px", marginBottom:12 },
      readTitle:{ margin:"0 0 4px", fontSize:14, fontWeight:600, color:"var(--dsw-alias-label-primary)" },
      secSubTitle:{ margin:"0 0 8px", fontSize:12.5, fontWeight:600, color:"var(--dsw-alias-label-secondary)" },
      readHint:{ fontSize:12, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7 },
      fieldRow:{ marginBottom:12 },
      fieldLabel:{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, marginBottom:2 },
      fieldName:{ fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-secondary)" },
      fieldTools:{ display:"flex", alignItems:"center", gap:6 },
      iconBtn:{ appearance:"none", border:"1px solid transparent", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:6, padding:"0 6px", fontSize:12, lineHeight:"20px", cursor:"pointer", outline:"none" },
      readText:{ display:"block", width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"transparent", border:"1px solid transparent", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"6px 8px", margin:"0 -8px", font:"inherit", fontSize:13, lineHeight:1.8, resize:"none", outline:"none", fieldSizing:"content", minHeight:30, overflow:"hidden" },
      readInput:{ display:"block", width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"transparent", border:"1px solid transparent", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"6px 8px", margin:"0 -8px", font:"inherit", fontSize:13, lineHeight:1.8, outline:"none" },
      // 主区底部的折叠区（实时预览 / CBS 速查 / 融合说明）：默认只占一行标题，点开才铺开
      fold:{ border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, background:"var(--dsw-alias-bg-layer-1)", marginBottom:8, overflow:"hidden" },
      foldHead:{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, width:"100%", boxSizing:"border-box", padding:"10px 14px", background:"transparent", border:"none", color:"var(--dsw-alias-label-primary)", fontSize:12, fontWeight:600, cursor:"pointer", textAlign:"left", outline:"none", fontFamily:"inherit" },
      foldBody:{ padding:"12px 14px 14px", borderTop:"1px solid var(--dsw-alias-border-l1)" },
      library:{ borderRight:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-1)", display:"flex", flexDirection:"column", minWidth:0, overflow:"hidden" },
      libraryHead:{ height:46, display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 10px", borderBottom:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", flexShrink:0 },
      libraryList:{ flex:1, overflow:"auto", padding:"8px", display:"flex", flexDirection:"column", gap:8 },
      libraryItem:{ background:"var(--dsw-alias-bg-layer-2)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:10 },
      // 折叠态只留这一列头像（照原型：56px 条 = 展开按钮 + 头像方块，不塞竖排文字）。
      // 平铺卡片与折叠条共用同一个头像样式，免得两处渐变/圆角各写一遍。
      libraryAvatar:{ width:34, height:34, borderRadius:9, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:700, color:"#fff", background:"linear-gradient(135deg,#4a3f8f,#7c5cff)" },
      badge:{ fontSize:11, padding:"2px 6px", borderRadius:999, border:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", color:"var(--dsw-alias-label-secondary)" },
      chip:{ fontSize:11, padding:"4px 8px", borderRadius:999, background:"var(--dsw-alias-bg-layer-2)", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-secondary)", cursor:"pointer" },
      btn:{ appearance:"none", border:"1px solid transparent", background:"#7c5cff", color:"#fff", borderRadius:10, padding:"8px 14px", fontWeight:600, cursor:"pointer" },
      btnGhost:{ background:"transparent", borderColor:"var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)" },
      dockWrap:{ boxSizing:"border-box", display:"flex", justifyContent:"flex-start", width:"100%", boxSizing:"border-box", maxWidth:"100%", paddingLeft:"calc((100% - var(--dsh-composer-card-max-width, 778px)) / 2)", margin:"2px 0" },
      capsule:{ display:"inline-flex", alignItems:"center", gap:8, maxWidth:360, padding:"1px 10px", borderRadius:999, border:"1px solid rgba(127,127,127,0.25)", background:"rgba(127,127,127,0.12)", color:"var(--dsw-alias-label-secondary, #c8ccd2)", fontSize:12, lineHeight:"20px", cursor:"pointer", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" },
      input:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--dsw-alias-bg-base, #fff)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"6px 10px", fontSize:12 },
      textarea:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--dsw-alias-bg-base, #fff)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"8px 10px" },
      label:{ fontSize:12, color:"var(--dsw-alias-label-secondary)" },
      labelStrong:{ fontSize:13, fontWeight:600, color:"var(--dsw-alias-label-primary)" },
      subtleText:{ fontSize:11, color:"var(--dsw-alias-label-secondary)" },
      sectionTitle:{ margin:"0 0 8px", fontSize:13, fontWeight:600, color:"var(--dsw-alias-label-primary)" }
    };

    // ———————————————— CC 模式探测（0.12.3 重构）————————————————
    // 这块代码被修过很多轮（issue #5 的胶囊闪退、字段读错、effect 依赖不变），但一直没修掉
    // 最根上的那一层：**isCcMode 只是一个全局布尔，没有「它属于哪个会话」**。用户报的 bug
    // 就是它的直接后果：进入 CC 会话（胶囊出现）→ 切到非 CC 会话（胶囊不消失）→ 再切一次（才消失）。
    //
    // 为什么「再切一次」才消失：旧判定在「有会话、但会话投影还没到」时返回 `prevIsCc ? true : null`，
    // 一旦为 true 就**粘住**；而唯一的权威补救（cc_isCcMode）写在 `if(!isCcMode)` 分支里 ——
    // 「从是到不是」这条路径永远问不到主机，只能等下一次切换时投影恰好可用。另外那时响应也没有
    // 会话归属校验，切会话期间晚到的回包能把上一个会话的结论写到新会话上。
    //
    // 现在只有三个真相来源，各管一段、互不越界：
    //   ① 会话自身投影（dsh ≥ 0.2.2 的 useProjection('agentPreset')）—— 最直接，随会话自动跟随；
    //   ② 会话列表投影（useSessions → byId[id].projectionValues.agentPreset）—— 全版本可用的同一份值；
    //   ③ 主机 RPC（cc_isCcMode）—— 前两者都没有时的权威兜底。**没有本地投影就必须问主机**。
    // 新会话页（没有会话上下文）只认预设芯片的 DOM；根域实例没有改会话结论的能力（见 store.applyChromeCc）。
