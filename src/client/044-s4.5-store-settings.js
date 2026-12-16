      // [S4.5] 设置项与日志 —— saveSettings / poll / autoValidate / draftLock / logLevel / exportLogs
      function saveSettings(){
        try{ localStorage.setItem("dsh-cc-studio-settings", JSON.stringify({ poll: !!state.pollEnabled, pollInterval: Number(state.pollInterval)||0, autoValidate: !!state.autoValidate, autoSaveOnImport: !!state.autoSaveOnImport, draftLock: !!state.draftLock,
          stBaseUrl: String(state.stBaseUrl||""), stAutoProbe: !!state.stAutoProbe, stWorldMode: state.stWorldMode==="overwrite"?"overwrite":"skip", stOverwriteCard: !!state.stOverwriteCard, stUser: String(state.stUser||""), logLevel: String(state.logLevel||"info"),
          // 0.29.0：默认关 —— 没显式打开过的用户导出弹层里不会多出按钮。
          deepseekTuning: !!state.deepseekTuning })); }catch(e){}
      }
      function setPollEnabled(v){ var on=!!v; var interval = on ? (state.pollInterval||4) : 0; if(!on) interval=0; if(on && interval===0) interval=4; set({pollEnabled: on, pollInterval: interval}); saveSettings(); }
      function setPollInterval(sec){ var n=Math.max(0, Math.min(30, Math.round(Number(sec)||0))); var on = n>0; set({pollInterval: n, pollEnabled: on}); saveSettings(); }
      function setAutoValidate(v){ set({autoValidate: !!v}); saveSettings(); }
      function setAutoSaveOnImport(v){ set({autoSaveOnImport: !!v}); saveSettings(); }
      // 「LLM 创作保护」总开关：关掉 = 完全恢复旧行为（写 RPC 一律带 force:true，锁不再置只读）。
      function setDraftLock(v){
        var on=!!v;
        set({draftLock: on});
        if(!on) set({lastMsg: t("lock.msg.draftLockOff")});
        saveSettings();
      }

      // ———————————————— DeepSeek 专项优化（0.29.0）————————————————
      // 这个开关**只管客户端**：打开后设置面板多一块 ST 侧参数提示、导出弹层多一个「导出 ST 正则脚本」。
      // 它不写卡、不改导出产物、也不碰到模型 —— 所以默认关，且别在文案里宣称「开了就不八股」。
      // 参数提示的依据（ST 1.19.0 源码，见 docs/deepseek-yubagu-tuning.md）：
      //   openai.js:2820  include_reasoning = show_thoughts
      //   chat-completions.js:1137  thinking = { type: include_reasoning ? 'enabled' : 'disabled' }
      //   chat-completions.js:1122  只有 include_reasoning && reasoning_effort 时才透传 effort
      // 也就是说：ST 里关掉「显示思考」= 关思考模式 = temperature 恢复生效；只降 effort 不关开关是没用的。
      function setDeepseekTuning(v){ set({ deepseekTuning: !!v }); saveSettings(); }
      /** 导出 ST 正则脚本：规则由宿主从 lib/yubagu.js 拼好（客户端不内联第二份词表）。 */
      function exportYubaguScripts(){
        set({ busy: "exportYubagu" });
        return rpc("cc_yubaguScripts", {}).then(function(res){
          set({ busy: null });
          if(downloadTextExport(res, "cc-studio-yubagu.json", "application/json")){
            set({ lastMsg: t("settings.deepseek.exported", { n: String((res && res.value && res.value.count) || 3) }) });
            return true;
          }
          set({ lastMsg: t("settings.deepseek.exportFailed", { msg: (res && res.error && res.error.message) || t("common.unknownError") }) });
          return false;
        }).catch(function(e){ set({ busy: null, lastMsg: String((e&&e.message)||e) }); return false; });
      }

      // ———————————————— 诊断日志（0.28.0）————————————————
      /** 切换等级：客户端 localStorage + 宿主 cc-logs/settings.json 一起改（两半同一套值）。 */
      function setLogLevel(level){
        var v=setClientLogLevel(level);
        set({ logLevel: v });
        saveSettings();
        ccLog("info", "log.level", { level: v });
        return rpc("cc_setLogLevel", { level: v }).then(function(res){
          if(res && res.ok && res.value) set({ logInfo: Object.assign({}, state.logInfo||{}, { level: res.value.level, dir: res.value.dir }) });
          return v;
        }).catch(function(){ return v; });
      }
      /** 拉一次宿主侧日志状态（目录 / 文件大小 / 生效等级），设置页展示用。 */
      function refreshLogInfo(){
        return rpc("cc_getLogLevel").then(function(res){
          if(res && res.ok && res.value) set({ logInfo: res.value });
          return res;
        }).catch(function(){ return null; });
      }
      /** 导出日志：先把队列里的客户端日志推上去，再让宿主拼一份可直接下载的 .log。 */
      function exportLogs(){
        set({ busy: "exportLogs" });
        return flushLogsNow().then(function(){ return rpc("cc_logDump", {}); }).then(function(res){
          set({ busy: null });
          if(downloadTextExport(res, "cc-studio-log.log", "text/plain")){
            set({ lastMsg: t("settings.log.exported") });
            return true;
          }
          set({ lastMsg: t("settings.log.exportFailed", { msg: (res && res.error && res.error.message) || t("common.unknownError") }) });
          return false;
        }).catch(function(e){ set({ busy: null, lastMsg: String((e&&e.message)||e) }); return false; });
      }
      /** 测试 / 页面隐藏时用：立刻把队列推给宿主。 */
      function flushLogsToHost(){ return flushLogsNow(); }
