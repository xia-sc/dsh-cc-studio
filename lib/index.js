/**
 * @xia-sc/dsh-cc-studio — host half.
 * CCv3 工坊：校验 + 共享草稿（供 CC 模式的 LLM Tools 与浏览器胶囊同步）+ 已存角色侧边栏落盘。
 */
import { mkdir, readdir, readFile, writeFile, unlink, rename } from "node:fs/promises";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, unlinkSync, appendFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { inflateSync as zlibInflateSync } from "node:zlib";
// 卡组层（0.10.0）：卡组作用域组装 / 世界书分段统计 / 条目体检的**唯一实现**，与预设半共用同一个文件。
// 以前这些逻辑两半各抄一份、靠测试逐字比对维持同步 —— 「改了四个、漏了第五个」就是这么来的。
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END,
  estimateTokens, contentKeyOf, scanSharedEntries, auditLoreEntries, auditWorldEntryDrift,
  assembleScope, groupMetrics, runGroupChecks,
  // 0.30.0：五维写入落点（有条目改条目、没有才写 cc_world）—— 与客户端/预设半同一份实现
  setWorldDim,
  // 0.31.0：保存自愈（两份一致就把 cc_world 里那一维摘掉）—— 宿主三个写盘入口都调它
  pruneWorldMirror,
  // 0.30.1：条目 id 唯一化 —— 本文件两处 `cc_patchDraft` 建条目也用它（此前漏修，随机范围只有 1000）
  newEntryId } from "./group-layer.js";
// 关系图谱（0.36.0）：常量在 lib/relations.js（group-layer 转发），判定/渲染也收在那儿 ——
// 以前宿主半与工具半各留一份同构副本，改一个标签要记得改两处（与 group-layer 同一课的第二次）。
import { relTypeOf, relLabel, dupNodeName, outgoingEdgesOf,
  renderRelationsSection, spliceRelations } from "./relations.js";
// 草稿锁（0.11.0）：锁「算不算 active / 算不算超时 / 现在能不能写」只有一份实现，与预设半共用。
// 两半各写一份判定必然漂移 —— 一边说锁着、另一边照写，比没有锁更危险（同 lib/group-layer.js 的教训）。
// 这里只 import 判定；锁文件 IO 仍由两半各持一份（它们各自解析 DSH_HOME，那才是真正需要两份的东西）。
import { normalizeLock, lockSummary, lockBlocksDraftWrite } from "./draft-lock.js";
// 诊断日志（0.28.0）：等级判定 / 脱敏 / 行格式化只有一份实现（lib/log.js，有测试）。
// 本文件只负责 IO（<主根>/cc-logs/）与环形缓冲 —— 日志永远不能成为新的故障源。
import { normalizeLogLevel, shouldLog, formatLogLine, shouldRotate, parseLogSettings, serializeLogSettings, LOG_BUFFER_MAX } from "./log.js";
// 共享底座（0.36.0，MODULARIZATION M1 第 1 批）：落盘根 / 原子写 / 内容指纹 —— 与工具半逐字同构。
import { nowSec, ok, fail, legacyDshHomeDir, dshHomeDir, dataRoots,
  writeFileAtomicSync, writeFileAtomic, cardFingerprint, stableJson,
  draftContentFingerprint } from "./host/shared.js";
// 日志 IO（同上第 1 批）：判定在 lib/log.js，IO 在 host/log-io.js，端点稍后一批搬。
import { logDir, logFilePath, logSettingsPath, logBuffer,
  readLogLevel, currentLogLevel, writeLogLevel, appendLog } from "./host/log-io.js";
// 校验层（第 2 批）：结构校验与内容体检分开，写盘门禁只看结构 —— 两个出口必须保持分离。
import { validateStructure, validateCard } from "./host/validate.js";
// 草稿域（第 2 批）：落盘 / rev / 备份 / origin / 锁 / 槽 / 状态。端点仍在下面的 switch（第 3 批再搬）。
import { makeDefaultDraft, normalizeCardShape, draftDirs, draftDir, safeDraftFile, draftPath,
  originFilePath, readDraftOrigin, writeDraftOrigin, draftLockPath, readDraftLockSync,
  writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, draftLockBlockFor, findDraftPath,
  loadPersistedDraftSync, persistDraftSync, draftMeta, draftStatusFor, draftKeyPartsFrom, draftKeyFrom,
  draftContentSummary, DRAFT_BACKUP_KEEP, draftBackupDir, draftRevOnDisk, draftBackupStamp,
  latestDraftBackup, pruneDraftBackups, backupDraftSync, listDraftSlotsOnDisk, migrateDraftDecision,
  getDraftFor, setDraftFor } from "./host/drafts.js";
