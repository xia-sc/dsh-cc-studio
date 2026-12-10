/**
 * @xia-sc/dsh-cc-studio/agent — CC 模式的 Agent Tools（仅在 CC preset 挂载，合并自 dsh-cc-agent）。
 * 通过 globalThis.__CC_DRAFTS__ 与 host 共享草稿，让 LLM 的工具调用能实时反映到浏览器胶囊。
 * 强制工作流：cc_get_card → cc_patch_character → cc_patch_world(≥3维,autoLorebook) → cc_add_lorebook_entries(≥5条) → cc_patch_greetings → cc_validate
 */
import { mkdir, readdir, readFile, writeFile, unlink, rename } from "node:fs/promises";
import { mkdirSync, existsSync, readFileSync, writeFileSync, unlinkSync, readdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
// 卡组层（0.10.0）：卡组作用域组装 / 世界书分段统计 / 条目体检的**唯一实现**。
// 宿主半 import 同一个文件 —— 以前这些逻辑两半各抄一份、靠测试逐字比对维持同步，
// 「改了四个、漏了第五个」就是这么来的（见 lib/group-layer.js 顶部）。
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END,
  WORLD_DIMS, WORLD_DIM_LABELS, AUTO_NAMES, isAutoEntry, looksLikeLegacyAuto,
  estimateTokens, lorebookTokens, contentKeyOf, scanSharedEntries,
  assembleScope, groupMetrics, lorebookMetrics, metricsBrief, auditLoreEntries,
  auditWorldEntryDrift, stripDecorators, runGroupChecks,
  // 0.30.0：装饰器互逆提取搬进卡组层（客户端也要用它改五维条目），这里 import 而不是再抄一份
  leadingDecorators,
  // 0.31.0：五维的**全量**来源是派生读值（cc_world 只剩余维，见 pruneWorldMirror）
  worldOfData, worldEntryOf,
  // 0.31.0：保存自愈（两份一致就把 cc_world 里那一维摘掉）—— 只在 setDraft 这一个单点调用
  pruneWorldMirror,
  // 0.30.1：条目 id 唯一化（卡组层纯函数）—— 宿主 cc_patchDraft 也用它，两半不再各写一份
  newEntryId } from "./group-layer.js";
// 草稿锁的判定与常量（0.11.0）：两半共用 lib/draft-lock.js —— 「锁算不算 active / 超时算不算过期」只有一份实现。
// 与 group-layer.js 同一个教训：两半各写一份判定必然漂移，一边说锁住了、另一边照写，比没有锁更危险。
// 这里只 import 工具半真正用到的：上锁时写 owner、读回时归一、返回时给摘要。
import { LOCK_OWNER_LLM, normalizeLock, lockSummary } from "./draft-lock.js";
// 目标适配层（0.13.0）：工具半只 import 纯函数（规范核心 + ST 能力审计），不碰宿主 IO。
// 新增平台 = 新增 lib/compat/adapters/*.js + 注册；工具侧不需要写平台分支。
import { validateDecorators, auditForTarget } from "./compat/index.js";
// 设定铁律（0.19.0）：canon 的归一化 / 派生 / 审计 / 注入只有一份实现（lib/consistency.js）。
// 宿主半（validate 端点）import 同一个文件 —— 不许在这里或那里各写一套长度上限与判定。
import { normalizeCanon, deriveCanonDraft, auditCanon, applyCanon, canonDigest,
  auditOpeningHooks, CANON_MAX_RULES, CANON_MAX_FACT, CANON_SYSTEM_NOTE } from "./consistency.js";
const name = "dsh-cc-studio-agent";
// 版本标识（0.7.1）：每次工具返回都带 `build`。
// 由来：第五轮实测里测试者第一遍跑出「四项全无变化」，其实只是**没重启 dsh** —— LLM 侧完全无法
// 分辨「代码没改」和「改了但没加载」。有了这个字段，任何一次调用都能先确认自己测的是哪一版。
// 发版时与 package.json 的 version 同步。
const BUILD = "0.33.0";
const inject = ["tools", "agents"];

// 0.34.0：下面这些模块从本文件拆出（agent.js 从 3953 行降到只留 33 个工具定义 + 入口）。
// 纯物理搬迁，**行为零变化**；两半同构的约束（AGENTS §2）照旧。
import { TIME_ANCHOR_ANY_RE, TIME_ANCHOR_RE, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT, TIME_POST_HISTORY, TIME_SYSTEM_PROMPT } from "./time-anchor.js";
import { DRAFT_BACKUP_KEEP, assignIfChanged, backupBaseOf, backupDraftSync, backupHasContent, backupRowsOf, backupStampOf, cardFingerprint, clearDraftLockSync, dataRoots, decodeEscapedText, draftBackupDir, draftDir, draftDirs, draftLockPath, draftLockSummaryFor, draftMeta, draftPath, draftRevOnDisk, draftStatusFor, draftsMap, dshHomeDir, externalChangeNotice, findDraftPath, freshNotice, getDraft, keyFor, legacyDshHomeDir, loadPersistedDraftSync, makeEmptyCard, normalizeCardShape, nowSec, originPath, persistDraftSync, readDraftLockSync, readOriginSync, recoveredNotice, refreshDraftLock, safeDraftFile, sameJsonValue, sanitizeJson, setDraft, textArg, writeDraftLockSync, writeFileAtomic, writeFileAtomicSync, writeOriginSync } from "./agent-runtime.js";
import { BOOK_MAX_ENTRIES, BOOK_SPEC, applyBookPromotion, applyGroupOps, applySharedBook, assignCardToGroup, bookBrief, bookCardsFor, bookCcOf, bookDir, bookDirs, bookEntryBrief, bookPath, bookRevOf, checkGroup, defaultBookName, deleteBook, deleteGroupWithMembers, deleteLibraryEntry, draftBookDupes, dupNodeName, ensureBookDir, ensureGroupDir, ensureLibDir, estimateTokensLite, findGroupByName, groupDir, groupDirs, groupMemberIds, groupPath, groupScope, groupSummaries, invalidLibraryId, libDir, libDirs, libraryCardsFor, libraryFailure, listGroups, listLibraryEntries, loadLibraryEntry, makeBookEntry, makeLibraryEntryMeta, mergeBookEntries, nameOfNode, newBookFor, newGroupId, normalizeBook, normalizeGroup, outgoingEdgesOf, patchLibraryMeta, patchSharedBook, promoteSharedBook, readBookRaw, readGroupRaw, readLibraryRaw, readLibrarySnapshot, relLabel, relTypeOf, renameLibraryEntry, renderRelationsSection, resolveGroupFor, safeGroupId, safeLibraryId, saveLibraryEntry, sharedBookCoversDims, sharedBookScopeFor, spliceRelations, strictGroupId, syncDraftAfterPromote, validateGroupOp, writeBook, writeGroup } from "./agent-store.js";
import { out } from "./tool-contract.js";
import { DIM_BY_NAME, DIM_DEFAULT, DIM_EN, DIM_NAMES, ENTRY_CONTENT_MAX, WORLD_DIM_MAX } from "./world-consts.js";
import { progressHint, workflowFor, workflowStatus } from "./agent-workflow.js";

