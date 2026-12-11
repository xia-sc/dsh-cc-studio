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
const BUILD = "0.37.0";
const inject = ["tools", "agents"];

// 0.34.0：下面这些模块从本文件拆出（agent.js 从 3953 行降到只留 33 个工具定义 + 入口）。
// 纯物理搬迁，**行为零变化**；两半同构的约束（AGENTS §2）照旧。
import { TIME_ANCHOR_ANY_RE, TIME_ANCHOR_RE, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT, TIME_POST_HISTORY, TIME_SYSTEM_PROMPT } from "./time-anchor.js";
import { DRAFT_BACKUP_KEEP, assignIfChanged, backupBaseOf, backupDraftSync, backupHasContent, backupRowsOf, backupStampOf, cardFingerprint, clearDraftLockSync, dataRoots, decodeEscapedText, draftBackupDir, draftDir, draftDirs, draftLockPath, draftLockSummaryFor, draftMeta, draftPath, draftRevOnDisk, draftStatusFor, draftsMap, dshHomeDir, externalChangeNotice, findDraftPath, freshNotice, getDraft, keyFor, legacyDshHomeDir, loadPersistedDraftSync, makeEmptyCard, normalizeCardShape, nowSec, originPath, persistDraftSync, readDraftLockSync, readOriginSync, recoveredNotice, refreshDraftLock, safeDraftFile, sameJsonValue, sanitizeJson, setDraft, textArg, writeDraftLockSync, writeFileAtomic, writeFileAtomicSync, writeOriginSync } from "./agent-runtime.js";
import { BOOK_MAX_ENTRIES, BOOK_SPEC, applyBookPromotion, applyGroupOps, applySharedBook, assignCardToGroup, bookBrief, bookCardsFor, bookCcOf, bookDir, bookDirs, bookEntryBrief, bookPath, bookRevOf, checkGroup, defaultBookName, deleteBook, deleteGroupWithMembers, deleteLibraryEntry, draftBookDupes, dupNodeName, ensureBookDir, ensureGroupDir, ensureLibDir, estimateTokensLite, findGroupByName, groupDir, groupDirs, groupMemberIds, groupPath, groupScope, groupSummaries, invalidLibraryId, libDir, libDirs, libraryCardsFor, libraryFailure, listGroups, listLibraryEntries, loadLibraryEntry, makeBookEntry, makeLibraryEntryMeta, mergeBookEntries, nameOfNode, newBookFor, newGroupId, normalizeBook, normalizeGroup, outgoingEdgesOf, patchLibraryMeta, patchSharedBook, promoteSharedBook, readBookRaw, readGroupRaw, readLibraryRaw, readLibrarySnapshot, relLabel, relTypeOf, renameLibraryEntry, renderRelationsSection, resolveGroupFor, safeGroupId, safeLibraryId, saveLibraryEntry, sharedBookCoversDims, sharedBookScopeFor, spliceRelations, strictGroupId, syncDraftAfterPromote, validateGroupOp, writeBook, writeGroup } from "./agent-store.js";
import { out } from "./tool-contract.js";
import { DIM_BY_NAME, DIM_DEFAULT, DIM_EN, DIM_NAMES, ENTRY_CONTENT_MAX, WORLD_DIM_MAX } from "./world-consts.js";
import { progressHint, workflowFor, workflowStatus } from "./agent-workflow.js";

// 0.34.0：33 个工具按域拆到 lib/tools/*.js，本文件只剩「组装 + 入口」。
// 返回契约（cardName / draftStatus / sanitizeJson…）统一在 lib/tool-envelope.js。
import { makeTool } from "./tool-envelope.js";
import { registerCharacter } from "./tools/character.js";
import { registerWorld } from "./tools/world.js";
import { registerLibrary } from "./tools/library.js";
import { registerGroup } from "./tools/group.js";
import { registerBook } from "./tools/book.js";
import { registerAnalysis } from "./tools/analysis.js";

function apply(ctx){
  const tool = makeTool(ctx, BUILD);
  registerCharacter(tool, ctx);
  registerWorld(tool, ctx);
  registerLibrary(tool, ctx);
  registerGroup(tool, ctx);
  registerBook(tool, ctx);
  registerAnalysis(tool, ctx);
}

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
