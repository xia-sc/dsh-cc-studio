/**
 * 体检 / 模拟 / 导出干跑 / 校验 / 交还草稿（0.34.0 从 lib/agent.js 拆出）。
 *
 * 这一组是「写完到底对不对」的出口：触发词模拟、世界书体检、导出干跑、完整校验（含 canon）、交还草稿锁。
 *
 * 只做注册：返回契约（cardName / cardId / draftStatus / revDrift / sanitizeJson）由
 * lib/tool-envelope.js 的 makeTool 统一收口，别在这里重复包一层。
 */
import { nowSec, decodeEscapedText, textArg, draftsMap, legacyDshHomeDir, dshHomeDir, dataRoots, draftDirs, draftDir, safeDraftFile, draftPath, findDraftPath, loadPersistedDraftSync, writeFileAtomicSync, writeFileAtomic, persistDraftSync, draftRevOnDisk, DRAFT_BACKUP_KEEP, draftBackupDir, backupBaseOf, backupStampOf, backupRowsOf, backupHasContent, backupDraftSync, originPath, readOriginSync, writeOriginSync, draftLockPath, readDraftLockSync, writeDraftLockSync, clearDraftLockSync, draftLockSummaryFor, refreshDraftLock, draftMeta, draftStatusFor, externalChangeNotice, freshNotice, cardFingerprint, recoveredNotice, keyFor, makeEmptyCard, normalizeCardShape, sanitizeJson, sameJsonValue, assignIfChanged, getDraft, setDraft } from "../agent-runtime.js";
import { groupDirs, groupDir, safeGroupId, strictGroupId, groupPath, newGroupId, ensureGroupDir, estimateTokensLite, relTypeOf, relLabel, nameOfNode, normalizeGroup, dupNodeName, validateGroupOp, applyGroupOps, outgoingEdgesOf, renderRelationsSection, spliceRelations, checkGroup, readGroupRaw, listGroups, writeGroup, groupMemberIds, libraryCardsFor, resolveGroupFor, groupScope, findGroupByName, groupSummaries, assignCardToGroup, deleteGroupWithMembers, libDirs, libDir, safeLibraryId, invalidLibraryId, libraryFailure, ensureLibDir, readLibraryRaw, makeLibraryEntryMeta, readLibrarySnapshot, listLibraryEntries, saveLibraryEntry, loadLibraryEntry, deleteLibraryEntry, renameLibraryEntry, patchLibraryMeta, BOOK_SPEC, BOOK_MAX_ENTRIES, bookDirs, bookDir, bookPath, ensureBookDir, makeBookEntry, bookCcOf, bookRevOf, normalizeBook, readBookRaw, writeBook, deleteBook, bookCardsFor, defaultBookName, newBookFor, mergeBookEntries, applyBookPromotion, bookEntryBrief, bookBrief, patchSharedBook, promoteSharedBook, draftBookDupes, syncDraftAfterPromote, applySharedBook, sharedBookScopeFor, sharedBookCoversDims } from "../agent-store.js";
import { workflowStatus, workflowFor, progressHint, markValidated } from "../agent-workflow.js";
import { DIM_NAMES, DIM_EN, WORLD_DIM_MAX, ENTRY_CONTENT_MAX, DIM_BY_NAME, DIM_DEFAULT } from "../world-consts.js";
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END, WORLD_DIMS, WORLD_DIM_LABELS, AUTO_NAMES, isAutoEntry, looksLikeLegacyAuto, estimateTokens, lorebookTokens, contentKeyOf, stripDecorators, leadingDecorators, worldEntryOf, worldOfData, setWorldDim, pruneWorldMirror, newEntryId, assembleScope, seg, groupMetrics, lorebookMetrics, metricsBrief, worstCaseTrigger, auditLoreEntries, auditWorldEntryDrift, duplicateKeyGroups, worldDriftOf, scanSharedEntries, GROUP_CHECKS, runGroupChecks, auditGenericKeys } from "../group-layer.js";
import { isRuleEntry, canonFingerprint, normalizeCanon, deriveCanonDraft, canonText, canonDigest, auditCanon, auditOpeningHooks, applyCanon, auditAnchors, CANON_KEY, CANON_ENTRY_NAME, CANON_MARK, CANON_SYSTEM_MARK, CANON_PH_NOTE, CANON_SYSTEM_NOTE, CANON_MAX_RULES, CANON_MAX_FACT, CANON_MAX_TOTAL } from "../consistency.js";
import { normalizeLock, isLockStale, lockSummary, lockBlocksDraftWrite, LOCK_OWNER_LLM, LOCK_TTL_SEC, LOCK_FILE_SUFFIX } from "../draft-lock.js";
import { validateDecorators, auditForTarget } from "../compat/index.js";
import { TIME_ANCHOR_RE, TIME_ANCHOR_ANY_RE, TIME_SYSTEM_PROMPT, TIME_POST_HISTORY, TIME_DEPTH_PROMPT, TIME_LORE_PROMPT } from "../time-anchor.js";
import { out } from "../tool-contract.js";

