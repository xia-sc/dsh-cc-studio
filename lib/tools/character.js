/**
 * 角色核心与问候语（第 1、2、5 步）（0.34.0 从 lib/agent.js 拆出）。
 *
 * 读草稿 / 写角色四件套与时间锚定 / 写开场与示例。它们共用「字段清单 + 时间模板」这套说明，放一起改文案时不容易漏。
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

export function registerCharacter(tool, ctx){
  tool({
    name: "cc_get_card",
    description: "【工作流第1步·必调·先确认再写】查看当前 CC 角色卡草稿与工作流进度。CC 模式下必须先调此工具：对照用户需求逐项检查角色姓名、性别等基础信息是否写明，再看草稿已有内容。**写卡前置确认门禁**：只要任一项基础信息没写明，或用户未提及的其他角色设定需要补充，就必须停下，用 `ask_user_question` 逐项询问并等回复：**一次只问一项**（一次调用只放 1 个问题），答完一项再问下一项；**不要把缺失清单一次性倒出来，也不在回复正文里堆问题列表**。每题必须带选项：首项放你给出的具体建议内容并标 `(Recommended)`，可附具体备选；用户可直接点选，也可在卡片里自由输入（`selected` 与 `custom` 都算回答、照原文采用）；选项只是待确认建议，未回答前不得写入或当默认值。全部确认前不调用任何写工具、不自行设定或填写、不输出角色卡草稿；跳过/取消不算回答。只有用户对某项明确说“自由发挥/由你设定”才可代设该项，授权按项生效（只授权姓名时性别仍须询问；“随便/跳过”不算授权）；用户写明的内容照原样使用，不得改写、替换或补充；未提及且未授权的内容不得补写，任何“补齐/达标/必须”都不是编造许可。门禁通过后才按步推进。卡较大时可用 fields 只取需要的字段，省上下文；**核对一致性 / 想知道「已确立的事实」时用 digest:true**（整份 draft 可能超过上下文裁剪阈值，中段条目会消失，digest 模式保证完整可见）。",
    parameters: { type:"object", properties:{
      fields:{ type:"array", items:{ type:"string" }, description:"可选：只取 data 下的这些字段（如 [\"name\",\"tags\"]）；省略则返回整份 draft" },
      digest:{ type:"boolean", description:"可选：true 时只返回小体积摘要（设定铁律 + 各字段前 120 字 + 世界书条目名/全部触发词）—— 整份 draft 超过工具结果裁剪阈值时中段会丢失，核对一致性用这个模式；每条 keys 默认完整返回（0.43.1 / Issue #28），需要省体积时用 keysLimit 限制" },
      keysLimit:{ type:"integer", minimum:1, description:"可选（仅 digest:true 时生效）：每条世界书条目最多返回多少个触发词。省略时返回全部 keys；传了才按上限截断，并用 keysTotal / keysTruncated 标出实际总数与是否截断" },
      verbose:{ type:"boolean", description:"可选：true 时返回完整 workflow.next 完整指引与完整 workflow（含 metrics 数字明细），同一状态重复时不缩写；默认只在首次 / 状态变化时给完整指引" }
    }, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true, properties:{ draft:{type:"object"}, workflow:{type:"object"} } }),
    async execute(args, exec){
      const draft = getDraft(ctx, exec);
      const k = keyFor(ctx, exec);
      const st = draftStatusFor(k, draft);
      const wf = await workflowFor(ctx, exec, draft, { full: args.verbose === true });
      const warnings = [recoveredNotice(k, draft)].filter(Boolean);   // 新草稿提示由 tool() 包装统一注入（S2，只出一份）
      const dg = canonDigest(draft);
      const message = "当前进度：" + wf.hint + "。";   // Issue #19：不再复述 workflow.next
      // digest 模式（0.19.0）：一张写满的卡很容易超过预设里 tool-result-pruner 的 8192 字符阈值，
      // 被裁成「头 4096 + 尾 1024」后中间的世界书条目就从上下文里消失了 —— 模型只能凭记忆写，
      // 这正是「吃书」的物理成因。这个模式把卡压到 3k 字符内，保证一致性核对时能看全。
      if(args.digest === true){
        const dd = draft.data || {};
        const book = dd.character_book || {};
        const entries = Array.isArray(book.entries) ? book.entries : [];
        // 0.43.1（Issue #28）：keys 默认全量返回（触发词通常很短，却是排查误触发的关键信息）；
        // 只有显式传 keysLimit 才限制每条上限。正文仍不返回（只给 chars 长度），摘要保持小体积。
        const keysLimit = (typeof args.keysLimit === "number" && isFinite(args.keysLimit) && args.keysLimit > 0) ? Math.floor(args.keysLimit) : 0;
        const brief = {
          name: String(dd.name || ""),
          description: String(dd.description || "").slice(0, 120),
          personality: String(dd.personality || "").slice(0, 120),
          scenario: String(dd.scenario || "").slice(0, 120),
          first_mes: String(dd.first_mes || "").slice(0, 120),
          tags: Array.isArray(dd.tags) ? dd.tags.slice(0, 12) : [],
          book: {
            name: String(book.name || ""),
            entries: entries.map(e => {
              const keysAll = Array.isArray(e && e.keys) ? e.keys : [];
              const keys = keysLimit > 0 ? keysAll.slice(0, keysLimit) : keysAll;
              return {
                name: String((e && e.name) || ""),
                keys,
                // 0.19.0 反馈 9 / 0.43.1（Issue #28）：keysTotal 始终是实际总数；只有 keysLimit 真的截断了才标 keysTruncated。
                keysTotal: keysAll.length,
                keysTruncated: keys.length < keysAll.length,
                constant: !!(e && e.constant),
                chars: String((e && e.content) || "").length,
              };
            }),
          },
        };
        const res = { ok:true, digest:true, canonDigest: dg, fieldBrief: brief, draftStatus: st, workflow: wf, message };
        if(warnings.length) res.warnings = warnings;
        return res;
      }
      const fields = Array.isArray(args.fields) ? args.fields.map(String).filter(Boolean) : [];
      let outDraft = draft;
      if(fields.length){
        const data = {};
        for(const f of fields){ if(Object.prototype.hasOwnProperty.call(draft.data, f)) data[f] = draft.data[f]; }
        outDraft = { spec: draft.spec, spec_version: draft.spec_version, data };
      }
      const res = { ok:true,
        // 0.19.0：默认返回也带上「已确立事实」—— 模型不必再调一次工具就能核对一致性。
        canonDigest: dg, draft: outDraft, draftStatus: st, workflow: wf,
        // R2：message 不再与 hint 一字不差 —— 它是**给用户看**的一句复述（进度 + 下一步），
        // 而 workflow.hint 只报进度、workflow.next 只报下一步（各司其职，不再互相复制）。
        message };
      if(fields.length) res.fieldsReturned = Object.keys(outDraft.data);
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_patch_character",
    description: "【工作流第2步·共创·先确认后写入】写入角色基础（name/nickname/description/personality/scenario/system_prompt/post_history_instructions/tags）。**调用前必须已通过写卡前置确认**：本次要写的每个字段（尤其姓名、性别等基础信息与气质/年龄/关系/禁忌等设定）都须用户明确提供，或对该项明确授权“自由发挥/由你设定”；缺任一项就用 `ask_user_question` 逐项询问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单；全部确认前不得写入；不得自行起名、设性别或补写用户未提及的设定。选项只是待确认建议，未回答前不得写入或当默认值；跳过/取消不算回答。授权按项生效（只授权姓名，性别仍须询问；“随便/跳过”不算授权）。用户写明的内容照原样写入，不得改写、替换或补充；任何“达标/补齐”都不是编造许可。**时间锚定（必写）**：system_prompt 与 post_history_instructions 必须整段采用这两个参数说明里给出的模板（防时间漂移：上一段早晨、下一段直接跳到夜晚），写之前先和用户确认故事起始时间（YYYY-MM-DD HH:MM）；缺任一项 cc_validate 不通过。必须在 cc_get_card 之后、五维之前调用，之后下一步是 cc_patch_world。一次只传 1-3 个字段（长字段分多次调用写）；tags 等数组字段单独一次调用。参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号；字符串内换行要转义）。",
    parameters: {
      type:"object",
      properties:{
        name:{type:"string", description:"角色显示名（data.name）"},
        nickname:{type:"string", description:"nickname（{{char}} 用）"},
        description:{type:"string", description:"description 设定"},
        personality:{type:"string", description:"personality"},
        scenario:{type:"string", description:"scenario"},
        system_prompt:{type:"string", description:"【必写·时间锚定】整段照抄下面的模板（不要改写规则，SillyTavern 里它会替换 Main Prompt）：\n" + TIME_SYSTEM_PROMPT},
        post_history_instructions:{type:"string", description:"【必写·生成前时间自检】整段照抄下面的模板（SillyTavern 里它会替换 Post-History Instructions）：\n" + TIME_POST_HISTORY},
        depthPrompt:{type:"string", description:"【可选·Character's Note（ST 专用）】时间自检，ST 每轮注入在最近消息内（比 Post-History 更近）。不传时自动写入模板；传空串可清空。"},
        timeVariable:{type:"boolean", description:"进阶（默认 false）：在时间模板末尾追加 {{getvar::cc_story_time}} 占位。纯卡无法自动更新该变量 —— 要在 ST 侧用 Quick Reply / /setvar 维护；未设置时占位为空，模型应回退到正文时间戳。"},
        tags:{type:"array", items:{type:"string"}, description:"标签数组，会整体覆盖"},
        creator_notes:{type:"string", description:"creator_notes"},
        // N1（0.7.0）：`data.creator` 此前**没有任何写入路径** —— cc_validate 每次都警告「creator 为空」，
        // 但工具侧和工坊界面都改不了它，等于反复催一个没有解法的问题（第四轮实测：传进来被静默忽略）。
        creator:{type:"string", description:"作者名（data.creator）。cc_validate 会警告它为空时导出后看不到作者，这里就是它的写入路径。"},
        verbose:{type:"boolean", description:"可选：true 时额外回吐整份 draft；默认只回 changed 字段名列表（省上下文）"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev，避免基于过期草稿覆盖别人的修改"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const recNote = recoveredNotice(k, cur);
      // 合并式更新：只有显式传了的字段才动。**传空字符串 = 清空该字段**（P2-10 之前文档没写清），
      // 不传 = 保持原值。
      const changed = [];
      // B2（0.7.1）：`changed` 与 `rev` 用同一套判据 —— 只有值真的变了才记改动，否则会出现
      // 「返回说改了 creator、rev 却纹丝不动」这种自相矛盾（第五轮实测 B2）。
      if(args.name!==undefined) assignIfChanged(cur.data, "name", textArg(args.name).slice(0,120), changed);
      if(args.nickname!==undefined) assignIfChanged(cur.data, "nickname", textArg(args.nickname).slice(0,120), changed);
      if(args.description!==undefined) assignIfChanged(cur.data, "description", textArg(args.description).slice(0,5000), changed);
      if(args.personality!==undefined) assignIfChanged(cur.data, "personality", textArg(args.personality).slice(0,5000), changed);
      if(args.scenario!==undefined) assignIfChanged(cur.data, "scenario", textArg(args.scenario).slice(0,5000), changed);
      if(args.system_prompt!==undefined) assignIfChanged(cur.data, "system_prompt", textArg(args.system_prompt).slice(0,3000), changed);
      if(args.post_history_instructions!==undefined) assignIfChanged(cur.data, "post_history_instructions", textArg(args.post_history_instructions).slice(0,3000), changed);
      if(Array.isArray(args.tags)) assignIfChanged(cur.data, "tags", args.tags.map(textArg).slice(0,12), changed);
      if(args.creator_notes!==undefined) assignIfChanged(cur.data, "creator_notes", textArg(args.creator_notes).slice(0,3000), changed);
      if(args.creator!==undefined) assignIfChanged(cur.data, "creator", textArg(args.creator).slice(0,120), changed);
      // 时间锚定（0.16.0）：模型漏写时**工具自己兜底**，而不是指望它每次都记得照抄模板。
      // 模板本身不含具体日期（日期只在 first_mes 的时间戳里），所以可以无条件写；
      // 显式传了参数（哪怕传空串）就以调用方为准 —— 不覆盖用户的定制。
      if(args.system_prompt===undefined){
        assignIfChanged(cur.data, "system_prompt", TIME_SYSTEM_PROMPT, changed);
      }
      if(args.post_history_instructions===undefined){
        assignIfChanged(cur.data, "post_history_instructions", TIME_POST_HISTORY, changed);
      }
      // Character's Note（0.17.0）：ST 每轮把它注入在最近消息内（IN_CHAT, depth 4, role system），
      // 且不受 prefer_character_* 开关影响 —— 是卡能自带的最「近」的时间自检位置。
      const ext = (cur.data.extensions && typeof cur.data.extensions === "object") ? cur.data.extensions : (cur.data.extensions = {});
      if(args.depthPrompt !== undefined){
        const p = textArg(args.depthPrompt);
        if(!p){
          if(ext.depth_prompt){ delete ext.depth_prompt; changed.push("extensions.depth_prompt"); }
        } else {
          ext.depth_prompt = Object.assign({ depth: 4, role: "system" }, (ext.depth_prompt && typeof ext.depth_prompt === "object") ? ext.depth_prompt : {}, { prompt: p });
          changed.push("extensions.depth_prompt");
        }
      } else if(!ext.depth_prompt || !String(ext.depth_prompt.prompt || "").trim()){
        ext.depth_prompt = { prompt: TIME_DEPTH_PROMPT, depth: 4, role: "system" };
        changed.push("extensions.depth_prompt");
      }
      // 变量占位（默认关）：卡只能读 {{getvar}}，不能自己写 —— 见参数说明。
      if(args.timeVariable === true){
        const line = "当前故事内时间（若已设置）：{{getvar::cc_story_time}}";
        if(!String(cur.data.system_prompt || "").includes("{{getvar::cc_story_time}}")){
          cur.data.system_prompt = String(cur.data.system_prompt || "") + "\n" + line;
          changed.push("system_prompt");
        }
        const dp = (ext.depth_prompt && typeof ext.depth_prompt === "object") ? ext.depth_prompt : {};
        if(!String(dp.prompt || "").includes("{{getvar::cc_story_time}}")){
          ext.depth_prompt = Object.assign({ depth: 4, role: "system" }, dp, { prompt: String(dp.prompt || TIME_DEPTH_PROMPT) + "\n" + line });
          changed.push("extensions.depth_prompt");
        }
      }
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur, { full: args.verbose === true });
      const warnings = [];
      if(recNote) warnings.push(recNote);
      // P1-4：patch 类默认不再回吐整份 draft —— 长卡下每改一个字段都要模型重读全卡，纯烧上下文。
      // 需要全量时显式传 verbose:true（cc_get_card 也能按 fields 取）。
      const res = { ok:true, changed, canonDigest: canonDigest(cur), draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已写入胶囊（角色基础：" + (changed.length ? changed.join("/") : "无改动") + "）。" };
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_patch_greetings",
    description: "【工作流第5步·共创·先确认后写入】写入开场与示例（first_mes / alternate_greetings≥2 / group_only_greetings≥1 / mes_example）。**写卡前置确认同样适用**：只写用户明确提供或对相应内容明确授权“自由发挥/由你设定”的开场场景、关系阶段、群聊/私聊细节、起始时间与示例；未提及的用 `ask_user_question` 逐项问：**一次只问一项**（一次调用只放 1 个问题），先给具体建议选项（首项写你的建议内容并标 `(Recommended)`，可附具体备选），也接受卡片自由输入；答完一项再问下一项，不要一次倒出清单，等用户回答或授权该项后再写，不得自行补写、不得为凑条数编造；用户写明的内容照原样用，不得改写、替换或补充。**first_mes 必须以 [时间：…] 开头**（推荐双轨：[时间：YYYY-MM-DD HH:MM]（自定义纪年）；架空历法可直接写 [时间：天启三年九月十二 辰时]）；起始时间不确定就先问用户，只有用户给出时间或明确授权该项自由发挥时才可传 startTime（ISO）/ startAnchor（任意纪年），工具会用它自动补前缀。调用前必须用 `ask_user_question` 逐项问清开场场景/关系阶段/群聊与私聊区分/起始时间（一次只问一项，先给建议选项）并等用户明确回答；未获授权不得自行编造问候语或示例。必须在角色+五维+世界书(≥5)后调用。一次只传 1-2 个字段（长问候语分多次调用写）；alternate_greetings / group_only_greetings 这类数组字段单独一次调用。参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
    parameters: {
      type:"object",
      properties:{
        first_mes:{type:"string", description:"首条开场白；必须以 [时间：…] 开头（推荐双轨：ISO 前缀 + 自定义纪年；架空历法可直接写自定义纪年）。没有则会被 startTime / startAnchor 补上，或 validate 不通过"},
        alternate_greetings:{type:"array", items:{type:"string"}, description:"备选开场白数组，至少 2 条"},
        group_only_greetings:{type:"array", items:{type:"string"}, description:"群聊限定开场白（必填至少1条）"},
        mes_example:{type:"string", description:"对话示例（可用 {{user}}/{{char}}）"},
        startTime:{type:"string", description:"可选：故事起始时间 YYYY-MM-DD HH:MM（ISO 双轨写法）；传了且 first_mes 还没有 [时间：…] 锚点时，工具会自动补前缀"},
        startAnchor:{type:"string", description:"可选：故事起始锚点文本（任意纪年，如「天启三年九月十二 辰时」）；优先生效于 startTime，同样只在 first_mes 缺锚点时自动补 [时间：…] 前缀"},
        verbose:{type:"boolean", description:"可选：true 时额外回吐整份 draft；默认只回问候语计数与状态"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev，避免基于过期草稿覆盖别人的修改"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const recNote = recoveredNotice(k, cur);
      if(args.first_mes!==undefined) cur.data.first_mes = textArg(args.first_mes).slice(0,5000);
      // 时间锚定兜底：模型漏写时间戳时，按 startTime（ISO）或 startAnchor（任意纪年）自动补一行。
      // 只补一次：已有任意 [时间：…] 锚点就不再加。
      const anchorRaw = args.startAnchor !== undefined ? String(args.startAnchor).trim()
        : (args.startTime !== undefined ? String(args.startTime).trim() : "");
      if(anchorRaw){
        const fm = String(cur.data.first_mes||"");
        if(fm.trim() && !TIME_ANCHOR_ANY_RE.test(fm)){
          cur.data.first_mes = "[时间：" + anchorRaw + "]\n" + fm;
        }
      }
      if(Array.isArray(args.alternate_greetings)) cur.data.alternate_greetings = args.alternate_greetings.map(textArg).slice(0,10);
      if(Array.isArray(args.group_only_greetings)) cur.data.group_only_greetings = args.group_only_greetings.map(textArg).slice(0,10);
      if(args.mes_example!==undefined) cur.data.mes_example = textArg(args.mes_example).slice(0,5000);
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur, { full: args.verbose === true });
      // 若世界书/五维未齐，警告但仍写入，让 validate 卡住
      const warnings = [];
      if(recNote) warnings.push(recNote);
      if(wf.state.world !== "ok") warnings.push("五维仅 " + wf.worldFilled + "/5 项（未达 3 项），validate 会失败，请先补 cc_patch_world。");
      if(!wf.structuralReady) warnings.push("世界书结构未齐：" + wf.loreGaps.join("；") + "。validate 会失败，请先在用户授权下补 cc_add_lorebook_entries。");
      const warnText = warnings.length ? "（" + warnings.join(" ") + "）" : "";
      const res = { ok:true,
        greetings: { first_mes: !!String(cur.data.first_mes||"").trim(), alternate: (cur.data.alternate_greetings||[]).length, group: (cur.data.group_only_greetings||[]).length,
          timeAnchored: TIME_ANCHOR_ANY_RE.test(String(cur.data.first_mes||"")),
          timeAnchoredISO: TIME_ANCHOR_RE.test(String(cur.data.first_mes||"")) },
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        canonDigest: canonDigest(cur),
        message: "已写入问候语" + warnText + "。" };
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });
}
