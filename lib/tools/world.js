/**
 * 五维世界观与卡内世界书（第 3、4 步）（0.34.0 从 lib/agent.js 拆出）。
 * 五维写入 → autoLorebook 生成条目 → 共创条目 → 改/删单条；与 lib/group-layer.js 的 worldOfData / setWorldDim / pruneWorldMirror 同口径。
 * 只做注册：返回契约（cardName / cardId / draftStatus / revDrift / sanitizeJson）由 lib/tool-envelope.js 的 makeTool 统一收口。
 */
import { nowSec, decodeEscapedText, textArg, draftsMap, legacyDshHomeDir, dshHomeDir, dataRoots, draftDirs, draftDir, safeDraftFile, draftPath, findDraftPath, loadPersistedDraftSync, writeFileAtomicSync, writeFileAtomic, persistDraftSync, draftRevOnDisk, DRAFT_BACKUP_KEEP, draftBackupDir, backupBaseOf, backupStampOf, backupRowsOf, backupHasContent, backupDraftSync, originPath, readOriginSync, writeOriginSync, draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, refreshDraftLock, draftMeta, draftStatusFor, externalChangeNotice, freshNotice, cardFingerprint, recoveredNotice, keyFor, makeEmptyCard, normalizeCardShape, sanitizeJson, sameJsonValue, assignIfChanged, getDraft, setDraft } from "../agent-runtime.js";
import { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir, estimateTokensLite, relTypeOf, relLabel, nameOfNode, normalizeGroup, dupNodeName, validateGroupOp, applyGroupOps, outgoingEdgesOf, renderRelationsSection, spliceRelations, checkGroup, readGroupRaw, listGroups, writeGroup, groupMemberIds, libraryCardsFor, resolveGroupFor, groupScope, findGroupByName, groupSummaries, assignCardToGroup, deleteGroupWithMembers, libDirs, libDir, safeLibraryId, invalidLibraryId, libraryFailure, ensureLibDir, readLibraryRaw, makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry, deleteLibraryEntry, renameLibraryEntry, patchLibraryMeta, BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry, bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor, defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion, bookEntryBrief, bookBrief, patchSharedBook, promoteSharedBook, draftBookDupes, syncDraftAfterPromote, applySharedBook, sharedBookScopeFor, sharedBookCoversDims } from "../agent-store.js";
import { workflowStatus, workflowFor, progressHint } from "../agent-workflow.js";
import { DIM_NAMES, DIM_EN, WORLD_DIM_MAX, ENTRY_CONTENT_MAX, DIM_BY_NAME, DIM_DEFAULT } from "../world-consts.js";
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END, WORLD_DIMS, WORLD_DIM_LABELS, AUTO_NAMES, isAutoEntry, looksLikeLegacyAuto, estimateTokens, lorebookTokens, contentKeyOf, stripDecorators, leadingDecorators, worldEntryOf, worldOfData, setWorldDim, pruneWorldMirror, newEntryId, assembleScope, seg, groupMetrics, lorebookMetrics, metricsBrief, worstCaseTrigger, auditLoreEntries, auditWorldEntryDrift, duplicateKeyGroups, worldDriftOf, scanSharedEntries, GROUP_CHECKS, runGroupChecks } from "../group-layer.js";
import { isRuleEntry, canonFingerprint, normalizeCanon, deriveCanonDraft, canonText, canonDigest, auditCanon, auditOpeningHooks, applyCanon, auditAnchors, CANON_KEY, CANON_ENTRY_NAME, CANON_MARK, CANON_SYSTEM_MARK, CANON_PH_NOTE, CANON_SYSTEM_NOTE, CANON_MAX_RULES, CANON_MAX_FACT, CANON_MAX_TOTAL } from "../consistency.js";
import { normalizeLock, isLockStale, lockSummary, lockBlocksDraftWrite, LOCK_OWNER_LLM, LOCK_TTL_SEC, LOCK_FILE_SUFFIX } from "../draft-lock.js";
import { validateDecorators, auditForTarget } from "../compat/index.js";
import { TIME_ANCHOR_RE, TIME_ANCHOR_ANY_RE, TIME_SYSTEM_PROMPT, TIME_POST_HISTORY, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT } from "../time-anchor.js";
import { out } from "../tool-contract.js";

