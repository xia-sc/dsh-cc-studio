/**
 * 角色库与草稿槽（存 / 载 / 改名 / 删 / 新建）（0.34.0 从 lib/agent.js 拆出）。
 *
 * 库条目的 id 一律走 safeLibraryId 白名单（外部传入的 id 不清洗、直接拒绝），删卡还要连带清草稿与关系图谱节点。
 *
 * 只做注册：返回契约（cardName / cardId / draftStatus / revDrift / sanitizeJson）由
 * lib/tool-envelope.js 的 makeTool 统一收口，别在这里重复包一层。
 */
import { nowSec, decodeEscapedText, textArg, draftsMap, legacyDshHomeDir, dshHomeDir, dataRoots, draftDirs, draftDir, safeDraftFile, draftPath, findDraftPath, loadPersistedDraftSync, writeFileAtomicSync, writeFileAtomic, persistDraftSync, draftRevOnDisk, DRAFT_BACKUP_KEEP, draftBackupDir, backupBaseOf, backupStampOf, backupRowsOf, backupHasContent, backupDraftSync, originPath, readOriginSync, writeOriginSync, draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, refreshDraftLock, draftMeta, draftStatusFor, externalChangeNotice, freshNotice, cardFingerprint, recoveredNotice, keyFor, makeEmptyCard, normalizeCardShape, sanitizeJson, sameJsonValue, assignIfChanged, getDraft, setDraft } from "../agent-runtime.js";
import { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir, estimateTokensLite, relTypeOf, relLabel, nameOfNode, normalizeGroup, dupNodeName, validateGroupOp, applyGroupOps, outgoingEdgesOf, renderRelationsSection, spliceRelations, checkGroup, readGroupRaw, listGroups, writeGroup, groupMemberIds, libraryCardsFor, resolveGroupFor, groupScope, findGroupByName, groupSummaries, assignCardToGroup, deleteGroupWithMembers, libDirs, libDir, safeLibraryId, invalidLibraryId, libraryFailure, ensureLibDir, readLibraryRaw, makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry, deleteLibraryEntry, orphanCardNodes, renameLibraryEntry, patchLibraryMeta, BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry, bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor, defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion, bookEntryBrief, bookBrief, patchSharedBook, promoteSharedBook, draftBookDupes, syncDraftAfterPromote, applySharedBook, sharedBookScopeFor, sharedBookCoversDims } from "../agent-store.js";
import { workflowStatus, workflowFor, progressHint } from "../agent-workflow.js";
import { deleteCardCascade } from "../card-deletion.js";
import { buildDeletionSnapshot, writeDeletedSnapshot, removeDeletedSnapshot } from "../deleted-cards.js";
import { DIM_NAMES, DIM_EN, WORLD_DIM_MAX, ENTRY_CONTENT_MAX, DIM_BY_NAME, DIM_DEFAULT } from "../world-consts.js";
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END, WORLD_DIMS, WORLD_DIM_LABELS, AUTO_NAMES, isAutoEntry, looksLikeLegacyAuto, estimateTokens, lorebookTokens, contentKeyOf, stripDecorators, leadingDecorators, worldEntryOf, worldOfData, setWorldDim, pruneWorldMirror, newEntryId, assembleScope, seg, groupMetrics, lorebookMetrics, metricsBrief, worstCaseTrigger, auditLoreEntries, auditWorldEntryDrift, duplicateKeyGroups, worldDriftOf, scanSharedEntries, GROUP_CHECKS, runGroupChecks } from "../group-layer.js";
import { isRuleEntry, canonFingerprint, normalizeCanon, deriveCanonDraft, canonText, canonDigest, auditCanon, auditOpeningHooks, applyCanon, auditAnchors, CANON_KEY, CANON_ENTRY_NAME, CANON_MARK, CANON_SYSTEM_MARK, CANON_PH_NOTE, CANON_SYSTEM_NOTE, CANON_MAX_RULES, CANON_MAX_FACT, CANON_MAX_TOTAL } from "../consistency.js";
import { normalizeLock, isLockStale, lockSummary, lockBlocksDraftWrite, LOCK_OWNER_LLM, LOCK_TTL_SEC, LOCK_FILE_SUFFIX } from "../draft-lock.js";
import { validateDecorators, auditForTarget } from "../compat/index.js";
import { TIME_ANCHOR_RE, TIME_ANCHOR_ANY_RE, TIME_SYSTEM_PROMPT, TIME_POST_HISTORY, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT } from "../time-anchor.js";
import { out } from "../tool-contract.js";

