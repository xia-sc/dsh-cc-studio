      // [S4.5] 设置项与日志 —— saveSettings / poll / autoValidate / draftLock / logLevel / exportLogs
      function saveSettings(){
        try{ localStorage.setItem("dsh-cc-studio-settings", JSON.stringify({ poll: !!state.pollEnabled, pollInterval: Number(state.pollInterval)||0, autoValidate: !!state.autoValidate, autoSaveOnImport: !!state.autoSaveOnImport, draftLock: !!state.draftLock,
          stBaseUrl: String(state.stBaseUrl||""), stAutoProbe: !!state.stAutoProbe, stWorldMode: state.stWorldMode==="overwrite"?"overwrite":"skip", stOverwriteCard: !!state.stOverwriteCard, stUser: String(state.stUser||""), logLevel: String(state.logLevel||"info") })); }catch(e){}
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
