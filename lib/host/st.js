/**
 * 宿主半的远程导入域（0.36.0 第 2 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * 把导出物直接推给本机已运行的 SillyTavern：探测在线 → 先导世界书 → 再导卡 → 回读核对。
 *
 * 为什么必须在宿主：ST 默认 CORS 只放行 origin "null"（浏览器跨域必被拦），且请求要 CSRF token
 * + session cookie。宿主是 Node 进程，不受 CORS 约束，凭据也留在宿主侧。
 *
 * 平台差异（路径 / 字段名 / 认证方式 / 探测序列 / 导卡计划 / 回读核对）**只在 adapter 的 `remote`
 * 描述与 `lib/compat/*` 里**，本文件只做 IO 编排 —— 不要在这里写平台分支。
 */


import { join } from "node:path";
import { nowSec, ok, fail } from "./shared.js";
// 导出对象与目标适配（先导出再推送）；共享书的读回与归一并走 books。
import { exportDraftFor, targetIdFromArgs, cardChunksFor } from "./containers.js";
import { readBookRaw, normalizeBook } from "./books.js";
// 平台差异（路径 / 字段名 / 认证 / 探测 / 导卡计划 / 回读核对）全在兼容层，这里不写平台分支。
import { normalizeStBaseUrl, stUrl, cookieFromSetCookie, buildStHeaders, encodeMultipart,
  decideStImportPlan, worldListNames, pickWorldName, lorebookOfCardBook,
  classifyStFailure, classifyFetchError, verifyStImport, renderCard,
  renderBook, buildPngWithCard, embedCardIntoPngBytes, b64DecodeBytes,
  sanitizeWorldName, getTarget } from "../compat/index.js";

// **别把其中一个说成「就是给客户端的通用格式」**（这正是 0.9.0 那轮写错边界的同一个毛病）。
// ——————————————————————————————————————————————————————————————
/** 读盘：主根没有就回退旧根（与角色库/分组同一套规则）。 */
// ———————————————— 远程导入（0.15.0） ————————————————
// 把导出物直接推给本机已运行的 SillyTavern：探测在线 / 先导世界书 / 再导角色卡 / 让卡绑定同名书。
//
// 为什么放在宿主：ST 默认 CORS 只放行 origin "null"（浏览器跨域必被拦），且所有请求要 CSRF token
// + session cookie。宿主是 Node 进程，不受 CORS 约束，凭据也留在宿主侧（见 lib/compat/remote.js
// 顶部注释）。平台差异（路径 / 字段名 / 认证方式）只在 adapter 的 `remote` 描述里，这里不写平台分支。
const ST_PROBE_TIMEOUT_MS = 3000;
const ST_IMPORT_TIMEOUT_MS = 30000;
const ST_TIMEOUT_MIN_MS = 1000;
const ST_TIMEOUT_MAX_MS = 60000;
const ST_RESPONSE_MAX_BYTES = 2 * 1024 * 1024;