// 角色库域（第 2 批）：库文件的读写与指纹。分组交叉业务（groupScope / libraryCardsFor / 删除）留在本文件。
import { libDirs, libDir, safeLibraryId, invalidLibraryId, ensureLibDir, readLibraryRaw,
  makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry,
  ORIGIN_FP_TTL_MS, libraryContentFingerprint,
  invalidateLibraryFingerprint } from "./host/library.js";
// 分组域（第 2 批）：分组文件的读写、结构归一化与纯函数操作。交叉业务（groupScope / 归属 / 孤儿节点）留本文件。
import { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir,
  estimateTokensLite, normalizeGroup, validateGroupOp, applyGroupOps, checkGroup,
  readGroupRaw, listGroups, writeGroup, deleteGroupFile } from "./host/groups.js";
// 共享书域（第 2 批）：组级世界书的落盘与纯函数（条目与卡内 character_book 同形）。
import { BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry,
  bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor,
  defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion } from "./host/books.js";
// 容器域（第 2 批）：JSON / PNG / CHARX 的导入归一化与导出对象（ST 远程导入复用它，见 host/st.js）。
// 交叉业务层（第 3 批）：库 / 分组 / 草稿三块同时被用到的操作（作用域、归属、删除与改名的连带维护）。
import { isCcPreset } from "./host/mode.js";
// 端点表（第 3 批）：信封解析 / 端点分发 / 失败收口都在 host/dispatch.js，入口只负责注册与埋点。
import { ENDPOINT_NAMES, dispatch as dispatchRpc } from "./host/dispatch.js";
import { groupMemberIds, groupScope, metricsForGroup, findGroupByName, assignCardToGroup,
  libraryCardsFor, patchLibraryMeta, orphanCardNodes, syncCardNodeName, deleteLibraryEntry,
  renameLibraryEntry } from "./host/store-ops.js";
import { IMPORT_MAX_JSON_CHARS, IMPORT_MAX_ENTRIES, normalizeDraft,
  exportDraftFor, targetIdFromArgs, cardChunksFor, sameEntryContent } from "./host/containers.js";
// 远程导入域（第 2 批）：探测 / CSRF / 先书后卡 / 回读核对。平台差异全在 compat，这里只管 IO 编排。
import { ST_PROBE_TIMEOUT_MS, ST_IMPORT_TIMEOUT_MS, ST_RESPONSE_MAX_BYTES,
  stTimeoutMs, stFail, readTextLimited, stRequest, setCookiesOf, remoteOf,
  remoteProbe, remoteImport } from "./host/st.js";
// 兼容层（0.13.0）：CCv3 规范核心（lib/compat/core.js）+ 目标适配层（lib/compat/adapters/*）。
// 宿主半与预设半 import 这一份；浏览器半不 import（client.js 是手写 bundle，只能 require react），
// 一律走宿主 RPC。旧函数名仍在文件末尾 re-export，既有测试与调用方不受影响。
import { upgradeCardToV3, normTags, stripDecorators, stV2Projection, withStWorld,
  renderCard, renderBook, listTargets, getTarget, DEFAULT_TARGET_ID,
  buildTEXtChunk, pngCardChunks, buildPngWithCard, embedCardIntoPngBytes, extractCardFromPngBytes,
  parseZipEntries, buildZipCharx, bytesToStr, b64DecodeBytes, sanitizeWorldName,
  normalizeStBaseUrl, stUrl, cookieFromSetCookie, buildStHeaders, encodeMultipart,
  decideStImportPlan, worldListNames, pickWorldName, lorebookOfCardBook,
  classifyStFailure, classifyFetchError,
  // 导入后的回读核对（0.35.0）：纯函数，只在这里被调
  verifyStImport, stCardData, stWorldEntryCount } from "./compat/index.js";
// 设定铁律（0.19.0）：canon 的判定只有一份实现（lib/consistency.js），预设半 import 同一个文件。
// 宿主的 validate 端点要把它一起报出去 —— 用户在工坊点「校验」就能看到一致性清单，不必等模型转述。
import { auditCanon, canonDigest, auditOpeningHooks, auditAnchors } from "./consistency.js";
// [DEEPSEEK-TUNING] DeepSeek 专项优化（0.29.0）—— 可整块删除，标记与删除清单见 lib/yubagu.js 文件头。
// ST 正则脚本的唯一真源在 lib/yubagu.js，客户端不能 import 本仓模块，
// 所以由宿主在 cc_yubaguScripts 端点里拼好 {content, filename, mime} 交给它下载。
import { yubaguJson, yubaguFileName, YUBAGU_SCRIPTS } from "./yubagu.js";

