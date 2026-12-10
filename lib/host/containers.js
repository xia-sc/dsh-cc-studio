/**
 * 宿主半的容器域（0.36.0 第 2 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * JSON / PNG / CHARX 三条导入路径的**归一化**（V2/V1 一律升级、缺字段补齐）与**导出对象**的取法：
 * 优先 args.cardId 指向的已存卡（点哪张导哪张，不要求先载入），否则用当前会话草稿。
 *
 * 端点仍在 index.js（第 3 批搬）；这里只有「取哪张卡 + 补形状 + 目标适配的 PNG 块」。
 * 字节级格式（PNG tEXt 双块 / CHARX zip）全在 `lib/compat/`，本文件不做格式解析。
 */


import { nowSec } from "./shared.js";
// 卡格式升级与平台导出辅助都在兼容层（纯函数、零 IO）。
import { upgradeCardToV3, buildTEXtChunk, getTarget, DEFAULT_TARGET_ID } from "../compat/index.js";
// 导出对象要么来自已存卡（库），要么来自当前会话草稿（drafts）。
import { loadLibraryEntry } from "./library.js";
import { draftKeyFrom, getDraftFor } from "./drafts.js";

const IMPORT_MAX_JSON_CHARS = 8 * 1024 * 1024;
const IMPORT_MAX_ENTRIES = 200;
function normalizeDraft(d){
  if(!d || typeof d!=="object") throw new Error("draft 必须是对象");
  // V2/V1 一律**升级**而不是拒绝（B2）；本来就是 V3 时 up.card 就是原对象
  d=upgradeCardToV3(d).card;
  d.spec_version=d.spec_version||"3.0";
  d.data.character_book=d.data.character_book||{name:"",description:"",scan_depth:4,token_budget:2400,recursive_scanning:false,extensions:{},entries:[]};
  if(!Array.isArray(d.data.character_book.entries)) d.data.character_book.entries=[];
  if(!Array.isArray(d.data.group_only_greetings)) d.data.group_only_greetings=[];
  if(!Array.isArray(d.data.alternate_greetings)) d.data.alternate_greetings=[];
  if(!Array.isArray(d.data.tags)) d.data.tags=[];
  if(!Array.isArray(d.data.assets)) d.data.assets=[{type:"icon",uri:"ccdefault:",name:"main",ext:"png"}];
  if(!d.data.creation_date) d.data.creation_date=nowSec();
  d.data.modification_date=nowSec();
  return d;
}

/** 0.8.0：组内成员卡的 id —— 由库条目 meta.groupId 派生（分组文件里刻意不存成员列表）。 */
// —— 目标适配层的导出辅助（0.13.0）——
/** 目标 id：缺省 = ST（历史行为）；未知目标由 renderCard/renderBook 内部回退默认。 */
/**
 * 导出对象（0.14.1）：优先 `args.cardId` 指向的**已存卡**（点哪张导哪张，不要求先载入），
 * 否则用当前会话草稿。库卡按 id 读盘、深拷贝后 normalizeDraft；草稿路径与行为不变。
 */
async function exportDraftFor(ctx, args){
  if(args && args.cardId){
    const obj = await loadLibraryEntry(String(args.cardId));
    if(!obj || !obj.draft) throw new Error("找不到这张已存卡");
    return { draft: normalizeDraft(JSON.parse(JSON.stringify(obj.draft))), source: "library", cardId: String(args.cardId) };
  }
  const k = draftKeyFrom(ctx, args);
  return { draft: JSON.parse(JSON.stringify(getDraftFor(k))), source: "draft", cardId: null };
}
function targetIdFromArgs(args){
  const raw = String((args && args.target) || "").trim();
  return raw || DEFAULT_TARGET_ID;
}
/** adapter 的 pngChunks → tEXt 字节块；adapter 没声明 pngChunks 时返回 undefined（core 用默认双块）。 */
function cardChunksFor(targetId, card){
  const t = getTarget(targetId);
  const spec = (t && typeof t.pngChunks === "function") ? t.pngChunks(card) : null;
  if(!Array.isArray(spec)) return undefined;
  return spec.map(function(c){ return buildTEXtChunk(c.json, c.keyword); });
}
/** 条目内容归一比较（并入共享书去重用；与客户端 0.12.4 的 sameEntryContent 同一口径）。 */
function sameEntryContent(a, b){
  const norm = function(e){ return String((e && e.content) != null ? e.content : "").replace(/\s+/g," ").trim(); };
  const x = norm(a);
  return !!x && x === norm(b);
}

export { IMPORT_MAX_JSON_CHARS, IMPORT_MAX_ENTRIES, normalizeDraft, exportDraftFor, targetIdFromArgs, cardChunksFor, sameEntryContent };
