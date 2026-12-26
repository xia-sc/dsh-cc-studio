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

      // ———————————————— 版本与诊断信息（0.44.0 / Issue #21）————————————————
      /** 拉宿主运行 build / 磁盘已装版本 / 是否需要重启；5 秒节流，失败静默（旧界面照常可用）。 */
      var _buildAt = 0;
      function refreshBuildInfo(force){
        var now = Date.now();
        if(!force && _buildAt && now - _buildAt < 5000) return Promise.resolve(state.buildInfo);
        _buildAt = now;
        return rpc("ping", {}).then(function(res){
          if(res && res.ok && res.value && res.value.buildInfo){
            var bi = res.value.buildInfo;
            var prev = state.buildInfo;
            if(!prev || prev.build !== bi.build || prev.diskVersion !== bi.diskVersion || prev.needsReload !== bi.needsReload || prev.platform !== bi.platform) set({ buildInfo: bi });
          }
          return state.buildInfo;
        }).catch(function(){ return null; });
      }
      function buildDiagnosticText(){
        var bi = state.buildInfo || {};
        var lines = [ t("diag.title"),
          t("diag.build") + ": " + (bi.build || "—"),
          t("diag.diskVersion") + ": " + (bi.diskVersion || "—"),
          t("diag.needsReload") + ": " + (bi.needsReload ? t("diag.yes") : t("diag.no")),
          t("diag.platform") + ": " + (bi.platform || "—") + (bi.node ? " / " + bi.node : ""),
          t("diag.mode") + ": " + (state.isCcMode ? t("diag.modeCc") : t("diag.modeNormal")),
          t("diag.dataDirs") + ": <DSH_HOME>/cc-drafts · <DSH_HOME>/cc-library · <DSH_HOME>/cc-groups · <DSH_HOME>/cc-books",
          t("diag.footer") ];
        return lines.join("\n");
      }
      /** 复制脱敏诊断信息（不含卡名 / 正文 / 会话 id / 本机绝对路径）。 */
      function copyDiagnostics(){
        var text = buildDiagnosticText();
        try{
          if(typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function"){
            return navigator.clipboard.writeText(text).then(function(){ set({ lastMsg: t("diag.copied") }); return true; }, function(){ set({ lastMsg: t("diag.copyFailed") }); return false; });
          }
        }catch(e){}
        set({ lastMsg: t("diag.copyFailed") });
        return Promise.resolve(false);
      }
      /** 0.47.0（Issue #32）：工坊亮 / 暗主题（Soft UI Evolution）。纯本地偏好，不写宿主。 */
      function setTheme(v){
        var next = v === "dark" ? "dark" : "light";
        try{ localStorage.setItem("dsh-cc-studio-theme", next); }catch(e){}
        // 0.47.0：同时写到 documentElement（CSS 以 html[data-cc-theme="dark"] .cc-scope 为准），
        // 这样即便胶囊与工坊不在同一个 store 实例里，切换主题后所有 .cc-scope 元素也会一起变色。
        try{ if(typeof document !== "undefined" && document.documentElement && document.documentElement.dataset) document.documentElement.dataset.ccTheme = next; }catch(e){}
        set({theme: next});
      }
      function toggleTheme(){ setTheme(state.theme === "dark" ? "light" : "dark"); }
