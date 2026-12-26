/**
 * 分组与人物关系图谱（0.34.0 从 lib/agent.js 拆出）。
 *
 * 关系图谱渲染进 description 的标记段，分组只是「哪些卡共享一本书」的归属 —— 统计与体检口径都在 lib/group-layer.js。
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

export function registerGroup(tool, ctx){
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
            + "关系网按分组组织：请让用户在工坊的「已存角色」列表里新建分组、把同一世界观的卡拉进同一组，然后重试。现有分组："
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
          message: "这张卡还没入库或没加入分组，关系无处可放。请让用户先在工坊的「已存角色」列表里建组并把它拉进去。" };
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
}