const name = "dsh-cc-studio";
// 宿主半的 HTTP 端点挂在 **官方 `/api` 共享通道** 的 exact Fetch route 上（0.27.0）。
//
// 为什么不自己注册 prefix 路由（0.1.5 ~ 0.26.x 的做法）：
//   `connection.rpc.handle()` 对外部插件不可用 —— `get rpc()` 的 owner 是
//   HostConnectionService 自己的 ctx（inject 只有 credentials），register 里
//   `owner.webServer.register(...)` 解析不到 webServer，必抛
//   "cannot get property \"webServer\" without inject"。而绕开它自己在 `webServer`
//   上注册 prefix 路由，等于把认证（Host/Origin 围栏 + 会话 cookie）、请求体读取、
//   体积上限、错误帧全部自己实现一遍 —— 那是 200 多行自维护协议，且责任边界在插件。
//
// 官方给插件端点的扩展点是：`/api` 上的 exact Fetch route（`connection.fetch.register`）。
// 它由 Connection 统一做 trust + 认证（只有 owner Peer 可达）、按 `requestBody` 读体并
// 套 `maxRequestBodyBytes` 上限；官方自己的 plugin-manager / plugin-market / file-upload /
// session-log-export / deliverables / liveshare 等 13 处都走这条路。`rpc.handle` 在官方
// 源码里零消费方，不指望它被修复（见 COMPAT-AUDIT「0.2.2-rc.1 抬下限」一节）。
//
// 线协议保持与 client-connection 同一信封（client-request / server-response + rpcId），
// 所以将来若 `rpc.handle` 修好，切换只是换注册调用与 channel 名，客户端零改动。
const inject = ["connection", "agents", "agentPresets"];




// —— 已存角色侧边栏：落盘到 <主根>/cc-library/<id>.json（读盘回退 0.3.6 之前的 homedir()/.dsh）——
// ——————————————————————————————————————————————————————————————
// 人物关系图谱（0.8.0）：分组文件 + 三维关系（方向 × 类型 × 强度）
//
// 落盘 <主根>/cc-groups/<id>.json；「卡属于哪个组」记在库条目 meta.groupId（**单一真源**），
// 分组文件**不存 members** —— 成员由 listLibraryEntries() 过滤得出，删卡/移组天然一致，不会双写漂移。
//
// 纯函数（normalizeGroup / validateGroupOp / applyGroupOps / renderRelationsSection / spliceRelations /
// checkGroup / estimateTokensLite）在 lib/index.js 与 lib/agent.js 各有一份**同构实现**
// （与 dataRoots / safeDraftFile 同模式）；tests/relations.test.mjs 会逐字比对两半的渲染输出。
//
// 渲染：关系只活在插件侧，要让分享出去的卡自包含，就把它渲染进 description 的固定标记区
// （<!-- cc-relations:begin … --> … <!-- cc-relations:end -->）—— 那是**显式动作**，永不自动同步。
// ——————————————————————————————————————————————————————————————
// 关系图谱常量（0.10.0 起由 lib/group-layer.js 提供，两半共用一份）—— 这里不再重复定义。





// —— Connection RPC 端点（官方 /api 共享通道上的 exact Fetch route，见文件头注释）——
// 路径必须在 `/api` 下（connection 的 assertFetchRoute 校验）；它是本插件独占的 exact route，
// 与官方 plugin-manager / file-upload 等的路径互不重叠。
const RPC_PATH = "/api/cc-studio";