function stTimeoutMs(raw, dflt){
  const n = Number(raw);
  if(!Number.isFinite(n) || n <= 0) return dflt;
  return Math.max(ST_TIMEOUT_MIN_MS, Math.min(ST_TIMEOUT_MAX_MS, Math.round(n)));
}
/** 带 code 的失败（与 lib/compat/remote.js 的 stError 同形，index.js 内部用本地抛法）。 */
function stFail(code, message){ const e = new Error(String(message || code)); e.code = String(code); return e; }
/** 读响应体并限长（ST 的 403 是整页 HTML；不能无限往内存里读）。 */
async function readTextLimited(res, max){
  if(!res || !res.body) return "";
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try{
    while(true){
      const step = await reader.read();
      if(step.done) break;
      if(step.value){
        total += step.value.length;
        if(total > max){ try{ await reader.cancel(); }catch{} break; }
        chunks.push(Buffer.from(step.value));
      }
    }
  }finally{ try{ reader.releaseLock(); }catch{} }
  return Buffer.concat(chunks).toString("utf8");
}
/** 一次 HTTP 请求（超时 + 不跟随重定向：3xx 当作失败，别被跳到别的地址）。 */
async function stRequest(url, opts){
  const o = opts || {};
  const ctrl = new AbortController();
  const timer = setTimeout(function(){ try{ ctrl.abort(); }catch{} }, o.timeoutMs || ST_IMPORT_TIMEOUT_MS);
  try{
    const res = await fetch(url, {
      method: o.method || "POST",
      headers: o.headers || {},
      body: o.body,
      signal: ctrl.signal,
      redirect: "manual",
    });
    return { status: res.status, headers: res.headers, text: await readTextLimited(res, ST_RESPONSE_MAX_BYTES) };
  }finally{ clearTimeout(timer); }
}
/** Node 的 fetch 用 getSetCookie() 拿多条 set-cookie；老实现回退到单值。 */
function setCookiesOf(headers){
  if(headers && typeof headers.getSetCookie === "function") return headers.getSetCookie();
  const one = headers && typeof headers.get === "function" ? headers.get("set-cookie") : "";
  return one ? [one] : [];
}
/** 取本次远程导入的目标（必须有 adapter 的 `remote` 描述；没有就明确拒绝，不猜）。 */
function remoteOf(args){
  const targetId = targetIdFromArgs(args);
  const target = getTarget(targetId);
  const remote = target ? target.remote : null;
  if(!remote) throw stFail("no-remote", "该导出目标不支持直接导入（缺少 remote 描述）");
  return { targetId: targetId, remote: remote };
}
/**
 * 探测 ST 是否在线（`cc_stProbe`）。**总是 ok**：离线/需认证都是正常状态，由客户端按
 * `online` / `auth` / `error.code` 显示；只有地址非法这类参数错误才 fail。
 */
async function remoteProbe(args){
  let ref;
  try{ ref = remoteOf(args); }catch(e){ return fail(e.code || "no-remote", e.message); }
  let base;
  try{ base = normalizeStBaseUrl(args.baseUrl, ref.remote.defaultBaseUrl); }
  catch(e){ return fail(e.code || "st-bad-url", e.message); }
  const username = String(args.username == null ? "" : args.username);
  const password = String(args.password == null ? "" : args.password);
  const timeoutMs = stTimeoutMs(args.timeoutMs, ST_PROBE_TIMEOUT_MS);
  const out = { online: false, baseUrl: base, target: ref.targetId, status: 0, version: null, worlds: null, auth: "none", error: null };
  let res;
  try{
    res = await stRequest(stUrl(base, ref.remote.csrf.path), {
      method: "GET",
      headers: buildStHeaders({ username: username, password: password }),
      timeoutMs: timeoutMs,
    });
  }catch(e){ out.error = classifyFetchError(e); return ok(out); }
  out.status = res.status;
  if(res.status === 401){ out.online = true; out.auth = "basic-required"; out.error = classifyStFailure(401, res.text); return ok(out); }
  if(res.status === 403){ out.online = true; out.auth = "forbidden"; out.error = classifyStFailure(403, res.text); return ok(out); }
  if(res.status !== 200){ out.online = true; out.error = classifyStFailure(res.status, res.text); return ok(out); }
  let token = "";
  try{ token = String(JSON.parse(res.text).token || ""); }catch{}
  if(!token){ out.online = true; out.error = { code: "st-bad-response", message: "远端没有返回 CSRF token（" + ref.remote.csrf.path + "）" }; return ok(out); }
  out.online = true;
  const cookie = cookieFromSetCookie(setCookiesOf(res.headers));
  const headers = buildStHeaders({ token: token, cookie: cookie, username: username, password: password });
  if(ref.remote.version){
    try{
      const v = await stRequest(stUrl(base, ref.remote.version.path), { method: ref.remote.version.method || "GET", headers: headers, timeoutMs: timeoutMs });
      if(v.status === 200){ try{ out.version = String(JSON.parse(v.text).pkgVersion || ""); }catch{} }
    }catch{ /* 版本只是展示用，拿不到不影响「在线」结论 */ }
  }
  try{
    const w = await stRequest(stUrl(base, ref.remote.world.list.path), {
      method: ref.remote.world.list.method || "POST",
      headers: Object.assign({ "content-type": "application/json" }, headers),
      body: "{}",
      timeoutMs: timeoutMs,
    });
    if(w.status === 200){ try{ out.worlds = worldListNames(JSON.parse(w.text)).length; }catch{} }
  }catch{ /* 同上：书列表拿不到不影响探测结论 */ }
  return ok(out);
}
/**
 * 一次远程导入（`cc_stImport`）：探测 → 判重名 →（可选）导世界书 → 用**实际书名**重写卡副本绑定
 * → 导 PNG 卡。顺序是硬的：书先、卡后（ST 的角色↔世界书绑定是 `data.extensions.world` 上的名字，
 * 书不存在时卡也能导，但绑定就悬空了）。
 * 任何失败都只在**导出副本**上发生：本地草稿 / 角色库一个字节不动。
 */
