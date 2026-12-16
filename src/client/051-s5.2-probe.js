    // [S5.2] CC 模式探测 —— CC_PRESET_ID / ccPresetIdOf / ccModeFromDom / decideCcVerdict / ccSessionIdOfProps
    var CC_PRESET_ID="cc";
    /** 会话摘要 → 预设 id（只认 projectionValues.agentPreset —— 别处没有这个值）。 */
    function ccPresetIdOf(sess){
      try{
        var p = sess && sess.projectionValues && sess.projectionValues.agentPreset;
        if(typeof p === "string" && p) return p;
      }catch(e){}
      return null;
    }
    /**
     * 投影值 → `{known, preset}`。三态必须分开，这是旧代码最缺的一层：
     *   undefined = 这个来源还没到 / 宿主没有这个投影（**未知**）
     *   null      = 会话确实没有预设（**确定不是 CC**）
     *   string    = 会话的预设 id
     * 旧代码把「未知」和「不是」混成一个 null，只能靠「保持旧值」掩盖 —— 而保持就是粘滞。
     */
    function ccPresetOfValue(v){
      if(v === undefined) return { known:false, preset:null };
      if(v === null) return { known:true, preset:null };
      if(typeof v === "string") return { known:true, preset:(v || null) };
      return { known:false, preset:null };
    }
    function isCcPresetId(id){ return typeof id === "string" && id.toLowerCase() === CC_PRESET_ID; }
    function ccModeFromDom(ccLabel){
      try{
        if(typeof document==="undefined" || !ccLabel) return false;
        // 只认「预设芯片」：它是唯一带 aria-haspopup="menu" 的下拉触发器（dsh 源码 AgentPresetSeat
        // 渲染的 button 带该属性）。不用全量 button 扫描 —— 那会在下拉菜单展开时把菜单项里
        // 的预设名误判成「当前已选中 CC」。
        var btns=document.querySelectorAll('button[aria-haspopup="menu"]');
        for(var i=0;i<btns.length;i++){
          var b=btns[i];
          if(!b || b.offsetParent===null) continue;                      // 只看可见元素
          if(b.closest && b.closest("[data-dsh-cc-studio]")) continue;    // 排除本插件自身 UI
          if(String(b.textContent||"").indexOf(ccLabel)>=0) return true;
        }
      }catch(e){}
      return false;
    }
    /**
     * 纯判定函数（便于单测，不依赖 React/DOM）。
     *
     * @param {object} input
     * @param {string|null} input.sessionId    本实例所属会话；null = 没有会话上下文（新会话页 / 根域）
     * @param {boolean} input.presetKnown     会话投影是否可用（true 时 presetId 可信）
     * @param {string|null} input.presetId    会话投影里的预设 id（presetKnown && null = 会话没有预设）
     * @param {boolean|null} input.hostVerdict 同一会话已拿到的主机结论（store.ccSessionId === sessionId 时）
     * @param {boolean} input.domVerdict      预设芯片是否显示 CC（只用于没有会话上下文的新会话页）
     * @returns {{verdict: boolean|null, source: string}} verdict=null 表示无法判定：
     *          调用方保持现状，**并且必须**去问主机（旧代码在这里靠保持 true 把状态粘死了）。
     */
    function decideCcVerdict(input){
      var i = input || {};
      var sessionId = (typeof i.sessionId === "string" && i.sessionId) ? i.sessionId : null;
      if(sessionId){
        // ① 会话投影是权威本地来源：只要有值就下结论，不等 RPC（大小写不敏感）
        if(i.presetKnown) return { verdict: isCcPresetId(i.presetId), source:"projection" };
        // ② 同一会话已经拿到主机结论（上一次 cc_isCcMode 的响应 / 草稿轮询里带回的值）
        if(i.hostVerdict === true || i.hostVerdict === false) return { verdict:i.hostVerdict, source:"host" };
        // ③ 两个来源都没有 → 未知。**不再沿用旧会话的结论**：保持现状，同时发起主机确认。
        return { verdict:null, source:"pending" };
      }
      // ④ 新会话页：预设芯片是唯一信号（芯片选的是「下一次会话的预设」）
      if(i.domVerdict) return { verdict:true, source:"dom" };
      // ⑤ 没有会话上下文时，芯片没说 CC 就是「不是 CC」。这里能安全地下否，是因为
      //    会话域一旦有结论，currentSessionId 就一定非 null，根域的写入会被 applyChromeCc 拒掉
      //    （issue #5 的闪烁是「根域在会话域有结论时写 false」，不是「根域在新会话页写 false」）。
      return { verdict:false, source:"dom" };
    }
    /**
     * 从 slot 的 props 里取「本组件所属的会话 id」。权威顺序：
     *   ① session 域 slot 的标准属性 `sessionId`（SessionId）；
     *   ② `session`（会话域 ownerProps 里的 SessionSnapshot，id 在 .sessionId 上）；
     *   ③ 异形兜底：props.sessionId 是对象时读它的 .sessionId。
     * 注意：**不要**再读 useSessions() 的 `current` 字段 —— dsh 的 SessionListState 里从来没有它
     * （0.1.6-alpha.2 是 ids / byId / phase；0.1.7-alpha.1 又加了 projectionsBySession，仍然没有 current；
     * 见 dsh-api-session-controller 的 sessions/service.d.ts）。旧代码读它恒为 null，于是「会话投影 =
     * 权威」这条路径从来没生效过（issue #5）。**只准读 ids / byId / phase**：这个结构的字段集已经改过
     * 两轮（subagentsByParent / jobsBySession → projectionsBySession），多读一个字段就是下一个静默回归。
     */
    function ccSessionIdOfProps(props){
      try{
        if(!props) return null;
        var direct=props.sessionId;
        if(typeof direct==="string" && direct) return direct;
        var snap=props.session;
        if(snap && typeof snap.sessionId==="string" && snap.sessionId) return snap.sessionId;
        if(direct && typeof direct==="object" && typeof direct.sessionId==="string" && direct.sessionId) return direct.sessionId;
      }catch(e){}
      return null;
    }
    /**
     * 订阅 store 快照（0.12.4）。
     *
     * **为什么不能再用「useState + useEffect(store.subscribe)」** —— 这是「切到非 CC 会话胶囊
     * 不消失、再切一次才消失」的**渲染层**根因（判定层修好之后仍然复现）：
     *   React 的 passive effect 按**声明顺序**执行。Capsule 里 `useCcPreset` 的 effect 排在
     *   订阅 effect 之前 —— 切会话时它先把 store 里的 isCcMode 清成 false（+ emit），而此时
     *   订阅**还没建立**，这次 emit 被丢掉；之后不再有 emit，组件就永远停在**首帧拿到的旧快照**
     *   上（实测：store.isCcMode === false，胶囊 DOM 却还在，直到下一次切换重新挂载才更新）。
     *   useSyncExternalStore 会在渲染时读最新快照，并在（layout 阶段的）订阅建立后**主动复查**，
     *   把订阅前错过的更新补上；调用方还必须把它放在 useCcPreset **之前**（见 Capsule 注释）。
     *   老 React / 测试 harness 没有这个 API 时退回旧写法（效果等价于旧代码）。
     */