/** 统一 JSON 响应（信封与失败帧）。 */
function jsonResponse(status, payload){
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
// 与 client-connection fullResponse / errorResponse 同一 envelope
function rpcFull(rpcId, result){ return { type:"server-response", rpcId, result }; }
function rpcError(rpcId, code, message, details){ return rpcFull(rpcId, { ok:false, error:{ code, message, details } }); }

function apply(ctx){
  // 官方 `/api` 共享通道上的 exact Fetch route：Connection 先做 trust + 会话认证（只有 owner
  // Peer 可达），再按 requestBody:"buffered" 读体并套 maxRequestBodyBytes 上限；插件只负责
  // 信封校验与 dispatch。非 POST 由 exact-route 分派回落成 404（不再有 405），这是官方语义。
  ctx.effect(() => {
    const dispose = ctx.connection.fetch.register({
      path: RPC_PATH,
      methods: ["POST"],
      requestBody: "buffered",
      fetch: async (request) => {
        const ctype = String(request.headers.get("content-type") || "").split(";", 1)[0].trim().toLowerCase();
        if(ctype !== "application/json"){
          return jsonResponse(415, rpcError("invalid-request", "gateway/bad-request", "content type must be application/json", {}));
        }
        let message;
        try{ message = await request.json(); }
        catch{ return jsonResponse(400, rpcError("invalid-request", "gateway/bad-request", "body is not JSON", {})); }
        // 与 client-connection clientRequestSchema 同一外层信封校验
        if(!message || typeof message !== "object" || Array.isArray(message) || message.type !== "client-request"
           || typeof message.rpcId !== "string" || typeof message.method !== "string" || !("payload" in message)){
          return jsonResponse(400, rpcError("invalid-request", "gateway/bad-request", "invalid client-request message", {}));
        }
        const rpcId = message.rpcId;
        const t0 = Date.now();
        try{
          const result = await dispatchRpc(ctx, message.method, message.payload, request.signal);
          // 0.28.0：RPC 埋点。成功记 debug（默认等级看不到，避免 4 秒轮询刷屏），失败记 warn。
          // `cc_log` 自己不记（否则上报日志这件事会制造日志）。
          if(message.method !== "cc_log"){
            const failed = !!(result && result.ok === false);
            appendLog(failed ? "warn" : "debug", "host", "rpc", {
              ep: message.method,
              ok: !failed,
              ms: Date.now() - t0,
              code: failed ? String((result.error && (result.error.details && result.error.details.code || result.error.code)) || "") : undefined,
            });
          }
          return jsonResponse(200, rpcFull(rpcId, result));
        }catch(e){
          appendLog("error", "host", "rpc.throw", { ep: message.method, msg: String(e && e.message ? e.message : e) });
          return jsonResponse(500, rpcError(rpcId, "internal", String(e && e.message ? e.message : e), {}));
        }
      },
    });
    // dispose 是异步函数：交给 cordis 在插件卸载时 await，避免路由残留在 connection 的 map 里。
    return () => dispose();
  }, "dsh-cc-studio: POST " + RPC_PATH);
}



export { apply, inject, name,
  draftKeyPartsFrom, draftContentSummary, listDraftSlotsOnDisk, migrateDraftDecision,
  // 卡组层（0.10.0）：卡库快照 + 卡组作用域 —— 卡组数据的唯一入口，两半共用 lib/group-layer.js 的纯组装
  readLibrarySnapshot, groupScope,
  // 落盘根与 lib 层 CRUD（供回归测试直接断言「DSH_HOME 优先 + 读时回退」）
  dshHomeDir, legacyDshHomeDir, dataRoots, draftDirs, draftDir, draftPath, findDraftPath, safeDraftFile,
  persistDraftSync, loadPersistedDraftSync, libDirs, libDir, getDraftFor, setDraftFor, cardFingerprint, normalizeCardShape,
  // 草稿来源 id 的 sidecar（0.5.0）：两半同构，测试直接交叉读写验证互通
  readDraftOrigin, writeDraftOrigin, originFilePath,
  // 草稿锁（0.11.0）：判定在 lib/draft-lock.js（两半共用），这里导出 IO / 备份供回归测试直接断言落盘
  draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, draftLockBlockFor,
  draftBackupDir, backupDraftSync, DRAFT_BACKUP_KEEP,
  listLibraryEntries, saveLibraryEntry, loadLibraryEntry, deleteLibraryEntry, renameLibraryEntry,
  // 人物关系图谱（0.8.0）：纯函数 + 落盘，供 tests/relations.test.mjs 直接断言、并与工具半逐字比对同构实现
  groupDirs, groupDir, groupPath, safeGroupId, newGroupId, normalizeGroup, validateGroupOp, applyGroupOps,
  renderRelationsSection, spliceRelations, checkGroup, listGroups, readGroupRaw, writeGroup, deleteGroupFile,
  groupMemberIds, libraryCardsFor, patchLibraryMeta, orphanCardNodes, syncCardNodeName, estimateTokensLite,
  // 0.8.0 分组管理：出边口径（渲染与计数共用）、建组查重、归位/建节点 —— 与工具半逐字同构，测试直接比对
  outgoingEdgesOf, findGroupByName, assignCardToGroup,
  // 0.9.0 组级共享世界书：落盘 + 纯函数（扫描/提升/回填），两半同构、条目与卡内 character_book 同形
  BOOK_SPEC, bookDirs, bookDir, bookPath, makeBookEntry, normalizeBook, bookRevOf, readBookRaw, writeBook, deleteBook,
  contentKeyOf, bookCardsFor, scanSharedEntries, mergeBookEntries, applyBookPromotion,
  // 0.9.1 SillyTavern 兼容层：PNG 双块（chara 的 V2 投影 + 纯 CCv3）、ccv3 优先读取、ST 世界书绑定
  stV2Projection, stripDecorators, withStWorld, pngCardChunks, buildTEXtChunk, buildPngWithCard, embedCardIntoPngBytes, extractCardFromPngBytes,
  // 0.9.1 B2：V2/V1 卡升级成 CCv3（PNG/CHARX/JSON 三条导入路径共用这一份实现）
  upgradeCardToV3, normTags,
  REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END };
