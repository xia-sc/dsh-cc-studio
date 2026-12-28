    // ══════════════════════════════════════════════════════════════════
    // [S5] S 样式表 · CC 模式探测 · hooks
    // ══════════════════════════════════════════════════════════════════

    // [S5.1] 样式表 —— S 对象（CSS 字符串；改外观先找 key，如 S.capsule / S.overlay）
    var S={
      overlay:{ position:"fixed", inset:0, background:"var(--cc-scrim, rgba(24,28,48,.42))", backdropFilter:"blur(6px)", display:"flex", alignItems:"center", justifyContent:"center", padding:"18px", zIndex:30 },
      workshop:{ width:"min(1440px, 96vw)", height:"min(920px, 92vh)", color:"var(--cc-text, #23284A)", background:"linear-gradient(150deg,var(--cc-surface-hi, #F5F7FC),var(--cc-surface-lo, #DFE5F1))", border:"1px solid var(--cc-hairline, rgba(121,137,172,.22))", borderRadius:26, overflow:"hidden", display:"flex", flexDirection:"column", boxShadow:"var(--cc-raised, 7px 7px 16px rgba(92,110,148,.32), -7px -7px 16px rgba(255,255,255,.92)), 0 30px 70px -30px rgba(40,52,96,.45)" },
      head:{ minHeight:64, display:"flex", alignItems:"center", justifyContent:"space-between", gap:10, padding:"12px 18px", borderBottom:"1px solid var(--cc-hairline)", background:"var(--cc-surface, #EAEEF7)", flex:"none", flexWrap:"wrap" },
      step:{ padding:"6px 10px", borderRadius:999, fontSize:12, border:"1px solid var(--cc-hairline)", color:"var(--cc-text-2)", background:"var(--cc-surface-lo)", cursor:"pointer", outline:"none", transition:"background .15s ease, border-color .15s ease, color .15s ease" },
      stepActive:{ background:"var(--cc-primary)", borderColor:"var(--cc-primary)", color:"var(--cc-on-primary)" },
      stepHover:{ background:"var(--cc-surface-hi)", borderColor:"var(--cc-primary)", color:"var(--cc-text)" },
      body:{ flex:1, display:"grid", gridTemplateColumns:"286px 1fr", minHeight:0, background:"var(--cc-bg, #E4E9F3)" },
      anchorbar:{ display:"flex", alignItems:"center", gap:6, padding:"8px 14px", borderBottom:"1px solid var(--cc-hairline)", background:"var(--cc-surface)", flex:"none", overflowX:"auto", scrollbarWidth:"none" },
      tab:{ position:"relative", flex:"0 0 auto", padding:"8px 13px", background:"transparent", border:0, color:"var(--cc-text-2)", font:"inherit", fontSize:12.5, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap", outline:"none", borderRadius:999, transition:"background .15s ease, color .15s ease, box-shadow .15s ease" },
      tabHover:{ color:"var(--cc-text)", background:"var(--dsw-alias-bg-layer-2)", boxShadow:"var(--cc-flat)" },
      tabActive:{ color:"var(--cc-text)", background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)" },
      tabFocus:{ outline:"2px solid var(--cc-focus, #3F43C9)", outlineOffset:1 },
      nav:{ borderRight:"1px solid var(--cc-hairline)", background:"var(--cc-surface)", padding:"12px", display:"flex", flexDirection:"column", gap:8 },
      navBtn:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", textAlign:"left", padding:"10px 12px", borderRadius:12, border:"1px solid transparent", background:"transparent", color:"var(--cc-text-2)", cursor:"pointer", outline:"none", transition:"background .15s ease, color .15s ease" },
      navBtnHover:{ background:"var(--dsw-alias-bg-layer-2)", color:"var(--cc-text)" },
      navBtnFocus:{ outline:"3px solid var(--cc-focus)", outlineOffset:2 },
      navBtnActive:{ background:"var(--cc-surface-lo)", borderColor:"var(--cc-hairline)", color:"var(--cc-text)", boxShadow:"inset 3px 0 0 0 var(--cc-primary)" },
      main:{ padding:"18px 22px 30px", overflow:"auto", minWidth:0, background:"var(--cc-bg)", position:"relative", color:"var(--cc-text)", outline:"none", scrollBehavior:"smooth" },
      readCard:{ background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", border:"1px solid var(--cc-hairline)", borderRadius:20, padding:"16px 18px", marginBottom:12, boxShadow:"var(--cc-raised-sm)", color:"var(--cc-text)" },
      readTitle:{ margin:"0 0 4px", fontSize:14, fontWeight:700, color:"var(--cc-text)" },
      secSubTitle:{ margin:"0 0 8px", fontSize:12.5, fontWeight:700, color:"var(--cc-text)" },
      readHint:{ fontSize:12, color:"var(--cc-text-2)", marginBottom:10, lineHeight:1.7, fontWeight:500 },
      fieldRow:{ marginBottom:12 },
      fieldLabel:{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, marginBottom:2 },
      fieldName:{ fontSize:12, fontWeight:600, color:"var(--cc-text-2)" },
      fieldTools:{ display:"flex", alignItems:"center", gap:6 },
      iconBtn:{ appearance:"none", border:"1px solid transparent", background:"transparent", color:"var(--cc-text-2)", borderRadius:8, padding:"0 6px", fontSize:12, lineHeight:"22px", minHeight:28, cursor:"pointer", outline:"none" },
      readText:{ display:"block", width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--cc-surface-lo)", border:"1px solid transparent", borderRadius:12, color:"var(--cc-text)", padding:"9px 11px", margin:0, font:"inherit", fontSize:13, lineHeight:1.8, resize:"none", outline:"none", fieldSizing:"content", minHeight:34, overflow:"hidden", boxShadow:"var(--cc-pressed-sm)" },
      readInput:{ display:"block", width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--cc-surface-lo)", border:"1px solid transparent", borderRadius:12, color:"var(--cc-text)", padding:"9px 11px", margin:0, font:"inherit", fontSize:13, lineHeight:1.8, outline:"none", boxShadow:"var(--cc-pressed-sm)" },
      fold:{ border:"1px solid var(--cc-hairline)", borderRadius:16, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", marginBottom:10, overflow:"hidden", boxShadow:"var(--cc-flat)" },
      foldHead:{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, width:"100%", boxSizing:"border-box", padding:"11px 14px", background:"transparent", border:"none", color:"var(--cc-text)", fontSize:12, fontWeight:700, cursor:"pointer", textAlign:"left", outline:"none", fontFamily:"inherit" },
      foldBody:{ padding:"12px 14px 14px", borderTop:"1px solid var(--cc-hairline)" },
      library:{ borderRight:"1px solid var(--cc-hairline)", background:"var(--cc-surface)", display:"flex", flexDirection:"column", minWidth:0, overflow:"hidden" },
      libraryHead:{ minHeight:52, display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, padding:"8px 12px", borderBottom:"1px solid var(--cc-hairline)", background:"var(--cc-surface)", flexShrink:0 },
      libraryList:{ flex:1, overflow:"auto", padding:"10px", display:"flex", flexDirection:"column", gap:10 },
      libraryItem:{ background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", border:"1px solid var(--cc-hairline)", borderRadius:15, padding:"9px 10px", boxShadow:"var(--cc-flat)" },
      libraryAvatar:{ width:36, height:36, borderRadius:12, flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center", fontSize:12, fontWeight:800, color:"#fff", background:"linear-gradient(135deg,var(--cc-primary-hi),var(--cc-primary))", boxShadow:"3px 3px 7px var(--cc-shadow-dark), -3px -3px 7px var(--cc-shadow-light)" },
      badge:{ fontSize:11, fontWeight:700, padding:"2px 8px", borderRadius:999, border:"1px solid transparent", background:"var(--cc-surface-lo)", color:"var(--cc-text-2)", boxShadow:"var(--cc-flat)", whiteSpace:"nowrap" },
      chip:{ fontSize:11.5, fontWeight:600, padding:"5px 10px", borderRadius:999, background:"var(--cc-surface-hi)", border:"1px solid transparent", color:"var(--cc-text-2)", boxShadow:"var(--cc-flat)", cursor:"pointer" },
      btn:{ appearance:"none", border:0, background:"linear-gradient(145deg,var(--cc-primary-hi),var(--cc-primary))", color:"var(--cc-on-primary, #fff)", borderRadius:12, padding:"8px 14px", minHeight:38, fontWeight:700, fontSize:12.5, cursor:"pointer", boxShadow:"3px 3px 8px var(--cc-shadow-dark), -3px -3px 8px var(--cc-shadow-light)", fontFamily:"inherit", whiteSpace:"nowrap" },
      // 0.47.1 走查修复：次级按钮也必须是新拟态凸起表面（此前 transparent + 无阴影，在多处调用处看起来像裸文本）。
      btnGhost:{ appearance:"none", border:0, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", color:"var(--cc-text-2)", boxShadow:"var(--cc-flat)", borderRadius:12, padding:"6px 12px", minHeight:34, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap" },
      btnDanger:{ appearance:"none", border:0, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", color:"var(--cc-danger-ink)", boxShadow:"var(--cc-flat)", borderRadius:12, padding:"6px 12px", minHeight:34, fontFamily:"inherit", fontSize:12, fontWeight:700, cursor:"pointer", whiteSpace:"nowrap" },
      // 0.47.1：原生下拉统一成凹陷新拟态槽 + 自绘 V 形箭头（颜色走 token，亮暗都可见）。
      select:{ appearance:"none", WebkitAppearance:"none", border:0, borderRadius:12, background:"var(--cc-surface-lo)", color:"var(--cc-text)", padding:"7px 30px 7px 12px", minHeight:36, fontFamily:"inherit", fontSize:12, fontWeight:600, boxShadow:"var(--cc-pressed-sm)", cursor:"pointer", outline:"none", whiteSpace:"nowrap",
        backgroundImage:"linear-gradient(45deg, transparent 50%, var(--cc-text-3) 50%), linear-gradient(135deg, var(--cc-text-3) 50%, transparent 50%)",
        backgroundPosition:"calc(100% - 16px) 50%, calc(100% - 11px) 50%", backgroundSize:"5px 5px, 5px 5px", backgroundRepeat:"no-repeat" },
      dockWrap:{ boxSizing:"border-box", display:"flex", justifyContent:"flex-start", width:"100%", maxWidth:"100%", paddingLeft:"calc((100% - var(--dsh-composer-card-max-width, 778px)) / 2)", margin:"2px 0" },
      capsule:{ display:"inline-flex", alignItems:"center", gap:8, maxWidth:360, minHeight:36, padding:"4px 12px", borderRadius:999, border:"1px solid var(--cc-hairline, rgba(127,127,127,.25))", background:"linear-gradient(145deg,var(--cc-surface-hi, #f5f7fc),var(--cc-surface-lo, #dfe5f1))", color:"var(--cc-text-2, #535B7B)", fontSize:12, fontWeight:600, lineHeight:"20px", cursor:"pointer", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis", boxShadow:"var(--cc-flat, 2px 2px 5px rgba(92,110,148,.32), -2px -2px 5px rgba(255,255,255,.92))" },
      input:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--cc-surface-lo, #DFE5F1)", border:"1px solid transparent", borderRadius:12, color:"var(--cc-text, #23284A)", padding:"8px 11px", fontSize:12.5, fontFamily:"inherit", boxShadow:"var(--cc-pressed-sm)" },
      textarea:{ width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--cc-surface-lo)", border:"1px solid transparent", borderRadius:12, color:"var(--cc-text)", padding:"9px 11px", fontFamily:"inherit", boxShadow:"var(--cc-pressed-sm)" },
      label:{ fontSize:12, color:"var(--cc-text-2)" },
      labelStrong:{ fontSize:13, fontWeight:700, color:"var(--cc-text)" },
      subtleText:{ fontSize:11, color:"var(--cc-text-3, #5E6685)" },
      sectionTitle:{ margin:"0 0 8px", fontSize:13, fontWeight:700, color:"var(--cc-text)" },
      actionbar:{ flex:"none", display:"flex", alignItems:"center", gap:10, flexWrap:"wrap", padding:"10px 16px", zIndex:5, background:"var(--cc-surface)", boxShadow:"0 -12px 18px -18px var(--cc-shadow-dark), inset 0 1px 0 var(--cc-hairline)" },
      statusDot:{ width:8, height:8, borderRadius:"50%", flex:"none", background:"var(--cc-accent)", boxShadow:"0 0 0 3px var(--cc-ok-soft)" },
      actionPrimary:{ appearance:"none", border:0, background:"linear-gradient(145deg,var(--cc-primary-hi),var(--cc-primary))", color:"var(--cc-on-primary)", borderRadius:13, padding:"9px 16px", minHeight:42, fontWeight:700, fontSize:12.5, cursor:"pointer", boxShadow:"4px 4px 10px var(--cc-shadow-dark), -3px -3px 9px var(--cc-shadow-light)", fontFamily:"inherit", whiteSpace:"nowrap" }
    };

    // Soft UI Evolution（0.47.0 / Issue #32）：新拟态主题 token 通过注入 <style> 提供；
    // 工坊根 overlay 挂 .cc-scope + data-cc-theme，旧内联样式里的 --dsw-alias-* 在这里被重映射到新 token。
    var NEUMO_CSS_LINES = [
      ":root{",
      "  --cc-bg:#E4E9F3; --cc-surface-hi:#F5F7FC; --cc-surface-lo:#DFE5F1; --cc-surface:#EAEEF7;",
      "  --cc-text:#23284A; --cc-text-2:#535B7B; --cc-text-3:#5E6685;",
      "  --cc-primary:#4F52E8; --cc-primary-hi:#6669F2; --cc-primary-soft:#DDE0FB; --cc-primary-ink:#3438B8; --cc-on-primary:#FFFFFF;",
      "  --cc-accent:#0A7A5B; --cc-ok-soft:#D8EDE5; --cc-ok-ink:#0A5B43;",
      "  --cc-warn-ink:#7A4300; --cc-warn-soft:#F5E4CD; --cc-danger:#C23434; --cc-danger-soft:#F5DCDC; --cc-danger-ink:#8E2222;",
      "  --cc-hairline:rgba(121,137,172,.22); --cc-shadow-dark:rgba(92,110,148,.32); --cc-shadow-light:rgba(255,255,255,.92);",
      "  --cc-focus:#3F43C9; --cc-scrim:rgba(24,28,48,.42);",
      "  --cc-raised:7px 7px 16px var(--cc-shadow-dark), -7px -7px 16px var(--cc-shadow-light);",
      "  --cc-raised-sm:4px 4px 9px var(--cc-shadow-dark), -4px -4px 9px var(--cc-shadow-light);",
      "  --cc-flat:2px 2px 5px var(--cc-shadow-dark), -2px -2px 5px var(--cc-shadow-light);",
      "  --cc-pressed:inset 4px 4px 9px var(--cc-shadow-dark), inset -4px -4px 9px var(--cc-shadow-light);",
      "  --cc-pressed-sm:inset 2px 2px 5px var(--cc-shadow-dark), inset -2px -2px 5px var(--cc-shadow-light);",
      "}",
      ".cc-scope{",
      "  --dsw-alias-bg-base:var(--cc-surface-lo); --dsw-alias-bg-layer-1:var(--cc-surface); --dsw-alias-bg-layer-2:var(--cc-surface-lo); --dsw-alias-bg-layer-3:var(--cc-surface-hi);",
      "  --dsw-alias-label-primary:var(--cc-text); --dsw-alias-label-secondary:var(--cc-text-2);",
      "  --dsw-alias-border-l1:var(--cc-hairline); --dsw-alias-border-l2:var(--cc-hairline);",
      "  --dsw-shadow-lv3:var(--cc-raised); --dsw-shadow-lv2:var(--cc-raised-sm); --dsw-shadow-lv1:var(--cc-flat);",
      "  --dsw-alias-state-success-primary:var(--cc-accent); --dsw-alias-state-error-primary:var(--cc-danger); --dsw-alias-brand-primary:var(--cc-primary);",
      "  color:var(--cc-text); font-family:'Plus Jakarta Sans','Noto Sans SC','Microsoft YaHei UI','Segoe UI',system-ui,-apple-system,sans-serif; -webkit-font-smoothing:antialiased;",
      "}",
      "html[data-cc-theme=\"dark\"] .cc-scope{",
      "  --cc-bg:#171A26; --cc-surface-hi:#30364E; --cc-surface-lo:#1B1F2E; --cc-surface:#252B3F;",
      "  --cc-text:#ECEEF8; --cc-text-2:#B4BBD2; --cc-text-3:#9FA7C2;",
      "  --cc-primary:#5A5EF2; --cc-primary-hi:#6F73FF; --cc-primary-soft:#2C315A; --cc-primary-ink:#C3C5FF; --cc-on-primary:#FFFFFF;",
      "  --cc-accent:#37C79A; --cc-ok-soft:#16352C; --cc-ok-ink:#7FE0BE;",
      "  --cc-warn-ink:#F5C680; --cc-warn-soft:#382D1A; --cc-danger:#FF8080; --cc-danger-soft:#3B2427; --cc-danger-ink:#FFB4B4;",
      "  --cc-hairline:rgba(255,255,255,.10); --cc-shadow-dark:rgba(0,0,0,.58); --cc-shadow-light:rgba(255,255,255,.09);",
      "  --cc-focus:#B9BCFF; --cc-scrim:rgba(4,6,14,.62);",
      "  --cc-raised:7px 7px 16px rgba(0,0,0,.58), -7px -7px 16px rgba(255,255,255,.09);",
      "  --cc-raised-sm:4px 4px 9px rgba(0,0,0,.58), -4px -4px 9px rgba(255,255,255,.09);",
      "  --cc-flat:2px 2px 5px rgba(0,0,0,.58), -2px -2px 5px rgba(255,255,255,.09);",
      "  --cc-pressed:inset 4px 4px 9px rgba(0,0,0,.58), inset -4px -4px 9px rgba(255,255,255,.09);",
      "  --cc-pressed-sm:inset 2px 2px 5px rgba(0,0,0,.58), inset -2px -2px 5px rgba(255,255,255,.09);",
      "}",
      ".cc-scope button, .cc-scope input, .cc-scope select, .cc-scope textarea{font-family:inherit}",
      ".cc-scope button{cursor:pointer}",
      ".cc-scope button:disabled{cursor:not-allowed}",
      ".cc-scope :focus-visible{outline:3px solid var(--cc-focus); outline-offset:2px}",
      ".cc-scope ::selection{background:var(--cc-primary-soft); color:var(--cc-text)}",
      ".cc-scope input::placeholder, .cc-scope textarea::placeholder{color:var(--cc-text-3); opacity:1}",
      // 0.47.1：复选框不再用浏览器原生蓝底直角，改成新拟态小凹槽（选中主色 + 白色对勾）。
      ".cc-scope input[type=\"checkbox\"]{appearance:none; -webkit-appearance:none; width:16px; height:16px; margin:0; flex:none; border-radius:5px; background-color:var(--cc-surface-lo); background-repeat:no-repeat; background-position:center; background-size:11px 11px; box-shadow:var(--cc-pressed-sm); cursor:pointer}",
      ".cc-scope input[type=\"checkbox\"]:checked{background-color:var(--cc-primary); background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2.5 6.2l2.3 2.3 4.7-5' fill='none' stroke='%23fff' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\"); box-shadow:var(--cc-flat)}",
      ".cc-scope input[type=\"checkbox\"]:disabled{opacity:.5; cursor:not-allowed}",
      ".cc-scope input[type=\"range\"]{accent-color:var(--cc-primary)}",
      ".cc-scope option{color:var(--cc-text); background:var(--cc-surface)}",
      ".cc-scope ::-webkit-scrollbar{width:10px; height:10px}",
      // 0.47.1：原 thumb 用 surface-lo（和主区底色几乎同色），滚动条在亮/暗下都看不见 —— 改用 text-3 半透明。
      ".cc-scope ::-webkit-scrollbar-thumb{background:color-mix(in srgb, var(--cc-text-3) 50%, transparent); border-radius:999px; border:3px solid transparent; background-clip:content-box}",
      ".cc-scope ::-webkit-scrollbar-thumb:hover{background:color-mix(in srgb, var(--cc-text-3) 78%, transparent); background-clip:content-box}",
      "@media (prefers-reduced-motion: reduce){",
      "  .cc-scope *{animation:none !important; transition:none !important; scroll-behavior:auto !important}",
      "}"
    ];
    // 0.48.0：工坊主题跟随 DSH。DSH 的 Appearance 有 light / dark / system 三档，
    // 最终亮暗由宿主解析（system 随操作系统变化）—— 插件的真源是客户端 theme 服务的
    // active.colorScheme，拿不到服务时退回宿主写在 DOM 上的解析结果：
    //   · body[data-ds-dark-theme] 存在 = 暗色（ui-layout 的 ThemePresenter 与 boot 脚本都会写）
    //   · html[data-ds-theme-source] = light / dark / system（固定偏好给解析后的 scheme）
    // 注意：preference 可能是 system，不能用它或主题 id 判断亮暗；也绝不再读插件自己的 localStorage。
    function hostColorScheme(themeSvc){
      try{
        if(themeSvc && typeof themeSvc.getTheme === "function"){
          var snap = themeSvc.getTheme();
          var scheme = snap && snap.active && snap.active.colorScheme;
          if(scheme === "dark" || scheme === "light") return scheme;
        }
      }catch(e){}
      try{
        if(typeof document !== "undefined"){
          if(document.body && typeof document.body.hasAttribute === "function" && document.body.hasAttribute("data-ds-dark-theme")) return "dark";
          var root = document.documentElement;
          var src = root && root.dataset ? root.dataset.dsThemeSource : null;
          if(src === "dark") return "dark";
          if(src === "light") return "light";
        }
      }catch(e){}
      try{
        if(typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
      }catch(e){}
      return "light";
    }
    // 把最终亮暗写到 html[data-cc-theme]（CSS 以它为全局作用域：胶囊与工坊不同 store 实例也一起变色）。
    function applyCcTheme(scheme){
      var next = scheme === "dark" ? "dark" : "light";
      try{ if(typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) document.documentElement.dataset.ccTheme = next; }catch(e){}
      return next;
    }
    function ensureNeumoTheme(){
      try{
        if(typeof document === "undefined") return;
        applyCcTheme(hostColorScheme(null));
        if(!document.head || document.getElementById("cc-studio-neumo")) return;
        var st = document.createElement("style"); st.id = "cc-studio-neumo"; st.textContent = NEUMO_CSS_LINES.join("\n");
        document.head.appendChild(st);
      }catch(e){}
    }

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
