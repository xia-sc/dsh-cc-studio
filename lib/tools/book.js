/**
 * 组级共享世界书（读 / 改 / 提升去重 / 应用到卡）（0.34.0 从 lib/agent.js 拆出）。
 *
 * 提升去重**先书后卡**且不回滚（失败给 partial + retryHint）；应用共享书分 dryRun / apply 两步。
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

export function registerBook(tool, ctx){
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
}