export function registerAnalysis(tool, ctx){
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
        .issues.forEach(i => issues.push(i)); auditGenericKeys([{ source: "card", entries: entries }, { source: "shared", entries: shared }]).forEach(i => issues.push(i));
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
        // 0.42.1（Issue #13）：info 原样保留为 info，不再升级成 warn —— `priority` 是 AgnAI 兼容字段，
        // ST 不读它但也不会坏；而且插件自己写 auto / canon / 手动条目时默认就会带 priority，
        // 把它算成未解决 warning 会让纯工具流程永远清不零。活动性问题仍按 warn / error 计数。
        add(i.level, i.code, i.message, i.refs || [], "card");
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
      const warningCount = issues.filter(i => i.level === "warn").length;
      const infoCount = issues.filter(i => i.level === "info").length;
      const lints = errorCount + warningCount;
      return { ok:true,
        entries: all.length,
        entriesSplit: { card: entries.length, shared: shared.length, total: all.length },
        manualEntries: m.card.manual,
        constantEntries: m.total.constant,
        lorebookTokens: used,
        tokenSplit: { card: cardTokens, shared: sharedTokens, total: used },
        sharedBook: shared.length ? { groupId: scope.groupId, name: scope.bookName, entries: shared.length, tokens: scope.tokens } : null,
        tokenBudget: budget, worstCase,
        issues, errorCount, warningCount, infoCount,
        message: (lints
          ? "体检发现 " + lints + " 个问题（" + errorCount + " 个会真的不工作）："
            + issues.filter(i => i.level !== "info").map(i=>i.message).join("；")
          : "世界书体检通过：没有发现结构性问题。")
          + (infoCount ? " 另有 " + infoCount + " 条兼容性提示（info，不计入 warning）："
            + issues.filter(i => i.level === "info").map(i=>i.message).join("；") : "")
          + (shared.length ? "（含该组共享世界书 " + shared.length + " 条 / 约 " + sharedTokens + " token，共 " + lints + " 项在册）" : "") };
    }
  });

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
    description: "【工作流第6步·收口必调】校验 CC 角色卡（SPEC_V3 + 角色四件套/五维≥3/世界书≥5/问候语齐 + **时间锚定**：system_prompt 含时间规则、post_history_instructions 含生成前自检、first_mes 以 [时间：…] 开头，推荐 ISO 前缀双轨、架空历法可用自定义纪年 + **设定铁律 canon**：≤12 条 × ≤40 字，工具会把它写进 Character's Note / Post-History / 世界书常驻条目，让 SillyTavern 每轮都读到）。**交付前必须给 canon**（只归纳用户已确认的内容，不新增设定）：优先传 `canon:[{subject,fact}]`（一个实体一句事实，短）；不传时工具会按现有内容自动派生草案（质量一般，要让用户确认）。valid=false 按 errors 用 `ask_user_question` 逐项与用户确认还缺什么（一次只问一项，先给具体建议选项，也接受自由输入），等用户补充或明确授权后再补；**valid=true 即创作完成，必须立刻调用 cc_release_draft 交还草稿编辑权**（不交还的话工坊一直只读，用户无法微调），然后邀请用户在工坊微调后“导出 JSON”或“★ 保存到侧边栏”。全程强调共创：没写明的先问，不替用户编造设定；只写用户明确提供或授权的内容。",
    parameters: { type:"object", properties:{
      canon:{
        type:"array",
        items:{ type:"object", properties:{ subject:{type:"string"}, fact:{type:"string"} }, required:["subject","fact"], additionalProperties:false },
        description:"【交付前必给·设定铁律】≤12 条、每条 fact ≤40 字：一个实体/规则 + 一句不可违背的事实（如 {subject:\"旧校舍\", fact:\"三年前烧毁，现为禁区\"}）。工具会把它写进 Character's Note（ST 每轮注入）、Post-History 与卡内世界书常驻条目；长设定在运行期会被模型忽略，所以必须短。不传时工具按现有内容自动派生草案；草案只归纳用户已确认的内容，须经用户确认，不得借此新增设定。"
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
        // 0.42.1（Issue #14）：先不在这里落盘 —— 完成标记也要写进同一份 d，等 valid 判定出来
        // 之后一次 setDraft 落盘（否则 canon 改动与完成标记各涨一次 rev）。
        d = applied.card;
        canonChanged = applied.changed;
      }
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
      if(wf.state.world !== "ok") errors.push("五维世界观未齐：需 timeline/factions/geo/power/daily 至少 3 项（当前 "+wf.worldFilled+"/5），请先用 ask_user_question 逐项问用户并获明确授权后再调 cc_patch_world，不得自行补写");
      // 0.43.0（Issue #25）：世界书硬门槛只看结构（合计≥5 条）；共创只提示、不阻塞 valid（见 workflow.coCreationPending）。
      if(!wf.structuralReady){
        errors.push("世界书未齐：卡内 "+wf.loreCount+" 条 + 共享书 "+wf.sharedLoreCount+" 条 = 合计 "+wf.loreTotal+" 条，需至少 5 条（还差 "+(5-wf.loreTotal)+" 条）。请先用 ask_user_question 逐项问用户并获明确授权后再调 cc_add_lorebook_entries 补到 5 条，不得自行编造");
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
      // 0.44.0（Issue #26）：system_prompt 替换 ST Main Prompt 是默认模板的固有说明（prefer_character_prompt 默认开启），不再每次 validate 刷 warning；说明保留在 system_prompt 参数、README 与导出页文档里。
      if(!Array.isArray(d.data.alternate_greetings) || d.data.alternate_greetings.length<2) warnings.push("alternate_greetings 建议至少 2 条（当前 "+((d.data.alternate_greetings||[]).length)+" 条）");
      if(!String(d.data.mes_example||"").trim()) warnings.push("mes_example 为空，建议写几段示例对话");
      if(!String(d.data.creator||"").trim()) warnings.push("data.creator 为空（导出后别人看不到作者）—— 用 cc_patch_character 的 creator 参数写入，或让用户在工坊「角色基础」里手动填。");
      if(!String(book.name||"").trim()) warnings.push("世界书没有名字（character_book.name 为空），导出后是一本无名的书；可用 cc_patch_book_meta 命名");
      if(!String(book.description||"").trim()) warnings.push("character_book.description 为空，建议一句话说明这本世界书的作用");
      // 存在性检查按**合计**口径（卡内 + 共享书）—— 见 workflowStatus 里 constantEntries 的注释
      if(wf.loreTotal > 0 && wf.constantEntries.total === 0) warnings.push("世界书（卡内 + 共享书）没有任何 constant 常驻条目（否则全靠触发词命中）");
      if(wf.loreTotal > 0 && !entries.some(e => String((e && e.content) || "").includes("@@")) && wf.sharedHasDecorator !== true) warnings.push("世界书条目建议带 @@decorator（@@position/@@depth/@@activate）");
      if(wf.coCreationPending && wf.coCreationHint) warnings.push(wf.coCreationHint);   // 0.43.0（Issue #25）：共创只提示，不阻塞 valid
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
      // 0.42.1（Issue #14）：完成态必须随草稿持久化，不能只活在这一次返回的 wfDone 里。
      // markValidated 把「校验通过时的内容指纹」写进 data.extensions.cc_validation；之后的
      // cc_get_card / 任意工具返回都会由 workflowStatus 校验指纹 → step 7 / done:true。
      // 任何真实修改都会改变指纹，旧标记自动失效；重复校验同一份内容不再落盘、不涨 rev。
      let markerChanged = false;
      if(valid){
        d = JSON.parse(JSON.stringify(d));   // 避免直接改 getDraft 的活对象：setDraft 靠前后指纹比较决定落盘
        // setDraft 里还会做一次保存自愈（pruneWorldMirror）；在算指纹前先做完，否则旧卡的镜像被清掉后
        // 标记立刻失配、刚校验完又显示未完成。
        pruneWorldMirror(d.data);
        markerChanged = markValidated(d);
      }
      if(canonChanged.length || markerChanged) setDraft(ctx, d, exec);
      const st = draftStatusFor(k, d);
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
        readyToValidate: !valid && wf.readyToValidate, code: valid ? "release_draft" : wf.code, nextBrief: valid ? "工作流已完成：下一步必须调用 cc_release_draft 交还草稿编辑权。" : wf.nextBrief, nextAbbreviated: false,
        next,
        hint: progressHint(valid ? 7 : wf.step, wf.state, wf.worldFilled, wf.loreCount, wf.manualLoreCount, valid, wf.sharedLoreCount, valid),
      });
      const warningsAll = [recNote].filter(Boolean).concat(warnings);   // 新草稿提示同上，交给包装
      // 同上：共享书那一段（wf.metrics 是 lorebookMetrics 的旧命名形状：card / shared / total / all）
      const sharedUsed = wf.metrics.shared.tokens;
      return { ok:true, valid, done: valid, errors, warnings: warningsAll,
        loreCount: wf.loreCount, manualLoreCount: wf.manualLoreCount, name: d.data.name, structuralReady: wf.structuralReady, coCreationPending: wf.coCreationPending, loreGaps: wf.loreGaps,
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
