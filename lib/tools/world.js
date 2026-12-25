/**
 * 五维世界观与卡内世界书（第 3、4 步）（0.34.0 从 lib/agent.js 拆出）。
 *
 * 五维写入 → autoLorebook 生成条目 → 共创条目 → 改/删单条。与 lib/group-layer.js 的 worldOfData / setWorldDim / pruneWorldMirror 是同一套存储口径。
 *
 * 只做注册：返回契约（cardName / cardId / draftStatus / revDrift / sanitizeJson）由
 * lib/tool-envelope.js 的 makeTool 统一收口，别在这里重复包一层。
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
    description: "【工作流第3步·共创·必调·先确认后写入】写入 5 维世界观（timeline/factions/geo/power/daily 至少 3 项）。**写卡前置确认同样适用**：只写用户明确提供或对相应维度明确授权“自由发挥/由你设定”的内容；用户未提及的维度/设定用 `ask_user_question` 逐项问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单；未回答且未授权的不得自行补写或为达标凑数；用户写明的内容照原样用，不得改写、替换或补充。若用户已提供世界观文档，先用 2-3 句归纳你理解的 5 维，再用 `ask_user_question` 逐项确认缺失项（例如先问“最想先展开哪一维？”，先给具体建议选项，答完再问下一项）；若世界观薄弱，用同样方式逐项问用户想写哪些维度/内容，等明确回答或授权后再填。严禁未获授权就照搬文档补满 5 维。单维上限 4000 字：超限会被**截断**并在返回里给 warning + worldTruncated（超长的年表请用 cc_add_lorebook_entries 单独成条）。重建自动条目时会**沿用**旧条目的全部人工调整：触发词、`constant`、`priority`、`enabled` 与装饰器前缀（要覆盖就显式传 loreKeys / loreFlags）。⚠️ 重建会重新生成条目 id，引用请用 name 或 extensions.cc_world_ref。⚠️ 若本卡已在**有共享世界书**的分组里，本工具默认**不再**往卡内抄五维骨架（那些共同设定属于共享书，卡内副本会与它双重插入）—— 要卡内副本才显式传 autoLorebook:true。调后下一步是 cc_add_lorebook_entries。返回里的 autoLoreAdded 是**本次新增**条数、autoLoreTotal 是卡内 auto 条目总数，别把后者当成本次生成。loreKeys / loreFlags 这类对象字段建议单独一次调用；参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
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
          description:"可选：显式覆盖某一维的条目形态（优先级高于「继承旧条目」）。如 {\"power\":{\"constant\":false,\"decorator\":\"@@depth 5\"}} 把力量体系改成命中才触发（它默认常驻，每轮都花钱）。不传时沿用旧条目的 constant / priority / enabled / 装饰器。",
          additionalProperties:{ type:"object", properties:{
            constant:{type:"boolean", description:"是否常驻（每轮必插）。与装饰器自动对齐：true ⇒ @@activate，false ⇒ 去掉 @@activate"},
            priority:{type:"number", description:"优先级 0-10（其他客户端会读）"},
            enabled:{type:"boolean", description:"是否启用"},
            decorator:{type:"string", description:"完整装饰器块（多行按 \\n 分隔，每行 @@ 开头）；传了就以它为准（仍会按 constant 增删 @@activate）"}
          }, additionalProperties:false }
        },
        verbose:{type:"boolean", description:"可选：true 时额外回吐整份 draft；默认只回状态与条目摘要"},
        timeLore:{type:"boolean", description:"可选（默认 false）：额外生成一条 constant 的「时间锚定」条目（每轮必插）。⚠️ 卡内世界书在 SillyTavern 里要生效，需手动 Import Card Lore，或把这条放进共享书/导出独立世界书。"},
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
      // 0.31.0（双源合并第 2 步）：五维的**全量**来源是派生读值，不是 cc_world ——
      // 保存自愈之后，已由承载条目代表的维度会从 cc_world 里摘掉，那时再 `|| {}`
      // 就会把其余维度当成「没填」，重建时直接删光它们的条目（本版实测红过一次）。
      const w = worldOfData(cur.data);
      // 0.29.5（Issue #8）：单维超长不再**静默** slice —— 此前 1000 字上限没有任何提示，
      // 面板里显示截断后的文本、看起来一切正常，用户永远不知道结尾丢了。
      const worldTruncated = {};
      const setDim = (dim, raw) => {
        const s = textArg(raw);
        if(s.length > WORLD_DIM_MAX){
          w[dim] = s.slice(0, WORLD_DIM_MAX);
          worldTruncated[dim] = { from: s.length, to: WORLD_DIM_MAX };
        } else w[dim] = s;
      };
      if(args.timeline!==undefined) setDim("timeline", args.timeline);
      if(args.factions!==undefined) setDim("factions", args.factions);
      if(args.geo!==undefined) setDim("geo", args.geo);
      if(args.power!==undefined) setDim("power", args.power);
      if(args.daily!==undefined) setDim("daily", args.daily);
      // 0.32.2（第 2 步的字面版）：这里**不再**把全量五维写进 `extensions.cc_world`。
      // 以前是「先写全量、再让 setDraft 的 pruneWorldMirror 摘掉」—— 行为对，但落盘前有一瞬间
      // 是两份，而且读代码的人看不出「一条正文只存一处」。现在改成 push 完条目后**只写没有承载
      // 条目的维度**（见下面的 keepOnlyUnbackedDims），prune 仍作最终保证。
      // 0.10.0：默认值必须看得见「组里已经有什么」——
      // 没显式传 autoLorebook 时，若本卡所属分组的共享书已覆盖这些维度，就**不在卡内生成副本**：
      // 用户只想改五维里的一个字，不该被抄回整套骨架（那会抵消共享书的去重价值，并立刻踩
      // 「卡内与书逐字重复」+「跨卡触发词冲突」两条检查）。显式 true / false 一律照办。
      const explicitAuto = (typeof args.autoLorebook === "boolean") ? args.autoLorebook : null;
      let shouldAuto = (explicitAuto === null) ? true : explicitAuto;
      let autoSkipped = null;
      // 0.29.5（Issue #9）：跳过原因要能区分「共享书已覆盖」与「调用方显式关闭」——
      // 此前显式 false 时 autoLoreSkipped 仍是 false，调用方看不出参数到底生没生效。
      let autoSkipReason = null;
      if(explicitAuto === false) autoSkipReason = "caller-disabled";
      if(explicitAuto === null){
        const cover = await sharedBookCoversDims(ctx, exec);
        if(cover.covered){ shouldAuto = false; autoSkipped = cover; autoSkipReason = "shared-book-covers-dims"; }
      }
      const autoDropped = [];
      const prevKeysByDim = {};   // 重建前每条旧 auto 条目的 keys（按维度 key）
      const prevFlagsByDim = {};  // 重建前旧条目的 constant / priority / enabled / 装饰器块（Issue #10）
      const keptDims = [];        // keys 曾手工改过、本次重建已保留的维度
      const flagsKept = [];       // constant / priority / enabled / 装饰器为非默认值、本次已继承的维度
      let autoAddedCount = 0;     // 本次真正新增的条数（Issue #9：与卡里存量分开报）
      const isDimKey = (k) => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].indexOf(String(k)) >= 0;
      if(shouldAuto){
        // 移除先前由 autoLorebook 生成的旧条目（保留手动条目）。
        // ⚠️ 0.5.0 修：旧数据没有 cc_auto 标记时**不能只按名字删** —— 用户手工建的、恰好叫「日常」的条目
        // 会被静默吃掉（LLM 侧实测之外的源码复核发现）。现在额外要求内容确实是自动格式（@@ 开头或英文维度 key）。
        // ⚠️ 0.29.5（Issue #8）：丢弃旧条目前先把它们的 keys 记下来 —— 重建时优先沿用，
        // 不再把手工改成实体词的触发词一律重置回维度名（0.6.0 只是警告「会丢」，现在是不丢）。
        cur.data.character_book.entries = cur.data.character_book.entries.filter(e => {
          if(isAutoEntry(e) || looksLikeLegacyAuto(e)){
            autoDropped.push(String(e.name||""));
            // 旧数据没有 cc_world_ref，按条目名（维度名）反查维度 key
            const ref = (e.extensions && e.extensions.cc_world_ref) || DIM_BY_NAME[String(e.name||"")] || null;
            const keys = Array.isArray(e.keys) ? e.keys.map(String).filter(Boolean) : [];
            // Issue #10：除了 keys，还要记住用户手工调过的**其余意图字段** ——
            // 否则「为了省 token 把 power 改成非常驻」会在一次无关重建后静默复活。
            if(ref && WORLD_DIMS.indexOf(ref) >= 0){
              prevFlagsByDim[ref] = {
                constant: e.constant === true,
                priority: (typeof e.priority === "number") ? e.priority : null,
                enabled: e.enabled !== false,
                decor: leadingDecorators(e.content),
              };
            }
            if(ref && WORLD_DIMS.indexOf(ref) >= 0 && keys.length){
              prevKeysByDim[ref] = keys;
              const defaults = [DIM_NAMES[ref], DIM_EN[ref]];
              if(keys.length !== defaults.length || keys.some((x, i) => x !== defaults[i])) keptDims.push(ref);
            }
            return false;
          }
          return true;
        });
        // 重新计算 insertion_order 保持连续（手动条目保留相对顺序）
        cur.data.character_book.entries.forEach((e, i) => e.insertion_order = i);
        // 触发词优先级（0.29.5）：模型本次自报的 loreKeys > 该维度**原先的** keys（保手工整理）> 维度名兜底。
        // 0.42.1（Issue #12）：**显式传了 loreKeys 的维度不再附加维度名/英文别名**——
        // 以前不管传没传都无条件 addKey(维度名/英文名)，于是「日常」「daily」「power」「timeline」
        // 这类普通词会把设定拖进正常闲聊的 prompt。显式给出的维度只保留 loreKeys + 旧条目里
        // 人工改过的非维度词；没给的维度才退回「旧 keys + 维度名/英文名」兜底。
        const dimKeys = (dim) => {
          const raw = (args.loreKeys && Array.isArray(args.loreKeys[dim])) ? args.loreKeys[dim].map(String).map(s=>s.trim()).filter(Boolean) : [];
          const out = raw.slice();
          const addKey = (k) => { if(k && out.indexOf(k) < 0) out.push(k); };
          if(raw.length){
            (prevKeysByDim[dim] || []).forEach(k => { if(!isDimKey(k)) addKey(k); });
          } else {
            (prevKeysByDim[dim] || []).forEach(addKey);
            addKey(DIM_NAMES[dim]); addKey(DIM_EN[dim]);
          }
          return out.slice(0, 24);
        };
        /**
         * 这一维最终的 `{ constant, priority, enabled, decor }`。
         *
         * 优先级（0.29.7，Issue #10）：`loreFlags[dim]` 显式覆盖 > **旧条目** > `DIM_DEFAULT`。
         * `constant` 与装饰器必须对齐：常驻的条目必须有 `@@activate`，非常驻的不能带它
         * —— 两者在 ST 里是两处独立判定，只改一处等于没改。
         */
        const dimFlags = (dim) => {
          const def = DIM_DEFAULT[dim];
          const old = prevFlagsByDim[dim] || null;
          const ov = (args.loreFlags && args.loreFlags[dim] && typeof args.loreFlags[dim] === "object" && !Array.isArray(args.loreFlags[dim]))
            ? args.loreFlags[dim] : {};
          let constant = old ? old.constant : def.constant;
          let priority = (old && old.priority != null) ? old.priority : def.priority;
          let enabled = old ? old.enabled : true;
          if(typeof ov.constant === "boolean") constant = ov.constant;
          if(typeof ov.priority === "number" && isFinite(ov.priority)) priority = Math.max(0, Math.min(10, Math.round(ov.priority)));
          if(typeof ov.enabled === "boolean") enabled = ov.enabled;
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
              || (old.priority != null && old.priority !== def.priority)
              || !old.enabled
              || old.decor.join("\n") !== def.decor.join("\n"));
          return { constant, priority, enabled, decor, nonDefault: nonDefault && !ov.decorator };
        };
        const push=(dim, body)=>{
          const f = dimFlags(dim);
          const content = f.decor.join("\n") + (f.decor.length ? "\n" : "") + body;
          cur.data.character_book.entries.push({
            keys: dimKeys(dim),
            content, enabled: f.enabled, insertion_order: cur.data.character_book.entries.length,
            case_sensitive:false, use_regex:false, constant: f.constant, name: DIM_NAMES[dim], priority: f.priority,
            id: newEntryId(cur.data.character_book.entries), cc_auto:true,
            extensions:{ cc_auto:true, cc_world_ref: dim },
          });
          autoAddedCount++;
          if(f.nonDefault) flagsKept.push(dim);
        };
        if(w.timeline) push("timeline", w.timeline);
        if(w.factions) push("factions", w.factions);
        if(w.geo) push("geo", w.geo);
        if(w.power) push("power", w.power);
        if(w.daily) push("daily", w.daily);
      }
      // 0.17.0：可选的时间锚定常驻条目（constant，每轮必插）。放 `@@position after_desc`
      // （ST 的 after char defs），不与 Character's Note（@Depth 4）抢同一注入深度。
      let timeLoreAdded = false;
      if(args.timeLore === true){
        const TIME_LORE_NAME = "时间锚定";
        const has = cur.data.character_book.entries.some(e => e && String(e.name || "") === TIME_LORE_NAME);
        if(!has){
          cur.data.character_book.entries.push({
            keys: [], content: "@@position after_desc\n" + TIME_LORE_PROMPT,
            enabled: true, insertion_order: cur.data.character_book.entries.length,
            case_sensitive: false, use_regex: false, constant: true, name: TIME_LORE_NAME, priority: 9,
            id: newEntryId(cur.data.character_book.entries),
            extensions: {},
          });
          timeLoreAdded = true;
        }
      }
      // 0.32.2：一条正文只存一处 —— 有承载条目的维度不写 `cc_world`，没有的才写（skip 场景：
      // autoLorebook:false / 共享书已覆盖，此时 `cc_world` 是它唯一的存储位置）。
      // 非维度键原样保留（可能有别的工具/用户塞进去的扩展字段，本工具不认领它们）。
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
      const wf = await workflowFor(ctx, exec, cur);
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
      // 0.42.1（Issue #12/#15）：按**实际条目**判断，不再以「本次调用有没有给过 loreKeys」一刀切 ——
      // 只给部分维度时，其余维度仍是维度名兜底，必须照实警告。
      if(autoDimOnly.length){
        warnings.push("自动生成的 " + autoDimOnly.length + " 条世界书条目只用了维度名当触发词（年表/timeline 这类），真实对话几乎不会命中。建议用 cc_update_lorebook_entry 改成用户会说的实体名（如「旧校舍」「广播室」），或下次调用 cc_patch_world 时带上 loreKeys。");
      }
      // N2 附带（0.7.0）：同一个实体被分给多个维度时**当场说破** —— 第四轮实测里「剑冢」同时落在
      // factions / geo / power，一句「剑冢到底是什么地方」就触发了 4 条、1139 token（预算 1200）。
      // 此前只有写完之后跑 cc_lint_lorebook 才会报「触发词被多条条目共用」，反馈太晚。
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
        // 0.29.5（Issue #9）：`autoLoreAdded` 只报**本次新增**，存量单独给 `autoLoreTotal` ——
        // 此前它回的是卡里 auto 条目总数，`autoLorebook:false` 时会报「新增 5 条」，
        // 调用方据此判定「参数没生效」，再做出一串错误动作。
        autoLoreAdded: autoAddedCount,
        autoLoreTotal: autoEntries.length,
        autoLoreReplaced: autoDropped.length,
        autoLoreKeysKept: keptDims.length,
        // 0.29.7（Issue #10）：constant / priority / enabled / 装饰器同样继承旧条目 —— 这里报「有几条
        // 沿用了非默认形态」，让模型与用户能确认「为省 token 做的调整没有被一次无关重建撤销」。
        autoLoreFlagsKept: flagsKept.length,
        autoLoreFlagsKeptDims: flagsKept,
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
              + (flagsKept.length ? "（" + flagsKept.length + " 条沿用了原先的常驻/优先级/装饰器设置）" : "")
            : autoSkipReason === "caller-disabled"
              ? "按调用方要求（autoLorebook:false）**没有**生成卡内条目"
              : "本组共享世界书已覆盖这些维度，**没有**在卡内生成副本（要卡内副本请显式传 autoLorebook:true）")
          + "。" + wf.next };
      if(autoSkipped){
        warnings.push("本卡所属分组已有共享世界书「" + (autoSkipped.bookName || "未命名") + "」，其中 "
          + autoSkipped.count + " 条覆盖了 年表/势力/地理/力量体系/日常 —— 本次**没有**在卡内生成基础条目："
          + "卡内副本会在群聊里与共享书双重插入，触发词也会互相打架（组体检会报「卡内条目与共享书逐字重复」和「跨卡触发词冲突」两类问题）。"
          + "确实需要卡内副本时显式传 autoLorebook:true；正常的下一步是 cc_add_lorebook_entries 补共创条目。");
      }
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_add_lorebook_entries",
    description: "【工作流第4步·共创·必调·先确认后写入】添加 1-5 条 Lorebook，补到至少 5 条（年表/势力/地理/力量/日常各 1，至少 1 条 constant，@@decorator）。**写卡前置确认同样适用**：只写用户明确提供或对相应内容明确授权“自由发挥/由你设定”的条目、触发词、常驻偏好与彩蛋；未提及的用 `ask_user_question` 逐项问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单；未回答且未授权的不得自行补写或为凑条数编造；用户写明的内容照原样用，不得改写、替换或补充。调用前用同样方式逐项确认要写的触发词、常驻条目、彩蛋等，等明确回答或授权后再生成。必须在五维之后、问候语之前调用，禁止一次性无授权批量生成。条目较多时分成多次调用（一次 1-2 条）；参数必须是严格合法的 JSON（数组元素之间不写尾逗号，最后一个元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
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
              // 0.33.0（ROADMAP 4.2 第二步）：装饰器与 CBS 的说明从 persona 搬到这里 ——
              // 只在调用本工具时进上下文，而不是每一轮都付。
              content:{type:"string", description:"正文，可在开头写 @@decorator 行：@@position after_desc|scenario（插入位置）、@@depth N（插入深度）、@@activate（常驻，无值）、@@dont_activate 等。也支持 CBS 占位符：{{char}}、{{user}}、{{random::甲::乙}}、{{roll::1d6}}；键为空且 constant=true 时这条每轮必插"},
              constant:{type:"boolean", description:"是否为常驻条目"},
              use_regex:{type:"boolean", description:"keys 是否按正则匹配"},
              priority:{type:"number", description:"优先级 0-10"},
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
          priority: typeof e.priority==="number"? e.priority: 5,
          id: newEntryId(cur.data.character_book.entries)
        }, e.skipCoverage === true ? { skipCoverage: true } : {}));
      });
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur);
      const warnings = [];
      if(recNote) warnings.push(recNote);
      decoratorWarnings.forEach(function(w){ warnings.push(w); });
      const res = { ok:true, added: args.entries.length, loreCount: wf.loreCount, manualLoreCount: wf.manualLoreCount,
        canonDigest: canonDigest(cur),
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已新增 " + args.entries.length + " 条世界书条目（共 " + wf.loreCount + " 条，其中共创 " + wf.manualLoreCount + " 条）。" + wf.next };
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
      // 0.31.0（双源合并第 2 步）：删掉承载条目 = 这一维不再注入，但**正文不能跟着消失** ——
      // 先把正文退回 `extensions.cc_world`。此时条目还在，所以这份正文就是面板与运行时看到的那一份；
      // 删除之后 `pruneWorldMirror` 会因为「没有承载条目」而保留它（见 setDraft）。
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
          + wf.next };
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
        priority:{type:"number"},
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
      if(typeof args.priority==="number") assignIfChanged(e, "priority", args.priority, changed);
      // 0.19.2：入口级开关 —— 触发型设定本来就不需要每轮注入铁律，不该永远挂着 coverage-gap。
      if(args.skipCoverage!==undefined){
        const want = args.skipCoverage === true;
        const has = e.skipCoverage === true;
        if(want !== has){
          if(want) e.skipCoverage = true; else delete e.skipCoverage;
          changed.push("skipCoverage");
        }
      }
      // 0.32.2（补 0.31.0 的契约漂移）：**改 `cc_world_ref` 条目就是改五维** —— 工坊五维面板读的是
      // `worldOfData()` 派生（条目优先），所以这里不需要、也不该再「回写 extensions.cc_world」。
      // 旧卡（0.31.0 之前）身上还留着第二份：先把它对齐到新正文，随后的 `setDraft` 里
      // `pruneWorldMirror` 会发现两份一致并摘掉 —— 于是改完就只剩一份。
      // 新卡本来就没有这一维，任何东西都不写（以前会写进去再被摘掉，还在 changed 里谎报一次）。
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
          + wf.next };
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });
}