function apply(ctx){
  // —— 统一收口（0.6.0，P0-6）——
  // 每个工具的返回都补上「我在操作哪张卡」：`cardName` / `cardId`（未关联已存卡时为 null）+
  // `draftStatus`（含 sessionKey / cardId / cardName / rev）。19 个工具各写一遍没有意义，也容易漏。
  // 另外做两件防「静默数据损坏」的事：
  //   ① 盘上 rev 与期望不符（模型传了 expectedRev）→ 直接拒绝，别拿过期前提去写；
  //   ② **上次调用之后有别人写过这份草稿**（0.7.0 起按 rev 漂移判定，见 S1）→ 返回里给一条明确提示。
  // 新草稿提示（S2）也在这里出：调用前捕获成因，`reset` 不报「内容可能已丢失」。
  const tool = (def) => {
    const raw = def.execute;
    def.execute = async function(args, exec){
      const k = keyFor(ctx, exec);
      const meta = draftMeta(k);
      const expected = (args && typeof args.expectedRev === "number") ? args.expectedRev : null;
      const beforeRev = draftRevOnDisk(k);
      // 0.11.0 流程引导：记下本次调用前有没有锁。第一次建立锁时给模型一条明确提示 ——
      // 只靠 cc_validate 终态的 next 提醒，弱模型经常「写完直接总结」而不调 cc_release_draft，
      // 工坊就一直只读。让它第一次写草稿时就知道「完成时必须交还」。
      const lockBefore = readDraftLockSync(k);
      // S1 补充（0.7.1）：把「本次调用开始前工具半记着的盘上版本」捕下来，返回里一并报出 ——
      // 模型可以随时对账：`watchedRev ≠ rev` 就说明这两次调用之间有别人写过。第五轮实测里，
      // 测试者想验证「不传 expectedRev 也能发现漂移」，却在工具序列内造不出漂移（自己写的 rev
      // 会被记成自己的），有了这个字段它就能自己看懂机制，不必靠猜。
      const watchedRevAtStart = (typeof meta.rev === "number") ? meta.rev : null;
      // —— S1（0.7.0）：不传 expectedRev 时的「被动提醒」——
      // 上次调用结束时我记着的 rev（meta.rev）与盘上现在的不一致，说明**在我两次动手之间别人写过**：
      // 工坊界面点了保存、host 恢复、或另一个会话在动同一把槽。弱模型不会主动传 expectedRev，
      // 但它至少该知道自己手上的前提过期了 —— 第四轮实测里 LLM 就是在这里完全无感知的。
      // 自己不传 expectedRev 的写调用不算漂移（rev 由本次自己推进，后置会同步回 meta.rev）。
      // 0.19.0 反馈 8：`meta.rev` 可能是 `undefined`（draftMeta 的初始对象里没有这个键），
      // 而 `undefined !== null` 为 true —— 于是每次 cc_get_card 都报「草稿已被外部修改
      // （rev undefined → 75）」。只有**真的持有过一个数字版本号**时才谈得上漂移。
      const driftFrom = (expected === null && typeof meta.rev === "number" && beforeRev !== null && beforeRev !== meta.rev) ? meta.rev : null;
      if(expected !== null){
        const actual = beforeRev;
        if(actual !== null && actual !== expected){
          const d = getDraft(ctx, exec);
          const st = draftStatusFor(k, d);
          return sanitizeJson({ ok:false, staleRev:true, expectedRev:expected, actualRev:actual, build: BUILD,
            cardName: st.cardName, cardId: st.cardId, draftStatus: st,
            error:"草稿已被外部修改（期望 rev=" + expected + "，实际 rev=" + actual + "）—— 你手上的前提过期了。请先 cc_get_card 确认当前卡片（当前卡名：「" + (st.cardName || "未命名") + "」）再决定要不要重试。" });
        }
      }
      const res = await raw(args, exec);
      try{
        const d = getDraft(ctx, exec);
        const st = draftStatusFor(k, d);
        const afterRev = draftRevOnDisk(k);
        if(afterRev !== null) meta.rev = afterRev;   // 记下「本次调用结束时我见到的版本」，供下一次比对
        if(res && typeof res === "object"){
          if(!res.draftStatus) res.draftStatus = st;
          res.draftStatus.watchedRev = watchedRevAtStart;
          res.cardName = st.cardName;
          res.cardId = st.cardId;
          res.build = BUILD;   // 版本标识：测试者能一眼确认「我测的是不是最新代码」（第五轮流程建议）
          if(driftFrom !== null){
            // 显式字段 + 一句话：报告里 S1 要的「不传 rev 也能看出过期」就是这两个东西。
            res.revDrift = { from: driftFrom, to: beforeRev };
            res.warnings = (Array.isArray(res.warnings) ? res.warnings : []).concat([externalChangeNotice(k, d, driftFrom, beforeRev)]);
          }
          // S2（0.7.0）：新草稿提示只在这里出一次 —— `pendingFresh` 由 getDraft 在「内存与磁盘都
          // 没有草稿、现建了一张空卡」时打上，cc_new_card 主动重置则清掉它（有意重置 ≠ 内容丢失）。
          const freshReason = meta.pendingFresh;
          if(freshReason){
            meta.pendingFresh = null;
            const note = freshNotice({ pendingFresh: freshReason });
            if(note && !(Array.isArray(res.warnings) && res.warnings.indexOf(note) >= 0)){
              res.warnings = (Array.isArray(res.warnings) ? res.warnings : []).concat([note]);
            }
          }
          // 首次上锁的流程引导（见函数开头 lockBefore 的注释）：只在「无锁 → 有锁」这一次出现，
          // 之后每次写只是续期，不再刷屏。
          if(!lockBefore){
            const lockAfter = readDraftLockSync(k);
            if(lockAfter){
              const lockNote = "🔒 已为当前草稿建立创作锁（工坊在此期间只读、用户载入只进预览）。创作完成时（cc_validate 通过后）**必须调用 cc_release_draft 交还草稿编辑权**，否则用户无法在工坊微调；你继续写会自动续期，不会重复锁。";
              if(!(Array.isArray(res.warnings) && res.warnings.indexOf(lockNote) >= 0)){
                res.warnings = (Array.isArray(res.warnings) ? res.warnings : []).concat([lockNote]);
              }
            }
          }
        }
      }catch(e){}
      // B1 的第二道防线：无论各工具返回什么，出门前统一过一遍 JSON 往返，绝不把 `undefined`
      // 留给 DSH 的 lossless-JSON 校验（一个 undefined 就会让整次工具调用报错）。
      return sanitizeJson(res);
    };
    return ctx.tools.register(def);
  };
  tool({
    name: "cc_get_card",
    description: "【工作流第1步·必调·先问再填】查看当前 CC 角色卡草稿与工作流进度。CC 模式下必须先调此工具，然后用自然语言向用户总结当前进度（角色/五维/世界书/问候语各缺什么），并用 1-2 个开放问题邀请用户表达偏好，再按步推进。严禁未与用户讨论就直接推断填满。卡较大时可用 fields 只取需要的字段，省上下文；**核对一致性 / 想知道「已确立的事实」时用 digest:true**（整份 draft 可能超过上下文裁剪阈值，中段条目会消失，digest 模式保证完整可见）。",
    parameters: { type:"object", properties:{
      fields:{ type:"array", items:{ type:"string" }, description:"可选：只取 data 下的这些字段（如 [\"name\",\"tags\"]）；省略则返回整份 draft" },
      digest:{ type:"boolean", description:"可选：true 时只返回小体积摘要（设定铁律 + 各字段前 120 字 + 世界书条目名/触发词）—— 整份 draft 超过工具结果裁剪阈值时中段会丢失，核对一致性用这个模式" }
    }, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true, properties:{ draft:{type:"object"}, workflow:{type:"object"} } }),
    async execute(args, exec){
      const draft = getDraft(ctx, exec);
      const k = keyFor(ctx, exec);
      const st = draftStatusFor(k, draft);
      const wf = await workflowFor(ctx, exec, draft);
      const warnings = [recoveredNotice(k, draft)].filter(Boolean);   // 新草稿提示由 tool() 包装统一注入（S2，只出一份）
      const dg = canonDigest(draft);
      const message = "当前进度：" + wf.hint + (wf.done ? "。" : "。下一步：" + wf.next);
      // digest 模式（0.19.0）：一张写满的卡很容易超过预设里 tool-result-pruner 的 8192 字符阈值，
      // 被裁成「头 4096 + 尾 1024」后中间的世界书条目就从上下文里消失了 —— 模型只能凭记忆写，
      // 这正是「吃书」的物理成因。这个模式把卡压到 3k 字符内，保证一致性核对时能看全。
      if(args.digest === true){
        const dd = draft.data || {};
        const book = dd.character_book || {};
        const entries = Array.isArray(book.entries) ? book.entries : [];
        const brief = {
          name: String(dd.name || ""),
          description: String(dd.description || "").slice(0, 120),
          personality: String(dd.personality || "").slice(0, 120),
          scenario: String(dd.scenario || "").slice(0, 120),
          first_mes: String(dd.first_mes || "").slice(0, 120),
          tags: Array.isArray(dd.tags) ? dd.tags.slice(0, 12) : [],
          book: {
            name: String(book.name || ""),
            entries: entries.map(e => ({
              name: String((e && e.name) || ""),
              keys: (Array.isArray(e && e.keys) ? e.keys : []).slice(0, 6),
              // 0.19.0 反馈 9：截断必须标出来，否则模型会以为触发词只有这 6 个、改设定时漏掉其余。
              keysTotal: Array.isArray(e && e.keys) ? e.keys.length : 0,
              keysTruncated: Array.isArray(e && e.keys) && e.keys.length > 6,
              constant: !!(e && e.constant),
              chars: String((e && e.content) || "").length,
            })),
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
    description: "【工作流第2步·共创】写入角色基础（name/nickname/description/personality/scenario/system_prompt/post_history_instructions/tags）。调用前必须已与用户讨论：至少问 1 个开放问题（如想要的气质/性别/年龄/与你的关系张力/禁忌），拿到用户偏好后再填；禁止仅凭世界观自行推断一次性填满。**时间锚定（必写）**：system_prompt 与 post_history_instructions 必须整段采用这两个参数说明里给出的模板（防时间漂移：上一段早晨、下一段直接跳到夜晚），写之前先和用户确认故事起始时间（YYYY-MM-DD HH:MM）；缺任一项 cc_validate 不通过。必须在 cc_get_card 之后、五维之前调用，之后下一步是 cc_patch_world。一次只传 1-3 个字段（长字段分多次调用写）；tags 等数组字段单独一次调用。参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号；字符串内换行要转义）。",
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
      const wf = await workflowFor(ctx, exec, cur);
      const warnings = [];
      if(recNote) warnings.push(recNote);
      // P1-4：patch 类默认不再回吐整份 draft —— 长卡下每改一个字段都要模型重读全卡，纯烧上下文。
      // 需要全量时显式传 verbose:true（cc_get_card 也能按 fields 取）。
      const res = { ok:true, changed, canonDigest: canonDigest(cur), draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已写入胶囊（角色基础：" + (changed.length ? changed.join("/") : "无改动") + "）。" + wf.next };
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  tool({
    name: "cc_patch_world",
    description: "【工作流第3步·共创·必调】写入 5 维世界观（timeline/factions/geo/power/daily 至少 3 项）。若用户已提供世界观文档，先用 2-3 句归纳你理解的 5 维，再问用户“哪几维最想展开？有无私设要加？”；若世界观薄弱，则与用户讨论 1-2 个薄弱点后再填。严禁未与用户讨论就直接照搬文档填满 5 维。单维上限 4000 字：超限会被**截断**并在返回里给 warning + worldTruncated（超长的年表请用 cc_add_lorebook_entries 单独成条）。重建自动条目时会**沿用**旧条目的全部人工调整：触发词、`constant`、`priority`、`enabled` 与装饰器前缀（要覆盖就显式传 loreKeys / loreFlags）。⚠️ 重建会重新生成条目 id，引用请用 name 或 extensions.cc_world_ref。⚠️ 若本卡已在**有共享世界书**的分组里，本工具默认**不再**往卡内抄五维骨架（那些共同设定属于共享书，卡内副本会与它双重插入）—— 要卡内副本才显式传 autoLorebook:true。调后下一步是 cc_add_lorebook_entries。返回里的 autoLoreAdded 是**本次新增**条数、autoLoreTotal 是卡内 auto 条目总数，别把后者当成本次生成。loreKeys / loreFlags 这类对象字段建议单独一次调用；参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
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
        // 维度名固定作为最后一条兜底，至少能命中「年表」这种直球提问。
        const dimKeys = (dim) => {
          const raw = (args.loreKeys && Array.isArray(args.loreKeys[dim])) ? args.loreKeys[dim].map(String).map(s=>s.trim()).filter(Boolean) : [];
          const out = raw.slice();
          const addKey = (k) => { if(k && out.indexOf(k) < 0) out.push(k); };
          (prevKeysByDim[dim] || []).forEach(addKey);
          addKey(DIM_NAMES[dim]); addKey(DIM_EN[dim]);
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
      const gaveKeys = !!(args.loreKeys && Object.keys(args.loreKeys).length);
      // 判据与 cc_lint_lorebook 的 dim-only-keys 同口径：**全部** keys 都是维度名才算死条目。
      // （0.29.5 起重建会保留手工触发词，所以「有 auto 条目」不再等于「全是维度名」）
      const isDimKey = (k) => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].indexOf(String(k)) >= 0;
      const autoDimOnly = autoEntries.filter(e => Array.isArray(e.keys) && e.keys.length && e.keys.every(isDimKey));
      if(autoDimOnly.length && !gaveKeys){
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
    description: "【工作流第4步·共创·必调】添加 1-5 条 Lorebook，补到至少 5 条（年表/势力/地理/力量/日常各 1，至少 1 条 constant，@@decorator）。调用前应与用户讨论：问用户想要哪些触发词/常驻条目/要藏什么彩蛋，拿到偏好后再生成。必须在五维之后、问候语之前调用，禁止一次性无讨论批量生成。条目较多时分成多次调用（一次 1-2 条）；参数必须是严格合法的 JSON（数组元素之间不写尾逗号，最后一个元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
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

  tool({
    name: "cc_patch_greetings",
    description: "【工作流第5步·共创】写入开场与示例（first_mes / alternate_greetings≥2 / group_only_greetings≥1 / mes_example）。**first_mes 必须以 [时间：…] 开头**（推荐双轨：[时间：YYYY-MM-DD HH:MM]（自定义纪年）；架空历法可直接写 [时间：天启三年九月十二 辰时]）；不确定起始时间就先问用户，或传 startTime（ISO）/ startAnchor（任意纪年）让工具自动补前缀。调用前必须问用户偏好的开场场景/关系阶段/群聊与私聊区分，拿到偏好后再写；禁止未与用户讨论就自行编造全部问候语。必须在角色+五维+世界书(≥5)后调用。一次只传 1-2 个字段（长问候语分多次调用写）；alternate_greetings / group_only_greetings 这类数组字段单独一次调用。参数必须是严格合法的 JSON（最后一个字段/数组元素后不写逗号，不要 ```json 代码块包裹，不要注释与单引号）。",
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
      const wf = await workflowFor(ctx, exec, cur);
      // 若世界书/五维未齐，警告但仍写入，让 validate 卡住
      const warnings = [];
      if(recNote) warnings.push(recNote);
      if(wf.state.world !== "ok") warnings.push("五维仅 " + wf.worldFilled + "/5 项（未达 3 项），validate 会失败，请先补 cc_patch_world。");
      if(wf.state.lore !== "ok") warnings.push("世界书未达「≥5 条且至少 1 条共创」（当前 " + wf.loreCount + " 条，其中共创 " + wf.manualLoreCount + " 条），validate 会失败，请先补 cc_add_lorebook_entries。");
      const warnText = warnings.length ? "（" + warnings.join(" ") + "）" : "";
      const res = { ok:true,
        greetings: { first_mes: !!String(cur.data.first_mes||"").trim(), alternate: (cur.data.alternate_greetings||[]).length, group: (cur.data.group_only_greetings||[]).length,
          timeAnchored: TIME_ANCHOR_ANY_RE.test(String(cur.data.first_mes||"")),
          timeAnchoredISO: TIME_ANCHOR_RE.test(String(cur.data.first_mes||"")) },
        draftStatus: draftStatusFor(k, cur), workflow: wf,
        canonDigest: canonDigest(cur),
        message: "已写入问候语" + warnText + "。" + wf.next };
      if(args.verbose === true) res.draft = cur;
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  // —— 已存角色库 CRUD（ID 化，模型可直接管理，与工坊侧栏共享 ~/.dsh/cc-library） ——
  tool({
    name: "cc_list_library",
    description: "【库·查】列出已存角色库所有条目（id/name/loreCount/tags/updatedAt），用于让用户挑选载入或让模型决定更新哪一张。",
    parameters: { type:"object", properties:{}, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const entries=await listLibraryEntries();
      return { ok:true, entries, count:entries.length };
    }
  });
  tool({
    name: "cc_save_to_library",
    description: "【库·增/改】把当前会话草稿存入已存库（ID 化 CRUD）。**不传 id 时优先沿用草稿的来源 id**（最近一次 cc_load_from_library 载入的那张），所以「载入 → 修改 → 保存」是更新原卡，不会再多出一张同名重复卡；只有从未载入过（或已 cc_new_card 重置）时才新建。传 id 则按该 ID 原地覆盖。返回值 action 说明本次是 created 还是 updated。传 name 会同时写入 meta.name 与 draft.data.name（避免列表名与卡内名两套）。",
    parameters: { type:"object", properties:{ id:{type:"string", description:"要覆盖的已存 ID（不传则沿用草稿来源 id；没有来源才新建）"}, name:{type:"string", description:"新名称（可选；同时写入 meta.name 与 draft.data.name）"} }, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      // 0.29.6（审计 P2）：落库前补齐形状（只补缺失键、不校验），与宿主半 cc_saveToLibrary 同规
      const draft=normalizeCardShape(JSON.parse(JSON.stringify(getDraft(ctx,exec))));
      // 至少需要 name
      if(!draft.data.name || !String(draft.data.name).trim()) return { ok:false, error:"当前草稿缺少 data.name，请先 cc_patch_character 补齐" };
      const explicit = args.id ? String(args.id) : "";
      const origin = explicit ? null : readOriginSync(k);
      const targetId = explicit || (origin ? origin.libraryId : "");
      let res;
      try{ res=await saveLibraryEntry(draft, { id: targetId || undefined, name: args.name }); }
      catch(e){ return libraryFailure(e, targetId || args.id); }
      // 记来源：下次不传 id 时沿用同一张（cc_new_card / 工坊清空草稿会清掉它）
      writeOriginSync(k, res.id, res.meta.name);
      // 0.8.0 修：action 与文案都用 saveLibraryEntry 的**实测判定**（它按「该 id 的文件是否已存在」算）。
      // 旧写法 `targetId ? "updated" : "created"` 在「传一个库里不存在的新 id」时会谎报 updated ——
      // 而那正是群聊场景「从母卡派生出多张角色卡」的唯一路径，模型会以为自己覆盖了别人、不敢继续。
      const created = res.action === "created";
      return { ok:true, action: res.action, id:res.id, meta:res.meta, loreCount:res.meta.loreCount,
        message: (created ? "已新建已存卡「" : "已更新已存卡「") + res.meta.name + "」（id " + res.id + "）。" + (created ? "下次保存（不传 id）会更新这一张。" : "") };
    }
  });
  tool({
    name: "cc_load_from_library",
    description: "【库·载入】按 ID 把已存卡载入当前会话草稿（**会覆盖当前 draft**）。载入后会记住来源 id：之后 cc_save_to_library 不传 id 也按这张更新，不会再新建重复卡。",
    parameters: { type:"object", properties:{ id:{type:"string", description:"已存条目 ID"}, includeDraft:{type:"boolean", description:"默认 true（载入后通常要基于内容继续工作）；false 时只回 meta 与状态，省上下文"} }, required:["id"], additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      let obj;
      try{ obj=await loadLibraryEntry(args.id); }
      catch(e){ return libraryFailure(e, args.id); }
      // 0.29.5（审计 P1）：覆盖当前草稿前先备份（宿主侧载入一直有，工具侧此前没有 ——
      // 模型一句「载入 X 卡」就能把工坊里未保存的内容整份盖掉，且没地方捞）。
      const backup = backupDraftSync(k, "load-library:" + String(args.id));
      // 0.29.6（审计 P2）：载入的卡补齐形状（库文件可能来自旧版本或手工编辑），与宿主半同规
      const cur=normalizeCardShape(JSON.parse(JSON.stringify(obj.draft)));
      setDraft(ctx,cur,exec);
      writeOriginSync(k, obj.id, obj.meta.name);
      const wf = await workflowFor(ctx, exec, cur);
      const res = { ok:true, id:obj.id, meta:obj.meta, draftStatus: draftStatusFor(k, cur), workflow: wf,
        loreCount: wf.loreCount, previousBackup: backup ? backup.file : null,
        message: "已载入「" + obj.meta.name + "」（id " + obj.id + "，世界书 " + wf.loreCount + " 条）。之后保存（不传 id）会更新这一张。" };
      if(args.includeDraft !== false) res.draft = cur;
      return res;
    }
  });
  tool({
    name: "cc_delete_from_library",
    description: "【库·删】按 ID 删除已存条目，模型可在用户确认后调用。返回值带 remaining（删完后库里还剩几条）。",
    parameters: { type:"object", properties:{ id:{type:"string", description:"要删除的 ID"} }, required:["id"], additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const origin = readOriginSync(k);
      const wasOrigin = !!(origin && origin.libraryId === String(args.id));
      try{ await deleteLibraryEntry(args.id); }
      catch(e){ return libraryFailure(e, args.id); }
      // 删掉的正好是当前草稿的来源卡 → 清掉来源，否则下次保存会「更新」一张已不存在的卡
      if(wasOrigin) writeOriginSync(k, null);
      const entries = await listLibraryEntries();
      return { ok:true, id:args.id, remaining: entries.length, originCleared: wasOrigin,
        draftDetached: wasOrigin,
        message: "已删除（id " + args.id + "），库里还剩 " + entries.length + " 条。"
          + (wasOrigin ? "当前草稿的来源关联已解除 —— **草稿内容仍在工具栏里**（这个工具不碰用户的草稿）；之后再保存会作为一张新卡进库。若用户本意是连草稿一起清掉，让用户点工坊的「清空」。" : "") };
    }
  });
  tool({
    name: "cc_rename_in_library",
    description: "【库·改名】按 ID 重命名已存条目。**同时写入 meta.name 与 draft.data.name**（单一事实来源）—— 此前只改 meta，于是侧边栏显示新名、导出的卡里还是旧名，用户反复改名却不明白为什么不生效。",
    parameters: { type:"object", properties:{ id:{type:"string"}, name:{type:"string", description:"新名称（列表名与卡内 data.name 一起改）"} }, required:["id","name"], additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      let meta;
      try{ meta=await renameLibraryEntry(args.id,args.name); }
      catch(e){ return libraryFailure(e, args.id); }
      const origin = readOriginSync(k);
      const isCurrent = !!(origin && origin.libraryId === String(args.id));
      let draftSynced = false;
      if(isCurrent){
        // 0.29.5（审计 P1）：库里的改名必须同步到**当前草稿**。只改库副本时，下一次
        // cc_save_to_library 会用草稿里的旧名把库名覆盖回去（实测：改名后保存一次就变回旧名，
        // 返回还说 updated；syncedDraftName 却一直报 true —— 谎报）。
        try{
          const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
          if(String(cur.data.name || "") !== meta.name){
            cur.data.name = meta.name;
            setDraft(ctx, cur, exec);
            draftSynced = true;
          }
          writeOriginSync(k, String(args.id), meta.name);
        }catch(e){}
      }
      return { ok:true, meta, syncedDraftName: draftSynced, syncedCurrentDraft: draftSynced,
        message: "已改名为「" + meta.name + "」（meta.name 与库内副本的 draft.data.name 同步更新，导出后就是这个名字）。"
          + (draftSynced ? "当前草稿的卡名也一并改了。" : "") };
    }
  });
  tool({
    name: "cc_get_library_entry",
    description: "【库·查单条】按 ID 获取单条完整草稿与 meta，用于模型在重命名/更新前确认内容。只想确认 meta 或某个字段时传 includeDraft:false，省上下文。",
    parameters: { type:"object", properties:{ id:{type:"string"}, includeDraft:{type:"boolean", description:"默认 true；只想确认 meta/字段时传 false"} }, required:["id"], additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      let obj;
      try{ obj=await loadLibraryEntry(args.id); }
      catch(e){ return libraryFailure(e, args.id); }
      const res = { ok:true, id:obj.id, meta:obj.meta };
      // 0.29.6（审计 P2）：回给模型的卡也补齐形状（库文件可能来自旧版本 / 手工编辑）
      if(args.includeDraft !== false) res.draft = normalizeCardShape(obj.draft);
      return res;
    }
  });

  // ——————————————————————————————————————————————————————————————
  // 0.5.0 新增工具：都来自 LLM 侧实测反馈的「无工具可调」清单
  // ——————————————————————————————————————————————————————————————

  // 【重置】空白起点。破坏性 → 必须显式 confirm，杜绝模型顺手清空用户的卡。
  tool({
    name: "cc_new_card",
    description: "【卡·重置】把当前会话草稿换成一张全新的空白卡（清空所有字段与世界书，并解除与已存卡的来源关联）。这是**破坏性操作**：必须先向用户确认（说明现状 + 影响），拿到明确同意后再带 confirm:true 调用；不带 confirm 时本工具只返回提示、不改任何数据。若用户只是想换一张已存卡继续，用 cc_list_library + cc_load_from_library。",
    parameters: { type:"object", properties:{ confirm:{type:"boolean", description:"必须在用户明确同意重置后传 true"} }, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      if(args.confirm !== true){
        const cur = getDraft(ctx, exec);
        const wf = await workflowFor(ctx, exec, cur);
        return { ok:false, needsConfirm:true, workflow: wf,
          message:"重置会清空当前草稿的全部内容（角色/五维/世界书/问候语）且无法撤销。当前草稿：" + (String(cur.data.name||"").trim() || "（未命名）") + "，世界书 " + wf.loreCount + " 条。请先向用户说明并征求同意；同意后再以 confirm:true 重新调用。" };
      }
      const fresh = makeEmptyCard();
      setDraft(ctx, fresh, exec);
      writeOriginSync(k, null);
      // P0-6 附带 bug 修：setDraft 会把 isNew 置 false，但重置出来的确实是一张全新草稿 ——
      // 第二轮实测里 `isNew` 两轮从未出现过 true，正是漏了这一处（它本该是「这张卡还没跟已存卡建立关联」的信号）。
      draftMeta(k).isNew = true;
      // S2（0.7.0）：成因是「有意重置」，不是「会话里突然没有草稿了」—— 清掉待告知标记，
      // 之后写入不再报「此前有未保存的内容可能已丢失」（第四轮实测：刚重置完就被吓一句，纯误报）。
      draftMeta(k).pendingFresh = null;
      const wf = await workflowFor(ctx, exec, fresh);
      return { ok:true, reset:true, workflow: wf,
        message:"已重置为空白草稿（并解除与已存卡的来源关联，之后保存会新建一张）。" + wf.next };
    }
  });

  // 【世界书元信息】此前 name/description/scan_depth/token_budget/recursive_scanning 一个都改不了
  tool({
    name: "cc_patch_book_meta",
    description: "【世界书·元信息】改 character_book 的顶层参数：name / description / scan_depth / token_budget / recursive_scanning。这些字段此前没有任何工具能改，导致导出的世界书永远是无名书、预算也调不了。合并式更新，只改传入的字段。参数必须是严格合法的 JSON（不要尾逗号、不要注释、不要单引号）。",
    parameters: {
      type:"object",
      properties:{
        name:{type:"string", description:"世界书名称（character_book.name）"},
        description:{type:"string", description:"世界书说明（character_book.description）"},
        scan_depth:{type:"number", description:"扫描深度：在最近 N 条消息里找触发词，常用 2-8"},
        token_budget:{type:"number", description:"世界书 token 预算，超出会被前端截断"},
        recursive_scanning:{type:"boolean", description:"是否递归扫描（被触发条目里的内容也能再触发其他条目）"},
        expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      cur.data.character_book = cur.data.character_book || {};
      const book = cur.data.character_book;
      const changed = [];
      if(args.name!==undefined) assignIfChanged(book, "name", textArg(args.name).slice(0,120), changed);
      if(args.description!==undefined) assignIfChanged(book, "description", textArg(args.description).slice(0,500), changed);
      if(typeof args.scan_depth==="number") assignIfChanged(book, "scan_depth", Math.max(1, Math.min(50, Math.round(args.scan_depth))), changed);
      if(typeof args.token_budget==="number") assignIfChanged(book, "token_budget", Math.max(0, Math.round(args.token_budget)), changed);
      if(args.recursive_scanning!==undefined) assignIfChanged(book, "recursive_scanning", !!args.recursive_scanning, changed);
      setDraft(ctx, cur, exec);
      const wf = await workflowFor(ctx, exec, cur);
      const used = lorebookTokens(book.entries);
      const res = { ok:true, changed, book: { name:book.name, description:book.description, scan_depth:book.scan_depth, token_budget:book.token_budget, recursive_scanning:book.recursive_scanning },
        lorebookTokens: used, draftStatus: draftStatusFor(k, cur), workflow: wf,
        message: "已更新世界书元信息（" + (changed.length ? changed.join("/") : "无改动") + "）。当前条目内容估算 " + used + " token / 预算 " + book.token_budget + "。" + wf.next };
      return res;
    }
  });

  // 【触发模拟】给一句话，看哪些条目会被触发 —— 写入时就能发现死条目，不用等用户聊两句
  tool({
    name: "cc_simulate_trigger",
    description: "【世界书·验】给一句用户真的会说的话，返回哪些条目会被触发（constant 条目永远算命中）+ 估算 token。用来在写入时就发现「keys 是维度名、真实对话永远不会命中」这类死条目。用 text 传一句，或用 texts 传多句批量验。",
    parameters: {
      type:"object",
      properties:{
        text:{type:"string", description:"一句测试文本，如「我们去旧校舍看看吧」"},
        texts:{type:"array", items:{type:"string"}, description:"多句批量测试（可与 text 并用）"}
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const cur = getDraft(ctx, exec);
      const book = cur.data.character_book || {};
      const entries = Array.isArray(book.entries) ? book.entries : [];
      const texts = [];
      // 0.9.0 报告：共享书里的条目在真实聊天里**同样会被触发**（客户端把全局书与卡内 character_book
      // 叠加），所以模拟必须把它们一起算 —— 否则会把「会命中」报成「不会命中」（实测低估约 3 倍）。
      // 0.10.0：作用域与 token 口径都走卡组层（sharedBookScopeFor / lorebookMetrics），本工具不再自己求和。
      const scope = await sharedBookScopeFor(ctx, exec);
      const shared = scope.entries;
      const metrics = lorebookMetrics(entries, shared);
      const pool = entries.map(e => ({ e: e, src: "card" })).concat(shared.map(e => ({ e: e, src: "shared" })));
      if(typeof args.text === "string" && args.text.trim()) texts.push(args.text);
      if(Array.isArray(args.texts)) args.texts.forEach(x => { if(typeof x === "string" && x.trim()) texts.push(x); });
      if(!texts.length) return { ok:false, error:"请用 text 或 texts 提供至少一句测试文本" };
      const hitsOf = (line) => {
        const lower = line.toLowerCase();
        return pool.filter(({ e }) => {
          if(!e || e.enabled === false) return false;
          if(e.constant) return true;                       // 常驻条目永远命中
          const keys = Array.isArray(e.keys) ? e.keys : [];
          return keys.some(k => {
            const key = String(k);
            if(!key) return false;
            if(e.use_regex){ try{ return new RegExp(key, "i").test(line); }catch{ return false; } }
            return lower.indexOf(key.toLowerCase()) >= 0;
          });
        });
      };
      const results = texts.map(line => {
        const hits = hitsOf(line);
        const cardHits = hits.filter(h => h.src === "card").map(h => h.e);
        const sharedHits = hits.filter(h => h.src === "shared").map(h => h.e);
        return {
          text: line, hitCount: hits.length, tokens: lorebookTokens(hits.map(h => h.e)),
          cardTokens: lorebookTokens(cardHits), sharedTokens: lorebookTokens(sharedHits),
          hits: hits.map(h => ({ name: String(h.e.name||""), source: h.src, constant: !!h.e.constant,
            keys: Array.isArray(h.e.keys)?h.e.keys:[], priority: h.e.priority })),
          missed: pool.filter(p => p.e.enabled !== false && hits.indexOf(p) < 0)
            .map(p => String(p.e.name||"") + (p.src === "shared" ? "（共享书）" : "")),
        };
      });
      const warnings = [];
      if(pool.length && results.every(r => r.hitCount === 0)) warnings.push("这些测试句一条都没触发。若用户很可能这么说，说明世界书的 keys 需要改成实体名（cc_update_lorebook_entry 或下次 cc_patch_world 带 loreKeys）");
      const never = entries.filter(e => e.enabled !== false && !e.constant && (!Array.isArray(e.keys) || e.keys.length === 0));
      if(never.length) warnings.push(never.length + " 条非 constant 条目没有 keys，永远触发不了：" + never.map(e=>String(e.name||"")).join("、"));
      const totalTokens = metrics.total.tokens;
      const res = { ok:true, simulated: results.length, results,
        lorebookTokens: totalTokens,
        tokenSplit: { card: metrics.card.tokens, shared: metrics.shared.tokens, total: totalTokens },
        sharedBook: shared.length ? { groupId: scope.groupId, name: scope.bookName, entries: shared.length, tokens: scope.tokens } : null,
        scanDepth: book.scan_depth,
        message: "模拟完成：" + results.map(r => "「" + r.text.slice(0,16) + "」→ 命中 " + r.hitCount + " 条（约 " + r.tokens + " token"
            + (r.sharedTokens ? "，其中共享书 " + r.sharedTokens : "") + "）").join("；")
          + (shared.length ? "。已把该组的共享世界书（" + shared.length + " 条 / 约 " + scope.tokens + " token）一并算入。" : "") };
      if(warnings.length) res.warnings = warnings;
      return res;
    }
  });

  // 【静态体检】不需要测试句的那一半检查
  tool({
    name: "cc_lint_lorebook",
    description: "【世界书·静态检查】体检世界书：空 keys、只有维度名的 keys、keys 与 content 无交集、触发词重复、constant 数量、@@decorator 缺失、token 预算占用、**最坏情况单次触发量**（一句话命中多个条目时的 token 爆炸 —— 这一项调大 token_budget 盖不住）。写完世界书后调一次，比肉眼推理 keys 命中率靠谱。",
    parameters: { type:"object", properties:{}, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const cur = getDraft(ctx, exec);
      const book = cur.data.character_book || {};
      const entries = Array.isArray(book.entries) ? book.entries : [];
      const issues = [];
      const add = (level, code, message, names, source) => issues.push({ level, code, message, entries: names || [], source: source || "card" });
      // 0.9.0 报告：共享世界书是同一个世界观的一部分，聊天时与卡内 character_book **一起进 prompt**，
      // 所以预算、最坏情况都得把它们并起来算；同时拆出「卡内 / 共享 / 合计」三段，免得又变成一笔糊涂账。
      const scope = await sharedBookScopeFor(ctx, exec);
      const shared = scope.entries;
      // 0.10.0：三段统计与「最坏情况」都从卡组层取 —— 数字只有一个来源，本工具不再自己求和。
      const metrics = groupMetrics({ card: entries, book: shared });
      const m = metrics.legacy;   // { card, shared, total, all } —— 与 0.9.x 的 lorebookMetrics 同形
      const all = m.all;
      const cardTokens = m.card.tokens;
      const sharedTokens = m.shared.tokens;
      const used = m.total.tokens;
      // —— 逐条质量检查：卡内与共享书**都要查**，触发词冲突跨两者一起算 ——
      // 第五轮报告修正了上一版写下的「边界」：那时说「共享书条目的质量走 cc_get_shared_book 那条线」，
      // 可那条线上根本没有这个能力（只有重复检测），共享书于是成了没人体检的一格 —— 往书里塞一条同时
      // 踩三类的坏条目，两个工具都不出声。共享书多卡共用、又没有「卡」这个载体，**比卡内更需要主动报**。
      // 现在两边共用 auditLoreEntries 这一把尺子。
      auditLoreEntries([{ source: "card", entries: entries }, { source: "shared", entries: shared }])
        .issues.forEach(i => issues.push(i));
      // 0.29.5（Issue #7 兜底）：五维（extensions.cc_world）与对应 auto 条目正文不一致 ——
      // 工坊五维面板读的是五维那一份，对话插入的是条目那一份，两者分叉时用户看到的是旧内容。
      // 与 cc_validate / 宿主「校验」共用 lib/group-layer.js 的同一份判定。
      auditWorldEntryDrift(cur).issues.forEach(function(i){
        add("warn", i.code, i.message, i.entries, "card");
      });
      // 0.13.0：目标能力审计（不是 CCv3 规范问题，而是「这份世界书导出到 SillyTavern 会不会失效」）：
      // use_regex / priority / ST 不实现的装饰器 / 非法装饰器值。能力矩阵在 adapter 里，工具侧只消费。
      auditForTarget("sillytavern", { entries: all }).forEach(function(i){
        if(issues.some(function(x){ return x.code === i.code && x.message === i.message; })) return;
        add(i.level === "info" ? "warn" : i.level, i.code, i.message, i.refs || [], "card");
      });
      // 存在性检查走**合计**口径（卡内 + 共享书）—— 第四轮报告：这里此前只数卡内，于是同一份返回里
      // 「constantEntries: 1」与「没有 constant 常驻条目」并列出现（计算已经改对了，判断没跟着换变量）。
      if(all.length && !m.total.constant) add("warn", "no-constant", "没有 constant 常驻条目（卡内与共享书都没有）：世界观基调只在命中触发词时才出现", [], "mixed");
      if(all.length && !m.total.hasDecorator) add("warn", "no-decorator", "所有条目都没有 @@decorator（@@position/@@depth/@@activate），插入位置全用默认值", [], "mixed");
      const budget = Number(book.token_budget||0) || 0;
      if(budget>0 && used>budget){
        add("warn", "over-budget", "估算 " + used + " token（卡内 " + cardTokens + " + 共享书 " + sharedTokens + "），已超出本卡 token_budget=" + budget
          + (shared.length ? " —— 注意共享书是**独立一本**、由客户端分别管预算，调本卡预算盖不住它" : ""), [], "card");
      }
      // N2（0.7.0）：总量与「单次触发」是两个独立风险，只报总量会让「调大预算」看起来像修好了。
      // 范围 = 卡内 + 共享书（derived.worstCase 就是按这个范围算的，与 0.9.x 逐字一致）。
      const worst = metrics.derived.worstCase;
      const worstCase = { tokens: worst.tokens, constantTokens: worst.constantTokens, budget, entries: worst.entries,
        overBudget: budget > 0 && worst.tokens > budget, sharedEntries: shared.length };
      if(worstCase.overBudget){
        add("warn", "worst-case-over-budget", "最坏情况单次触发约 " + worst.tokens + " token（含常驻 " + worst.constantTokens + "，预算 " + budget + "）：「" + worst.entries.join(" + ") + "」一句话就吃光整份预算（调大 token_budget 盖不住这条）。", worst.entries, "mixed");
      }
      if(!String(book.name||"").trim()) add("warn", "book-unnamed", "世界书没有名字（character_book.name 为空，导出后是一本无名的书）", [], "card");
      if(shared.length && !String(scope.bookName||"").trim()) add("warn", "shared-book-unnamed", "该组的共享世界书没有名字（导出成 lorebook_v3 文件后别人不知道叫什么）—— 用 cc_patch_shared_book 的 name 参数命名", [], "shared");
      const errorCount = issues.filter(i => i.level === "error").length;
      const lints = issues.filter(i => i.level === "error" || i.level === "warn").length;
      return { ok:true,
        entries: all.length,
        entriesSplit: { card: entries.length, shared: shared.length, total: all.length },
        manualEntries: m.card.manual,
        constantEntries: m.total.constant,
        lorebookTokens: used,
        tokenSplit: { card: cardTokens, shared: sharedTokens, total: used },
        sharedBook: shared.length ? { groupId: scope.groupId, name: scope.bookName, entries: shared.length, tokens: scope.tokens } : null,
        tokenBudget: budget, worstCase,
        issues, errorCount, warningCount: issues.length - errorCount,
        message: (issues.length
          ? "体检发现 " + issues.length + " 个问题（" + errorCount + " 个会真的不工作）：" + issues.map(i=>i.message).join("；")
          : "世界书体检通过：没有发现结构性问题。")
          + (shared.length ? "（含该组共享世界书 " + shared.length + " 条 / 约 " + sharedTokens + " token，共 " + lints + " 项在册）" : "") };
    }
  });

  // ——————————————————————————————————————————————————————————————
  // 0.8.0 新增工具：人物关系图谱（4 个）
  // 关系数据活在插件侧（<DSH_HOME>/cc-groups/），**不写进 CCv3 任何字段**；要让分享出去的卡
  // 自包含，就用 cc_render_relations 把关系渲染进 description 的固定标记区。
  // 分组本身由用户在工坊右侧「已存角色」里创建与维护（「同一世界观拉进同一组」），工具侧只读写关系。
  // ——————————————————————————————————————————————————————————————

  tool({
    name: "cc_get_relations",
    description: "【关系·读】查看当前卡所在分组的人物关系网（三维：方向 from→to / 类型 type / 强度 strength 1-5）。默认只回与当前卡相关的边（省上下文）。关系存在插件侧、不写进卡；卡还没入库或没入组时会明确告知并列出现有分组 —— 别硬猜分组 id。改关系用 cc_patch_relations，写进卡里用 cc_render_relations。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：显式指定分组 id（默认用当前卡所属分组）" },
        scope:{ type:"string", enum:["mine","all"], description:"mine（默认）= 只回与当前卡相关的边；all = 回整组节点与边" },
        includeNodes:{ type:"boolean", description:"是否附带节点清单（默认 true）" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok){
        return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
          message: (r.cardId ? "这张卡（" + r.cardId + "）还没有加入任何分组。" : "当前草稿还没有关联已存卡（没有来源 id）。")
            + "关系网按分组组织：请让用户在工坊右侧「已存角色」里新建分组、把同一世界观的卡拉进同一组，然后重试。现有分组："
            + (r.groups.length ? r.groups.map(g => g.name + "（" + g.id + "，" + g.memberCount + " 卡 / " + g.edgeCount + " 关系）").join("；") : "（暂无）") };
      }
      const g = r.group, myNode = r.myNode;
      const scope = (args.scope === "all") ? "all" : "mine";
      const edges = (scope === "all" || !myNode) ? g.edges.slice() : g.edges.filter(e => e.from === myNode.id || e.to === myNode.id);
      const needIds = new Set();
      edges.forEach(e => { needIds.add(e.from); needIds.add(e.to); });
      if(myNode) needIds.add(myNode.id);
      const nodes = g.nodes.filter(n => scope === "all" || needIds.has(n.id) || n.kind === "card");
      const res = { ok:true,
        group: { id: g.id, name: g.name, rev: g.rev },
        cardId: r.cardId || null, myNodeId: myNode ? myNode.id : null, scope,
        edges: edges.map(e => ({
          id: e.id, from: e.from, to: e.to,
          fromName: nameOfNode(g.nodes, e.from), toName: nameOfNode(g.nodes, e.to),
          type: e.type, typeLabel: REL_TYPE_LABELS[e.type] || e.type, label: e.label || "",
          strength: e.strength, direction: e.direction, note: e.note,
          mine: myNode ? (e.from === myNode.id ? "out" : (e.to === myNode.id ? "in" : null)) : null,
        })),
        groups: r.groups,
        message: "分组「" + g.name + "」共 " + g.nodes.length + " 个节点 / " + g.edges.length + " 条关系"
          + (scope === "mine" ? "；与当前卡相关 " + edges.length + " 条。" : "。") };
      if(args.includeNodes !== false) res.nodes = nodes.map(n => ({ id:n.id, kind:n.kind, cardId:n.cardId, name:n.name, aliases:n.aliases, orphan: n.kind === "card" && !n.cardId }));
      return res;
    }
  });

  tool({
    name: "cc_patch_relations",
    description: "【关系·改】增删改人物关系（三维：方向 from→to / 类型 type / 强度 strength）。ops 是动作数组：{op:\"addNode\",kind:\"npc\"|\"card\",cardId?,name,aliases?} / {op:\"updateNode\",nodeId,name?,aliases?} / {op:\"removeNode\",nodeId,removeEdges?} / {op:\"addEdge\",from,to,type,strength,direction,note?} / {op:\"updateEdge\",edgeId,同 addEdge 的字段} / {op:\"removeEdge\",edgeId}。type 取值 family/romance/mentor/friend/colleague/rival/enemy/debt/superior/other；direction：mutual=对等（一条边即可）｜one-way=不对称（A→B 与 B→A 可以不同，这正是「三维」的价值）。**只改插件侧图谱**，要进卡请再调 cc_render_relations。删节点/删边是破坏性操作，先与用户确认。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        ops:{ type:"array", items:{ type:"object", additionalProperties:true }, description:"动作数组，逐项见工具说明" },
        expectedGroupRev:{ type:"number", description:"可选乐观锁：传上次 cc_get_relations 返回的 group.rev。**注意与 expectedRev 不同** —— expectedRev 是草稿的版本号（包装层统一校验），这里校验的是**分组图谱**的版本" },
      },
      required:["ops"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok){
        return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
          message: "这张卡还没入库或没加入分组，关系无处可放。请让用户先在工坊右侧「已存角色」里建组并把它拉进去。" };
      }
      const g = r.group;
      // ⚠️ 分组 rev 与草稿 rev 是两件事：expectedGroupRev 校验**图谱**，expectedRev（包装层）校验**草稿**。
      // 曾经两者同名，结果传分组 rev 会被包装层当成草稿 rev 拒掉（且错误文案说「草稿已被外部修改」，极具误导性）。
      const applied = applyGroupOps(g, args.ops);
      if(!applied.applied.length){
        return { ok:false, error:"没有任何 op 生效（原因见 rejected）", rejected: applied.rejected, group: { id: g.id, name: g.name, rev: g.rev } };
      }
      // 0.29.6（审计 P2）：CAS 交给 writeGroup（检查与写入必须基于同一次读盘，否则并发都能通过）
      let saved;
      try{
        saved = await writeGroup(applied.group, typeof args.expectedGroupRev === "number" ? args.expectedGroupRev : null);
      }catch(e){
        if(e && e.code === "stale-rev"){
          return { ok:false, staleGroupRev:true, expectedGroupRev: e.expectedRev, actualRev: e.actualRev,
            group: { id: g.id, name: g.name, rev: e.actualRev },
            error: "分组「" + g.name + "」已被外部修改（期望 rev=" + e.expectedRev + "，实际 rev=" + e.actualRev + "）—— 先 cc_get_relations 重新读一遍再改。" };
        }
        throw e;
      }
      return { ok:true, applied: applied.applied, rejected: applied.rejected,
        group: { id: saved.id, name: saved.name, rev: saved.rev },
        nodes: saved.nodes.map(n => ({ id:n.id, kind:n.kind, name:n.name, cardId:n.cardId, aliases:n.aliases })),
        edges: saved.edges.map(e => ({ id:e.id, from:e.from, to:e.to, type:e.type, strength:e.strength, direction:e.direction, note:e.note })),
        message: "已改 " + applied.applied.length + " 项"
          + (applied.rejected.length ? "（" + applied.rejected.length + " 项被拒：" + applied.rejected.map(x => x.error).join("；") + "）" : "")
          + "。图谱 rev=" + saved.rev + "；把关系写进卡里请再调 cc_render_relations，并 cc_save_to_library 落库。" };
    }
  });

  tool({
    name: "cc_render_relations",
    description: "【关系·渲染】把当前卡在图谱里的关系渲染进 description 的固定标记区（<!-- cc-relations:begin --> … <!-- cc-relations:end -->），让**导出的卡自包含** —— 别人拿到卡就能看到这些关系，不依赖插件数据。默认只写「我对别人的看法」（出边）；includeIncoming:true 时追加一节「他们眼中的我」。dryRun:true 只回预览不改动。渲染后要 cc_save_to_library 才落库；重复渲染是**替换**，不会越写越长。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        includeIncoming:{ type:"boolean", description:"是否额外渲染「他们眼中的我」（默认 false）" },
        dryRun:{ type:"boolean", description:"true = 只回预览、不改草稿" },
        expectedGroupRev:{ type:"number", description:"可选乐观锁：**分组** rev 不符则拒绝（与草稿的 expectedRev 不同）" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok){
        return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
          message: "这张卡还没入库或没加入分组，没有关系可渲染。" };
      }
      const g = r.group;
      if(!r.myNode){
        return { ok:false, error:"分组「" + g.name + "」里没有这张卡的节点：先在工坊关系视图里把它加入分组（或用 cc_patch_relations 加一个 kind:\"card\" 的节点）。" };
      }
      if(typeof args.expectedGroupRev === "number" && args.expectedGroupRev !== g.rev){
        return { ok:false, staleGroupRev:true, expectedGroupRev: args.expectedGroupRev, actualRev: g.rev,
          error:"分组「" + g.name + "」已被外部修改（期望 rev=" + args.expectedGroupRev + "，实际 rev=" + g.rev + "）—— 先 cc_get_relations 重读再渲染。" };
      }
      const section = renderRelationsSection(r.myNode.id, g.nodes, g.edges, { includeIncoming: args.includeIncoming === true });
      const cur = JSON.parse(JSON.stringify(getDraft(ctx, exec)));
      const before = String((cur.data && cur.data.description) || "");
      const after = spliceRelations(before, section, "rev=" + g.rev + " group=" + g.id);
      const changed = before !== after;
      // 计数必须与渲染**同一口径**（outgoingEdgesOf 含「指向我的 mutual 边」），否则会出现
      // 「预览说 1 条、实际写出 2 条」这种对不上账的返回。
      const outgoing = outgoingEdgesOf(r.myNode.id, g.edges).length;
      if(args.dryRun === true){
        return { ok:true, dryRun:true, changed, outgoing, section, preview: after,
          group: { id: g.id, name: g.name, rev: g.rev },
          message: "预览：将写入 " + outgoing + " 条关系（" + (changed ? "description 会变化" : "与现状一致，无需重写") + "）。" };
      }
      if(changed){
        // ⚠️ 这一行曾经漏掉：changed 算出来了、setDraft 也调了，但 description 还是旧值 —— 表现是
        // 「返回 changed:true 而卡里什么都没变」，而且不好看出来（rev 照样递增）。
        cur.data.description = after;
        setDraft(ctx, cur, exec);
      }
      return { ok:true, changed, changedFields: changed ? ["description"] : [], outgoing, description: after,
        group: { id: g.id, name: g.name, rev: g.rev }, workflow: await workflowFor(ctx, exec, cur),
        message: (changed ? "已把 " + outgoing + " 条关系写进 description 的【关系】段" : "description 里已经是最新关系，无需改动")
          + "。注意：这只改了**当前草稿**，要落库请再调 cc_save_to_library（或让用户在工坊点「保存当前」）。" };
    }
  });

  tool({
    name: "cc_group_check",
    description: "【关系·体检】跨卡检查一个分组：图谱结构（孤儿节点 / 悬空关系 / 重名节点 / 未知类型）、卡内【关系】段（没渲染 / 落后于图谱）、**群聊每轮固定开销**（成员卡 constant + 共享书 constant vs 最小预算 —— 卡越多这块钱越贵，单卡体检看不出来）、**共享书条目质量**（死 key / 只有维度名的 key）、**跨卡一致性**（同一个触发词被多张卡共用、卡内条目与共享书逐字重复、组内五维漂移、成员卡全 auto）。做完一批群聊卡后调一次。用 checks 可只跑其中几类（structure / relations / budget / lore-quality / cross-card）。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        checks:{ type:"array", items:{ type:"string" }, description:"可选：只跑指定检查类别（structure / relations / budget / lore-quality / cross-card），缺省全跑" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok){
        return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
          message: "这张卡还没入库或没加入分组，没有可体检的对象。" };
      }
      const g = r.group;
      // 0.10.0：成员与共享书从卡组作用域取（一次读盘、形状唯一）—— 不再自己 readBookRaw + normalizeBook。
      const scope = await groupScope({ groupId: g.id, include: "summary" });
      const memberIds = scope.memberIds;
      const cards = await libraryCardsFor(memberIds);
      const sharedEntries = scope.book ? scope.book.entries : [];
      // 数字与跨卡检查的输入都来自卡组层：metrics 给预算类，scope 给跨卡一致性（成员条目与五维）
      const metrics = groupMetrics({ cardId: scope.cardId, card: [], members: scope.members, book: sharedEntries });
      const res = checkGroup(g, memberIds, cards, sharedEntries, { checks: args.checks, scope: scope, metrics: metrics });
      const errorCount = res.issues.filter(i => i.level === "error").length;
      return { ok:true,
        group: { id: g.id, name: g.name, rev: g.rev },
        issues: res.issues, stats: res.stats,
        checks: res.ran, byCheck: res.byCheck,     // 跑过哪些类别 / 每类几条（0.10.0）
        errorCount, warningCount: res.issues.length - errorCount,
        members: cards.map(c => ({ id: c.id, name: c.name })),
        message: res.issues.length
          ? "分组「" + g.name + "」发现 " + res.issues.length + " 个问题（" + errorCount + " 个会真的不工作）：" + res.issues.map(i => i.message).join("；")
          : "分组「" + g.name + "」体检通过：" + res.stats.members + " 张成员卡 / " + res.stats.edges + " 条关系，没有结构性问题。" };
    }
  });

  // ———————————————— 分组管理（0.8.0 补：LLM 侧的增删改查）————————————————
  // 此前 LLM 只能读写**组内图谱**，却改不了「哪张卡属于哪个组」：卡一旦掉组，模型既救不回来、
  // 也建不了新组，只能干等用户点界面 —— 而真正高频使用这套工具的恰恰是模型（用户自己说的）。
  // 四个动作（查/增/改/删）+ 一个归位，落盘规则与宿主半的 cc_listGroups / cc_createGroup /
  // cc_renameGroup / cc_deleteGroup / cc_setCardGroup 逐条对齐。

  tool({
    name: "cc_list_groups",
    description: "【分组·查】列出全部人物关系分组：每组有多少成员卡 / 节点 / 关系，以及**当前卡在哪一组**。改某张卡的分组用 cc_set_card_group；建组 / 改名 / 删组用 cc_create_group / cc_rename_group / cc_delete_group。",
    parameters: {
      type:"object",
      properties:{ includeCards:{ type:"boolean", description:"是否额外列出未分组的卡（默认 true，最多 20 张）" } },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const origin = readOriginSync(k);
      const cardId = (origin && origin.libraryId) ? String(origin.libraryId) : "";
      const entries = await listLibraryEntries();
      const mine = cardId ? (entries.find(e => e.id === cardId) || null) : null;
      const groups = await groupSummaries();
      const ungrouped = entries.filter(e => !String(e.groupId || ""));
      const myGroupId = (mine && mine.groupId) ? String(mine.groupId) : null;
      const myGroup = myGroupId ? (groups.find(g => g.id === myGroupId) || null) : null;
      const res = {
        ok:true,
        groups: groups.map(g => Object.assign({}, g, { isMine: g.id === myGroupId })),
        groupCount: groups.length, cardCount: entries.length, ungroupedCount: ungrouped.length,
        cardId: cardId || null, cardName: mine ? mine.name : "", groupId: myGroupId,
        message: groups.length
          ? "共 " + groups.length + " 个分组、库里 " + entries.length + " 张卡（" + ungrouped.length + " 张未分组）"
            + (mine
              ? "；当前卡「" + mine.name + "」" + (myGroup
                ? "在分组「" + myGroup.name + "」里"
                : (myGroupId ? "的 groupId 指向一个已不存在的分组（" + myGroupId + "），建议用 cc_set_card_group 重新归位" : "还没有加入分组"))
              : "")
            + "。"
          : "还没有任何分组" + (entries.length ? "（库里有 " + entries.length + " 张卡）" : "") + "：用 cc_create_group 建一个，再用 cc_set_card_group 把卡放进去。",
      };
      if(args.includeCards !== false) res.ungroupedCards = ungrouped.slice(0, 20).map(e => ({ id: e.id, name: e.name }));
      return res;
    }
  });

  tool({
    name: "cc_create_group",
    description: "【分组·增】新建一个人物关系分组（群聊 / 同一世界观的一批卡放一起）。分组是插件侧数据、不会自动进卡 —— 关系要进卡请再调 cc_render_relations。同名分组已存在时**默认拒绝**并回已有 id（避免出现两个同名组）；确实要重名再传 allowDuplicate:true。",
    parameters: {
      type:"object",
      properties:{
        name:{ type:"string", description:"分组名（≤60 字）" },
        note:{ type:"string", description:"可选备注（≤200 字）" },
        allowDuplicate:{ type:"boolean", description:"默认 false：同名分组已存在则拒绝并告知 existingGroupId" },
      },
      required:["name"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args){
      const name = String(args.name || "").trim().slice(0, 60);
      if(!name) return { ok:false, error:"分组名不能为空" };
      const dup = findGroupByName(await listGroups(), name, "");
      if(dup && args.allowDuplicate !== true){
        return { ok:false, duplicate:true, existingGroupId: dup.id, groups: await groupSummaries(),
          message:"已有同名分组「" + dup.name + "」（id " + dup.id + "）—— 直接把卡放进去就行：cc_set_card_group({groupId:\"" + dup.id + "\"})；确实要另建一个同名的再传 allowDuplicate:true。" };
      }
      const g = await writeGroup({ id: newGroupId(), name, note: String(args.note || "").slice(0, 200), nodes: [], edges: [] });
      return { ok:true, group: { id:g.id, name:g.name, note:g.note, rev:g.rev },
        groups: await groupSummaries(),
        message:"已建分组「" + g.name + "」（id " + g.id + "）。用 cc_set_card_group 把卡放进去，再用 cc_patch_relations 在组内建关系。" };
    }
  });

  tool({
    name: "cc_rename_group",
    description: "【分组·改】改分组名或备注（至少传一个）。只改分组本身，不动成员卡与关系；改成与别的分组同名时默认拒绝，除非 allowDuplicate:true。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"分组 id（见 cc_list_groups）" },
        name:{ type:"string", description:"新分组名（≤60 字）" },
        note:{ type:"string", description:"新备注（≤200 字；空串 = 清空备注）" },
        allowDuplicate:{ type:"boolean", description:"默认 false：与别的分组撞名则拒绝" },
      },
      required:["groupId"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args){
      const gid = safeGroupId(args.groupId);
      const found = await readGroupRaw(gid);
      if(!found) return { ok:false, notFound:true, groups: await groupSummaries(), message:"分组不存在：" + String(args.groupId) + " —— 先 cc_list_groups 看现有分组。" };
      const g = normalizeGroup(found.obj);
      const wantName = (typeof args.name === "string" && args.name.trim()) ? args.name.trim().slice(0, 60) : "";
      const wantNote = (typeof args.note === "string") ? args.note.slice(0, 200) : null;
      if(!wantName && wantNote === null) return { ok:false, error:"至少传 name 或 note 之一" };
      if(wantName){
        const dup = findGroupByName(await listGroups(), wantName, gid);
        if(dup && args.allowDuplicate !== true){
          return { ok:false, duplicate:true, existingGroupId: dup.id, groups: await groupSummaries(),
            message:"已有同名分组「" + dup.name + "」（id " + dup.id + "）—— 换个名字，或确实要重名再传 allowDuplicate:true。" };
        }
      }
      const changed = [];
      if(wantName && wantName !== g.name){ changed.push("name"); g.name = wantName; }
      if(wantNote !== null && wantNote !== g.note){ changed.push("note"); g.note = wantNote; }
      // 无实际改动不写盘：同 N4 家规（空改动不该白涨 rev，否则别人手上的 rev 前提会被无变化打掉）
      if(!changed.length) return { ok:true, changed:[], group:{ id:g.id, name:g.name, note:g.note, rev:g.rev }, message:"分组「" + g.name + "」的名字与备注本来就是这两样，没有改动。" };
      const saved = await writeGroup(g);
      return { ok:true, changed, group:{ id:saved.id, name:saved.name, note:saved.note, rev:saved.rev },
        groups: await groupSummaries(),
        message:"已改分组「" + saved.name + "」的 " + changed.join(" / ") + "（rev=" + saved.rev + "）。" };
    }
  });

  tool({
    name: "cc_delete_group",
    description: "【分组·删·破坏性】删除一个人物关系分组：**组里的节点与关系会一起消失且不可恢复**；成员卡本身不会被删，只是离开这个组。默认必须带 confirm:true 才真的执行 —— 第一次调用只回该组有多少节点/关系，供你先与用户确认。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"分组 id（见 cc_list_groups）" },
        confirm:{ type:"boolean", description:"必须显式传 true 才执行删除" },
      },
      required:["groupId"],
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args){
      const gid = safeGroupId(args.groupId);
      const found = await readGroupRaw(gid);
      if(!found) return { ok:false, notFound:true, groups: await groupSummaries(), message:"分组不存在：" + String(args.groupId) + " —— 先 cc_list_groups 看现有分组。" };
      const g = normalizeGroup(found.obj);
      const members = await groupMemberIds(gid);
      if(args.confirm !== true){
        // 盘点必须把**共享世界书**也算进「会被删掉且不可恢复」的东西里（第二轮报告 4.1）：
        // 那可能是用户花了很多时间整理的设定，而原先的破坏性提示只提了节点/关系。
        const bf = await readBookRaw(gid);
        const bookCount = bf ? normalizeBook(bf.obj, gid).data.entries.length : 0;
        return { ok:false, needConfirm:true,
          group: { id:g.id, name:g.name, nodeCount:g.nodes.length, edgeCount:g.edges.length, memberCount:members.length },
          bookEntries: bookCount, hasBook: !!bf,
          message:"「" + g.name + "」里有 " + g.nodes.length + " 个节点 / " + g.edges.length + " 条关系，删组会一起删掉且不可恢复；" + members.length + " 张成员卡不会被删，只会离开这个组。"
            + (bf ? "本组另有共享世界书 " + bookCount + " 条（" + (String(normalizeBook(bf.obj, gid).data.name||"").trim() || "未命名") + "），也会一并删除且不可恢复。" : "")
            + "与用户确认后重调并带 confirm:true。" };
      }
      const del = await deleteGroupWithMembers(gid);
      const bookDeleted = await deleteBook(gid);   // 0.9.0：组级共享世界书随组一起删（留下就是孤儿文件）
      return { ok:true, deleted: del.deleted, memberCleared: del.memberCleared, bookDeleted,
        groups: await groupSummaries(),
        message:"已删除分组「" + del.deleted.name + "」（连同 " + del.deleted.nodeCount + " 个节点 / " + del.deleted.edgeCount + " 条关系）；" + del.memberCleared + " 张成员卡已移出分组，卡本身没删。"
          + (bookDeleted ? "该组的共享世界书也一并删除了。" : "") };
    }
  });

  tool({
    name: "cc_set_card_group",
    description: "【分组·归位】把一张已存卡放进分组 / 换组 / 移出。**不传 groupId（或传 null / 空串）= 移出分组**。cardId 省略时用**当前草稿的来源卡**（你正在做的那张）。入组时若组里还没有它的节点会自动补一个；移出**不删节点与关系**（以后放回来关系还在）。卡因任何原因掉了组，也用它自救。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"目标分组 id（见 cc_list_groups）。**不传 / null / 空串 = 移出分组**" },
        cardId:{ type:"string", description:"可选：要归位的已存卡 id（见 cc_list_library）；默认用当前草稿的来源卡" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const entries = await listLibraryEntries();
      const k = keyFor(ctx, exec);
      const origin = readOriginSync(k);
      const fromOrigin = (origin && origin.libraryId) ? String(origin.libraryId) : "";
      const cardId = (typeof args.cardId === "string" && args.cardId.trim()) ? args.cardId.trim() : fromOrigin;
      if(!cardId){
        const ungrouped = entries.filter(e => !String(e.groupId || ""));
        return { ok:false, needCardId:true, cardId:null,
          groups: await groupSummaries(),
          cards: entries.slice(0, 20).map(e => ({ id:e.id, name:e.name, groupId: e.groupId ? String(e.groupId) : null })),
          message:"当前草稿还没入库（没有来源卡 id），不知道要归位哪张卡：先用 cc_save_to_library 落库，或从 cc_list_library 拿到 id 后带上 cardId 重调。"
            + (ungrouped.length ? " 库里现在有 " + ungrouped.length + " 张未分组的卡。" : "") };
      }
      let r;
      try{ r = await assignCardToGroup(cardId, (args.groupId === null || args.groupId === undefined) ? null : String(args.groupId)); }
      catch(e){
        const code = e && e.code;
        if(code === "ENOENT") return { ok:false, notFound:true, cardId, cards: entries.slice(0, 20).map(x => ({ id:x.id, name:x.name })),
          message:"库里找不到这张卡：" + cardId + "（可能已被删除）—— 卡 id 见 cc_list_library。" };
        if(code === "not-found") return { ok:false, notFound:true, groupId: String(args.groupId), groups: await groupSummaries(),
          message:"分组不存在：" + String(args.groupId) + " —— 先 cc_create_group 建组，或 cc_list_groups 看现有 id。" };
        throw e;
      }
      const groups = await groupSummaries();
      const g = r.groupId ? (groups.find(x => x.id === r.groupId) || null) : null;
      return { ok:true,
        cardId: r.cardId, cardName: r.cardName,
        groupId: r.groupId, group: g ? { id:g.id, name:g.name, rev:g.rev, memberCount:g.memberCount } : null,
        previousGroupId: r.previousGroupId, nodeId: r.nodeId || null, revived: r.revived === true,
        groups,
        message: r.groupId
          ? "已把「" + r.cardName + "」放进分组「" + (g ? g.name : r.groupId) + "」"
            + (r.previousGroupId && r.previousGroupId !== r.groupId ? "（从分组 " + r.previousGroupId + " 换过来的）" : "")
            + "，这组现在有 " + (g ? g.memberCount : "?") + " 张成员卡。关系用 cc_patch_relations 改，写完用 cc_render_relations 进卡。"
          : "已把「" + r.cardName + "」移出分组"
            + (r.previousGroupId ? "（原来在分组 " + r.previousGroupId + "）" : "")
            + "。组里的节点与关系**保留**了 —— 之后放回去，关系还在。" };
    }
  });

  // ———————————————— 组级共享世界书（0.9.0）————————————————
  // 一组一份：世界设定（年表/势力/地理/力量/日常）提到共享书，成员卡里只留角色私有条目。
  // 导出后有两种形态，各有各的读者（0.9.1 补）：CCv3 官方 lorebook_v3 JSON 给认这个规范的客户端；
  // **SillyTavern 只认它自己的 `{entries:{…}}`**（ST 的 /api/worldinfo/import 首句就查顶层 entries，
  // 拖 lorebook_v3 进去实测 400）—— 工坊导出页两枚按钮分别对应，别混着说。

  tool({
    name: "cc_get_shared_book",
    description: "【共享书·查】读当前（或指定）分组的**组级共享世界书**（一组一份、整组共用），并报出「成员卡之间有多少条重复条目」—— 那些就是该提升到共享书的。共享书是独立文件，工坊导出页给两种形态：**CCv3 独立世界书**（`{spec:\"lorebook_v3\", data}`，给支持该规范的客户端绑成全局世界书）与 **SillyTavern 世界书**（`{entries:{…}}`）。⚠️ SillyTavern 的导入接口只认后者（它连 `lorebook_v3` 都不认，直接拖前者进去会被判 400 Bad Request）—— 所以「交给客户端」时要说清是哪种，别让用户拿到 CCv3 那份去导 ST。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        includeContent:{ type:"boolean", description:"true = 连条目全文一起回（默认只回 name/keys/长度/前 80 字，省上下文）" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok) return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
        message:"当前卡还没入库或没加入分组，而共享世界书是按组存放的 —— 先 cc_create_group / cc_set_card_group 把它归到一组。" };
      const g = r.group;
      // 0.10.0：书与成员都从卡组作用域取（一次读盘、形状唯一）—— 本工具不再自己 readBookRaw + normalizeBook。
      const scope = await groupScope({ groupId: g.id, include: "summary" });
      const cards = await bookCardsFor(scope.memberIds);   // scan 要比内容，需要完整条目
      const book = (scope.book && scope.book.doc) ? scope.book.doc : null;
      const found = !!book;
      // 把**书**一起交给 scan —— 否则「卡内条目与共享书逐字重复」这一类（`cc_apply_shared_book` 回填进卡的副本）
      // 谁都看不见：卡片之间没有重复、书里也没有重复，于是两个工具都说「没有重复」，而那几份副本就躺在卡里
      // 等着和共享书双重插入（第二轮报告 P1）。
      const scan = scanSharedEntries(cards, book ? book.data.entries : []);
      const duplicates = scan.candidates.map(c => ({ signature: c.signature, name: c.name, cardNames: c.cardNames,
        chars: c.chars, savedChars: c.savedChars, nameMismatch: c.nameMismatch, keysMismatch: c.keysMismatch, preview: c.preview }));
      const bookDuplicates = scan.bookDupes.map(c => ({ kind: c.kind, signature: c.signature, name: c.name, cardNames: c.cardNames,
        chars: c.chars, savedChars: c.savedChars, preview: c.preview }));
      // 共享书**自己的**逐条质量检查（第五轮报告：这条线上此前只有重复检测，那四类检查在书上是空的）。
      // 与 cc_lint_lorebook 共用同一把尺子（auditLoreEntries）—— 一份 issue 带 contentKeys，可直接改。
      const bookLint = auditLoreEntries([{ source: "shared", entries: book ? book.data.entries : [] }]);
      const base = { ok:true, group:{ id:g.id, name:g.name, rev:g.rev }, exists: !!found,
        bookRev: book ? bookRevOf(book) : 0,
        cards: cards.map(c => ({ id:c.id, name:c.name, entries:(c.entries||[]).length })),
        duplicates, bookDuplicates, duplicateStats: scan.stats,
        lint: { issues: bookLint.issues, errorCount: bookLint.errorCount, warningCount: bookLint.issues.length - bookLint.errorCount } };
      if(!found){
        return Object.assign(base, { message: "分组「" + g.name + "」还没有共享世界书。"
          + (scan.candidates.length
            ? "成员卡之间有 " + scan.candidates.length + " 条内容重复的条目（合计可省约 " + scan.stats.savedChars + " 字符）—— 用 cc_promote_shared_entries 提升到共享书，再从各卡里删掉。"
            : "成员卡之间也没有内容重复的条目。") });
      }
      const tokens = estimateTokens(book.data.entries.map(e => e.content).join("\n"));
      return Object.assign(base, {
        book: bookBrief(book, args.includeContent === true), tokens,
        lastPromote: (book.data.extensions && book.data.extensions.cc && book.data.extensions.cc.lastPromote) || null,
        message: "共享世界书「" + book.data.name + "」共 " + book.data.entries.length + " 条（rev " + bookRevOf(book) + "，约 " + tokens + " token"
          + "，预算 " + book.data.token_budget + "）；分组里有 " + cards.length + " 张成员卡"
          + (scan.candidates.length ? "，卡片之间有 " + scan.candidates.length + " 条内容重复（可用 cc_promote_shared_entries 收进共享书）" : "，卡片之间已无重复条目")
          + (scan.bookDupes.length
            ? "；另有 " + scan.bookDupes.length + " 条在卡里与共享书**逐字重复**（共 " + scan.stats.bookDuplicatedEntries + " 份副本、约 " + scan.stats.bookSavedChars + " 字符）—— 共享书里已经有了，用 cc_promote_shared_entries 清掉卡里那几份即可（不会再往书里加）"
            : "")
          + (bookLint.issues.length
            ? "；⚠️ **这本书自身有 " + bookLint.issues.length + " 个条目质量问题**（" + bookLint.issues.map(i => i.message).join("；")
              + "）—— 共享书在**每一张**成员卡上都生效：一条死 key 等于在所有卡上都没写、一条维度名 key 等于在每张卡上白吃 token。按 lint.issues[].contentKeys 用 cc_patch_shared_book 直接改"
            : "")
          + "。" });
    }
  });

  tool({
    name: "cc_patch_shared_book",
    description: "【共享书·改】增删改组级共享世界书的条目与书级参数。ops：{op:\"addEntry\",entry:{keys,content,name?,constant?,insertion_order?,use_regex?,...}} / {op:\"updateEntry\",contentKey,patch:{…}} / {op:\"removeEntry\",contentKey}（contentKey 由 cc_get_shared_book 给出）。书级参数直接传 name / description / scan_depth / token_budget / recursive_scanning。条目字段与卡内 character_book 条目**完全同构**（改完可以原样搬回卡里）。只改共享书本身 —— 成员卡里已有的旧副本要用 cc_promote_shared_entries 清掉。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        name:{ type:"string", description:"书级：书名" },
        description:{ type:"string", description:"书级：备注" },
        scan_depth:{ type:"number", description:"书级：扫描深度" },
        token_budget:{ type:"number", description:"书级：token 预算" },
        recursive_scanning:{ type:"boolean", description:"书级：递归扫描" },
        ops:{ type:"array", items:{ type:"object", additionalProperties:true }, description:"条目动作数组" },
        expectedBookRev:{ type:"number", description:"可选乐观锁：传上次 cc_get_shared_book 的 bookRev（与 expectedRev / expectedGroupRev 都不同：那是草稿 / 图谱的版本）" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok) return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
        message:"当前卡还没入库或没加入分组，共享世界书无处可放 —— 先把它归到一组。" };
      const res = await patchSharedBook(r.group.id, args);
      if(!res.ok){
        return { ok:false, staleBookRev: res.staleBookRev === true,
          expectedBookRev: res.expectedBookRev == null ? null : res.expectedBookRev,
          actualBookRev: res.actualBookRev == null ? null : res.actualBookRev,
          error: String(res.error || "") };
      }
      const entries = res.book.data.entries.length;
      return { ok:true, changed: res.changed, applied: res.applied, rejected: res.rejected,
        bookRev: res.rev, group:{ id:r.group.id, name:r.group.name },
        book: { name: res.book.data.name, entries, tokens: estimateTokens(res.book.data.entries.map(e => e.content).join("\n")) },
        message: res.changed
          ? "已改共享世界书（rev " + res.rev + "，共 " + entries + " 条）" + (res.rejected.length ? "；" + res.rejected.length + " 项被拒：" + res.rejected.map(x => x.error).join("；") : "")
            + "。注意：成员卡里如果还留着这些条目的旧副本，用 cc_promote_shared_entries 清掉才不会重复。"
          : "没有任何改动（" + (res.rejected.length ? res.rejected.map(x => x.error).join("；") : "ops 为空且没有书级参数") + "）。" };
    }
  });

  tool({
    name: "cc_promote_shared_entries",
    description: "【共享书·去重】把成员卡里**内容重复的条目**提升进共享世界书，并从每一张出现过它的卡里删掉 —— 这就是「群聊卡世界书重复」的正解。**默认只回预览（dryRun）**，要真动手必须传 apply:true。不带 keys 时处理扫描出的全部候选；也可只传其中几个 signature。执行前会逐字比对内容（签名只用来筛，绝不按哈希删数据）。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        keys:{ type:"array", items:{ type:"string" }, description:"可选：只处理这些 signature（来自 cc_get_shared_book 的 duplicates）" },
        apply:{ type:"boolean", description:"必须显式 true 才真的写盘（要从多张卡里删条目）" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok) return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
        message:"当前卡还没入库或没加入分组，共享世界书按组存放 —— 先把它归到一组。" };
      const res = await promoteSharedBook(r.group.id, args);
      if(!res.ok) return { ok:false, error: String(res.error || "") };
      if(res.dryRun){
        const nothing = !res.wouldPromote && !res.wouldClean;
        return { ok:true, dryRun:true, wouldPromote: res.wouldPromote, wouldClean: res.wouldClean, unknownKeys: res.unknownKeys,
          removedTotal: res.removedTotal, savedChars: res.savedChars, perCard: res.perCard, duplicates: res.candidates,
          bookDuplicates: res.bookDuplicates, stats: res.stats,
          group:{ id:r.group.id, name:r.group.name }, bookRev: res.rev,
          message: nothing
            ? "没有可提升的重复条目" + (res.unknownKeys.length ? "（" + res.unknownKeys.length + " 个 signature 不认识，已忽略）" : "") + "。"
            : "预览："
              + (res.wouldPromote ? "把 " + res.wouldPromote + " 条提升进共享世界书，" : "")
              + (res.wouldClean ? "清掉卡里 " + res.wouldClean + " 条与共享书逐字重复的副本（书里已经有了，不会再往书里加），" : "")
              + "将从成员卡里共删掉 " + res.removedTotal + " 条（可省约 " + res.savedChars + " 字符）。确认后带 apply:true 重调。" };
      }
      // 库里已经删干净了，但**草稿是另一个副本** —— 顺手同步（见 syncDraftAfterPromote 的注释），
      // 同步不了就退回警告，绝不静默地让重复在下次保存时复活。
      const draftSync = await syncDraftAfterPromote(ctx, exec, r.group.id,
        (res.perCard || []).filter(c => c && !c.error && c.removed > 0).map(c => c.id));
      return {
        ok:true, dryRun:false, promoted: res.promoted, cleaned: res.cleaned, removedTotal: res.removedTotal, unknownKeys: res.unknownKeys,
        bookRev: res.bookRev, bookEntries: res.bookEntries, perCard: res.perCard, stats: res.stats,
        bookDuplicates: res.bookDuplicates,
        group:{ id:r.group.id, name:r.group.name }, draftSync,
        message: "已把 " + res.promoted + " 条设定提升进共享世界书（rev " + res.bookRev + "，共 " + res.bookEntries + " 条），并从成员卡里删掉 " + res.removedTotal + " 条重复："
          + res.perCard.map(c => c.name + " -" + (c.removed || 0)).join("、")
          + (res.cleaned ? "（其中 " + res.cleaned + " 条是共享书里早就有的副本，只做了清理）" : "")
          + (draftSync.synced ? "。你正在编辑的草稿就是其中一张，已同步删掉 " + draftSync.removed + " 条 —— 接着保存不会把重复写回去。" : "")
          + (draftSync.remaining ? "。⚠️ 当前草稿里还有 " + draftSync.remaining + " 条与共享书重复（" + draftSync.names.slice(0,5).join("、") + "）：这次只改了库里的卡，草稿里那份还在 —— 保存前先 cc_load_from_library 重新载入，否则重复会被原样写回卡里。" : "")
          + "导出时记得一并给客户端配这本共享世界书（工坊导出页可导出独立 JSON）。",
        warnings: draftSync.remaining ? ["这次提升只改了**库里的卡**，你正在编辑的那份草稿没被改动，里面仍有 " + draftSync.remaining + " 条与共享书逐字重复（" + draftSync.names.slice(0,5).join("、") + "）。接着 cc_save_to_library 会把它们原样写回卡里、重复照旧 —— 保存前先 cc_load_from_library 重新载入这张卡（或手动删掉这几条）。"] : undefined,
      };
    }
  });

  tool({
    name: "cc_apply_shared_book",
    description: "【共享书·回填】把共享世界书的条目**合并进当前卡**（或指定 cardId）的 character_book —— 给那些不支持全局世界书的客户端兜底。同内容已存在会跳过，所以重复调用安全。dryRun:true 只回预览。默认不合并：先导出独立文件、在客户端里绑全局世界书，才是零重复的做法。",
    parameters: {
      type:"object",
      properties:{
        groupId:{ type:"string", description:"可选：默认用当前卡所属分组" },
        cardId:{ type:"string", description:"可选：默认用当前草稿的来源卡" },
        dryRun:{ type:"boolean", description:"true = 只回会加几条，不改卡" },
      },
      additionalProperties:false
    },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const r = await resolveGroupFor(ctx, exec, args.groupId);
      if(!r.ok) return { ok:false, needGroup:true, cardId:r.cardId || null, groups:r.groups,
        message:"当前卡还没入库或没加入分组，没有可回填的共享世界书。" };
      const k = keyFor(ctx, exec);
      const origin = readOriginSync(k);
      const cardId = args.cardId ? String(args.cardId) : ((origin && origin.libraryId) ? String(origin.libraryId) : "");
      const res = await applySharedBook(r.group.id, cardId, args.dryRun === true);
      if(!res.ok) return { ok:false, needCard: res.needCard === true, notFound: res.notFound === true, error: String(res.error || "") };
      if(res.dryRun){
        return { ok:true, dryRun:true, cardId: res.cardId, wouldAdd: res.wouldAdd, bookEntries: res.bookEntries, cardEntries: res.cardEntries,
          message: "预览：这张卡会新增 " + res.wouldAdd + " 条来自共享世界书的条目（现有 " + res.cardEntries + " 条）。" };
      }
      return { ok:true, cardId: res.cardId, added: res.added, changed: res.changed === true, loreCount: res.loreCount,
        message: res.added
          ? "已把这本共享世界书的 " + res.added + " 条合并进这张卡（现在 " + res.loreCount + " 条）。这只改了**库里的卡**；若你正在编辑草稿，记得重新载入或让用户在工坊里载入这张卡。"
          : "这张卡已经包含共享世界书里的全部条目，没有需要补充的。" };
    }
  });

  // 【导出干跑】补上「五维到底导不导出」这个此前没人能回答的问题
  tool({
    name: "cc_preview_export",
    description: "【导出·干跑】不落盘地预估导出结果：JSON 体积、各字段估算 token、最终会导出的字段清单（并回答「五维会不会一起导出」）、**每一维现在存哪儿**（卡内条目 / 只在五维里）、五维与世界书条目的重复内容量。导出前调一次，心里有数。",
    parameters: { type:"object", properties:{}, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const cur = getDraft(ctx, exec);
      const d = cur.data;
      const book = d.character_book || {};
      const entries = Array.isArray(book.entries) ? book.entries : [];
      const json = JSON.stringify(cur, null, 2);
      const w = (d.extensions && d.extensions.cc_world) || {};
      // 0.32.0（双源合并第 3 步收口）：每一维**现在存哪儿**。0.31.0 的自愈之后 `cc_world` 只剩
      // 「没有承载条目」的维度，所以「五维会不会导出」这个旧问题的真正答案是「逐维看的」：
      //   · inEntry=true  → 卡内 world 条目里有，ST 需要 Import Card Lore（或走共享书）才注入
      //   · inEntry=false → 只在 extensions.cc_world 里，**不会**变成世界书条目（导出物带着它，
      //                     但 ST/CCv3 都不读这个字段）；这些维度通常是调用方显式 autoLorebook:false
      //                     或本组共享书已覆盖，本来就打算让别人去管
      const wDerived = worldOfData(d);
      const worldStorage = WORLD_DIMS.map(dim => {
        const e = worldEntryOf(d, dim);
        return {
          dim: dim, label: WORLD_DIM_LABELS[dim],
          filled: !!(wDerived[dim] || "").trim(),
          inEntry: !!e,
          inWorld: !!(w[dim] && String(w[dim]).trim()),
        };
      });
      const worldOnlyDims = worldStorage.filter(x => x.filled && !x.inEntry).map(x => x.label);
      // 五维（extensions.cc_world）会被一起导出，且与 autoLorebook 生成的条目内容逐字重复 —— 量化给出
      let dupChars = 0;
      entries.forEach(e => { const c = String(e.content||""); WORLD_DIMS.forEach(k => { const t = String(w[k]||""); if(t && c.indexOf(t) >= 0) dupChars += t.length; }); });
      const exportedFields = ["name","nickname","tags","creator","character_version","description","personality","scenario","system_prompt","post_history_instructions","first_mes","alternate_greetings","group_only_greetings","mes_example","creator_notes","character_book","assets","creation_date","modification_date"];
      const bytes = Buffer.byteLength(json, "utf8");
      // 0.9.0 报告：导出预览只说「卡内世界书」，用户会以为这就是全部 —— 而客户端实际加载时
      // 是「卡内 character_book + 该组共享书」叠加，所以这里必须把共享书单列一行。
      const scope = await sharedBookScopeFor(ctx, exec);
      const shared = scope.entries;
      const metrics = lorebookMetrics(entries, shared);   // 0.10.0：token 口径走卡组层（数字与文案都不变）
      const cardTokens = metrics.card.tokens;
      const sharedTokens = metrics.shared.tokens;
      return { ok:true,
        bytes, tokens: estimateTokens(json),
        lorebookTokens: cardTokens + sharedTokens,
        lorebookSplit: { card: cardTokens, shared: sharedTokens, total: cardTokens + sharedTokens },
        sharedBook: shared.length ? { groupId: scope.groupId, name: scope.bookName, entries: shared.length, tokens: sharedTokens,
          hint: "独立一本，工坊导出页可单独导出（CCv3 客户端拿「CCv3 独立世界书」，**SillyTavern 拿「SillyTavern 世界书」**）；若客户端不支持全局世界书，可在导出时并入本卡。导卡时（JSON / PNG / CHARX）会**自动在导出副本上**写 `data.extensions.world = <书名>`（ST 的角色↔世界书绑定），PNG 里同时写 `ccv3`（纯 CCv3）与 `chara`（V2 回填）两个块 —— 草稿与库里的卡一个字节都不动" } : null,
        exportedFields, extensionsExported: Object.keys(d.extensions || {}),
        worldDuplicatedChars: dupChars,
        worldStorage, worldOnlyDims,
        loreCount: entries.length, manualLoreCount: entries.filter(e => !isAutoEntry(e)).length,
        message: "预计导出 " + bytes + " 字节（约 " + estimateTokens(json) + " token），其中本卡世界书 " + cardTokens + " token"
          + (shared.length
            ? "；**本卡所属组另有共享世界书「" + (String(scope.bookName||"").trim() || "未命名") + "」" + shared.length + " 条 / 约 " + sharedTokens
              + " token** —— 客户端实际加载时两者叠加（合计 " + (cardTokens + sharedTokens) + " token），可单独导出该文件（**SillyTavern 要用「SillyTavern 世界书」那份**）或导出时并入本卡"
            : "")
          // 0.31.0 保存自愈之后，已由承载条目代表的维度不再留在 cc_world 里 —— 正常卡这里就是 0。
          // 0.32.0：真正要提醒的是**只在五维里、不会进世界书**的那些维度（skip 场景），
          // 用户很容易以为「写了五维就等于 ST 里有了」。
          + (worldOnlyDims.length
            ? "；另有 " + worldOnlyDims.length + " 维（" + worldOnlyDims.join("/") + "）**只存在五维里、不会变成世界书条目**"
              + " —— 导出物会带着它们，但 SillyTavern 与 CCv3 客户端都不读 extensions.cc_world；"
              + "要让它们在对话里生效，请放进共享书，或下次 cc_patch_world 显式 autoLorebook:true 重新生成卡内条目。"
            : "；五维全部已合并进卡内条目（0.31.0 保存自愈），卡里不再存第二份。")
          + (dupChars ? "（另有 " + dupChars + " 字符仍与条目正文重复，见 worldStorage）" : "") };
    }
  });

  tool({
    name: "cc_validate",
    description: "【工作流第6步·收口必调】校验 CC 角色卡（SPEC_V3 + 角色四件套/五维≥3/世界书≥5/问候语齐 + **时间锚定**：system_prompt 含时间规则、post_history_instructions 含生成前自检、first_mes 以 [时间：…] 开头，推荐 ISO 前缀双轨、架空历法可用自定义纪年 + **设定铁律 canon**：≤12 条 × ≤40 字，工具会把它写进 Character's Note / Post-History / 世界书常驻条目，让 SillyTavern 每轮都读到）。**交付前必须给 canon**：优先传 `canon:[{subject,fact}]`（一个实体一句事实，短）；不传时工具会按现有内容自动派生草案（质量一般，要让用户确认）。valid=false 按 errors 与用户讨论继续补；**valid=true 即创作完成，必须立刻调用 cc_release_draft 交还草稿编辑权**（不交还的话工坊一直只读，用户无法微调），然后邀请用户在工坊微调后“导出 JSON”或“★ 保存到侧边栏”。全程强调共创：多问用户、多给草案供挑选。",
    parameters: { type:"object", properties:{
      canon:{
        type:"array",
        items:{ type:"object", properties:{ subject:{type:"string"}, fact:{type:"string"} }, required:["subject","fact"], additionalProperties:false },
        description:"【交付前必给·设定铁律】≤12 条、每条 fact ≤40 字：一个实体/规则 + 一句不可违背的事实（如 {subject:\"旧校舍\", fact:\"三年前烧毁，现为禁区\"}）。工具会把它写进 Character's Note（ST 每轮注入）、Post-History 与卡内世界书常驻条目；长设定在运行期会被模型忽略，所以必须短。不传时工具按现有内容自动派生草案。"
      },
      expectedRev:{type:"number", description:"可选乐观锁：传上次返回里的 draftStatus.rev；若草稿已被外部（工坊界面 / host 恢复）改过，本次调用直接失败并返回 staleRev"},
      autoSave:{type:"boolean", description:"默认 true：valid=true 时**自动把卡保存到角色库**（有来源 id 就更新原卡，没有就新建）—— 用户之后在工坊切角色不会丢掉没落盘的成品。传 false 只校验不落库。"}
    }, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      let d = getDraft(ctx, exec);
      const recNote = recoveredNotice(k, d);
      // —— 设定铁律（0.19.0）——
      // 为什么先用 canon 再校验：canon 必须**先写进卡**，下面的 auditCanon 才读得到。
      // 为什么自动派生（`loreEntry:false`）不写世界书条目：每张旧卡 validate 一次就多一条常驻条目，
      // 条目数 / constant 统计 / 现有测试全会变；而运行期主力是 Character's Note 与 Post-History，
      // 世界书条目只是「Import Card Lore 场景」的兜底 —— 只在模型显式给了 canon 时才写。
      // 为什么不把「没给 canon」设成 error：宿主 validate 是只读校验，旧卡都会命中；
      // 而且工具会派生一份可用草案，真正该报 error 的是「canon 超长 / 同实体两条」。
      const existingCanon = normalizeCanon(d);
      let canon = null;
      let canonAuto = false;
      let canonChanged = [];
      if(Array.isArray(args.canon) && args.canon.length){
        canon = {
          rules: args.canon.map(r => ({ subject: textArg(r && r.subject), fact: textArg(r && r.fact) })).filter(r => r.subject && r.fact),
          source: "model",
          // explicit = 调用方在**确认**这份 canon：即使与已存内容逐字相同，也要刷新指纹 ——
          // 否则「改完条目 → 原样重传」永远清不掉 canon-stale（0.19.1 反馈 Bug 4）。
          explicit: true,
        };
      } else if(existingCanon.rules.length){
        canon = { rules: existingCanon.rules, source: existingCanon.source };
      } else {
        canon = deriveCanonDraft(d);
        canonAuto = true;
      }
      if(canon.rules.length){
        const applied = applyCanon(d, canon, {
          timeDepth: TIME_DEPTH_PROMPT,
          timePost: TIME_POST_HISTORY,
          loreEntry: canon.source === "model",   // 派生的草案不塞世界书条目（见上）
        });
        if(applied.changed.length){
          d = applied.card;
          setDraft(ctx, d, exec);
          canonChanged = applied.changed;
        }
      }
      const st = draftStatusFor(k, d);
      const wf = await workflowFor(ctx, exec, d);
      const book = d.data.character_book || {};
      const entries = Array.isArray(book.entries) ? book.entries : [];
      const errors=[], warnings=[];
      // —— 结构（不齐 = 失败）——
      if(!String(d.data.name||"").trim()) errors.push("缺 data.name（角色名）");
      if(!String(d.data.description||"").trim()) errors.push("缺 data.description");
      if(!String(d.data.personality||"").trim()) errors.push("缺 data.personality");
      if(!Array.isArray(d.data.group_only_greetings) || d.data.group_only_greetings.length<1) errors.push("缺 group_only_greetings（至少 1 条必填）");
      // —— 时间锚定（0.16.0，强制）——
      const timeSystem = String(d.data.system_prompt||"");
      const timePost = String(d.data.post_history_instructions||"");
      const timeFirst = String(d.data.first_mes||"");
      if(!timeSystem.trim()) errors.push("缺 data.system_prompt（时间锚定）：请用 cc_patch_character 写入时间规则模板");
      else if(!/\[时间：/.test(timeSystem)) errors.push("data.system_prompt 缺少 [时间：YYYY-MM-DD HH:MM] 锚定格式：请按 cc_patch_character 的时间锚定模板重写");
      if(!timePost.trim()) errors.push("缺 data.post_history_instructions（生成前时间自检）：请用 cc_patch_character 写入时间自检模板");
      else if(!/时间/.test(timePost)) errors.push("data.post_history_instructions 没有时间自检内容：请按模板重写");
      if(!timeFirst.trim()) errors.push("缺 data.first_mes（开场白）");
      else if(!TIME_ANCHOR_ANY_RE.test(timeFirst)) errors.push("data.first_mes 需以 [时间：…] 开头（推荐双轨：[时间：1287-09-12 07:40]（天启三年九月十二·辰时）；架空历法可直接写 [时间：天启三年九月十二 辰时]）");
      else if(!TIME_ANCHOR_RE.test(timeFirst)) warnings.push("data.first_mes 的时间锚点没有 ISO 前缀：制卡期只做格式校验、运行时不参与，建议用双轨写法（ISO 前缀 + 自定义纪年）便于前后对照");
      if(wf.state.world !== "ok") errors.push("五维世界观未齐：需 timeline/factions/geo/power/daily 至少 3 项（当前 "+wf.worldFilled+"/5），请调 cc_patch_world");
      if(wf.state.lore !== "ok"){
        errors.push(wf.manualLoreTotal === 0
          ? "世界书只有自动条目（合计 "+wf.loreTotal+" 条"+(wf.sharedLoreCount ? "，其中共享书 "+wf.sharedLoreCount+" 条" : "")+"，全部由 autoLorebook 生成），未完成共创：请调 cc_add_lorebook_entries 至少补 1 条（合计≥5 条）"
          : "世界书未齐：卡内 "+wf.loreCount+" 条 + 共享书 "+wf.sharedLoreCount+" 条 = 合计 "+wf.loreTotal+" 条，需至少 5 条，请调 cc_add_lorebook_entries 补到 5 条");
      } else if(wf.loreCount < 5){
        // 达标靠的是组里那本共享书（第二轮报告 P0 的正解）：**不阻塞**，但必须把「导出时要带上它」说清楚 ——
        // 否则用户把这张「卡内只有 3 条」的卡发出去，对方客户端没有共享书就等于世界书缺失。
        warnings.push("本卡内只有 "+wf.loreCount+" 条世界书，达标靠的是本组共享世界书「"+(wf.sharedBook && String(wf.sharedBook.name||"").trim() ? wf.sharedBook.name : "未命名")+"」的 "+wf.sharedLoreCount+" 条（合计 "+wf.loreTotal+" 条）。**共享书不会跟着卡走**：导出时请把它一并交给客户端（工坊导出页有两枚按钮 —— 支持 `lorebook_v3` 的客户端拿「CCv3 独立世界书」，**SillyTavern 必须拿「SillyTavern 世界书」**，ST 的导入接口只认 `{entries:{…}}` 形态）；对方客户端不支持全局世界书时，在导出页勾选「并入本卡」。导卡时若该组有共享书，会**自动在导出副本上**写上 ST 的世界书绑定（`data.extensions.world = 书名`），PNG 里同时带 `ccv3` 与 `chara` 两个块。");
      }
      // —— 质量（P1-5：此前 valid=true 只代表「四件套非空」，给用户「卡没问题了」的错觉）——
      if(!String(d.data.scenario||"").trim()) warnings.push("scenario 为空，建议补充（缺失时模型只能靠 description 猜场景）");
      // 0.17.0：Character's Note（ST 每轮注入）与世界书时间条目 —— 都是可选增强，不阻塞，但要说清生效条件。
      const dpExt = (d.data.extensions && d.data.extensions.depth_prompt) || null;
      if(!dpExt || !String(dpExt.prompt||"").trim()) warnings.push("没有 extensions.depth_prompt（Character's Note）：ST 里每轮注入在最近消息内的时间自检缺失（可选，推荐用 cc_patch_character 写入）");
      else if(!/\[时间：/.test(String(dpExt.prompt))) warnings.push("extensions.depth_prompt（Character's Note）没有 [时间：…] 锚定内容：ST 每轮都会注入它，但当前不是时间规则");
      const timeLoreEntry = entries.find(e => e && String(e.name||"") === "时间锚定");
      if(timeLoreEntry) warnings.push("卡内世界书有「时间锚定」常驻条目：ST 不会自动把卡内 character_book 变成世界书，需要在 ST 里手动 Import Card Lore，或把这条放进共享世界书 / 导出独立世界书。");
      if(timeSystem.trim()) warnings.push("本卡的 system_prompt 会在 SillyTavern 里替换 Main Prompt（prefer_character_prompt 默认开启）；若你在 ST 自定义过 Main Prompt，会被这张卡覆盖（模板里已保留 ST 默认基础句）。");
      if(!Array.isArray(d.data.alternate_greetings) || d.data.alternate_greetings.length<2) warnings.push("alternate_greetings 建议至少 2 条（当前 "+((d.data.alternate_greetings||[]).length)+" 条）");
      if(!String(d.data.mes_example||"").trim()) warnings.push("mes_example 为空，建议写几段示例对话");
      if(!String(d.data.creator||"").trim()) warnings.push("data.creator 为空（导出后别人看不到作者）—— 用 cc_patch_character 的 creator 参数写入，或让用户在工坊「角色基础」里手动填。");
      if(!String(book.name||"").trim()) warnings.push("世界书没有名字（character_book.name 为空），导出后是一本无名的书；可用 cc_patch_book_meta 命名");
      if(!String(book.description||"").trim()) warnings.push("character_book.description 为空，建议一句话说明这本世界书的作用");
      // 存在性检查按**合计**口径（卡内 + 共享书）—— 见 workflowStatus 里 constantEntries 的注释
      if(wf.loreTotal > 0 && wf.constantEntries.total === 0) warnings.push("世界书（卡内 + 共享书）没有任何 constant 常驻条目（否则全靠触发词命中）");
      if(wf.loreTotal > 0 && !entries.some(e => String((e && e.content) || "").includes("@@")) && wf.sharedHasDecorator !== true) warnings.push("世界书条目建议带 @@decorator（@@position/@@depth/@@activate）");
      const deadKeys = entries.filter(e => !e.constant && (!Array.isArray(e.keys) || e.keys.length===0));
      if(deadKeys.length) warnings.push(deadKeys.length + " 条非 constant 条目没有 keys（永远触发不了）：" + deadKeys.map(e=>String(e.name||"未命名")).join("、"));
      const dimOnly = entries.filter(e => !e.constant && Array.isArray(e.keys) && e.keys.length>0 && e.keys.every(k => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].includes(String(k))));
      if(dimOnly.length) warnings.push(dimOnly.length + " 条条目的 keys 只有维度名（" + dimOnly.map(e=>String(e.name||"未命名")).join("、") + "），真实对话不会命中；可用 cc_simulate_trigger 拿一句用户会说的话验证，建议改成实体名");
      const keyless = entries.filter(e => { const keys=Array.isArray(e.keys)?e.keys:[]; return keys.length>0 && !e.constant && !keys.some(k => String(e.content||"").indexOf(String(k))>=0); });
      if(keyless.length) warnings.push(keyless.length + " 条条目的 keys 在自身 content 里找不到（可能是误填）：" + keyless.map(e=>String(e.name||"未命名")).join("、"));
      const used = wf.metrics.card.tokens;   // 0.10.0：数字来自卡组层（workflowStatus 里那一次统计）
      const budget = Number(book.token_budget||0) || 0;
      let budgetHint = null;
      if(budget>0 && used > budget){
        // 0.19.0 反馈 4：注入「设定铁律」条目会一次把卡顶出预算，只报「超了」等于让模型再猜一轮。
        // 直接给可执行的下一个调用与具体数值（向上取整到百位、留 10% 余量），并给结构化字段
        // 供客户端 / 模型直接照做（0.19.2：`budgetHint.call` 就是下一步该发的工具调用）。
        const suggest = Math.max(100, Math.ceil(used * 1.1 / 100) * 100);
        budgetHint = { over: used - budget, current: budget, used: used, suggested: suggest,
          call: { tool: "cc_patch_book_meta", args: { token_budget: suggest } } };
        warnings.push("世界书内容估算约 " + used + " token，已超出 token_budget=" + budget + "（本次注入的「设定铁律」条目也算在内）。可执行修复：cc_patch_book_meta({ token_budget: " + suggest + " })，或精简条目后重验。");
      }
      // —— 设定铁律（0.19.0）：可计算的检查并入 errors/warnings ——
      // 能力边界：只查「存在性 / 长度上限 / 同实体两条不同说法 / 条目是否被铁律覆盖 / 极性词可疑」，
      // **不判断语义矛盾**（「债已清了」与「年底前总要核一次账」可以并存，不是冲突）。
      // 文档与工具文案都不许说插件能自动检出语义矛盾 —— 那部分只能靠模型或审稿子代理。
      const cons = auditCanon(d);
      // 0.21.0：未结案钩子（反细节循环里唯一可计算、零运行期成本的那一半）。
      // 并入同一份 issues：warnings 文案与工坊「校验」清单因此只有一个来源。
      // 不参与 valid 判定 —— 它是启发式提示，不是内容错误。
      const hooks = auditOpeningHooks(d);
      if(hooks.count){
        cons.issues.push({ level: "warning", code: "unsettled-hook", message: hooks.message,
          refs: hooks.hits.map(h => h.where + "：「" + h.text + "」") });
      }
      // 0.29.5（Issue #7 兜底）：五维与对应 auto 条目正文漂移 —— warning 级，不阻塞 valid。
      // 「改了条目但工坊五维面板不跟着变」在 0.29.5 已治本（cc_update_lorebook_entry 回写），
      // 这条用来抓任何其他路径造成的漂移，而不是让它静默存在。
      auditWorldEntryDrift(d).issues.forEach(function(it){
        cons.issues.push({ level: "warning", code: it.code, message: it.message, refs: it.entries });
      });
      cons.issues.forEach(function(it){
        if(it.level === "error") errors.push(it.message);
        else warnings.push(it.message);
      });
      const canonInfo = {
        count: cons.canonCount,
        source: cons.source,
        auto: canonAuto,
        changed: canonChanged,
        digest: canonDigest(d, { derive: false }),
        limits: { maxRules: CANON_MAX_RULES, maxFact: CANON_MAX_FACT },
        injected: {
          depthPrompt: !!(d.data.extensions && d.data.extensions.depth_prompt && String(d.data.extensions.depth_prompt.prompt || "").indexOf("【设定铁律】") >= 0),
          postHistory: String(d.data.post_history_instructions || "").indexOf("【设定铁律】") >= 0,
          loreEntry: entries.some(e => e && String(e.name || "") === "设定铁律"),
        },
      };
      // —— 终态：校验通过后 next 不再指向 cc_validate（P0-3：那正是弱模型死循环的诱因）——
      const valid = errors.length===0;
      // 0.24.3：valid=true = 创作完成，**自动落库**。用户反馈：模型经常忘记 cc_save_to_library，
      // 随后在工坊点另一张卡载入，未保存的草稿就被覆盖了（宿主有备份但没有恢复入口，用户拿不回来）。
      // 有来源 id 就更新原卡、没有就新建；失败不阻塞校验结果（只追加一条 warning）。autoSave:false 可关。
      let savedToLibrary = null;
      if(valid && args.autoSave !== false){
        try{
          const origin = readOriginSync(k);
          const saved = await saveLibraryEntry(d, { id: origin && origin.libraryId ? origin.libraryId : undefined });
          writeOriginSync(k, saved.id, saved.meta.name);
          savedToLibrary = { id: saved.id, name: saved.meta.name, action: saved.action, auto: true };
        }catch(e){
          warnings.push("自动保存到角色库失败（" + String((e && e.message) || e) + "）：本轮校验结果仍然有效，请让用户在工坊点「★ 保存当前」手动保存。");
        }
      }
      // 0.11.0：终态要主动提醒交还草稿锁 —— 不交还时工坊一直是只读的，用户只能预览、无法微调，
      // 而「校验通过」正是「创作告一段落」的唯一信号。保留「校验导出」「保存当前」两个既有指引入口
      //（工坊左下角入口名与 0.4.1 的 UI 一致；tools-contract ②i 依赖这两处字样）。
      // 0.24.3：自动落库的回执 —— 「已保存」必须让用户与模型都看到，否则要么重复保存、要么以为没存。
      const savedNote = savedToLibrary
        ? " 已自动保存到角色库「" + savedToLibrary.name + "」（id " + savedToLibrary.id + "，" + (savedToLibrary.action === "created" ? "新建" : "更新") + "），下次保存会更新这一张。"
        : "";
      const canonNote = (cons.source === "derived")
        ? " 另：本次的设定铁律是按现有内容自动派生的草案（保证运行期有铁律可读），请在回复里让用户确认或改写，再调 cc_validate({canon:[…]}) 覆盖。"
        : "";
      const next = valid
        ? "校验通过 ✓ 工作流已完成（step 7/7）。**下一步必须调用 cc_release_draft 交还草稿编辑权**（否则工坊保持只读，用户只能在预览里看、无法微调）；交还后引导用户在工坊左下角「校验导出」入口打开导出页选 JSON / PNG / CHARX，或点「★ 保存当前」落盘到 ~/.dsh/cc-library。还想打磨就直接说改哪里（你继续写会自动重新上锁）。" + savedNote + canonNote
        : "校验未通过，按 errors 逐项补齐（严禁跳步），第一项：" + errors[0];
      // R1（0.6.0）：终态的 `hint` 必须与 `next` 同源 —— 否则会出现「next 说工作流已完成、hint 说下一步必须去校验」
      // 这种自相矛盾（弱模型会读信息最全的 hint，于是反复调 cc_validate）。半修的状态机比没修更危险。
      const wfDone = Object.assign({}, wf, {
        step: valid ? 7 : wf.step,
        done: valid,
        // 模型可见的显式收口信号：valid=true 时 releaseRequired=true，提示它这一步还没做完。
        releaseRequired: valid,
        readyToValidate: !valid && wf.readyToValidate,
        next,
        hint: progressHint(valid ? 7 : wf.step, wf.state, wf.worldFilled, wf.loreCount, wf.manualLoreCount, valid, wf.sharedLoreCount),
      });
      const warningsAll = [recNote].filter(Boolean).concat(warnings);   // 新草稿提示同上，交给包装
      // 同上：共享书那一段（wf.metrics 是 lorebookMetrics 的旧命名形状：card / shared / total / all）
      const sharedUsed = wf.metrics.shared.tokens;
      return { ok:true, valid, done: valid, errors, warnings: warningsAll,
        loreCount: wf.loreCount, manualLoreCount: wf.manualLoreCount, name: d.data.name,
        // 世界书的两个口径都报出来（第二轮报告 P0）：卡内 / 共享 / 合计 —— `cc_lint_lorebook` 早就是这个口径了，
        // 「收尾判定」再只数卡内，等于让按最佳实践去重过的卡永远不合格。
        sharedLoreCount: wf.sharedLoreCount, loreTotal: wf.loreTotal,
        constantEntries: wf.constantEntries,
        lorebookTokens: used + sharedUsed,
        lorebookSplit: { card: used, shared: sharedUsed, total: used + sharedUsed },
        sharedBook: wf.sharedBook,
        tokenBudget: budget,
        // 0.19.2：超预算时的**结构化**修复建议（`call` 就是下一步该发的工具调用）。
        budgetHint: budgetHint,
        // 0.19.0：设定铁律的状态与注入结果（模型据此确认「运行期会不会读到」）。
        canon: canonInfo,
        // 小 7（0.19.0 反馈）：error 级的 issue 同时出现在 errors[]（模型按它修）与这里
        // （UI 按它渲染）。加 `inErrors` 让模型知道「这是同一件事，不要当两条分别处理」。
        consistency: { issues: cons.issues.map(it => Object.assign({}, it, { inErrors: it.level === "error" })),
          errorCount: cons.errorCount, canonCount: cons.canonCount, canonSource: cons.source },
        // 0.24.3：自动落库的回执（id / name / action）—— 模型与客户端都据此知道「已经存过了」。
        savedToLibrary: savedToLibrary,
        draftStatus: st, workflow: wfDone,
        // R3（0.6.0）：message 不再拼接 next —— 那会让「校验通过 ✓」连说两遍（两个来源拼接未去重）。
        // 下一步只保留 workflow.next 一处。
        message: valid
          ? "校验通过 ✓ 工作流完成（世界书 " + wf.loreTotal + " 条"
            + (wf.sharedLoreCount ? " = 卡内 " + wf.loreCount + " + 共享书 " + wf.sharedLoreCount : "")
            + " / 估算 " + (used + sharedUsed) + " token / 设定铁律 " + cons.canonCount + " 条" + (cons.source === "derived" ? "（自动派生）" : "") + "）。下一步：调用 cc_release_draft 交还草稿锁，用户才能在工坊微调/导出。"
            + (hooks.count ? " 另：开场有 " + hooks.count + " 处「未结案钩子」，建议在 first_mes 里顺手结案（详见 warnings）。" : "")
            + savedNote
          : "校验未通过：" + errors.length + " 项待补。" };
    }
  });

  // 【交还草稿锁】0.11.0：权限完全由 LLM 掌握 —— 它说创作完了、或用户明确要求强制释放时才放开。
  // 为什么不做成自动释放：工具半无法判断「这一轮对话是否真的结束」，误放一次，
  // 用户接着载入别的卡就会把 LLM 还没保存的内容覆盖掉 —— 正是 0.11.0 要修的那个事故。
  tool({
    name: "cc_release_draft",
    description: "【收口·交还草稿】**cc_validate 通过（valid=true）= 创作完成，必须立刻调用本工具**，否则工坊一直只读、用户无法微调（这是工作流的最后一步）。释放当前会话的草稿创作锁，把工坊还给用户编辑。调用前先向用户说明当前卡名与进度（释放后用户就能在工坊里直接改这张卡）。用户明确要求强制释放时也调用；释放后若你再次写草稿，会自动重新锁定；当前没有锁时调用也安全（幂等成功，released:false）。",
    parameters: { type:"object", properties:{}, additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      const lock = readDraftLockSync(k);
      const st = draftStatusFor(k, getDraft(ctx, exec));
      const released = !!lock;
      clearDraftLockSync(k);
      // 卡名优先用锁里记下的那个：锁可能是草稿还叫旧名时建的，交还时要说清「交还的是哪张卡」。
      const cardName = (lock && String(lock.cardName || "").trim()) || String(st.cardName || "").trim();
      const rev = (typeof st.rev === "number" && st.rev > 0) ? st.rev : ((lock && lock.rev) || null);
      return {
        ok: true,
        released,
        sessionKey: k,
        cardName: cardName || null,
        rev,
        message: released
          ? "已释放草稿锁「" + (cardName || "未命名") + "」：工坊恢复可编辑，用户现在可以载入/导入别的卡，不会覆盖你的草稿。若你继续写草稿，会自动重新锁定。"
          : "当前没有草稿锁（可能已释放过，或已超时自动失效），无需重复释放。如果你继续写草稿，会自动重新锁定。",
      };
    }
  });
}

