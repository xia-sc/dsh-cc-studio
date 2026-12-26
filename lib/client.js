/**
 * @xia-sc/dsh-cc-studio — browser half
 * ⚠️ 本文件是**拼接产物**：由 `src/client/*.js` 按文件名顺序拼接而成（`npm run build:client`）。改代码请改 `src/client/`，别手改 `lib/client.js`。
 * 融合形态：dock 胶囊常驻（默认收起）+ 点击展开为 overlay 工坊（侧边按需展开/全屏沉浸）
 * 仅 require seed 词 react / cordis 等；客户端源码是一个共享作用域的 closure factory。
 *
 * ── 文件地图（改之前先看这里；用标记定位，不写行号，永不失效）──
 *   定位：`src/client/` 里按 `S7.3` 找（`node scripts/read-section.mjs S7.3` 直接打印那一段）
 *   [S1] 基础设施 · [S2] i18n 词表 · [S3] 纯函数 · [S4] createStore · [S5] 样式/探测/hooks
 *   [S6] Capsule · [S7] Workshop · [S8] SettingsView · [S9] apply
 *   子键：[S2.1-2.2] 词表 · [S4.1-4.10] store · [S5.1-5.3] 样式/探测/hooks · [S7.1-7.10] 工坊
 *   改界面先看根目录 CLIENT-MAP.md：只读相关子键那 100–500 行，别通读整个产物。
 *
 * ⚠️ 分区标记的顺序与齐全由 `tests/sections.test.mjs` 钉住。
 */
window.__ModuleLoader__.load({
  id: "@xia-sc/dsh-cc-studio", // 必须等于宿主图里的包名（dsh-client-modules 会精确匹配，写错抛 "loaded without registering"）
  factory: (require) => {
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
    // ══════════════════════════════════════════════════════════════════
    // [S2] i18n 词表 —— zh / en（纯数据，改文案只看这里）
    // ══════════════════════════════════════════════════════════════════

    var NS="dshCcStudio";
    // [S2.1] zh 词表 —— 中文文案全量（改文案先 rg 键名，如 "workshop.overview"；不要逐行读整张表）
    var zh={
      "capsule.open":"🎭 角色卡工坊",
      "capsule.exported":"已导出",
      "capsule.draft":"草稿",
      "capsule.expanded":"已展开",
      "capsule.collapseHint":"点击展开",
      "capsule.slotWarn":"⚠ 草稿槽不一致",
      "preset.ccLabel":"CC 模式",
      "panel.title":"角色卡工坊",
      "panel.subtitle":"CCv3 · 从点子到可导入卡",
      "panel.badge":"dsh-cc-studio · 融合",
      "build.stale":"检测到已安装新版本 {disk}，当前运行 {build}；请重启 dsh（或刷新页面）后生效",
      "settings.log.buildInfo":"插件版本",
      "settings.log.copyDiag":"复制诊断信息",
      "diag.title":"dsh-cc-studio 诊断信息",
      "diag.build":"插件 build",
      "diag.diskVersion":"磁盘已安装版本",
      "diag.needsReload":"需要重启生效",
      "diag.platform":"平台",
      "diag.mode":"运行模式",
      "diag.modeCc":"CC 模式",
      "diag.modeNormal":"普通模式",
      "diag.dataDirs":"数据目录",
      "diag.footer":"（已脱敏：不含卡名、正文、会话 id 与本机绝对路径）",
      "diag.copied":"诊断信息已复制",
      "diag.copyFailed":"复制失败：当前环境不支持剪贴板，请手动选择文本复制",
      "diag.yes":"是",
      "diag.no":"否",
      "step.world":"世界观",
      "step.char":"角色",
      "step.lore":"世界书",
      "step.export":"导出",
      "step.overview":"总览",
      "step.greetings":"开场与示例",
      "step.rel":"关系与分组",
      "step.book":"共享世界书",
      "step.world.desc":"年表/势力/地理/力量/日常",
      "step.char.desc":"六件套 · 标签 · 作者",
      "step.lore.desc":"条目 · 预算 · 触发词",
      "step.overview.desc":"进度 · 统计 · 快捷动作",
      "step.greetings.desc":"首条 · 备选 · 群聊 · 示例",
      "step.rel.desc":"图谱 · 成员 · 渲染",
      "step.book.desc":"一组一份 · 去重",
      // —— 0.9.0 共享世界书（组级）——
      "workshop.rel.edit":"编辑",
      "workshop.rel.editTitle":"编辑关系",
      "workshop.rel.addTitle":"添加关系",
      "workshop.rel.typeLabel":"类型",
      "workshop.rel.dirLabel":"方向",
      "workshop.rel.myCard":"当前卡",
      "book.title":"共享世界书",
      "book.hint":"一组一份：世界设定（年表/势力/地理/力量/日常）放这里，成员卡里只留角色私有条目。导出有两种：CCv3 独立世界书（lorebook_v3，给支持该规范的客户端绑成全局世界书）与 SillyTavern 世界书（ST 的导入接口只认 {entries:{…}} 形态，直接把 CCv3 那份拖进去会报 Bad Request）。",
      "book.noGroup":"共享世界书是按分组存放的：先在「已存角色」列表里建一个分组，并把成员卡拉进去。",
      "book.empty":"这个分组还没有共享世界书。",
      "book.name":"书名",
      "book.desc":"备注",
      "book.depth":"扫描深度",
      "book.budget":"token 预算",
      "book.tokens":"约 {n} token",
      "book.entries":"条目 · {n}",
      "book.groups":"共 {n} 组",
      "book.constant":"常驻",
      "book.dupTitle":"成员卡之间的重复条目",
      "book.dupNone":"成员卡之间没有内容重复的条目。",
      "book.dupItem":"{n} 张卡都有 · 可省 {chars} 字符",
      "book.dupMismatch":"名字/触发词不一致",
      "book.promote":"提升到共享书",
      "book.promoteHint":"把这 N 条搬进共享书，并从每张卡里删掉 —— 导出前先做这一步，卡里就不再有重复。",
      "book.promotePreview":"将提升 {n} 条、从各卡共删 {m} 条重复",
      "book.promoteDone":"已提升 {n} 条（删掉 {m} 条重复）",
      "book.promoteSyncedDraft":"已同步当前草稿，删掉 {n} 条重复（否则保存时会把它们写回去）",
      "book.exportBook":"导出共享世界书 JSON",
      "book.exported":"已导出 {name}",
      "book.exportedSt":"已导出 SillyTavern 世界书「{name}」—— 在 SillyTavern 里「世界信息 → 导入」选它即可",
      "book.applyCard":"合并进当前卡",
      "book.applyDone":"已往当前卡补了 {n} 条",
      "book.applyNone":"当前卡已包含这本共享书的全部条目。",
      "book.entryName":"条目名",
      "book.entryKeys":"触发词（逗号分隔）",
      "book.entryContent":"内容（可带 @@position / @@depth / @@activate 等装饰器）",
      "book.refresh":"刷新",
      "book.saved":"已保存（rev {rev}）",
      // —— 0.9.0 导出页的共享书块 ——
      "export.book.title":"共享世界书",
      "export.book.hint":"当前卡所属分组的共享设定可以单独导出：CCv3 独立世界书给支持 lorebook_v3 的客户端当全局世界书；SillyTavern 世界书是 ST 原生形态（{entries:{…}}）—— ST 的导入接口只认这一种，拖 CCv3 那份进去会报 Bad Request。ST 里的顺序是**先导世界书、再导卡**：卡会自动带上绑定（data.extensions.world）；卡内私有条目还要在 ST 里点一次 Import Card Lore 才生效。",
      "export.stWorldBound":"已写入 SillyTavern 世界书绑定「{name}」",
      "export.close":"关闭导出",
      "export.book.loading":"正在读取这张卡所属分组的共享世界书…",
      "export.book.none":"当前卡不在任何分组里，或这个分组还没有共享世界书。",
      "export.book.button":"⬇ CCv3 独立世界书",
      "export.book.buttonSt":"⬇ SillyTavern 世界书",
      "export.book.merge":"导出 JSON 时把共享条目并入这张卡（给不支持全局世界书的客户端）",
      "export.book.merged":"（已并入 {n} 条共享条目）",
      "action.expand":"✦ AI 扩写",
      "action.validate":"校验",
      "action.refreshDraft":"⟳ 刷新",
      "action.refreshDraftHint":"从宿主重新拉取草稿：LLM 写完但工坊里还是旧版本时点它（默认每 4 秒自动同步，间隔在设置里调）",
      "action.refreshing":"刷新中…",
      "action.exportJson":"⬇ JSON",
      "action.exportPng":"⬇ PNG",
      "action.embedPng":"⬆ 写入 PNG",
      "action.exportCharx":"⬇ CHARX",
      "action.generating":"生成中…",
      "action.writing":"写入中…",
      "action.validating":"校验中…",
      "action.close":"收起",
      "action.backToSide":"返回胶囊",
      "action.refresh":"刷新",
      "action.clear":"清空",
      "action.nextChar":"下一步 → 角色细化",
      "action.addEntry":"+ 新增条目",
      "action.done":"完成",
      "action.cancel":"取消",
      "action.closeX":"× 关闭",
      "hint.capsule":"CC 模式下自动出现；风格标签已支持自定义输入，回车添加",
      "hint.pollOff":"已关闭：CC 模式下不再自动拉取，胶囊需手动进工坊才同步。",
      "hint.pollOn":"每 {n} 秒拉取一次草稿，LLM 写入后胶囊自动同步。可设 0 关闭。",
      "settings.title":"角色卡工坊",
      "settings.desc":"CCv3 角色卡 + Lorebook Decorator + CBS 辅助，融合形态：胶囊常驻，侧边按需展开，全屏沉浸编辑。支持 JSON/PNG(tEXt ccv3)/CHARX(ZIP) 导入导出。",
      "settings.status.title":"当前状态",
      "settings.status.count":"已存角色：",
      "settings.status.suffix":"个",
      "settings.status.path":"（落盘 ~/.dsh/cc-library）",
      "settings.status.hint":"CC 模式：切换到 CC 预设后，输入框上方出现胶囊，点开即是融合工坊（五维/角色/世界书/导出 + 已存侧栏 + 实时预览）。",
      "settings.status.spec":"规范：",
      "settings.status.impExp":"导入/导出：JSON / PNG(tEXt ccv3) / CHARX(ZIP card.json)，侧边栏 ★ 保存/载入/导出/删除。",
      "settings.status.refresh":"刷新已存列表",
      "settings.behavior.title":"工坊默认行为（本地保存）",
      "settings.behavior.pollTitle":"CC 模式心跳同步",
      "settings.behavior.interval":"间隔",
      "settings.behavior.seconds":"秒",
      "settings.behavior.reset":"重置 4s",
      "settings.behavior.autoValidate":"导入后自动校验",
      "settings.behavior.autoValidateDesc":"导入 JSON 后自动调 validate 刷新右上角 通过/未通过 徽标。",
      "settings.behavior.autoSave":"导入后自动 ★ 保存",
      "settings.behavior.autoSaveDesc":"导入后自动落盘到 ~/.dsh/cc-library（新建 ID），省去再点保存。",
      "settings.behavior.storageHint":"存储键 localStorage:dsh-cc-studio-settings，切预设/会话间共享。",
      // —— 0.11.0 LLM 草稿锁（创作保护 / 只读 / 只读预览）——
      "lock.bar.active":"🔒 LLM 正在创作「{name}」· 工坊只读 · 最后写入 {n} 分钟前",
      "lock.bar.activeHint":"创作完成后让 LLM 调用 cc_release_draft 释放草稿锁；或到设置里关闭「LLM 创作保护（草稿锁）」。",
      "lock.bar.stale":"⏳ LLM 已有 {n} 分钟未写入 · 草稿已自动解锁（LLM 再写会重新锁定）",
      "lock.bar.preview":"👁 预览「{name}」· 未载入，LLM 的草稿未受影响",
      "lock.bar.previewHint":"退出预览即可回到 LLM 正在写的草稿；继续载入别的卡只会切换预览，不会覆盖草稿。",
      "lock.preview.exit":"退出预览",
      "lock.msg.writeBlocked":"LLM 正在创作，本次修改未写入。",
      "lock.msg.loadedPreview":"已进入预览：「{name}」· 草稿未被覆盖",
      "lock.msg.importedPreview":"已进入预览：{k} 卡「{name}」· 草稿未被覆盖",
      "lock.msg.exitPreview":"已退出预览，回到 LLM 草稿",
      "lock.msg.draftLockOff":"「LLM 创作保护」已关闭：载入/导入会直接覆盖草稿（旧行为）",
      "settings.behavior.draftLock":"LLM 创作保护（草稿锁）",
      "settings.behavior.draftLockDesc":"LLM 写草稿时工坊只读，载入/导入只进入预览；关闭后完全恢复旧行为。",
      "settings.log.title":"诊断日志",
      "settings.log.level":"日志等级",
      "settings.log.levelDesc":"出问题时先把等级调到「信息（推荐）」再复现一次，然后点「导出日志」把文件发给我。日志只记端点、id 前 8 位、错误码与耗时 —— 不含卡名与卡内正文。",
      "settings.log.level.off":"关闭",
      "settings.log.level.error":"仅错误",
      "settings.log.level.warn":"警告 + 错误",
      "settings.log.level.info":"信息（推荐）",
      "settings.log.level.debug":"调试（最详细，轮询也记）",
      "settings.log.dir":"日志目录",
      "settings.log.size":"当前文件 {n} 字节",
      "settings.log.refresh":"刷新状态",
      "settings.log.export":"⬇ 导出日志",
      "settings.log.exportHint":"导出的 .log 不含卡名与卡内容，可直接发给我。",
      "settings.log.exported":"日志已导出",
      "settings.log.exportFailed":"导出日志失败：{msg}",
      "settings.tips.title":"使用提示",
      "settings.tips.body":"1. 切换 CC 模式 → 2. 让 LLM 按 6 步走（角色→五维→世界书≥5→问候语→validate）→ 3. 在工坊校验/导出或侧边栏保存。",
      "settings.language.title":"语言 / Language",
      "settings.language.desc":"跟随系统语言，或在此手动切换（立即生效，持久化到设置）。",
      "settings.language.zh":"中文",
      "settings.language.en":"English",
      "settings.language.followSystem":"跟随系统",
      "workshop.char.sixTitle":"角色细化 — 六件套",
      "workshop.char.openingTitle":"开场与示例",
      "workshop.world.title":"世界观 5维（Q2-B 深度问卷）",
      "workshop.world.hint":"每维填 1-2 句即可，CC 模式下 LLM 会通过工具引导你补全，并自动生成带 @@decorator 的 Lorebook。点击卡片预览可展开大框，适合长文编辑。",
      "workshop.world.empty":"（空）点击右上“展开编辑”填写，支持多行长文",
      "workshop.field.empty":"未填写",
      "workshop.world.previewHint":"预览（点击卡片或按钮展开大框编辑）",
      "workshop.world.edit":"⛶ 编辑",
      "workshop.world.fill":"＋ 填写",
      "workshop.world.timeline":"① 年表 Timeline",
      "workshop.world.factions":"② 势力 Factions",
      "workshop.world.geo":"③ 地理 Geography",
      "workshop.world.power":"④ 力量 Power",
      "workshop.world.daily":"⑤ 日常 Daily",
      "workshop.world.detailTitle":"大框编辑",
      "workshop.world.chars":"{n}字",
      "workshop.world.charsHint":"{n} 字｜失焦自动保存，关闭即生效",
      "workshop.world.placeholder":"在此粘贴或撰写长文，实时同步到草稿…",
      "workshop.lore.title":"世界书 Lorebook",
      "workshop.lore.empty":"还没有条目",
      "workshop.lore.addHint":"CC 模式下由 LLM 通过工具自动添加",
      "workshop.lore.removePriority":"移除 priority",
      "workshop.lore.enabled":"启用",
      "workshop.lore.delete":"删除",
      "workshop.lore.constant":"constant",
      "workshop.export.title":"校验与导出 — JSON / PNG / CHARX",
      "workshop.export.passed":"✓ 校验通过",
      "workshop.export.failed":"✗ 校验未通过",
      "workshop.export.hint":"PNG=tEXt ccv3 · CHARX=ZIP card.json",
      "workshop.export.hint2":"⬇ PNG=1x1底图 · ⬆ 写入=选本地PNG写入ccv3 · CHARX=ZIP",
      "workshop.export.currentHint":"导出的是当前工坊里的角色卡；要导出某张已存角色，请先在「已存角色」列表里载入它",
      "workshop.export.savedCardHint":"正在导出已存角色「{name}」：只读这份卡，导出不会改动当前工坊草稿，也不要求先载入",
      "workshop.export.creatorNotes":"creator_notes / 多语言",
      "workshop.export.creationDate":"creation_date",
      "workshop.export.modificationDate":"modification_date（导出自动刷新）",
      "workshop.draft.fresh":"⚠️ 当前是空白新草稿（新建或删除当前卡后，也可能是 host 重启后的新会话）。在工坊或对话中继续编辑前，请确认这是预期中的新建；如需继续旧卡请从「已存角色」列表载入。",
      "workshop.draft.recovered":"已从磁盘自动恢复草稿（host 重启后恢复），creation_date={date}。可继续编辑，下次写入后此提示消失。",
      "workshop.slot.mismatch":"⚠ 草稿槽不一致：本次读到的是 `{got}` 槽，而当前会话是 `{want}`。为防止把别的槽画成你的草稿，本次内容未渲染；下一次轮询会按当前会话重新读取。",
      "workshop.slot.recover":"发现另一份已落盘草稿：{name}（{n} 条 lore，槽 {key}）。如果这就是本会话此前写入的内容，可一键迁入当前会话槽 —— 内容没有丢，只是被写进了另一把 key。",
      "workshop.slot.migrateOne":"迁入 {key}（{n} 条 lore）",
      "workshop.slot.migrated":"已把槽 {key} 的内容迁入当前会话（{n} 条 lore）。",
      "workshop.slot.migrateFailed":"迁移草稿槽失败",
      "workshop.preview.title":"实时 CCv3 预览",
      "workshop.preview.cbsTitle":"CBS 速查",
      "workshop.preview.cbsHint":"大小写不敏感，逗号用 \\, 转义。",
      "workshop.library.title":"已存角色",
      "workshop.library.collapsed":"已存 {n}",
      "workshop.library.loaded":"已载入 ID:{id} · 再次保存将更新此卡",
      "workshop.library.notLoaded":"未载入（保存将新建 ID）",
      "workshop.library.import":"⬆ 导入 JSON/PNG/CHARX",
      "workshop.library.importHint":"支持 .json/.png/.charx · 导入后 ★ 保存",
      "workshop.library.update":"↻ 更新",
      "workshop.library.save":"★ 保存当前",
      "workshop.library.rename":"重命名",
      "workshop.library.renameTitle":"重命名",
      // —— 0.8.0 人物关系图谱 / 群聊分组 ——
      "workshop.group.all":"全部",
      "workshop.group.none":"未分组",
      "workshop.group.summary":"{n} 卡 / {m} 关系",
      "workshop.group.newGroup":"＋ 新建分组",
      "workshop.group.empty":"（空）",
      "workshop.group.needRestart":"宿主半还是旧代码（这些按钮要重启 dsh 才生效）：请退出并重新打开桌面应用 / 重启 dsh web，然后刷新页面",
      "workshop.group.assign":"组",
      "workshop.group.set":"已归组",
      // —— 0.39.0 分组管理（左栏头部入口）：新建 / 重命名 / 删除集中到一处 ——
      "workshop.group.manageTitle":"分组管理",
      "workshop.group.manageTip":"管理分组：新建 / 重命名 / 删除",
      "workshop.group.adminNewPlaceholder":"新分组名称（同一世界观的角色放一组）",
      "workshop.group.adminCreate":"新建",
      "workshop.group.adminEmpty":"还没有分组。可以在上面输入名称新建一个。",
      "workshop.group.adminMeta":"{n} 张卡",
      "workshop.group.adminBook":"共享书 {n} 条",
      "workshop.group.adminRename":"重命名",
      "workshop.group.adminRenameTip":"给这个分组改个名字",
      "workshop.group.adminDeleteTip":"删除这个分组（关系与共享世界书会一并删除；卡不会删，只会离组）",
      "workshop.group.adminHint":"删除分组不会删除卡，只会让卡离开该组；该组的关系与共享世界书会一并删除，且不可恢复。",
      "workshop.group.adminSave":"保存",
      "workshop.group.adminCancel":"取消",
      "workshop.group.adminRenamed":"已重命名分组「{name}」",
      "workshop.group.adminDeleted":"已删除分组「{name}」",
      "workshop.group.adminCreated":"已新建分组「{name}」",
      "workshop.rel.title":"人物关系",
      "workshop.rel.open":"关系",
      "workshop.rel.pickGroup":"先在分组选择器里选一个具体分组（「全部 / 未分组」下没有可编辑的关系）。",
      "workshop.rel.pickGroupShort":"选择分组",
      "workshop.rel.noGroup":"未选分组",
      "workshop.rel.members":"成员卡",
      "workshop.rel.noMember":"（还没有卡入组 —— 用卡片行上的「组」按钮把同一世界观的卡拉进来）",
      "workshop.rel.edges":"关系",
      "workshop.rel.noEdge":"（还没有关系：用下面的表单加一条，或让模型用 cc_patch_relations 批量建）",
      "workshop.rel.add":"添加关系",
      "workshop.rel.addNode":"＋ NPC",
      "workshop.rel.nodePrompt":"NPC 名字（没有独立角色卡的人物，例如「柳长老」）",
      "workshop.rel.from":"从",
      "workshop.rel.to":"到",
      "workshop.rel.strength":"强度",
      "workshop.rel.direction":"方向",
      "workshop.rel.dirMutual":"对等",
      "workshop.rel.dirOneWay":"单向",
      "workshop.rel.note":"备注",
      "workshop.rel.check":"体检",
      "workshop.rel.render":"渲染到当前卡",
      "workshop.rel.rendered":"已把 {n} 条关系写进当前卡（记得「保存当前」才会落库）",
      "workshop.rel.checkResult":"体检：{n} 个问题",
      "workshop.rel.checkOk":"体检通过：没有结构性问题",
      "workshop.rel.checkStats":"体检：{e} 个错误 · {w} 个警告",
      "workshop.rel.checkPass":"体检通过：没有发现问题",
      "workshop.consistency.title":"设定铁律 {n} 条",
      "workshop.consistency.derived":"自动派生",
      "workshop.consistency.ok":"一致性检查通过：没有长度/同实体/覆盖问题",
      "workshop.empty.title":"还没有角色卡",
      "workshop.empty.hint":"在对话里描述一个点子（一句话就够），模型会按 6 步把它写成完整的 CCv3 卡；也可以导入已有卡，或从「已存角色」列表里载入。",
      "workshop.empty.start":"让模型开始写",
      "workshop.empty.startPrompt":"我想做一张角色卡。先问我几个问题（想要的气质、世界观、和我的关系），问完再开始写。",
      "workshop.empty.startDisabled":"需要在 CC 模式的会话里才能让模型开始写",
      "workshop.empty.import":"导入 JSON / PNG / CHARX",
      "workshop.empty.library":"看已存角色",
      "workshop.empty.hint2":"模型写完会自动保存到角色库，切卡不会再丢。",
      "workshop.audit.title":"体检",
      "workshop.audit.summary":"{e} 个错误 · {w} 个提示",
      "workshop.audit.anchor":"时间锚定",
      "workshop.audit.hook":"未结案钩子",
      "workshop.audit.canon":"设定铁律",
      "workshop.audit.lore":"世界书",
      "workshop.audit.other":"其他",
      "workshop.audit.goto":"自己改",
  "workshop.audit.structure":"结构",
  "workshop.audit.howto":"这样改",
  "workshop.audit.notRun":"还没有体检结果。",
  "workshop.audit.canExport":"可以导出",
  "workshop.audit.cannotExport":"有 {n} 个必须修",
  "workshop.audit.allOk":"全部通过：没有发现问题",
  "workshop.audit.more":"还有 {n} 条",
  "workshop.audit.seeOverview":"详细分组与每条修法在「总览」章节。",
  "workshop.audit.rerun":"重新体检",
  "workshop.fix.anchor-system-missing":"到「角色」章节填 system_prompt，并保留 [时间：…] 锚定格式（照时间模板改）",
  "workshop.fix.anchor-system-format":"在 system_prompt 里补一行 [时间：YYYY-MM-DD HH:mm]",
  "workshop.fix.anchor-post-missing":"到「角色」章节填 post_history_instructions：要求模型生成前先确认当前时间",
  "workshop.fix.anchor-post-format":"在 post_history_instructions 里加一句「生成前先读当前时间」的自检",
  "workshop.fix.anchor-first-missing":"到「开场」章节写 first_mes",
  "workshop.fix.anchor-first-format":"first_mes 开头补 [时间：2026-11-12 08:00] 这样的起锚",
  "workshop.fix.canon-missing":"在「世界书」章节补设定铁律（≤12 条、每条 ≤40 字），或让模型在 cc_validate 里传 canon",
  "workshop.fix.canon-too-long":"把铁律压到 12 条以内、每条 40 字以内（长的拆进世界书条目）",
  "workshop.fix.canon-duplicate-subject":"同一主体的多条铁律合成一条，只留当前有效的说法",
  "workshop.fix.canon-coverage-gap":"给没被覆盖的条目补一条铁律，或删掉不再需要的条目",
  "workshop.fix.canon-polarity-suspect":"核对铁律与该条目是否一正一反，留下正确的那个",
  "workshop.fix.canon-derived":"铁律是按现有内容自动派生的草案：确认措辞后在 cc_validate 里显式传一份",
  "workshop.fix.canon-stale":"设定改过之后重新生成 canon，再体检一次",
  "workshop.fix.lore-duplicate-name":"两条同名条目删一条或改名 —— 运行时会同时插入、互相打架",
  "workshop.fix.unsettled-hook":"把开场里没结案的细节写成已收尾（如「粥已经喝完」），或干脆删掉",
  "workshop.fix.no-keys":"给条目配关键词，只靠常驻容易永远不触发",
  "workshop.fix.dim-only-keys":"关键词里至少混一个具体的人名/地名/物件名，只有维度名会误触发",
  "workshop.fix.key-not-in-content":"换成正文里真的出现过的词做关键词",
        "workshop.fix.duplicate-keys":"两条条目共用同一关键词会一起插入，其中一个改词或删掉",
        "workshop.fix.world-entry-drift":"五维与对应条目的正文不一致：用 cc_patch_world 重写该维度（会同时重建条目），或直接改条目（会自动回写五维）；两者只保留一份也行，别再各改一半",
  "workshop.fixModel.fixThis":"让模型修",
  "workshop.fixModel.title":"让模型改这张卡",
  "workshop.fixModel.tooltip":"把一条诉求发给模型，由它调工具改草稿",
  "workshop.fixModel.dialogHint":"发给模型：{card} · 当前章节「{section}」。它会先读卡，只改相关字段。",
  "workshop.fixModel.placeholder":"例如：时间锚定那块按标准补一下；世界书里「锁天司」那条太长，压到 40 字以内",
  "workshop.fixModel.send":"发给模型",
  "workshop.fixModel.sending":"正在发送…",
  "workshop.fixModel.sent":"已交给模型：它改完草稿会自动刷新（期间工坊只读）",
  "workshop.fixModel.noSession":"当前没有会话：先打开一个对话再发",
  "workshop.fixModel.noCc":"需要 CC 模式预设：否则模型手里没有工坊工具",
  "workshop.fixModel.noController":"当前部署没有 sessionController，无法把消息发给模型",
  "workshop.fixModel.empty":"消息内容为空",
  "workshop.fixModel.tooLong":"消息太长（上限 4000 字）",
  "workshop.fixModel.sessionGone":"这个会话已经不在了：重新打开后再试",
  "workshop.fixModel.busy":"会话正忙：消息没有进去，过一会儿再试",
  "workshop.fixModel.failed":"发送失败：{msg}",
  "workshop.fixModel.headFix":"【工坊·定点修改】只改下面这一处，不要重写整张卡。",
  "workshop.fixModel.headCustom":"【工坊·按需求修改】按下面这条要求改，只动相关的部分，不要重写整张卡。",
  "workshop.fixModel.card":"目标卡",
  "workshop.fixModel.section":"章节",
  "workshop.fixModel.problem":"问题",
  "workshop.fixModel.refs":"参考",
  "workshop.fixModel.suggest":"建议方向",
  "workshop.fixModel.request":"要求",
  "workshop.fixModel.rules":"要求：",
  "workshop.fixModel.rule1":"先 cc_get_card({digest:true}) 看清现状再动手。",
  "workshop.fixModel.rule2":"只改与这条问题相关的字段 / 条目；其它内容保持原文，不要顺手润色、不要重写整张卡。",
  "workshop.fixModel.rule3":"用对应的写入工具（cc_patch_character / cc_patch_greetings / cc_add_lorebook_entries / cc_patch_lorebook_entry 等）。",
  "workshop.fixModel.rule4":"改完调 cc_validate 复检；同一问题还在就说明原因，不要反复试同一招。",
  "workshop.fixModel.rule5":"最后用一句话告诉我改了什么，不要贴整张卡。",
  "workshop.fixModel.quoteBtn":"让模型改",
  "workshop.fixModel.quoteTooltip":"把选中的这段发给模型，让它只改这一处",
  "workshop.fixModel.quote":"引用原文",
  "workshop.fixModel.quoteAt":"位置",
  "workshop.fixModel.quoteHint":"（先按上面的原文定位这段文字属于哪个字段 / 条目，再只改这一处。）",
      "workshop.rel.saved":"关系已更新（rev {rev}）",
      "workshop.rel.needLoad":"先在「已存角色」里「载入」一张卡：渲染要知道写进哪张卡",
      "workshop.rel.hint":"关系只存在插件侧，不写进 CCv3 字段；「渲染到当前卡」会把它们写进 description 的【关系】段，让分享出去的卡自包含。",
      "rel.type.family":"亲属",
      "rel.type.romance":"恋慕",
      "rel.type.mentor":"师徒",
      "rel.type.friend":"挚友",
      "rel.type.colleague":"同门",
      "rel.type.rival":"竞争",
      "rel.type.enemy":"敌对",
      "rel.type.debt":"恩义",
      "rel.type.superior":"上下级",
      "rel.type.other":"其他",
      "workshop.library.new":"＋ 新建",
      "workshop.library.actions":"操作（导入 / 更新 / 另存 / 改名）",
      "workshop.library.searchPlaceholder":"搜索 名称/标签…",
      "host.bar.failed":"⚠ 与 dsh 的连接失败（{ep} · {code}）",
      "host.bar.failedHint":"角色库、草稿、删除与保存都要经 dsh 才真的生效，现在这些操作都不会落盘。先刷新页面（Ctrl+R）；刷新后仍失败就重启 dsh（插件升级过宿主半时必须重启）。",
      "host.retry":"重试连接",
      "host.retrying":"正在重试连接…",
      "host.bar.orphan":"这份草稿没有对应的角色卡（角色库是空的）",
      "host.bar.orphanHint":"这份草稿没有关联任何已存角色。删卡只会在删到草稿的来源卡时清空它；当前草稿已与库脱钩，要丢弃点「清空草稿」，要留下点「★ 保存当前」保存为新卡。",
      "host.orphanClear":"清空草稿",
      "workshop.library.unreachable":"读不到角色库\n请刷新页面（Ctrl+R）；仍失败请重启 dsh",
      "workshop.library.empty":"还没有已存角色\n去“世界观/角色细化”填好后点“保存当前”",
      "workshop.library.noMatch":"无匹配",
      "workshop.library.load":"载入",
      "workshop.library.export":"导出",
      "workshop.library.exportTip":"打开导出弹层，导出这张已存卡（不需要先载入）",
      "workshop.library.exportJumped":"已打开 ✓",
      "workshop.library.delete":"删除",
      "workshop.library.unnamed":"未命名",
      "workshop.edit.large":"大框编辑",
      "workshop.edit.charsSync":"{n} 字｜输入即同步",
      "workshop.edit.placeholder":"在此编辑长文…",
      "common.spec":"spec: chara_card_v3",
      "common.passed":"✓ 通过",
      "common.failed":"✗ 未通过",
      "common.loreCount":"{n} 条世界书",
      "common.entries":"{n} 条",
      "common.assets":"assets: {n}",
      "common.groupGreetings":"group_only_greetings: {n} 条",
      "common.delete":"删除",
      "common.unknownError":"未知错误",
      "store.validatePassed":"校验通过",
      "store.validateFailed":"校验未通过",
      "store.importedOk":"已导入 {k}：{name} · {n} 条世界书（可在侧边栏 ★ 保存）",
      "store.importedSaved":"已导入并自动保存：{name}",
      "store.importedUpgraded":"{v} 卡已升级为 CCv3",
      "store.errImportFailed":"导入失败：{msg}",
      "store.errReadFileFailed":"读取文件失败",
      "store.parsingJson":"正在解析 JSON…",
      "store.parsingPng":"正在解析 PNG…",
      "store.errPngImportFailed":"PNG 导入失败：{msg}",
      "store.errReadPngFailed":"读取 PNG 失败",
      "store.parsingCharx":"正在解析 CHARX…",
      "store.errCharxImportFailed":"CHARX 导入失败：{msg}",
      "store.errReadCharxFailed":"读取 CHARX 失败",
      "store.exportedJson":"已导出 JSON",
      "store.generatingPng":"正在生成 PNG…",
      "store.exportedPng":"已导出 PNG：{name}",
      "store.errPngExportFailed":"PNG 导出失败：{msg}",
      "store.errImageTooLarge":"图片过大（>12MB）",
      "store.writingPng":"正在写入 PNG：{name}…",
      "store.wrotePng":"已写入 PNG：{name}（已替换旧 ccv3 块）",
      "store.errWritePngFailed":"写入 PNG 失败：{msg}",
      "store.errReadImageFailedWith":"读取图片失败：{msg}",
      "store.errReadImageFailed":"读取图片失败",
      "store.generatingCharx":"正在生成 CHARX…",
      "store.exportedCharx":"已导出 CHARX：{name}",
      "store.errCharxExportFailed":"CHARX 导出失败：{msg}",
      "store.errRollbackFailed":"回滚失败：{msg}",
      "store.newEntryName":"新条目",
      "store.newEntryKey":"关键词",
      "store.newEntryContent":"@@position personality\n新 lore 内容…",
        "store.needName":"请先填写角色名（name）再保存",
        "store.readOnlySave":"当前是只读状态（模型正在创作或正在预览）：改完/确认后再保存，否则会把半成品存进角色库",
      "store.refreshed":"已从宿主重新拉取草稿",
      "store.refreshedPreview":"预览中：已拉取最新草稿，退出预览后显示",
      "store.refreshNoSession":"还没有会话 id，无法拉取草稿",
      "store.refreshFailed":"刷新失败，请稍后再试",
      "store.unsavedBeforeLoad":"当前角色卡还没保存到角色库。\n\n「确定」= 先保存再切换；「取消」= 不保存，继续问是否直接切换。",
      "store.unsavedConfirmOverwrite":"直接切换会覆盖当前草稿（上一份已自动备份到 cc-drafts/backups，保留 20 份）。确定切换？",
      "store.unsavedImport":"当前草稿还没保存到角色库，导入会覆盖它（上一份已自动备份）。继续导入？",
      "store.unsavedNoConfirm":"当前环境拿不到确认框，操作已取消（草稿未改动）。",
      "store.updated":"已更新：{name}",
      "store.savedToSidebar":"已保存到侧边栏：{name}",
      "store.errSaveFailed":"保存失败",
      "store.switchedNew":"已切换为新卡（保存将新建）",
      "store.confirmClear":"确定清空当前角色卡的全部内容？\n\n已存角色里的存档不受影响，此操作不可撤销。",
      "store.cleared":"已清空当前角色卡（已存角色未动）",
      "store.loadedCard":"已载入：{name} · {n} 条世界书（ID:{id}，再次保存将更新此卡）",
      "store.errLoadFailed":"载入失败",
      "store.confirmDelete":"确定删除该角色？此操作不可撤销。",
      "relations.confirmDeleteGroup":"确定删除这个分组？分组里的节点与关系、以及该组的共享世界书（若有）会一起删掉，且不可恢复。成员卡不会被删除，只会离开这个组。",
      "book.dupBook":"另有 {n} 条在成员卡里与共享书逐字重复（回填进卡的副本）—— 提升时会一并清掉卡里那几份，不会再往书里加。",
      "store.deleted":"已删除",
      "store.errDeleteFailed":"删除失败",
      "workshop.library.deletedTitle":"最近删除",
      "workshop.library.restoreDeleted":"恢复",
      "store.confirmDeletePreviewTitle":"确定删除已存角色「{name}」（库 id：{id}）？",
      "store.confirmDeletePreviewEntries":"· 世界书：{n} 条",
      "store.confirmDeletePreviewGroups":"· 分组 / 共享书：{groups}",
      "store.confirmDeletePreviewRelations":"· 人物关系：涉及 {nodes} 个节点、{edges} 条边（节点降级为 orphan 并保留、边保留）",
      "store.confirmDeletePreviewDraft":"· 当前草稿：{draft}",
      "store.delete.draftWillClear":"正是这张卡 —— 删除后当前草稿会清空为空白草稿并释放草稿锁",
      "store.delete.draftKept":"不是这张卡 —— 当前草稿内容保持不变",
      "store.delete.groupsNone":"未加入分组",
      "store.delete.sharedBookSuffix":"（共享书 {n} 条，保留）",
      "store.confirmDeletePreviewBackup":"删除前会自动保存一份可恢复快照，可在「最近删除」里恢复；点取消不会改动任何内容。",
      "store.confirmDeletePreviewRemaining":"删除后角色库剩余：{n} 张",
      "store.deletedBackup":"已删除；可在「最近删除」里恢复",
      "store.restoredBackup":"已从快照恢复",
      "store.errRestoreFailed":"恢复失败",
      "store.needLoadFirst":"请先载入一张卡后再重命名",
      "store.promptRename":"输入新名称",
      "store.renamed":"已重命名为：{name}",
      "store.errRenameFailed":"重命名失败",
      "store.saving":"更新中…",
      "store.savingNew":"另存中…",
      "workshop.greeting.entryLabel":"{title} · 第 {n} 条",
      "workshop.greeting.add":"＋ 新增一条",
      "workshop.greeting.atMax":"已达 {max} 条上限",
      "workshop.greeting.empty":"（暂无，点「＋ 新增一条」）",
      "workshop.greeting.altTitle":"alternate_greetings",
      "workshop.greeting.altHint":"建议 ≥2 条",
      "workshop.greeting.groupTitle":"group_only_greetings *必填",
      "workshop.greeting.groupHint":"建议 ≥1 条",
      "workshop.field.nickname":"nickname（{{char}} 用）",
      "workshop.field.tags":"tags（逗号分隔）",
      "workshop.field.creator":"作者（creator）",
      "workshop.field.mesExample":"mes_example（{{user}}/{{char}}）",
      "workshop.edit.title":"{title} · 大框编辑",
      "workshop.edit.fallbackTitle":"编辑",
      "workshop.library.expand":"展开已存角色",
      "workshop.library.collapse":"收起",
      "workshop.library.loreLine":"{n} 条世界书",
      "workshop.library.saveTip":"保存当前草稿（{name}）",
      "workshop.library.noCcHint":"切换到 CC 模式让 LLM 引导填充",
      "workshop.preview.cbsComment":"{{// 注释}}",
      "workshop.field.depthNote":"Character's Note（ST 每轮注入）",
      "workshop.field.depthHint":"只读 · 由 CC 模式写入",
      "st.title":"导入到 {label}",
      "st.online":"在线",
      "st.offline":"未检测到",
      "st.probing":"检测中…",
      "st.needAuth":"需要认证",
      "st.forbidden":"被拒绝",
      "st.probe":"重新检测",
      "st.hint":"检测到本机 SillyTavern 在线后，可把当前导出的卡与共享世界书直接推进去：先导书、后导卡，卡会自动绑定这本书。",
      "st.showAuth":"认证（可选）",
      "st.hideAuth":"收起认证",
      "st.user":"用户名",
      "st.pass":"密码（不保存）",
      "st.import":"开始导入",
      "st.importing":"导入中…",
      "st.imported":"已导入：{card} · 世界书 {world}",
      "st.overwrite":"ST 已有同名世界书时覆盖",
        "st.overwriteCard":"更新 ST 里的同名角色卡（字段全量替换，聊天记录保留）",
        "st.pickCard":"ST 里有同名卡，选要更新的那一张：",
        "st.replacedNote":"（已替换原卡：{chars} 字描述 / {n} 条世界书；聊天记录保留）",
        "st.ambiguous":"ST 里有 {n} 张同名卡，请在下面选一张再导入",
      "st.importedOverwritten":"已覆盖同名卡：{card} · 世界书 {world}",
      "st.importedConflict":"已另存为 {card}（ST 里已有 {n} 张同名卡；要只保留一张请勾选「覆盖同名卡」）· 世界书 {world}",
      // 回读核对（0.35.0）：导完之后逐项确认「ST 里确实有」，只报告不重导
      "st.verifyOk":"回读核对通过：{n} 项全部对上",
      "st.verifyFail":"回读核对：{n} 项没对上（{fields}）—— 卡已导入，这次不会自动重导，避免覆盖你在 ST 里的修改",
      "st.verifySkipped":"回读核对没跑起来（不影响导入结果）",
      "st.verifyNameNote":"ST 里的文件名与卡名不同：卡名会被 sanitize（文件名不能含 : * ? \\ / 等），属正常行为",
      "st.cover":"选择封面",
      "store.writeFailed":"这次修改**没有写进磁盘**（{code}）：{detail} —— 刷新页面会丢掉它，先别关窗口，把这段报给作者。",
      "st.coverClear":"移除封面",
      "st.footnote":"写入 SillyTavern 的 characters/ 与 worlds/ 目录；重复导入默认另存为新卡（勾选「覆盖同名卡」可替换已有那张）。",
      "st.errOffline":"未检测到 SillyTavern：确认它已启动、地址正确；若不在本机，请检查它的 whitelist。",
      "st.errAuth":"SillyTavern 开启了 Basic 认证：请填用户名与密码后重试。",
      "st.errForbidden":"SillyTavern 拒绝访问（403）：检查 whitelist / 登录模式，或该 ST 不支持本次导入。",
      "st.errCsrf":"SillyTavern 的 CSRF 校验失败：请重试一次。",
      "st.errBadUrl":"SillyTavern 地址不合法（只支持 http/https）。",
      "st.errBadResponse":"对方不是可识别的 SillyTavern（或版本过旧）。",
      "st.errBookFailed":"世界书导入失败，已中止（没有导入角色卡）。",
      "st.errImportFailed":"角色卡导入失败。",
      "st.errTooLarge":"底图过大（上限 20MB）。",
      "st.errCover":"封面不是可用的图片：请换一张 PNG / JPG。",
      "st.errBuild":"生成角色卡 PNG 失败（封面或卡数据有问题）。",
      "st.errNoRemote":"当前导出目标不支持直接导入。",
      "workshop.lore.simTitle":"试一句","workshop.lore.simHint":"输入一句用户可能会说的话，看看会触发哪些条目、大约花多少 token；修改触发词后自动重测并对比命中变化。",
      "workshop.lore.simPlaceholder":"例如：今天值班到几点？","workshop.lore.simButton":"试一句",
      "workshop.lore.testing":"模拟中…","workshop.lore.needText":"请先输入一句要测试的话",
      "workshop.lore.errPreview":"试一句失败了","workshop.lore.needRestart":"宿主尚未提供试一句端点，请重启 dsh 后再试",
      "workshop.lore.sample1":"今天值班到几点？","workshop.lore.sample2":"我们去旧校舍看看吧",
      "workshop.lore.sample3":"外面是不是要下雨了？","workshop.lore.simSummary":"「{text}」命中 {n} 条 · 约 {tok} token（预算 {budget} 的 {pct}%）",
      "workshop.lore.overBudget":"超出预算 {n} token —— 这句会挤掉其它注入内容","workshop.lore.nearBudget":"接近预算上限",
      "workshop.lore.withinBudget":"预算充足","workshop.lore.diffLine":"相比上一次模拟：{prev} 条 → {now} 条（{prevTok} → {tok} token）",
      "workshop.lore.diffNone":"命中无变化","workshop.lore.hitConstant":"常驻命中（永远注入）",
      "workshop.lore.hitTriggered":"按触发词命中","workshop.lore.missed":"未命中 {n} 条",
      "workshop.lore.constantLabel":"每轮固定 · 常驻","workshop.lore.constantNote":"{n} 条 constant 条目永远命中，占预算 {pct}%",
      "workshop.lore.worstLabel":"最坏情况 · 单次","workshop.lore.worstOver":"超出预算 {n} token —— 调大 token_budget 盖不住单次爆炸，建议精简常驻或收紧触发词。",
      "workshop.lore.worstNear":"全部可触发条目 + 常驻同时命中，已用 {pct}% 预算，接近上限。","workshop.lore.worstOk":"全部可触发条目 + 常驻同时命中，仍在预算内。",
      "workshop.lore.simLabel":"当前试一句","workshop.lore.simMetricNote":"命中 {n} 条（常驻 {c} · 触发 {t}）",
      "workshop.lore.metricEmpty":"输入一句测试文本后显示","workshop.lore.costTitle":"常驻开销",
      "workshop.lore.costHint":"每轮固定注入的 constant 条目，以及全部可触发条目同时命中时的最坏情况。","workshop.lore.costRing":"常驻占预算",
      "workshop.lore.costTop":"主要成本来源","workshop.lore.costBar":"最坏情况（全部可触发 + 常驻）",
      "workshop.lore.risksTitle":"泛词风险","workshop.lore.risksHint":"这些触发词过宽，普通对话很容易误命中；点条目触发词上的 × 移除，再补上具体实体名，会自动重测。",
      "workshop.lore.sharedRiskHint":"共享书条目的触发词请在「共享世界书」页调整。","workshop.lore.deadTitle":"{n} 条条目没有触发词",
      "workshop.lore.deadHint":"非 constant 且没有实体触发词，真实对话永远不会命中。请补上具体实体名，或把它设为常驻。","workshop.lore.clean":"没有泛词风险，也没有死条目；触发词都指向具体设定。",
      "workshop.lore.addKeyPlaceholder":"添加实体词","workshop.lore.addKeyAria":"为条目 {name} 添加触发词",
      "workshop.lore.removeKeyAria":"移除触发词 {key}（条目 {name}）","workshop.lore.entryAria":"启用或停用条目：{name}",
      "workshop.lore.triggerTag":"按 key 触发","workshop.lore.hitTag":"命中",
      "workshop.lore.noKeysTag":"无触发词","workshop.lore.entriesTitle":"世界书条目",
      "workshop.lore.entriesHint":"点触发词上的 × 移除、或输入实体词回车添加后，会自动重跑上一次的试一句并对比命中变化。","workshop.lore.sampleRow":"示例",
      "workshop.footer.ready":"已就绪","workshop.footer.aria":"工坊动作栏",
      "workshop.aria.sections":"工坊章节","theme.toDark":"切换到暗色主题",
      "theme.toLight":"切换到亮色主题","theme.darkShort":"暗色",
      "theme.lightShort":"亮色",
      "workshop.lore.noHits":"这句话一条也没触发。若用户很可能这么说，说明触发词需要改成具体实体名。",
      "workshop.lore.sharedCount":"共享书 {n} 条",
    };
    // [S2.2] en 词表 —— 与 zh 键集必须一致（tests 会比对，漏加一个键 = 英文界面显示 undefined）
    var en={
      "capsule.open":"Character Card Studio",
      "capsule.exported":"exported",
      "capsule.draft":"draft",
      "capsule.expanded":"expanded",
      "capsule.collapseHint":"Click to expand",
      "capsule.slotWarn":"⚠ draft slot mismatch",
      "preset.ccLabel":"CC 模式",
      "panel.title":"Character Card Studio",
      "panel.subtitle":"CCv3 · Idea to Importable Card",
      "panel.badge":"dsh-cc-studio · fusion",
      "build.stale":"New version {disk} is installed while {build} is running; restart dsh (or refresh the page) to apply",
      "settings.log.buildInfo":"Plugin version",
      "settings.log.copyDiag":"Copy diagnostics",
      "diag.title":"dsh-cc-studio diagnostics",
      "diag.build":"Plugin build",
      "diag.diskVersion":"Installed on disk",
      "diag.needsReload":"Restart required",
      "diag.platform":"Platform",
      "diag.mode":"Mode",
      "diag.modeCc":"CC mode",
      "diag.modeNormal":"Normal mode",
      "diag.dataDirs":"Data folders",
      "diag.footer":"(redacted: no card names, content, session ids or local absolute paths)",
      "diag.copied":"Diagnostics copied",
      "diag.copyFailed":"Copy failed: clipboard unavailable; select the text manually",
      "diag.yes":"yes",
      "diag.no":"no",
      "step.world":"World",
      "step.char":"Character",
      "step.lore":"Lorebook",
      "step.export":"Export",
      "step.overview":"Overview",
      "step.greetings":"Openings & examples",
      "step.rel":"Relations & groups",
      "step.book":"Shared lorebook",
      "step.world.desc":"Timeline/Factions/Geo/Power/Daily",
      "step.char.desc":"Core fields · tags · creator",
      "step.lore.desc":"Entries · budget · keys",
      "step.overview.desc":"Progress · stats · quick actions",
      "step.greetings.desc":"First · alternates · group · examples",
      "step.rel.desc":"Graph · members · render",
      "step.book.desc":"One per group · dedupe",
      "workshop.rel.edit":"Edit",
      "workshop.rel.editTitle":"Edit relation",
      "workshop.rel.addTitle":"Add relation",
      "workshop.rel.typeLabel":"Type",
      "workshop.rel.dirLabel":"Direction",
      "workshop.rel.myCard":"current card",
      "book.title":"Shared lorebook",
      "book.hint":"One book per group: put the world setting (timeline / factions / geography / power / daily) here and keep only character-private entries in each member card. Two export formats: the CCv3 standalone lorebook (lorebook_v3, for clients that support the spec) and the SillyTavern lorebook (ST's importer only accepts the {entries:{…}} shape — feeding it the CCv3 file answers Bad Request).",
      "book.noGroup":"Shared lorebooks live on a group: create one under “Saved characters” (the saved-characters list) and put the member cards in it.",
      "book.empty":"This group has no shared lorebook yet.",
      "book.name":"Book name",
      "book.desc":"Note",
      "book.depth":"Scan depth",
      "book.budget":"Token budget",
      "book.tokens":"~{n} tokens",
      "book.entries":"Entries · {n}",
      "book.groups":"{n} groups",
      "book.constant":"constant",
      "book.dupTitle":"Entries duplicated across member cards",
      "book.dupNone":"No entry is duplicated across member cards.",
      "book.dupItem":"in {n} cards · saves {chars} chars",
      "book.dupMismatch":"name/keys differ",
      "book.promote":"Promote into the shared book",
      "book.promoteHint":"Move these N entries into the shared book and delete them from every card — do this before exporting and the cards hold no duplicates.",
      "book.promotePreview":"Will promote {n} and delete {m} duplicates across the cards",
      "book.promoteDone":"Promoted {n} (removed {m} duplicates)",
      "book.promoteSyncedDraft":"Current draft synced — removed {n} duplicates (saving would have written them back)",
      "book.exportBook":"Export shared lorebook JSON",
      "book.exported":"Exported {name}",
      "book.exportedSt":"Exported the SillyTavern lorebook “{name}” — pick it in SillyTavern via World Info → Import",
      "book.applyCard":"Merge into the current card",
      "book.applyDone":"Added {n} entries to the current card",
      "book.applyNone":"The current card already contains every entry of this book.",
      "book.entryName":"Entry name",
      "book.entryKeys":"Keys (comma separated)",
      "book.entryContent":"Content (may carry @@position / @@depth / @@activate decorators)",
      "book.refresh":"Refresh",
      "book.saved":"Saved (rev {rev})",
      "export.book.title":"Shared lorebook",
      "export.book.hint":"The shared setting of this card's group can be exported on its own: the CCv3 standalone lorebook for clients that support lorebook_v3, and the SillyTavern lorebook in ST's native shape ({entries:{…}}) — ST's importer accepts nothing else, so feeding it the CCv3 file answers Bad Request. In ST, import the lorebook first and the card second: the card carries the binding automatically (data.extensions.world); the entries inside the card still need one “Import Card Lore” click.",
      "export.stWorldBound":"SillyTavern world binding written: “{name}”",
      "export.close":"Close export",
      "export.book.loading":"Reading the shared lorebook of this card's group…",
      "export.book.none":"This card is in no group, or its group has no shared lorebook yet.",
      "export.book.button":"⬇ CCv3 standalone lorebook",
      "export.book.buttonSt":"⬇ SillyTavern lorebook",
      "export.book.merge":"Merge the shared entries into this card when exporting JSON (for clients without a global lorebook)",
      "export.book.merged":"({n} shared entries merged in)",
      "action.expand":"AI Expand",
      "action.validate":"Validate",
      "action.refreshDraft":"⟳ Refresh",
      "action.refreshDraftHint":"Pull the draft again from the host — use it when the LLM wrote something but the workshop still shows an old version (auto-sync runs every 4s by default; the interval is in settings)",
      "action.refreshing":"Refreshing…",
      "action.exportJson":"⬇ JSON",
      "action.exportPng":"⬇ PNG",
      "action.embedPng":"⬆ Embed into PNG",
      "action.exportCharx":"⬇ CHARX",
      "action.generating":"Generating…",
      "action.writing":"Writing…",
      "action.validating":"Validating…",
      "action.close":"Collapse",
      "action.backToSide":"Back",
      "action.refresh":"Refresh",
      "action.clear":"Clear",
      "action.nextChar":"Next → Character",
      "action.addEntry":"+ Add Entry",
      "action.done":"Done",
      "action.cancel":"Cancel",
      "action.closeX":"× Close",
      "hint.capsule":"Capsule lives above composer; click to open full workshop.",
      "hint.pollOff":"Off: no auto-pull in CC mode, open workshop to sync.",
      "hint.pollOn":"Pull every {n}s in CC mode, auto-sync after LLM writes. 0 to disable.",
      "settings.title":"Character Card Studio",
      "settings.desc":"CCv3 workshop: 5D worldbuilding → Lorebook Decorators → CBS. Capsule + drawer + fullscreen fusion. JSON/PNG(tEXt ccv3)/CHARX(ZIP) import & export.",
      "settings.status.title":"Status",
      "settings.status.count":"Saved characters: ",
      "settings.status.suffix":"",
      "settings.status.path":" (stored in ~/.dsh/cc-library)",
      "settings.status.hint":"CC Mode: switch to CC preset, capsule appears above composer; open to get fusion workshop (5D/Character/Lorebook/Export + sidebar + preview).",
      "settings.status.spec":"Spec: ",
      "settings.status.impExp":"Import/Export: JSON / PNG(tEXt ccv3) / CHARX(ZIP card.json), sidebar ★ Save/Load/Export/Delete.",
      "settings.status.refresh":"Refresh saved list",
      "settings.behavior.title":"Workshop defaults (local)",
      "settings.behavior.pollTitle":"CC heartbeat sync",
      "settings.behavior.interval":"Interval",
      "settings.behavior.seconds":"s",
      "settings.behavior.reset":"Reset 4s",
      "settings.behavior.autoValidate":"Auto-validate on import",
      "settings.behavior.autoValidateDesc":"Auto run validate after JSON import to refresh pass/fail badge.",
      "settings.behavior.autoSave":"Auto ★ save on import",
      "settings.behavior.autoSaveDesc":"Auto save imported card to ~/.dsh/cc-library (new ID), skip manual save.",
      "settings.behavior.storageHint":"Key: localStorage:dsh-cc-studio-settings, shared across presets/sessions.",
      // —— 0.11.0 LLM draft lock (writing protection / read-only / preview) ——
      "lock.bar.active":"🔒 LLM is writing “{name}” · workshop is read-only · last write {n} min ago",
      "lock.bar.activeHint":"When the draft is done, ask the LLM to call cc_release_draft (or turn off “LLM draft protection (draft lock)” in Settings).",
      "lock.bar.stale":"⏳ LLM has not written for {n} min · the draft was unlocked automatically (it re-locks on the next LLM write)",
      "lock.bar.preview":"👁 Preview “{name}” · not loaded — the LLM's draft is untouched",
      "lock.bar.previewHint":"Exit the preview to return to the draft the LLM is writing; loading another card only switches the preview and never overwrites the draft.",
      "lock.preview.exit":"Exit preview",
      "lock.msg.writeBlocked":"LLM is writing — this change was not written.",
      "lock.msg.loadedPreview":"Previewing “{name}” · the draft was not overwritten",
      "lock.msg.importedPreview":"Previewing the {k} card “{name}” · the draft was not overwritten",
      "lock.msg.exitPreview":"Left the preview — back to the LLM draft",
      "lock.msg.draftLockOff":"LLM draft protection is off: load/import overwrite the draft directly (legacy behavior)",
      "settings.behavior.draftLock":"LLM draft protection (draft lock)",
      "settings.behavior.draftLockDesc":"While the LLM writes this session's draft the workshop is read-only and load/import open a preview. Turn off to restore the legacy behavior.",
      "settings.log.title":"Diagnostic log",
      "settings.log.level":"Log level",
      "settings.log.levelDesc":"When something goes wrong, set the level to \"Info (recommended)\", reproduce it once, then click \"Export log\" and send me the file. The log only records endpoints, the first 8 chars of ids, error codes and timings — never card names or card text.",
      "settings.log.level.off":"Off",
      "settings.log.level.error":"Errors only",
      "settings.log.level.warn":"Warnings + errors",
      "settings.log.level.info":"Info (recommended)",
      "settings.log.level.debug":"Debug (most verbose, includes polling)",
      "settings.log.dir":"Log folder",
      "settings.log.size":"Current file {n} bytes",
      "settings.log.refresh":"Refresh",
      "settings.log.export":"⬇ Export log",
      "settings.log.exportHint":"The exported .log contains no card names or card text — safe to send as is.",
      "settings.log.exported":"Log exported",
      "settings.log.exportFailed":"Failed to export the log: {msg}",
      "settings.tips.title":"Tips",
      "settings.tips.body":"1. Switch to CC Mode → 2. Let LLM guide 6 steps (Character→5D→Lorebook≥5→Greetings→validate) → 3. Validate/export or ★ save in sidebar.",
      "settings.language.title":"Language / 语言",
      "settings.language.desc":"Follow system or switch manually (applies instantly, persisted).",
      "settings.language.zh":"中文",
      "settings.language.en":"English",
      "settings.language.followSystem":"Follow system",
      "workshop.char.sixTitle":"Character — 6-piece",
      "workshop.char.openingTitle":"Openings & Examples",
      "workshop.world.title":"Worldbuilding 5D (Q2-B Deep Dive)",
      "workshop.world.hint":"1–2 sentences per dimension is enough; LLM guides completion and auto-generates Lorebook with @@decorator. Click preview to edit in large modal.",
      "workshop.world.empty":"(empty) Click Edit to fill, multi-line supported",
      "workshop.field.empty":"Empty",
      "workshop.world.previewHint":"Preview (click card or button for large editor)",
      "workshop.world.edit":"⛶ Edit",
      "workshop.world.fill":"＋ Fill",
      "workshop.world.timeline":"① Timeline",
      "workshop.world.factions":"② Factions",
      "workshop.world.geo":"③ Geography",
      "workshop.world.power":"④ Power",
      "workshop.world.daily":"⑤ Daily",
      "workshop.world.detailTitle":"Large Editor",
      "workshop.world.chars":"{n} chars",
      "workshop.world.charsHint":"{n} chars — auto-save on blur, close to apply",
      "workshop.world.placeholder":"Paste or write long text here, syncs to draft…",
      "workshop.lore.title":"Lorebook",
      "workshop.lore.empty":"No entries yet",
      "workshop.lore.addHint":"In CC Mode LLM adds entries via tools",
      "workshop.lore.removePriority":"Remove priority",
      "workshop.lore.enabled":"enabled",
      "workshop.lore.delete":"Delete",
      "workshop.lore.constant":"constant",
      "workshop.export.title":"Validate & Export — JSON / PNG / CHARX",
      "workshop.export.passed":"✓ Passed",
      "workshop.export.failed":"✗ Failed",
      "workshop.export.hint":"PNG=tEXt ccv3 · CHARX=ZIP card.json",
      "workshop.export.hint2":"⬇ PNG=1×1 placeholder · ⬆ Embed=write into your PNG · CHARX=ZIP",
      "workshop.export.currentHint":"Exports the card currently in the workshop; to export a saved one, load it from the Saved Characters list first",
      "workshop.export.savedCardHint":"Exporting the saved character “{name}”: read-only, the workshop draft is untouched and nothing needs to be loaded first",
      "workshop.export.creatorNotes":"creator_notes / i18n",
      "workshop.export.creationDate":"creation_date",
      "workshop.export.modificationDate":"modification_date (auto on export)",
      "workshop.draft.fresh":"⚠️ This is a blank new draft (after creating a new card or deleting the current one, or possibly a new session after host restart). Please confirm this is an intended new card before editing; to continue an old card, load it from the Saved Characters list.",
      "workshop.draft.recovered":"Draft auto-restored from disk (after host restart), creation_date={date}. Keep editing; this notice clears after the next write.",
      "workshop.slot.mismatch":"⚠ Draft slot mismatch: this read came from slot `{got}` while the current session is `{want}`. To avoid painting another slot's content as your draft, nothing was rendered; the next poll re-reads for the current session.",
      "workshop.slot.recover":"Another persisted draft was found: {name} ({n} lore entries, slot {key}). If it belongs to this session, migrate it in one click — nothing was lost, it was just written under a different key.",
      "workshop.slot.migrateOne":"Migrate {key} ({n} lore)",
      "workshop.slot.migrated":"Migrated slot {key} into this session ({n} lore entries).",
      "workshop.slot.migrateFailed":"Failed to migrate the draft slot",
      "workshop.preview.title":"Live CCv3 Preview",
      "workshop.preview.cbsTitle":"CBS Cheatsheet",
      "workshop.preview.cbsHint":"Case-insensitive, escape comma with \\,.",
      "workshop.library.title":"Saved Characters",
      "workshop.library.collapsed":"Saved {n}",
      "workshop.library.loaded":"Loaded ID:{id} · save will update",
      "workshop.library.notLoaded":"Not loaded (save will create new ID)",
      "workshop.library.import":"⬆ Import JSON/PNG/CHARX",
      "workshop.library.importHint":"Supports .json/.png/.charx · ★ Save after import",
      "workshop.library.update":"↻ Update",
      "workshop.library.save":"★ Save Current",
      "workshop.library.rename":"Rename",
      "workshop.library.renameTitle":"Rename",
      // —— 0.8.0 relationship graph / group chat ——
      "workshop.group.all":"All",
      "workshop.group.none":"Ungrouped",
      "workshop.group.summary":"{n} cards / {m} relations",
      "workshop.group.newGroup":"+ New group",
      "workshop.group.empty":"(empty)",
      "workshop.group.needRestart":"The host half is still running old code (these buttons need a dsh restart): quit and reopen the desktop app (or restart dsh web), then reload the page.",
      "workshop.group.assign":"Group",
      "workshop.group.set":"Grouped",
      // —— 0.39.0 group manager (entry in the library header): create / rename / delete in one place ——
      "workshop.group.manageTitle":"Manage groups",
      "workshop.group.manageTip":"Manage groups: create / rename / delete",
      "workshop.group.adminNewPlaceholder":"New group name (characters of one world go together)",
      "workshop.group.adminCreate":"Create",
      "workshop.group.adminEmpty":"No groups yet. Type a name above to create one.",
      "workshop.group.adminMeta":"{n} cards",
      "workshop.group.adminBook":"shared book: {n} entries",
      "workshop.group.adminRename":"Rename",
      "workshop.group.adminRenameTip":"Rename this group",
      "workshop.group.adminDeleteTip":"Delete this group (its relations and shared lorebook go too; cards are not deleted, they only leave the group)",
      "workshop.group.adminHint":"Deleting a group does not delete its cards — they only leave the group. Its relations and shared lorebook are deleted as well, and cannot be recovered.",
      "workshop.group.adminSave":"Save",
      "workshop.group.adminCancel":"Cancel",
      "workshop.group.adminRenamed":"Renamed group to “{name}”",
      "workshop.group.adminDeleted":"Deleted group “{name}”",
      "workshop.group.adminCreated":"Created group “{name}”",
      "workshop.rel.title":"Relationships",
      "workshop.rel.open":"Relations",
      "workshop.rel.pickGroup":"Pick a specific group in the group selector (no editable relations under All / Ungrouped).",
      "workshop.rel.pickGroupShort":"Pick a group",
      "workshop.rel.noGroup":"No group",
      "workshop.rel.members":"Member cards",
      "workshop.rel.noMember":"(no cards yet — use the “Group” button on a card row to pull in cards of the same world)",
      "workshop.rel.edges":"Relations",
      "workshop.rel.noEdge":"(none yet: add one with the form below, or let the model build them with cc_patch_relations)",
      "workshop.rel.add":"Add relation",
      "workshop.rel.addNode":"+ NPC",
      "workshop.rel.nodePrompt":"NPC name (someone without their own card, e.g. an elder)",
      "workshop.rel.from":"From",
      "workshop.rel.to":"To",
      "workshop.rel.strength":"Strength",
      "workshop.rel.direction":"Direction",
      "workshop.rel.dirMutual":"Mutual",
      "workshop.rel.dirOneWay":"One-way",
      "workshop.rel.note":"Note",
      "workshop.rel.check":"Check",
      "workshop.rel.render":"Render into current card",
      "workshop.rel.rendered":"Wrote {n} relations into the current card (remember to “Save current”)",
      "workshop.rel.checkResult":"Check: {n} issue(s)",
      "workshop.rel.checkOk":"Check passed: no structural issues",
      "workshop.rel.checkStats":"Check: {e} error(s) · {w} warning(s)",
      "workshop.rel.checkPass":"Check passed: no issues",
      "workshop.consistency.title":"Canon: {n} rule(s)",
      "workshop.consistency.derived":"auto-derived",
      "workshop.consistency.ok":"Consistency check passed: no length/duplicate/coverage issues",
      "workshop.empty.title":"No character card yet",
      "workshop.empty.hint":"Describe an idea in the chat (one sentence is enough) and the model will build the full CCv3 card in six steps; you can also import an existing card or load one from the Saved Characters list.",
      "workshop.empty.start":"Let the model start",
      "workshop.empty.startPrompt":"I want to build a character card. Ask me a few questions first (tone, world, relationship with me), then start writing.",
      "workshop.empty.startDisabled":"Start writing needs a CC-mode session",
      "workshop.empty.import":"Import JSON / PNG / CHARX",
      "workshop.empty.library":"Browse the library",
      "workshop.empty.hint2":"A finished card is saved to the library automatically; switching cards no longer loses it.",
      "workshop.audit.title":"Audit",
      "workshop.audit.summary":"{e} error(s) · {w} warning(s)",
      "workshop.audit.anchor":"Time anchoring",
      "workshop.audit.hook":"Unsettled hooks",
      "workshop.audit.canon":"Setting canon",
      "workshop.audit.lore":"Lorebook",
      "workshop.audit.other":"Other",
      "workshop.audit.goto":"Edit it myself",
  "workshop.audit.structure":"Structure",
  "workshop.audit.howto":"How to fix",
  "workshop.audit.notRun":"No audit yet.",
  "workshop.audit.canExport":"Ready to export",
  "workshop.audit.cannotExport":"{n} must fix",
  "workshop.audit.allOk":"All clear: nothing found",
  "workshop.audit.more":"{n} more",
  "workshop.audit.seeOverview":"Grouped details and fixes live in the Overview section.",
  "workshop.audit.rerun":"Re-audit",
  "workshop.fix.anchor-system-missing":"Fill data.system_prompt in the Character section, keeping the [time: ...] anchor",
  "workshop.fix.anchor-system-format":"Add a line like [time: 2026-11-12 08:00] to data.system_prompt",
  "workshop.fix.anchor-post-missing":"Fill data.post_history_instructions: ask the model to confirm the current time before writing",
  "workshop.fix.anchor-post-format":"Add a \"read the current time before writing\" self-check to post_history_instructions",
  "workshop.fix.anchor-first-missing":"Write first_mes in the Greetings section",
  "workshop.fix.anchor-first-format":"Start first_mes with an anchor like [time: 2026-11-12 08:00]",
  "workshop.fix.canon-missing":"Add setting canon in the Lorebook section (<=12 rules, <=40 chars each), or pass canon to cc_validate",
  "workshop.fix.canon-too-long":"Trim canon to at most 12 rules of 40 chars (move the long parts into lorebook entries)",
  "workshop.fix.canon-duplicate-subject":"Merge the conflicting rules about one subject into the one that is currently true",
  "workshop.fix.canon-coverage-gap":"Add a rule covering the uncovered entry, or delete the entry",
  "workshop.fix.canon-polarity-suspect":"Check whether the rule and the entry contradict each other, and keep the correct one",
  "workshop.fix.canon-derived":"This canon is auto-derived: review the wording and pass an explicit canon to cc_validate",
  "workshop.fix.canon-stale":"Regenerate canon after editing settings, then audit again",
  "workshop.fix.lore-duplicate-name":"Delete or rename one of the same-named entries: both get injected and fight each other",
  "workshop.fix.unsettled-hook":"Close the loose detail in the opening (e.g. \"the porridge is finished\") or drop it",
  "workshop.fix.no-keys":"Give the entry keywords; constant-only entries may never activate",
  "workshop.fix.dim-only-keys":"Mix a concrete name/place/object into the keywords; dimension names alone misfire",
  "workshop.fix.key-not-in-content":"Use a word that actually appears in the entry content as the keyword",
        "workshop.fix.duplicate-keys":"Two entries sharing one keyword are injected together: change or remove one",
        "workshop.fix.world-entry-drift":"The five-dimension text and its entry disagree: rewrite that dimension with cc_patch_world (it rebuilds the entry too), or edit the entry (it writes back to the five dimensions) — don't edit half of each",
  "workshop.fixModel.fixThis":"Fix with model",
  "workshop.fixModel.title":"Ask the model to fix this card",
  "workshop.fixModel.tooltip":"Send one request to the model and let it edit the draft with its tools",
  "workshop.fixModel.dialogHint":"Send to the model: {card} · section \"{section}\". It reads the card first and only touches the related fields.",
  "workshop.fixModel.placeholder":"e.g. fill in the time anchoring per the standard; trim the \"Suotiansi\" lorebook entry to 40 chars",
  "workshop.fixModel.send":"Send",
  "workshop.fixModel.sending":"Sending...",
  "workshop.fixModel.sent":"Handed to the model: the draft refreshes when it is done (read-only meanwhile)",
  "workshop.fixModel.noSession":"No session open: open a conversation first",
  "workshop.fixModel.noCc":"CC mode preset required: otherwise the model has no studio tools",
  "workshop.fixModel.noController":"This deployment has no sessionController, so the message cannot reach the model",
  "workshop.fixModel.empty":"The message is empty",
  "workshop.fixModel.tooLong":"The message is too long (4000 chars max)",
  "workshop.fixModel.sessionGone":"That session is gone: reopen it and try again",
  "workshop.fixModel.busy":"The session is busy: the message was not admitted, try later",
  "workshop.fixModel.failed":"Send failed: {msg}",
  "workshop.fixModel.headFix":"[Studio · point fix] Change only the one issue below. Do not rewrite the whole card.",
  "workshop.fixModel.headCustom":"[Studio · requested change] Apply the request below and touch only the related parts. Do not rewrite the whole card.",
  "workshop.fixModel.card":"Target card",
  "workshop.fixModel.section":"Section",
  "workshop.fixModel.problem":"Problem",
  "workshop.fixModel.refs":"Refs",
  "workshop.fixModel.suggest":"Suggested direction",
  "workshop.fixModel.request":"Request",
  "workshop.fixModel.rules":"Rules:",
  "workshop.fixModel.rule1":"Call cc_get_card({digest:true}) first to see the current state.",
  "workshop.fixModel.rule2":"Only change the fields / entries related to this issue; keep everything else byte-identical, do not polish and do not rewrite the whole card.",
  "workshop.fixModel.rule3":"Use the matching write tools (cc_patch_character / cc_patch_greetings / cc_add_lorebook_entries / cc_patch_lorebook_entry, ...).",
  "workshop.fixModel.rule4":"Run cc_validate afterwards; if the same issue remains, explain why instead of retrying the same move.",
  "workshop.fixModel.rule5":"Finish with one sentence about what you changed, without pasting the card.",
  "workshop.fixModel.quoteBtn":"Ask the model",
  "workshop.fixModel.quoteTooltip":"Send the selected passage and let the model change only that part",
  "workshop.fixModel.quote":"Quoted text",
  "workshop.fixModel.quoteAt":"Location",
  "workshop.fixModel.quoteHint":"(Locate the quoted passage to the field / entry it belongs to, then change only this one spot.)",
      "workshop.rel.saved":"Relations updated (rev {rev})",
      "workshop.rel.needLoad":"Load a card from Saved Characters first: rendering needs to know which card to write into",
      "workshop.rel.hint":"Relations live on the plugin side only and are never written into CCv3 fields; “Render into current card” writes them into the 【关系】 block of description so a shared card stays self-contained.",
      "rel.type.family":"Family",
      "rel.type.romance":"Romance",
      "rel.type.mentor":"Mentor",
      "rel.type.friend":"Close friend",
      "rel.type.colleague":"Colleague",
      "rel.type.rival":"Rival",
      "rel.type.enemy":"Enemy",
      "rel.type.debt":"Obligation",
      "rel.type.superior":"Superior",
      "rel.type.other":"Other",
      "workshop.library.new":"＋ New",
      "workshop.library.actions":"Actions (import / update / save-as / rename)",
      "workshop.library.searchPlaceholder":"Search name/tags…",
      "host.bar.failed":"⚠ Lost connection to dsh ({ep} · {code})",
      "host.bar.failedHint":"The library, draft, delete and save only take effect through dsh, and none of them will be persisted right now. Reload the page (Ctrl+R) first; if it still fails, restart dsh (a host-half upgrade needs a restart).",
      "host.retry":"Retry",
      "host.retrying":"Retrying the connection…",
      "host.bar.orphan":"This draft has no matching character card (the library is empty)",
      "host.bar.orphanHint":"This draft isn't linked to any saved card. Deleting a library card clears a draft only when it is that draft's source card. Use \"Clear draft\" to discard this one, or \"★ Save current\" to keep it as a new card.",
      "host.orphanClear":"Clear draft",
      "workshop.library.unreachable":"Cannot read the character library\nReload the page (Ctrl+R); if it still fails, restart dsh",
      "workshop.library.empty":"No saved characters\nFill World/Character then ★ Save Current",
      "workshop.library.noMatch":"No matches",
      "workshop.library.load":"Load",
      "workshop.library.export":"Export",
      "workshop.library.exportTip":"Open the export dialog for this saved card (no need to load it first)",
      "workshop.library.exportJumped":"Opened ✓",
      "workshop.library.delete":"Delete",
      "workshop.library.unnamed":"Unnamed",
      "workshop.edit.large":"Large Editor",
      "workshop.edit.charsSync":"{n} chars — syncs as you type",
      "workshop.edit.placeholder":"Edit long text here…",
      "common.spec":"spec: chara_card_v3",
      "common.passed":"✓ Pass",
      "common.failed":"✗ Fail",
      "common.loreCount":"{n} lore",
      "common.entries":"{n} entries",
      "common.assets":"assets: {n}",
      "common.groupGreetings":"group_only_greetings: {n}",
      "common.delete":"Delete",
      "common.unknownError":"unknown error",
      "store.validatePassed":"Validation passed",
      "store.validateFailed":"Validation failed",
      "store.importedOk":"Imported {k}: {name} · {n} lore (★ Save in the sidebar)",
      "store.importedSaved":"Imported and auto-saved: {name}",
      "store.importedUpgraded":"{v} card upgraded to CCv3",
      "store.errImportFailed":"Import failed: {msg}",
      "store.errReadFileFailed":"Failed to read the file",
      "store.parsingJson":"Parsing JSON…",
      "store.parsingPng":"Parsing PNG…",
      "store.errPngImportFailed":"PNG import failed: {msg}",
      "store.errReadPngFailed":"Failed to read the PNG",
      "store.parsingCharx":"Parsing CHARX…",
      "store.errCharxImportFailed":"CHARX import failed: {msg}",
      "store.errReadCharxFailed":"Failed to read the CHARX",
      "store.exportedJson":"Exported JSON",
      "store.generatingPng":"Generating PNG…",
      "store.exportedPng":"Exported PNG: {name}",
      "store.errPngExportFailed":"PNG export failed: {msg}",
      "store.errImageTooLarge":"Image too large (>12MB)",
      "store.writingPng":"Writing PNG: {name}…",
      "store.wrotePng":"Wrote PNG: {name} (replaced the old ccv3 chunk)",
      "store.errWritePngFailed":"Failed to write PNG: {msg}",
      "store.errReadImageFailedWith":"Failed to read the image: {msg}",
      "store.errReadImageFailed":"Failed to read the image",
      "store.generatingCharx":"Generating CHARX…",
      "store.exportedCharx":"Exported CHARX: {name}",
      "store.errCharxExportFailed":"CHARX export failed: {msg}",
      "store.errRollbackFailed":"Rollback failed: {msg}",
      "store.newEntryName":"New entry",
      "store.newEntryKey":"keyword",
      "store.newEntryContent":"@@position personality\nNew lore content…",
        "store.needName":"Fill in the character name first",
        "store.readOnlySave":"Read-only right now (the model is writing, or you are previewing): finish that first, otherwise you would save a half-written card",
      "store.refreshed":"Draft pulled again from the host",
      "store.refreshedPreview":"Preview mode: latest draft fetched; it will be shown after you leave the preview",
      "store.refreshNoSession":"No session id yet, so the draft cannot be pulled",
      "store.refreshFailed":"Refresh failed; try again",
      "store.unsavedBeforeLoad":"This card has not been saved to the library yet.\n\nOK = save it first, then switch. Cancel = don't save, and ask again whether to switch anyway.",
      "store.unsavedConfirmOverwrite":"Switching will overwrite the current draft (the previous copy was auto-backed up under cc-drafts/backups, 20 kept). Switch?",
      "store.unsavedImport":"The current draft is not saved to the library yet; importing will overwrite it (previous copy auto-backed up). Import anyway?",
      "store.unsavedNoConfirm":"No confirmation dialog is available here, so the action was cancelled (the draft is untouched).",
      "store.updated":"Updated: {name}",
      "store.savedToSidebar":"Saved to sidebar: {name}",
      "store.errSaveFailed":"Save failed",
      "store.switchedNew":"Switched to a new card (saving will create one)",
      "store.confirmClear":"Clear everything in the current card?\n\nSaved characters in the library are untouched. This cannot be undone.",
      "store.cleared":"Current card cleared (saved characters untouched)",
      "store.loadedCard":"Loaded: {name} · {n} lore (ID:{id}, saving again will update this card)",
      "store.errLoadFailed":"Load failed",
      "store.confirmDelete":"Delete this character? This cannot be undone.",
      "relations.confirmDeleteGroup":"Delete this group? Its nodes, relations and the group's shared lorebook (if any) go with it, and this cannot be undone. Member cards are not deleted — they just leave the group.",
      "book.dupBook":"{n} more entries in the member cards are byte-identical to the shared book (copies merged into the cards) — promoting also cleans those up, without adding anything to the book.",
      "store.deleted":"Deleted",
      "store.errDeleteFailed":"Delete failed",
      "workshop.library.deletedTitle":"Recently deleted",
      "workshop.library.restoreDeleted":"Restore",
      "store.confirmDeletePreviewTitle":"Delete saved character \"{name}\" (library id: {id})?",
      "store.confirmDeletePreviewEntries":"· Lorebook: {n} entries",
      "store.confirmDeletePreviewGroups":"· Groups / shared book: {groups}",
      "store.confirmDeletePreviewRelations":"· Relationships: {nodes} node(s), {edges} edge(s) involved (nodes are demoted to orphans and kept; edges are kept)",
      "store.confirmDeletePreviewDraft":"· Current draft: {draft}",
      "store.delete.draftWillClear":"this card — the draft will be cleared to a blank draft and its lock released",
      "store.delete.draftKept":"another card — the draft stays unchanged",
      "store.delete.groupsNone":"not in any group",
      "store.delete.sharedBookSuffix":" (shared book: {n} entries, kept)",
      "store.confirmDeletePreviewBackup":"A restorable snapshot is saved before deletion; restore it from \"Recently deleted\". Cancel changes nothing.",
      "store.confirmDeletePreviewRemaining":"Saved characters remaining after deletion: {n}",
      "store.deletedBackup":"Deleted; restore it from \"Recently deleted\"",
      "store.restoredBackup":"Restored from snapshot",
      "store.errRestoreFailed":"Restore failed",
      "store.needLoadFirst":"Load a card before renaming",
      "store.promptRename":"Enter a new name",
      "store.renamed":"Renamed to: {name}",
      "store.errRenameFailed":"Rename failed",
      "store.saving":"Updating…",
      "store.savingNew":"Saving as new…",
      "workshop.greeting.entryLabel":"{title} · #{n}",
      "workshop.greeting.add":"＋ Add one",
      "workshop.greeting.atMax":"Limit of {max} reached",
      "workshop.greeting.empty":"(none yet — click “＋ Add one”)",
      "workshop.greeting.altTitle":"alternate_greetings",
      "workshop.greeting.altHint":"≥2 recommended",
      "workshop.greeting.groupTitle":"group_only_greetings *required",
      "workshop.greeting.groupHint":"≥1 recommended",
      "workshop.field.nickname":"nickname (used by {{char}})",
      "workshop.field.tags":"tags (comma separated)",
      "workshop.field.creator":"creator / author",
      "workshop.field.mesExample":"mes_example ({{user}}/{{char}})",
      "workshop.edit.title":"{title} · Large editor",
      "workshop.edit.fallbackTitle":"Edit",
      "workshop.library.expand":"Expand saved characters",
      "workshop.library.collapse":"Collapse",
      "workshop.library.loreLine":"{n} lorebook entries",
      "workshop.library.saveTip":"Save current draft ({name})",
      "workshop.library.noCcHint":"Switch to CC Mode and let the LLM guide you",
      "workshop.preview.cbsComment":"{{// comment}}",
      "workshop.field.depthNote":"Character's Note (injected every turn by ST)",
      "workshop.field.depthHint":"Read-only · written by CC Mode",
      "st.title":"Import into {label}",
      "st.online":"online",
      "st.offline":"not detected",
      "st.probing":"checking…",
      "st.needAuth":"needs auth",
      "st.forbidden":"refused",
      "st.probe":"Check again",
      "st.hint":"When a local SillyTavern is detected you can push the exported card and the shared lorebook straight into it: the lorebook goes first, then the card, and the card is bound to that book automatically.",
      "st.showAuth":"Auth (optional)",
      "st.hideAuth":"Hide auth",
      "st.user":"Username",
      "st.pass":"Password (not saved)",
      "st.import":"Import",
      "st.importing":"Importing…",
      "st.imported":"Imported: {card} · lorebook {world}",
      "st.overwrite":"Overwrite an existing lorebook with the same name",
        "st.overwriteCard":"Update the same-named card in SillyTavern (fields replaced, chat history kept)",
        "st.pickCard":"SillyTavern has same-named cards — pick the one to update:",
        "st.replacedNote":"(replaced the existing card: {chars} chars of description / {n} lorebook entries; chat history kept)",
        "st.ambiguous":"SillyTavern has {n} same-named cards — pick one below, then import again",
      "st.importedOverwritten":"Overwrote the existing card: {card} · lorebook {world}",
      "st.importedConflict":"Saved as {card} (SillyTavern already has {n} same-named card(s); tick overwrite to keep one) · lorebook {world}",
      // Read-back verification (0.35.0): confirm it really landed; report only, never re-import
      "st.verifyOk":"Read-back check passed: all {n} items match",
      "st.verifyFail":"Read-back check: {n} item(s) did not match ({fields}) — the card is imported; no automatic re-import so your edits in SillyTavern are not overwritten",
      "st.verifySkipped":"Read-back check could not run (the import result is unaffected)",
      "st.verifyNameNote":"The file name in SillyTavern differs from the card name: card names are sanitized (no : * ? \ / etc.) — this is normal",
      "st.cover":"Choose a cover",
      "store.writeFailed":"This change was **not written to disk** ({code}): {detail} — a page reload will drop it. Keep the window open and report this.",
      "st.coverClear":"Remove cover",
      "st.footnote":"Writes into SillyTavern's characters/ and worlds/ folders; importing again saves a new card by default (tick \"overwrite\" to replace the existing one).",
      "st.errOffline":"SillyTavern not detected: make sure it is running at the right address; if it is on another machine, check its whitelist.",
      "st.errAuth":"SillyTavern requires Basic auth: enter the username and password, then retry.",
      "st.errForbidden":"SillyTavern refused the request (403): check whitelist / login mode, or this ST does not support the import.",
      "st.errCsrf":"SillyTavern rejected the CSRF token: please retry.",
      "st.errBadUrl":"Invalid SillyTavern address (http/https only).",
      "st.errBadResponse":"That endpoint is not a recognizable SillyTavern (or the version is too old).",
      "st.errBookFailed":"Lorebook import failed; the card was not imported.",
      "st.errImportFailed":"Character card import failed.",
      "st.errTooLarge":"Cover image too large (20MB max).",
      "st.errCover":"The cover is not a usable image: choose a PNG / JPG.",
      "st.errBuild":"Failed to build the character card PNG (cover or card data problem).",
      "st.errNoRemote":"The selected export target does not support direct import.",
      "workshop.lore.simTitle":"Try a sentence","workshop.lore.simHint":"Type something a user might say to see which entries fire and roughly how many tokens they cost. Editing keys re-runs the test and diffs the hits.",
      "workshop.lore.simPlaceholder":"e.g. What time does the night shift end?","workshop.lore.simButton":"Test",
      "workshop.lore.testing":"Testing…","workshop.lore.needText":"Enter a sentence to test first",
      "workshop.lore.errPreview":"The test failed","workshop.lore.needRestart":"The host does not provide the test endpoint yet; restart dsh and try again",
      "workshop.lore.sample1":"What time does the night shift end?","workshop.lore.sample2":"Lets check the old schoolhouse.",
      "workshop.lore.sample3":"Is it going to rain outside?","workshop.lore.simSummary":"“{text}” hits {n} entries · about {tok} tokens ({pct}% of budget {budget})",
      "workshop.lore.overBudget":"Over budget by {n} tokens — this sentence would crowd out other injected content","workshop.lore.nearBudget":"Close to the budget limit",
      "workshop.lore.withinBudget":"Within budget","workshop.lore.diffLine":"Since the last run: {prev} → {now} entries ({prevTok} → {tok} tokens)",
      "workshop.lore.diffNone":"No change in hits","workshop.lore.hitConstant":"Always hit (constant)",
      "workshop.lore.hitTriggered":"Hit by key","workshop.lore.missed":"{n} entries not hit",
      "workshop.lore.constantLabel":"Every turn · constant","workshop.lore.constantNote":"{n} constant entries always fire, using {pct}% of the budget",
      "workshop.lore.worstLabel":"Worst case · single turn","workshop.lore.worstOver":"Over budget by {n} tokens — raising token_budget does not help a single-turn spike; trim constants or tighten keys.",
      "workshop.lore.worstNear":"All triggerable entries plus constants at once use {pct}% of the budget — close to the limit.","workshop.lore.worstOk":"All triggerable entries plus constants fit within the budget.",
      "workshop.lore.simLabel":"Current test","workshop.lore.simMetricNote":"{n} hits ({c} constant · {t} by key)",
      "workshop.lore.metricEmpty":"Shown after you test a sentence","workshop.lore.costTitle":"Constant cost",
      "workshop.lore.costHint":"The constant entries injected every turn, and the worst case when every triggerable entry fires at once.","workshop.lore.costRing":"of budget",
      "workshop.lore.costTop":"Top cost sources","workshop.lore.costBar":"Worst case (all triggerable + constants)",
      "workshop.lore.risksTitle":"Generic-key risk","workshop.lore.risksHint":"These keys are too broad and will misfire on ordinary chat; remove them with × in the entry list and add specific entity names — the test re-runs immediately.",
      "workshop.lore.sharedRiskHint":"Edit keys for shared-book entries on the Shared Worldbook page.","workshop.lore.deadTitle":"{n} entries have no keys",
      "workshop.lore.deadHint":"Without a constant flag or a concrete key these entries will never fire in real chat. Add specific entity names, or make them constant.","workshop.lore.clean":"No generic-key risks and no dead entries; keys look specific.",
      "workshop.lore.addKeyPlaceholder":"Add key","workshop.lore.addKeyAria":"Add a key to {name}",
      "workshop.lore.removeKeyAria":"Remove key {key} from {name}","workshop.lore.entryAria":"Enable or disable entry: {name}",
      "workshop.lore.triggerTag":"key match","workshop.lore.hitTag":"hit",
      "workshop.lore.noKeysTag":"no keys","workshop.lore.entriesTitle":"Worldbook entries",
      "workshop.lore.entriesHint":"Remove a key with × or add an entity key with Enter; the last test sentence re-runs automatically and the hit diff is shown.","workshop.lore.sampleRow":"Samples",
      "workshop.footer.ready":"Ready","workshop.footer.aria":"Workshop actions",
      "workshop.aria.sections":"Workshop sections","theme.toDark":"Switch to dark theme",
      "theme.toLight":"Switch to light theme","theme.darkShort":"Dark",
      "theme.lightShort":"Light",
      "workshop.lore.noHits":"Nothing fired for this sentence. If users are likely to say it, make the keys specific entity names.",
      "workshop.lore.sharedCount":"{n} shared",
    };
    // —— 0.24.3：草稿「未保存」判定（纯函数，测试可单独提取）——
    // 为什么不用 rev：前端拿不到草稿文件里的 rev（draftStatus 只有 isNew/recovered/creation_date），
    // 用内容指纹更准，也覆盖「用户手动改过、模型又写了一遍」这类 rev 说不清的情况。
    //
    // 0.25.3：指纹**忽略 data.modification_date**（与宿主 lib/index.js 的 cardFingerprint 同构）。
    // 那个字段不是内容：宿主每次 setDraftFor（载入 / 导入 / 编辑 / 模型写）都会把它刷成 nowSec()，
    // 而 cc_loadFromLibrary 返回给前端的 draft 是**刷新前**的库卡副本 —— 于是「载入一张卡，
    // 4 秒轮询把宿主那份带新时间戳的草稿拉回来」之后，内容只差一个时间戳，却会被判成
    // 「未保存」，下一次切卡就误弹「当前角色卡还没保存到角色库」的确认框。
    //
    // 0.25.4：算法改成**按键名排序的稳定 JSON**，与宿主 draftContentFingerprint 逐字节同构
    // （tests/fingerprint-parity.test.mjs 钉住）。库卡文件与草稿槽是两次独立写入、字段顺序不保证
    // 一致；用 JSON.stringify 直接序列化，同一份卡会算出两个指纹 ——「什么都没改」也判未保存。
    // ══════════════════════════════════════════════════════════════════
    // [S3] 纯函数 —— stableJson / 内容指纹 / 「未保存」判定 / makeDraft
    // ══════════════════════════════════════════════════════════════════

    function stableJson(v){
      if(v===null || typeof v!=="object") return JSON.stringify(v===undefined? null : v);
      if(Array.isArray(v)) return "["+v.map(stableJson).join(",")+"]";
      var keys=Object.keys(v).filter(function(k){ return v[k]!==undefined; }).sort();
      return "{"+keys.map(function(k){ return JSON.stringify(k)+":"+stableJson(v[k]); }).join(",")+"}";
    }
    function draftFingerprint(draft){
      try{
        var copy=JSON.parse(JSON.stringify(draft||null));
        if(copy && copy.data && typeof copy.data==="object") delete copy.data.modification_date;
        return stableJson(copy);
      }catch(e){ return ""; }
    }
    function draftHasContent(draft){
      var d=draft&&draft.data; if(!d) return false;
      if(String(d.name||"").trim()||String(d.description||"").trim()||String(d.personality||"").trim()||String(d.first_mes||"").trim()) return true;
      var e=d.character_book&&d.character_book.entries;
      return !!(e&&e.length);
    }
    /**
     * 「当前草稿相对角色库里那张卡，有没有未保存的改动」。
     *
     * 基线有两个来源（0.25.4）：
     *   ① `savedFingerprint` —— 本次页面生命周期里「刚载入 / 刚保存」记下的指纹；
     *   ② `originFingerprint` —— 宿主 `cc_getDraft` 回传的「库卡内容指纹」（`libraryContentFingerprint`）。
     * 刷新页面 / 新开会话之后 ① 是空的，而草稿已经从宿主那份恢复了（还带着 originId）——
     * 以前只认 ①，于是任何一次切卡都判「未保存」，必弹确认框（用户反馈的 100% 复现）。
     * 现在优先用 ①，没有就用 ②（宿主的权威基线）。
     */
    function draftIsUnsaved(draft, currentLibraryId, savedFingerprint, originFingerprint){
      if(!draftHasContent(draft)) return false;
      if(!currentLibraryId) return true;
      var base = (savedFingerprint!==null && savedFingerprint!==undefined && String(savedFingerprint)!=="")
        ? String(savedFingerprint)
        : String(originFingerprint||"");
      // 两个基线都拿不到 = 这个页面还没跟宿主对齐（例如插件升级后只刷新了页面、宿主还是旧版本，
      // 或者宿主没回 originFingerprint）。此时**宁可放行**：宿主对覆盖型动作有备份，0.24.3 起
      // 模型写完也会自动落库 —— 而拿一个必然为空的基线去弹框，只会让用户每次切卡都被打扰。
      if(!base) return false;
      return base !== draftFingerprint(draft);
    }
    function h(type,props){ var c=Array.prototype.slice.call(arguments,2); return React.createElement.apply(React,[type,props].concat(c)); }

    function nowSec(){ return Math.floor(Date.now()/1000); }
    function makeDraft(){
      return {
        spec:"chara_card_v3", spec_version:"3.0",
        data:{
          name:"", nickname:"", tags:[], creator:"", character_version:"0.1",
          description:"", personality:"", scenario:"",
          system_prompt:"", post_history_instructions:"",
          first_mes:"", alternate_greetings:[], group_only_greetings:[],
          mes_example:"", creator_notes:"", creator_notes_multilingual:{}, source:[], assets:[{type:"icon", uri:"ccdefault:", name:"main", ext:"png"}],
          creation_date: nowSec(), modification_date: nowSec(),
          character_book:{ name:"", description:"", scan_depth:4, token_budget:1200, recursive_scanning:false, extensions:{}, entries:[] }
        }
      };
    }

    // 问候语数组按「一条 = 一个 textarea」编辑，**不做任何「每行一条」序列化**：
    // 序列化会把元素内部的换行拆成多条（导入的多段问候语一编辑就损坏，且能通过校验静默导出），
    // 所以这里只提供纯数组访问器，读写都保持元素原文，不做 join/split。
    const GREETING_MAX=10;
    function setGreetingAt(arr, i, v){ var out=Array.isArray(arr)?arr.slice():[]; if(i>=0 && i<out.length) out[i]=String(v==null? "": v); return out; }
    function removeGreetingAt(arr, i){ var out=Array.isArray(arr)?arr.slice():[]; if(i>=0 && i<out.length) out.splice(i,1); return out; }
    function appendGreeting(arr){ var out=Array.isArray(arr)?arr.slice():[]; if(out.length>=GREETING_MAX) return out; out.push(""); return out; }

    // ══════════════════════════════════════════════════════════════════
    // [S4] createStore —— 状态与全部动作（本文件最大的一块）
    // ══════════════════════════════════════════════════════════════════

    function createStore(ctx){
      var draft=makeDraft();
      // store 层也需要取词（lastMsg 状态文案）。ctx.locale.bind(NS) 返回的函数在**调用时**才读当前语言，
      // 因此这里捕获一次即可随语言切换生效；locale 缺失时回退到内置词表，保证 store 不会因取词失败而崩。
      var t=(function(){
        try{ var f=ctx.locale.bind(NS); return function(k,p){ return f(k,p); }; }
        catch(e){ return function(k){ return zh[k]!==undefined? zh[k] : (en[k]!==undefined? en[k] : k); }; }
      })();
      // [S4.1] store 底座 —— loadSettings / emit / getSnapshot / subscribe / set（改这里会影响全部动作）
      function loadSettings(){
        try{
          var s=JSON.parse(localStorage.getItem("dsh-cc-studio-settings")||"null");
          if(s && typeof s==="object") return {
            poll: s.poll!==false,
            pollInterval: typeof s.pollInterval==="number" ? Math.max(0, Math.min(30, Math.round(s.pollInterval))) : 4,
            autoValidate: s.autoValidate!==false,
            autoSaveOnImport: !!s.autoSaveOnImport,
            // 默认开：升级上来的老设置里没有这个键，`!==false` 才会把默认值定成 true（旧行为只在新用户里成立）。
            draftLock: s.draftLock!==false,
            // 0.15.0 远程导入：地址默认留空，取宿主 cc_listTargets 里 remote.defaultBaseUrl（不在这里写死平台端口）。
            stBaseUrl: typeof s.stBaseUrl==="string" ? s.stBaseUrl : "",
            stAutoProbe: s.stAutoProbe!==false,
            stWorldMode: s.stWorldMode==="overwrite" ? "overwrite" : "skip",
            // 0.27.1：默认不覆盖（ST 里同名卡可能正是用户想保留的那张）；勾选才传 preserved_name。
            stOverwriteCard: s.stOverwriteCard===true,
            stUser: typeof s.stUser==="string" ? s.stUser : "",
            // 0.28.0 诊断日志等级（off/error/warn/info/debug）；客户端与宿主同一套值。
            // 0.42.0：0.29.0 那个「DeepSeek 专项优化」开关随整块功能删除，读设置时不再取它 ——
            // 老用户 localStorage 里留着的旧键会被自然忽略，不需要迁移，也不会报错。
            logLevel: (function(v){ return ["off","error","warn","info","debug"].indexOf(v)>=0 ? v : "info"; })(s.logLevel)
          };
        }catch(e){}
        return { poll:true, pollInterval:4, autoValidate:true, autoSaveOnImport:false, draftLock:true,
          stBaseUrl:"", stAutoProbe:true, stWorldMode:"skip", stOverwriteCard:false, stUser:"", logLevel:"info" };
      }
      var _saved = loadSettings();
      setClientLogLevel(_saved.logLevel);   // 客户端等级与设置项同步（rpc 埋点从第一刻起就按它过滤）
      // 兼容旧开关：poll=false 视为 0 秒
      if(_saved.poll===false) _saved.pollInterval = 0;
      // 0.12.3：CC 模式状态必须带「归属」（ccSessionId）。isCcMode 只是一个显示位，
      // 没有归属时它会在切会话的瞬间把上一个会话的结论当成新会话的结论 ——
      // 这就是「从 CC 会话切到非 CC 会话，胶囊不消失、要再切一次才消失」的根因。
      var draftPuller = null;   // 由 apply() 注入的「立即拉草稿」函数（手动刷新用，不节流）
      // 0.47.0（Issue #32）：工坊主题（Soft UI Evolution 亮 / 暗）；只存本地偏好，不写宿主。
      var _theme = "light"; try{ if(localStorage.getItem("dsh-cc-studio-theme") === "dark") _theme = "dark"; }catch(e){}
      var state={ draft: draft, draftStatus: null, cur:0, panelOpen:false, sideExpanded:false, isCcMode:false, ccSessionId:null, ccSource:"none", currentSessionId:null, slotWarn:null, alternateSlots:null, world:{ timeline:"", factions:"", geo:"", power:"", daily:"" }, busy:null, valid:{valid:true,errors:[],warnings:[]}, validationReport:null, lastMsg:null, library:[], libraryQuery:"", libraryCollapsed:false, libraryBusy:null, deletedSnapshots:[], theme:_theme, loreText:"", loreResult:null, loreDiff:null, loreBusy:false, loreError:null, groups:[], groupAdminOpen:false, groupAdminMsg:null, currentGroupId:"", relations:null, relBusy:null, relIssues:null, relByCheck:null, currentLibraryId:null, savedFingerprint:null, originFingerprint:null, lastSessionId:null, rpcError:null, libraryLoaded:false, logLevel:_saved.logLevel, logInfo:null, buildInfo:null, book:null, bookBusy:null, bookMerge:false, editingWorld:null, editingWorldRevert:null, editingText:null, pollEnabled:_saved.poll, pollInterval:_saved.pollInterval, autoValidate:_saved.autoValidate, autoSaveOnImport:_saved.autoSaveOnImport, draftLock:_saved.draftLock, lock:null, preview:null, llmDraft:null, llmWorld:null, llmDraftStatus:null, targets:null, exportOpen:false, exportTarget:null, exportBook:null, exportBookBusy:false,
        // 0.15.0 远程导入（SillyTavern）：地址/自动探测/同名书策略/认证都放 store；
        // 密码只在本次会话内存（stPass），绝不写 localStorage。
        stBaseUrl:_saved.stBaseUrl, stAutoProbe:_saved.stAutoProbe, stWorldMode:_saved.stWorldMode,
        stOverwriteCard:_saved.stOverwriteCard,
      stUser:_saved.stUser, stPass:"", stShowAuth:false, stProbe:null, stBusy:null, stResult:null,
      stCandidates:null,
        stImageB64:null, stImageName:null };
      var listeners=new Set();
      function emit(){ listeners.forEach(function(fn){ try{fn();}catch(e){console.error(e);} }); }
      function getSnapshot(){ return state; }
      function subscribe(fn){ listeners.add(fn); return function(){ listeners.delete(fn); }; }
      function set(up){ state=Object.assign({}, state, up); emit(); }
      // 0.27.3：传输层失败订阅（见文件开头的 rpc()）。只把「最近一次」失败放进 state，
      // 工坊顶部据此显示红色横幅 —— 失败绝不允许静默（0.27.0 迁移后失联时界面照常渲染本地草稿，
      // 用户看到的是「删不干净/存不上」，我们这边却一个字都没有）。
      onRpcFailure(function(info){
        if(!info){ if(state.rpcError) set({rpcError:null}); return; }
        var next={ endpoint:String(info.endpoint||""), code:String(info.code||""), status:Number(info.status||0), message:String(info.message||"") };
        var prev=state.rpcError;
        if(prev && prev.endpoint===next.endpoint && prev.code===next.code && prev.status===next.status) return;
        set({rpcError:next});
      });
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
      // [S4.3] CC 模式与会话归属 —— applyCcVerdict / applyChromeCc / setSessionId / reportKey
      function applyCcVerdict(sessionId, isCc, source){
        var sid = (typeof sessionId==="string" && sessionId) ? sessionId : null;
        if(!sid || sid !== (state.currentSessionId||null)) return false;   // 不属于当前会话：丢弃
        var next = !!isCc;
        var src = source || "none";
        if(next === state.isCcMode && state.ccSessionId === sid && state.ccSource === src) return false;
        set({ isCcMode: next, ccSessionId: sid, ccSource: src });
        return true;
      }
      function applyChromeCc(isCc){
        if((state.currentSessionId||null) !== null) return false;          // 会话域在管：根域无权表态
        if((state.ccSessionId||null) !== null) return false;               // 当前结论属于某个会话：不许覆盖
        var next = !!isCc;
        if(next === state.isCcMode) return false;
        // 「熄灭」只熄根域自己点亮的那一个：投影 / 主机得出的结论（哪怕 currentSessionId 一时
        // 还没发布、看起来像「没有会话」）不能被根域的 DOM 判断冲掉。
        if(!next && state.ccSource !== "dom") return false;
        set({ isCcMode: next, ccSource: "dom" });
        return true;
      }
      // 兼容旧调用（导出面 + 既有测试）：等价于根域的受限写入口。
      function setIsCcMode(v){ return applyChromeCc(v); }
      /**
       * 体检结果属于「哪张卡 + 哪个 rev」。换卡 / 草稿被模型改过之后，上一次的结论就不再属于这张卡。
       * 0.24.2 修复：以前 validationReport 只在点「校验」时更新，左栏切卡后总览还显示上一张卡的
       * 「3 个必须修」（用户截图）—— 现在 result 带上 key，过期立刻作废并由 effect 重跑。
       */
      function reportKeyFor(st){
        st = st || {};
        return String(state.currentLibraryId || st.cardId || "") + "#" + String(st.rev == null ? 0 : st.rev);
      }
      function reportKeyOf(){ return reportKeyFor(state.draftStatus); }
      /** 对外暴露的名字（store.reportKey()）——测试要求导出的方法都有同名函数声明。 */
      function reportKey(){ return reportKeyOf(); }
      function setDraftFromHost(draft, status){
        // 新快照的 key 与上次体检的 key 不一致 → 旧结论作废（valid 徽标沿用，等自动体检刷新）。
        try{
          var nextKey = reportKeyFor(status);
          var rep0 = state.validationReport;
          if(rep0 && rep0.key && rep0.key !== nextKey) set({ validationReport: null });
        }catch(e0){}
        try{ var j=JSON.stringify(draft); var curJ=JSON.stringify(state.draft); var stJ=JSON.stringify(status||null); var curStJ=JSON.stringify(state.draftStatus||null); if(stJ!==curStJ) set({draftStatus: status||null}); if(j!==curJ){ var nw=worldOfData(draft&&draft.data); var curW=state.world; if(JSON.stringify(nw)!==JSON.stringify(curW)) set({draft: draft, world: nw}); else set({draft: draft}); } }catch(e){ try{ set({draft: draft, world: worldOfData(draft&&draft.data)}); }catch(e2){ set({draft: draft}); } } }
      /**
       * 发布「当前会话」。**会话一变，CC 模式的结论立刻作废**（0.12.3 的核心修复）。
       *
       * 旧实现只在有 id 时写、从不写 null，也从不碰 isCcMode：
       *   ① 从 CC 会话切到非 CC 会话时，isCcMode 还是上一个会话的 true，胶囊赖着不走；
       *      能不能翻回 false 完全取决于「那一瞬间会话投影恰好可用」——用户看到的是
       *      「再切一次才消失」（第二次切换时投影才到）。
       *   ② 切到新会话页（此时没有会话）时 currentSessionId 永远停在上一个会话，根域实例
       *      继续拿旧会话 id 判定，新会话页的预设芯片永远接管不了。
       * 现在：id 变化 = 旧结论与旧会话一起进入「待定」（isCcMode=false + ccSessionId=null），
       * 由会话投影或主机 RPC 重新确认（见 useCcPreset）。宁可短暂不显示，也不显示错的。
       */
      function setSessionId(id){
        var next = (typeof id==="string" && id) ? id : null;
        if(next === (state.currentSessionId||null)) return;
        var up = {
          currentSessionId: next,
          isCcMode: false,
          ccSessionId: null,
          ccSource: next ? "pending" : "none"
        };
        // 0.25.4：**换了会话**（两边都有 id 且不同）时，草稿的「来源卡 id」与两个「已保存基线」
        // 都属于旧会话那把草稿槽，必须一起清掉 —— 否则新会话里第一次切卡会拿旧会话的基线去比，
        // 直接弹「还没保存到角色库」（用户反馈：新建会话 → 开工坊 → 切角色，必弹）。
        // 只清基线、不动 `draft`：正在显示的草稿由紧随其后的 pullDraft 覆盖；而「只读预览」
        // 期间不该被清空（预览是用户主动打开的一张卡，不属于会话切换的语义）。
        if(next && state.lastSessionId && state.lastSessionId !== next){
          ccLog("info", "session.switch", { from: id8(state.lastSessionId), to: id8(next) });
          up.currentLibraryId = null;
          up.savedFingerprint = null;
          up.originFingerprint = null;
        }
        if(next) up.lastSessionId = next;
        set(up);
      }
      /** 宿主回传的「库卡内容指纹」基线（0.25.4）：只参与「未保存」判定，不参与渲染。 */
      function setOriginFingerprint(fp){
        var next = (typeof fp==="string" && fp) ? fp : null;
        if(next === (state.originFingerprint||null)) return;
        set({originFingerprint: next});
      }
      // 草稿槽不一致告警（issue #5）：主机回传的 key 与我们要的不是同一把时，绝不把它当当前草稿画出来。
      function setSlotWarn(w){ set({slotWarn: w||null}); }
      function setAlternateSlots(list){ set({alternateSlots: (list && list.length)? list : null}); }
      // ———————————————— 0.11.0 LLM 草稿锁：只读 / 只读预览 ————————————————
      // 锁的状态来自宿主 cc_getDraft 的 draftStatus.lock（不另开端点）：轮询本来就在跑，
      // 多一条 RPC 只会多出一个「客户端与宿主对锁看法不一致」的窗口。
      // 判定必须只用宿主给的字段（stale / active 由宿主按自己的时钟算好）：客户端再算一遍时间，
      // 一旦两边时钟/时区有偏差，就会出现「宿主说锁着、界面说能写」的裂缝。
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
       * 0.42.3：删卡清草稿改由宿主删卡级联完成，客户端不再有「确认过删除就 hard 强制写空卡」
       * 的旁路；这里只剩「用户关掉保护」这一种 force。
       */
      function forceArgs(args){
        var out = Object.assign({}, args||{});
        if(!state.draftLock) out.force = true;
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
      // [S4.6] 草稿推送与 CC 探测 —— pushDraftToHost / refreshFromHostForLock / checkIsCcMode / updateDraft
      function pushDraftToHost(){
        // 第二道闸：UI 已经只读（输入框 readOnly / 按钮 disabled），这里防的是「锁在两次轮询之间
        // 突然出现」与程序化调用 —— 锁定时把本地草稿推上去，等于替 LLM 覆盖它正在写的内容。
        // 0.42.3：删卡清草稿不再走客户端强制推空卡（宿主删卡级联负责）；这里只服务普通编辑。
        if(isReadOnly()) return;
        try{
          var sid = state.currentSessionId || null;
          var args = sid ? {draft: state.draft, sessionId: sid} : {draft: state.draft};
          rpc("cc_setDraft", forceArgs(args)).then(function(res){
            // 「拉草稿」与「写草稿」之间的窗口里 LLM 上了锁：宿主明确拒绝（details.code=draft-locked）。
            // 拉一次 cc_getDraft 把锁与盘上真实草稿拉回来，并把「这次修改没写进去」说清楚 ——
            // 否则用户只会看到刚打的字过几秒自己变回去，完全不知道发生了什么。
            if(res && res.ok===false && res.error && res.error.details && res.error.details.code==="draft-locked"){
              set({lastMsg: t("lock.msg.writeBlocked")});
              refreshFromHostForLock();
            } else if(res && res.ok===false){
              // 0.35.1：**任何**写盘失败都要说出来，不能只认 draft-locked。
              // 用户报的「删了库卡、重启后那张卡又回到草稿」就是这里静默吞掉了 invalid-card
              // （清空后的空卡没有名字，被宿主的写盘门禁拒了；界面清了、盘上还是旧卡）。
              var code = String((res.error && res.error.details && res.error.details.code) || (res.error && res.error.code) || "unknown");
              var detail = String((res.error && res.error.message) || "").slice(0, 120);
              set({ lastMsg: t("store.writeFailed", { code: code, detail: detail }) });
            }
          }).catch(function(){});
        }catch(e){}
      }
      /** 写被锁拒绝后的补救：拉一次 cc_getDraft，刷新锁（顺带同步盘上真实草稿）。没有会话 id 就不拉（铁律）。 */
      function refreshFromHostForLock(){
        var sid = state.currentSessionId || null;
        if(!sid) return Promise.resolve();
        return rpc("cc_getDraft", {sessionId: sid}).then(function(res){
          if(!res || !res.ok || !res.value) return;
          var st = res.value.draftStatus || null;
          if(st) setLock(st.lock || null);
          if(!res.value.draft) return;
          if(state.preview) setLlmDraft(res.value.draft, st);
          else setDraftFromHost(res.value.draft, st);
        }).catch(function(){});
      }
      // —— 主机侧的 CC 模式确认（0.12.3 重写）——
      // 旧实现有三个坑叠在一起：
      //   ① 响应没有会话归属校验：切会话期间晚到的 cc_isCcMode 会把上一个会话的结论写到新会话上；
      //   ② _ccCheckInflight 直接丢弃「同会话的第二次请求」，于是切换过程中最重要的一次确认消失；
      //   ③ 唯一的调用点带着 `if(!isCcMode)` 的前置条件 —— 从「是」切到「不是」的路径**永远问不到主机**，
      //      而这条路径正是用户报的 bug（切到非 CC 会话胶囊不消失）。
      // 现在：查询序号 + 当前会话归属双重校验；失败一律不写（宁可不显示，也不写假结论）。
      var _ccCheckAt = {};
      var _ccSeq = 0;
      function checkIsCcMode(sessionId, force){
        var key = (typeof sessionId==="string" && sessionId) ? sessionId : null;
        if(!key) return Promise.resolve(false);
        var now = Date.now();
        // 同一会话 5s 内最多查一次；force 绕过（会话刚切换时必须立刻查）
        if(!force && _ccCheckAt[key] && now - _ccCheckAt[key] < 5000) return Promise.resolve(false);
        _ccCheckAt[key] = now;
        var seq = ++_ccSeq;
        return rpc("cc_isCcMode", {sessionId: key}).then(function(res){
          if(seq !== _ccSeq) return false;                          // 已经有更新的一次查询
          if((state.currentSessionId||null) !== key) return false;   // 已经切走了
          if(!res || !res.ok) return false;                          // 查询失败：保持现状，不写假结论
          try{ refreshBuildInfo(); }catch(e){}                       // 0.44.0（Issue #21）：顺手刷新 build / 是否需要重启
          return applyCcVerdict(key, !!(res.value && res.value.isCc), "host");
        }).catch(function(){ return false; });
      }
      function updateDraft(mut){
        // 只读（LLM 锁定 / 预览）时连本地草稿都不改：改了不落盘，下一次轮询就会被宿主版本覆盖 ——
        // 用户看到的是「刚打的字凭空消失」，比一开始就拦下来更费解。
        if(isReadOnly()) return;
        var d=JSON.parse(JSON.stringify(state.draft));
        mut(d.data);
        // 无实际改动则不落盘、不推宿主、不动 modification_date：
        // 否则「打开大框 → 取消」这类空操作也会刷新修改时间并触发一次宿主写入
        if(JSON.stringify(d.data)===JSON.stringify(state.draft.data)) return;
        d.data.modification_date=nowSec();
        set({draft:d});
        setTimeout(pushDraftToHost, 120);
      }
      // 注：expandIdea / expandWorld 两个 RPC 的前身由宿主侧 mock 提供，已在 67172fd 随示例数据一并删除；
      // 宿主 dispatch 无此 endpoint（会返回 unknown-endpoint），且五维/角色扩写已由 CC 预设的
      // cc_patch_world / cc_patch_character 工具承担，故此处客户端死代码一并移除。
      /**
       * 让模型修（0.24.0）：把拼好的提示词发进当前会话。
       * 前置条件全部在客户端先挡一遍（会话 / CC 模式 / 非空），因为它们决定「发出去有没有用」：
       * 非 CC 模式下模型没有 cc_* 工具，消息发了也只会聊两句。
       */
      async function promptModel(payload){
        var sid = state.currentSessionId || null;
        if(!sid){ set({ lastMsg: t("workshop.fixModel.noSession") }); return false; }
        if(!state.isCcMode){ set({ lastMsg: t("workshop.fixModel.noCc") }); return false; }
        var text = String((payload && payload.text) || "").trim();
        if(!text){ set({ lastMsg: t("workshop.fixModel.empty") }); return false; }
        set({ busy:"promptModel" });
        try{
          var res = await rpc("cc_promptSession", { sessionId: sid, text: text });
          if(res && res.ok && res.value && res.value.accepted){
            set({ busy:null, lastMsg: t("workshop.fixModel.sent") });
            return true;
          }
          set({ busy:null, lastMsg: promptModelError(res) });
          return false;
        }catch(e){
          set({ busy:null, lastMsg: String((e && e.message) || e) });
          return false;
        }
      }
      /** 把宿主 / Remote 的错误码翻成一句人话（未知码保留原文，不吞细节）。 */
      function promptModelError(res){
        var err = (res && res.error) || {};
        var details = err.details || {};
        var code = String(details.code || "");
        var remote = String(details.remoteCode || "");
        if(code === "no-session-controller") return t("workshop.fixModel.noController");
        if(code === "no-session") return t("workshop.fixModel.noSession");
        if(code === "empty-prompt") return t("workshop.fixModel.empty");
        if(code === "prompt-too-long") return t("workshop.fixModel.tooLong");
        if(code === "prompt-failed"){
          if(remote === "session/not-found") return t("workshop.fixModel.sessionGone");
          if(remote === "session/agent-busy") return t("workshop.fixModel.busy");
          return t("workshop.fixModel.failed", { msg: String(err.message || remote || "unknown") });
        }
        return t("workshop.fixModel.failed", { msg: String(err.message || code || "unknown") });
      }
      async function validate(){
        set({busy:"validate"});
        try{
          // 0.29.5（审计 P1）：**发请求前**先记下这份报告属于哪张卡 / 哪个 rev。
          // 以前在响应到达时才取 reportKeyOf()：这期间用户切了卡，A 的 errors/warnings 会被
          // 记成「属于 B」，而 B 自己的自动体检看到 key 已匹配就直接跳过 —— B 永远得不到自己的报告。
          var reqKey = reportKeyOf();
          var res=await rpc("validate", { card: state.draft });
          if(res && res.ok){
            // 请求期间切了卡 → 这份结论属于上一张卡，**丢掉**（只收尾 busy）。
            // 记到当前卡上正是 0.24.2 之后残留的「切角色还显示上一张卡的必须修」的另一条路径。
            if(reqKey !== reportKeyOf()){ set({busy:null}); return; }
            set({busy:null, valid: res.value, lastMsg: res.value.valid? t("store.validatePassed"):t("store.validateFailed"),
            // 0.19.0：把一致性清单留在 store 里给工具栏面板用（只存本次结果，不累积）。
            // 0.23.1：体检报告要按「结构 / 内容」分组，所以把 structural 与 valid 一起留在快照里
            // （以前只留 consistency + canon，结构错误只能去导出弹层看平铺字符串）。
            validationReport: { at: Date.now(),
              key: reqKey,
              valid: !!res.value.valid,
              errors: res.value.errors || [],
              warnings: res.value.warnings || [],
              structural: res.value.structural || null,
              consistency: res.value.consistency || null,
              canon: res.value.canon || null } }); }
          else set({busy:null, lastMsg: String(res.error.message)});
        }catch(e){ set({busy:null, lastMsg:String(e.message)}); }
      }
      // [S4.7] 导入与导出 —— b64 编解码 / handleImportedDraft / importAny / exportJSON·PNG·CHARX / embedIntoPng
      function arrayBufferToB64(buf){
        var bytes=new Uint8Array(buf);
        var chunk=0x8000, out="";
        for(var i=0;i<bytes.length;i+=chunk){
          out+=String.fromCharCode.apply(null, bytes.subarray(i, i+chunk));
        }
        return btoa(out);
      }
      function b64ToBytes(b64){
        var bin=atob(b64);
        var bytes=new Uint8Array(bin.length);
        for(var i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
        return bytes;
      }
      /**
       * 导入结果的统一收尾。`upgradedFrom` 非空 = 这份卡原来是 V2/V1（0.9.1 B2 自动升级成 CCv3），
       * 必须在提示里说出来 —— 静默把一张 V2 卡变成 V3 形状不算「什么都没发生」。
       */
      function handleImportedDraft(obj, label, upgradedFrom){
        // 非锁定导入 = 真的要写草稿（锁已释放/超时，或用户关掉了保护）：先把预览态清掉，
        // 否则横幅还挂在「预览 xxx」，显示内容却已经被换成导入的卡（两个状态互相矛盾）。
        if(state.preview) set({preview:null, llmDraft:null, llmWorld:null, llmDraftStatus:null});
        obj.spec_version=obj.spec_version||"3.0";
        obj.data.character_book=obj.data.character_book||{name:"",description:"",scan_depth:4,token_budget:1200,recursive_scanning:false,extensions:{},entries:[]};
        if(!Array.isArray(obj.data.character_book.entries)) obj.data.character_book.entries=[];
        if(!Array.isArray(obj.data.group_only_greetings)) obj.data.group_only_greetings=[];
        if(!Array.isArray(obj.data.alternate_greetings)) obj.data.alternate_greetings=[];
        if(!Array.isArray(obj.data.tags)) obj.data.tags=[];
        if(!Array.isArray(obj.data.assets)) obj.data.assets=[{type:"icon",uri:"ccdefault:",name:"main",ext:"png"}];
        setDraftFromHost(obj);
        var msg=t("store.importedOk",{k:label.trim(), name:(obj.data.name||t("workshop.library.unnamed")), n:(obj.data.character_book.entries.length||0)});
        if(upgradedFrom) msg += " · " + t("store.importedUpgraded",{v:(String(upgradedFrom)==="chara_card_v1"? "V1":"V2")});
        set({currentLibraryId:null, savedFingerprint:null, originFingerprint:null, lastMsg: msg});
        setTimeout(pushDraftToHost,80);
        if(state.autoValidate) rpc("validate",{card:obj}).then(function(r){ if(r&&r.ok) set({valid:r.value}); }).catch(function(){});
        if(state.autoSaveOnImport){
          setTimeout(function(){
            var sid=state.currentSessionId||null;
            var args={draft: obj}; if(sid) args.sessionId=sid;
            rpc("cc_saveToLibrary", args).then(function(res){ if(res&&res.ok){ set({currentLibraryId: res.value.id, lastMsg:t("store.importedSaved",{name:(res.value.meta.name||res.value.id)})}); refreshLibrary(); }}).catch(function(){});
          }, 200);
        }
      }
      /**
       * 宿主在锁 active 时把导入结果原样退回（`locked:true` + `preview`），**不写草稿**。
       * 这里只负责进只读预览 + 保留 upgradedFrom 提示；自动校验/自动保存都不能跑 ——
       * 那会把「只是看了一眼」的预览卡真的写进角色库（用户没点过保存）。
       */
      function enterPreviewFromLocked(res, label){
        if(!res || !res.ok || !res.value || res.value.locked!==true || !res.value.preview) return false;
        setLock(res.value.lock || null);   // 同 loadFromLibrary：响应里的锁立刻生效，别等下一次轮询
        enterPreview(res.value.preview);
        // 方括号读 upgradedFrom：st-compat 的源码守卫按字面量统计「三条导入路径都把它交给提示」，
        // 这里的共用收尾不该被算成第四条路径。
        var upgradedFrom = (res.value && res.value["upgradedFrom"]) || null;
        var msg = t("lock.msg.importedPreview", {k:String(label||"").trim(), name:previewNameOf(res.value.preview)});
        if(upgradedFrom) msg += " · " + t("store.importedUpgraded",{v:(String(upgradedFrom)==="chara_card_v1"? "V1":"V2")});
        set({lastMsg: msg});
        return true;
      }
      function importAny(){
        try{
          var inp=document.createElement("input");
          inp.type="file"; inp.accept=".json,.png,.charx,.zip,application/json,image/png,application/zip";
          inp.onchange=function(){
            var f=inp.files && inp.files[0]; if(!f) return;
            // 0.24.3：导入也是「覆盖草稿」，未保存时先问一句（宿主会备份，但备份没有恢复入口）。
            if(draftIsUnsaved(state.draft, state.currentLibraryId, state.savedFingerprint, state.originFingerprint)){
              var allow=false;
              try{ allow = (typeof window!=="undefined" && typeof window.confirm==="function") ? window.confirm(t("store.unsavedImport")) : false; }catch(e0){ allow=false; }
              if(!allow){ set({lastMsg:t("store.unsavedNoConfirm")}); return; }
            }
            var nameLower=String(f.name||"").toLowerCase();
            var isPng=nameLower.endsWith(".png");
            var isCharx=nameLower.endsWith(".charx") || nameLower.endsWith(".zip");
            var isJson=nameLower.endsWith(".json");
            // 兜底：按文件 type
            if(!isPng && !isCharx && !isJson){
              if(f.type==="image/png") isPng=true;
              else if(f.type==="application/zip" || f.type==="application/x-zip-compressed") isCharx=true;
              else isJson=true;
            }
            if(isJson){
              // 0.9.1（B2）：JSON 也交给宿主升级 —— 客户端以前自己 parse 且只认 chara_card_v3，
              // 于是 ST 里导出的 V2 卡一张都进不来。现在三条导入路径（JSON/PNG/CHARX）共用宿主那份
              // upgradeCardToV3，客户端只负责把文本递过去、把「已升级」说出来。
              var reader=new FileReader();
              reader.onload=function(){
                try{
                  var text=String(reader.result||"");
                  var sid=state.currentSessionId||null;
                  var args=forceArgs(sid?{json:text, sessionId:sid}:{json:text});
                  set({lastMsg:t("store.parsingJson"), busy:"importJson"});
                  rpc("cc_importFromJson", args).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " JSON")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " JSON", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              reader.onerror=function(){ set({lastMsg:t("store.errReadFileFailed")}); };
              reader.readAsText(f,"utf-8");
            } else if(isPng){
              var r2=new FileReader();
              r2.onload=function(){
                try{
                  var b64=arrayBufferToB64(r2.result);
                  var sid=state.currentSessionId||null;
                  var args=forceArgs(sid?{b64:b64, sessionId:sid}:{b64:b64});
                  set({lastMsg:t("store.parsingPng"), busy:"importPng"});
                  rpc("cc_importFromPng", args).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " PNG")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " PNG", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errPngImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errPngImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errPngImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              r2.onerror=function(){ set({lastMsg:t("store.errReadPngFailed")}); };
              r2.readAsArrayBuffer(f);
            } else if(isCharx){
              var r3=new FileReader();
              r3.onload=function(){
                try{
                  var b64c=arrayBufferToB64(r3.result);
                  var sid2=state.currentSessionId||null;
                  var args2=forceArgs(sid2?{b64:b64c, sessionId:sid2}:{b64:b64c});
                  set({lastMsg:t("store.parsingCharx"), busy:"importCharx"});
                  rpc("cc_importFromCharx", args2).then(function(res){
                    set({busy:null});
                    if(enterPreviewFromLocked(res, " CHARX")) return;
                    if(res && res.ok && res.value && res.value.draft){
                      handleImportedDraft(res.value.draft, " CHARX", res.value.upgradedFrom);
                    } else set({lastMsg:t("store.errCharxImportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                  }).catch(function(e){ set({busy:null, lastMsg:t("store.errCharxImportFailed",{msg:String(e&&e.message||e)})}); });
                }catch(e){ set({lastMsg:t("store.errCharxImportFailed",{msg:String(e&&e.message||e)})}); }
              };
              r3.onerror=function(){ set({lastMsg:t("store.errReadCharxFailed")}); };
              r3.readAsArrayBuffer(f);
            }
          };
          inp.click();
        }catch(e){ set({lastMsg:String(e&&e.message||e)}); }
      }
      function importJSON(){ return importAny(); }

      /**
       * 导出 JSON。0.9.0：若在导出页勾了「并入共享条目」，则**只在导出的副本上**把该组的共享世界书
       * 里卡里还没有的条目补进去（给不支持全局世界书的客户端兜底）——草稿本身一个字节都不动。
       * 0.9.1：同样只在副本上写 ST 的世界书绑定（`data.extensions.world`）。
       */
      function exportJSON(){
        // 0.13.0：JSON 也在宿主导出（目标适配层/共享书合并/绑定都只有一份实现），客户端只下载。
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var gid=exportScope().gid;
        var args={};
        if(sid) args.sessionId=sid;
        if(bound) args.stWorld=bound;
        if(gid) args.groupId=gid;
        if(state.bookMerge) args.bookMerge=true;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        rpc("cc_exportJson", args).then(function(res){
          if(res && res.ok && res.value && typeof res.value.content === "string"){
            var v=res.value;
            var blob=new Blob([v.content],{type:v.mime||"application/json"});
            var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=v.filename||((state.draft.data.name||"card")+".json"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
            set({lastMsg: (v.merged? t("store.exportedJson") + " " + t("export.book.merged",{n:String(v.merged)}) : t("store.exportedJson"))
              + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
          } else set({lastMsg:String((res && res.error && res.error.message) || t("common.unknownError"))});
        }).catch(function(e){ set({lastMsg:String(e && e.message || e)}); });
      }
      function exportPNG(){
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var args=sid?{sessionId:sid}:{};
        if(bound) args.stWorld=bound;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        set({busy:"exportPng", lastMsg:t("store.generatingPng")});
        rpc("cc_exportPng", args).then(function(res){
          set({busy:null});
          if(res && res.ok && res.value && res.value.b64){
            try{
              var bytes=b64ToBytes(res.value.b64);
              var blob=new Blob([bytes],{type:"image/png"});
              var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=res.value.filename||((state.draft.data.name||"card")+".png"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
              set({lastMsg:t("store.exportedPng",{name:(res.value.filename||"card.png")}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
            }catch(e){ set({lastMsg:t("store.errPngExportFailed",{msg:String(e&&e.message||e)})}); }
          } else set({lastMsg:t("store.errPngExportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
        }).catch(function(e){ set({busy:null, lastMsg:t("store.errPngExportFailed",{msg:String(e&&e.message||e)})}); });
      }
      function embedIntoPng(){
        try{
          var inp=document.createElement("input");
          inp.type="file"; inp.accept=".png,image/png";
          inp.onchange=function(){
            var f=inp.files && inp.files[0]; if(!f) return;
            if(f.size > 12*1024*1024){ set({lastMsg:t("store.errImageTooLarge")}); return; }
            var reader=new FileReader();
            reader.onload=function(){
              try{
                var b64=arrayBufferToB64(reader.result);
                var sid=state.currentSessionId||null;
                var bound=exportWorldName();
                var args=sid?{sessionId:sid, imageB64:b64}:{imageB64:b64};
                if(bound) args.stWorld=bound;
                var tgt=state.exportTarget;
                if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
                set({busy:"exportPng", lastMsg:t("store.writingPng",{name:f.name})});
                rpc("cc_exportPng", args).then(function(res){
                  set({busy:null});
                  if(res && res.ok && res.value && res.value.b64){
                    try{
                      var bytes=b64ToBytes(res.value.b64);
                      var blob=new Blob([bytes],{type:"image/png"});
                      var a=document.createElement("a"); a.href=URL.createObjectURL(blob); a.download=res.value.filename||((state.draft.data.name||"card")+".png"); a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); },800);
                      set({lastMsg:t("store.wrotePng",{name:(res.value.filename||f.name)}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
                    }catch(e){ set({lastMsg:t("store.errWritePngFailed",{msg:String(e&&e.message||e)})}); }
                  } else set({lastMsg:t("store.errWritePngFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
                }).catch(function(e){ set({busy:null, lastMsg:t("store.errWritePngFailed",{msg:String(e&&e.message||e)})}); });
              }catch(e){ set({lastMsg:t("store.errReadImageFailedWith",{msg:String(e&&e.message||e)})}); }
            };
            reader.onerror=function(){ set({lastMsg:t("store.errReadImageFailed")}); };
            reader.readAsArrayBuffer(f);
          };
          inp.click();
        }catch(e){ set({lastMsg:String(e&&e.message||e)}); }
      }
      function exportCharx(){
        var sid=state.currentSessionId||null;
        var bound=exportWorldName();
        var args=sid?{sessionId:sid}:{};
        if(bound) args.stWorld=bound;
        var tgt=state.exportTarget;
        if(tgt && tgt.id) args.cardId=tgt.id;   // 0.14.1：导出指定已存卡（不要求先载入）
        set({busy:"exportCharx", lastMsg:t("store.generatingCharx")});
        rpc("cc_exportCharx", args).then(function(res){
          set({busy:null});
          if(res && res.ok && res.value && res.value.b64){
            try{
              var bytes2=b64ToBytes(res.value.b64);
              var blob2=new Blob([bytes2],{type:"application/zip"});
              var a2=document.createElement("a"); a2.href=URL.createObjectURL(blob2); a2.download=res.value.filename||((state.draft.data.name||"card")+".charx"); a2.click(); setTimeout(function(){ URL.revokeObjectURL(a2.href); },800);
              set({lastMsg:t("store.exportedCharx",{name:(res.value.filename||"card.charx")}) + (bound? " · " + t("export.stWorldBound",{name:bound}) : "")});
            }catch(e){ set({lastMsg:t("store.errCharxExportFailed",{msg:String(e&&e.message||e)})}); }
          } else set({lastMsg:t("store.errCharxExportFailed",{msg:(res&&res.error?String(res.error.message):t("common.unknownError"))})});
        }).catch(function(e){ set({busy:null, lastMsg:t("store.errCharxExportFailed",{msg:String(e&&e.message||e)})}); });
      }
      // 0.30.0：写入落到「这一维真正存的地方」—— 有 cc_world_ref 承载条目就改条目正文（装饰器原样保留），
      // 没有才写 extensions.cc_world。不再无条件写 cc_world，否则「面板改完」与「对话里插入」又分家。
      // 0.32.2：只读时直接不动 —— 以前先 set({world}) 再让 updateDraft 静默 return，输入框会「先变、
      // 下一次轮询又被弹回旧值」，看起来像打字丢了。
      // [S4.8] 世界编辑 · 弹框 · 分组 —— setWorldPatch / addEntry / editingText / openGroupAdmin / openRelations / syncDraftAfterPromote
      function setWorldPatch(k,v){ if(isReadOnly()) return; var w=Object.assign({}, state.world); w[k]=String(v); set({world:w}); updateDraft(function(d){ setWorldDim(d, k, String(v)); }); }
      // 世界观大框：打开时记下快照，「取消」据此回滚（大框是输入即同步，没有未提交缓冲区）
      function setEditingWorld(k){
        if(!k){ set({editingWorld:null, editingWorldRevert:null}); return; }
        var snap=String(state.world[k]||"");
        set({ editingWorld:k, editingWorldRevert:function(){
          var w=Object.assign({}, state.world); w[k]=snap; set({world:w});
          updateDraft(function(d){ setWorldDim(d, k, snap); });
        }});
      }
      function cancelEditingWorld(){
        var revert=state.editingWorldRevert;
        set({editingWorld:null, editingWorldRevert:null});
        if(typeof revert==="function"){ try{ revert(); }catch(e){ set({lastMsg:t("store.errRollbackFailed",{msg:String(e&&e.message||e)})}); } }
      }
      function setEditingText(title, value, setter, revert){ set({editingText: {title, value, setter, revert}}); }
      function clearEditingText(){ set({editingText: null}); }
      // 「取消」= 回滚到打开时的值，而不是像「完成」那样落盘
      function cancelEditingText(){
        var et=state.editingText;
        set({editingText: null});
        if(et && typeof et.revert==="function"){ try{ et.revert(); }catch(e){ set({lastMsg:t("store.errRollbackFailed",{msg:String(e&&e.message||e)})}); } }
      }
      function updateEditingText(v){
        var et=state.editingText;
        if(!et) return;
        set({editingText: {title: et.title, value: v, setter: et.setter, revert: et.revert}});
        try{ et.setter(v); }catch(e){}
      }
      function addEntry(){
        updateDraft(function(d){
          d.character_book.entries.push({ enabled:true, insertion_order:d.character_book.entries.length, use_regex:false, constant:false, name:t("store.newEntryName"), keys:[t("store.newEntryKey")], content:t("store.newEntryContent"), id: Date.now() });
        });
        if(state.loreResult) runLorePreview(state.loreText || t("workshop.lore.sample1"));
      }
      function setLibraryQuery(v){ set({libraryQuery: String(v).slice(0,40)}); }
      // ———————————————— 0.8.0 人物关系图谱 / 群聊分组 ————————————————
      // 关系数据活在宿主侧（<DSH_HOME>/cc-groups/），前端只通过 RPC 读写；「卡属于哪个组」由库条目
      // 的 meta.groupId 决定（分组文件里不存成员），所以这里每次入组/移组后都要 refreshLibrary。
      function setCurrentGroupId(id){
        var gid = String(id || "");
        set({currentGroupId: gid});
        // "" = 全部（不过滤）、"__none" = 只看未分组：这两个都不是真分组，没有图谱可载
        if(gid && gid !== "__none"){ loadGroup(gid); loadBook(gid); } else { set({relations:null, book:null}); }
      }
      async function refreshGroups(){
        try{
          var res = await rpc("cc_listGroups", {});
          if(res && res.ok && res.value){ set({groups: res.value.groups||[]}); return; }
          // 宿主半还是旧代码时这里会拿到 unknown-endpoint —— 那是「只刷新了页面、没重启 dsh」的典型信号，
          // 直接说人话，别让用户对着一堆没反应的按钮猜（0.8.1）。
          var code = res && res.error && res.error.details && res.error.details.code;
          if(code === "unknown-endpoint"){ set({lastMsg: t("workshop.group.needRestart")}); return; }
          set({lastMsg: String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
      }
      // 0.39.0：左栏头部的「分组」入口打开管理弹层。打开时清掉上一轮动作留下的提示，
      // 并顺手刷新一次列表（别的窗口 / 模型改了组，打开就能看到最新的）。
      function openGroupAdmin(){ set({groupAdminOpen:true, groupAdminMsg:null}); refreshGroups(); }
      function closeGroupAdmin(){ set({groupAdminOpen:false, groupAdminMsg:null}); }
      /** 从某个分组面板直接进关系视图（折叠面板标题上的「关系」按钮用它）。 */
      function openRelationsFor(gid){
        var id = String(gid || "");
        if(!id || id === "__none"){ set({lastMsg: t("workshop.rel.pickGroup")}); return; }
        set({currentGroupId: id, cur: 4});
        loadGroup(id);
      }
      /** 0.8.1：从侧栏进关系视图。未选具体分组时**给一句提示**，而不是把按钮静默禁用（用户会以为坏了）。 */
      function openRelations(){
        var gid = String(state.currentGroupId || "");
        if(!gid || gid === "__none"){ set({lastMsg: t("workshop.rel.pickGroup")}); return; }
        set({cur: 4});
        loadGroup(gid);
      }
      async function loadGroup(id){
        var gid = String(id || state.currentGroupId || "");
        if(!gid){ set({relations:null, relIssues:null}); return; }
        set({relBusy:"load"});
        try{
          var res = await rpc("cc_getGroup", {id: gid});
          // 换了组就把上一次的体检清单清掉：留着会让用户以为新组也有那些问题（0.10.0）
          if(res && res.ok && res.value) set({relations: res.value, relIssues:null, relByCheck:null});
          else set({relations:null, relIssues:null, relByCheck:null, lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      // ——— 0.9.0 组级共享世界书：一组一份，成员卡里只留私有条目 ———
      async function loadBook(groupId){
        var gid = String(groupId || state.currentGroupId || "");
        if(!gid){ set({book:null}); return; }
        set({bookBusy:"load"});
        try{
          var res = await rpc("cc_getBook", {groupId: gid});
          if(res && res.ok && res.value){ set({book: res.value}); if(state.loreResult) runLorePreview(state.loreText || t("workshop.lore.sample1")); }
          else set({book:null, lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      async function patchBook(args){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy:"patch"});
        try{
          var res = await rpc("cc_patchBook", Object.assign({groupId: gid}, args||{}));
          if(res && res.ok && res.value){ await loadBook(gid); set({lastMsg:t("book.saved",{rev:String(res.value.rev)})}); }
          else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      /**
       * 提升之后同步**界面里的草稿**（与工具半 syncDraftAfterPromote 同一套判据）。
       *
       * 宿主半 `cc_promoteBook` 删的是**库里的卡**，界面里这份草稿是另一个副本 —— 不同步的话，
       * 用户接着点「保存当前」就会把刚删掉的重复条目原样写回去，去重白做且毫无提示。
       * 三条自律：① 只对「这次真的被删过条目、且正是当前编辑的那张卡」动手；
       * ② 只认**内容逐字相符**（用户在界面里改过内容的条目一律不动）；
       * ③ 共享书没读到（state.book 为空）时什么都不做 —— 宁可不同步，也不猜着删。
       */
      function syncDraftAfterPromote(v){
        // 预览/锁定时界面里的草稿不是 LLM 那份：这时去删条目 = 改错对象
        if(isReadOnly()) return 0;
        try{
          var cid = String(state.currentLibraryId||"");
          if(!cid) return 0;
          var touched = ((v && Array.isArray(v.perCard)) ? v.perCard : []).filter(function(c){
            return c && !c.error && c.removed > 0 && String(c.id) === cid;
          });
          if(!touched.length) return 0;
          var bk = state.book;
          var bookEntries = (bk && bk.book && bk.book.data && Array.isArray(bk.book.data.entries)) ? bk.book.data.entries : [];
          var contents = {};
          bookEntries.forEach(function(e){ var c = String((e && e.content)==null? "" : e.content); if(c.trim()) contents[c] = true; });
          var d = state.draft;
          var entries = (d && d.data && d.data.character_book && Array.isArray(d.data.character_book.entries)) ? d.data.character_book.entries : [];
          var removed = 0;
          entries.forEach(function(e){ if(contents[String((e && e.content)==null? "": e.content)]) removed++; });
          if(!removed) return 0;
          updateDraft(function(data){
            var cb = data.character_book;
            if(!cb || !Array.isArray(cb.entries)) return;
            cb.entries = cb.entries.filter(function(e){ return !contents[String((e && e.content)==null? "": e.content)]; });
          });
          return removed;
        }catch(e){ return 0; }
      }
      /** 提升去重：`apply` 为假时只扫描预览（宿主半默认也是 dryRun，两边都不写盘）。 */
      async function promoteBook(keys, apply){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy: apply? "promote" : "scan"});
        try{
          var res = await rpc("cc_promoteBook", {groupId: gid, apply: !!apply, keys: (keys && keys.length)? keys : undefined});
          if(res && res.ok && res.value){
            var v = res.value;
            var msg = v.dryRun
              ? t("book.promotePreview",{n:String(v.wouldPromote||0), m:String(v.removedTotal||0)})
              : t("book.promoteDone",{n:String(v.promoted||0), m:String(v.removedTotal||0)});
            set({lastMsg: msg});
            await loadBook(gid);
            if(!v.dryRun){
              var synced = syncDraftAfterPromote(v);   // 必须在 loadBook 之后：那时 state.book 才是提升后的新书
              if(synced) set({lastMsg: msg + " · " + t("book.promoteSyncedDraft",{n:String(synced)})});
              await refreshLibrary(); await loadGroup(gid);
            }
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      async function applyBook(cardId){
        var gid = String(state.currentGroupId||"");
        if(!gid) return;
        set({bookBusy:"apply"});
        try{
          var res = await rpc("cc_applyBook", {groupId: gid, cardId: cardId||undefined});
          if(res && res.ok && res.value){
            var v = res.value;
            set({lastMsg: v.added ? t("book.applyDone",{n:String(v.added)}) : t("book.applyNone")});
            await refreshLibrary();
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({bookBusy:null});
      }
      /** 文本类导出物（JSON / 世界书）：宿主返回 {filename,mime,content}，客户端只负责下载。 */
      // ———————————————— 0.47.0（Issue #27）世界书「试一句」+ 自动复测 ————————————————
      // 纯计算交给宿主 cc_lorePreview（复用 lib/group-layer.js 的 token / 触发 / lint 口径）；
      // 这里只负责收集草稿条目 + 当前组共享书、防止过期响应覆盖新结果、以及计算与上次的命中 diff。
      var _loreSeq = 0;
      function loreHitKey(h){ return String(h && (h.id != null ? h.id : h.name)) + "|" + String((h && h.source) || "card"); }
      function lorePayload(){
        var d = (state.draft && state.draft.data) || {};
        var book = d.character_book || {};
        function slim(e){ return { id:e && e.id, name:e && e.name, keys:Array.isArray(e && e.keys)?e.keys:[], content:e && e.content, constant:!!(e && e.constant), enabled:!(e && e.enabled === false), use_regex:!!(e && e.use_regex) }; }
        return { cardEntries:(Array.isArray(book.entries)?book.entries:[]).map(slim),
          sharedEntries:((state.book && state.book.book && state.book.book.data && Array.isArray(state.book.book.data.entries)) ? state.book.book.data.entries : (state.book && state.book.data && Array.isArray(state.book.data.entries) ? state.book.data.entries : [])).map(slim),
          tokenBudget: Number(book.token_budget)||0 };
      }
      function setLoreText(v){ set({loreText:String(v==null?"":v).slice(0,200)}); }
      function runLorePreview(text, resetDiff){
        var next = (text === undefined || text === null) ? String(state.loreText||"") : String(text);
        next = next.trim().slice(0,200);
        if(next !== state.loreText) set({loreText:next});
        var seq = ++_loreSeq;
        if(!next){ set({loreBusy:false, loreError:t("workshop.lore.needText"), loreDiff:null}); return Promise.resolve(false); }
        var payload = lorePayload(); payload.text = next;
        set({loreBusy:true, loreError:null});
        return rpc("cc_lorePreview", payload).then(function(res){
          if(seq !== _loreSeq) return false;
          if(!res || !res.ok || !res.value){
            var code = (res && res.error && res.error.details && res.error.details.code) || "";
            var msg = (res && res.error && res.error.message) ? String(res.error.message) : "";
            if(code === "unknown-endpoint") msg = t("workshop.lore.needRestart");
            else if(!msg) msg = t("workshop.lore.errPreview");
            set({loreBusy:false, loreError:msg});
            return false;
          }
          var nextRes = res.value;
          var prev = resetDiff ? null : state.loreResult;
          var diff = null;
          if(prev){
            var prevMap = {}, nextMap = {};
            (prev.hits||[]).forEach(function(h){ prevMap[loreHitKey(h)] = h; });
            (nextRes.hits||[]).forEach(function(h){ nextMap[loreHitKey(h)] = h; });
            var added = [], removed = [];
            (nextRes.hits||[]).forEach(function(h){ if(!prevMap[loreHitKey(h)]) added.push({ name:h.name, source:h.source, constant:!!h.constant }); });
            (prev.hits||[]).forEach(function(h){ if(!nextMap[loreHitKey(h)]) removed.push({ name:h.name, source:h.source, constant:!!h.constant }); });
            diff = { prevCount: prev.hitCount, prevTokens: prev.tokens, added: added, removed: removed };
          }
          set({loreBusy:false, loreResult:nextRes, loreDiff:diff, loreError:null});
          return true;
        }).catch(function(e){
          if(seq !== _loreSeq) return false;
          set({loreBusy:false, loreError:String((e && e.message) || e) || t("workshop.lore.errPreview")});
          return false;
        });
      }
      /** 修改草稿里的世界书条目后自动重跑上一次的试一句；返回是否真的改动。 */
      function editLoreEntry(entryId, mut){
        if(isReadOnly()) return false;
        var before = JSON.stringify((state.draft.data.character_book||{}).entries||[]);
        updateDraft(function(d){
          var list = d.character_book && Array.isArray(d.character_book.entries) ? d.character_book.entries : [];
          var f = list.filter(function(x){ return String(x && x.id) === String(entryId); })[0];
          if(f) mut(f);
        });
        var after = JSON.stringify((state.draft.data.character_book||{}).entries||[]);
        if(after === before) return false;
        if(state.loreResult) runLorePreview(state.loreText || t("workshop.lore.sample1"));
        return true;
      }
      function setEntryEnabled(entryId, enabled){ return editLoreEntry(entryId, function(f){ f.enabled = !!enabled; }); }
      function addLoreKey(entryId, key){
        var k = String(key == null ? "" : key).trim().slice(0,100);
        if(!k) return false;
        return editLoreEntry(entryId, function(f){
          var keys = Array.isArray(f.keys) ? f.keys : [];
          if(keys.some(function(x){ return String(x).toLowerCase() === k.toLowerCase(); })) return;
          keys.push(k); f.keys = keys;
        });
      }
      function removeLoreKey(entryId, key){
        return editLoreEntry(entryId, function(f){
          var keys = Array.isArray(f.keys) ? f.keys : [];
          var nextK = keys.filter(function(x){ return String(x) !== String(key); });
          if(nextK.length === keys.length) return;
          f.keys = nextK;
        });
      }
      function removeLoreEntry(entryId){
        if(isReadOnly()) return;
        updateDraft(function(d){ d.character_book.entries = (d.character_book.entries||[]).filter(function(x){ return String(x && x.id) !== String(entryId); }); });
        if(state.loreResult) runLorePreview(state.loreText || t("workshop.lore.sample1"));
      }
      // [S4.9] 共享书与 ST 远程 —— downloadTextExport / exportBook / refreshTargets / setSt* / stErrorText / 封面
      function downloadTextExport(res, fallbackName, mime){
        if(!(res && res.ok && res.value && typeof res.value.content === "string")) return false;
        var blob = new Blob([res.value.content], {type: res.value.mime || mime || "application/json"});
        var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
        a.download = res.value.filename || fallbackName;
        a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 800);
        return true;
      }
      /**
       * 导出共享世界书（0.13.0：转换在宿主 lib/compat/adapters 里，按钮按宿主注册的目标渲染）。
       * `targetId` 来自 `cc_listTargets`（ccv3 / sillytavern / 未来新平台）；文件名以宿主返回为准，
       * 只有宿主没给 filename 时才按目标类型回退（ST 用 `<书名>.json`，CCv3 用 `.lorebook.json`）。
       */
      function exportBook(targetId){
        // 0.14.2：跟随导出作用域 —— 库卡模式导出的是**那张卡所属分组**的共享书。
        var sc = exportScope();
        var gid = sc.gid;
        var b = sc.book && sc.book.book;
        if(!b || !gid) return;
        var name = String((b.data && b.data.name) || "").trim() || "shared-lorebook";
        var isSt = targetId === "sillytavern";
        rpc("cc_exportBook", { groupId: gid, target: targetId }).then(function(res){
          if(downloadTextExport(res, name + (isSt? ".json" : ".lorebook.json"), "application/json")){
            set({lastMsg: isSt? t("book.exportedSt",{name:name}) : t("book.exported",{name:name})});
          } else set({lastMsg: String((res && res.error && res.error.message) || "")});
        }).catch(function(e){ set({lastMsg:String(e && e.message || e)}); });
      }
      // 兼容旧调用点/测试：两个薄包装（真实目标列表来自宿主 cc_listTargets）
      function exportBookFile(){ return exportBook("ccv3"); }
      function exportBookStFile(){ return exportBook("sillytavern"); }
      /** 拉取宿主注册的导出目标（0.13.0）：共享书导出按钮按它渲染；失败时界面回退内置两枚。
       *  0.15.0：返回 Promise（远程导入要先等目标表拿到 remote 描述 / 默认地址）。 */
      function refreshTargets(){
        return rpc("cc_listTargets", {}).then(function(res){
          if(res && res.ok && res.value && Array.isArray(res.value.targets) && res.value.targets.length){
            set({targets: res.value.targets});
            return res.value.targets;
          }
          return null;
        }).catch(function(){ return null; });
      }
      function setBookMerge(v){ set({bookMerge: !!v}); }
      // ———————————————— 0.15.0 远程导入（SillyTavern） ————————————————
      // 为什么在宿主做：ST 默认 CORS 只放行 origin "null"、methods 仅 OPTIONS —— 浏览器跨域
      // POST 必被拦；宿主是 Node 进程，不受 CORS 约束，CSRF token/session cookie 也留在宿主。
      // 客户端只负责：地址/认证/策略、按 `cc_listTargets` 里带 `remote` 的目标渲染区块、
      // 调 `cc_stProbe` / `cc_stImport`，并把结果说人话。平台名/默认端口来自 adapter，不写死在这里。
      /** 声明了远程导入能力的目标（目前只有 ST；新平台有 remote 描述就自动出现）。 */
      function remoteTarget(){
        var list = state.targets || [];
        for(var i=0;i<list.length;i++){ if(list[i] && list[i].remote) return list[i]; }
        return null;
      }
      /** 当前 ST 地址：用户填过就用它，否则用 adapter 的 defaultBaseUrl。 */
      function stBaseUrl(){
        var own = String(state.stBaseUrl||"").trim();
        if(own) return own;
        var tg = remoteTarget();
        return (tg && tg.remote && tg.remote.defaultBaseUrl) ? String(tg.remote.defaultBaseUrl) : "";
      }
      function setStBaseUrl(v){ set({ stBaseUrl:String(v==null?"":v), stProbe:null }); saveSettings(); }
      function setStAutoProbe(v){ set({ stAutoProbe: !!v }); saveSettings(); }
      function setStWorldMode(v){ set({ stWorldMode: v==="overwrite" ? "overwrite" : "skip" }); saveSettings(); }
      function setStOverwriteCard(v){ set({ stOverwriteCard: !!v, stOverwriteAvatar:null, stCandidates:null }); saveSettings(); }
      /** 多张同名卡时选中一张（0.38.0）：显式指名要覆盖的那张，宿主才放行。 */
      function setStOverwriteAvatar(v){ set({ stOverwriteAvatar: String(v == null ? "" : v) || null }); }
      function setStUser(v){ set({ stUser:String(v==null?"":v) }); saveSettings(); }
      function setStPass(v){ set({ stPass:String(v==null?"":v) }); } // 密码只在本次会话内存，绝不落 localStorage
      function setStShowAuth(v){ set({ stShowAuth: !!v }); }
      function stErrorText(code){
        var c = String(code||"");
        if(c==="st-auth") return t("st.errAuth");
        if(c==="st-forbidden") return t("st.errForbidden");
        if(c==="st-csrf") return t("st.errCsrf");
        if(c==="st-book-failed") return t("st.errBookFailed");
        if(c==="st-bad-url") return t("st.errBadUrl");
        if(c==="st-bad-response") return t("st.errBadResponse");
        if(c==="st-import-failed") return t("st.errImportFailed");
        if(c==="too-large") return t("st.errTooLarge");
        if(c==="bad-cover") return t("st.errCover");
        if(c==="build-failed") return t("st.errBuild");
        if(c==="no-remote") return t("st.errNoRemote");
        // 未知错误码不要再冒充「未检测到 ST」——0.15.1 的封面失败就是这么被误报的。
        return t("st.errImportFailed");
      }
      /** 探测本机 ST 是否在线；60s 内同地址复用结果（打开弹层不重复打网络），force 才强制重探。 */
      async function probeSt(force){
        if(!state.targets || !state.targets.length){ try{ await refreshTargets(); }catch(e){} }
        var tg = remoteTarget();
        if(!tg) return false;
        var base = stBaseUrl();
        if(!base) return false;
        var prev = state.stProbe;
        if(!force && prev && prev.baseUrl === base && (Date.now() - (prev.at||0)) < 60000) return prev.status === "online";
        if(prev && prev.status === "probing") return false;
        set({ stProbe:{ status:"probing", baseUrl:base, version:null, worlds:null, error:null, at:Date.now() } });
        var res;
        try{
          res = await rpc("cc_stProbe", { baseUrl:base, target:tg.id,
            username: state.stUser || undefined, password: state.stPass || undefined });
        }catch(e){
          if(stBaseUrl() !== base) return false;              // 晚到响应：地址已经改了，丢弃
          set({ stProbe:{ status:"offline", baseUrl:base, version:null, worlds:null,
            error:{code:"st-offline", message:String(e&&e.message||e)}, at:Date.now() } });
          return false;
        }
        if(stBaseUrl() !== base) return false;
        var v = (res && res.ok && res.value) ? res.value : null;
        if(!v){
          set({ stProbe:{ status:"offline", baseUrl:base, version:null, worlds:null,
            error:{code:"st-bad-response", message:String((res&&res.error&&res.error.message)||"")}, at:Date.now() } });
          return false;
        }
        var status = v.online ? (v.auth === "basic-required" ? "auth" : (v.auth === "forbidden" ? "forbidden" : "online")) : "offline";
        set({ stProbe:{ status:status, baseUrl:base, version:v.version||null,
          worlds:(typeof v.worlds === "number" ? v.worlds : null), error:v.error||null, at:Date.now() } });
        return status === "online";
      }
      /**
       * 选一张底图作为 ST 卡的封面（可选）。
       * PNG 直通；JPG / WebP 等先用 canvas 转成 PNG（最长边 1024）—— ST 的卡 PNG 必须是
       * 真 PNG，直接把 JPG 字节塞进去会得到「缺少 PNG 签名」而失败（0.15.1 用户实机）。
       */
      function pickStCover(){
        try{
          var inp = document.createElement("input");
          inp.type = "file"; inp.accept = "image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp";
          inp.onchange = function(){
            var f = inp.files && inp.files[0];
            if(!f) return;
            if(f.size > 12 * 1024 * 1024){ set({ lastMsg: t("store.errImageTooLarge") }); return; }
            var png = /^image\/png$/i.test(String(f.type || "")) || /\.png$/i.test(String(f.name || ""));
            if(png){ readCoverAsPng(f); return; }
            var url = null;
            try{ url = URL.createObjectURL(f); }catch(e){ url = null; }
            if(!url){ set({ lastMsg: t("store.errReadImageFailed") }); return; }
            var img = new Image();
            img.onload = function(){
              try{
                var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
                if(!w || !h) throw new Error("bad image");
                var max = 1024;
                var scale = Math.min(1, max / Math.max(w, h));
                var cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
                var canvas = document.createElement("canvas");
                canvas.width = cw; canvas.height = ch;
                canvas.getContext("2d").drawImage(img, 0, 0, cw, ch);
                var dataUrl = String(canvas.toDataURL("image/png"));
                var b64 = dataUrl.indexOf(",") >= 0 ? dataUrl.slice(dataUrl.indexOf(",") + 1) : "";
                if(!b64) throw new Error("cover-convert-failed");
                set({ stImageB64: b64, stImageName: String(f.name || "") });
              }catch(e){ set({ lastMsg: t("st.errCover") }); }
              finally{ try{ URL.revokeObjectURL(url); }catch(e){} }
            };
            img.onerror = function(){
              try{ URL.revokeObjectURL(url); }catch(e){}
              set({ lastMsg: t("st.errCover") });
            };
            img.src = url;
          };
          inp.click();
        }catch(e){ set({ lastMsg: String(e && e.message || e) }); }
      }
      function readCoverAsPng(f){
        var reader = new FileReader();
        reader.onload = function(){
          try{ set({ stImageB64: arrayBufferToB64(reader.result), stImageName: String(f.name || "") }); }
          catch(e){ set({ lastMsg: String(e && e.message || e) }); }
        };
        reader.onerror = function(){ set({ lastMsg: t("store.errReadImageFailed") }); };
        reader.readAsArrayBuffer(f);
      }
      function clearStCover(){ set({ stImageB64:null, stImageName:null }); }
      /** 一键导入：把当前导出对象（库卡或草稿）连同作用域里的共享书推给本机 ST。 */
      async function importToSt(){
        if(state.stBusy) return false;
        var tg = remoteTarget();
        if(!tg){ set({ lastMsg: t("st.errOffline") }); return false; }
        var base = stBaseUrl();
        var tgt = state.exportTarget;
        var sc = exportScope();
        var args = { baseUrl: base, target: tg.id };
        if(sc.gid) args.groupId = sc.gid;
        var bound = exportWorldName();
        if(bound) args.stWorld = bound;
        if(tgt && tgt.id) args.cardId = tgt.id;
        else if(state.currentSessionId) args.sessionId = state.currentSessionId;
        if(state.stWorldMode === "overwrite") args.worldMode = "overwrite";
        if(state.stOverwriteCard) args.overwriteCard = true;
        // 多张同名时用户从候选里点过一张：显式指名，宿主的「拒绝自动选」才会放行（0.38.0）。
        if(state.stOverwriteCard && state.stOverwriteAvatar) args.overwriteAvatar = state.stOverwriteAvatar;
        if(state.stUser) args.username = state.stUser;
        if(state.stPass) args.password = state.stPass;
        if(state.stImageB64) args.imageB64 = state.stImageB64;
        set({ stBusy:"import", stResult:null, lastMsg:null });
        try{
          var res = await rpc("cc_stImport", args);
          if(res && res.ok && res.value){
            var v = res.value;
            var cardFile = String((v.card && v.card.fileName) || "");
            var worldName = String((v.world && v.world.name) || "—");
            // 0.27.1：同名卡。覆盖 → 明确说「已覆盖」；未覆盖 → 说清「另存成了哪个文件」，
            // 不然用户只会在 ST 里看到两张同名卡。
            // 覆盖成功时把「被替换掉的那张卡长什么样」说出来（0.38.0）：字段是全量替换，
            // ST 的 importFromPng 会重建整卡 —— 用户需要知道丢的是哪些东西。聊天记录在
            // chats/<stem>/ 下独立保留，writeCharacterData 不碰它。
            var rep = v.card && v.card.replaced;
            var importedMsg = (v.card && v.card.overwritten)
              ? t("st.importedOverwritten", { card: cardFile, world: worldName })
                + (rep ? t("st.replacedNote", { chars: String(rep.descriptionChars), n: String(rep.loreEntries) }) : "")
              : (v.card && v.card.existing)
                ? t("st.importedConflict", { card: cardFile, n: String((v.card.existing && v.card.existing.count) || 1), world: worldName })
                : t("st.imported", { card: cardFile, world: worldName });
            set({ stBusy:null, stResult:v, lastMsg: importedMsg });
            return true;
          }
          var err = (res && res.error) || {};
          var code = String((err.details && err.details.code) || err.code || "st-import-failed");
          var detail = String(err.message || "");
          // 多张同名卡（0.38.0）：宿主拒绝自动选，把候选带回界面让用户点一张再导。
          var cands = (err.details && Array.isArray(err.details.candidates)) ? err.details.candidates : null;
          if(code === "st-card-ambiguous" && cands && cands.length){
            set({ stBusy:null, stCandidates:cands, stResult:{ error:{ code:code, message:detail } },
              lastMsg: t("st.ambiguous", { n: String(cands.length) }) });
            return false;
          }
          set({ stBusy:null, stResult:{ error:{ code:code, message:detail } },
            lastMsg: stErrorText(code) + (detail ? "（" + detail + "）" : "") });
          // 认证/拒绝类错误直接把认证栏展开：用户少点一次
          if(code === "st-auth" || code === "st-forbidden" || code === "st-csrf") set({ stShowAuth:true });
          return false;
        }catch(e){
          set({ stBusy:null, lastMsg: stErrorText("st-offline") + "（" + String(e && e.message || e) + "）" });
          return false;
        }
      }
      async function createGroup(nameArg){
        // 0.8.1：不再依赖 window.prompt（内嵌 webview 会拦掉原生对话框 → 用户看到的是「点了没反应」）。
        // 0.39.1：新建分组只在分组管理弹层里进行 —— 动作栏的「＋ 组」与它的输入弹框已删除；
        // 新建后当前分组保持不变（正在看的关系视图不会被新组拽走）。
        var name = String(nameArg == null ? "" : nameArg).trim();
        if(!name) return false;
        set({relBusy:"new"});
        try{
          var res = await rpc("cc_createGroup", {name: name});
          if(res && res.ok && res.value){
            await refreshGroups();
            // 管理弹层的成功提示只放在弹层里（groupAdminMsg）；不再写全局 lastMsg ——
            // lastMsg 会在七个章节里各渲染一遍，弹层关掉后整页都是这条消息。
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminCreated",{name: String((res.value.group && res.value.group.name) || name)})});
            return true;
          }
          var cerr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:cerr, groupAdminMsg:cerr});
          return false;
        }catch(e){ var cex = String(e && e.message || e); set({relBusy:null, lastMsg:cex, groupAdminMsg:cex}); return false; }
      }
      /** 0.39.0：重命名分组（宿主端点 cc_renameGroup 早就有，客户端此前没有入口）。 */
      async function renameGroup(id, nameArg){
        var gid = String(id || "");
        var name = String(nameArg == null ? "" : nameArg).trim();
        if(!gid || !name) return false;
        set({relBusy:"rename:"+gid});
        try{
          var res = await rpc("cc_renameGroup", {id: gid, name: name});
          if(res && res.ok && res.value){
            await refreshGroups();
            // 当前关系视图显示的组名来自 cc_getGroup；正在看这个组时重新拉一次，标题才会跟着变。
            if(String(state.currentGroupId||"") === gid) await loadGroup(gid);
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminRenamed",{name: name})});
            return true;
          }
          var rerr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:rerr, groupAdminMsg:rerr});
          return false;
        }catch(e){ var rex = String(e && e.message || e); set({relBusy:null, lastMsg:rex, groupAdminMsg:rex}); return false; }
      }
      async function deleteGroup(id){
        // 删组的确认文案要**专用**（原来复用了「确定删除该角色？」）—— 而且必须提共享世界书：
        // 那是用户可能整理了很久的东西，删掉不可恢复（第二轮报告 4.1 的同一条信息完整性要求）。
        // 0.29.5：与删卡同一判定 —— 拿不到确认框就中止（以前是 confirm 不存在时直接删组）。
        if(!confirmDestructive("relations.confirmDeleteGroup", t)){
          var nmsg = t("store.unsavedNoConfirm");
          set({lastMsg:nmsg, groupAdminMsg:nmsg});
          return false;
        }
        var gid = String(id || "");
        if(!gid) return false;
        var gname = "";
        (state.groups||[]).forEach(function(g){ if(String(g.id) === gid) gname = String(g.name||""); });
        set({relBusy:"del"});
        try{
          var res = await rpc("cc_deleteGroup", {id: gid});
          if(res && res.ok){
            // 0.39.0：只在删的是当前分组时才清当前分组与关系/共享书 —— 删别的组不该把正在看的关系页清空。
            // 顺手清掉 book：共享书随组一起删了，留着上一份会让共享书页显示已删除组的书。
            if(String(state.currentGroupId||"") === gid) set({currentGroupId:"", relations:null, relIssues:null, relByCheck:null, book:null, bookBusy:null});
            await refreshGroups();
            await refreshLibrary();
            set({relBusy:null, groupAdminMsg:t("workshop.group.adminDeleted",{name: gname || gid})});
            return true;
          }
          var derr = String((res && res.error && res.error.message) || "");
          set({relBusy:null, lastMsg:derr, groupAdminMsg:derr});
          return false;
        }catch(e){ var dex = String(e && e.message || e); set({relBusy:null, lastMsg:dex, groupAdminMsg:dex}); return false; }
      }
      async function assignGroup(cardId, groupId){
        if(!cardId) return;
        set({libraryBusy:"group:"+cardId});
        try{
          var res = await rpc("cc_setCardGroup", {cardId: cardId, groupId: groupId || null});
          if(res && res.ok){
            await refreshLibrary();
            await refreshGroups();
            if(state.currentGroupId) await loadGroup(state.currentGroupId);
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      /** 改图谱：ops 与 cc_patch_relations 同构（addNode/updateNode/removeNode/addEdge/updateEdge/removeEdge）。 */
      async function patchRelations(ops){
        var gid = state.currentGroupId;
        if(!gid){ set({lastMsg:t("workshop.rel.pickGroup")}); return; }
        set({relBusy:"patch"});
        try{
          var args = { id: gid, ops: ops };
          var rev = state.relations && state.relations.group ? state.relations.group.rev : null;
          if(typeof rev === "number") args.expectedRev = rev;
          var res = await rpc("cc_patchGroup", args);
          if(res && res.ok && res.value){
            set({lastMsg: t("workshop.rel.saved", {rev: String(res.value.group.rev)})});
            await loadGroup(gid);
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      async function checkGroupNow(){
        var gid = state.currentGroupId;
        if(!gid){ set({lastMsg:t("workshop.rel.pickGroup")}); return; }
        set({relBusy:"check"});
        try{
          var res = await rpc("cc_groupCheck", {id: gid});
          if(res && res.ok && res.value){
            var issues = res.value.issues || [];
            // 0.10.0：清单存进 state 由下面分组渲染（不再把十来个问题挤成一行 lastMsg —— 加了跨卡一致性检查以后
            // 一行文本会长到没法读）；lastMsg 只留一句计数，兼容旧观感。
            set({relIssues: issues, relByCheck: res.value.byCheck || null,
              lastMsg: issues.length ? t("workshop.rel.checkResult", {n: String(issues.length)}) : t("workshop.rel.checkOk")});
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      /** 把图谱里「我对别人的看法」渲染进当前卡的 description（固定标记区，重复渲染是替换）。 */
      async function renderRelationsToCard(){
        // 渲染会改当前草稿的 description —— 锁定/预览期间不动（宿主也会拦，这里先不发请求）
        if(isReadOnly()) return;
        if(!state.currentLibraryId){ set({lastMsg:t("workshop.rel.needLoad")}); return; }
        set({relBusy:"render"});
        try{
          var sid = state.currentSessionId || null;
          var args = { cardId: state.currentLibraryId };
          if(state.currentGroupId) args.groupId = state.currentGroupId;
          if(sid) args.sessionId = sid;
          var res = await rpc("cc_renderRelations", forceArgs(args));
          if(res && res.ok && res.value){
            // 宿主改了草稿文件 → 重新拉一次，否则工坊里看到的还是旧 description
            var dres = await rpc("cc_getDraft", sid ? {sessionId: sid} : {});
            if(dres && dres.ok && dres.value && dres.value.draft) setDraftFromHost(dres.value.draft, dres.value.draftStatus || null);
            set({lastMsg: t("workshop.rel.rendered", {n: String(res.value.outgoing || 0)})});
          } else set({lastMsg:String((res && res.error && res.error.message) || "")});
        }catch(e){ set({lastMsg:String(e && e.message || e)}); }
        set({relBusy:null});
      }
      // [S4.10] 卡库与草稿轮询 —— toggleLibraryCollapsed / refreshDraft / setCurrentLibraryId / clearDraft / retryHost
      function toggleLibraryCollapsed(){ set({libraryCollapsed: !state.libraryCollapsed}); }
      async function refreshLibrary(){
        set({libraryBusy:"refresh"});
        try{
          var res=await rpc("cc_listLibrary", {});
          if(res && res.ok && res.value && Array.isArray(res.value.entries)) set({library: res.value.entries, libraryLoaded:true});
          // 读不到 ≠ 空库：失败时**保留**上一份列表并标 libraryLoaded=false，左栏会显示「读不到角色库」
          // 而不是「还没有已存角色」——后者会让用户以为自己把卡删光了（0.27.3 的教训）。
          else set({libraryLoaded:false});
        }catch(e){ set({libraryLoaded:false, lastMsg: String(e && e.message || e)}); }
        await refreshDeletedLibrary();   // 0.46.0（Issue #22）：最近删除快照（旧宿主无此端点时静默忽略）
        set({libraryBusy:null});
      }
      /** 0.46.0（Issue #22）：已删快照列表（恢复入口用）；端点缺失 / 失败时静默，不影响角色库。 */
      async function refreshDeletedLibrary(){
        try{
          var r = await rpc("cc_listDeletedLibrary", {});
          if(r && r.ok && r.value && Array.isArray(r.value.snapshots)) set({deletedSnapshots: r.value.snapshots});
        }catch(e){}
      }
      // 0.25.0：手动刷新草稿。
      // 用户反馈：LLM 写完后工坊里还是历史版本（心跳被关掉 / 这一轮轮询被节流或丢响应时都会这样）。
      // 这里强制按当前会话再拉一次（跳过 500ms 节流），并把结果说出来。
      function setDraftPuller(fn){ draftPuller = fn; }
      /**
       * 0.27.3：「重试连接」。清掉失败横幅，重新拉一次草稿 + 角色库 —— 用户升级/重启 dsh 后
       * 不用整页刷新就能继续干活；仍然失败的话横幅会立刻再出现（不装作成功）。
       */
      function retryHost(){
        ccLog("info", "host.retry", {});
        set({ rpcError:null, lastMsg: t("host.retrying") });
        var sid = state.currentSessionId || null;
        if(sid && draftPuller){ try{ draftPuller(sid); }catch(e){} }
        refreshLibrary();
      }
      function refreshDraft(){
        var sid = state.currentSessionId || null;
        if(!sid){ set({lastMsg:t("store.refreshNoSession")}); return Promise.resolve(); }
        if(!draftPuller){ set({lastMsg:t("store.refreshFailed")}); return Promise.resolve(); }
        set({busy:"refreshDraft"});
        var p = null;
        try{ p = draftPuller(sid); }catch(e){}
        return Promise.resolve(p).then(function(){
          var msg = state.preview ? t("store.refreshedPreview") : t("store.refreshed");
          set({busy:null, lastMsg: msg});
        }).catch(function(){
          set({busy:null, lastMsg:t("store.refreshFailed")});
        });
      }
      async function saveCurrentToLibrary(){
        // 0.29.5（审计 P1）：只读时不许把 LLM 写了一半的草稿存进库 —— CC 模式里模型每写一次
        // 草稿就上锁 30 分钟，此时「保存当前」会把半成品落库、并把 currentLibraryId 指过去
        // （之后 cc_validate 自动落库会覆盖同一张）。AGENTS 的硬规则是「写入口先过 isReadOnly()」。
        if(isReadOnly()){ set({lastMsg:t("store.readOnlySave")}); return; }
        if(!state.draft || !state.draft.data || !state.draft.data.name || !String(state.draft.data.name).trim()){
          set({lastMsg:t("store.needName")});
          return;
        }
        set({libraryBusy:"save"});
        try{
          var sid=state.currentSessionId || null;
          var isUpdate = !!state.currentLibraryId;
          var args = {draft: state.draft};
          if(sid) args.sessionId=sid;
          if(isUpdate) args.id=state.currentLibraryId;
          var res=await rpc("cc_saveToLibrary", args);
          if(res && res.ok){
            ccLog("info", "library.save", { id: id8(res.value.id), action: String(res.value.action || ""), update: isUpdate });
            set({lastMsg:t(isUpdate?"store.updated":"store.savedToSidebar",{name:(res.value.meta.name||res.value.id)}), currentLibraryId: res.value.id, savedFingerprint: draftFingerprint(state.draft), originFingerprint: null});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errSaveFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      // 0.23.0：删除 saveAsNewToLibrary（「另存为新」）—— 它与「保存当前」共用 cc_saveToLibrary，
      // 唯一区别是少传 id；入口一删，这条旁路就没有调用者了（留着等于「同一次保存有两套行为」）。
      /**
       * 只改「当前草稿的来源 id」（不写宿主）。pullDraft 在 apply() 的作用域里跑，
       * 那里没有 createStore 内部的 `set` —— 旧代码直接调 `set({currentLibraryId: originId})`
       * 会在 originId 非空时抛 ReferenceError，被尾部的 .catch 吞掉，于是**来源 sidecar 永远恢复不了**，
       * 同一次响应里的 setDraftFromHost 也跟着不执行（0.11.0 集成时发现并修）。
       */
      function setCurrentLibraryId(id){
        var v = (typeof id === "string" && id) ? id : null;
        if(v === state.currentLibraryId) return;
        set({ currentLibraryId: v });
      }
      function clearCurrentLibraryId(){
        set({currentLibraryId:null, lastMsg:t("store.switchedNew")});
        // 同步清掉宿主侧的来源 id（sidecar）：否则下次保存又会按旧来源「更新」那一张
        try{ rpc("cc_setOrigin", forceArgs({ sessionId: state.currentSessionId||null, id: null })); }catch(e){}
      }
      // 清空当前角色卡：整份草稿换回空卡（makeDraft），并解除「跟已存角色的关联」——
      // 否则清空后点「保存当前」会把库里那张卡覆盖成空卡（要删卡请用右侧列表的删除）。
      // 落盘与其它写入走同一条路（pushDraftToHost）：刷新页面、模型侧读到的都是空卡。
      // 二次确认由调用方负责（工坊底部那枚按钮），这里只管状态本身。
      // 0.42.3：删卡不再走这里（宿主删卡级联直接清空并返回权威快照）；本函数只服务用户主动「清空」。
      function clearDraft(){
        if(isReadOnly()) return;
        var up = {
          draft: makeDraft(),
          world: { timeline:"", factions:"", geo:"", power:"", daily:"" },
          valid: {valid:true, errors:[], warnings:[]},
          validationReport: null,
          editingWorld:null, editingWorldRevert:null, editingText:null,
          currentLibraryId:null,
          savedFingerprint:null,
          originFingerprint:null,
          lastMsg: t("store.cleared")
        };
        set(up);
        ccLog("info", "draft.clear", {});
        // 清空 = 与已存卡脱钩：宿主侧的来源 id（sidecar）也要清，否则下次保存会「更新」原来那张卡（把它覆盖成空卡）
        try{ rpc("cc_setOrigin", forceArgs({ sessionId: state.currentSessionId||null, id: null })); }catch(e){}
        setTimeout(function(){ pushDraftToHost(); }, 80);
      }
      // 0.24.3：切角色 / 导入前拦一下未保存的草稿 —— 用户反馈「模型写完没落盘，切卡就没了」。
      // 宿主有备份（cc-drafts/backups，保留 20 份）但没有恢复入口，等于丢；所以先给「先保存」的机会，
      // 再问「确定直接覆盖吗」，拿不到确认框就中止（绝不动数据）。
      async function confirmBeforeDiscardDraft(){
        if(!draftIsUnsaved(state.draft, state.currentLibraryId, state.savedFingerprint, state.originFingerprint)) return true;
        // 锁 active 时宿主只把载入结果当「只读预览」，不写草稿 —— 没有可覆盖的东西，不必打扰。
        if(isLockActive()) return true;
        var canConfirm = false;
        try{ canConfirm = typeof window!=="undefined" && typeof window.confirm==="function"; }catch(e){}
        if(!canConfirm){ set({lastMsg:t("store.unsavedNoConfirm")}); return false; }
        if(window.confirm(t("store.unsavedBeforeLoad"))){
          await saveCurrentToLibrary();
          return true;
        }
        return window.confirm(t("store.unsavedConfirmOverwrite"));
      }
      async function loadFromLibrary(id){
        if(!id) return;
        if(!(await confirmBeforeDiscardDraft())) return;
        set({libraryBusy:"load:"+id});
        try{
          var sid=state.currentSessionId||null;
          var args = forceArgs(sid ? {id:id, sessionId:sid} : {id:id});
          var res=await rpc("cc_loadFromLibrary", args);
          // 锁 active（且用户没关保护）：宿主**不写草稿**，只回「假如载入会变成什么」。
          // 这时进只读预览 —— 绝不能 setDraftFromHost 成当前草稿，那等于替 LLM 覆盖它的创作。
          if(res && res.ok && res.value && res.value.locked===true && res.value.preview){
            // 响应里带的锁要同步进 store：预览期间轮询可能还没跑到，退出预览后必须立刻保持只读，
            // 不能留下「退出预览后到下一次 4s 轮询之间可以编辑」的裂缝（那时宿主仍会拦，但体验是白打一次字）。
            setLock(res.value.lock || null);
            enterPreview(Object.assign({id:id}, res.value.preview));
            set({lastMsg: t("lock.msg.loadedPreview",{name: previewNameOf(res.value.preview)})});
          } else if(res && res.ok && res.value && res.value.draft){
            // 正常载入（无锁 / 锁已超时 / 设置里关掉了保护）：先退出预览，再按旧逻辑整份替换草稿。
            if(state.preview) exitPreview();
            setDraftFromHost(res.value.draft);
            set({currentLibraryId: id, savedFingerprint: draftFingerprint(res.value.draft), originFingerprint: null});
            // 0.9.0：载入一张卡就**跟着切到它所属的分组**。实机反馈：右边载入了陆昭，中间「人物关系」
            // 却还停在江晚那个「测试」组，必须再点一次那个组的「关系」按钮才会切过去 —— 非常费解。
            // 关系视图与共享世界书都是**按组**看的，所以「换卡」必须带着组一起换（没有组就清空）。
            ccLog("info", "library.load", { id: id8(id), entries: (res.value.draft.data.character_book && res.value.draft.data.character_book.entries || []).length });
            setCurrentGroupId((res.value.meta && res.value.meta.groupId) ? String(res.value.meta.groupId) : "");
            set({lastMsg:t("store.loadedCard",{name:(res.value.meta.name||id), n:(res.value.draft.data.character_book.entries.length||0), id:id.slice(0,8)})});
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errLoadFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      /**
       * 0.42.3：删卡后的客户端状态只消费宿主返回的权威结果 —— 不再按本地 currentLibraryId /
       * originCleared 去猜要不要清草稿，也不再本地 clearDraft(true) + 二次推空卡。
       * 删来源卡时宿主已清空并落盘草稿，回包带 draftCleared + draft / draftStatus / origin 快照。
       */
      function applyDeleteResult(v){
        if(!v || typeof v !== "object") return;
        var cleared = v.draftCleared === true;
        var up = {};
        var hasOrigin = Object.prototype.hasOwnProperty.call(v, "originId");
        if(hasOrigin){
          var nextId = (typeof v.originId === "string" && v.originId) ? v.originId : null;
          if(nextId !== state.currentLibraryId) up.currentLibraryId = nextId;
          if(cleared || nextId !== state.currentLibraryId) up.savedFingerprint = null;
        } else if(cleared){
          up.currentLibraryId = null;
        }
        if(Object.prototype.hasOwnProperty.call(v, "originFingerprint")){
          up.originFingerprint = (typeof v.originFingerprint === "string" && v.originFingerprint) ? v.originFingerprint : null;
        }
        if(cleared){
          up.savedFingerprint = null;
          up.originFingerprint = null;
          up.preview = null;
          up.llmDraft = null;
          up.llmWorld = null;
          up.llmDraftStatus = null;
          up.lock = (v.draftStatus && v.draftStatus.lock) || null;
          up.valid = { valid:true, errors:[], warnings:[] };
          up.validationReport = null;
          up.editingWorld = null;
          up.editingWorldRevert = null;
          up.editingText = null;
        }
        if(Object.keys(up).length) set(up);
        if(cleared){
          // 快照省略 draft 时兜底空卡（正常宿主一定带）；不向宿主再推一次写。
          setDraftFromHost(v.draft || makeDraft(), v.draftStatus || null);
        }
      }
      /** 0.46.0（Issue #22）：词表模板占位符替换（测试里的 t 可能只回键名，手动兜一层）。 */
      function deleteFmt(key, params){
        var s = t(key);
        if(params) for(var k in params) s = s.split("{"+k+"}").join(String(params[k]));
        return s;
      }
      /** 删除确认框全文：影响摘要（卡名 / id / 世界书 / 分组与共享书 / 关系节点与边 / 当前草稿 / 删后剩余）+ 自动快照可恢复说明。 */
      function deleteConfirmText(pv){
        var groups = (pv && Array.isArray(pv.groups)) ? pv.groups : [];
        var groupsText = groups.length ? groups.map(function(g){
          return String(g.name || g.id || "") + (g.sharedBookEntries > 0 ? deleteFmt("store.delete.sharedBookSuffix", { n: String(g.sharedBookEntries) }) : "");
        }).join(" / ") : t("store.delete.groupsNone");
        var draftText = pv && pv.currentDraftFromCard ? t("store.delete.draftWillClear") : t("store.delete.draftKept");
        return [
          deleteFmt("store.confirmDeletePreviewTitle", { name: String((pv && pv.name) || t("workshop.library.unnamed")), id: String((pv && pv.id) || "") }),
          deleteFmt("store.confirmDeletePreviewEntries", { n: String((pv && pv.entries) || 0) }),
          deleteFmt("store.confirmDeletePreviewGroups", { groups: groupsText }),
          deleteFmt("store.confirmDeletePreviewRelations", { nodes: String((pv && pv.relationNodes) || 0), edges: String((pv && pv.relationEdges) || 0) }),
          deleteFmt("store.confirmDeletePreviewDraft", { draft: draftText }),
          t("store.confirmDeletePreviewBackup"),
          deleteFmt("store.confirmDeletePreviewRemaining", { n: String((pv && pv.remaining) || 0) })
        ].join("\n");
      }
      async function deleteFromLibrary(id){
        if(!id) return;
        var sid = state.currentSessionId || null;
        // 0.46.0（Issue #22）：先向宿主要影响摘要；失败 / 旧宿主退回通用确认框，不阻塞删除。
        var preview = null;
        try{ var pv = await rpc("cc_deletePreview", { id: id, sessionId: sid }); if(pv && pv.ok && pv.value) preview = pv.value; }catch(e){}
        var confirmMsg = preview ? deleteConfirmText(preview) : t("store.confirmDelete");
        // 0.29.5：拿不到确认框一律中止（见 confirmDestructive 的注释）—— 取消不得有任何改动。
        if(!confirmDestructiveText(confirmMsg, t)){ set({lastMsg:t("store.unsavedNoConfirm")}); return; }
        set({libraryBusy:"delete:"+id});
        try{
          // 0.42.2：必须把当前 sessionId 带给宿主 —— HTTP 侧 currentInitiator 为空，
          // 不带的话宿主会回退 default 槽、判不出真实会话槽草稿的来源。
          var res=await rpc("cc_deleteFromLibrary", {id:id, sessionId: sid});
          if(res && res.ok){
            // 0.42.3：只消费宿主权威结果（draftCleared / 草稿快照），不再用本地 currentLibraryId 猜。
            // 等服务期间切了会话：这份回包属于上一个会话槽，不能把它的草稿状态画进新会话。
            if((state.currentSessionId || null) === sid) applyDeleteResult(res.value);
            ccLog("info", "library.delete", { id: id8(id), remaining: (res.value && res.value.remaining) || 0,
              originCleared: !!(res.value && res.value.originCleared), draftCleared: !!(res.value && res.value.draftCleared) });
            set({lastMsg: t(res.value && res.value.snapshot ? "store.deletedBackup" : "store.deleted")});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errDeleteFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      /** 0.46.0（Issue #22）：从删除前快照恢复角色卡（含分组归属与关系节点重挂）；恢复后刷新库与快照列表。 */
      async function restoreDeleted(snapshotId){
        if(!snapshotId) return;
        set({libraryBusy:"restore:"+snapshotId});
        try{
          var res = await rpc("cc_restoreDeletedLibrary", { snapshotId: snapshotId });
          if(res && res.ok && res.value){
            set({lastMsg: t("store.restoredBackup")});
            await refreshLibrary();
          } else set({lastMsg: (res && res.error && res.error.message) || t("store.errRestoreFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      async function renameCurrentInLibrary(newName){
        if(!state.currentLibraryId){ set({lastMsg:t("store.needLoadFirst")}); return; }
        // 0.23.0：名字由顶部「重命名」弹框传进来（与 0.8.1 的分组输入同一个理由 ——
        // 内嵌 webview 会拦掉 window.prompt，点了像「没反应」）。空名字在弹框里已被禁用，这里再兜一层。
        var n=String(newName||"").trim();
        if(!n) return;
        set({libraryBusy:"rename:"+state.currentLibraryId});
        try{
          var res=await rpc("cc_renameInLibrary", {id: state.currentLibraryId, name: n});
          if(res && res.ok){
            set({lastMsg:t("store.renamed",{name:n})});
            await refreshLibrary();
          } else set({lastMsg: res && res.error? String(res.error.message):t("store.errRenameFailed")});
        }catch(e){ set({lastMsg: String(e && e.message || e)}); }
        set({libraryBusy:null});
      }
      // 0.4.1：这里原本还有一个 exportLibraryEntry —— 直接下载某张已存角色的 JSON。
      // 三个导出入口归一之后，卡片上的「导出」改成切到导出页，导出动作只剩导出页那一套实现，
      // 这条旁路就没有调用者了（留着它等于「同一次导出有两套行为」），故删除。
      return { getSnapshot:getSnapshot, subscribe:subscribe, setCur:setCur, setPanel:setPanel, setSideExpanded:setSideExpanded, setIsCcMode:setIsCcMode, applyCcVerdict:applyCcVerdict, applyChromeCc:applyChromeCc, setDraftFromHost:setDraftFromHost, setSessionId:setSessionId, setSlotWarn:setSlotWarn, setAlternateSlots:setAlternateSlots, setLock:setLock, setLlmDraft:setLlmDraft, enterPreview:enterPreview, exitPreview:exitPreview, isLockActive:isLockActive, isReadOnly:isReadOnly, setDraftLock:setDraftLock, migrateSlot:migrateSlot, checkIsCcMode:checkIsCcMode, setPollEnabled:setPollEnabled, setPollInterval:setPollInterval, setAutoValidate:setAutoValidate, setAutoSaveOnImport:setAutoSaveOnImport, updateDraft:updateDraft, validate:validate, reportKey:reportKey, promptModel:promptModel, exportJSON:exportJSON, exportPNG:exportPNG, embedIntoPng:embedIntoPng, exportCharx:exportCharx, importJSON:importJSON, importAny:importAny, setWorldPatch:setWorldPatch, setEditingWorld:setEditingWorld, cancelEditingWorld:cancelEditingWorld, setEditingText:setEditingText, clearEditingText:clearEditingText, cancelEditingText:cancelEditingText, updateEditingText:updateEditingText, addEntry:addEntry, setLibraryQuery:setLibraryQuery, toggleLibraryCollapsed:toggleLibraryCollapsed, refreshLibrary:refreshLibrary, saveCurrentToLibrary:saveCurrentToLibrary, refreshDraft:refreshDraft, setDraftPuller:setDraftPuller, retryHost:retryHost, setLogLevel:setLogLevel, refreshLogInfo:refreshLogInfo, refreshBuildInfo:refreshBuildInfo, copyDiagnostics:copyDiagnostics, exportLogs:exportLogs, flushLogsToHost:flushLogsToHost, setOriginFingerprint:setOriginFingerprint, clearCurrentLibraryId:clearCurrentLibraryId, setCurrentLibraryId:setCurrentLibraryId, clearDraft:clearDraft, loadFromLibrary:loadFromLibrary, deleteFromLibrary:deleteFromLibrary, restoreDeleted:restoreDeleted, renameCurrentInLibrary:renameCurrentInLibrary, setCurrentGroupId:setCurrentGroupId, refreshGroups:refreshGroups, createGroup:createGroup, renameGroup:renameGroup, openGroupAdmin:openGroupAdmin, closeGroupAdmin:closeGroupAdmin, loadGroup:loadGroup, assignGroup:assignGroup, deleteGroup:deleteGroup, patchRelations:patchRelations, checkGroupNow:checkGroupNow, renderRelationsToCard:renderRelationsToCard, openRelations:openRelations, openRelationsFor:openRelationsFor, loadBook:loadBook, patchBook:patchBook, promoteBook:promoteBook, applyBook:applyBook, refreshTargets:refreshTargets, exportBook:exportBook, openExport:openExport, closeExport:closeExport, exportLibraryCard:exportLibraryCard, exportScope:exportScope, exportGroupName:exportGroupName, exportBookFile:exportBookFile, exportBookStFile:exportBookStFile, setBookMerge:setBookMerge, remoteTarget:remoteTarget, stBaseUrl:stBaseUrl, setStBaseUrl:setStBaseUrl, setStAutoProbe:setStAutoProbe, setStWorldMode:setStWorldMode, setStOverwriteCard:setStOverwriteCard, setStOverwriteAvatar:setStOverwriteAvatar, setStUser:setStUser, setStPass:setStPass, setStShowAuth:setStShowAuth, probeSt:probeSt, importToSt:importToSt, pickStCover:pickStCover, clearStCover:clearStCover, setTheme:setTheme, toggleTheme:toggleTheme, setLoreText:setLoreText, runLorePreview:runLorePreview, setEntryEnabled:setEntryEnabled, addLoreKey:addLoreKey, removeLoreKey:removeLoreKey, removeLoreEntry:removeLoreEntry };
    }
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
      btnGhost:{ background:"transparent", color:"var(--cc-text-2)", boxShadow:"none" },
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
      "  --cc-bg:#171A26; --cc-surface-hi:#2B3046; --cc-surface-lo:#1B1F2E; --cc-surface:#232739;",
      "  --cc-text:#ECEEF8; --cc-text-2:#B4BBD2; --cc-text-3:#9FA7C2;",
      "  --cc-primary:#5A5EF2; --cc-primary-hi:#6F73FF; --cc-primary-soft:#2C315A; --cc-primary-ink:#C3C5FF; --cc-on-primary:#FFFFFF;",
      "  --cc-accent:#37C79A; --cc-ok-soft:#16352C; --cc-ok-ink:#7FE0BE;",
      "  --cc-warn-ink:#F5C680; --cc-warn-soft:#382D1A; --cc-danger:#FF8080; --cc-danger-soft:#3B2427; --cc-danger-ink:#FFB4B4;",
      "  --cc-hairline:rgba(255,255,255,.09); --cc-shadow-dark:rgba(0,0,0,.55); --cc-shadow-light:rgba(255,255,255,.06);",
      "  --cc-focus:#B9BCFF; --cc-scrim:rgba(4,6,14,.62);",
      "  --cc-raised:7px 7px 16px rgba(0,0,0,.55), -7px -7px 16px rgba(255,255,255,.06);",
      "  --cc-raised-sm:4px 4px 9px rgba(0,0,0,.55), -4px -4px 9px rgba(255,255,255,.06);",
      "  --cc-flat:2px 2px 5px rgba(0,0,0,.55), -2px -2px 5px rgba(255,255,255,.06);",
      "  --cc-pressed:inset 4px 4px 9px rgba(0,0,0,.55), inset -4px -4px 9px rgba(255,255,255,.06);",
      "  --cc-pressed-sm:inset 2px 2px 5px rgba(0,0,0,.55), inset -2px -2px 5px rgba(255,255,255,.06);",
      "}",
      ".cc-scope button, .cc-scope input, .cc-scope select, .cc-scope textarea{font-family:inherit}",
      ".cc-scope button{cursor:pointer}",
      ".cc-scope button:disabled{cursor:not-allowed}",
      ".cc-scope :focus-visible{outline:3px solid var(--cc-focus); outline-offset:2px}",
      ".cc-scope ::selection{background:var(--cc-primary-soft); color:var(--cc-text)}",
      ".cc-scope input::placeholder, .cc-scope textarea::placeholder{color:var(--cc-text-3); opacity:1}",
      ".cc-scope input[type=\"checkbox\"]{accent-color:var(--cc-primary); width:15px; height:15px}",
      ".cc-scope option{color:var(--cc-text); background:var(--cc-surface)}",
      ".cc-scope ::-webkit-scrollbar{width:10px; height:10px}",
      ".cc-scope ::-webkit-scrollbar-thumb{background:var(--cc-surface-lo); border-radius:999px; border:3px solid transparent; background-clip:content-box}",
      "@media (prefers-reduced-motion: reduce){",
      "  .cc-scope *{animation:none !important; transition:none !important; scroll-behavior:auto !important}",
      "}"
    ];
    function ensureNeumoTheme(){
      try{
        if(typeof document === "undefined") return;
        var root = document.documentElement;
        if(root && root.dataset && !root.dataset.ccTheme){
          var saved = null; try{ saved = localStorage.getItem("dsh-cc-studio-theme"); }catch(e0){}
          root.dataset.ccTheme = saved === "dark" ? "dark" : "light";
        }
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
    // [S5.3] store hooks —— useStoreSnapshot（先订阅后探测）/ useCcPreset（会话归属）
    function useStoreSnapshot(store){
      if(store && typeof React.useSyncExternalStore === "function"){
        return React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      }
      var r = React.useState(function(){ return store ? store.getSnapshot() : null; });
      React.useEffect(function(){
        if(!store) return;
        return store.subscribe(function(){ r[1](store.getSnapshot()); });
      }, [store]);
      return r[0];
    }
    /**
     * 探测 CC 模式并写入 store，返回本实例所属的会话 id。
     *
     * 0.12.3：**会话域实例（有 ownId）是唯一的权威判定者**；根域实例（shell.overlay）只读，
     * 外加「没有会话上下文时按预设芯片开关胶囊」。这条分界线不再靠调用点的 `canConclude`
     * 约定，而是由 store 的写入门（applyCcVerdict / applyChromeCc）在数据层拦住越权写入 ——
     * issue #5 的胶囊闪退从结构上就不可能再发生。
     */
    function useCcPreset(store, props, t){
      // ownId：本组件自己绑定的会话 id（跨渲染稳定）。shell.overlay 是根域，没有会话绑定 → null。
      var ownId = ccSessionIdOfProps(props);
      var ccLabel=(typeof t==="function" ? t("preset.ccLabel") : "") || "";
      // 来源 ①：会话自身投影（dsh ≥ 0.2.2 的标准 props.useProjection）。undefined = 宿主没有这个投影。
      // 它绑定的是「本 slot 当前所属的会话」，切换会话时自动跟随，不需要我们先知道会话 id。
      var useProjection = props.useProjection;
      var ownPreset = useProjection ? useProjection("agentPreset") : undefined;
      // 来源 ②：会话列表投影（全版本可用）。selector 必须返回**原始值**（string / null / undefined）——
      // 返回新对象会破坏 uSES 的引用比较，变成每帧都「变了」的无限重渲染。
      var useSessions = props.useSessions;
      var listedPreset = useSessions ? useSessions(function(s){
        try{
          var sid = ownId || store.getSnapshot().currentSessionId || null;
          if(!sid) return undefined;
          var sess = s && s.byId && s.byId[sid];
          var pv = sess && sess.projectionValues;
          if(!pv || typeof pv!=="object" || !Object.prototype.hasOwnProperty.call(pv,"agentPreset")) return undefined;
          var v = pv.agentPreset;
          return (v === null || typeof v === "string") ? v : undefined;
        }catch(e){ return undefined; }
      }) : undefined;
      // 合并两个投影来源：useProjection 的 undefined 表示「这个途径不可用」，不能盖掉列表来源的结论。
      var preset = ccPresetOfValue(ownPreset);
      if(!preset.known){
        var listed = ccPresetOfValue(listedPreset);
        if(listed.known) preset = listed;
      }
      var evaluate=React.useCallback(function(){
        var snap = store.getSnapshot();
        // 同一会话已经拿到过的主机结论：只有归属一致才算数（切会话后旧结论必须失效）。
        var hostVerdict = (ownId && snap.ccSessionId === ownId) ? !!snap.isCcMode : null;
        var decision = decideCcVerdict({
          sessionId: ownId,
          presetKnown: preset.known,
          presetId: preset.preset,
          hostVerdict: hostVerdict,
          domVerdict: ccModeFromDom(ccLabel)
        });
        if(ownId){
          if(decision.verdict !== null) store.applyCcVerdict(ownId, decision.verdict, decision.source);
        } else if(decision.verdict !== null){
          // 根域：只在「没有会话上下文」时表达结论（新会话页的预设芯片）
          store.applyChromeCc(decision.verdict);
        }
        return !!store.getSnapshot().isCcMode;
      }, [store, ownId, preset.known, preset.preset, ccLabel]);
      // 会话域：会话一换就作废旧结论并重新判定。**这是 bug 的修复点** ——
      // 旧代码把「发布会话 id」和「判定 CC 模式」放在两个互不相干的 effect 里，且 setSessionId
      // 从不清理 isCcMode，于是切到非 CC 会话后旧结论一直留着，直到某次切换投影恰好可用。
      React.useEffect(function(){
        if(!ownId) return;
        store.setSessionId(ownId);              // id 变化时 store 会把旧结论清成「待定」
        var isCc = evaluate();
        if(isCc){ if(store._pullDraft) store._pullDraft(ownId); }
        // 本地投影拿不到 → **必须**问主机。旧代码只在 `!isCcMode` 时才问，从「是」切到「不是」
        // 这条路径永远问不到；这里反过来：只要没有本地结论就查（force 绕过 5s 节流）。
        // 主机侧 composedPreset 在会话刚打开时可能还没就绪（agents.get 尚未建立），所以有限重试；
        // 一旦拿到主机结论（ccSessionId === ownId && ccSource === host）就不再打扰。
        var timers=[];
        if(!preset.known){
          store.checkIsCcMode(ownId, true);
          timers=[700,2000,4500].map(function(ms){
            return setTimeout(function(){
              try{
                var snap=store.getSnapshot();
                if(snap.currentSessionId !== ownId) return;
                if(snap.ccSessionId === ownId && snap.ccSource === "host") return;
                store.checkIsCcMode(ownId, true);
              }catch(e){}
            }, ms);
          });
        }
        return function(){ timers.forEach(function(x){ clearTimeout(x); }); };
      }, [ownId, preset.known, preset.preset, evaluate]);
      // 根域实例：没有会话上下文，只在「无会话」时按预设芯片开关胶囊（applyChromeCc 会拦住越权写入）。
      React.useEffect(function(){
        if(ownId) return;
        evaluate();
      }, [ownId, evaluate]);
      // 新会话页切换芯片不会改变会话（此时还没有会话），只能靠轮询 DOM 捕获。
      // 纯本地文本扫描，不打 RPC；判定结果不变时 store 内部不会触发重渲染。
      React.useEffect(function(){
        if(typeof setInterval!=="function") return;
        var timer=setInterval(function(){ try{ evaluate(); }catch(e){} }, 1000);
        return function(){ clearInterval(timer); };
      }, [evaluate]);
      // 会话域实例卸载 = 没有当前会话了（切到新会话页 / 关闭会话）：把 currentSessionId 清成 null，
      // 否则根域实例会一直拿上一个会话的 id 判定，新会话页的预设芯片永远接管不了（旧代码从不写 null）。
      // 只在会话域注册这个清理：根域实例重挂时不能把会话域刚发布的 id 抹掉。
      React.useEffect(function(){
        return function(){ if(ownId){ try{ store.setSessionId(null); }catch(e){} } };
      }, [store, ownId]);
      return ownId || store.getSnapshot().currentSessionId || null;
    }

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
      return h("div",{style:S.dockWrap, "data-dsh-cc-studio":"dock-row", className:"cc-scope", "data-cc-theme": s.theme},
        h("button",{type:"button", style:S.capsule, title: t("hint.capsule"), "data-cc-capsule":"1", onClick:function(){ store.setPanel(true); }},
          h("span",{style:{width:7,height:7,borderRadius:50, background: valid? "#2ee6a6":"#7c5cff", boxShadow:"0 0 8px "+(valid?"#2ee6a6":"#7c5cff"), display:"inline-block", flex:"none"}}),
          h("span",{style:{overflow:"hidden", textOverflow:"ellipsis"}}, text),
          h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:11}}, "— "+(s.panelOpen? t("capsule.expanded"): t("capsule.collapseHint")))
        ),
        h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginLeft:8}}, loreText+" · "+draft.data.name+((s.buildInfo && s.buildInfo.build)? " · v"+s.buildInfo.build : ""))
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

    // ══════════════════════════════════════════════════════════════════
    // [S7] Workshop —— overlay 工坊（七个章节常驻渲染在同一页）
    // ══════════════════════════════════════════════════════════════════

    // [S7.1] Workshop 骨架 —— 局部 state / effects（滚动高亮、轮询、选区） / 章节切换 / 主区装配
    function Workshop(props){
      var store=props.store; var t=props.t;
      // 0.12.4：同样「先订阅、后探测」（理由见 useStoreSnapshot / Capsule 注释）。
      var s = useStoreSnapshot(store);
      var currentId = useCcPreset(store, props, t);
      // 悬停 / 键盘焦点是纯局部视觉状态，不进 store：否则鼠标每移动一次都要重渲染整棵工坊树（右侧预览是整份 JSON）。
      var hoverRef=React.useState(null); var hoverKey=hoverRef[0], setHoverKey=hoverRef[1];
      var focusRef=React.useState(null); var focusKey=focusRef[0], setFocusKey=focusRef[1];
      // 主区底部三块阅读辅助（实时预览 / CBS 速查 / 融合说明）默认全收起：占地方、但不常看
      var foldRef=React.useState({}); var openFold=foldRef[0], setOpenFold=foldRef[1];
      // 从「已存角色」卡片跳进导出页时的来源卡（几秒后自动清掉）：用来给那枚按钮一个即时反馈，
      // 并在导出页把「导出的仍是工坊里这张、你点的那张还没载入」说清楚。清空后回到常态提示。
      var jumpRef=React.useState(null); var jumpFrom=jumpRef[0], setJumpFrom=jumpRef[1];
      // 0.14.0：导出改成**独立弹层**（不再占用中栏一整页）。中栏是「读卡」的地方，
      // 导出是「把卡交出去」的动作 —— 两者混在一页里，用户滑一段正文就会撞见一排下载按钮，
      // 而且离开导出页之后那页的内容（校验错误清单）也跟着消失。弹层让它们各归各位。
      // 开关状态在 store（exportOpen），组件只负责渲染（入口/热更新残留/测试都走同一处）。
      // 0.8.0 关系视图的「添加关系」表单（局部状态，不进 store：它只是草稿输入）
            var relFormRef=React.useState({from:"", to:"", type:"friend", strength:3, direction:"one-way", note:""}); var relForm=relFormRef[0], setRelForm=relFormRef[1];
      // 0.9.0：关系的「添加 / 编辑」改成二级弹窗（列表回到只读的「关系表」形态）
      var relEditRef=React.useState(null); var relEdit=relEditRef[0], setRelEdit=relEditRef[1];
      var relAddRef=React.useState(false); var relAddOpen=relAddRef[0], setRelAddOpen=relAddRef[1];
      // 0.8.1：NPC 名改用内联输入（不再用 window.prompt —— 内嵌 webview 会拦掉它）
      // 0.23.0：重命名 / 新建分组改成弹框（null = 关着，字符串 = 正在输入的草稿）。
      var renameDraftRef=React.useState(null); var renameDraft=renameDraftRef[0], setRenameDraft=renameDraftRef[1];
      // 0.39.0：分组管理弹层的输入草稿（gaEdit = 正在重命名的组 {id,name}；gaNew = 新建分组输入框）——
      // 只是输入草稿，不进 store；开关在 store（groupAdminOpen）方便统一关闭。
      var gaEditRef=React.useState(null); var gaEdit=gaEditRef[0], setGaEdit=gaEditRef[1];
      var gaNewRef=React.useState(""); var gaNew=gaNewRef[0], setGaNew=gaNewRef[1];
      // 0.24.0「让模型改」弹框：开关 + 用户描述（局部状态，不进 store —— 它只是草稿输入）
      var modelFixRef=React.useState(false); var modelFixOpen=modelFixRef[0], setModelFixOpen=modelFixRef[1];
      var modelFixTextRef=React.useState(""); var modelFixText=modelFixTextRef[0], setModelFixText=modelFixTextRef[1];
      // 0.24.0「选中即引用」：在正文里选中一段 → 浮出「✨ 让模型改」→ 弹框写「哪里不好」。
      // selQuote = 正在浮出的选区（null = 没有）；quoteTarget = 已锁定、正在弹框里显示的那一段。
      var selQuoteRef=React.useState(null); var selQuote=selQuoteRef[0], setSelQuote=selQuoteRef[1];
      var quoteTargetRef=React.useState(null); var quoteTarget=quoteTargetRef[0], setQuoteTarget=quoteTargetRef[1];
            var npcDraftRef=React.useState(""); var npcDraft=npcDraftRef[0], setNpcDraft=npcDraftRef[1];
      // 0.9.0 共享世界书的「＋ 新条目」表单（局部状态，不进 store：只是草稿输入）
      var bookFormRef=React.useState({name:"", keys:"", content:""}); var bookForm=bookFormRef[0], setBookForm=bookFormRef[1];
      // 0.24.2：一个 key 只自动试一次（失败也不反复打 RPC）
      var autoValidateKeyRef = React.useRef("");
      var panelElRef = React.useRef(null);
      var panelWasOpenRef = React.useRef(false);
      var loreScopeRef = React.useRef("");
      var subPrevRef = React.useRef("");
      var subTriggerRef = React.useRef(null);
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(s.busy === "validate") return;
        var key = "";
        try{ key = store.reportKey(); }catch(e){ return; }
        if(!key) return;
        var rep = s.validationReport;
        if(rep && rep.key === key) return;             // 体检结果就是这张卡这一版
        if(autoValidateKeyRef.current === key) return; // 这个 key 已经试过
        autoValidateKeyRef.current = key;
        store.validate();
      }, [s.panelOpen, s.currentLibraryId, s.draftStatus && s.draftStatus.rev, s.validationReport, s.busy]);
      React.useEffect(function(){
        if(s.panelOpen){
          store.refreshLibrary(); store.refreshGroups(); store.refreshTargets();
          // 0.9.0：面板一开就把当前组的共享世界书拉回来（左侧徽章与共享书视图都靠它）
          if(String(s.currentGroupId||"") && s.currentGroupId !== "__none") store.loadBook();
        }
      }, [s.panelOpen]);
      // 0.47.0（Issue #27）：世界书页打开（或切卡 / 宿主草稿 rev 变化）时自动跑一次「试一句」，
      // 用户不用先点按钮就能看到命中与常驻开销；失败只进 loreError，不污染 lastMsg。
      React.useEffect(function(){
        if(!s.panelOpen){ loreScopeRef.current = ""; return; }
        if(s.cur !== 2) return;
        var scope = String(s.currentSessionId || "") + "|" + String(s.currentLibraryId || "");
        if(loreScopeRef.current === scope) return;
        loreScopeRef.current = scope;
        // 首次进入世界书 / 切卡 / 切会话时重跑，并清掉上一份草稿留下的 diff；
        // 不随滚动高亮回切或轮询 rev 反复重跑（否则用户刚改完 key 的命中 diff 会被冲成「命中无变化」）。
        store.runLorePreview(s.loreText || t("workshop.lore.sample1"), true);
      }, [s.panelOpen, s.cur, s.currentLibraryId, s.currentSessionId]);
      // 0.24.0：选中正文一段文字 → 浮出「✨ 让模型改」。
      // 只认 #cc-scroller 内的选区（工坊正文），且至少 4 个字 —— 单击、拖动滚动条、
      // 选中卡片标题这种都不该弹。mouseup 管鼠标，keyup 管 Shift+方向键。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(typeof document === "undefined" || !document.addEventListener) return;
        function readSelection(){
          try{
            var sel = window.getSelection && window.getSelection();
            if(!sel || !sel.rangeCount){ setSelQuote(null); return; }
            var text = String(sel.toString() || "").replace(/\s+/g, " ").trim();
            if(text.length < 4){ setSelQuote(null); return; }
            var sc = document.getElementById("cc-scroller");
            var range = sel.getRangeAt(0);
            var node = range.commonAncestorContainer;
            var el = node && node.nodeType === 3 ? node.parentNode : node;
            if(!sc || !el || !sc.contains || !sc.contains(el)){ setSelQuote(null); return; }
            // 向上找最近的 data-cc-ref 标记：告诉模型这段文字属于哪个字段 / 条目。
            var ref = "", cur = el;
            while(cur && cur !== sc){
              if(cur.getAttribute){ var m = cur.getAttribute("data-cc-ref"); if(m){ ref = String(m); break; } }
              cur = cur.parentNode;
            }
            // 定位一律换到**滚动容器的内容坐标**：overlay 的 backdrop-filter 会把 position:fixed
            // 的包含块改成 overlay 自己，浮条会飘到窗口左上角（0.24.0 实测踩到）。
            var scRect = sc.getBoundingClientRect ? sc.getBoundingClientRect() : { left: 0, top: 0 };
            var tail = { left: 0, top: 0, height: 0 };
            var isField = !!(el && el.tagName && (el.tagName === "TEXTAREA" || el.tagName === "INPUT"));
            if(!isField){
              var rr = range.getBoundingClientRect ? range.getBoundingClientRect() : null;
              // textarea / input 内的选区在 Chrome 里 rect 全 0 —— 所以字段一律回退到元素自身。
              if(rr && (rr.width || rr.height)) tail = { left: rr.left, top: rr.top, height: rr.height };
            }
            if(!tail.height){ var er = el.getBoundingClientRect ? el.getBoundingClientRect() : null; if(er) tail = { left: er.left, top: er.top, height: er.height }; }
            var scrollLeft = sc.scrollLeft || 0, scrollTop = sc.scrollTop || 0;
            setSelQuote({
              text: text.slice(0, 600), ref: ref,
              left: tail.left - scRect.left + scrollLeft,
              top: tail.top - scRect.top + scrollTop,
              height: tail.height || 18,
              scrollTop: scrollTop, scrollLeft: scrollLeft,
              viewW: sc.clientWidth || 0, viewH: sc.clientHeight || 0
            });
          }catch(e){ setSelQuote(null); }
        }
        document.addEventListener("mouseup", readSelection);
        document.addEventListener("keyup", readSelection);
        return function(){
          document.removeEventListener("mouseup", readSelection);
          document.removeEventListener("keyup", readSelection);
        };
      }, [s.panelOpen]);
      // 0.14.0：cur=3 是「导出页」时代的热更新残留值 —— 归一到总览并打开弹层，中栏不再有空白页。
      React.useEffect(function(){
        if(s.cur===3){ store.setCur(5); store.openExport(); }
      }, []);   // 空依赖：只绑一次；当前 cur 从 store.getSnapshot() 读，不靠闭包
      // 0.22.0：滚轮滚动时反推「当前章节」（锚点高亮）。点击锚点走 scrollToSection，这里处理手动滚动。
      // 判定用「顶部 24px 内最先贴顶的那一节」——用「视口中线」会漏掉短章节（开场只有 ~300px 高）。
      //
      // 0.22.1 修复（用户截图）：现象 —— 打开工坊后滚下方正文，顶部锚点高亮一动不动（但点锚点能跳）。
      // 根因 —— 这个 effect 原来依赖 [s.cur]，而 Workshop 关着时也一直挂在 shell.overlay 上：
      //   首帧渲染时 #cc-scroller 还没进 DOM，effect 里 getElementById 拿到 null 就 return；
      //   打开面板时 cur 通常没变（默认 0），effect 不重跑 → scroll 监听器一次都没装上。
      // 修法 —— 依赖改成 [s.panelOpen]（开了才绑、关了自动解绑），回调里用 getSnapshot 读 cur，
      //   不再让「章节变化」重建监听器。
      var scrollLockRef = React.useRef(0);   // 点击锚点后的平滑滚动窗口：期间不反推，否则高亮会一路被改写
      React.useEffect(function(){
        if(!s.panelOpen) return;             // 面板关着没有滚动容器，绑了也是空转
        if(typeof document==="undefined" || typeof document.getElementById!=="function") return;
        var sc = document.getElementById("cc-scroller");
        if(!sc) return;
        var timer = 0;
        function onScroll(){
          if(timer) return;
          timer = setTimeout(function(){
            timer = 0;
            try{
              if(Date.now() < scrollLockRef.current) return;   // 平滑滚动中：高亮由点击本身决定
              var list = sc.querySelectorAll("section[data-cur]");
              if(!list.length) return;
              var scTop = sc.getBoundingClientRect().top;
              var best = null, bestAbs = Infinity;
              for(var i=0;i<list.length;i++){
                var off = list[i].getBoundingClientRect().top - scTop;
                if(off <= 24 && Math.abs(off) < bestAbs){ bestAbs = Math.abs(off); best = list[i]; }
              }
              // 已滚到底：最后一节（共享书）常常够不到顶部，这时直接认最后一个章节，
              // 否则「滚到底」反而永远亮着上一节。
              if((sc.scrollTop + sc.clientHeight) >= (sc.scrollHeight - 2)) best = list[list.length - 1];
              if(best){
                var c = Number(best.getAttribute("data-cur"));
                if(c !== store.getSnapshot().cur) store.setCur(c);
              }
            }catch(e){}
          }, 90);
        }
        // 用户一旦自己滚（滚轮 / 触摸 / 按键），立刻解除平滑滚动窗口，反推马上恢复
        function releaseLock(){ scrollLockRef.current = 0; }
        sc.addEventListener("scroll", onScroll, { passive: true });
        sc.addEventListener("wheel", releaseLock, { passive: true });
        sc.addEventListener("touchstart", releaseLock, { passive: true });
        sc.addEventListener("keydown", releaseLock);
        return function(){
          try{ sc.removeEventListener("scroll", onScroll); }catch(e){}
          try{ sc.removeEventListener("wheel", releaseLock); }catch(e){}
          try{ sc.removeEventListener("touchstart", releaseLock); }catch(e){}
          try{ sc.removeEventListener("keydown", releaseLock); }catch(e){}
          if(timer){ try{ clearTimeout(timer); }catch(e){} }
        };
      }, [s.panelOpen]);

      // 0.22.0：打开工坊自动跑一次校验（只读），总览里的体检报告一进来就有内容 ——
      // 否则用户要先点一次「校验」才看得到，而总览正是「这张卡怎么样」的入口。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(s.validationReport) return;
        try{ store.validate(); }catch(e){}
      }, [s.panelOpen]);
      // 0.47.0（Issue #32）：工坊打开时把焦点移入对话框；关闭后把焦点还给打开它的胶囊。
      React.useEffect(function(){
        var was = !!panelWasOpenRef.current;
        panelWasOpenRef.current = !!s.panelOpen;
        if(typeof document === "undefined") return;
        if(s.panelOpen && !was){
          var el = panelElRef.current;
          if(el && typeof el.focus === "function"){ try{ el.focus({preventScroll:true}); }catch(e){ try{ el.focus(); }catch(e2){} } }
          // 工坊重新挂载时滚动容器回到顶部；把内容滚到 store 记住的章节，避免「高亮在世界书、画面在总览」。
          try{ scrollToSection(Number(s.cur) || 0); }catch(e){}
        } else if(!s.panelOpen && was){
          var cap = document.querySelector && document.querySelector("[data-cc-capsule]");
          if(cap && typeof cap.focus === "function"){ try{ cap.focus(); }catch(e){} }
        }
      }, [s.panelOpen]);
      // 0.47.0（Issue #32）：Esc 逐层关闭（子弹窗 → 工坊）；Tab 在工坊主面板内循环（子弹窗自己捕获）。
      React.useEffect(function(){
        if(!s.panelOpen) return;
        if(typeof document === "undefined" || !document.addEventListener) return;
        function onKey(ev){
          if(!ev) return;
          if(ev.key === "Escape"){
            if(modelFixOpen){ setModelFixOpen(false); return; }
            if(s.exportOpen){ try{ closeExportPanel(); }catch(e){} return; }
            if(relEdit){ setRelEdit(null); return; }
            if(relAddOpen){ setRelAddOpen(false); return; }
            if(renameDraft !== null){ setRenameDraft(null); return; }
            if(s.groupAdminOpen){ try{ store.closeGroupAdmin(); }catch(e){} return; }
            if(s.editingWorld){ try{ store.setEditingWorld(null); }catch(e){} return; }
            if(s.editingText){ try{ store.clearEditingText(); }catch(e){} return; }
            if(selQuote){ setSelQuote(null); return; }
            try{ store.setPanel(false); }catch(e){}
            return;
          }
          if(ev.key !== "Tab") return;
          var target = ev.target;
          if(target && target.closest && target.closest("[data-cc-submodal]")) return;
          var root = panelElRef.current; if(!root || !root.querySelectorAll) return;
          var nodes = root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
          var list = []; for(var i=0;i<nodes.length;i++){ var n=nodes[i]; if(n.offsetParent !== null || (n.getClientRects && n.getClientRects().length)) list.push(n); }
          if(!list.length){ if(ev.preventDefault) ev.preventDefault(); return; }
          var first=list[0], last=list[list.length-1];
          if(ev.shiftKey && (target === first || target === root || list.indexOf(target) < 0)){ if(ev.preventDefault) ev.preventDefault(); try{ last.focus(); }catch(e){} }
          else if(!ev.shiftKey && target === last){ if(ev.preventDefault) ev.preventDefault(); try{ first.focus(); }catch(e){} }
        }
        document.addEventListener("keydown", onKey);
        return function(){ try{ document.removeEventListener("keydown", onKey); }catch(e){} };
      }, [s.panelOpen, s.exportOpen, s.groupAdminOpen, s.editingWorld, s.editingText, renameDraft, relEdit, relAddOpen, modelFixOpen, selQuote]);
      // 0.47.0（Issue #32）：子弹窗打开时记下触发元素，关闭后把焦点还回去（Esc/Tab 由子弹窗 trapModalKey 负责）。
      var subKey = (s.exportOpen ? "e" : "") + (s.groupAdminOpen ? "g" : "") + (s.editingWorld ? "w" : "") + (s.editingText ? "t" : "")
        + (renameDraft !== null ? "r" : "") + (relEdit ? "E" : "") + (relAddOpen ? "A" : "") + (modelFixOpen ? "m" : "");
      React.useEffect(function(){
        var prev = subPrevRef.current; subPrevRef.current = subKey;
        if(typeof document === "undefined") return;
        if(!prev && subKey){ subTriggerRef.current = document.activeElement || null; }
        else if(prev && !subKey && subTriggerRef.current){
          var tEl = subTriggerRef.current; subTriggerRef.current = null;
          if(!document.contains || document.contains(tEl)){ try{ if(tEl.focus) tEl.focus(); }catch(e){} }
        }
      }, [subKey]);
      if(!s.panelOpen) return null;
      // 只读判定：LLM 锁 active（且设置里没关保护）或正在只读预览时，所有写草稿的控件禁用。
      // 用 store.isReadOnly() 而不是在这里重算一遍 —— 渲染与 store 守卫必须是同一个判据，
      // 否则会出现「按钮亮着、点了却没反应」或者反过来（能点却被拦）。
      var readOnly = store.isReadOnly();
      var previewing = !!s.preview;
      // 0.13.0：共享书导出按钮 = 宿主注册的目标（cc_listTargets）；新平台不用改客户端。
      // 宿主没回目标（旧宿主 / RPC 失败）时回退内置两枚，界面与旧版一致。
      // [S7.2] 导航与滚动 —— bookTargets / navItem / tabBtn / scrollToSection / jumpToExport / openExportPanel
      function bookTargets(){
        return (s.targets && s.targets.length)? s.targets : [
          {id:"ccv3", label:"CCv3"}, {id:"sillytavern", label:"SillyTavern"}
        ];
      }
      function bookTargetLabel(tg){
        // 内置两枚沿用既有词表（中文/英文界面都不会退化）；新目标优先 `export.book.target.<id>`，
        // 没有词条时退回适配器自己的 label（来自宿主数据，不是 UI 字面量，不触发 i18n 源码守卫）。
        if(tg.id==="ccv3") return t("export.book.button");
        if(tg.id==="sillytavern") return t("export.book.buttonSt");
        var key="export.book.target."+tg.id;
        var v=t(key);
        return (v===key)? String(tg.label||tg.id) : v;
      }
      function bookTargetButtons(){
        return bookTargets().map(function(tg, i){
          return h("button",{key:"bookTarget:"+tg.id, type:"button",
            style: i===0? S.btn : Object.assign({}, S.btn, S.btnGhost),
            onMouseDown:stopFocusSteal,
            onClick:function(){ store.exportBook(tg.id); }}, bookTargetLabel(tg));
        });
      }
      // 顶部胶囊（会话域那几个快捷入口）：0.9.0 起跟左侧新结构走，取最常看的三处 ——
      // 总览（整卡状态）/ 角色 / 世界书。其余入口都在左侧导航里，胶囊不追求全。
      var steps=[{cur:5, key:"step.overview"}, {cur:1, key:"step.char"}, {cur:2, key:"step.lore"}];
      // 步骤项的三个视觉状态严格互斥：选中(active) / 键盘焦点(focus-visible) / 悬停(hover)。
      // 鼠标点击走 onMouseDown preventDefault，不把焦点抢到按钮上 —— 否则旧项的焦点环会留在原地，
      // 与新的选中项同时发亮，看起来像「同时选中了两个」（这是本次修的问题）。
      function navItem(cur, title, desc, prog){
        var active=s.cur===cur;
        var hovered=hoverKey==="nav:"+cur;
        var focused=focusKey==="nav:"+cur;
        var dot = prog ? stateDot(prog.state) : null;
        return h("button",{key:"step:"+cur, type:"button", "aria-current": active? "step": undefined,
          style: Object.assign({}, S.navBtn, hovered&&!active? S.navBtnHover:{}, focused? S.navBtnFocus:{}, active? S.navBtnActive:{}),
          onMouseDown:function(e){ if(e && e.preventDefault) e.preventDefault(); },
          onMouseEnter:function(){ setHoverKey("nav:"+cur); },
          onMouseLeave:function(){ setHoverKey(null); },
          onFocus:function(e){ setFocusKey(isFocusVisible(e)? "nav:"+cur : null); },
          onBlur:function(){ setFocusKey(null); },
          onClick:function(){ store.setCur(cur); }
        }, title,
          dot? h("span",{style:{fontSize:11, color:dot.color, marginLeft:6}}, dot.text) : null,
          (prog && prog.note)? h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", marginLeft:6}}, prog.note) : null,
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2}}, desc));
      }
      // 顶部横向锚点（0.22.0）：替代原来的左侧 200px 导航列。
      // 三个视觉状态仍然严格互斥（选中 / 键盘焦点 / 悬停）—— 0.4.0/0.10.x 修过的「两处看起来都像选中」不能再回来。
      // 点击 = 设 cur + 平滑滚到对应 section；滚动时由 effect 反推 cur（见 cc-scroller 的 scroll 监听）。
      function tabBtn(cur, title, prog){
        var active=s.cur===cur;
        var hovered=hoverKey==="tab:"+cur;
        var focused=focusKey==="tab:"+cur;
        var dot = prog ? stateDot(prog.state) : null;
        return h("button",{key:"tab:"+cur, type:"button", "aria-current": active? "step": undefined,
          style: Object.assign({}, S.tab, hovered&&!active? S.tabHover:{}, focused? S.tabFocus:{}, active? S.tabActive:{}),
          onMouseDown:function(e){ if(e && e.preventDefault) e.preventDefault(); },
          onMouseEnter:function(){ setHoverKey("tab:"+cur); },
          onMouseLeave:function(){ setHoverKey(null); },
          onFocus:function(e){ setFocusKey(isFocusVisible(e)? "tab:"+cur : null); },
          onBlur:function(){ setFocusKey(null); },
          onClick:function(){ scrollToSection(cur); }
        }, title,
          dot? h("span",{style:{fontSize:10, color:dot.color, marginLeft:5}}, dot.text) : null);
      }
      /** 滚到某个章节：rect 差算位置（不能用 offsetTop —— offsetParent 不是滚动容器，实测差几十像素）。 */
      function scrollToSection(cur){
        store.setCur(cur);
        // 0.22.1：平滑滚动要几百毫秒，途中会依次经过中间章节 —— 先让反推闭嘴，
        // 否则高亮会「跳过去又跳回来」。用户一滚轮/触摸/按键就解锁（见 cc-scroller 的 releaseLock）。
        scrollLockRef.current = Date.now() + 1000;
        try{
          if(typeof document==="undefined") return;
          var sc=document.getElementById("cc-scroller");
          var el=document.getElementById("cc-sec-"+cur);
          if(!sc || !el) return;
          var top = sc.scrollTop + (el.getBoundingClientRect().top - sc.getBoundingClientRect().top) - 8;
          sc.scrollTo({ top: Math.max(0, top), behavior:"smooth" });
        }catch(e){}
      }
      // 工具按钮（⛶ / 删除…）鼠标按下就拦掉默认行为：别把焦点抢走，否则又留下一圈焦点描边
      function stopFocusSteal(e){ if(e && e.preventDefault) e.preventDefault(); }
      /** 当前载入的库条目（没有就 null）—— 动作栏的重命名预填与分组下拉共用。 */
      function currentLibraryEntry(){
        for(var i=0;i<s.library.length;i++){ if(s.library[i].id === s.currentLibraryId) return s.library[i]; }
        return null;
      }
      // 卡片上的「导出」= **直接导出这张已存卡**（0.14.1 与「载入」解绑）：先按 id 取回那份
      // draft（只读、不写草稿槽），再打开弹层把 `exportTarget` 指过去；按钮 6s「已打开 ✓」反馈保留。
      function jumpToExport(entry){
        var id = String((entry&&entry.id)||"");
        if(!id) return;
        store.exportLibraryCard(entry).then(function(ok){
          if(!ok) return;
          setJumpFrom({ id: id, name: String((entry && entry.name) || "") });
          try{ setTimeout(function(){ setJumpFrom(null); }, 6000); }catch(e){}
        });
      }
      /** 普通入口：打开导出弹层，导出当前工坊草稿（顺手清掉上一次卡片跳转留下的按钮反馈）。 */
      function openExportPanel(){
        setJumpFrom(null);
        store.openExport(null);
      }
      function closeExportPanel(){
        store.closeExport();
        setJumpFrom(null);
      }
      // 折叠区：主区底部那几块「阅读辅助」（实时 CCv3 预览 / CBS 速查 / 融合说明）。
      // 默认全部收起 —— 它们不常看，收起来只占一行标题，阅读区因此能拿到整幅宽度。

      /** 0.47.0（Issue #32）：子弹窗键盘契约 —— Esc 关闭 + Tab 在弹窗内循环。挂到带 data-cc-submodal 的遮罩上。 */
      function trapModalKey(ev, onClose){
        if(!ev) return;
        if(ev.key === "Escape"){ if(ev.stopPropagation) ev.stopPropagation(); if(ev.preventDefault) ev.preventDefault(); if(onClose) onClose(); return; }
        if(ev.key !== "Tab") return;
        var root = ev.currentTarget; if(!root || !root.querySelectorAll) return;
        var nodes = root.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
        var list = []; for(var i=0;i<nodes.length;i++){ var n=nodes[i]; if(n.offsetParent !== null || (n.getClientRects && n.getClientRects().length)) list.push(n); }
        if(!list.length) return;
        var first=list[0], last=list[list.length-1];
        var active = (typeof document !== "undefined" && document.activeElement) ? document.activeElement : ev.target;
        if(ev.shiftKey && (active === first || active === root)){ if(ev.preventDefault) ev.preventDefault(); try{ last.focus(); }catch(e){} }
        else if(!ev.shiftKey && active === last){ if(ev.preventDefault) ev.preventDefault(); try{ first.focus(); }catch(e){} }
      }
      // [S7.3] 表单与阅读辅助 —— foldPanel / field / greetingList / draftProgress / stateDot
      function foldPanel(id, title, badge, body){
        var open = !!openFold[id];
        return h("section",{style:S.fold},
          h("button",{type:"button", style:S.foldHead, "aria-expanded": open? "true": "false", onMouseDown:stopFocusSteal,
            onClick:function(){ setOpenFold(function(prev){ var nx=Object.assign({}, prev); nx[id]=!nx[id]; return nx; }); }},
            h("span",null, (open? "▾ " : "▸ ")+title),
            badge||null),
          // 0.29.6（审计 P3）：`body` 支持传函数 = **展开时才求值**。
          // 以前实参在调用 foldPanel 之前就算完了 —— 默认全部收起，却每帧都把整份草稿
          // JSON.stringify 一遍（每次按键 / 每次 4 秒轮询 emit 都算），大卡打字明显掉帧。
          open? h("div",{style:S.foldBody}, typeof body==="function"? body(): body): null);
      }
      // —— 阅读态字段（0.4.0 重构的核心构件）——
      // 标签（+ 可选工具）+ 无边框输入控件；textarea 用 field-sizing:content 按内容自动撑高，
      // 所以默认视图看起来就是排好版的正文，点进去直接改。长文仍可走 ⛶ 大框（带打开时快照，「取消」真回滚）。
      function field(title, key, opts){
        opts=opts||{};
        var ro = !!opts.readOnly || readOnly;
        var raw = opts.value!==undefined ? opts.value : s.draft.data[key];
        var val = raw==null? "" : String(raw);
        var write = opts.onChange || function(v){ store.updateDraft(function(d){ d[key]=v; }); };
        var tools=[];
        if(opts.tools) tools=tools.concat(opts.tools);
        if(opts.bigBox!==false) tools.push(h("button",{key:"bigbox", type:"button", style: ro? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), "aria-label":t("action.expand"), disabled: ro, onMouseDown:stopFocusSteal,
          onClick:function(){
            if(ro) return;                    // 只读：大框也不开（大框里同样改不了，开了只会让人以为能写）
            var snapshot=s.draft.data[key];   // 「取消」回滚用
            store.setEditingText(title, val,
              function(v){ store.updateDraft(function(d){ d[key]=v; }); },
              function(){ store.updateDraft(function(d){ d[key]=snapshot; }); });
          }}, "⛶"));
        return h("div",{key:opts.rowKey, style:Object.assign({}, S.fieldRow, opts.style)},
          h("div",{style:S.fieldLabel},
            h("label",{style:S.fieldName}, title),
            tools.length? h("div",{style:S.fieldTools}, tools): null),
          opts.input
            ? h("input",{"data-cc-ref":"data."+key, style:Object.assign({}, S.readInput, ro? {color:"var(--dsw-alias-label-secondary)"}:{}), value:val, readOnly:ro, placeholder:opts.placeholder||t("workshop.field.empty"), onChange:function(e){ write(e.target.value); }})
            : h("textarea",{"data-cc-ref":"data."+key, style:S.readText, value:val, readOnly:ro, placeholder:opts.placeholder||t("workshop.field.empty"), onChange:function(e){ write(e.target.value); }})
        );
      }
      // 每条问候语一段正文（元素内部换行原样保留，不做「每行一条」的序列化）；阅读态 + 逐条 ⛶ / 删除
      function greetingList(key, title, hint){
        var arr = Array.isArray(s.draft.data[key]) ? s.draft.data[key] : [];
        var atMax = arr.length >= GREETING_MAX;
        return h("div",{style:S.fieldRow},
          h("div",{style:S.fieldLabel},
            h("label",{style:S.fieldName}, title),
            h("div",{style:S.fieldTools},
              h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, hint+" · "+arr.length+"/"+GREETING_MAX),
              h("button",{type:"button", style:Object.assign({}, S.iconBtn, {borderColor:"var(--dsw-alias-border-l1)"}), disabled:atMax||readOnly, onMouseDown:stopFocusSteal,
                onClick:function(){ if(readOnly) return; store.updateDraft(function(d){ d[key]=appendGreeting(d[key]); }); }}, atMax? t("workshop.greeting.atMax",{max:GREETING_MAX}):t("workshop.greeting.add")))
          ),
          arr.length===0
            ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", border:"1px dashed var(--dsw-alias-border-l1)", borderRadius:10, padding:"12px", textAlign:"center"}}, t("workshop.greeting.empty"))
            : arr.map(function(text, i){
                var label=t("workshop.greeting.entryLabel",{title:title, n:(i+1)});
                return h("div",{key:i, style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"8px 10px", marginBottom:8, background:"var(--dsw-alias-bg-base)"}},
                  h("div",{style:S.fieldLabel},
                    h("span",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)"}}, label),
                    h("div",{style:S.fieldTools},
                      h("button",{type:"button", style: readOnly? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), "aria-label":t("action.expand"), disabled:readOnly, onMouseDown:stopFocusSteal,
                        onClick:function(){
                          if(readOnly) return;
                          store.setEditingText(label, String(text==null? "": text),
                            function(v){ store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, v); }); },
                            function(){ store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, text); }); });
                        }}, "⛶"),
                      h("button",{type:"button", style:Object.assign({}, S.iconBtn, {color:"var(--cc-danger-ink)"}), disabled:readOnly, onMouseDown:stopFocusSteal,
                        onClick:function(){ if(readOnly) return; store.updateDraft(function(d){ d[key]=removeGreetingAt(d[key], i); }); }}, t("common.delete")))
                  ),
                  h("textarea",{"data-cc-ref":key+"["+i+"]", style:S.readText, value:String(text==null? "": text), readOnly:readOnly, placeholder:t("workshop.field.empty"),
                    onChange:function(e){ var v=e.target.value; store.updateDraft(function(d){ d[key]=setGreetingAt(d[key], i, v); }); }}));
              })
        );
      }
      // 0.9.0 总览用的进度行：与工具半 workflow.state 同口径（三态），但纯客户端算 —— 省一次 RPC，
      // 也保证「左侧导航的徽章」和「总览页」永远一致（同一个函数算出来的）。
      // 0.43.0（Issue #25）：世界书「完成」只看结构（与工具半 structuralReady 同为 ≥5 条）；
      // 手动/共创条数不再是完成条件（工具半把它拆成 coCreationPending，只作提示）。
      function draftProgress(s2){
        var d = s2.draft.data;
        var entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
        var filled = function(v){ return String(v==null? "": v).trim().length > 0; };
        var charN = [d.name, d.description, d.personality, d.scenario].filter(filled).length;
        var worldN = ["timeline","factions","geo","power","daily"].filter(function(k){ return filled(s2.world[k]); }).length;
        var alt = (d.alternate_greetings||[]).length, grp = (d.group_only_greetings||[]).length;
        var firstOk = filled(d.first_mes);
        var three = function(n, need){ return n>=need ? "ok" : (n>0 ? "partial" : "missing"); };
        return [
          { cur:1, title:t("step.char"), state: three(charN,4), note: charN+"/4" },
          { cur:0, title:t("step.world"), state: three(worldN,3), note: worldN+"/5" },
          { cur:2, title:t("step.lore"), state: three(entries.length,5),
            note: t("common.entries",{n:String(entries.length)}) },
          { cur:6, title:t("step.greetings"), state: (firstOk && alt>=2 && grp>=1) ? "ok" : ((firstOk||alt||grp) ? "partial" : "missing"),
            note: (firstOk?1:0)+"+"+alt+"+"+grp },
        ];
      }
      function stateDot(state){
        return { color: state==="ok" ? "var(--cc-ok-ink)" : (state==="partial" ? "var(--cc-warn-ink)" : "var(--dsw-alias-label-secondary)"),
          text: state==="ok" ? "✓" : (state==="partial" ? "◐" : "○") };
      }
      /**
       * 远程导入区块（0.15.0）：按宿主 `cc_listTargets` 里带 `remote` 的目标渲染 ——
       * 平台名、默认地址、是否支持都来自 adapter（客户端不写死 SillyTavern）。
       * 状态只来自 store.stProbe；点「导入」走 store.importToSt()（由宿主代理 ST 请求）。
       */
      // [S7.4] ST 导入与核对 —— stImportBlock / verifyBlock（先书后卡、回读核对结果在这里渲染）
      function stImportBlock(){
        var tg = store.remoteTarget ? store.remoteTarget() : null;
        if(!tg) return null;
        var remote = tg.remote || {};
        var label = String(remote.label || tg.label || tg.id);
        var probe = s.stProbe;
        var statusText = t("st.offline");
        var dotColor = "var(--dsw-alias-label-secondary)";
        var online = false;
        if(probe && probe.status === "probing") statusText = t("st.probing");
        else if(probe && probe.status === "online"){
          online = true; dotColor = "var(--cc-ok-ink)";
          statusText = t("st.online") + (probe.version ? (" · " + label + " " + probe.version) : "");
        } else if(probe && probe.status === "auth"){ dotColor = "var(--cc-warn-ink)"; statusText = t("st.needAuth"); }
        else if(probe && probe.status === "forbidden"){ dotColor = "var(--cc-danger-ink)"; statusText = t("st.forbidden"); }
        var busy = s.stBusy === "import";
        var canImport = online && !busy && !previewing;
        var base = store.stBaseUrl ? store.stBaseUrl() : "";
        var authOpen = !!s.stShowAuth || (probe && probe.status === "auth");
        return h("div",{style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"10px 12px", margin:"0 0 12px", background:"var(--dsw-alias-bg-base)"}},
          h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
            h("strong",{style:{fontSize:12}}, t("st.title",{label:label})),
            h("span",{style:Object.assign({}, S.badge, {borderColor: online? "rgba(166,232,200,.55)" : "var(--dsw-alias-border-l1)", color:dotColor})}, "● "+statusText),
            h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 10px", fontSize:11}), disabled:busy, onMouseDown:stopFocusSteal,
              onClick:function(){ if(store.probeSt) store.probeSt(true); }}, t("st.probe"))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"6px 0 8px", lineHeight:1.7}}, t("st.hint")),
          h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
            h("input",{type:"text", style:Object.assign({}, S.input, {flex:"1 1 220px", minWidth:160}), value:base,
              placeholder: remote.defaultBaseUrl || "", spellCheck:false,
              onChange:function(ev){ store.setStBaseUrl(ev.target.value); }}),
            h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 10px", fontSize:11}), onMouseDown:stopFocusSteal,
              onClick:function(){ store.setStShowAuth(!authOpen); }}, authOpen? t("st.hideAuth") : t("st.showAuth"))),
          authOpen
            ? h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", marginTop:6}},
                h("input",{type:"text", style:Object.assign({}, S.input, {flex:"1 1 140px", minWidth:120}), value:String(s.stUser||""),
                  placeholder:t("st.user"), autoComplete:"off", onChange:function(ev){ store.setStUser(ev.target.value); }}),
                h("input",{type:"password", style:Object.assign({}, S.input, {flex:"1 1 140px", minWidth:120}), value:String(s.stPass||""),
                  placeholder:t("st.pass"), autoComplete:"off", onChange:function(ev){ store.setStPass(ev.target.value); }}))
            : null,
          h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center", marginTop:8}},
            h("button",{type:"button",
              style: canImport? S.btn : Object.assign({}, S.btn, {opacity:0.45, cursor:"default"}),
              disabled: !canImport, onMouseDown:stopFocusSteal,
              onClick:function(){ if(canImport && store.importToSt) store.importToSt(); }},
              busy? t("st.importing") : t("st.import")),
            h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
              h("input",{type:"checkbox", checked:s.stWorldMode === "overwrite", onChange:function(ev){ store.setStWorldMode(ev.target.checked? "overwrite" : "skip"); }}),
              t("st.overwrite")),
            h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
              h("input",{type:"checkbox", checked:!!s.stOverwriteCard, onChange:function(ev){ store.setStOverwriteCard(ev.target.checked); }}),
              t("st.overwriteCard")),
            // 多张同名卡（0.38.0）：宿主不会替你猜，必须点一张；选中后再次导入就覆盖它。
            (s.stCandidates && s.stCandidates.length) ? h("div",{style:{display:"flex", flexDirection:"column", gap:4, marginTop:4, padding:"6px 8px", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, background:"var(--dsw-alias-bg-layer-2)"}},
              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("st.pickCard")),
              s.stCandidates.map(function(c){
                var av = String(c.avatar || "");
                var picked = s.stOverwriteAvatar === av;
                return h("button",{key:av, type:"button", title:av,
                  style:Object.assign({}, S.btn, S.btnGhost, {padding:"2px 8px", fontSize:11, textAlign:"left",
                    borderColor: picked ? "var(--dsw-alias-brand-primary)" : undefined}),
                  onClick:function(){ store.setStOverwriteAvatar(av); }},
                  (picked ? "✓ " : "") + String(c.name || av) + "  (" + av + ")");
              })) : null,
            h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 10px", fontSize:11}), disabled:busy, onMouseDown:stopFocusSteal,
              onClick:function(){ if(store.pickStCover) store.pickStCover(); }}, t("st.cover")),
            s.stImageName? h("span",{style:S.badge}, s.stImageName) : null,
            s.stImageName? h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 8px", fontSize:11}), disabled:busy, onMouseDown:stopFocusSteal,
              title:t("st.coverClear"), onClick:function(){ if(store.clearStCover) store.clearStCover(); }}, "✕") : null),
          verifyBlock(),
          h("div",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", marginTop:6, lineHeight:1.6}}, t("st.footnote",{label:label}))
        );
      }
      /**
       * 回读核对结果（0.35.0）：导入成功后逐项说明「ST 里确实有」。
       *
       * 三条自律：
       *   ① 只报告、不重导 —— ST 里那张卡可能已被用户改过，重导会覆盖他的修改；
       *   ② 失败项按 level 分色：error 红、warning 黄（卡名被 sanitize 属 warning）；
       *   ③ 没跑起来（verify.readback.card=false 且 checks 为空）就说「没跑起来」，别假装通过。
       */
      function verifyBlock(){
        var v = s.stResult;
        if(!v || !v.card || !v.verify) return null;
        var vf = v.verify;
        var checks = Array.isArray(vf.checks) ? vf.checks : [];
        if(!vf.checked && !checks.length){
          return h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"8px 0 0"}}, t("st.verifySkipped"));
        }
        var failed = checks.filter(function(c){ return !c.pass; });
        var okAll = failed.length === 0;
        var headText = okAll
          ? t("st.verifyOk",{ n:String(vf.checked || checks.length) })
          : t("st.verifyFail",{
              n:String(failed.length),
              fields: failed.map(function(c){ return String(c.field || ""); }).filter(Boolean).join(" / "),
            });
        return h("div",{style:Object.assign({}, S.badge, {
          display:"block", marginTop:8, padding:"6px 10px", whiteSpace:"normal", lineHeight:1.7,
          borderColor: okAll ? "rgba(166,232,200,.55)" : "rgba(232,166,166,.55)",
          color: okAll ? "var(--cc-ok-ink)" : "var(--cc-danger-ink)", background:"transparent",
        })}, headText,
          failed.length
            ? h("ul",{style:{margin:"4px 0 0 16px", padding:0, fontSize:11, color:"var(--dsw-alias-label-secondary)"}},
                failed.map(function(c){ return h("li",{key:String(c.field)}, String(c.message || c.field)); }))
            : null,
          (Array.isArray(vf.notes) ? vf.notes : []).map(function(n, i){
            return h("div",{key:"n"+i, style:{marginTop:4, fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, String(n));
          })
        );
      }
      /**
       * 导出面板（0.14.0 从「中栏一整页」整体搬进独立弹层）。
       * 现在只有弹层调它：三个入口（左下角「校验导出」/ 总览页按钮 / 已存角色卡片上的「导出」）
       * 一律 store.openExport()，不再改 cur —— 导出不再是「一个页面」，而是一次动作。
       */
      // [S7.5] 导出弹层 —— exportPanel / sectionNameOf（导出页主体，含 ST 区块与摘要）
      function exportPanel(target){
        var v=s.valid;
        // 0.14.1：导出对象可以是「角色库里那张已存卡」（点哪张导哪张）——显示与动作都围绕它，
        // 不写回工坊草稿；只有草稿模式才显示校验徽章/错误清单（那是当前草稿的状态）。
        var tgt = target || null;
        var card = (tgt && tgt.card) ? tgt.card : s.draft;
        var data = card.data || {};
        var draftMode = !tgt;
        return h("div",null,
          h("div",{style:S.readCard},
            // 标题后面挂上「现在导的是哪张卡」
            h("h3",{style:Object.assign({}, S.readTitle, {paddingRight:38})}, t("workshop.export.title"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}},
                "· "+(String(data.name||"").trim() || t("workshop.library.unnamed")))),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, marginBottom:8}},
              draftMode ? h("span",{style: Object.assign({}, S.badge, v.valid? {borderColor:"var(--dsw-alias-state-success-primary)", color:"var(--cc-ok-ink)", background:"color-mix(in srgb, var(--dsw-alias-state-success-primary) 12%, var(--dsw-alias-bg-base))"}:{borderColor:"var(--dsw-alias-state-error-primary)", color:"var(--cc-danger-ink)", background:"color-mix(in srgb, var(--dsw-alias-state-error-primary) 12%, var(--dsw-alias-bg-base))"})}, v.valid? t("workshop.export.passed"):t("workshop.export.failed")) : null,
              h("span",{style:S.badge},t("common.groupGreetings",{n:(data.group_only_greetings||[]).length})),
              h("span",{style:S.badge}, "assets: "+(data.assets? data.assets.length:0))
            ),
            draftMode ? auditDigest() : null,
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, margin:"12px 0"}},
              // 预览时它们导出的是「别人卡的一份影像」，不是工坊里的卡 —— 全部禁用（锁 active 但未预览时允许导出）
              h("button",{style:S.btn, disabled:previewing, onClick:function(){ store.exportJSON(); }}, t("action.exportJson")),
              h("button",{style: Object.assign({}, S.btn, {background:"var(--cc-danger)"}), disabled:previewing, onClick:function(){ store.exportPNG(); }}, s.busy==="exportPng"? t("action.generating"):t("action.exportPng")),
              h("button",{style: Object.assign({}, S.btn, {background:"var(--cc-danger)", opacity:0.92}), disabled:previewing, onClick:function(){ store.embedIntoPng(); }}, s.busy==="exportPng"? t("action.writing"):t("action.embedPng")),
              h("button",{style: Object.assign({}, S.btn, {background:"var(--cc-primary)"}), disabled:previewing, onClick:function(){ store.exportCharx(); }}, s.busy==="exportCharx"? t("action.generating"):t("action.exportCharx")),
              draftMode ? h("button",{style: Object.assign({}, S.btn, S.btnGhost), onClick:function(){ store.validate(); }}, s.busy==="validate"? t("action.validating"): t("action.validate")) : null,
              h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:11, alignSelf:"center"}}, t("workshop.export.hint2"))
            ),
            // 0.9.0：组级共享世界书 —— 导出独立文件（零重复的做法），或按需把共享条目并进这张卡
            // 0.14.2：作用域跟随导出目标（库卡 = 那张卡自己的分组；草稿 = 当前分组），不再固定读工坊当前组
            (function(){
              var sc = store.exportScope();
              if(tgt && sc.other && s.exportBookBusy){
                return h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-secondary)"}},
                  t("export.book.title") + " · " + t("export.book.loading"));
              }
              var bk=sc.book, gid=sc.gid;
              var ready=!!(bk && bk.exists && bk.book);
              if(!gid || !ready){
                return h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-secondary)"}},
                  t("export.book.title") + " · " + t("export.book.none"));
              }
              return h("div",{style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"10px 12px", margin:"-4px 0 12px", background:"var(--dsw-alias-bg-base)"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("strong",{style:{fontSize:12}}, t("export.book.title")),
                  // ⚠️ 端点给的是**原始文档**（book.data.*）。这里曾经写成 `bk.book.entries` —— 于是
                  // 任何「当前组有共享书」的卡一进导出页就抛 TypeError，整个工坊闪退、连 dsh 一起卡死
                  // （0.8.2 实机事故；同一形状错误在关系视图与导航徽章上各犯过一次，别再读顶层）。
                  h("span",{style:S.badge}, bk.book.data.name||"—"),
                  h("span",{style:S.badge}, t("book.entries",{n:String(bk.book.data.entries.length)})),
                  h("span",{style:S.badge}, t("book.tokens",{n:String(bk.tokens||0)})),
                  sc.other ? h("span",{style:Object.assign({}, S.badge, {borderColor:"rgba(96,165,250,.55)", color:"var(--cc-primary-ink)"})}, "· " + store.exportGroupName(gid)) : null),
                h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"6px 0 8px", lineHeight:1.7}}, t("export.book.hint")),
                h("div",{style:{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
                  bookTargetButtons(),
                  h("label",{style:{display:"flex", alignItems:"center", gap:6, fontSize:11, color:"var(--dsw-alias-label-secondary)", cursor:"pointer"}},
                    h("input",{type:"checkbox", checked:!!s.bookMerge, onChange:function(ev){ store.setBookMerge(ev.target.checked); }}),
                    t("export.book.merge"))));
            })(),
            // 0.15.0：直接导入本机 SillyTavern（探测 → 先书后卡）。目标/地址/认证来自 adapter 的 remote 描述。
            stImportBlock(),
            // 0.14.1：导出与「载入」解绑 —— 目标卡由 tgt 决定；草稿模式才提示「导出的是工坊这张」。
            tgt
              ? h("div",{style:{fontSize:11, margin:"-4px 0 10px", lineHeight:1.7, color:"var(--dsw-alias-label-primary)", background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", borderRadius:8, padding:"6px 10px"}},
                  t("workshop.export.savedCardHint",{name:(tgt.name||t("workshop.library.unnamed"))}))
              : h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", margin:"-4px 0 10px", lineHeight:1.7}}, t("workshop.export.currentHint")),
            draftMode ? field(t("workshop.export.creatorNotes"),"creator_notes",{rowKey:"notes"}) : null,
            draftMode ? h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10}},
              field("creation_date","creation_date",{rowKey:"cdate", input:true, readOnly:true, bigBox:false, value:String(data.creation_date)}),
              field(t("workshop.export.modificationDate"),"modification_date",{rowKey:"mdate", input:true, readOnly:true, bigBox:false, value:String(data.modification_date)})
            ) : null,
            s.lastMsg? h("div",{style:{marginTop:8, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null
          )
        );
      }
      // ── 让模型修（0.24.0）─────────────────────────────────────────────────
      // 把工坊里的一条体检问题 / 用户的一句诉求，变成**用户消息**发进当前会话，让 CC 模式的模型自己
      // 调工具去改。通道是宿主 cc_promptSession → sessionController.prompt（等价用户在输入框打字）。
      //
      // ⚠️ 提示模板只有这一份。别在按钮文案、工具描述、README 里再写一遍规则 —— 口径一漂，
      //    模型收到的约束就会随入口不同而不同（体检按钮与「✨ 让模型改」弹框必须同源）。
      var MODEL_FIX_RULES = [
        "workshop.fixModel.rule1",
        "workshop.fixModel.rule2",
        "workshop.fixModel.rule3",
        "workshop.fixModel.rule4",
        "workshop.fixModel.rule5"
      ];
      /** 章节显示名（提示词里告诉模型「问题在哪一节」）。 */
      function sectionNameOf(sec){ var meta = SECTION_META[sec]; return meta ? t(meta.key) : ""; }
      /** 当前卡名 / 卡 id（提示词里的「目标」）。 */
      // [S7.6] 模型修复 —— modelFixTarget / modelFixRulesText / buildFixPrompt / buildCustomPrompt / modelFixDialog
      function modelFixTarget(){
        var data = (s.draft && s.draft.data) || {};
        return { cardName: String(data.name || ""), cardId: String(s.currentLibraryId || "") };
      }
      /** 不能发的原因（空串 = 可以发）。禁用态与弹框里的红字共用这一处判定。 */
      function modelFixBlockedReason(){
        if(!s.currentSessionId) return t("workshop.fixModel.noSession");
        if(!s.isCcMode) return t("workshop.fixModel.noCc");
        if(s.busy === "promptModel") return t("workshop.fixModel.sending");
        return "";
      }
      function modelFixRulesText(){
        return MODEL_FIX_RULES.map(function(k, i){ return (i + 1) + ". " + t(k); }).join("\n");
      }
      function modelFixTail(){
        return [t("workshop.fixModel.rules"), modelFixRulesText()].join("\n");
      }
      /**
       * 体检条目的「让模型修」：问题 + 参考 + 建议方向 + 规则。
       * 规则第 2 条（只改这一处、不要重写整张卡）是这段能力的质量核心 —— 删了它模型就会顺手重写全卡。
       */
      function buildFixPrompt(o){
        o = o || {};
        var target = modelFixTarget();
        var lines = [];
        lines.push(t("workshop.fixModel.headFix"));
        lines.push("");
        lines.push(t("workshop.fixModel.card") + "：" + (String(o.cardName || target.cardName) || t("workshop.library.unnamed"))
          + (String(o.cardId || target.cardId) ? "（cardId=" + String(o.cardId || target.cardId) + "）" : ""));
        if(o.section) lines.push(t("workshop.fixModel.section") + "：" + o.section);
        lines.push(t("workshop.fixModel.problem") + "：" + String(o.message || ""));
        if(o.refs && o.refs.length) lines.push(t("workshop.fixModel.refs") + "：" + o.refs.join("   "));
        if(o.hint) lines.push(t("workshop.fixModel.suggest") + "：" + o.hint);
        lines.push("");
        lines.push(modelFixTail());
        return lines.join("\n");
      }
      /** 「✨ 让模型改」弹框：用户自己的描述 + 当前章节 + 同一套规则。 */
      function buildCustomPrompt(o){
        o = o || {};
        var target = modelFixTarget();
        var lines = [];
        lines.push(t("workshop.fixModel.headCustom"));
        lines.push("");
        lines.push(t("workshop.fixModel.card") + "：" + (String(o.cardName || target.cardName) || t("workshop.library.unnamed"))
          + (String(o.cardId || target.cardId) ? "（cardId=" + String(o.cardId || target.cardId) + "）" : ""));
        if(o.section) lines.push(t("workshop.fixModel.section") + "：" + o.section);
        if(o.quote){
          lines.push(t("workshop.fixModel.quote") + "：" + String(o.quote));
          if(o.ref) lines.push(t("workshop.fixModel.quoteAt") + "：" + String(o.ref));
          lines.push(t("workshop.fixModel.quoteHint"));
        }
        lines.push(t("workshop.fixModel.request") + "：" + String(o.request || ""));
        lines.push("");
        lines.push(modelFixTail());
        return lines.join("\n");
      }
      /** 点体检条目的「让模型修」。 */
      function sendModelFix(it, sec){
        var code = String((it && it.code) || "");
        var hintKey = code && AUDIT_FIX[code] ? t(AUDIT_FIX[code]) : "";
        store.promptModel({ text: buildFixPrompt({
          section: sectionNameOf(sec),
          message: String((it && it.message) || ""),
          refs: ((it && it.refs) || []).slice(0, 5),
          hint: hintKey
        }) });
      }
      /** 「✨ 让模型改」弹框：一个多行输入 + 发送。 */
      function modelFixDialog(){
        var canSend = String(modelFixText || "").trim().length > 0 && !modelFixBlockedReason();
        function close(){ setModelFixOpen(false); setQuoteTarget(null); setSelQuote(null); }
        function submit(){
          if(!canSend) return;
          var q = quoteTarget || null;
          var text = buildCustomPrompt({ section: sectionNameOf(s.cur), request: String(modelFixText || "").trim(),
            quote: q ? String(q.text || "") : "", ref: q ? String(q.ref || "") : "" });
          store.promptModel({ text: text });
          close(); setModelFixText(""); setQuoteTarget(null);
        }
        var why = modelFixBlockedReason();
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:44}), onClick:function(e){ if(e.target === e.currentTarget) close(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.fixModel.title"), onKeyDown:function(ev){ trapModalKey(ev, close); }},
          h("div",{style:{width:"min(560px, 94vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:10}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.fixModel.title")),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.closeX"))),
            h("div",{style:{fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)", marginBottom:8}},
              t("workshop.fixModel.dialogHint", { card: modelFixTarget().cardName || t("workshop.library.unnamed"), section: sectionNameOf(s.cur) })),
            quoteTarget ? h("div",{style:{marginBottom:8, padding:"8px 10px", borderLeft:"2px solid var(--cc-primary)", background:"var(--dsw-alias-bg-base)", borderRadius:6}},
              h("div",{style:{fontSize:10.5, color:"var(--cc-primary-ink)", marginBottom:3}}, quoteTarget.ref ? (t("workshop.fixModel.quoteAt") + "：" + quoteTarget.ref) : t("workshop.fixModel.quote")),
              h("div",{style:{fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)", maxHeight:110, overflow:"auto", whiteSpace:"pre-wrap", wordBreak:"break-word"}}, String(quoteTarget.text || ""))) : null,
            h("textarea",{value:modelFixText, rows:5, placeholder:t("workshop.fixModel.placeholder"), "aria-label":t("workshop.fixModel.placeholder"), autoFocus:true,
              style:{width:"100%", boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"8px 9px", fontSize:12, lineHeight:1.7, fontFamily:"inherit", resize:"vertical"},
              onChange:function(ev){ setModelFixText(ev.target.value); }}),
            why ? h("div",{style:{marginTop:8, fontSize:11.5, color:"var(--cc-danger-ink)", lineHeight:1.6}}, why) : null,
            h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"flex-end"}},
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.cancel")),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), disabled:!canSend, onMouseDown:stopFocusSteal, onClick:submit}, t("workshop.fixModel.send")))));
      }

      // ── 体检报告（0.23.1）────────────────────────────────────────────────
      // 目标：把「哪里错」升级成「怎么改」—— 每条 issue 带一句修法 + 「去修 →」跳章节；
      // 结构错误（宿主 structural.*）也纳入报告，不再只在导出弹层里当平铺字符串。
      // 判定口径一律不变：真正的检查在宿主 validateCard 与卡组层，这里只做归类与文案。
      var AUDIT_FIX = {
        "anchor-system-missing": "workshop.fix.anchor-system-missing",
        "anchor-system-format":  "workshop.fix.anchor-system-format",
        "anchor-post-missing":   "workshop.fix.anchor-post-missing",
        "anchor-post-format":    "workshop.fix.anchor-post-format",
        "anchor-first-missing":  "workshop.fix.anchor-first-missing",
        "anchor-first-format":   "workshop.fix.anchor-first-format",
        "canon-missing":         "workshop.fix.canon-missing",
        "canon-too-long":        "workshop.fix.canon-too-long",
        "canon-duplicate-subject":"workshop.fix.canon-duplicate-subject",
        "canon-coverage-gap":    "workshop.fix.canon-coverage-gap",
        "canon-polarity-suspect":"workshop.fix.canon-polarity-suspect",
        "canon-derived":         "workshop.fix.canon-derived",
        "canon-stale":           "workshop.fix.canon-stale",
        "lore-duplicate-name":   "workshop.fix.lore-duplicate-name",
        "unsettled-hook":        "workshop.fix.unsettled-hook",
        "no-keys":               "workshop.fix.no-keys",
        "dim-only-keys":         "workshop.fix.dim-only-keys",
        "key-not-in-content":    "workshop.fix.key-not-in-content",
        "duplicate-keys":        "workshop.fix.duplicate-keys",
        // 0.29.5 新增的兜底体检：以前没登记，报告会把它归到「其他」且没有「去修 →」
        "world-entry-drift":     "workshop.fix.world-entry-drift"
      };
      var AUDIT_LORE_CODES = ["no-keys", "dim-only-keys", "key-not-in-content", "duplicate-keys", "world-entry-drift"];
      /**
       * 把一份 validate 响应切成「结构 / 时间锚定 / 设定铁律 / 未结案钩子 / 世界书 / 其他」六组。
       * 空组直接丢掉（不渲染 0 条的标题）。顺序 = 修的紧迫度，不是字典序。
       */
      // [S7.7] 体检报告 —— auditGroups / auditCounts / auditFixText / auditRow / auditReport / quoteBubble / auditDigest
      function auditGroups(rep){
        var issues = (rep && rep.consistency && rep.consistency.issues) || [];
        var st = (rep && rep.structural) || { errors: [], warnings: [] };
        function structuralItem(level, message){ return { level: level, message: message, code: "", refs: [] }; }
        var structure = (st.errors || []).map(function(m){ return structuralItem("error", m); })
          .concat((st.warnings || []).map(function(m){ return structuralItem("warning", m); }));
        function pick(pred){ return issues.filter(function(it){ return pred(String(it.code || "")); }); }
        var anchorItems = pick(function(c){ return c.indexOf("anchor-") === 0; });
        var canonItems  = pick(function(c){ return c.indexOf("canon-") === 0 || c === "lore-duplicate-name"; });
        var hookItems   = pick(function(c){ return c === "unsettled-hook"; });
        var loreItems   = pick(function(c){ return AUDIT_LORE_CODES.indexOf(c) >= 0; });
        var otherItems  = issues.filter(function(it){
          return anchorItems.indexOf(it) < 0 && canonItems.indexOf(it) < 0
            && hookItems.indexOf(it) < 0 && loreItems.indexOf(it) < 0;
        });
        var buckets = [
          { id: "structure", key: "workshop.audit.structure", sec: 1, items: structure },
          { id: "anchor",    key: "workshop.audit.anchor",    sec: 1, items: anchorItems },
          { id: "canon",     key: "workshop.audit.canon",     sec: 2, items: canonItems },
          { id: "hook",      key: "workshop.audit.hook",      sec: 6, items: hookItems },
          { id: "lore",      key: "workshop.audit.lore",      sec: 2, items: loreItems },
          { id: "other",     key: "workshop.audit.other",     sec: 0, items: otherItems }
        ];
        return buckets.filter(function(b){ return b.items.length > 0; });
      }
      function auditCounts(buckets){
        var e = 0, w = 0;
        buckets.forEach(function(b){ b.items.forEach(function(it){ if(it.level === "error") e++; else w++; }); });
        return { e: e, w: w };
      }
      function auditHasError(bucket){
        for(var i=0;i<bucket.items.length;i++){ if(bucket.items[i].level === "error") return true; }
        return false;
      }
      function auditFixText(code){
        var key = AUDIT_FIX[String(code || "")];
        return key ? t(key) : "";
      }
      /** 点「去修 →」：从导出弹层点要先收起弹层，否则滚动的还是弹层后面的页面。 */
      function auditGoTo(sec){
        if(s.exportOpen) closeExportPanel();
        scrollToSection(sec);
      }
      /** 单条 issue：图标 + 消息 + refs + 「这样改」一句 + 「去修 →」。 */
      function auditRow(it, bucketId, i, sec){
        var isErr = it.level === "error";
        var fix = auditFixText(it.code);
        return h("div",{key: "cc-issue-" + bucketId + "-" + i, style:{ paddingTop: i? 6 : 0, marginTop: i? 6 : 0, borderTop: i? "1px solid rgba(127,127,127,.14)" : "none" }},
          h("div",{style:{ display:"flex", gap:8, alignItems:"flex-start" }},
            h("span",{style:{ fontSize:11, lineHeight:"18px", flexShrink:0, color: isErr? "var(--cc-danger-ink)" : "var(--dsw-alias-label-secondary)" }}, isErr? "✗" : "•"),
            h("div",{style:{ flex:1, minWidth:0 }},
              h("div",{style:{ fontSize:12, lineHeight:1.65, color: isErr? "var(--cc-danger-ink)" : "var(--dsw-alias-label-primary)", wordBreak:"break-word" }}, String(it.message || "")),
              (it.refs && it.refs.length)
                ? h("div",{style:{ fontSize:11, opacity:0.75, marginTop:2, wordBreak:"break-word" }}, it.refs.map(function(r){ return "↳ " + String(r); }).join("   "))
                : null,
              fix
                ? h("div",{style:{ fontSize:11.5, lineHeight:1.7, marginTop:3, color:"var(--cc-primary-ink)", wordBreak:"break-word" }}, t("workshop.audit.howto") + "：" + fix)
                : null)),
          h("div",{style:{ paddingLeft:18, marginTop:5, display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }},
            h("button",{type:"button", style:{ padding:"2px 10px", fontSize:10.5, borderRadius:6, border:"1px solid rgba(124,92,255,.55)", background:"rgba(124,92,255,.12)", color:"var(--cc-primary-ink)", cursor:"pointer" },
              disabled: !!modelFixBlockedReason(), title: modelFixBlockedReason() || t("workshop.fixModel.tooltip"),
              onMouseDown:stopFocusSteal, onClick:function(){ sendModelFix(it, sec); }}, t("workshop.fixModel.fixThis")),
            h("button",{type:"button", style:{ padding:"1px 2px", fontSize:10.5, borderRadius:6, border:0, background:"transparent", color:"var(--dsw-alias-label-secondary)", cursor:"pointer" },
              onMouseDown:stopFocusSteal, onClick:function(){ auditGoTo(sec); }}, t("workshop.audit.goto") + " →")));
      }
      /**
       * 体检报告（总览页用）。`opts.jump` 控制是否显示「去修 →」（导出弹层的摘要不带跳转）。
       * 未校验时给一个「立即体检」入口 —— 不能只显示一片空白让用户以为卡没问题。
       */
      function auditStale(){
        var rep = s.validationReport;
        if(!rep) return true;
        if(!rep.key) return false;                     // 旧快照（无 key）不变更判定
        try{ return rep.key !== store.reportKey(); }catch(e){ return false; }
      }
      function auditReport(){
        var rep = s.validationReport;
        if(!rep || auditStale()){
          return h("div",{style:{ display:"flex", alignItems:"center", gap:10, fontSize:12, color:"var(--dsw-alias-label-secondary)" }},
            h("span",null, t("workshop.audit.notRun")),
            h("button",{type:"button", style:Object.assign({}, S.btn, { padding:"3px 12px", fontSize:12 }), disabled: s.busy === "validate", onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }},
              s.busy === "validate" ? t("action.validating") : t("action.validate")));
        }
        var buckets = auditGroups(rep);
        var c = auditCounts(buckets);
        var canExport = !!rep.valid;
        return h("div",null,
          h("div",{style:{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", marginBottom:8 }},
            h("span",{style:Object.assign({}, S.badge, canExport
              ? { color:"var(--cc-ok-ink)", borderColor:"var(--cc-ok-soft)" }
              : { color:"var(--cc-danger-ink)", borderColor:"var(--cc-danger-soft)" })},
              canExport ? t("workshop.audit.canExport") : t("workshop.audit.cannotExport", { n: String(c.e) })),
            h("span",{style:S.badge}, t("workshop.audit.summary", { e: String(c.e), w: String(c.w) })),
            (rep.canon && rep.canon.source === "derived") ? h("span",{style:S.badge}, t("workshop.consistency.derived")) : null,
            h("button",{type:"button", style:Object.assign({}, S.btnGhost, { marginLeft:"auto", padding:"3px 10px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)" }),
              disabled: s.busy === "validate", onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }},
              s.busy === "validate" ? t("action.validating") : t("workshop.audit.rerun"))),
          buckets.length
            ? buckets.map(function(b){
                var err = auditHasError(b);
                return h("details",{key:"audit-"+b.id, open:true, style:{ border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, marginBottom:6, background:"var(--dsw-alias-bg-base)" }},
                  h("summary",{style:{ cursor:"pointer", padding:"6px 10px", fontSize:12, fontWeight:600, outline:"none", display:"flex", alignItems:"center", gap:7 }},
                    h("span",{style:{ width:6, height:6, borderRadius:3, flexShrink:0, background: err? "var(--cc-danger)" : "var(--dsw-alias-label-secondary)" }}),
                    h("span",null, t(b.key)),
                    h("span",{style:{ fontWeight:400, color:"var(--dsw-alias-label-secondary)" }}, "(" + b.items.length + ")")),
                  h("div",{style:{ padding:"0 10px 8px"}}, b.items.map(function(it, i){ return auditRow(it, b.id, i, b.sec); })));
              })
            : h("div",{style:{ fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7 }}, t("workshop.audit.allOk")));
      }
      /**
       * 选中文字后浮出的小按钮（0.24.0）。位置用 fixed 跟随选区上方，左右夹在视口内。
       * onMouseDown preventDefault 是必需的：不拦的话点按钮会先清掉选区，视觉上像「引用丢了」。
       */
      function quoteBubble(){
        var q = selQuote;
        if(!q) return null;
        var scTop = q.scrollTop || 0, scLeft = q.scrollLeft || 0;
        var viewW = q.viewW || 0, viewH = q.viewH || 0;
        var left = (q.left || 0) - 56;
        if(viewW){ left = Math.min(left, scLeft + viewW - 150); left = Math.max(left, scLeft + 8); }
        var top = (q.top || 0) - 38;
        // 选区贴着容器顶部时翻到下方，别被 overflow 裁掉
        if(viewH && top < scTop + 4) top = (q.top || 0) + (q.height || 18) + 6;
        return h("div",{style:{position:"absolute", left:Math.round(left), top:Math.round(top), zIndex:5}, onMouseDown:stopFocusSteal},
          h("button",{type:"button", style:{appearance:"none", boxSizing:"border-box", padding:"4px 10px", font:"inherit", fontSize:11.5, lineHeight:1.5, cursor:"pointer", borderRadius:8, background:"#2a2740", border:"1px solid rgba(124,92,255,.65)", color:"#e6e0ff", boxShadow:"var(--dsw-shadow-lv3, 0 6px 18px rgba(0,0,0,.35))", whiteSpace:"nowrap"},
            onMouseDown:stopFocusSteal,
            onClick:function(){ setQuoteTarget(q); setSelQuote(null); setModelFixOpen(true); },
            title:modelFixBlockedReason() || t("workshop.fixModel.quoteTooltip")}, "✨ " + t("workshop.fixModel.quoteBtn")));
      }
      /**
       * 导出弹层里的体检摘要（0.23.1）：这里不再平铺 errors/warnings 字符串 ——
       * 同一份清单在两个地方各铺一遍，用户不知道该看哪；详细分组与修法统一放总览页。
       */
      function auditDigest(){
        var rep = s.validationReport;
        if(!rep || auditStale()) return null;
        var buckets = auditGroups(rep);
        var c = auditCounts(buckets);
        var flat = [];
        buckets.forEach(function(b){ b.items.forEach(function(it){ flat.push(it); }); });
        return h("div",{style:{ border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, padding:"8px 10px", marginBottom:8, background:"var(--dsw-alias-bg-base)" }},
          h("div",{style:{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }},
            h("span",{style:{ fontSize:12, fontWeight:600 }}, t("workshop.audit.title")),
            h("span",{style:Object.assign({}, S.badge, rep.valid ? { color:"var(--cc-ok-ink)", borderColor:"var(--cc-ok-soft)" } : { color:"var(--cc-danger-ink)", borderColor:"var(--cc-danger-soft)" })},
              rep.valid ? t("workshop.audit.canExport") : t("workshop.audit.cannotExport", { n: String(c.e) })),
            h("span",{style:S.badge}, t("workshop.audit.summary", { e: String(c.e), w: String(c.w) }))),
          flat.length
            ? h("div",{style:{ marginTop:6, fontSize:11.5, lineHeight:1.7, color:"var(--dsw-alias-label-secondary)" }},
                flat.slice(0, 3).map(function(it, i){ return h("div",{key:"dg-"+i}, (it.level === "error" ? "✗ " : "• ") + String(it.message || "")); }),
                flat.length > 3 ? h("div",null, t("workshop.audit.more", { n: String(flat.length - 3) })) : null)
            : h("div",{style:{ marginTop:6, fontSize:11.5, color:"var(--dsw-alias-label-secondary)" }}, t("workshop.audit.allOk")),
          h("div",{style:{ marginTop:6, fontSize:11, color:"var(--dsw-alias-label-secondary)" }}, t("workshop.audit.seeOverview")));
      }

      /** 导出弹层外壳（0.14.0）：遮罩 + 面板 + 关闭；内容全部来自 exportPanel()。 */
      function exportDialog(){
        function close(){ closeExportPanel(); }
        var closeStyle={ position:"absolute", top:10, right:10, zIndex:2, appearance:"none", boxSizing:"border-box",
          width:30, height:30, display:"flex", alignItems:"center", justifyContent:"center", padding:0, font:"inherit",
          fontSize:15, lineHeight:1, cursor:"pointer", borderRadius:8,
          background: hoverKey==="export-close"? "#e05555":"transparent",
          border:"1px solid "+(hoverKey==="export-close"? "#e05555":"var(--dsw-alias-border-l1)"),
          color: hoverKey==="export-close"? "#fff":"var(--dsw-alias-label-primary)",
          transition:"background .12s ease, border-color .12s ease, color .12s ease" };
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:45}),
          onClick:function(e){ if(e.target===e.currentTarget) close(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.export.title"), onKeyDown:function(ev){ trapModalKey(ev, close); }},
          h("div",{style:{position:"relative", width:"min(900px, 94vw)", maxHeight:"86vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("button",{type:"button", title:t("export.close"), "aria-label":t("export.close"), style:closeStyle, autoFocus:true,
              onMouseDown:stopFocusSteal,
              onMouseEnter:function(){ setHoverKey("export-close"); },
              onMouseLeave:function(){ setHoverKey(null); },
              onClick:close}, "✕"),
            h("div",{style:{overflow:"auto", flex:1, minHeight:0, paddingRight:4}}, exportPanel(s.exportTarget))));
      }
      // 0.22.0：单页滚动 —— 七个章节**常驻渲染**，按固定顺序拼成一列；
      // 锚点栏只负责「滚到哪一节 / 高亮哪一节」，不再决定「渲染哪一节」。
      var secs={};
      var SECTION_ORDER=[5,1,0,2,6,4,7];
      // 0.22.0：每个章节统一带「序号 + 章节名」头（与原型一致），内容仍由原来的分支渲染。
      // ————————————————————————————————————————————————————————————————
      // 0.47.0（Issue #27）：世界书页「试一句」+ 常驻 / 最坏情况指标 + 内联触发词编辑。
      // 计算全部由宿主 cc_lorePreview 提供（lib/group-layer.js 单一实现）；这里只负责渲染与
      // 把编辑动作交给 store（改完自动重跑上一次测试句并显示与上次的命中 diff）。
      // ————————————————————————————————————————————————————————————————
      function loreBar(pct, tone){
        var w = Math.max(0, Math.min(100, Number(pct) || 0));
        var fill = tone === "over" ? "linear-gradient(90deg,#B53333,#E25B5B)" : tone === "warn" ? "linear-gradient(90deg,#B8730F,#E2A03C)" : "linear-gradient(90deg,var(--cc-primary),var(--cc-primary-hi))";
        return h("div",{style:{height:8, marginTop:6, borderRadius:999, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)", overflow:"hidden"}, "aria-hidden":"true"},
          h("i",{style:{display:"block", height:"100%", width:w+"%", borderRadius:999, background:fill}}));
      }
      function loreRing(pct){
        var v = Math.max(0, Math.min(100, Number(pct) || 0));
        var dash = (v * 3.016).toFixed(1) + " 301.6";
        return h("div",{style:{position:"relative", width:112, height:112, flex:"none"}, role:"img", "aria-label": t("workshop.lore.costRing") + " " + v + "%"},
          h("svg",{viewBox:"0 0 120 120", width:112, height:112, "aria-hidden":"true", style:{transform:"rotate(-90deg)"}},
            h("circle",{cx:60, cy:60, r:48, fill:"none", stroke:"var(--cc-surface-lo)", strokeWidth:11}),
            h("circle",{cx:60, cy:60, r:48, fill:"none", stroke:"var(--cc-primary)", strokeWidth:11, strokeLinecap:"round", strokeDasharray:dash})),
          h("div",{style:{position:"absolute", inset:0, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:0}},
            h("strong",{style:{fontSize:22, fontWeight:800, letterSpacing:"-.5px", lineHeight:1.1, color:"var(--cc-text)"}}, v + "%"),
            h("span",{style:{fontSize:9.5, fontWeight:700, color:"var(--cc-text-3)", textAlign:"center"}}, t("workshop.lore.costRing"))));
      }
      function loreTag(label, tone){
        var c = tone === "over" ? ["var(--cc-danger-ink)","var(--cc-danger-soft)"] : tone === "warn" ? ["var(--cc-warn-ink)","var(--cc-warn-soft)"] : tone === "ok" ? ["var(--cc-ok-ink)","var(--cc-ok-soft)"] : ["var(--cc-text-2)","var(--cc-surface-lo)"];
        var st = {display:"inline-flex", alignItems:"center", gap:4, minHeight:22, padding:"1px 8px", borderRadius:999, fontSize:10.5, fontWeight:800, whiteSpace:"nowrap", color:c[0], background:c[1]};
        if(tone === "muted" || !tone) st.boxShadow = "var(--cc-flat)";
        return h("span",{style:st}, label);
      }
      function loreTone(over, near){ return over ? "over" : near ? "warn" : "ok"; }
      function loreCallout(tone, title, body, extra){
        var c = tone === "warn" ? ["var(--cc-warn-soft)","var(--cc-warn-ink)"] : tone === "danger" ? ["var(--cc-danger-soft)","var(--cc-danger-ink)"] : ["var(--cc-ok-soft)","var(--cc-ok-ink)"];
        return h("div",{style:{display:"flex", alignItems:"flex-start", gap:8, marginTop:10, padding:"10px 12px", borderRadius:14, background:c[0], color:c[1], fontSize:12, lineHeight:1.65, fontWeight:500}},
          h("div",{style:{flex:1, minWidth:0}},
            h("strong",{style:{fontWeight:800}}, title),
            body ? h("div",{style:{marginTop:2}}, body) : null,
            extra ? h("div",{style:{marginTop:4, display:"flex", flexWrap:"wrap", gap:5}}, extra) : null));
      }
      function loreSimBody(lore, diff, err, busy){
        if(busy && !lore) return h("div",{style:{fontSize:12, color:"var(--cc-text-2)"}}, t("workshop.lore.testing"));
        if(err && !lore) return h("div",{role:"alert", style:{fontSize:12, color:"var(--cc-danger-ink)"}}, err);
        if(!lore) return h("div",{style:{fontSize:12, color:"var(--cc-text-2)"}}, t("workshop.lore.metricEmpty"));
        var over = !!lore.overBudget, near = !!lore.nearBudget, tone = loreTone(over, near);
        var out = [];
        out.push(h("p",{key:"sum", style:{margin:0, fontSize:12.5, fontWeight:500, lineHeight:1.7, color:"var(--cc-text-2)"}},
          t("workshop.lore.simSummary",{ text:String(lore.text || ""), n:String(lore.hitCount), tok:String(lore.tokens), budget:String(lore.budget), pct:String(lore.pct) })));
        out.push(h("div",{key:"tags", style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center"}},
          loreTag(over ? t("workshop.lore.overBudget",{n:String(lore.tokens - lore.budget)}) : near ? t("workshop.lore.nearBudget") : t("workshop.lore.withinBudget"), tone),
          loreTag(t("workshop.lore.missed",{n:String(lore.missedCount)}), "muted")));
        out.push(h("div",{key:"bar"}, loreBar(lore.pct, tone)));
        if(diff){
          var diffLine = t("workshop.lore.diffLine",{ prev:String(diff.prevCount), now:String(lore.hitCount), prevTok:String(diff.prevTokens), tok:String(lore.tokens) });
          var diffChips = [];
          (diff.added || []).forEach(function(hit, i){ diffChips.push(loreTag("+ " + String(hit.name || ""), "ok")); });
          (diff.removed || []).forEach(function(hit, i){ diffChips.push(loreTag("− " + String(hit.name || ""), "over")); });
          out.push(h("div",{key:"diff", style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center", fontSize:11.5, fontWeight:600, color:"var(--cc-text-2)"}},
            h("span",null, diffLine),
            diffChips.length ? h("span",{style:{display:"inline-flex", flexWrap:"wrap", gap:5}}, diffChips) : loreTag(t("workshop.lore.diffNone"), "muted")));
        }
        var constHits = [], trigHits = [];
        (lore.hits || []).forEach(function(hit){ (hit.constant ? constHits : trigHits).push(hit); });
        function hitGroup(label, list){
          if(!list.length) return null;
          return h("div",{style:{display:"flex", flexDirection:"column", gap:5}},
            h("div",{style:{fontSize:10, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, label),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:6}}, list.map(function(hit, i){
              return h("span",{key:"hit:" + String(hit.source || "") + ":" + String(hit.id != null ? hit.id : hit.name) + ":" + i,
                style:{display:"inline-flex", alignItems:"center", gap:6, minHeight:30, padding:"3px 10px", borderRadius:999, background:"var(--cc-surface)", boxShadow:"var(--cc-flat)", fontSize:11.5, fontWeight:700, color:"var(--cc-text)"}},
                h("span",{style:{width:7, height:7, borderRadius:"50%", flex:"none", background: hit.constant ? "var(--cc-accent)" : "var(--cc-primary)"}, "aria-hidden":"true"}),
                String(hit.name || ""),
                h("small",{style:{fontSize:10.5, fontWeight:600, color:"var(--cc-text-3)"}}, String(hit.tokens || 0) + " tok"));
            })));
        }
        out.push(hitGroup(t("workshop.lore.hitConstant"), constHits));
        out.push(hitGroup(t("workshop.lore.hitTriggered"), trigHits));
        if(!(lore.hits || []).length) out.push(loreCallout("warn", t("workshop.lore.noHits"), "", null));
        return h("div",{style:{display:"flex", flexDirection:"column", gap:9}}, out);
      }
      function loreEntryRow(e, ei, lore, readOnly){
        var hits = (lore && lore.hits) || [];
        var hit = hits.some(function(h){ return h.source === "card" && (String(h.id) === String(e.id) || (!h.id && String(h.name) === String(e.name || ""))); });
        var dead = !!(lore && !e.constant && (lore.dead || []).indexOf(String(e.name || "")) >= 0);
        var keys = Array.isArray(e.keys) ? e.keys : [];
        var keyRisk = {};
        ((lore && lore.risks) || []).forEach(function(r){ if(r.source === "card" && String(r.entry) === String(e.name || "")) (r.keys || []).forEach(function(k){ keyRisk[String(k)] = true; }); });
        var off = e.enabled === false;
        var rowStyle = {borderRadius:15, padding:"11px 12px", marginBottom:9, border:"1px solid var(--cc-hairline)", background: hit ? "linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))" : "var(--cc-surface-lo)", boxShadow: hit ? "var(--cc-raised-sm)" : "var(--cc-pressed-sm)", borderLeft: hit ? "3px solid var(--cc-accent)" : "1px solid var(--cc-hairline)"};
        var keyBtns = keys.map(function(k){
          var ris = !!keyRisk[String(k)];
          return h("span",{key:"k:" + String(k), style:{display:"inline-flex", alignItems:"center", gap:2, minHeight:30, padding:"0 2px 0 9px", borderRadius:999, background:"var(--cc-surface-hi)", boxShadow:"var(--cc-flat)", fontSize:11.5, fontWeight:700, whiteSpace:"nowrap", color: ris ? "var(--cc-warn-ink)" : "var(--cc-text)"}},
            String(k),
            readOnly ? null : h("button",{type:"button", "aria-label": t("workshop.lore.removeKeyAria",{key:String(k), name:String(e.name || "")}), title: t("workshop.lore.removeKeyAria",{key:String(k), name:String(e.name || "")}), style:{width:24, height:24, padding:0, border:0, borderRadius:"50%", background:"transparent", color:"var(--cc-text-3)", cursor:"pointer", lineHeight:1}, onClick:function(){ store.removeLoreKey(e.id, k); }}, "×"));
        });
        return h("div",{key: String(e.id != null ? e.id : ("entry" + ei)), "data-cc-entry-id": String(e.id), style:rowStyle},
          h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
            h("span",{style:{fontSize:13, fontWeight:800, color: off ? "var(--cc-text-2)" : "var(--cc-text)"}}, String(e.name || "")),
            loreTag(e.constant ? t("workshop.lore.constant") : t("workshop.lore.triggerTag"), e.constant ? "ok" : "muted"),
            hit ? loreTag(t("workshop.lore.hitTag"), "ok") : null,
            dead ? loreTag(t("workshop.lore.noKeysTag"), "over") : null,
            h("span",{style:{marginLeft:"auto", display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
              h("label",{style:{display:"inline-flex", alignItems:"center", gap:4, fontSize:11, fontWeight:600, color:"var(--cc-text-2)", cursor:"pointer"}},
                h("input",{type:"checkbox", checked: e.enabled !== false, disabled: readOnly, "aria-label": t("workshop.lore.entryAria",{name:String(e.name || "")}), onChange:function(ev){ store.setEntryEnabled(e.id, !!(ev && ev.target && ev.target.checked)); }}),
                t("workshop.lore.enabled")),
              Object.prototype.hasOwnProperty.call(e, "priority") ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"2px 6px", fontSize:11, border:"1px solid var(--cc-hairline)", color:"var(--cc-text)"}), disabled:readOnly, "data-cc-remove-priority":String(e.id), onClick:function(){ store.updateDraft(function(d){ var f=d.character_book.entries.find(function(x){return x.id===e.id;}); if(f) delete f.priority; }); }}, t("workshop.lore.removePriority") + " (" + e.priority + ")") : null,
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {padding:"3px 8px", fontSize:11}), disabled:readOnly, onClick:function(){ store.removeLoreEntry(e.id); }}, t("workshop.lore.delete")))),
          h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, alignItems:"center", marginTop:8}},
            keyBtns,
            readOnly ? null : h("span",{style:{display:"inline-flex", alignItems:"center", gap:2, padding:2, borderRadius:999, background:"var(--cc-surface-lo)", boxShadow:"var(--cc-pressed-sm)"}},
              h("input",{type:"text", maxLength:100, placeholder:t("workshop.lore.addKeyPlaceholder"), "aria-label": t("workshop.lore.addKeyAria",{name:String(e.name || "")}), style:{width:96, height:28, minWidth:0, padding:"0 8px", border:0, outline:"none", background:"transparent", color:"var(--cc-text)", fontSize:11.5}, onKeyDown:function(ev){ if(ev && ev.key === "Enter"){ if(ev.preventDefault) ev.preventDefault(); var v = String((ev.target && ev.target.value) || ""); if(store.addLoreKey(e.id, v) && ev.target) ev.target.value = ""; } }}),
              h("button",{type:"button", "aria-label": t("workshop.lore.addKeyAria",{name:String(e.name || "")}), style:{width:26, height:26, padding:0, borderRadius:"50%", border:0, background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", boxShadow:"var(--cc-flat)", color:"var(--cc-text-2)", cursor:"pointer", lineHeight:1}, onClick:function(ev){ var p = ev && ev.currentTarget && ev.currentTarget.parentNode; var inp = p && p.querySelector ? p.querySelector("input") : null; var v = inp ? String(inp.value || "") : ""; if(store.addLoreKey(e.id, v) && inp) inp.value = ""; }}, "+"))),
          h("div",{"data-cc-ref":"character_book.entries[" + ei + "] · " + String(e.name || ""), style:{fontSize:12.5, lineHeight:1.8, fontWeight:500, color: off ? "var(--cc-text-3)" : "var(--cc-text-2)", marginTop:6, whiteSpace:"pre-wrap", wordBreak:"break-word", display:"-webkit-box", WebkitLineClamp:2, WebkitBoxOrient:"vertical", overflow:"hidden"}}, String(e.content || "")));
      }
      function loreLab(){
        var book = (s.draft && s.draft.data && s.draft.data.character_book) || {};
        var entries = Array.isArray(book.entries) ? book.entries : [];
        var bookEntries = (s.book && s.book.data && Array.isArray(s.book.data.entries)) ? s.book.data.entries : [];
        var lore = s.loreResult;
        var budget = lore ? Number(lore.budget) || 0 : (Number(book.token_budget) || 0);
        var busy = !!s.loreBusy, err = s.loreError || "";
        var diff = s.loreDiff, readOnly = store.isReadOnly();
        var text = s.loreText || t("workshop.lore.sample1");
        var metricGrid = {display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(190px, 1fr))", gap:12, marginBottom:12};
        function metricBox(label, value, sub, pct, tone, note){
          var color = tone === "over" ? "var(--cc-danger-ink)" : tone === "warn" ? "var(--cc-warn-ink)" : "var(--cc-text)";
          return h("div",{style:{display:"flex", flexDirection:"column", gap:4, minWidth:0, padding:"13px 14px", borderRadius:18, border:"1px solid var(--cc-hairline)", background:"linear-gradient(145deg,var(--cc-surface-hi),var(--cc-surface-lo))", boxShadow:"var(--cc-raised-sm)"}},
            h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, label),
            h("div",{style:{display:"flex", alignItems:"baseline", gap:6, flexWrap:"wrap", fontSize:25, fontWeight:800, letterSpacing:"-.6px", lineHeight:1.25, color:color}},
              value, sub ? h("small",{style:{fontSize:11.5, fontWeight:700, color:"var(--cc-text-2)", letterSpacing:0}}, sub) : null),
            pct == null ? null : loreBar(pct, tone),
            note ? h("p",{style:{margin:0, fontSize:11.5, fontWeight:500, lineHeight:1.55, color: tone === "over" ? "var(--cc-danger-ink)" : "var(--cc-text-2)"}}, note) : null);
        }
        var mConstant = lore
          ? metricBox(t("workshop.lore.constantLabel"), String(lore.constant.tokens), "/ " + budget + " tok · " + lore.constant.pct + "%", lore.constant.pct, lore.constant.overBudget ? "over" : "", t("workshop.lore.constantNote",{ n:String(lore.constant.count), pct:String(lore.constant.pct) }))
          : metricBox(t("workshop.lore.constantLabel"), "—", "", null, "", t("workshop.lore.metricEmpty"));
        var mWorst = lore
          ? metricBox(t("workshop.lore.worstLabel"), String(lore.worst.tokens), "/ " + budget + " tok · " + lore.worst.pct + "%", lore.worst.pct, loreTone(lore.worst.overBudget, lore.worst.nearBudget), lore.worst.overBudget ? t("workshop.lore.worstOver",{n:String(lore.worst.tokens - budget)}) : lore.worst.nearBudget ? t("workshop.lore.worstNear",{pct:String(lore.worst.pct)}) : t("workshop.lore.worstOk"))
          : metricBox(t("workshop.lore.worstLabel"), "—", "", null, "", t("workshop.lore.costHint"));
        var mSim = lore
          ? metricBox(t("workshop.lore.simLabel"), String(lore.tokens), "/ " + budget + " tok · " + lore.pct + "%", lore.pct, loreTone(lore.overBudget, lore.nearBudget), t("workshop.lore.simMetricNote",{ n:String(lore.hitCount), c:String((lore.hits||[]).filter(function(h){return h.constant;}).length), t:String((lore.hits||[]).filter(function(h){return !h.constant;}).length) }))
          : metricBox(t("workshop.lore.simLabel"), busy ? "…" : "—", "", null, "", busy ? t("workshop.lore.testing") : t("workshop.lore.metricEmpty"));

        var samples = ["sample1","sample2","sample3"].map(function(k){
          var v = t("workshop.lore." + k);
          return h("button",{key:k, type:"button", style:Object.assign({}, S.chip, {cursor:"pointer", font:"inherit", fontSize:11.5, fontWeight:600}), onClick:function(){ store.setLoreText(v); store.runLorePreview(v); }}, v);
        });
        var callouts = [];
        if(lore){
          var risks = lore.risks || [], dead = lore.dead || [];
          if(risks.length){
            callouts.push(loreCallout("warn", t("workshop.lore.risksTitle"), t("workshop.lore.risksHint"),
              risks.map(function(r, i){
                return h("span",{key:"risk:" + i, style:{display:"inline-flex", alignItems:"center", gap:4, minHeight:22, padding:"1px 8px", borderRadius:999, background:"var(--cc-surface)", color:"var(--cc-text)", boxShadow:"var(--cc-flat)", fontSize:10.5, fontWeight:700, whiteSpace:"nowrap"}}, String(r.entry || "") + " · " + (r.keys || []).join(" / "));
              }).concat((function(){ return risks.some(function(r){ return r.source === "shared"; }) ? [h("div",{key:"shared-risk", style:{fontSize:11, fontWeight:600}}, t("workshop.lore.sharedRiskHint"))] : []; })())));
          }
          if(dead.length){
            callouts.push(loreCallout("danger", t("workshop.lore.deadTitle",{n:String(dead.length)}), t("workshop.lore.deadHint"), [h("div",{key:"dead-names", style:{fontSize:11, fontWeight:700}}, dead.join("、"))]));
          }
          if(!risks.length && !dead.length) callouts.push(loreCallout("ok", t("workshop.lore.clean"), "", null));
        }
        var simPanel = h("div",{style:Object.assign({}, S.readCard, {marginBottom:0, padding:"16px 18px"})},
          h("div",{style:{display:"flex", alignItems:"flex-start", justifyContent:"space-between", gap:8, marginBottom:8}},
            h("div",{style:{minWidth:0}},
              h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:3})}, t("workshop.lore.simTitle")),
              h("div",{style:S.readHint}, t("workshop.lore.simHint"))),
            loreTag(busy ? t("workshop.lore.testing") : t("workshop.lore.simLabel"), "muted")),
          h("form",{style:{display:"flex", gap:8, flexWrap:"wrap"}, onSubmit:function(ev){ if(ev && ev.preventDefault) ev.preventDefault(); store.runLorePreview(s.loreText || ""); }},
            h("input",{type:"text", value:text, maxLength:200, placeholder:t("workshop.lore.simPlaceholder"), "aria-label":t("workshop.lore.simPlaceholder"), style:Object.assign({}, S.input, {flex:"1 1 220px", minWidth:0, minHeight:42, borderRadius:12}), onChange:function(ev){ store.setLoreText(ev && ev.target ? ev.target.value : ""); }}),
            h("button",{type:"submit", style:Object.assign({}, S.btn, {flex:"none", borderRadius:12}), disabled:busy}, t("workshop.lore.simButton"))),
          h("div",{style:{display:"flex", gap:6, flexWrap:"wrap", alignItems:"center", marginTop:8}},
            h("span",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".5px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, t("workshop.lore.sampleRow")),
            samples),
          h("div",{role:"region", "aria-label":t("workshop.lore.simTitle"), "aria-live":"polite", style:{marginTop:12, paddingTop:12, boxShadow:"inset 0 1px 0 var(--cc-hairline)"}},
            err ? h("div",{role:"alert", style:{fontSize:12, fontWeight:600, color:"var(--cc-danger-ink)", marginBottom:8}}, err) : null,
            loreSimBody(lore, diff, err, busy)),
          callouts.length ? h("div",{key:"callouts"}, callouts) : null);

        var costCard = h("div",{style:Object.assign({}, S.readCard, {marginBottom:0, padding:"16px 18px"})},
          h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:3})}, t("workshop.lore.costTitle")),
          h("div",{style:S.readHint}, t("workshop.lore.costHint")),
          lore ? h("div",null,
            h("div",{style:{display:"flex", alignItems:"center", gap:14, flexWrap:"wrap", marginTop:10}},
              loreRing(lore.constant.pct),
              h("div",{style:{flex:1, minWidth:130}},
                h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)"}}, t("workshop.lore.constantLabel")),
                h("div",{style:{fontSize:27, fontWeight:800, letterSpacing:"-.7px", lineHeight:1.2}}, String(lore.constant.tokens) + " ", h("small",{style:{fontSize:12, fontWeight:700, color:"var(--cc-text-2)"}}, "tok")),
                h("div",{style:{fontSize:11.5, fontWeight:500, color:"var(--cc-text-2)", lineHeight:1.55}}, t("workshop.lore.constantNote",{ n:String(lore.constant.count), pct:String(lore.constant.pct) })))),
            h("div",{style:{marginTop:10}},
              h("div",{style:{fontSize:10.5, fontWeight:800, letterSpacing:".6px", textTransform:"uppercase", color:"var(--cc-text-3)", marginBottom:2}}, t("workshop.lore.costTop")),
              (lore.constant.entries || []).slice(0, 5).map(function(c, i){
                return h("div",{key:"cost:" + i, style:{display:"flex", justifyContent:"space-between", gap:10, padding:"5px 0", fontSize:12, boxShadow:"inset 0 -1px 0 var(--cc-hairline)"}},
                  h("span",{style:{fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, String(c.name || "") + (c.source === "shared" ? " (" + t("step.book") + ")" : "")),
                  h("span",{style:{flex:"none", fontWeight:700, color:"var(--cc-text-2)"}}, String(c.tokens || 0) + " tok"));
              })),
            h("div",{style:{marginTop:12, paddingTop:12, boxShadow:"inset 0 1px 0 var(--cc-hairline)"}},
              h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", fontSize:11.5, fontWeight:700, color:"var(--cc-text-2)", marginBottom:0}},
                h("span",null, t("workshop.lore.costBar")),
                h("strong",{style:{fontSize:12.5, fontWeight:800, color:"var(--cc-text)"}}, String(lore.worst.tokens) + " / " + budget + " tok")),
              loreBar(lore.worst.pct, loreTone(lore.worst.overBudget, lore.worst.nearBudget)),
              h("p",{style:{margin:"7px 0 0", fontSize:11.5, fontWeight:500, lineHeight:1.55, color: lore.worst.overBudget ? "var(--cc-danger-ink)" : "var(--cc-text-2)"}},
                lore.worst.overBudget ? t("workshop.lore.worstOver",{n:String(lore.worst.tokens - budget)}) : lore.worst.nearBudget ? t("workshop.lore.worstNear",{pct:String(lore.worst.pct)}) : t("workshop.lore.worstOk"))))
            : h("div",{style:{fontSize:12, fontWeight:500, color:"var(--cc-text-2)", marginTop:8}}, err || t("workshop.lore.metricEmpty")));

        var entriesCard = h("div",{style:Object.assign({}, S.readCard, {marginTop:12, marginBottom:0, padding:"16px 18px"})},
          h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:8, flexWrap:"wrap", marginBottom:4}},
            h("div",{style:Object.assign({}, S.secSubTitle, {marginBottom:0})}, t("workshop.lore.entriesTitle") + " · " + t("common.entries",{n:String(entries.length)})),
            h("span",{style:S.badge}, "scan_depth " + String(book.scan_depth == null ? "" : book.scan_depth) + " · token_budget " + String(book.token_budget == null ? "" : book.token_budget) + " · " + t("workshop.lore.sharedCount",{n:String(bookEntries.length)}))),
          h("div",{style:S.readHint}, t("workshop.lore.entriesHint")),
          entries.length ? entries.map(function(e, ei){ return loreEntryRow(e, ei, lore, readOnly); }) : h("div",{style:S.readHint}, t("workshop.lore.empty")),
          h("div",{style:{display:"flex", gap:8, marginTop:10, flexWrap:"wrap", alignItems:"center"}},
            h("button",{type:"button", style:S.btn, disabled:readOnly, onClick:function(){ store.addEntry(); }}, t("action.addEntry")),
            h("span",{style:{fontSize:11, fontWeight:500, color:"var(--cc-text-3)", alignSelf:"center"}}, t("workshop.lore.addHint"))),
          s.lastMsg ? h("div",{role:"status", style:{marginTop:8, fontSize:12, color:"var(--cc-text-2)", lineHeight:1.7}}, s.lastMsg) : null);

        return h("div",null,
          h("div",{style:metricGrid}, mConstant, mWorst, mSim),
          h("div",{style:{display:"grid", gridTemplateColumns:"repeat(auto-fit, minmax(300px, 1fr))", gap:12, alignItems:"start"}}, simPanel, costCard),
          entriesCard);
      }
      // [S7.8] 章节渲染 —— SECTION_META / sectionWrap / overviewEmptyCard / 七个章节的内容分支
      var SECTION_META = {
        5:{ n:1, key:"step.overview" }, 1:{ n:2, key:"step.char" }, 0:{ n:3, key:"step.world" },
        2:{ n:4, key:"step.lore" }, 6:{ n:5, key:"step.greetings" }, 4:{ n:6, key:"step.rel" }, 7:{ n:7, key:"step.book" },
      };
      function sectionWrap(cur, inner){
        var meta = SECTION_META[cur] || { n:0, key:"" };
        return h("section",{key:"cc-sec-"+cur, id:"cc-sec-"+cur, "data-cur":String(cur), style:{scrollMarginTop:8, marginBottom:14}},
          h("div",{style:{display:"flex", alignItems:"center", gap:8, padding:"0 2px 6px"}},
            h("span",{style:{display:"inline-flex", alignItems:"center", justifyContent:"center", width:18, height:18, borderRadius:5, background:"rgba(124,92,255,.16)", color:"var(--cc-primary-ink)", fontSize:10, fontWeight:700}}, String(meta.n)),
            h("span",{style:{fontSize:13, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t(meta.key))),
          inner);
      }
      {   // 章节 0
        // 五维世界观：默认直接读全文（无边框 textarea 自动撑高），⛶ 仍可放大框写长文
        function worldField(key, title){
          var val = s.world[key]||"";
          // 0.32.2：这一维的正文现在可能就存在**卡内条目**里（读派生优先取条目）。引用路径不能
          // 再说「extensions.cc_world.<dim>」—— 模型拿到它去改，会走 cc_patch_world 整维重建（换 id）。
          // 有承载条目就给条目位置 + 名字；没有（autoLorebook:false / 共享书已覆盖）才回退到五维字段。
          var ref = "extensions.cc_world."+key+" (no card entry)";
          try{
            var ents = (s.draft && s.draft.data && s.draft.data.character_book && s.draft.data.character_book.entries) || [];
            for(var ei=0; ei<ents.length; ei++){
              if(ents[ei] && ents[ei].extensions && ents[ei].extensions.cc_world_ref === key){
                ref = "character_book.entries["+ei+"] · "+(String(ents[ei].name||"").trim()||title)+" · world."+key;
                break;
              }
            }
          }catch(e){}
          return h("div",{key:key, style:S.fieldRow},
            h("div",{style:S.fieldLabel},
              h("label",{style:S.fieldName}, title),
              h("div",{style:S.fieldTools},
                h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.world.chars",{n:String(val.length)})),
                h("button",{type:"button", style: readOnly? Object.assign({}, S.iconBtn, {opacity:0.4, cursor:"default"}) : S.iconBtn, title:t("action.expand"), disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ if(!readOnly) store.setEditingWorld(key); }}, "⛶"))),
            h("textarea",{"data-cc-ref":ref, style:S.readText, value:String(val), readOnly:readOnly, placeholder:t("workshop.world.empty"),
              onChange:function(e){ store.setWorldPatch(key, e.target.value); }}));
        }
        secs[0]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.world.title")),
            h("div",{style:S.readHint},t("workshop.world.hint")),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
              worldField("timeline", t("workshop.world.timeline")),
              worldField("factions", t("workshop.world.factions")),
              worldField("geo", t("workshop.world.geo")),
              worldField("power", t("workshop.world.power")),
              h("div",{style:{gridColumn:"span 2", display:"grid"}}, worldField("daily", t("workshop.world.daily")))
            ),
            h("div",{style:{display:"flex", gap:8, marginTop:6}},
              h("button",{type:"button", style: Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, onClick:function(){ store.setCur(1); }}, t("action.nextChar"))
            ),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null
          )
        );
      }
      {   // 章节 1
        secs[1]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.char.sixTitle")),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
              field("name","name",{rowKey:"name", input:true}),
              field(t("workshop.field.nickname"),"nickname",{rowKey:"nickname", input:true})
            ),
            field(t("workshop.field.tags"),"tags",{rowKey:"tags", input:true, bigBox:false, value:(s.draft.data.tags||[]).join(", "), onChange:function(v){ store.updateDraft(function(d){ d.tags=v.split(",").map(function(x){return x.trim();}).filter(Boolean); }); }}),
            // N1（0.7.0）：data.creator 此前**没有任何写入路径**（工具侧与工坊都改不了），
            // 而 cc_validate 每次都警告它为空。这里补上人工入口，工具侧对应 cc_patch_character 的 creator。
            field(t("workshop.field.creator"),"creator",{rowKey:"creator", input:true, bigBox:false}),
            field("description","description",{rowKey:"desc"}),
            field("personality","personality",{rowKey:"pers"}),
            field("scenario","scenario",{rowKey:"scen"}),
            h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10}},
              field("system_prompt","system_prompt",{rowKey:"sys"}),
              field("post_history_instructions","post_history_instructions",{rowKey:"phi"})
            ),
            // 0.17.0：Character's Note（ST 扩展字段 data.extensions.depth_prompt）只读展示 ——
            // ST 会把它每轮注入在最近消息内；工坊这边只让用户看到「卡里带了什么」，改动交给 CC 模式。
            (function(){
              var dp = s.draft.data.extensions && s.draft.data.extensions.depth_prompt;
              var txt = dp && String(dp.prompt||"").trim();
              if(!txt) return null;
              return h("div",{style:S.fieldRow},
                h("div",{style:S.fieldLabel},
                  h("label",{style:S.fieldName}, t("workshop.field.depthNote")),
                  h("div",{style:S.fieldTools}, h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.field.depthHint")))),
                h("div",{"data-cc-ref":"extensions.depth_prompt", style:{fontSize:12, color:"var(--dsw-alias-label-primary)", whiteSpace:"pre-wrap", lineHeight:1.7, padding:"6px 8px", margin:"0 -8px", border:"1px dashed var(--dsw-alias-border-l1)", borderRadius:8}}, txt));
            })()
          )
        );
      }
      // 0.25.2：空草稿（没载入卡、模型也没写过）时的空状态引导。
      // 之前这里直接铺「校验未通过 / 4 个必须修 / 结构·时间锚定·铁律」的一屏报错 ——
      // 用户什么都没做就看到一屏红字，只会以为插件坏了。空状态改成三个入口：让模型开始写 / 导入 / 看库。
      function overviewEmptyCard(){
        var canPrompt = !!(s.isCcMode && s.currentSessionId);
        return h("div",{style:S.readCard},
          h("div",{style:{textAlign:"center", padding:"26px 16px 6px"}},
            h("div",{"aria-hidden":"true", style:{fontSize:34, lineHeight:1.2}}, "🎭"),
            h("div",{style:{fontSize:15, fontWeight:600, marginTop:10}}, t("workshop.empty.title")),
            h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:8, lineHeight:1.8, maxWidth:540, margin:"8px auto 0"}}, t("workshop.empty.hint"))),
          h("div",{style:{display:"flex", gap:8, justifyContent:"center", flexWrap:"wrap", marginTop:16}},
            h("button",{type:"button",
              style: canPrompt ? S.btn : Object.assign({}, S.btn, {opacity:0.5, cursor:"not-allowed"}),
              disabled:!canPrompt, "aria-disabled":!canPrompt,
              title: canPrompt ? "" : t("workshop.empty.startDisabled"),
              onMouseDown:stopFocusSteal,
              onClick:function(){ if(canPrompt) store.promptModel(t("workshop.empty.startPrompt")); }},
              t("workshop.empty.start")),
            h("button",{type:"button", style:S.btnGhost, onMouseDown:stopFocusSteal,
              onClick:function(){ store.importAny(); }}, t("workshop.empty.import")),
            h("button",{type:"button", style:S.btnGhost, onMouseDown:stopFocusSteal,
              onClick:function(){ if(s.libraryCollapsed) store.toggleLibraryCollapsed(); }}, t("workshop.empty.library"))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", textAlign:"center", marginTop:14, paddingBottom:8}}, t("workshop.empty.hint2"))
        );
      }
      {   // 章节 5
        // ── 总览（0.9.0 新增）：一眼看完整张卡 + 快捷动作。写作已交给 LLM，工坊的入口应该是「状态」。
        var prog=draftProgress(s);
        // 0.25.2：空草稿不展示体检报错（用户什么都没做，一屏红字只会让人以为坏了），改空状态引导。
        var emptyDraft = !draftHasContent(s.draft) && !s.preview;
        secs[5]=emptyDraft ? overviewEmptyCard() : h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("step.overview"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}},
                "· "+(String(s.draft.data.name||"").trim() || t("workshop.library.unnamed")))),
            h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:10}},
              (s.draft.data.tags||[]).map(function(tg){ return h("span",{key:String(tg), style:S.badge}, String(tg)); }),
              String(s.draft.data.creator||"").trim()? h("span",{style:S.badge}, "✎ "+String(s.draft.data.creator)) : null,
              (s.draftStatus && s.draftStatus.cardId)? h("span",{style:S.badge}, "ID:"+String(s.draftStatus.cardId).slice(0,8)) : null),
              // 0.22.0：进度改成横排胶囊（原型里的样子），点击滚到对应章节。
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:8, marginBottom:10}},
                prog.map(function(row){
                  var dot=stateDot(row.state);
                  return h("button",{key:"prog-"+row.cur, type:"button",
                    style:{display:"inline-flex", alignItems:"center", gap:7, padding:"6px 10px", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, cursor:"pointer", color:"var(--dsw-alias-label-primary)", font:"inherit", fontSize:11.5},
                    onMouseDown:stopFocusSteal, onClick:function(){ scrollToSection(row.cur); }},
                    h("span",{style:{color:dot.color}}, dot.text),
                    h("span",null, row.title),
                    h("span",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:10.5}}, row.note));
                })),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg):null,
            // —— 设定铁律 / 一致性清单（0.19.0）——
            // 点「校验」后把宿主返回的 consistency 摊在这里：用户不必从模型回复里猜哪里冲突。
            // 能力边界：这里显示的是可计算检查（长度/同实体/覆盖/极性可疑），不是语义矛盾检测。
            auditReport())
        );
      }
      {   // 章节 7
        // ── 共享世界书（0.9.0）：一组一份，成员卡里只留角色私有条目 ──
        var bk = s.book;
        var gidB = String(s.currentGroupId||"");
        var bookReady = !!(bk && bk.exists && bk.book);
        var dup = (bk && bk.scan && bk.scan.candidates) ? bk.scan.candidates : [];
        // 第二类重复：卡里的条目与共享书**逐字相同**（`cc_apply_shared_book` 回填进卡的副本）。
        // 界面从前也看不见它 —— 卡片间没重复、书里也没重复，于是那几份副本静静躺着准备双重插入。
        var dupeBook = (bk && bk.scan && bk.scan.bookDupes) ? bk.scan.bookDupes : [];
        secs[7]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("book.title"),
              bookReady? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, "rev "+bk.rev) : null,
              (bk && bk.group)? h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}}, "· "+bk.group.name) : null),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("book.hint")),
            !gidB
              ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, t("book.noGroup"))
              : h("div",null,
                  // 书级参数：defaultValue + onBlur 提交 —— 不随每次击键发 RPC
                  h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 18px"}},
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.name"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? bk.book.data.name : "", placeholder:t("workshop.field.empty"),
                        onBlur:function(ev){ if(bookReady && ev.target.value !== bk.book.data.name) store.patchBook({name: ev.target.value}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.budget"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? String(bk.book.data.token_budget) : "", placeholder:"2000",
                        onBlur:function(ev){ var n=Number(ev.target.value); if(bookReady && n>0 && n!==bk.book.data.token_budget) store.patchBook({token_budget:n}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.depth"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? String(bk.book.data.scan_depth) : "", placeholder:"4",
                        onBlur:function(ev){ var n=Number(ev.target.value); if(bookReady && n>0 && n!==bk.book.data.scan_depth) store.patchBook({scan_depth:n}); }})),
                    h("div",{style:S.fieldRow},
                      h("div",{style:S.fieldLabel}, h("label",{style:S.fieldName}, t("book.desc"))),
                      h("input",{style:S.readInput, defaultValue: bookReady? bk.book.data.description : "", placeholder:t("workshop.field.empty"),
                        onBlur:function(ev){ if(bookReady && ev.target.value !== bk.book.data.description) store.patchBook({description: ev.target.value}); }}))),
                  h("div",{style:{marginTop:12, marginBottom:6, fontSize:12, fontWeight:600}},
                    t("book.entries",{n:String(bookReady? bk.book.data.entries.length : 0)}),
                    bookReady? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, t("book.tokens",{n:String(bk.tokens||0)})) : null),
                  // ⚠️ 宿主端点给的是**原始文档**（book.data.entries）—— 预览与长度在客户端算、删除按 index 定位。
                  // 别再读成顶层字段：关系视图就是这么踩过一次（数据在 group 里、界面却显示 0 条）。
                  bookReady? h("div",null, bk.book.data.entries.map(function(e, ei){
                    var txt = String(e.content||"");
                    return h("div",{key:ei, style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"8px 10px", marginBottom:8, background:"var(--dsw-alias-bg-base)"}},
                      h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
                        h("span",{style:{fontWeight:600, fontSize:12}}, e.name||"—"),
                        h("span",{style:Object.assign({}, S.badge, {fontSize:10})}, e.constant? t("book.constant") : ((e.keys||[]).join(", ")||"—")),
                        h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, String(txt.length)+" chars"),
                        h("button",{type:"button", style:Object.assign({}, S.btnGhost, {marginLeft:"auto", padding:"2px 8px", fontSize:11, border:"1px solid #3a2a2a", color:"var(--cc-danger-ink)", background:"transparent"}), onMouseDown:stopFocusSteal,
                          onClick:function(){ store.patchBook({ops:[{op:"removeEntry", index:ei}]}); }}, t("common.delete"))),
                      h("div",{style:{fontSize:12, lineHeight:1.7, marginTop:4, whiteSpace:"pre-wrap", wordBreak:"break-word", color:"var(--dsw-alias-label-secondary)"}}, txt.slice(0,80).replace(/\s+/g," ") + (txt.length>80? " …":"")));
                  })) : null,
                  // 新条目：内联表单（不用 window.prompt —— 内嵌 webview 会拦掉原生对话框，表现为「点了没反应」）
                  h("div",{style:{marginTop:6, paddingTop:10, borderTop:"1px dashed var(--dsw-alias-border-l1)"}},
                    h("div",{style:{display:"flex", gap:6, flexWrap:"wrap", alignItems:"center"}},
                      h("input",{placeholder:t("book.entryName"), value:bookForm.name, style:{width:120, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px", fontSize:12}, onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {name: ev.target.value})); }}),
                      h("input",{placeholder:t("book.entryKeys"), value:bookForm.keys, style:{width:180, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px", fontSize:12}, onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {keys: ev.target.value})); }}),
                      h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onMouseDown:stopFocusSteal,
                        disabled: s.bookBusy==="patch",
                        onClick:function(){
                          var content=String(bookForm.content||"").trim();
                          if(!content) return;
                          store.patchBook({ops:[{op:"addEntry", entry:{ name:String(bookForm.name||"").trim(),
                            keys:String(bookForm.keys||"").split(",").map(function(x){ return x.trim(); }).filter(Boolean), content: content }}]});
                          setBookForm({name:"", keys:"", content:""});
                        }}, s.bookBusy==="patch"? "…" : t("action.addEntry"))),
                    h("textarea",{placeholder:t("book.entryContent"), value:bookForm.content, style:Object.assign({}, S.textarea, {minHeight:70, marginTop:6}),
                      onChange:function(ev){ setBookForm(Object.assign({}, bookForm, {content: ev.target.value})); }})),
                  // 成员卡之间的重复条目 → 一键提升（去重的正解）
                  h("div",{style:{marginTop:14, paddingTop:10, borderTop:"1px dashed var(--dsw-alias-border-l1)"}},
                    h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}}, t("book.dupTitle")),
                    dup.length===0
                      ? h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("book.dupNone"))
                      : h("div",null,
                          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:6, lineHeight:1.7}}, t("book.promoteHint")),
                          dup.map(function(c, i){
                            return h("div",{key:c.signature||i, style:{border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:"8px 10px", marginBottom:6, background:"var(--dsw-alias-bg-base)"}},
                              h("div",{style:{display:"flex", alignItems:"center", gap:6, flexWrap:"wrap"}},
                                h("span",{style:{fontWeight:600, fontSize:12}}, c.name||"—"),
                                h("span",{style:Object.assign({}, S.badge, {fontSize:10})}, t("book.dupItem",{n:String(c.cards), chars:String(c.savedChars||0)})),
                                (c.nameMismatch||c.keysMismatch)? h("span",{style:Object.assign({}, S.badge, {fontSize:10, color:"var(--cc-warn-ink)", borderColor:"var(--cc-warn-ink)"})}, t("book.dupMismatch")) : null),
                              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:4, whiteSpace:"pre-wrap", wordBreak:"break-word"}}, c.preview));
                          }),
                          h("div",{style:{display:"flex", gap:8, marginTop:8, flexWrap:"wrap"}},
                            h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onMouseDown:stopFocusSteal,
                              disabled: !!(s.bookBusy==="scan"||s.bookBusy==="promote"),
                              onClick:function(){ store.promoteBook(null, true); }}, (s.bookBusy==="promote")? "…" : t("book.promote")))))),
                  dupeBook.length
                    ? h("div",{style:{fontSize:11, color:"var(--cc-warn-ink)", marginTop:8, lineHeight:1.7}}, t("book.dupBook", {n:String(dupeBook.length)}))
                    : null,
                  s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg):null),
          (gidB && bookReady) ? h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("export.book.title")),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("export.book.hint")),
            h("div",{style:{display:"flex", gap:8, flexWrap:"wrap"}},
              bookTargetButtons(),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, disabled: s.bookBusy==="apply", onClick:function(){ store.applyBook(); }}, s.bookBusy==="apply"? "…" : t("book.applyCard")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost), onMouseDown:stopFocusSteal, onClick:function(){ store.loadBook(); }}, t("book.refresh"))),
            s.lastMsg? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, s.lastMsg):null) : null
        );
      }
      {   // 章节 6
        // 0.9.0：开场与示例从「角色」页拆出来 —— 左侧导航改按**卡片结构**排（角色 / 世界观 / 世界书 /
        // 开场与示例 / 关系与分组 / 共享世界书），不再按「写作第几步」排：写作已交给 LLM，
        // 工坊现在的职责是「看 + 微调 + 导出」，按结构分页比按步骤分页好找。
        secs[6]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle},t("workshop.char.openingTitle")),
            field("first_mes","first_mes",{rowKey:"first"}),
            greetingList("alternate_greetings", t("workshop.greeting.altTitle"), t("workshop.greeting.altHint")),
            greetingList("group_only_greetings", t("workshop.greeting.groupTitle"), t("workshop.greeting.groupHint")),
            field(t("workshop.field.mesExample"),"mes_example",{rowKey:"mes"})
          )
        );
      }
      {   // 章节 2：世界书（0.47.0 Issue #27：内置「试一句」+ 常驻开销 + 内联触发词编辑与自动复测）
        secs[2] = loreLab();
      }
      {   // 章节 3
        // 0.14.0：导出已改成独立弹层（见 exportPanel 与渲染树末尾的弹层）。
        // cur=3 只是旧状态残留（热更新 / 内存里的历史值），中栏不再渲染这一页；
        // 配套 effect 会把它归一到「总览」并打开弹层。
        secs[3]=h("div",null);
      }
      {   // 章节 4（关系）
        // ── 关系视图（s.cur === 4）──
        // 与导出页同属「不在左侧导航里的视图」：入口是右侧分组选择器旁的「关系」按钮。
        // 这里编辑的是**插件侧图谱**（<DSH_HOME>/cc-groups/）；只有「渲染到当前卡」才会把关系写进 description。
        // ⚠️ 节点与边在 `relations.group` **里面** —— 宿主半 cc_getGroup 的返回是 { group, members, rev }。
        // 曾经按工具半 cc_get_relations 的形状读顶层的 s.relations.nodes / .edges，于是**永远读到空数组**：
        // 界面显示「关系 · 0」、NPC 名字区空白，而 rev 与成员数正常（一个在 group 里、一个在顶层）——
        // 看起来像「卡里的关系没读到」，实际是客户端读错了返回形状。
        var relGroup = (s.relations && s.relations.group) || null;
        var relNodes = (relGroup && relGroup.nodes) || [];
        var relEdges = (relGroup && relGroup.edges) || [];
        var relMembers = (s.relations && s.relations.members) || [];
        var gid = String(s.currentGroupId || "");
        var canEdit = !!gid && gid !== "__none";
        var relTypes = ["family","romance","mentor","friend","colleague","rival","enemy","debt","superior","other"];
        var nodeName = function(id){ var hit = relNodes.filter(function(x){ return x.id === id; })[0]; return hit ? hit.name : id; };
        var setF = function(patch){ setRelForm(Object.assign({}, relForm, patch)); };
        var smallSel = {fontSize:11, background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:6, color:"var(--dsw-alias-label-primary)", padding:"1px 4px"};
        // 「当前卡」在组里的节点（用来在成员区标出「我」、并给「添加关系」挑默认的 from）
        var myNode = relNodes.filter(function(n){ return n.kind === "card" && n.cardId === String(s.currentLibraryId||""); })[0];
        var myNodeId = myNode ? myNode.id : "";
        var relLabelOf = function(e){ return (e && e.label && String(e.label).trim()) ? String(e.label).trim() : t("rel.type."+((e && e.type) || "other")); };
        /**
         * 关系编辑的二级弹窗（添加 / 修改共用）。
         * 为什么挪出来：原来每行关系都摆着「类型 / 强度 / 方向」三个下拉 + ✕，12 条关系就把整页占满，
         * 读起来也不像「关系表」。现在列表是一行只读文本 + 一枚「编辑」，改哪条点哪条。
         * 弹窗用 position:fixed 明确覆盖全屏（不依赖 S.overlay 的定位方式，因为它可能挂在主区里）。
         */
        function relDialog(titleKey, val, setVal, onSave, onDelete, withNodes){
          var setV = function(patch){ setVal(Object.assign({}, val, patch)); };
          var selStyle = {fontSize:12, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"4px 8px"};
          var labStyle = {fontSize:11, color:"var(--dsw-alias-label-secondary)"};
          var close = function(){ setVal(null); };
          return h("div",{style:{position:"fixed", inset:0, background:"var(--cc-scrim)", zIndex:45, display:"flex", alignItems:"center", justifyContent:"center"},
            "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t(titleKey), onKeyDown:function(ev){ trapModalKey(ev, close); },
            onClick:function(e){ if(e.target===e.currentTarget) close(); }},
            h("div",{style:{width:"min(470px, 92vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
              h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
                h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t(titleKey)),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.closeX"))),
              withNodes ? h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr", gap:10, marginBottom:10}},
                h("label",{style:labStyle}, t("workshop.rel.from"),
                  h("select",{autoFocus:true, style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.from, onChange:function(ev){ setV({from:ev.target.value}); }},
                    relNodes.map(function(n){ return h("option",{key:n.id, value:n.id}, n.name); }))),
                h("label",{style:labStyle}, t("workshop.rel.to"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.to, onChange:function(ev){ setV({to:ev.target.value}); }},
                    relNodes.map(function(n){ return h("option",{key:n.id, value:n.id}, n.name); })))) : null,
              h("div",{style:{display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:10}},
                h("label",{style:labStyle}, t("workshop.rel.typeLabel"),
                  h("select",{autoFocus:true, style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.type, onChange:function(ev){ setV({type:ev.target.value}); }},
                    relTypes.map(function(ty){ return h("option",{key:ty, value:ty}, t("rel.type."+ty)); }))),
                h("label",{style:labStyle}, t("workshop.rel.strength"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:String(val.strength), onChange:function(ev){ setV({strength:Number(ev.target.value)}); }},
                    [1,2,3,4,5].map(function(n){ return h("option",{key:n, value:String(n)}, n+"/5"); }))),
                h("label",{style:labStyle}, t("workshop.rel.dirLabel"),
                  h("select",{style:Object.assign({}, selStyle, {width:"100%", marginTop:4}), value:val.direction, onChange:function(ev){ setV({direction:ev.target.value}); }},
                    h("option",{value:"one-way"}, t("workshop.rel.dirOneWay")),
                    h("option",{value:"mutual"}, t("workshop.rel.dirMutual"))))),
              h("input",{placeholder:t("workshop.rel.note"), "aria-label":t("workshop.rel.note"), value:val.note||"", style:Object.assign({}, selStyle, {width:"100%", boxSizing:"border-box", marginTop:10}), onChange:function(ev){ setV({note:ev.target.value}); }}),
              h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"space-between"}},
                onDelete ? h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)", background:"transparent", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:onDelete}, t("common.delete")) : h("span",null),
                h("div",{style:{display:"flex", gap:8}},
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:close}, t("action.cancel")),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), onMouseDown:stopFocusSteal, onClick:function(){ onSave(val); }}, t("action.done"))))));
        }
        secs[4]=h("div",null,
          h("div",{style:S.readCard},
            h("div",{style:S.secSubTitle}, t("workshop.rel.title"),
              h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--dsw-alias-label-secondary)"}}, "· " + ((relGroup && relGroup.name) || t("workshop.rel.noGroup"))),
              relGroup ? h("span",{style:Object.assign({}, S.badge, {marginLeft:8})}, "rev " + relGroup.rev) : null,
              // 0.9.0：把「这是哪张卡的视角」写在标题上 —— 关系是按组看的，很容易看错对象
              myNode ? h("span",{style:{marginLeft:8, fontSize:12, fontWeight:400, color:"var(--cc-primary-ink)"}}, t("workshop.rel.myCard") + "：" + nodeName(myNodeId)) : null),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10, lineHeight:1.7}}, t("workshop.rel.hint")),
            // 0.23.0：0.22.0 改成平铺列表时，分组面板标题上的「关系」按钮随折叠视图一起下线，
            // 关系章节只剩一句「先在左侧选分组」—— 而左侧已经没有分组选择器了（死路）。
            // 这里把「看哪个组的关系」做成下拉：选中即加载该组（与原来的 openRelationsFor 同一个入口）。
            h("div",{style:{display:"flex", alignItems:"center", gap:8, marginBottom:10}},
              h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.pickGroupShort")),
              h("select",{value:gid, title:t("workshop.rel.pickGroupShort"), style:smallSel, onChange:function(ev){ var v=String(ev.target.value||""); if(v) store.openRelationsFor(v); }},
                h("option",{value:""}, t("workshop.rel.pickGroupShort")),
                (s.groups||[]).map(function(g){ return h("option",{key:g.id, value:g.id}, g.name); }))),
            !canEdit ? h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.pickGroup")) : h("div",null,
              h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}}, t("workshop.rel.members") + " · " + relMembers.length),
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:14, alignItems:"center"}},
                relMembers.map(function(m){
                  var isMe = String(m.id) === String(s.currentLibraryId||"");
                  return h("span",{key:m.id, style:Object.assign({}, S.badge, isMe? {borderColor:"var(--cc-primary-ink)", color:"var(--cc-primary-ink)"}:{})}, m.name + (isMe? " · " + t("workshop.rel.myCard") : ""));
                }),
                relMembers.length===0 ? h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.rel.noMember")) : null),
              h("div",{style:{display:"flex", flexWrap:"wrap", gap:6, marginBottom:14, alignItems:"center"}},
                relNodes.filter(function(n){ return n.kind === "npc"; }).map(function(n){ return h("span",{key:n.id, style:S.badge}, n.name); }),
                h("input",{placeholder:t("workshop.rel.nodePrompt"), value:npcDraft, style:{width:150, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"2px 6px", fontSize:11},
                  onChange:function(ev){ setNpcDraft(ev.target.value); },
                  onKeyDown:function(ev){ var v=String(npcDraft||"").trim(); if(ev.key==="Enter" && v){ store.patchRelations([{op:"addNode", kind:"npc", name:v}]); setNpcDraft(""); } }}),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"2px 8px", fontSize:11}), onClick:function(){
                  var name = String(npcDraft||"").trim();
                  if(name){ store.patchRelations([{op:"addNode", kind:"npc", name:name}]); setNpcDraft(""); }
                }}, t("workshop.rel.addNode"))),
              h("div",{style:{display:"flex", alignItems:"center", gap:8, marginBottom:6}},
                h("div",{style:{fontSize:12, fontWeight:600, flex:1}}, t("workshop.rel.edges") + " · " + relEdges.length),
                // 「添加关系」挪进二级弹窗：原来那张内联表单要占两行，把列表挤得很长
                h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"3px 10px", fontSize:11}), onMouseDown:stopFocusSteal,
                  onClick:function(){
                    var fromId = myNodeId || ((relNodes[0] && relNodes[0].id) || "");
                    var other = relNodes.filter(function(n){ return n.id !== fromId; })[0];
                    setRelForm({ from: fromId, to: other ? other.id : "", type: "friend", strength: 3, direction: "one-way", note: "" });
                    setRelAddOpen(true);
                  }}, t("workshop.rel.add"))),
              relEdges.length===0 ? h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginBottom:10}}, t("workshop.rel.noEdge")) :
              // 一行只读 + 一枚「编辑」：类型/强度/方向/备注都在弹窗里改，列表因此回到「关系表」的样子
              h("div",null, relEdges.map(function(e){
                return h("div",{key:e.id, style:{display:"flex", alignItems:"center", gap:8, padding:"5px 0", borderBottom:"1px solid var(--dsw-alias-border-l1)"}},
                  h("span",{style:{fontSize:12, flexShrink:0}}, nodeName(e.from)),
                  h("span",{style:{color:"var(--cc-primary-ink)", flexShrink:0}}, e.direction === "mutual" ? "⇄" : "→"),
                  h("span",{style:{fontSize:12, flexShrink:0}}, nodeName(e.to)),
                  h("span",{style:Object.assign({}, S.badge, {fontSize:10, flexShrink:0})}, relLabelOf(e)),
                  h("span",{style:Object.assign({}, S.badge, {fontSize:10, flexShrink:0})}, e.strength+"/5"),
                  h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", flex:1, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, e.note||""),
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {flexShrink:0, padding:"2px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)", background:"transparent"}), onMouseDown:stopFocusSteal,
                    onClick:function(){ setRelEdit({ edgeId:e.id, from:e.from, to:e.to, type:e.type, strength:e.strength, direction:e.direction, note:e.note||"" }); }}, t("workshop.rel.edit")));
              })),
              h("div",{style:{display:"flex", gap:8, marginTop:14, flexWrap:"wrap"}},
                h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 12px", fontSize:12}), onClick:function(){ store.renderRelationsToCard(); }, disabled: readOnly || s.relBusy==="render"}, s.relBusy==="render" ? "…" : t("workshop.rel.render")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.checkGroupNow(); }, disabled: s.relBusy==="check"}, s.relBusy==="check" ? "…" : t("workshop.rel.check")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.loadGroup(gid); }}, t("action.refresh")),
                h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid #3a2a2a", background:"transparent", color:"var(--cc-danger-ink)", borderRadius:8, padding:"4px 12px", fontSize:12}), onClick:function(){ store.deleteGroup(gid); }}, t("common.delete")))),
            // —— 体检清单（0.10.0）：按 error / warn 分组显示，每条前面挂检查类别 ——
            // 界面上原本只有一行拼接文本；加上跨卡一致性检查以后问题可能十来条，一行会糊成一片。
            // 这里只负责**显示**宿主返回的 issues / byCheck，不参与任何统计口径（数字都在卡组层算好了）。
            (function(){
              var issues = s.relIssues;
              if(!issues || !issues.length) return null;
              var errs = issues.filter(function(i){ return i.level === "error"; });
              var warns = issues.filter(function(i){ return i.level !== "error"; });
              function row(i, key){
                return h("div",{key:key, style:{display:"flex", gap:6, alignItems:"flex-start", padding:"2px 0", lineHeight:1.6}},
                  h("span",{style:Object.assign({}, S.badge, {flexShrink:0, fontSize:10, opacity:0.85})}, String(i.check || "")),
                  h("span",{style:{fontSize:11.5, color: i.level === "error" ? "var(--cc-danger-ink)" : "var(--dsw-alias-label-secondary)"}}, String(i.message || "")));
              }
              return h("div",{style:{marginTop:12, borderTop:"1px solid var(--dsw-alias-border-l1)", paddingTop:10}},
                h("div",{style:{fontSize:12, fontWeight:600, marginBottom:4}},
                  t("workshop.rel.checkStats", {e: String(errs.length), w: String(warns.length)})),
                errs.map(function(i, idx){ return row(i, "ce" + idx); }),
                warns.map(function(i, idx){ return row(i, "cw" + idx); }));
            })(),
            s.lastMsg ? h("div",{style:{marginTop:10, fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.7}}, s.lastMsg) : null,
            // —— 二级弹窗：改一条关系 / 加一条关系（列表只读，动作都在这里）——
            relEdit ? relDialog("workshop.rel.editTitle", relEdit, setRelEdit,
              function(v){ store.patchRelations([{op:"updateEdge", edgeId:v.edgeId, type:v.type, strength:v.strength, direction:v.direction, note:v.note}]); setRelEdit(null); },
              function(){ store.patchRelations([{op:"removeEdge", edgeId:relEdit.edgeId}]); setRelEdit(null); }, false) : null,
            relAddOpen ? relDialog("workshop.rel.addTitle", relForm,
              function(v){ if(v===null){ setRelAddOpen(false); return; } setRelForm(v); },
              function(v){ if(!v.from || !v.to || v.from===v.to) return; store.patchRelations([{op:"addEdge", from:v.from, to:v.to, type:v.type, strength:v.strength, direction:v.direction, note:v.note}]); setRelAddOpen(false); }, null, true) : null)
        );
      }
      var filteredLibrary = (function(){
        var base = s.library;
        var q = String(s.libraryQuery||"").trim().toLowerCase();
        if(!q) return base;
        return base.filter(function(e){
          var nameMatch = String(e.name||"").toLowerCase().indexOf(q)>=0;
          var tagMatch = Array.isArray(e.tags) && e.tags.some(function(t){ return String(t).toLowerCase().indexOf(q)>=0; });
          var loreMatch = String(e.loreCount||"").indexOf(q)>=0;
          return nameMatch || tagMatch || loreMatch;
        });
      })();
      // 0.22.0：左栏 = 角色库（250px，折叠时 40px），右侧 = 单页滚动的内容区。
      // ⚠️ 这里别再写回三列（200px 1fr 268px）—— 那会把内容区右侧空出一列。
      // 折叠宽度照原型 56px（40px 塞不下 34px 头像 + 左右留白）
      var bodyStyle = Object.assign({}, S.body, {gridTemplateColumns: s.libraryCollapsed ? "56px 1fr" : "250px 1fr"});
      /** 组 id → 组名（列表分节的 tooltip 与卡片提示共用；找不到就返回空串，不抛错）。 */
      // [S7.9] 左栏角色库 —— groupNameOf / renderCardEntry / menuItem / inputDialog / groupBuckets / renderLibrary
      function groupNameOf(e){
        var gid = String((e && e.groupId) || "");
        if(!gid) return "";
        for(var gi=0; gi<(s.groups||[]).length; gi++){ if(String(s.groups[gi].id) === gid) return s.groups[gi].name; }
        return "";
      }
      // 单张已存卡的渲染（抽成函数：分组折叠面板与搜索结果共用）
      // 0.22.0：卡片按原型简化 —— 头像 + 名字 + 一行副标题（lore 数 · 更新日期），
      // **整块可点 = 载入**；导出 / 删除 / 分组都收到顶部动作区，不再挤在每张卡上。
      // 0.23.1：副标题不再拼组名 —— 组名改由组首那行小字统一交代，一张卡里说两遍太啰嗦。
      function renderCardEntry(entry){
        var isBusy = s.libraryBusy && String(s.libraryBusy).indexOf(entry.id)>=0;
        var isCurrent = s.currentLibraryId===entry.id;
        // 照原型：默认**不画描边**，只在 hover 时显一圈细边，选中用品牌紫。
        // 之前把 `border:1px solid var(--dsw-alias-border-l1)` 静态挂在每张卡上，暗色主题下
        // 那圈浅白描边在深底上格外扎眼 —— 用户看别人卡时是一排白框（"选中再离开会留白边"）。
        // hover 直接改 DOM 样式，不走 React state：鼠标每划过一张卡就重渲染整页 7 个章节太贵。
        var itemStyle = Object.assign({}, S.libraryItem, {
          display:"flex", alignItems:"center", gap:9, cursor:"pointer", padding:"8px",
          outline:"none",
          border:"1px solid " + (isCurrent ? "#7c5cff" : "transparent"),
          transition:"border-color .12s ease, background .12s ease"
        }, isCurrent ? {background:"color-mix(in srgb, #7c5cff 8%, var(--dsw-alias-bg-layer-2))"} : {});
        return h("div",{key:entry.id, style:itemStyle, title:String(entry.name||"") + (groupNameOf(entry) ? " · " + groupNameOf(entry) : ""),
          onMouseDown:stopFocusSteal,
          onMouseEnter:function(e){ if(!isCurrent && e && e.currentTarget && e.currentTarget.style){ e.currentTarget.style.borderColor = "var(--dsw-alias-border-l1)"; } },
          onMouseLeave:function(e){ if(!isCurrent && e && e.currentTarget && e.currentTarget.style){ e.currentTarget.style.borderColor = "transparent"; } },
          onClick:function(){ if(!isBusy) store.loadFromLibrary(entry.id); }},
          h("div",{style:S.libraryAvatar}, String(entry.name||"?").slice(0,1)),
          h("div",{style:{minWidth:0, flex:1}},
            h("div",{style:{fontSize:12, fontWeight:600, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, entry.name),
            h("div",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}},
              t("workshop.library.loreLine", {n:String(entry.loreCount)}))),
          isBusy ? h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)"}}, "…") : null);
      }
      /** 左栏「⋯」菜单里的一项。 */
      function menuItem(label, onClick, disabled){
        return h("button",{type:"button", disabled:!!disabled, onMouseDown:stopFocusSteal, onClick:onClick,
          style:{textAlign:"left", padding:"5px 8px", fontSize:12, background:"transparent", border:0, borderRadius:6, font:"inherit",
            color: disabled? "var(--dsw-alias-label-secondary)" : "var(--dsw-alias-label-primary)", cursor: disabled? "default":"pointer", opacity: disabled? .5:1}},
          label);
      }
      /**
       * 0.23.0：通用「输入一个名字」的小弹框（重命名 / 新建分组共用）。
       * 不用 window.prompt —— 内嵌 webview 会把它拦掉，用户看到的是「点了没反应」（0.8.1 的教训）。
       */
      function inputDialog(opts){
        var value = String(opts.value == null ? "" : opts.value);
        var canOk = !!value.trim();
        function submit(){ if(canOk) opts.onOk(value.trim()); }
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) opts.onClose(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":String(opts.title || ""), onKeyDown:function(ev){ trapModalKey(ev, opts.onClose); }},
          h("div",{style:{width:"min(380px, 92vw)", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, opts.title),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:opts.onClose}, t("action.closeX"))),
            h("input",{autoFocus:true, value:value, placeholder:opts.placeholder||"", "aria-label":String(opts.placeholder || opts.title || ""),
              style:{width:"100%", boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"7px 9px", fontSize:12},
              onChange:function(ev){ opts.onChange(ev.target.value); },
              onKeyDown:function(ev){ if(ev.key==="Enter") submit(); if(ev.key==="Escape") opts.onClose(); }}),
            h("div",{style:{display:"flex", gap:8, marginTop:14, justifyContent:"flex-end"}},
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-primary)", padding:"4px 12px"}), onMouseDown:stopFocusSteal, onClick:opts.onClose}, t("action.cancel")),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px"}), disabled:!canOk, onMouseDown:stopFocusSteal, onClick:submit}, t("action.done")))));
      }
      /** 过滤 + 排序后的库条目：平铺列表与折叠头像条共用（折叠时搜索框隐藏，但过滤结果仍然生效）。 */
      function libraryEntries(){
        var q = String(s.libraryQuery||"").trim().toLowerCase();
        var all = (s.library || []).slice();
        if(q){
          all = all.filter(function(e){
            var nameMatch = String(e.name||"").toLowerCase().indexOf(q)>=0;
            var tagMatch = Array.isArray(e.tags) && e.tags.some(function(x){ return String(x).toLowerCase().indexOf(q)>=0; });
            var loreMatch = String(e.loreCount||"").indexOf(q)>=0;
            return nameMatch || tagMatch || loreMatch;
          });
        }
        var order = {};
        (s.groups||[]).forEach(function(g, i){ order[String(g.id)] = i; });
        return all.sort(function(a, b){
          var oa = order[String(a.groupId||"")], ob = order[String(b.groupId||"")];
          oa = (oa === undefined) ? 999 : oa; ob = (ob === undefined) ? 999 : ob;
          return oa - ob || String(a.name||"").localeCompare(String(b.name||""));
        });
      }
      /**
       * 组首那行小字（0.23.1）：`组名 ———— 张数`，不可折叠、没有按钮，高度只有一行。
       * 0.22.0 把分组节标题整块删掉后，平铺列表看不出哪几张卡是一组（用户："卡分组关系没法直观体现"）。
       * 这里只补回最轻的一层：它是**视觉分隔**，不是折叠面板 —— 别再加折叠箭头与「打开关系」按钮。
       */
      function groupHead(name, count, hasBook){
        return h("div",{style:{display:"flex", alignItems:"center", gap:8, padding:"8px 2px 0"}},
          h("span",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)", whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis"}}, String(name)),
          hasBook ? h("span",{"aria-hidden":"true", style:{fontSize:10, color:"var(--cc-primary-ink)", flexShrink:0}}, "📖") : null,
          h("span",{style:{flex:1, height:1, background:"var(--dsw-alias-border-l1)"}}),
          h("span",{style:{fontSize:10, color:"var(--dsw-alias-label-secondary)", flexShrink:0}}, String(count)));
      }
      /**
       * 按分组分桶：组顺序 = `s.groups` 的顺序，未分组垫底；空组 / 搜索没命中直接跳过。
       * 库里没有分组时返回单桶（调用方据此走纯平铺 / 不画分隔线）。
       * 展开列表与折叠头像条都用它 —— 两处分组口径必须一致。
       */
      function groupBuckets(){
        var all = libraryEntries();
        var groups = s.groups || [];
        if(!groups.length) return [{ g:null, items:all }];
        var byGroup = {};
        all.forEach(function(e){ var gid = String(e.groupId||""); (byGroup[gid] = byGroup[gid] || []).push(e); });
        var buckets = [];
        groups.forEach(function(g){
          var items = byGroup[String(g.id)];
          if(items && items.length) buckets.push({ g:g, items:items });
        });
        var rest = byGroup[""];
        if(rest && rest.length) buckets.push({ g:null, items:rest });
        return buckets;
      }
      /**
       * 卡片列表（0.23.1）：按分组分节，组内卡片照常平铺。
       * - 库里根本没有分组 → 纯平铺（不为「未分组」也画一行标题）；
       * - 搜索时同样分节，标题上的张数是**命中数**；空组 / 没命中不占位置（空组在关系章节里管）。
       */
      function renderFlatList(){
        var all = libraryEntries();
        if(!all.length){
          var q0 = String(s.libraryQuery||"").trim();
          // 0.27.3：读不到角色库 ≠ 角色库是空的（通信失败时以前也显示「还没有已存角色」，
          // 用户会以为自己把卡删光了 —— 那句话必须只代表「真的空」。
          var emptyMsg = q0 ? t("workshop.library.noMatch") : (s.libraryLoaded ? t("workshop.library.empty") : t("workshop.library.unreachable"));
          return h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", textAlign:"center", padding:"24px 8px", whiteSpace:"pre-line"}}, emptyMsg);
        }
        if(!(s.groups||[]).length){
          return h("div",{style:{display:"flex", flexDirection:"column", gap:6}}, all.map(renderCardEntry));
        }
        var out = [];
        groupBuckets().forEach(function(b){
          out.push(h("div",{key:"gh:"+(b.g ? String(b.g.id) : "none")}, groupHead(b.g ? b.g.name : t("workshop.group.none"), b.items.length, b.g ? !!b.g.hasBook : false)));
          b.items.forEach(function(e){ out.push(renderCardEntry(e)); });
        });
        return h("div",{style:{display:"flex", flexDirection:"column", gap:6}}, out);
      }
      /**
       * 折叠态（照原型）：56px 条 = 顶部「»」展开按钮 + 一列头像方块，点头像 = 载入。
       * 不写竖排标题（40px 时那样会把「角色库」挤成竖排字，反而比展开态更吵）。
       * 组与组之间插一条 20px 短横线：56px 放不下组名，但「这条线以上是一组」仍看得出来。
       */
      function renderCollapsedLibrary(){
        var items = [];
        groupBuckets().forEach(function(b, bi){
          if(bi > 0) items.push(h("div",{key:"sep:"+bi, style:{width:20, height:1, flexShrink:0, margin:"1px 0", background:"var(--dsw-alias-border-l1)"}}));
          b.items.forEach(function(entry){
            var isCurrent = s.currentLibraryId===entry.id;
            var isBusy = s.libraryBusy && String(s.libraryBusy).indexOf(entry.id)>=0;
            items.push(h("div",{key:entry.id, title:String(entry.name||"") + (b.g ? " · " + b.g.name : ""),
              style:Object.assign({}, S.libraryAvatar, {boxShadow: isCurrent ? "0 0 0 2px #7c5cff" : "none", opacity: isBusy ? .5 : 1}),
              onClick:function(){ if(!isBusy) store.loadFromLibrary(entry.id); }},
              String(entry.name||"?").slice(0,1)));
          });
        });
        return h("div",{style:S.library},
          h("div",{style:{display:"flex", alignItems:"center", justifyContent:"center", padding:"10px 0", borderBottom:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", flexShrink:0}},
            h("button",{type:"button", title:t("workshop.library.expand"), "aria-label":t("workshop.library.expand"),
              style:{appearance:"none", boxSizing:"border-box", width:28, height:28, display:"flex", alignItems:"center", justifyContent:"center",
                padding:0, font:"inherit", fontSize:13, lineHeight:1, cursor:"pointer", borderRadius:8,
                background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)"},
              onMouseDown:stopFocusSteal,
              onClick:function(){ store.toggleLibraryCollapsed(); }}, "»")),
          h("div",{style:{flex:1, overflowY:"auto", padding:"8px 6px", display:"flex", flexDirection:"column", gap:6, alignItems:"center"}}, items));
      }

      function renderLibrary(){
        if(s.libraryCollapsed) return renderCollapsedLibrary();
        return h("div",{style:S.library},
          h("div",{style:S.libraryHead},
            h("div",{style:{display:"flex", alignItems:"center", gap:6}},
              h("strong",{style:{fontSize:13}}, t("workshop.library.title")),
              h("span",{style:S.badge}, String(s.library.length))),
            h("div",{style:{display:"flex", gap:6, alignItems:"center"}},
              // 0.39.0：分组管理入口（左栏头部、⋯ 菜单左边）。分组此前只有动作栏的「＋ 组」，
              // 改名 / 删除藏在关系章节底部，用户找不到；现在新建 / 重命名 / 删除都收进这一处弹层。
              // 图标按钮（📁 文件夹 = 分组）：250px 左栏在英文界面下放不下第三枚文字按钮，
              // 标题 + aria-label 给出完整说明（悬停可读）。
              h("button",{type:"button", title:t("workshop.group.manageTip"), "aria-label":t("workshop.group.manageTitle"),
                style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"1px 5px", fontSize:13, lineHeight:"20px", cursor:"pointer"}),
                onMouseDown:stopFocusSteal,
                onClick:function(){ setGaEdit(null); setGaNew(""); store.openGroupAdmin(); }}, "📁"),
              // ⋯ 菜单：0.23.0 起只留「导入」。重命名 / 新建分组搬到动作栏并改成弹框，
              // 「另存为新」整条删除（与「保存当前」共用同一个端点，入口留着只会让两条路径行为分叉）。
              h("details",{style:{position:"relative"}},
                h("summary",{title:t("workshop.library.actions"), "aria-label":t("workshop.library.actions"), style:{listStyle:"none", cursor:"pointer", padding:"2px 7px", fontSize:14, lineHeight:"20px", color:"var(--dsw-alias-label-secondary)", borderRadius:6, border:"1px solid var(--dsw-alias-border-l1)", outline:"none"}}, "⋯"),
                h("div",{style:{position:"absolute", right:0, top:"calc(100% + 6px)", zIndex:5, minWidth:150, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:6, boxShadow:"var(--dsw-shadow-lv3, 0 8px 24px rgba(0,0,0,.25))", display:"flex", flexDirection:"column", gap:2}},
                  menuItem(t("workshop.library.import"), function(){ store.importAny(); }, s.libraryBusy==="import"))),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)", background:"transparent", color:"var(--dsw-alias-label-secondary)", borderRadius:8, padding:"4px 6px", fontSize:11, cursor:"pointer"}), onClick:function(){ store.toggleLibraryCollapsed(); }, title:t("workshop.library.collapse"), "aria-label":t("workshop.library.collapse")}, "«"))),
          h("div",{style:{padding:"8px", borderBottom:"1px solid var(--dsw-alias-border-l1)"}},
            h("input",{placeholder:t("workshop.library.searchPlaceholder"), "aria-label":t("workshop.library.searchPlaceholder"), style:{width:"100%", boxSizing:"border-box", maxWidth:"100%", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"8px 10px", fontSize:12, boxShadow:"var(--cc-pressed-sm)"}, value:s.libraryQuery, onChange:function(e){ store.setLibraryQuery(e.target.value); }})),
          h("div",{style:S.libraryList}, renderFlatList()),
          (function(){
            var ds = s.deletedSnapshots || [];
            if(!ds.length) return null;
            return h("div",{"data-cc-deleted-list":"1", style:{padding:"8px", borderTop:"1px solid var(--dsw-alias-border-l1)", flexShrink:0}},
              h("div",{style:{fontSize:11, fontWeight:600, color:"var(--dsw-alias-label-secondary)", marginBottom:4}}, t("workshop.library.deletedTitle")+" ("+ds.length+")"),
              ds.slice(0,5).map(function(sn){
                return h("div",{key:String(sn.snapshotId||""), style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:6, padding:"2px 0"}},
                  h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}, title:String(sn.name||"")}, String(sn.name||"?")+" · "+String(sn.entries||0)),
                  h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"2px 6px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), disabled:!!s.libraryBusy, "data-cc-restore":String(sn.snapshotId||""), onClick:function(){ store.restoreDeleted(sn.snapshotId); }}, t("workshop.library.restoreDeleted")));
              }));
          })());
      }
      /**
       * 0.39.0：分组管理弹层。入口在左栏头部「分组」。
       * 列表带每组的卡数 / 共享书条数；每行可以重命名或删除，顶部可以直接新建。
       * 删除走 store.deleteGroup（保留 confirmDestructive 口径：拿不到确认框一律中止，绝不静默删）。
       */
      // [S7.10] 分组管理弹层 —— groupAdminDialog（新建 / 重命名 / 删除）
      function groupAdminDialog(){
        var groups = s.groups || [];
        var anyBusy = !!s.relBusy;
        function closeDialog(){ setGaEdit(null); setGaNew(""); store.closeGroupAdmin(); }
        function submitNew(){
          var name = String(gaNew||"").trim();
          if(!name || anyBusy) return;
          Promise.resolve(store.createGroup(name)).then(function(ok){ if(ok) setGaNew(""); });
        }
        function submitRename(){
          if(!gaEdit || anyBusy) return;
          var name = String(gaEdit.name||"").trim();
          if(!name) return;
          Promise.resolve(store.renameGroup(gaEdit.id, name)).then(function(ok){ if(ok) setGaEdit(null); });
        }
        var rowBtn = {font:"inherit", fontSize:11, padding:"2px 8px", borderRadius:8, background:"transparent", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-primary)", cursor:anyBusy? "default":"pointer", opacity:anyBusy? .5:1, flexShrink:0};
        var rowStyle = {display:"flex", alignItems:"center", gap:8, padding:"8px 10px", borderRadius:10, border:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)"};
        var inputStyle = {flex:1, minWidth:0, boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--cc-primary)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"5px 8px", fontSize:12};
        return h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) closeDialog(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.group.manageTitle"), onKeyDown:function(ev){ trapModalKey(ev, closeDialog); }},
          h("div",{style:{width:"min(460px, 92vw)", maxHeight:"82vh", display:"flex", flexDirection:"column", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.group.manageTitle")),
              h("button",{type:"button", style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onMouseDown:stopFocusSteal, onClick:closeDialog}, t("action.closeX"))),
            h("div",{style:{display:"flex", gap:8, marginBottom:12}},
              h("input",{value:gaNew, placeholder:t("workshop.group.adminNewPlaceholder"), autoFocus:true, "aria-label":t("workshop.group.adminNewPlaceholder"),
                style:{flex:1, minWidth:0, boxSizing:"border-box", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, color:"var(--dsw-alias-label-primary)", padding:"6px 9px", fontSize:12},
                onChange:function(ev){ setGaNew(ev.target.value); },
                onKeyDown:function(ev){ if(ev.key==="Enter") submitNew(); if(ev.key==="Escape") closeDialog(); }}),
              h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"4px 14px", flexShrink:0}), disabled:!String(gaNew||"").trim() || anyBusy, onMouseDown:stopFocusSteal, onClick:submitNew}, t("workshop.group.adminCreate"))),
            h("div",{style:{flex:1, overflowY:"auto", display:"flex", flexDirection:"column", gap:6}},
              groups.length ? groups.map(function(g){
                var gid = String(g.id);
                var editing = !!(gaEdit && String(gaEdit.id) === gid);
                if(editing){
                  return h("div",{key:gid, style:rowStyle},
                    h("input",{value:String(gaEdit.name||""), autoFocus:true, "aria-label":t("workshop.group.adminRename"),
                      style:inputStyle,
                      onChange:function(ev){ setGaEdit({id:gid, name:ev.target.value}); },
                      onKeyDown:function(ev){ if(ev.key==="Enter") submitRename(); if(ev.key==="Escape") setGaEdit(null); }}),
                    h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"3px 10px", fontSize:11, flexShrink:0}), disabled:!String(gaEdit.name||"").trim() || anyBusy, onMouseDown:stopFocusSteal, onClick:submitRename}, t("workshop.group.adminSave")),
                    h("button",{type:"button", style:rowBtn, disabled:anyBusy, onMouseDown:stopFocusSteal, onClick:function(){ setGaEdit(null); }}, t("workshop.group.adminCancel")));
                }
                var meta = t("workshop.group.adminMeta", {n: String((g.memberCount!=null ? g.memberCount : 0))})
                  + (g.hasBook ? " · " + t("workshop.group.adminBook", {n: String(g.bookEntries||0)}) : "");
                var isCur = String(s.currentGroupId||"") === gid;
                return h("div",{key:gid, style:Object.assign({}, rowStyle, {border:"1px solid " + (isCur ? "var(--cc-primary)" : "var(--dsw-alias-border-l1)")})},
                  h("div",{style:{flex:1, minWidth:0}},
                    h("div",{style:{fontSize:12, fontWeight:600, color:isCur? "var(--cc-primary-ink)":"var(--dsw-alias-label-primary)", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, String(g.name||"")),
                    h("div",{style:{fontSize:10.5, marginTop:2, color:"var(--dsw-alias-label-secondary)"}}, meta)),
                  h("button",{type:"button", title:t("workshop.group.adminRenameTip"), style:rowBtn, disabled:anyBusy, onMouseDown:stopFocusSteal,
                    onClick:function(){ setGaEdit({id:gid, name:String(g.name||"")}); }}, t("workshop.group.adminRename")),
                  h("button",{type:"button", title:t("workshop.group.adminDeleteTip"), style:Object.assign({}, rowBtn, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:anyBusy, onMouseDown:stopFocusSteal,
                    onClick:function(){ store.deleteGroup(gid); }}, t("common.delete")));
              }) : h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", padding:"12px 4px", textAlign:"center", lineHeight:1.6}}, t("workshop.group.adminEmpty"))),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:12, lineHeight:1.6}}, t("workshop.group.adminHint")),
            s.groupAdminMsg ? h("div",{style:{fontSize:11.5, color:"var(--dsw-alias-label-primary)", marginTop:8, lineHeight:1.6}}, s.groupAdminMsg) : null));
      }
      return h("div",{style:S.overlay, className:"cc-scope", "data-cc-theme": s.theme,
        onClick:function(e){ if(e.target===e.currentTarget) store.setPanel(false); },
        // 鼠标一操作就收起键盘焦点环：否则「键盘 Tab 聚焦 A → 鼠标点顶部胶囊切步」时，
        // A 的光环会一直挂在那儿，看起来又是一个「选中」。这里只清我们自己的环，不抢焦点
        // （输入框/文本域照常能点进去）。
        onMouseDown:function(){ if(focusKey) setFocusKey(null); }},
        h("div",{style:S.workshop, role:"dialog", "aria-modal":"true", "aria-label":t("panel.title"), ref:panelElRef, tabIndex:-1},
          h("div",{style:S.head},
            h("div",{style:{display:"flex", gap:12, alignItems:"center", flexWrap:"wrap"}},
              h("strong",null, "🎭 "+t("panel.title")),
              h("span",{style:S.badge}, t("panel.badge") + ((s.buildInfo && s.buildInfo.build) ? " · v" + s.buildInfo.build : "")),
              (s.buildInfo && s.buildInfo.needsReload) ? h("span",{style:{fontSize:11, color:"var(--cc-warn-ink)"}, "data-cc-stale-build":"1"}, t("build.stale").replace("{disk}", String(s.buildInfo.diskVersion || "?")).replace("{build}", String(s.buildInfo.build || "?"))) : null,
            ),
            // 工具条右侧只留关闭：这里原本还有一枚「⬇ 导出 JSON」（与导出页里的「⬇ JSON」重复，0.4.1 归一）。
            // 关闭做成 ✕ 图标按钮：不再占「收起」两个字的宽度，悬停给红底 —— 红色是「离开 / 收起」的通用暗示，
            // 平时保持低调的描边样式。hover 用局部 state（内联样式没有伪类），鼠标按下仍不抢焦点（同步骤项）。
            h("div",{style:{display:"flex", alignItems:"center", gap:8, flex:"none"}},
              h("button",{type:"button", title:t(s.theme==="dark"?"theme.toLight":"theme.toDark"), "aria-label":t(s.theme==="dark"?"theme.toLight":"theme.toDark"),
                style:{appearance:"none", border:"1px solid var(--dsw-alias-border-l1)", background:"var(--dsw-alias-bg-layer-2)", color:"var(--dsw-alias-label-primary)", borderRadius:999, height:30, padding:"0 11px", fontSize:11.5, fontWeight:700, cursor:"pointer", boxShadow:"var(--cc-flat, none)", fontFamily:"inherit"},
                onMouseDown:stopFocusSteal, onClick:function(){ store.toggleTheme(); }}, t(s.theme==="dark"?"theme.lightShort":"theme.darkShort")),
              h("button",{type:"button", title:t("action.close"), "aria-label":t("action.close"),
                style:{ appearance:"none", boxSizing:"border-box", width:30, height:30, display:"flex", alignItems:"center", justifyContent:"center",
                  padding:0, font:"inherit", fontSize:15, lineHeight:1, cursor:"pointer", borderRadius:8,
                  background: hoverKey==="close"? "#e05555" : "transparent",
                  border:"1px solid "+(hoverKey==="close"? "#e05555" : "var(--dsw-alias-border-l1)"),
                  color: hoverKey==="close"? "#fff" : "var(--dsw-alias-label-primary)",
                  transition:"background .12s ease, border-color .12s ease, color .12s ease" },
                onMouseDown:stopFocusSteal,
                onMouseEnter:function(){ setHoverKey("close"); },
                onMouseLeave:function(){ setHoverKey(null); },
                onClick:function(){ store.setPanel(false); }}, "✕")
            )
          ),
          (function(){
            var st = s.draftStatus;
            // 0.27.3：客户端 ↔ 宿主失联（端点不存在 / 认证失效 / 网络异常）时，界面上的角色库、草稿、
            // 删除与保存全都只是本地内存态。这条必须排在最前面 —— 它一出现，下面所有提示都不可信。
            if(s.rpcError){
              var rp = s.rpcError;
              var detail = String(rp.code || (rp.status ? ("HTTP " + rp.status) : "transport"));
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(224,85,85,.14)", border:"1px solid rgba(224,85,85,.6)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("host.bar.failed",{ep:String(rp.endpoint||"?"), code:detail})),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), onMouseDown:stopFocusSteal, onClick:function(){ store.retryHost(); }}, t("host.retry"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("host.bar.failedHint")));
            }
            // 0.27.3：草稿有内容、但角色库里一张卡都没有、也没有「已载入」的来源 —— 这是一份孤儿草稿。
            // 删除角色库里的卡不会删它（它不属于任何卡），用户就会觉得「最后一张删不干净」；这里给出口。
            if(!s.preview && s.libraryLoaded && (s.library||[]).length===0 && !s.currentLibraryId && draftHasContent(s.draft)){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(124,92,255,.10)", border:"1px solid rgba(124,92,255,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("host.bar.orphan")),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), disabled:readOnly, onMouseDown:stopFocusSteal,
                    onClick:function(){ if(!readOnly && confirmClear(t)) store.clearDraft(); }}, t("host.orphanClear"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("host.bar.orphanHint")));
            }
            // —— 0.11.0 草稿锁横幅（预览优先显示）——
            // 预览：用户在看「假如载入会变成什么」。它必须在最前面说清楚，否则用户会以为工坊里就是这张卡。
            if(s.preview){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
                  h("span",null, t("lock.bar.preview",{name:String(s.preview.name||t("workshop.library.unnamed"))})),
                  h("button",{type:"button", style:Object.assign({}, S.btn, {padding:"2px 10px", fontSize:11}), onMouseDown:stopFocusSteal, onClick:function(){ store.exitPreview(); }}, t("lock.preview.exit"))),
                h("div",{style:{fontSize:11, marginTop:4, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("lock.bar.previewHint")));
            }
            // 锁 active：工坊只读。分钟数用宿主算好的 ageSec 换算 —— 客户端不重算时间，免得与宿主时钟打架。
            var lk = s.lock;
            if(s.draftLock && lk && lk.owner==="llm"){
              var mins = Math.max(1, Math.round((Number(lk.ageSec)||0)/60));
              if(lk.stale){
                // 超时 = 自动解锁（安全阀）：只提示，不置只读 —— LLM 再写会自动重新上锁。
                return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(127,127,127,.10)", border:"1px solid var(--dsw-alias-border-l1)", color:"var(--dsw-alias-label-secondary)", flex:"none"}},
                  t("lock.bar.stale",{n:String(mins)}));
              }
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",null, t("lock.bar.active",{name:(String(lk.cardName||"").trim()||t("workshop.library.unnamed")), n:String(mins)})),
                h("div",{style:{fontSize:11, marginTop:2, lineHeight:1.6, color:"var(--dsw-alias-label-secondary)"}}, t("lock.bar.activeHint")));
            }
            // 草稿槽不一致 / 发现别的槽有内容时的提示（issue #5）：把「不一致」变成看得见的东西，
            // 并给一个真的能把内容捞回来的按钮 —— 用户看到空壳时的第一反应是「草稿丢了」。
            if(s.slotWarn){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(232,120,120,.12)", border:"1px solid rgba(232,120,120,.5)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                t("workshop.slot.mismatch",{got:String(s.slotWarn.got||""), want:String(s.slotWarn.requested||"")}));
            }
            if(s.alternateSlots && s.alternateSlots.length){
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}},
                h("div",null, t("workshop.slot.recover",{name:String(s.alternateSlots[0].name||"—"), n:String(s.alternateSlots[0].entries||0), key:String(s.alternateSlots[0].key||"")})),
                h("div",{style:{marginTop:8, display:"flex", gap:8, flexWrap:"wrap"}},
                  s.alternateSlots.map(function(slot){
                    return h("button",{key:String(slot.key), style:Object.assign({}, S.btn, {padding:"4px 10px", fontSize:11}),
                      disabled: readOnly || s.busy==="migrate",
                      onClick:function(){ store.migrateSlot(String(slot.key)); }},
                      t("workshop.slot.migrateOne",{key:String(slot.key), n:String(slot.entries||0)}));
                  })
                ));
            }
            if(!st) return null;
            if(st.isNew) return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(255,170,60,.10)", border:"1px solid rgba(255,170,60,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}}, t("workshop.draft.fresh"));
            if(st.recovered){
              var msg = String(t("workshop.draft.recovered")||"");
              msg = msg.split("{date}").join(String(st.creation_date==null?"—":st.creation_date));
              return h("div",{style:{margin:"10px 16px 0", padding:"8px 12px", borderRadius:10, fontSize:12, lineHeight:1.5, background:"rgba(96,165,250,.10)", border:"1px solid rgba(96,165,250,.45)", color:"var(--dsw-alias-label-primary)", flex:"none"}}, msg);
            }
            return null;
          })(),
          h("div",{style:S.anchorbar, role:"navigation", "aria-label":t("workshop.aria.sections")},
            (function(){
              var prog = draftProgress(s);
              var byCur = {};
              prog.forEach(function(p){ byCur[p.cur] = p; });
              var curGid = String(s.currentGroupId||"");
              var curGroup = null;
              for(var i=0;i<s.groups.length;i++){ if(String(s.groups[i].id)===curGid) curGroup = s.groups[i]; }
              var relProg = (s.relations && s.relations.group)
                ? { state: (((s.relations.group.edges||[]).length)? "ok":"partial"), note: "" }
                : { state: "missing", note: "" };
              var bookProg = (curGroup && curGroup.hasBook)
                ? { state: (curGroup.bookEntries? "ok":"partial"), note: "" }
                : { state: "missing", note: "" };
              return [
                tabBtn(5, t("step.overview"), null),
                tabBtn(1, t("step.char"), byCur[1]),
                tabBtn(0, t("step.world"), byCur[0]),
                tabBtn(2, t("step.lore"), byCur[2]),
                tabBtn(6, t("step.greetings"), byCur[6]),
                tabBtn(4, t("step.rel"), relProg),
                tabBtn(7, t("step.book"), bookProg)
              ];
            })(),
          ),
          h("div",{style:bodyStyle},
            renderLibrary(),
            h("div",{id:"cc-scroller", style:S.main},
              SECTION_ORDER.map(function(c){ return sectionWrap(c, secs[c]); }),
              selQuote ? quoteBubble() : null,
              // 三块阅读辅助收到主区底部、默认收起：它们原来占着右侧 360px 一整栏，把阅读区压得很窄
              foldPanel("preview", t("workshop.preview.title"),
                h("span",{style:{display:"flex", gap:6, alignItems:"center", flexShrink:0}},
                  h("span",{style:S.badge}, t("common.spec")),
                  h("span",{style:Object.assign({}, S.badge, s.valid.valid? {color:"var(--cc-ok-ink)", borderColor:"var(--dsw-alias-state-success-primary)"}:{color:"var(--cc-danger-ink)", borderColor:"var(--dsw-alias-state-error-primary)"})}, s.valid.valid? t("common.passed"):t("common.failed"))),
                function(){ return h("pre",{style:{whiteSpace:"pre-wrap", wordBreak:"break-all", background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:10, padding:12, maxHeight:420, overflow:"auto", margin:0, fontSize:11, lineHeight:1.6}}, JSON.stringify(s.draft, null, 2)); }),
              foldPanel("cbs", t("workshop.preview.cbsTitle"), null,
                function(){ return h("div",null,
                  h("div",{style:{display:"flex", flexWrap:"wrap", gap:6}}, ["{{char}}","{{user}}","{{random:A,B}}","{{roll:d6}}",t("workshop.preview.cbsComment")].map(function(c){ return h("span",{key:c, style:S.chip}, c); })),
                  h("div",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:12, marginTop:8}}, t("workshop.preview.cbsHint"))); }),
            ),
          ),
          h("footer",{style:S.actionbar, "aria-label": t("workshop.footer.aria")},
            h("div",{role:"status", "aria-live":"polite", style:{display:"flex", alignItems:"center", gap:8, minWidth:0, maxWidth:"100%", marginRight:"auto", fontSize:11.5, fontWeight:600, color:"var(--cc-text-2)"}},
              h("span",{style:S.statusDot, "aria-hidden":"true"}),
              h("span",{style:{overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}, s.lastMsg || t("workshop.footer.ready"))),
            h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap"}},
              h("button",{type:"button", title:t("action.refreshDraftHint"), "aria-label":t("action.refreshDraft"), style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), onMouseDown:stopFocusSteal, onClick:function(){ store.refreshDraft(); }}, s.busy==="refreshDraft"? t("action.refreshing") : t("action.refreshDraft")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), onMouseDown:stopFocusSteal, onClick:function(){ store.validate(); }}, s.busy==="validate"? t("action.validating") : t("action.validate")),
              h("button",{type:"button", style:S.btn, onMouseDown:stopFocusSteal, onClick:function(){ openExportPanel(); }}, t("step.export")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-hairline)"}), disabled:!s.currentLibraryId || !!s.libraryBusy || previewing, onMouseDown:stopFocusSteal, onClick:function(){ var ce = currentLibraryEntry(); if(ce) setRenameDraft(String(ce.name||"")); }}, t("workshop.library.rename")),
              (function(){
                var ce = currentLibraryEntry();
                var dis = !s.currentLibraryId || !!s.libraryBusy;
                return h("select",{disabled:dis, value: ce ? String(ce.groupId||"") : "", title:t("workshop.group.assign"), "aria-label":t("workshop.group.assign"),
                  style:{background:"var(--cc-surface-lo)", border:"1px solid var(--cc-hairline)", borderRadius:10, color: ce && ce.groupId ? "var(--cc-primary-ink)" : "var(--cc-text-2)", fontSize:11.5, padding:"6px 8px", maxWidth:130, minHeight:36, fontFamily:"inherit"},
                  onChange:function(ev){ if(s.currentLibraryId) store.assignGroup(s.currentLibraryId, ev.target.value||null); }},
                  h("option",{value:""}, t("workshop.group.none")),
                  (s.groups||[]).map(function(g){ return h("option",{key:g.id, value:g.id}, g.name); }));
              })(),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:!s.currentLibraryId || !!s.libraryBusy, onMouseDown:stopFocusSteal, onClick:function(){ if(s.currentLibraryId) store.deleteFromLibrary(s.currentLibraryId); }}, t("common.delete")),
              h("button",{type:"button", style:Object.assign({}, S.btn, S.btnGhost, {border:"1px solid var(--cc-danger-soft)", color:"var(--cc-danger-ink)"}), disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ if(!readOnly && confirmClear(t)) store.clearDraft(); }}, t("action.clear")),
              h("button",{type:"button", style:S.actionPrimary, disabled:readOnly, onMouseDown:stopFocusSteal, onClick:function(){ store.saveCurrentToLibrary(); }}, t("workshop.library.save")),
            )
          )
        ),
        s.editingWorld ? h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) store.setEditingWorld(null); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.edit.title",{title:({timeline:t("workshop.world.timeline"), factions:t("workshop.world.factions"), geo:t("workshop.world.geo"), power:t("workshop.world.power"), daily:t("workshop.world.daily")}[s.editingWorld] || s.editingWorld)}), onKeyDown:function(ev){ trapModalKey(ev, function(){ store.setEditingWorld(null); }); }},
          h("div",{style:{width:"min(720px, 92vw)", maxHeight:"82vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
            h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
              h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.edit.title",{title:({timeline:t("workshop.world.timeline"), factions:t("workshop.world.factions"), geo:t("workshop.world.geo"), power:t("workshop.world.power"), daily:t("workshop.world.daily")}[s.editingWorld] || s.editingWorld)})),
              h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onClick:function(){ store.setEditingWorld(null); }}, t("action.closeX"))
            ),
            h("textarea",{style:Object.assign({}, S.textarea, {minHeight:320, flex:1, maxHeight:"60vh"}), value: s.world[s.editingWorld]||"", readOnly: readOnly, onChange:function(e){ store.setWorldPatch(s.editingWorld, e.target.value); }, autoFocus:true, placeholder:t("workshop.world.placeholder"), "aria-label":t("workshop.world.placeholder")}),
            h("div",{style:{display:"flex", gap:8, marginTop:12, justifyContent:"space-between", alignItems:"center"}},
              h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.world.charsHint",{n:String((s.world[s.editingWorld]||"").length)})),
              h("div",{style:{display:"flex", gap:8}},
                h("button",{style:S.btn, onClick:function(){ store.setEditingWorld(null); }}, t("action.done")),
                h("button",{style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.cancelEditingWorld(); }}, t("action.cancel"))
              )
            )
          )
        ) : null,
            s.editingText ? h("div",{style:Object.assign({}, S.overlay, {background:"var(--cc-scrim)", zIndex:40}), onClick:function(e){ if(e.target===e.currentTarget) store.clearEditingText(); }, "data-cc-submodal":"1", role:"dialog", "aria-modal":"true", "aria-label":t("workshop.edit.title",{title:(s.editingText.title||t("workshop.edit.fallbackTitle"))}), onKeyDown:function(ev){ trapModalKey(ev, function(){ store.clearEditingText(); }); }},
              h("div",{style:{width:"min(720px, 92vw)", maxHeight:"82vh", background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:16, padding:"16px", display:"flex", flexDirection:"column", boxShadow:"var(--dsw-shadow-lv3)"}},
                h("div",{style:{display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12}},
                  h("strong",{style:{fontSize:14, color:"var(--dsw-alias-label-primary)"}}, t("workshop.edit.title",{title:(s.editingText.title||t("workshop.edit.fallbackTitle"))})),
                  h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 10px"}), onClick:function(){ store.clearEditingText(); }}, t("action.closeX"))
                ),
                h("textarea",{style:Object.assign({}, S.textarea, {minHeight:320, flex:1, maxHeight:"60vh"}), value: s.editingText.value||"", readOnly: readOnly, onChange:function(e){ store.updateEditingText(e.target.value); }, autoFocus:true, placeholder:t("workshop.edit.placeholder"), "aria-label":t("workshop.edit.placeholder")}),
                h("div",{style:{display:"flex", gap:8, marginTop:12, justifyContent:"space-between", alignItems:"center"}},
                  h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("workshop.edit.charsSync",{n:String((s.editingText.value||"").length)})),
                  h("div",{style:{display:"flex", gap:8}},
                    h("button",{style:S.btn, onClick:function(){ store.clearEditingText(); }}, t("action.done")),
                    h("button",{style:Object.assign({}, S.btnGhost, {border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.cancelEditingText(); }}, t("action.cancel"))
                  )
                )
              )
            ) : null,
        s.groupAdminOpen ? groupAdminDialog() : null,
        s.exportOpen ? exportDialog() : null,
        modelFixOpen ? modelFixDialog() : null,
        // 0.23.0：动作栏「重命名」的输入弹框（空名字时「完成」禁用）。新建分组的弹框 0.39.1 已删，
        // 改由 groupAdminDialog 里的行内输入承担。
        renameDraft !== null ? inputDialog({
          title: t("workshop.library.renameTitle"),
          placeholder: t("store.promptRename"),
          value: renameDraft,
          onChange: setRenameDraft,
          onOk: function(name){ store.renameCurrentInLibrary(name); setRenameDraft(null); },
          onClose: function(){ setRenameDraft(null); }
        }) : null
      );
    }

    // ══════════════════════════════════════════════════════════════════
    // [S8] SettingsView —— 插件详情页设置面板
    // ══════════════════════════════════════════════════════════════════

    function SettingsView(props){
      var t=props.t || function(k){ return zh[k]||en[k]||k; };
      var store=props.store;
      // subscribe store (language follows global locale via locale:NS + t, no manual switch)
      // 0.12.4：统一走 useStoreSnapshot（useSyncExternalStore 优先）—— 手写 useState + 订阅
      // 会在「订阅建立前的 emit」上丢更新（见 useStoreSnapshot 注释）。
      var snap = useStoreSnapshot(store);
      function tr(key, vars){
        var s=t(key);
        if(vars && typeof vars==="object"){ for(var k in vars){ s=s.split("{"+k+"}").join(String(vars[k])); } }
        return s;
      }
      var libCount = snap && Array.isArray(snap.library) ? snap.library.length : null;
      var pollEnabled = snap ? !!snap.pollEnabled : true;
      var autoValidate = snap ? !!snap.autoValidate : true;
      var autoSaveOnImport = snap ? !!snap.autoSaveOnImport : false;
      var draftLock = snap ? snap.draftLock!==false : true;
      // 0.28.0：诊断日志（等级 / 目录 / 导出）。日志落盘在宿主，客户端只负责上报与触发导出。
      var logLevel = snap && snap.logLevel ? String(snap.logLevel) : "info";
      var logInfo = snap ? snap.logInfo : null;
      var buildInfo = snap ? snap.buildInfo : null;
      // 进设置页时顺手拉一次日志目录/大小与 build 信息（失败静默：拿不到就显示「—」）。
      React.useEffect(function(){
        try{ if(store && store.refreshLogInfo) store.refreshLogInfo(); if(store && store.refreshBuildInfo) store.refreshBuildInfo(true); }catch(e){}
      }, []);
      function ToggleRow(label, desc, value, setter){
        return h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", padding:"8px 0", borderTop:"1px solid var(--dsw-alias-border-l1)", gap:12}},
          h("div",{style:{flex:1, minWidth:0}},
            h("div",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, label),
            h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2, lineHeight:1.4}}, desc)
          ),
          h("button",{onClick:function(){ setter(!value); }, style:{flex:"none", width:44, height:24, borderRadius:999, border:"1px solid "+(value?"#7c5cff":"var(--dsw-alias-border-l1)"), background: value?"#7c5cff":"var(--dsw-alias-bg-layer-2)", position:"relative", cursor:"pointer", transition:"all .15s"}},
            h("span",{style:{position:"absolute", top:2, left: value?22:2, width:18, height:18, borderRadius:999, background:"#fff", boxShadow:"0 1px 3px rgba(0,0,0,.2)", transition:"left .15s"}})
          )
        );
      }
      return h("div",{style:{padding:"16px 20px", maxWidth:720}},
        h("h2",{style:{margin:"0 0 8px", fontSize:18}}, "🎭 "+t("settings.title")),
        h("div",{style:{color:"var(--dsw-alias-label-secondary)", fontSize:13, lineHeight:1.6}}, t("settings.desc")),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.status.title")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-primary)"}}, t("settings.status.count"), libCount===null ? "—" : String(libCount)+t("settings.status.suffix"), libCount!==null ? h("span",{style:{color:"var(--dsw-alias-label-secondary)", marginLeft:8}}, t("settings.status.path")) : null),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:8}}, t("settings.status.hint")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:6}}, t("settings.status.spec"), h("a",{href:"https://github.com/kwaroran/character-card-spec-v3/blob/main/SPEC_V3.md", target:"_blank", style:{color:"#7c5cff"}}, "CCv3 SPEC")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", marginTop:6}}, t("settings.status.impExp")),
          store && store.refreshLibrary ? h("button",{style:Object.assign({}, S.btn, {marginTop:10, padding:"6px 10px", fontSize:12}), onClick:function(){ store.refreshLibrary(); }}, t("settings.status.refresh")) : null
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.behavior.title")),
          (function(){
            var interval = snap ? (Number(snap.pollInterval)||0) : 4;
            return h("div",{style:{display:"flex", flexDirection:"column", padding:"8px 0", borderTop:"1px solid var(--dsw-alias-border-l1)", gap:8}},
              h("div",{style:{display:"flex", alignItems:"center", justifyContent:"space-between", gap:12}},
                h("div",{style:{flex:1, minWidth:0}},
                  h("div",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t("settings.behavior.pollTitle")),
                  h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:2, lineHeight:1.4}}, interval===0 ? t("hint.pollOff") : tr("hint.pollOn",{n:interval}))
                ),
                h("button",{onClick:function(){ store.setPollEnabled(!pollEnabled); }, style:{flex:"none", width:44, height:24, borderRadius:999, border:"1px solid "+(pollEnabled?"#7c5cff":"var(--dsw-alias-border-l1)"), background: pollEnabled?"#7c5cff":"var(--dsw-alias-bg-layer-2)", position:"relative", cursor:"pointer", transition:"all .15s"}},
                  h("span",{style:{position:"absolute", top:2, left: pollEnabled?22:2, width:18, height:18, borderRadius:999, background:"#fff", boxShadow:"0 1px 3px rgba(0,0,0,.2)", transition:"left .15s"}})
                )
              ),
              pollEnabled ? h("div",{style:{display:"flex", alignItems:"center", gap:8}},
                h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.behavior.interval")),
                h("input",{type:"range", min:1, max:30, step:1, value:String(interval), style:{flex:1}, onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("input",{type:"number", min:1, max:30, step:1, value:String(interval), style:{width:56, background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:6, padding:"4px 6px", fontSize:12, color:"var(--dsw-alias-label-primary)"}, onChange:function(e){ store.setPollInterval(e.target.value); }}),
                h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.behavior.seconds")),
                h("button",{style:Object.assign({}, S.btnGhost, {padding:"4px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.setPollInterval(4); }}, t("settings.behavior.reset"))
              ) : null
            );
          })(),
          ToggleRow(t("settings.behavior.autoValidate"), t("settings.behavior.autoValidateDesc"), autoValidate, function(v){ store.setAutoValidate(v); }),
          ToggleRow(t("settings.behavior.autoSave"), t("settings.behavior.autoSaveDesc"), autoSaveOnImport, function(v){ store.setAutoSaveOnImport(v); }),
          // 0.11.0：默认开。关掉 = 客户端所有写 RPC 带 force:true、锁不再置只读 —— 完全旧行为。
          ToggleRow(t("settings.behavior.draftLock"), t("settings.behavior.draftLockDesc"), draftLock, function(v){ store.setDraftLock(v); }),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:8}}, t("settings.behavior.storageHint"))
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, "🩺 "+t("settings.log.title")),
          h("div",{style:{display:"flex", alignItems:"center", gap:8, flexWrap:"wrap", padding:"6px 0", borderTop:"1px solid var(--dsw-alias-border-l1)"}},
            h("span",{style:{fontSize:12, fontWeight:600, color:"var(--dsw-alias-label-primary)"}}, t("settings.log.level")),
            h("select",{value:logLevel, onChange:function(e){ store.setLogLevel(e.target.value); },
              style:{background:"var(--dsw-alias-bg-base)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:8, padding:"4px 8px", fontSize:12, color:"var(--dsw-alias-label-primary)"}},
              ["off","error","warn","info","debug"].map(function(lv){
                return h("option",{key:lv, value:lv}, t("settings.log.level."+lv));
              }))),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:6, lineHeight:1.6}}, t("settings.log.levelDesc")),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:8, display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}},
            h("span",null, t("settings.log.dir")+": "+(logInfo && logInfo.dir ? String(logInfo.dir) : "—")),
            h("span",null, "·"),
            h("span",null, tr("settings.log.size", { n: logInfo && typeof logInfo.bytes==="number" ? logInfo.bytes : 0 })),
            store && store.refreshLogInfo ? h("button",{style:Object.assign({}, S.btnGhost, {padding:"2px 8px", fontSize:11, border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.refreshLogInfo(); }}, t("settings.log.refresh")) : null
          ),
          h("div",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)", marginTop:8, lineHeight:1.6}},
            "🔖 "+t("settings.log.buildInfo")+": "+(buildInfo && buildInfo.build ? "v"+buildInfo.build : "—")
              +(buildInfo && buildInfo.diskVersion ? " · "+t("diag.diskVersion")+" v"+buildInfo.diskVersion : "")),
          (buildInfo && buildInfo.needsReload) ? h("div",{style:{fontSize:11, color:"var(--cc-warn-ink)", marginTop:4, lineHeight:1.6}}, t("build.stale").replace("{disk}", String(buildInfo.diskVersion || "?")).replace("{build}", String(buildInfo.build || "?"))) : null,
          h("div",{style:{marginTop:10, display:"flex", gap:8, alignItems:"center", flexWrap:"wrap"}},
            store && store.copyDiagnostics ? h("button",{style:Object.assign({}, S.btnGhost, {padding:"6px 10px", fontSize:12, border:"1px solid var(--dsw-alias-border-l1)"}), onClick:function(){ store.copyDiagnostics(); }}, t("settings.log.copyDiag")) : null,
            store && store.exportLogs ? h("button",{style:Object.assign({}, S.btn, {padding:"6px 10px", fontSize:12}), disabled: !!(snap && snap.busy==="exportLogs"), onClick:function(){ store.exportLogs(); }}, t("settings.log.export")) : null,
            h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-secondary)"}}, t("settings.log.exportHint")),
            (snap && snap.lastMsg) ? h("span",{style:{fontSize:11, color:"var(--dsw-alias-label-primary)"}}, String(snap.lastMsg)) : null
          )
        ),
        h("div",{style:{marginTop:12, background:"var(--dsw-alias-bg-layer-1)", border:"1px solid var(--dsw-alias-border-l1)", borderRadius:12, padding:12}},
          h("h3",{style:{margin:"0 0 8px", fontSize:13}}, t("settings.tips.title")),
          h("div",{style:{fontSize:12, color:"var(--dsw-alias-label-secondary)", lineHeight:1.6}}, t("settings.tips.body"))
        )
      );
    }
    // ══════════════════════════════════════════════════════════════════
    // [S9] apply —— 三个挂载点注册
    // ══════════════════════════════════════════════════════════════════

    function apply(ctx){
      ensureNeumoTheme();
      ctx.effect(function(){ return ctx.locale.register(NS, { zh:zh, en:en }); }, "cc-studio:locale");
      var store=createStore(ctx);
      // 0.28.0：把客户端保存的日志等级同步给宿主（宿主持久化到 cc-logs/settings.json，RPC 埋点也按它过滤）。
      try{ rpc("cc_setLogLevel", { level: store.getSnapshot().logLevel || "info" }).catch(function(){}); }catch(e){}
      // 页面隐藏时把队列里的客户端日志推上去 —— 用户关窗口前的那几条往往正是线索。
      // 0.29.6（审计 P3）：收进 ctx.effect 并返回清理函数。以前注册后从不移除 ——
      // 插件被禁用 / 热替换之后，旧闭包仍会在页面隐藏时调 flushLogsNow()，指向已卸载的 store。
      ctx.effect(function(){
        try{
          if(typeof document === "undefined" || !document.addEventListener) return;
          var onVisibility = function(){
            try{ if(document.visibilityState === "hidden") flushLogsNow(); }catch(e){}
          };
          document.addEventListener("visibilitychange", onVisibility);
          return function(){ try{ document.removeEventListener("visibilitychange", onVisibility); }catch(e){} };
        }catch(e){}
      });
      // CC 模式检测 + 草稿同步：会话切换触发 + CC 模式下按设置间隔轻量轮询。
      // 铁律：拉草稿必须带会话 id（见 pullDraft 注释，issue #5），绝不拿 default 槽顶替。
      ctx.effect(function(){
        var lastHostJson="";
        var lastHostStatusJson="";
        var lastHostKey=null;
        // 拉一份草稿。**必须带 key**：没有会话 id 就什么都不拉。
        // 旧代码在 args={} 时照样发请求，主机在 HTTP 上下文里拿不到 currentInitiator()，
        // draftKeyFrom 回退成 "default" —— 于是「模型写 session-<id>、工坊画 default」两槽并存，
        // 用户看到空壳以为草稿丢了（issue #5）。宁可什么都不画，也不画错槽。
        function pullDraft(sessionId){
          var key = (typeof sessionId==="string" && sessionId) ? sessionId : null;
          if(!key) return Promise.resolve();
          store.setSessionId(key);
          return rpc("cc_getDraft", {sessionId:key}).then(function(res){
            if(!res || !res.ok || !res.value || !res.value.draft) return;
            var gotKey = (typeof res.value.key==="string" && res.value.key) ? res.value.key : null;
        // 期间用户切了会话：这次响应已经过期，丢掉（否则会把上一个会话的草稿画进新会话）
        var cur = store.getSnapshot().currentSessionId;
        // 0.29.5（审计 P1）：`cur` 为 null（切到新会话页，会话域组件卸载）时也要丢弃 ——
        // 原来写成 `if(cur && ...)`，null 会放行，于是旧会话的草稿被画进新会话页。
        if(cur !== key) return;
            // 主机回的槽和我们点名的槽不是同一把：**不渲染**，只把不一致摆到台面上。
            // 正常情况下不该发生（我们总是显式传 sessionId）；留着是为了让这类错位几秒内可见。
            if(gotKey && gotKey !== key){
              ccLog("warn", "draft.slot.mismatch", { req: id8(key), got: id8(gotKey), src: String(res.value.keySource||"") });
              store.setSlotWarn({ requested:key, got:gotKey, source: res.value.keySource||null });
              return;
            }
            store.setSlotWarn(null);
            var alts = res.value.alternateSlots || null;
            // 只对「老版本遗留的 default 槽」做一次性提示：迁过一次就别再每开一个新会话弹一遍
            if(alts && alts.length===1 && alts[0].key==="default"){
              try{ if(localStorage.getItem("dsh-cc-studio-legacy-notice")==="1") alts = null; }catch(e){}
            }
            store.setAlternateSlots(alts);
            // 锁状态每次轮询都刷新（宿主把它放在 draftStatus.lock；无锁 = null）。
            // 预览期间也要刷：LLM 释放后横幅要能变回「可编辑」，但显示的那张预览卡不能因此被换掉。
            store.setLock((res.value.draftStatus && res.value.draftStatus.lock) ? res.value.draftStatus.lock : null);
            var draft=res.value.draft;
            var draftStatus=res.value.draftStatus||null;
            // 预览中：宿主这份草稿是 LLM 的，只更新快照（退出预览时恢复），绝不画到当前草稿上 ——
            // 否则每 4s 轮询就会把用户正在看的预览卡覆盖回 LLM 的卡，预览等于「自己退出」。
            if(store.getSnapshot().preview){
              store.setLlmDraft(draft, draftStatus);
              return;
            }
            // 载入来源 id（0.5.0）：宿主把「这份草稿是从哪张已存卡载入的」落在盘上（sidecar），
            // 刷新页面后据此恢复「已载入 ID」—— 否则内存里的 currentLibraryId 一丢，
            // 再点保存就会新建一张同名重复卡（LLM 侧回环测试抓到的 P0-4）。
            var originId = (typeof res.value.originId==="string" && res.value.originId) ? res.value.originId : null;
            // 0.27.3：来源 id 指向一张**已经不在库里**的卡（删卡时别的会话槽没清 origin，或删除时通信半途失败）
            // → 当成「没有来源」。否则动作栏「删除」会拿着一个不存在的 id，点下去必然失败 ——
            // 用户看到的就是「点了删除，卡还在」（0.27.2 之前最典型的「删不净」）。
            if(originId){
              var snapLib = store.getSnapshot();
              if(snapLib.libraryLoaded){
                var inLib = false;
                var arr = snapLib.library || [];
                for(var li=0; li<arr.length; li++){ if(String(arr[li] && arr[li].id)===originId){ inLib=true; break; } }
                if(!inLib) originId = null;
              }
            }
            if(originId !== store.getSnapshot().currentLibraryId) store.setCurrentLibraryId(originId);
            // 0.25.4：宿主的权威基线（库卡内容指纹）。刷新页面 / 新开会话后前端没有内存基线，
            // 「未保存」判定只能靠它 —— 少了这一步，任何一次切卡都会被误判成「未保存」。
            store.setOriginFingerprint((typeof res.value.originFingerprint==="string" && res.value.originFingerprint) ? res.value.originFingerprint : null);
            try{
              var j=JSON.stringify(draft);
              var stJ=JSON.stringify(draftStatus);
              // 换 key 时缓存必须失效，否则「内容恰好相同」的两把槽之间会互相吞掉更新
              if(j!==lastHostJson || stJ!==lastHostStatusJson || gotKey!==lastHostKey){
                lastHostJson=j;
                lastHostStatusJson=stJ;
                lastHostKey=gotKey;
                var curJ=JSON.stringify(store.getSnapshot().draft);
                var curStJ=JSON.stringify(store.getSnapshot().draftStatus||null);
                if(j!==curJ || stJ!==curStJ){
                  ccLog("debug", "draft.pull", { key: id8(gotKey), rev: (draftStatus && draftStatus.rev) || 0, changed: true });
                  store.setDraftFromHost(draft, draftStatus);
                }
              }
            }catch(e){}
          }).catch(function(){});
        }
        var lastPullAt = 0;
        var lastPullKey = null;
        function pullDraftThrottled(sid){
          var key = (typeof sid==="string" && sid) ? sid : null;
          if(!key) return;                                              // 没有会话 id 就不拉（见 pullDraft 注释）
          // 只节流「同一把 key」的重复请求：旧代码一把全局时间戳会在启动时把
          // 「会话就绪后的第一次正式拉取」直接吞掉（apply 里的初始 pullDraft(null) 先占了坑），
          // 于是 store.currentSessionId 永远没人写 → 轮询永远读 default 槽。
          var now = Date.now();
          if(key === lastPullKey && now - lastPullAt < 500) return;
          lastPullAt = now;
          lastPullKey = key;
          return pullDraft(key);
        }
        // 暴露给 Capsule/Workshop 按会话触发（带节流）
        store._pullDraft = pullDraftThrottled;
        // 手动「刷新」按钮：跳过 500ms 节流，用户点了就必须真拉一次。
        store.setDraftPuller(pullDraft);
        // 注意：这里**不再**做「初始拉一次 default」。启动时还没有会话，拉了只会把 default 槽
        // 的空壳画进工坊；store 里本来就有一份本地空白草稿，够新会话页用了。
        // CC 模式下轻量轮询，保证 LLM 的 cc_* Tool 写入后胶囊实时同步（切换会话时会自动更新 currentSessionId）
        // 仅 CC 模式下以 4s 心跳拉取，标准模式/未触发时不请求
        var timer = setInterval(function(){
          var s = store.getSnapshot();
          var intervalSec = Number(s.pollInterval)||0;
          if(!s.isCcMode || intervalSec===0) return;
          var sid = s.currentSessionId || null;
          if(!sid) return;                                             // 会话 id 未知：不拿 default 顶替
          var elapsed = Date.now() - lastPullAt;
          if(elapsed < intervalSec*1000) return;
          pullDraftThrottled(sid);
        }, 1000);
        return function(){ clearInterval(timer); };
      }, "cc-studio:cc-mode-poll");
      ctx.slots.inject("conversation.input.dock", function(){
        return ctx.slots.register({
          name:"conversation.input.dock",
          id:"dsh-cc-studio-pill",
          order:20,
          locale:NS,
          inject: function(sessionId){ return {store:store, sessionId: sessionId}; }
        }, Capsule);
      });
      ctx.slots.inject("shell.overlay", function(){
        return ctx.slots.register({
          name:"shell.overlay",
          id:"dsh-cc-studio-overlay",
          order:10,
          locale:NS,
          inject: function(){ return {store:store}; }
        }, Workshop);
      });
      // 0.28.2：设置面板改挂插件详情页（keyed by 包名），不再占「设置」导航里的独立一页。
      // 插件页面在 bundle 的 description 与 rows 之间渲染它（view:'page'）。
      ctx.slots.inject("plugins.bundle.config", function(){
        return ctx.slots.register({
          name:"plugins.bundle.config",
          key:"@xia-sc/dsh-cc-studio",
          locale: NS,
          inject: function(){ return {store: store, locale: ctx.locale}; }
        }, SettingsView);
      });
    }

    exports.apply=apply; exports.inject=inject; exports.name=name;
    return module.exports;
  }
});