export function registerWorld(tool, ctx){
  tool({
    name: "cc_patch_world",
    description: "【工作流第3步·共创·必调·先确认后写入】写入 5 维世界观（timeline/factions/geo/power/daily 至少 3 项）。**写卡前置确认同样适用**：只写用户明确提供或对相应维度明确授权“自由发挥/由你设定”的内容；用户未提及的维度/设定用 `ask_user_question` 逐项问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单；未回答且未授权的不得自行补写或为达标凑数；用户写明的内容照原样用，不得改写、替换或补充。若用户已提供世界观文档，先用 2-3 句归纳你理解的 5 维，再用 `ask_user_question` 逐项确认缺失项（例如先问“最想先展开哪一维？”，先给具体建议选项，答完再问下一项）；若世界观薄弱，用同样方式逐项问用户想写哪些维度/内容，等明确回答或授权后再填。严禁未获授权就照搬文档补满 5 维。单维上限 4000 字：超限会被**截断**并在返回里给 warning + worldTruncated（超长的年表请用 cc_add_lorebook_entries 单独成条）。重建自动条目时会**沿用**旧条目的全部人工调整：触发词、`constant`、`enabled` 与装饰器前缀（要覆盖就显式传 loreKeys / loreFlags）。⚠️ 0.42.5 起自动条目默认**不再写 `priority`**（SillyTavern 不读它，只用 insertion_order）；只有显式传 `loreFlags[dim].priority` 才写入。⚠️ 重建会重新生成条目 id，引用请用 name 或 extensions.cc_world_ref。⚠️ 若本卡已在**有共享世界书**的分组里，本工具默认**不再**往卡内抄五维骨架（那些共同设定属于共享书，卡内副本会与它双重插入）—— 要卡内副本才显式传 autoLorebook:true。调后按 workflow.next 推进（世界书结构未齐时才需要 cc_add_lorebook_entries 补条目）。返回里的 autoLoreAdded 是**本次新增**条数、autoLoreTotal 是卡内 auto 条目总数，别把后者当成本次生成。loreKeys / loreFlags 这类对象字段建议单独一次调用；参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
    parameters: {
      type:"object",
      properties:{
        timeline:{type:"string", description:"年表"},
        factions:{type:"string", description:"势力"},
        geo:{type:"string", description:"地理"},
        power:{type:"string", description:"力量体系"},
        daily:{type:"string", description:"日常"},
        autoLorebook:{type:"boolean", description:"是否基于 5 维在**卡内**自动生成 3-6 条带 @@decorator 的 lorebook 条目。**不传时**：本卡所属分组若已有共享世界书覆盖这些维度 → 不生成（避免与共享书双重插入、触发词互相打架）；否则生成。true 强制生成，false 强制不生成。多卡同组时建议不传或传 false —— 共同设定留在共享书里。"},
        loreKeys:{
          type:"object",
          description:"**强烈建议提供**：为每一维自报触发词（真实对话里用户会说的实体名），如 {\"geo\":[\"旧校舍\",\"广播室\",\"天台\"],\"factions\":[\"夜巡\",\"学生会\"]}。不给的话自动条目只能用维度名当 key —— 用户永远不会说「地理」，那几条等于死条目。",
          additionalProperties:{ type:"array", items:{type:"string"} }
        },
        loreFlags:{
          type:"object",
          description:"可选：显式覆盖某一维的条目形态（优先级高于「继承旧条目」）。如 {\"power\":{\"constant\":false,\"decorator\":\"@@depth 5\"}} 把力量体系改成命中才触发（它默认常驻，每轮都花钱）。不传时沿用旧条目的 constant / enabled / 装饰器；priority 默认不再继承（每次重建默认不写，只有显式传 loreFlags[dim].priority 才写入）。",
          additionalProperties:{ type:"object", properties:{
            constant:{type:"boolean", description:"是否常驻（每轮必插）。与装饰器自动对齐：true ⇒ @@activate，false ⇒ 去掉 @@activate"},
            priority:{type:"number", description:"优先级 0-10（AgnAI 兼容字段；SillyTavern 不读它。只有显式传这个字段时自动条目才写 priority，否则字段不存在）"},
            enabled:{type:"boolean", description:"是否启用"},
            decorator:{type:"string", description:"完整装饰器块（多行按 \\n 分隔，每行 @@ 开头）；传了就以它为准（仍会按 constant 增删 @@activate）"}
          }, additionalProperties:false }
        },
        verbose:{type:"boolean", description:"可选：true 时额外回吐整份 draft；默认只回状态与条目摘要"},
        timeLore:{type:"boolean", description:"可选（默认 false）：额外生成一条 constant 的「时间锚定」条目（每轮必插）。⚠️ 卡内世界书在 SillyTavern 里要生效，需手动 Import Card Lore，或把这条放进共享书/导出独立世界书。"},
        legacyLoreFallback:{type:"boolean", description:"可选：true 时恢复旧兜底（未给 loreKeys 的自动条目仍补本维维度名/英文别名）；默认 false —— 旧自动条目重建时清理这些泛词、保留手工实体词"},
        migrateLegacyLore:{type:"boolean", description:"可选：true 时不重建条目，只就地清理旧自动条目里的默认泛词 keys（维度名/英文别名），保留手工实体词；返回 migration {cleaned, kept, restored}"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev，避免基于过期草稿覆盖别人的修改"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const recNote = recoveredNotice(k, cur);
      cur.data.extensions = cur.data.extensions || {};
      if(args.migrateLegacyLore === true){
        const cleaned = [], kept = [], restored = [];
        const isDim = (x) => AUTO_NAMES.has(String(x)) || ["timeline","faction","geography","power","daily"].indexOf(String(x)) >= 0;
        cur.data.character_book.entries.forEach(function(e){
          if(!e || !(isAutoEntry(e) || looksLikeLegacyAuto(e)) || !Array.isArray(e.keys)) return;
          const oldKeys = e.keys.map(String); const removed = oldKeys.filter(x => isDim(x)); const remain = oldKeys.filter(x => !isDim(x));
          if(removed.length){
            e.keys = remain; cleaned.push({ name: String(e.name || ""), removed: removed }); kept.push({ name: String(e.name || ""), keys: remain });
            e.extensions = Object.assign({}, e.extensions || {}, { cc_auto_version: 2 });
          } else restored.push(String(e.name || ""));
        });
        setDraft(ctx, cur, exec);
        const wfM = await workflowFor(ctx, exec, cur);
        return { ok:true, migrated:true, migration:{ cleaned: cleaned, kept: kept, restored: restored }, draftStatus: draftStatusFor(k, cur), workflow: wfM,
          message: "已迁移旧自动条目：清理默认泛词 " + cleaned.length + " 条、无泛词可清 " + restored.length + " 条。" };
      }
      const w = worldOfData(cur.data);
      const worldTruncated = {};
      const setDim = (dim, raw) => {
        const s = textArg(raw);
        w[dim] = s.length > WORLD_DIM_MAX ? s.slice(0, WORLD_DIM_MAX) : s;
        if(s.length > WORLD_DIM_MAX) worldTruncated[dim] = { from: s.length, to: WORLD_DIM_MAX };
      };
      if(args.timeline!==undefined) setDim("timeline", args.timeline);
      if(args.factions!==undefined) setDim("factions", args.factions);
      if(args.geo!==undefined) setDim("geo", args.geo);
      if(args.power!==undefined) setDim("power", args.power);
      if(args.daily!==undefined) setDim("daily", args.daily);
      // 0.10.0：没显式传 autoLorebook 且本组共享书已覆盖这些维度 → 不在卡内生成副本（避免双重插入与触发词打架）。
      // 0.32.2：全量五维不写进 extensions.cc_world —— push 完条目后只写没有承载条目的维度，prune 仍作最终保证。
      const explicitAuto = (typeof args.autoLorebook === "boolean") ? args.autoLorebook : null;
      let shouldAuto = (explicitAuto === null) ? true : explicitAuto;
      let autoSkipped = null;
      let autoSkipReason = explicitAuto === false ? "caller-disabled" : null;
      if(explicitAuto === null){
        const cover = await sharedBookCoversDims(ctx, exec);
        if(cover.covered){ shouldAuto = false; autoSkipped = cover; autoSkipReason = "shared-book-covers-dims"; }
      }
      const autoDropped = [], prevKeysByDim = {}, prevFlagsByDim = {}, hadPrevKeys = {}, migrationCleaned = [], migrationKept = [];
      const keptDims = [], flagsKept = [];
      let autoAddedCount = 0;     // 本次真正新增的条数（Issue #9：与卡里存量分开报）
      // #16：清旧泛词时只把这一维自己的中文维度名 / 英文别名视为旧版自动追加的泛词；其它维度的词可能是手工交叉触发词，保留。
      const isDimKey = (k) => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].indexOf(String(k)) >= 0;
      const dimOwnKeys = (dim) => [DIM_NAMES[dim], DIM_EN[dim]];
      const isOwnDimKey = (dim, k) => dimOwnKeys(dim).indexOf(String(k)) >= 0;
      if(shouldAuto){
        cur.data.character_book.entries = cur.data.character_book.entries.filter(e => {
          if(isAutoEntry(e) || looksLikeLegacyAuto(e)){
            autoDropped.push(String(e.name||""));
            // 旧数据没有 cc_world_ref，按条目名（维度名）反查维度 key
            const ref = (e.extensions && e.extensions.cc_world_ref) || DIM_BY_NAME[String(e.name||"")] || null;
            const keys = Array.isArray(e.keys) ? e.keys.map(String).filter(Boolean) : [];
            if(ref && WORLD_DIMS.indexOf(ref) >= 0){
              prevFlagsByDim[ref] = {
                constant: e.constant === true,
                enabled: e.enabled !== false,
                decor: leadingDecorators(e.content),
              };
            }
            if(ref && WORLD_DIMS.indexOf(ref) >= 0){
              prevKeysByDim[ref] = keys; hadPrevKeys[ref] = true;   // 0.45.0：空 keys 也记 —— 已迁移过，重建不再补回泛词
              if(keys.some(x => !isOwnDimKey(ref, x))) keptDims.push(ref);
            }
            return false;
          }
          return true;
        });
        // 重新计算 insertion_order 保持连续（手动条目保留相对顺序）
        cur.data.character_book.entries.forEach((e, i) => e.insertion_order = i);
        const dimKeys = (dim) => {
          const raw = (args.loreKeys && Array.isArray(args.loreKeys[dim])) ? args.loreKeys[dim].map(String).map(s=>s.trim()).filter(Boolean) : [];
          const out = raw.slice();
          const addKey = (k) => { if(k && out.indexOf(k) < 0) out.push(k); };
          const prev = prevKeysByDim[dim] || []; const hadPrev = hadPrevKeys[dim] === true;
          const removed = hadPrev ? prev.filter(k => isDimKey(k)) : [];
          if(removed.length) migrationCleaned.push({ dim: dim, name: DIM_NAMES[dim], removed: removed });
          if(raw.length){
            // #12/#16：显式给词时清掉所有维度默认词（中文名/英文别名），只留真正的人工词
            prev.forEach(k => { if(!isDimKey(k)) addKey(k); });
          } else {
            // 0.45.0（Issue #20）：保留手工实体词；旧自动条目重建默认不再补回维度名/英文别名（迁移掉旧泛词）。
            // 只有全新生成的维度（没有旧自动条目）或 legacyLoreFallback:true 才走旧的维度名兜底。
            const manual = prev.filter(k => !isDimKey(k));
            manual.forEach(addKey);
            if(hadPrev) migrationKept.push({ dim: dim, name: DIM_NAMES[dim], keys: manual });
            if(!hadPrev || args.legacyLoreFallback === true){ addKey(DIM_NAMES[dim]); addKey(DIM_EN[dim]); }
          }
          return out.slice(0, 24);
        };
        const dimFlags = (dim) => {
          const def = DIM_DEFAULT[dim];
          const old = prevFlagsByDim[dim] || null;
          const ov = (args.loreFlags && args.loreFlags[dim] && typeof args.loreFlags[dim] === "object" && !Array.isArray(args.loreFlags[dim]))
            ? args.loreFlags[dim] : {};
          let constant = old ? old.constant : def.constant;
          let enabled = old ? old.enabled : true;
          if(typeof ov.constant === "boolean") constant = ov.constant;
          if(typeof ov.enabled === "boolean") enabled = ov.enabled;
          const priority = (typeof ov.priority === "number" && isFinite(ov.priority))
            ? Math.max(0, Math.min(10, Math.round(ov.priority))) : undefined;
          let decor;
          if(typeof ov.decorator === "string"){
            decor = ov.decorator.split("\n").map(s => s.trim()).filter(s => s.slice(0, 2) === "@@");
          } else if(old && old.decor.length){
            decor = old.decor.slice();
          } else {
            decor = def.decor.slice();
          }
          // 与 constant 对齐（`@@activate` 必须**无值**，见 0.13.0 的 CCv3 规范说明）
          decor = decor.filter(line => line !== "@@activate" || constant);
          if(constant && decor.indexOf("@@activate") < 0) decor.unshift("@@activate");
          if(!decor.length) decor = constant ? ["@@activate"] : def.decor.slice();
          const nonDefault = !old
            ? false
            : (old.constant !== def.constant
              || !old.enabled
              || old.decor.join("\n") !== def.decor.join("\n"));
          return { constant, priority, enabled, decor, nonDefault: nonDefault && !ov.decorator };
        };
        const push=(dim, body)=>{
          const f = dimFlags(dim);
          const content = f.decor.join("\n") + (f.decor.length ? "\n" : "") + body;
          const entry = {
            keys: dimKeys(dim),
            content, enabled: f.enabled, insertion_order: cur.data.character_book.entries.length,
            case_sensitive:false, use_regex:false, constant: f.constant, name: DIM_NAMES[dim],
            id: newEntryId(cur.data.character_book.entries), cc_auto:true,
            extensions:{ cc_auto:true, cc_world_ref: dim, cc_auto_version: 2 },
          };
          if(typeof f.priority === "number") entry.priority = f.priority;
          cur.data.character_book.entries.push(entry);
          autoAddedCount++;
          if(f.nonDefault) flagsKept.push(dim);
        };
        if(w.timeline) push("timeline", w.timeline);
        if(w.factions) push("factions", w.factions);
        if(w.geo) push("geo", w.geo);
        if(w.power) push("power", w.power);
        if(w.daily) push("daily", w.daily);
      }
      let timeLoreAdded = false;
      if(args.timeLore === true){
        const TIME_LORE_NAME = "时间锚定";
        const has = cur.data.character_book.entries.some(e => e && String(e.name || "") === TIME_LORE_NAME);
        if(!has){
          cur.data.character_book.entries.push({
            keys: [], content: "@@position after_desc\n" + TIME_LORE_PROMPT,
            enabled: true, insertion_order: cur.data.character_book.entries.length,
            case_sensitive: false, use_regex: false, constant: true, name: TIME_LORE_NAME,
            id: newEntryId(cur.data.character_book.entries),
            extensions: {},
          });
          timeLoreAdded = true;
        }
      }
      {
        const nextWorld = {};
        const prevWorld = (cur.data.extensions && typeof cur.data.extensions.cc_world === "object" && cur.data.extensions.cc_world) || {};
        Object.keys(prevWorld).forEach(k => { if(WORLD_DIMS.indexOf(k) < 0) nextWorld[k] = prevWorld[k]; });
        WORLD_DIMS.forEach(dim => {
          if(worldEntryOf(cur.data, dim)) return;                       // 已有承载条目 → 不写
          if(String(w[dim] || "").trim()) nextWorld[dim] = w[dim];      // 没有 → 它是唯一存储
        });
        cur.data.extensions = cur.data.extensions || {};
        if(Object.keys(nextWorld).length) cur.data.extensions.cc_world = nextWorld;
        else delete cur.data.extensions.cc_world;
      }
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur, { full: args.verbose === true });
      const autoEntries = cur.data.character_book.entries.filter(isAutoEntry);
      const warnings = [];
      if(recNote) warnings.push(recNote);
      // 0.29.5（Issue #8）：截断必须说出来 —— 面板里看到的是截断后的文本，用户不会自己发现少了结尾。
      const truncatedDims = Object.keys(worldTruncated);
      if(truncatedDims.length){
        warnings.push("五维里有 " + truncatedDims.length + " 项超过单维上限 " + WORLD_DIM_MAX + " 字，**结尾已被截断**："
          + truncatedDims.map(dim => (WORLD_DIM_LABELS[dim] || dim) + "（" + worldTruncated[dim].from + "→" + WORLD_DIM_MAX + " 字）").join("、")
          + "。超出部分没有进卡：要么把该维度精简到 " + WORLD_DIM_MAX + " 字内（推荐，auto 条目是原文照搬），"
          + "要么把细节挪进单独的 cc_add_lorebook_entries 条目。");
      }
      // 判据与 cc_lint_lorebook 的 dim-only-keys 同口径：**全部** keys 都是维度名才算死条目。
      // （0.29.5 起重建会保留手工触发词，所以「有 auto 条目」不再等于「全是维度名」）
      const autoDimOnly = autoEntries.filter(e => Array.isArray(e.keys) && e.keys.length && e.keys.every(isDimKey));
      // 0.42.1（#12/#15）：按实际条目判断，不再以「本次有没有传 loreKeys」一刀切 —— 其余维度兜底照实警告。
      if(autoDimOnly.length){
        warnings.push("自动生成的 " + autoDimOnly.length + " 条世界书条目只用了维度名当触发词（年表/timeline 这类），真实对话几乎不会命中。建议用 cc_update_lorebook_entry 改成用户会说的实体名（如「旧校舍」「广播室」），或下次调用 cc_patch_world 时带上 loreKeys。");
      }
      const migratedEmpty = autoEntries.filter(e => Array.isArray(e.keys) && e.keys.length === 0 && !e.constant);
      if(migratedEmpty.length) warnings.push("旧卡自动条目已清洗维度名兜底：" + migratedEmpty.length + " 条非常驻条目当前 keys 为空（不会被普通对话误触发）：" + migratedEmpty.map(e => String(e.name||"")).join("、") + "；请让用户给出实体触发词后用 cc_patch_world loreKeys / cc_update_lorebook_entry 补上（需要旧兜底可传 legacyLoreFallback:true）。");
      const sharedLoreKeys = (() => {
        if(!args.loreKeys || typeof args.loreKeys !== "object") return [];
        const seen = new Map();
        Object.keys(args.loreKeys).forEach(dim => {
          (Array.isArray(args.loreKeys[dim]) ? args.loreKeys[dim] : []).forEach(raw => {
            const key = String(raw).trim();
            if(!key) return;
            if(!seen.has(key)) seen.set(key, []);
            if(seen.get(key).indexOf(dim) < 0) seen.get(key).push(dim);
          });
        });
        return [...seen.entries()].filter(pair => pair[1].length > 1).map(pair => pair[0] + "(" + pair[1].join("/") + ")");
      })();
      if(shouldAuto && sharedLoreKeys.length){
        warnings.push("这些触发词被同时分给了多个维度：" + sharedLoreKeys.join("、") + " —— 用户一句话提到它们会**同时触发多条**，token 消耗成倍叠加。建议一个实体只留给最贴切的那个维度。");
      }
      // N2（0.7.0）：自动条目的 content 是五维**原文照搬**，维度写得越细，单次命中越贵。
      const heavyAuto = autoEntries.filter(e => estimateTokens(e.content) > 400);
      if(heavyAuto.length){
        warnings.push("有 " + heavyAuto.length + " 条自动条目的内容超过 400 token（" + heavyAuto.map(e => String(e.name||"")).join("、") + "）：auto 条目的 content 是五维原文照搬，写多细就多重，每次命中都会吃这么多上下文。可用 cc_update_lorebook_entry 精炼成摘要，或把对应维度缩短。");
      }
      const res = { ok:true, worldFilled: wf.worldFilled, loreCount: wf.loreCount,
        canonDigest: canonDigest(cur),
        autoLoreAdded: autoAddedCount,
        autoLoreTotal: autoEntries.length,
        autoLoreReplaced: autoDropped.length,
        autoLoreKeysKept: keptDims.length,
        autoLoreFlagsKept: flagsKept.length,
        autoLoreFlagsKeptDims: flagsKept,
        migration: (migrationCleaned.length || migrationKept.length) ? { cleaned: migrationCleaned, kept: migrationKept, restored: [] } : null,
        autoLoreSkipped: !!autoSkipReason,
        autoLoreSkipReason: autoSkipReason,
        worldTruncated,
        timeLore: timeLoreAdded,
        sharedLoreKeys, heavyAutoEntries: heavyAuto.length,
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已写入五维（" + wf.worldFilled + "/5），"
          + (shouldAuto
            ? "自动生成 " + autoAddedCount + " 条基础条目"
              + (keptDims.length ? "（" + keptDims.length + " 条沿用了原先手工改过的触发词）" : "")
              + (flagsKept.length ? "（" + flagsKept.length + " 条沿用了原先的常驻/启用/装饰器设置）" : "")
            : autoSkipReason === "caller-disabled"
              ? "按调用方要求（autoLorebook:false）**没有**生成卡内条目"
              : "本组共享世界书已覆盖这些维度，**没有**在卡内生成副本（要卡内副本请显式传 autoLorebook:true）")
          + "。" };
      if(autoSkipped){
        warnings.push("本卡所属分组已有共享世界书「" + (autoSkipped.bookName || "未命名") + "」，其中 "
          + autoSkipped.count + " 条覆盖了 年表/势力/地理/力量体系/日常 —— 本次**没有**在卡内生成基础条目："
          + "卡内副本会在群聊里与共享书双重插入，触发词也会互相打架（组体检会报「卡内条目与共享书逐字重复」和「跨卡触发词冲突」两类问题）。"
          + "确实需要卡内副本时显式传 autoLorebook:true；之后按 workflow.next 推进（结构未齐才补条目）。");
      }
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_add_lorebook_entries",
    description: "【工作流第4步·按需·先确认后写入】只在世界书结构未齐（合计 <5 条）或用户明确想补条目时调用：添加 1-5 条 Lorebook，补到至少 5 条（年表/势力/地理/力量/日常各 1，至少 1 条 constant，@@decorator）；自动条目已满足结构（合计 ≥5 条）且用户未提出补充时不要为凑数硬补。**写卡前置确认同样适用**：只写用户明确提供或对相应内容明确授权“自由发挥/由你设定”的条目、触发词、常驻偏好与彩蛋；未提及的用 `ask_user_question` 逐项问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单；未回答且未授权的不得自行补写或为凑条数编造；用户写明的内容照原样用，不得改写、替换或补充。调用前用同样方式逐项确认要写的触发词、常驻条目、彩蛋等，等明确回答或授权后再生成。必须在五维之后调用；结构未齐时先于问候语补足（结构已齐可直接进入下一步），禁止一次性无授权批量生成。条目较多时分成多次调用（一次 1-2 条）；参数必须是严格合法的 JSON（数组元素之间不写尾逗号，最后一个元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
    parameters: {
      type:"object",
      properties:{
        entries:{
          type:"array", minItems:1, maxItems:5,
          items:{
            type:"object",
            properties:{
              name:{type:"string", description:"条目标题"},
              keys:{type:"array", items:{type:"string"}, description:"触发关键词，为空且 constant=true 时为常驻条目"},
              content:{type:"string", description:"正文，可在开头写 @@decorator 行：@@position after_desc|scenario（插入位置）、@@depth N（插入深度）、@@activate（常驻，无值）、@@dont_activate 等。也支持 CBS 占位符：{{char}}、{{user}}、{{random::甲::乙}}、{{roll::1d6}}；键为空且 constant=true 时这条每轮必插"},
              constant:{type:"boolean", description:"是否为常驻条目"},
              use_regex:{type:"boolean", description:"keys 是否按正则匹配"},
              priority:{type:"number", description:"可选 0-10（AgnAI 兼容字段；仅显式传入才写，默认不写；移除已有字段用 cc_update_lorebook_entry 的 removePriority）"},
              skipCoverage:{type:"boolean", description:"可选：这条是**触发型设定**（聊到才插入、不需要每轮注入铁律）时传 true，避免被 canon-coverage-gap 一直提示；设定型（需要常驻铁律）才留空"}
            },
            required:["content"],
            additionalProperties:false
          }
        },
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev"}
      },
      required:["entries"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const recNote = recoveredNotice(k, cur);
      // 0.13.0：装饰器按 CCv3 规范校验（@@position 值域 / @@activate 不能带值 / @@depth 必须是整数 …）。
      // 只警告、不拒绝 —— 先让模型把内容写进来，再由 lint / 用户修正；断言式拒绝会让弱模型整轮卡死。
      const decoratorWarnings = [];
      args.entries.forEach(function(e){
        const content = textArg(e.content).slice(0,5000);
        const entryName = textArg(e.name||"未命名").slice(0,60);
        validateDecorators(content).issues.forEach(function(it){
          decoratorWarnings.push("世界书条目「" + entryName + "」" + it.message);
        });
        cur.data.character_book.entries.push(Object.assign({
          keys: Array.isArray(e.keys)? e.keys.map(textArg): [],
          content,
          enabled:true,
          insertion_order: cur.data.character_book.entries.length,
          case_sensitive:false,
          use_regex: !!e.use_regex,
          constant: !!e.constant,
          name: entryName,
          id: newEntryId(cur.data.character_book.entries)
        }, e.skipCoverage === true ? { skipCoverage: true } : {}, typeof e.priority === "number" ? { priority: e.priority } : {}));
      });
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur);
      const warnings = [];
      if(recNote) warnings.push(recNote);
      decoratorWarnings.forEach(function(w){ warnings.push(w); });
      const res = { ok:true, added: args.entries.length, loreCount: wf.loreCount, manualLoreCount: wf.manualLoreCount,
        canonDigest: canonDigest(cur),
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已新增 " + args.entries.length + " 条世界书条目（共 " + wf.loreCount + " 条，其中共创 " + wf.manualLoreCount + " 条）。" };
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_delete_lorebook_entries",
    description: "【Lorebook 管理】按 id 或 name 删除条目（用于清理过时条目，autoLorebook 已自动覆盖旧自动条目，手动条目需显式删除）。至少提供 ids 或 names 之一。",
    parameters: {
      type:"object",
      properties:{
        ids:{type:"array", items:{type:"number"}, description:"要删除的条目 id 列表"},
        names:{type:"array", items:{type:"string"}, description:"要删除的条目 name 列表（精确匹配）"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const before = draftStatusFor(k, cur);
      const beforeRec = recoveredNotice(k, cur);
      const beforeCount = cur.data.character_book.entries.length;
      const idSet = new Set(Array.isArray(args.ids)? args.ids.map(Number): []);
      const nameSet = new Set(Array.isArray(args.names)? args.names.map(String): []);
      if(idSet.size===0 && nameSet.size===0) return { ok:false, error:"请提供 ids 或 names" };
      const returnedDims = [];
      cur.data.character_book.entries.forEach(e => {
        if(!e || !(e.extensions && e.extensions.cc_world_ref)) return;
        if(!idSet.has(e.id) && !nameSet.has(e.name)) return;
        const dim = String(e.extensions.cc_world_ref);
        if(WORLD_DIMS.indexOf(dim) < 0) return;
        cur.data.extensions = cur.data.extensions || {};
        const w = (cur.data.extensions.cc_world && typeof cur.data.extensions.cc_world === "object") ? cur.data.extensions.cc_world : {};
        w[dim] = stripDecorators(e.content);
        cur.data.extensions.cc_world = w;
        returnedDims.push(dim);
      });
      cur.data.character_book.entries = cur.data.character_book.entries.filter(e => !idSet.has(e.id) && !nameSet.has(e.name));
      // 重排 insertion_order
      cur.data.character_book.entries.forEach((e,i)=> e.insertion_order=i);
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur);
      const deleted = beforeCount - wf.loreCount;
      const warnings = [];
      if(beforeRec) warnings.push(beforeRec);
      const res = { ok:true, deleted, loreCount: wf.loreCount, manualLoreCount: wf.manualLoreCount,
        // 0.31.0：这一维的正文已退回 extensions.cc_world（不再随条目一起被删），返回里说清楚
        worldReturned: returnedDims,
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已删除 " + deleted + " 条世界书条目（剩 " + wf.loreCount + " 条，其中共创 " + wf.manualLoreCount + " 条）。"
          + (returnedDims.length ? "其中 " + returnedDims.length + " 条是五维条目：正文已退回五维（" + returnedDims.join("/") + "），不会随条目一起丢失；要重新生成卡内条目，下次 cc_patch_world 传 loreFlags/autoLorebook 即可。" : "")
          };
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_update_lorebook_entry",
    description: "【Lorebook 管理】按 id 更新单条条目（content/keys/name 等），用于修正过时内容而非整批重建。**改由 cc_patch_world 生成的五维条目（extensions.cc_world_ref）就是改五维**：工坊五维面板与对话插入读的是同一条正文，改完即同步（旧版残留的第二份会在保存时自动清掉）；要整维重写仍用 cc_patch_world。content 单条上限 5000 字，超限截断并在返回里给 warning。",
    parameters: {
      type:"object",
      properties:{
        id:{type:"number", description:"要更新的条目 id（必填）"},
        name:{type:"string", description:"新标题"},
        keys:{type:"array", items:{type:"string"}, description:"新触发词"},
        content:{type:"string", description:"新正文（含 @@decorator）"},
        enabled:{type:"boolean"},
        constant:{type:"boolean"},
        use_regex:{type:"boolean"},
        priority:{type:"number", description:"可选：0-10；不传保持原值"},
        removePriority:{type:"boolean", description:"可选：true 时删除该条目的 priority 字段（清理旧手动条目；与数字 priority 同传时以移除为准）"},
        skipCoverage:{type:"boolean", description:"可选：true = 这条不需要进设定铁律（触发型设定）；false = 恢复要求覆盖"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev"}
      },
      required:["id"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const recNote = recoveredNotice(k, cur);
      const e = cur.data.character_book.entries.find(x=> x.id===args.id);
      if(!e) return { ok:false, error:"未找到 id="+args.id };
      const changed = [];
      if(args.name!==undefined) assignIfChanged(e, "name", textArg(args.name).slice(0,60), changed);
      if(Array.isArray(args.keys)) assignIfChanged(e, "keys", args.keys.map(textArg), changed);
      let contentTruncated = null;
      if(args.content!==undefined){
        const rawContent = textArg(args.content);
        if(rawContent.length > ENTRY_CONTENT_MAX) contentTruncated = { from: rawContent.length, to: ENTRY_CONTENT_MAX };
        assignIfChanged(e, "content", rawContent.slice(0, ENTRY_CONTENT_MAX), changed);
      }
      if(args.enabled!==undefined) assignIfChanged(e, "enabled", !!args.enabled, changed);
      if(args.constant!==undefined) assignIfChanged(e, "constant", !!args.constant, changed);
      if(args.use_regex!==undefined) assignIfChanged(e, "use_regex", !!args.use_regex, changed);
      if(args.removePriority === true || args.priority === null){
        if(Object.prototype.hasOwnProperty.call(e, "priority")){ delete e.priority; changed.push("priority"); }
      } else if(typeof args.priority==="number") assignIfChanged(e, "priority", args.priority, changed);
      // 0.19.2：入口级开关 —— 触发型设定本来就不需要每轮注入铁律，不该永远挂着 coverage-gap。
      if(args.skipCoverage!==undefined){
        const want = args.skipCoverage === true;
        const has = e.skipCoverage === true;
        if(want !== has){
          if(want) e.skipCoverage = true; else delete e.skipCoverage;
          changed.push("skipCoverage");
        }
      }
      const worldRef = (e.extensions && e.extensions.cc_world_ref) || "";
      let worldAligned = false;
      if(args.content!==undefined && worldRef && WORLD_DIMS.indexOf(worldRef) >= 0){
        const wrapped = (cur.data.extensions && cur.data.extensions.cc_world && typeof cur.data.extensions.cc_world === "object")
          ? cur.data.extensions.cc_world : null;
        const nextBody = stripDecorators(String(e.content || ""));
        if(wrapped && wrapped[worldRef] !== undefined && String(wrapped[worldRef]) !== nextBody){
          wrapped[worldRef] = nextBody;
          worldAligned = true;
        }
      }
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur);
      const warnings = [];
      if(recNote) warnings.push(recNote);
      if(contentTruncated){
        warnings.push("content 超过 " + ENTRY_CONTENT_MAX + " 字上限，已截断（" + contentTruncated.from + "→" + ENTRY_CONTENT_MAX
          + " 字）：结尾内容没有进卡，建议拆成多条或精简正文。");
      }
      // 0.13.0：更新正文时同样按 CCv3 规范校验装饰器值域（同 add；只警告、不拒绝）
      if(args.content!==undefined){
        validateDecorators(e.content).issues.forEach(function(it){
          warnings.push("条目「" + String(e.name||"") + "」" + it.message);
        });
      }
      const res = { ok:true, entry:e, changed, loreCount: wf.loreCount,
        worldRef: worldRef || null, worldAligned, contentTruncated,
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已更新条目「" + String(e.name||"") + "」（" + changed.join("/") + "）。"
          // 0.32.2：这条是五维条目时明确说「面板会跟着变」，取代以前那句（已不成立的）「回写了 cc_world」
          + (worldRef ? "这是五维「" + (WORLD_DIM_LABELS[worldRef] || worldRef) + "」的承载条目 —— 工坊五维面板读的就是这条正文，无需另外再改五维。"
            + (worldAligned ? "（旧版残留的第二份已对齐，保存时会被清掉。）" : "") : "")
          };
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });
}