// ——————————————————————————————————————————————————————————————
// 组级共享世界书（0.9.0）—— 与 lib/index.js **同构实现**（同样的常量、纯函数、落盘规则）。
// 理由见宿主半那段注释：群聊卡的世界设定在每张成员卡里逐字重复（实测 4 卡 20 条里 5 条相同），
// CCv3 规范允许 Lorebook 单独导出（`{ spec:"lorebook_v3", data }`）且 character_book 本就该
// 与全局 lorebook 叠加 —— 所以把共享设定提到组级独立文件，成员卡里只留角色私有条目。
// ——————————————————————————————————————————————————————————————
export { apply, inject, name, safeDraftFile, draftDirs, libDirs, dataRoots, originPath, readOriginSync, writeOriginSync,
  // 草稿锁（0.11.0）：与宿主半同构的落盘与摘要 —— 测试直接比对两半路径与行为
  draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor,
  // 卡组层（0.10.0）：卡库快照 + 卡组作用域 —— 卡组数据的唯一入口，两半共用 lib/group-layer.js 的纯组装
  readLibrarySnapshot, groupScope,
  // 人物关系图谱（0.8.0）：导出纯函数与落盘根，供 tests/relations.test.mjs 与宿主半逐字比对同构实现
  groupDirs, groupDir, groupPath, safeGroupId, normalizeGroup, validateGroupOp, applyGroupOps,
  renderRelationsSection, spliceRelations, checkGroup, listGroups, readGroupRaw, writeGroup, groupMemberIds, libraryCardsFor,
  // 0.8.0 分组管理：出边口径（渲染与计数共用）、建组查重、meta 就地写 —— 都与宿主半同构，测试直接比对
  outgoingEdgesOf, findGroupByName, patchLibraryMeta, listLibraryEntries, saveLibraryEntry,
  groupSummaries, assignCardToGroup, deleteGroupWithMembers,
  // 0.9.0 组级共享世界书：落盘 + 纯函数 + 三个编排动作（与宿主半同构，测试交叉比对行为）
  BOOK_SPEC, bookDirs, bookDir, bookPath, makeBookEntry, normalizeBook, bookRevOf, readBookRaw, writeBook, deleteBook,
  contentKeyOf, bookCardsFor, scanSharedEntries, mergeBookEntries, applyBookPromotion,
  bookEntryBrief, bookBrief, patchSharedBook, promoteSharedBook, applySharedBook,
  // 提升后的草稿同步（用户报告的第 1、2 条）：纯函数 + 同步动作，测试直接比对行为
  draftBookDupes, syncDraftAfterPromote,
  REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END };

// 时间锚定模板原本是文件里的 `export const`，搬走后在这里继续导出（外部 import 面不变）。
export { TIME_ANCHOR_RE, TIME_ANCHOR_ANY_RE, TIME_SYSTEM_PROMPT, TIME_POST_HISTORY, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT };