    // ══════════════════════════════════════════════════════════════════
    // [S1] 基础设施 —— 宿主 RPC（信封 + 传输失败可见）与客户端诊断日志
    // ══════════════════════════════════════════════════════════════════

    var module={exports:{}}; var exports=module.exports;
    Object.defineProperty(exports, Symbol.toStringTag,{value:"Module"});
    var React=require("react");
    var name="dsh-cc-studio";
    // 0.27.0：RPC 走官方 `/api` 共享通道上的 exact Fetch route —— 认证与请求体由 Connection
    // 托管，所以客户端不再依赖 connection 服务（保留 slots / locale）。
    var inject=["slots","locale"];
    var RPC_PATH="/api/cc-studio";
    /** 信封里的 rpcId：服务端只回显，客户端 mint（与 client-connection 的纪律一致）。 */
    function newRpcId(){
      try{ if(typeof crypto!=="undefined" && crypto && typeof crypto.randomUUID==="function") return crypto.randomUUID(); }catch(e){}
      return "cc-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10);
    }
    /**
     * 宿主 RPC（0.27.0）：官方 `/api` 共享通道上的 exact Fetch route。
     * 认证（Host/Origin 围栏 + 会话 cookie）与请求体读取/上限都由 Connection 负责。
     * 返回值形状与旧 `ctx.connection.rpc.call` 一致（result 对象），所有调用点零改动。
     * 定义在 factory 级：createStore（写草稿/读草稿）与 apply（轮询）都要用。
     *
     * 0.27.3：失败不再是「静默的一个 ok:false」—— 传输层失败（HTTP 非 2xx / 非信封 / 网络异常）
     * 会通知所有订阅者（createStore 把最近一次失败放进 `rpcError`，工坊顶部据此显示横幅）。
     * 为什么必须可见：0.27.0 之后一旦客户端与宿主失联（页面没跟上新进程、dsh-app 协议没转发、
     * cookie 失效），界面会照常渲染本地草稿、库列表显示 0、删除/保存全部「点了没反应」——
     * 用户看到的就是「删不干净」，而我们这边一点日志都没有（实测：磁盘两天零写入）。
     */
    var rpcFailureWatchers = [];
    function onRpcFailure(fn){ rpcFailureWatchers.push(fn); }
    function notifyRpcFailure(info){
      for(var i=0;i<rpcFailureWatchers.length;i++){ try{ rpcFailureWatchers[i](info); }catch(e){} }
    }
    function notifyRpcOk(){
      for(var i=0;i<rpcFailureWatchers.length;i++){ try{ rpcFailureWatchers[i](null); }catch(e){} }
    }
    function rpc(endpoint, args, silent){
      var t0 = Date.now();
      var body = JSON.stringify({
        type:"client-request", rpcId:newRpcId(), method:endpoint,
        payload:{ args: args||{} },
      });
      return fetch(RPC_PATH, {
        method:"POST", credentials:"same-origin",
        headers:{ "content-type":"application/json" }, body: body,
      }).then(function(res){
        return res.text().then(function(text){
          var msg = null;
          try{ msg = JSON.parse(text); }catch(e){}
          if(msg && msg.type==="server-response" && msg.result){
            // 端点自己回的 ok:false（校验失败 / 锁 / 找不到卡……）不算传输失败：连得上，只是这次不行。
            notifyRpcOk();
            if(!silent){
              var failed = msg.result.ok === false;
              ccLog(failed ? "info" : "debug", "rpc", { ep: endpoint, ok: !failed, ms: Date.now()-t0,
                code: failed ? String((msg.result.error && (msg.result.error.details && msg.result.error.details.code || msg.result.error.code)) || "") : undefined });
            }
            return msg.result;
          }
          notifyRpcFailure({ endpoint:endpoint, code:"transport/http-"+res.status, status:res.status });
          if(!silent) ccLog("error", "rpc.transport", { ep: endpoint, status: res.status, ms: Date.now()-t0 });
          return { ok:false, error:{ code:"transport/http-"+res.status, message:"RPC failed (HTTP "+res.status+")", details:{} } };
        });
      }).catch(function(e){
        notifyRpcFailure({ endpoint:endpoint, code:"transport/network", status:0, message:String((e&&e.message)||e) });
        if(!silent) ccLog("error", "rpc.network", { ep: endpoint, msg: String((e&&e.message)||e), ms: Date.now()-t0 });
        return { ok:false, error:{ code:"transport/network", message:String((e&&e.message)||e), details:{} } };
      });
    }
    // ———————————————— 诊断日志（0.28.0）————————————————
    // 客户端只做「等级过滤 + 排队 + 批量上报」，落盘在宿主（<DSH_HOME>/cc-logs/cc-studio.log）。
    // 等级表必须与宿主 lib/log.js 逐字一致（tests/log.test.mjs 比对两处）。
    // 铁律：**只记结构信息**（端点 / id 前 8 位 / 错误码 / 耗时），卡名与正文绝不进来 ——
    // 用户会把日志直接贴给作者，日志里出现他的卡名或正文就等于泄露。
    var LOG_RANK={ off:0, error:1, warn:2, info:3, debug:4 };
    var ccLogLevel="info";
    var ccLogQueue=[];
    var ccLogTimer=null;
    function setClientLogLevel(level){
      var v=String(level||"").toLowerCase();
      ccLogLevel=Object.prototype.hasOwnProperty.call(LOG_RANK,v)? v : "info";
      return ccLogLevel;
    }
    function clientLogLevel(){ return ccLogLevel; }
    /** 记一条客户端日志。等级不够直接丢；任何异常都被吞掉（日志不能成为故障源）。 */
    function ccLog(level, event, data){
      try{
        var lv=String(level||"info").toLowerCase();
        if(!Object.prototype.hasOwnProperty.call(LOG_RANK,lv) || lv==="off") return;
        if(LOG_RANK[lv] > LOG_RANK[ccLogLevel]) return;
        ccLogQueue.push({ level:lv, event:String(event||"client"), data:data||null, ts:Date.now() });
        if(ccLogQueue.length > 400) ccLogQueue.splice(0, ccLogQueue.length-400);
        if(ccLogTimer===null){
          ccLogTimer=setTimeout(function(){ ccLogTimer=null; flushLogs(); }, 1500);
        }
      }catch(e){}
    }
    /** 批量上报（静默 RPC：失败不重试、不再产生日志 —— 否则上报日志本身会制造日志风暴）。 */
    function flushLogs(){
      try{
        if(!ccLogQueue.length) return Promise.resolve();
        var batch=ccLogQueue.splice(0, Math.min(200, ccLogQueue.length));
        return rpc("cc_log", { entries: batch }, true).catch(function(){});
      }catch(e){ return Promise.resolve(); }
    }
    /** id 只记前 8 位：足够定位，又不至于把整条 id 写进用户要贴出来的日志。 */
    function id8(v){ return v ? String(v).slice(0, 8) : ""; }
    /** 立即上报（页面隐藏 / 导出日志 / 关闭工坊时调用）。 */
    function flushLogsNow(){
      try{ if(ccLogTimer!==null){ clearTimeout(ccLogTimer); ccLogTimer=null; } }catch(e){}
      return flushLogs();
    }
    // 原生 <select> 展开后的 option 列表不继承页面配色（深色模式下呈白底浅字、读不出来）。
    // option 无法用 inline style 逐个维护，这里补一条跟随主题变量的全局规则。
    (function(){
      try{
        var st=document.createElement("style");
        st.setAttribute("data-dsh-cc-studio","select-theme");
        st.textContent=[
          "select option{background-color:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}",
          "select option:checked{background-color:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-weight:600}",
          "select option:disabled{color:var(--dsw-alias-label-secondary)}"
        ].join("");
        (document.head||document.documentElement).appendChild(st);
      }catch(e){}
    })();