async function remoteImport(ctx, args){
  let ref;
  try{ ref = remoteOf(args); }catch(e){ return fail(e.code || "no-remote", e.message); }
  let base;
  try{ base = normalizeStBaseUrl(args.baseUrl, ref.remote.defaultBaseUrl); }
  catch(e){ return fail(e.code || "st-bad-url", e.message); }
  const username = String(args.username == null ? "" : args.username);
  const password = String(args.password == null ? "" : args.password);
  const timeoutMs = stTimeoutMs(args.timeoutMs, ST_IMPORT_TIMEOUT_MS);

  let exportSource;
  try{ exportSource = await exportDraftFor(ctx, args); }
  catch(e){ return fail("card-not-found", String(e && e.message ? e.message : e)); }
  const draft = exportSource.draft;
  draft.data.modification_date = nowSec();

  // 1) CSRF 会话：GET token（顺带拿到 session cookie）
  let csrfRes;
  try{
    csrfRes = await stRequest(stUrl(base, ref.remote.csrf.path), {
      method: "GET",
      headers: buildStHeaders({ username: username, password: password }),
      timeoutMs: Math.min(timeoutMs, ST_PROBE_TIMEOUT_MS),
    });
  }catch(e){ const c = classifyFetchError(e); return fail(c.code, c.message, { stage: "probe", baseUrl: base }); }
  if(csrfRes.status !== 200){
    const c = classifyStFailure(csrfRes.status, csrfRes.text);
    return fail(c.code, c.message, { stage: "probe", baseUrl: base });
  }
  let token = "";
  try{ token = String(JSON.parse(csrfRes.text).token || ""); }catch{}
  if(!token) return fail("st-bad-response", "远端没有返回 CSRF token（" + ref.remote.csrf.path + "）", { stage: "probe", baseUrl: base });
  const cookie = cookieFromSetCookie(setCookiesOf(csrfRes.headers));
  const headers = buildStHeaders({ token: token, cookie: cookie, username: username, password: password });

  // 2) 已有世界书（同名保护；拿不到就按「没有」处理 —— 最多退化成覆盖，仍会以返回名为准重新绑定）
  let existingWorlds = [];
  try{
    const w = await stRequest(stUrl(base, ref.remote.world.list.path), {
      method: ref.remote.world.list.method || "POST",
      headers: Object.assign({ "content-type": "application/json" }, headers),
      body: "{}",
      timeoutMs: timeoutMs,
    });
    if(w.status === 200){ try{ existingWorlds = worldListNames(JSON.parse(w.text)); }catch{} }
  }catch{ /* 忽略：书列表只是防覆盖，不是导入的必要条件 */ }

  // 3) 书来源 + 决策（共享书优先；没有共享书时用卡内书；都没有就不导书）
  let groupBook = null;
  const gid = String(args.groupId || "").trim();
  if(gid){
    try{ const raw = await readBookRaw(gid); if(raw) groupBook = normalizeBook(raw.obj, gid); }catch{}
  }
  const cardBook = (draft.data && draft.data.character_book) || null;
  const plan = (args.importBook === false)
    ? { source: "none", worldName: "", action: "none", existed: false, warning: null }
    : decideStImportPlan({
        stWorld: args.stWorld || args.world,
        groupBook: groupBook,
        cardBook: cardBook,
        existingWorlds: existingWorlds,
        worldMode: args.worldMode,
        cardName: String(draft.data.name || ""),
      });
  const warnings = [];

  // 4) 导世界书（失败就中止，不导卡 —— 否则卡会绑定到一本没导进去的书）
  let worldName = "";
  let worldAction = "none";
  if(plan.action === "import"){
    const bookDoc = (plan.source === "shared") ? groupBook : lorebookOfCardBook(cardBook);
    let rendered;
    try{ rendered = renderBook(ref.targetId, bookDoc, { worldName: plan.worldName }); }
    catch(e){ return fail("st-book-failed", "世界书渲染失败：" + String(e && e.message ? e.message : e), { stage: "world" }); }
    const mp = encodeMultipart({}, [{
      field: ref.remote.world.import.field,
      filename: rendered.filename,
      contentType: rendered.mime || "application/json",
      data: Buffer.from(rendered.content, "utf8"),
    }]);
    let wr;
    try{
      wr = await stRequest(stUrl(base, ref.remote.world.import.path), {
        method: "POST",
        headers: Object.assign({ "content-type": mp.contentType }, headers),
        body: mp.body,
        timeoutMs: timeoutMs,
      });
    }catch(e){ const c = classifyFetchError(e); return fail(c.code, c.message, { stage: "world", baseUrl: base }); }
    if(wr.status < 200 || wr.status >= 300){
      const c = classifyStFailure(wr.status, wr.text);
      return fail("st-book-failed", "世界书导入失败（" + c.message + "）", { stage: "world", baseUrl: base });
    }
    let resp = {};
    try{ resp = JSON.parse(wr.text); }catch{}
    worldName = pickWorldName(resp, plan.worldName);
    worldAction = "imported";
    (rendered.warnings || []).forEach(function(w){ warnings.push(w); });
  } else if(plan.action === "skip"){
    worldName = plan.worldName;
    worldAction = "skipped";
    if(plan.warning === "shared-book-missing"){
      warnings.push({ level: "warn", code: "st-shared-book-missing", message: "共享世界书没有读到内容：卡会绑定到 SillyTavern 里已有的同名书（若也没有，绑定就是悬空的）" });
    }
  }

  // 4b) 同名卡查重（0.27.1）：ST 的 /api/characters/all 返回 [{ name, avatar }]。
  // 不传 preserved_name 时 ST 用 getPngName() 按「文件是否存在」加数字后缀；用户删卡后若 ST
  // 用 fallback 重建过同名 PNG，再导入就会变成两张同名卡。overwriteCard:true 时把实际 avatar
  // 作为 preserved_name 传过去，ST 直接覆盖那一张（写入的底图是本次上传的 PNG，不会 fallback）。
  let existingCards = [];
  try{
    const lr = await stRequest(stUrl(base, ref.remote.card.list.path), {
      method: ref.remote.card.list.method || "POST",
      headers: Object.assign({ "content-type": "application/json" }, headers),
      body: "{}",
      timeoutMs: timeoutMs,
    });
    if(lr.status === 200){ const arr = JSON.parse(lr.text); if(Array.isArray(arr)) existingCards = arr; }
  }catch{ /* 查重失败不影响导入（最多退化成另存） */ }
  const cardName = String(draft.data.name || "");
  const wantedFile = sanitizeWorldName(cardName);
  const sameCards = existingCards.filter(function(x){
    if(!x || typeof x !== "object") return false;
    const n = String(x.name == null ? "" : x.name);
    const a = String(x.avatar == null ? "" : x.avatar).replace(/\.png$/i, "");
    return (!!n && n === cardName) || (!!wantedFile && a === wantedFile);
  });
  // 多张同名卡时**不自动选**（0.38.0）：`/api/characters/all` 的返回顺序没有保证，
  // 取 `sameCards[0]` 等于撞运气 —— 用户以为在更新 A，实际覆盖的是 B。
  // 要覆盖就必须用 `overwriteAvatar` 显式指名（客户端把候选列表给用户点）。
  // ST 侧判定（1.19 源码）：`preserved_name` → `path.parse().name` 直接当输出文件名，
  // 不查重、不加后缀；`writeCharacterData` 原子覆写 `characters/<stem>.png`，
  // **完全不碰 `chats/<stem>/`** —— 所以覆盖同名卡 = 字段全量替换、聊天记录保留。
  const wantOverwrite = args.overwriteCard === true && sameCards.length > 0;
  let overwriteAvatar = String(args.overwriteAvatar || "").trim();
  if(wantOverwrite && !overwriteAvatar){
    if(sameCards.length > 1){
      return fail("st-card-ambiguous",
        "SillyTavern 里有 " + sameCards.length + " 张同名卡，无法判断要更新哪一张。请指定 overwriteAvatar（从候选里选一张），或取消覆盖改为另存。",
        { stage: "card", baseUrl: base, candidates: sameCards.slice(0, 10).map(function(x){
          return { avatar: String(x.avatar || ""), name: String(x.name || "") };
        }) });
    }
    overwriteAvatar = String(sameCards[0].avatar || "");
  }
  const overwriteCard = wantOverwrite && !!overwriteAvatar;

  // 5) 卡副本（绑定名以 ST 实际书名为准）+ PNG
  const prepared = renderCard(ref.targetId, draft, { world: worldName });
  (prepared.warnings || []).forEach(function(w){ warnings.push(w); });
  let pngBytes;
  try{
    if(args.imageB64 && typeof args.imageB64 === "string" && args.imageB64.length > 0){
      if(args.imageB64.length > 20 * 1024 * 1024) return fail("too-large", "底图过大（>20MB base64）");
      // 封面必须是 PNG：先自己判签名，报一个**用户能看懂**的错误码（bad-cover），
      // 而不是把 embed 的 "不是合法 PNG" 混进通用 build-failed 里（0.15.1 用户实机：
      // 选了 JPG 封面 → 界面显示「未检测到 SillyTavern」，完全误导）。
      const cover = b64DecodeBytes(args.imageB64);
      if(!(cover.length >= 8 && cover[0] === 0x89 && cover[1] === 0x50 && cover[2] === 0x4e && cover[3] === 0x47)){
        return fail("bad-cover", "封面不是 PNG（缺少 PNG 签名）：请换一张 .png 图片", { stage: "cover", baseUrl: base });
      }
      pngBytes = embedCardIntoPngBytes(cover, prepared.card, cardChunksFor(ref.targetId, prepared.card));
    } else {
      pngBytes = buildPngWithCard(prepared.card, cardChunksFor(ref.targetId, prepared.card));
    }
  }catch(e){ return fail("build-failed", String(e && e.message ? e.message : e)); }

  // 6) 导卡（默认不传 preserved_name：ST 自动加后缀，不覆盖已有卡；勾选覆盖时传实际 avatar）
  const importFields = {};
  importFields[ref.remote.card.import.typeField] = ref.remote.card.import.typeValue;

  // 覆盖前快照（0.38.0）：字段是全量替换（ST 的 importFromPng 重建整卡），所以先把
  // 「即将消失的东西」读出来放进回执 —— 用户事后才知道丢了什么。读不到不影响覆盖，
  // 只是快照为 null（verify 另有独立判据，别把两者混起来）。
  let replacedSnapshot = null;
  if(overwriteCard){
    try{
      const getPath = ref.remote.card.get && ref.remote.card.get.path;
      if(getPath){
        const body = {};
        body[ref.remote.card.get.field || "avatar_url"] = overwriteAvatar;
        const sr = await stRequest(stUrl(base, getPath), {
          method: ref.remote.card.get.method || "POST",
          headers: Object.assign({ "content-type": "application/json" }, headers),
          body: JSON.stringify(body),
          timeoutMs: timeoutMs,
        });
        if(sr.status === 200){
          const obj = JSON.parse(sr.text);
          const d = (obj && obj.data) ? obj.data : {};
          const entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
          replacedSnapshot = {
            avatar: overwriteAvatar,
            name: String(d.name || obj.name || ""),
            descriptionChars: String(d.description || "").length,
            loreEntries: entries.length,
            createDate: String(obj.create_date || ""),
          };
        }
      }
    }catch{ /* 快照失败不该挡住覆盖 */ }
  }

  if(overwriteCard){
    // preserved_name 必须带 .png：ST 的 getPreservedName() 用 path.parse(...).name 取 stem。
    importFields.preserved_name = overwriteAvatar || (wantedFile + ".png");
  }
  const mp2 = encodeMultipart(
    importFields,
    [{
      field: ref.remote.card.import.field,
      filename: sanitizeWorldName(String(draft.data.name || "card")) + ".png",
      contentType: "image/png",
      data: pngBytes,
    }]
  );
  let cr;
  try{
    cr = await stRequest(stUrl(base, ref.remote.card.import.path), {
      method: "POST",
      headers: Object.assign({ "content-type": mp2.contentType }, headers),
      body: mp2.body,
      timeoutMs: timeoutMs,
    });
  }catch(e){ const c = classifyFetchError(e); return fail(c.code, c.message, { stage: "card", baseUrl: base }); }
  if(cr.status < 200 || cr.status >= 300){
    const c = classifyStFailure(cr.status, cr.text);
    return fail("st-import-failed", c.message, { stage: "card", baseUrl: base });
  }
  let cardResp = {};
  try{ cardResp = JSON.parse(cr.text); }catch{}
  if(cardResp && cardResp.error) return fail("st-import-failed", "SillyTavern 拒绝了这张卡（解析失败）", { stage: "card", baseUrl: base });
  const fileName = String(cardResp.file_name || "").trim();
  if(!fileName) return fail("st-import-failed", "SillyTavern 没有返回卡文件名", { stage: "card", baseUrl: base });

  // 同名未覆盖：明确告诉用户「这次是另存」，而不是让他自己去 ST 里发现两张同名卡。
  if(sameCards.length && !overwriteCard){
    warnings.push({
      level: "warn",
      code: "st-card-exists",
      message: "SillyTavern 里已有同名角色卡（" + sameCards.length + " 张）；本次按 ST 规则另存为「" + fileName + ".png」。要只保留一张，请勾选「覆盖 SillyTavern 里的同名卡」。",
      refs: sameCards.slice(0, 3).map(function(x){ return String(x.avatar || x.name || ""); }),
    });
  }

  // 7) 回读核对（0.35.0）：按 ST 实际落盘名读回刚导入的那张卡，逐项确认「真的进去了」。
  // 只报告、**不自动重导** —— ST 里那张卡可能已经被用户改过，重导会把他的修改冲掉。
  // 任何失败都只体现在 `verify` 里，绝不影响「导入成功」这个结论（卡确实进去了）。
  let verify = null;
  try{
    const avatarUrl = fileName + ".png";
    const getPath = ref.remote.card.get && ref.remote.card.get.path;
    if(getPath){
      const body = {};
      body[ref.remote.card.get.field || "avatar_url"] = avatarUrl;
      const gr = await stRequest(stUrl(base, getPath), {
        method: ref.remote.card.get.method || "POST",
        headers: Object.assign({ "content-type": "application/json" }, headers),
        body: JSON.stringify(body),
        timeoutMs: timeoutMs,
      });
      // 404 = 刚导入的卡读不到（极少见：并发删除 / 文件名被 ST 再改一次），交给 verify 报 error。
      let cardObj = null;
      if(gr.status === 200){
        try{ cardObj = JSON.parse(gr.text); }catch{}
      }
      // 世界书：只在这次真的处理过书（imported / skipped）时读回；none 时没有可读的
      let worldFile = null;
      const worldGetPath = ref.remote.world.get && ref.remote.world.get.path;
      if(worldName && worldAction !== "none" && worldGetPath){
        try{
          const wg = await stRequest(stUrl(base, worldGetPath), {
            method: ref.remote.world.get.method || "POST",
            headers: Object.assign({ "content-type": "application/json" }, headers),
            body: JSON.stringify({ name: worldName }),
            timeoutMs: timeoutMs,
          });
          if(wg.status === 200){ try{ worldFile = JSON.parse(wg.text); }catch{} }
        }catch{ /* 书读不回来不影响核对结论：verify 会把 world_file 标成未通过 */ }
      }
      verify = verifyStImport({
        card: cardObj,
        worldFile: worldFile,
        worldName: worldName,
        expected: {
          name: String(draft.data.name || ""),
          system_prompt: draft.data.system_prompt,
          post_history_instructions: draft.data.post_history_instructions,
          depthPrompt: (draft.data.extensions && draft.data.extensions.depth_prompt && draft.data.extensions.depth_prompt.prompt) || "",
          first_mes: draft.data.first_mes,
          loreCount: (draft.data.character_book && Array.isArray(draft.data.character_book.entries))
            ? draft.data.character_book.entries.length : 0,
        },
      });
      // 核对不上也不报错，只把「哪几项没对上」变成 warning，落到既有 warnings 里让用户看见。
      if(verify && !verify.ok){
        warnings.push({
          level: "warn",
          code: "st-verify-mismatch",
          message: "导入成功，但回读核对有 " + verify.missing.length + " 项没对上：" + verify.missing.join("、")
            + "。卡已经在 SillyTavern 里了（这次不会自动重导，避免覆盖你在 ST 里的修改）；"
            + "需要的话在 ST 里检查这一项，或重新导入并勾选覆盖。",
          refs: verify.missing.slice(0, 5),
        });
      }
    }
  }catch(e){
    // 回读本身失败绝不能把「导入成功」变成失败：只留一条可读的说明。
    verify = { ok: false, checked: 0, passed: 0, checks: [], missing: ["verify-unavailable"], notes: [], readback: { card: false, cardData: false, world: false } };
    warnings.push({
      level: "warn",
      code: "st-verify-skipped",
      message: "卡已导入，但回读核对没跑起来（" + String(e && e.message ? e.message : e) + "）：这不影响「导入成功」这个结论。",
    });
  }

  return ok({
    baseUrl: base,
    target: ref.targetId,
    source: exportSource.source,
    cardId: exportSource.cardId,
    card: {
      fileName: fileName + ".png",
      name: String(draft.data.name || ""),
      existing: sameCards.length ? { count: sameCards.length, avatars: sameCards.slice(0, 5).map(function(x){ return String(x.avatar || ""); }) } : null,
      overwritten: overwriteCard,
      // 覆盖时：被替换那张卡在覆盖前的样子。ST 的 importFromPng 会重建整卡 = 字段全量替换；
      // 聊天记录在 chats/<stem>/ 下独立，writeCharacterData 不碰它 —— 所以对话保留、字段会没。
      replaced: replacedSnapshot,
    },
    world: { action: worldAction, name: worldName, existed: !!plan.existed },
    verify: verify,
    warnings: warnings,
  });
}

export { ST_PROBE_TIMEOUT_MS, ST_IMPORT_TIMEOUT_MS, ST_TIMEOUT_MIN_MS, ST_TIMEOUT_MAX_MS, ST_RESPONSE_MAX_BYTES, stTimeoutMs, stFail, readTextLimited, stRequest, setCookiesOf, remoteOf, remoteProbe, remoteImport };