export function registerLibrary(tool, ctx){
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
    description: "【库·删】按 ID 删除已存条目，模型可在用户确认后调用。若删的正是当前草稿的来源卡，会像工坊里删除当前卡一样：把当前草稿清空为空白草稿并落盘、解除来源关联、释放草稿锁；删其他卡时当前草稿保持不变。删除会把关系图谱里指向这张卡的节点降级为 orphan（不删边）。返回值带 remaining（删完后库里还剩几条）、originCleared / draftCleared / groupsTouched。",
    parameters: { type:"object", properties:{ id:{type:"string", description:"要删除的 ID"} }, required:["id"], additionalProperties:false },
    output: out({ type:"object", additionalProperties:true }),
    async execute(args, exec){
      const k = keyFor(ctx, exec);
      // 0.46.0（Issue #22）：删除前先写可恢复快照（与宿主半同一目录/格式）；失败则中止删除。
      let snapshotInfo;
      try{
        const entry = await loadLibraryEntry(args.id);
        snapshotInfo = writeDeletedSnapshot(libDir(), buildDeletionSnapshot({ id: args.id,
          name: (entry.meta && entry.meta.name) || (entry.draft && entry.draft.data && entry.draft.data.name) || "",
          entry: entry, groups: await listGroups() }));
      }catch(e){ return libraryFailure(e, args.id); }
      // 0.42.3：删卡级联唯一编排在 lib/card-deletion.js；工具半只注入自己的 runtime 动作，
      // 与宿主 RPC 共享同一条「删库卡 → 失效指纹 → 判来源清草稿 → orphan 关系节点 → 回权威结果」。
      let result;
      try{
        result = await deleteCardCascade({
          readOrigin: (key) => readOriginSync(key),
          deleteEntry: (cardId) => deleteLibraryEntry(cardId),
          clearDraftForDeletedOrigin: (key) => {
            const fresh = makeEmptyCard();
            setDraft(ctx, fresh, exec);
            writeOriginSync(key, null);
            clearDraftLockSync(key);
            draftMeta(key).isNew = true;
            draftMeta(key).pendingFresh = null;
            return true;
          },
          orphanCardNodes: (cardId, cardName) => orphanCardNodes(cardId, cardName),
          listEntries: () => listLibraryEntries(),
        }, { sessionKey: k, id: args.id });
      }catch(e){ try{ removeDeletedSnapshot(libDir(), snapshotInfo.snapshotId); }catch(err){} return libraryFailure(e, args.id); }
      const wasOrigin = result.originCleared;
      const draftCleared = result.draftCleared;
      return { ok:true, id:result.id, remaining: result.remaining, originCleared: wasOrigin,
        draftDetached: result.draftDetached, draftCleared: draftCleared,
        groupsTouched: result.groupsTouched, snapshot: snapshotInfo,
        message: "已删除（id " + result.id + "），库里还剩 " + result.remaining + " 条。"
          + (wasOrigin
            ? "被删的正是当前草稿的来源卡：当前草稿已一并清空为空白草稿（并释放草稿锁、解除来源关联）；之后再保存会作为一张新卡进库。"
            : "被删的不是当前草稿的来源卡：当前草稿内容保持不变。")
          + " 删除前快照已保存，可在工坊的「最近删除」列表里恢复。" };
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
        message:"已重置为空白草稿（并解除与已存卡的来源关联，之后保存会新建一张）。" };
    }
  });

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
        message: "已更新世界书元信息（" + (changed.length ? changed.join("/") : "无改动") + "）。当前条目内容估算 " + used + " token / 预算 " + book.token_budget + "。" };
      return res;
    }
  });
}
