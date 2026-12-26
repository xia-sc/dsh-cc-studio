/**
 * 卡组层（0.10.0）—— 「人物关系分组 + 组级共享世界书」的**唯一口径**。
 *
 * 为什么要有这个文件（一句话）：共享书把一部分世界设定挪到了「组」上之后，每个工具都自己写了一遍
 * 「取作用域 → 数条目 → 拼数字」，于是连着两轮出现「改了四个、漏了第五个」（见 CHANGELOG 0.9.0/0.9.1）。
 * 根因不是谁手滑，而是**同一个语义存在多份实现**：卡组数据读取两半各一份、取作用域每个工具各一遍、
 * 卡组级统计与 lorebookMetrics 平行两套。
 *
 * 所以这里放**纯函数**（零 IO、零环境变量、不读 DSH_HOME）：
 *   · assembleScope()  —— 卡组作用域组装（两半各自读盘后都交给它，形状只有一种）
 *   · groupMetrics()   —— 卡内 / 成员卡 / 共享书 / 合计 的分段统计（数字只在这里产生）
 *   · auditLoreEntries() —— 条目逐条质量（一把尺子，卡内与共享书共用）
 *   · worstCaseTrigger() —— 最坏情况单次触发量
 * 两半（lib/index.js 宿主半、lib/agent.js 预设半）**都 import 这个文件**，而不再各自抄一份：
 * 以前「两半同构」是靠测试逐字比对两份拷贝维持的，改一处漏一处就是线上分叉。
 * ⚠️ 落盘根（dataRoots/libDirs/groupDirs/bookDirs）与读写盘**不在这里** —— 那部分仍是两半各自的
 * 同构实现（见 AGENTS.md §2），本文件只吃「已经读到的数据」。
 * ⚠️ 这里是**基础统计与体检**的唯一实现；各工具只在其上做自己的派生（文案、预算、建议），
 * 不许再自己 for 循环数条目 —— 那正是这一层要消灭的东西。
 */

// 关系图谱的类型枚举与标记（0.36.0 挪到 lib/relations.js，与它的判定/渲染同处一地）。
// 这里 import 再 re-export：`lib/index.js` 与 6 个 tools 都还从本文件取这几个名字，改调用方没有收益。
import { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END } from "./relations.js";

/** 五维（世界观）与 autoLorebook 生成的条目名（旧数据没有 cc_auto 标记，靠名字兜底）。 */
const WORLD_DIMS = ["timeline","factions","geo","power","daily"];
const WORLD_DIM_LABELS = { timeline:"年表", factions:"势力", geo:"地理", power:"力量体系", daily:"日常" };
const AUTO_NAMES = new Set(["年表","势力","地理","力量体系","日常"]);

/** 是不是 autoLorebook 自动生成的条目（0.5.0：必须看标记，名字只用于旧数据兜底）。 */
function isAutoEntry(e){
  return !!(e && (e.cc_auto === true || (e.extensions && e.extensions.cc_auto)));
}
/** 旧数据（没有 cc_auto 标记）的自动条目：名字是维度名**且**内容/keys 符合自动条目的特征。 */
function looksLikeLegacyAuto(e){
  if(!e || !AUTO_NAMES.has(String(e.name||""))) return false;
  return /^\s*@@/.test(String(e.content||"")) || Array.isArray(e.keys) && e.keys.some(k => ["timeline","faction","geography","power","daily"].includes(String(k)));
}
/** 粗略 token 估算：CJK 一字≈1 token，其余按 4 字符≈1 token。 */
function estimateTokens(text){
  const s = String(text||"");
  let cjk = 0;
  for(const ch of s){ if(ch.charCodeAt(0) > 0x2E7F) cjk++; }
  const rest = s.length - cjk;
  return Math.ceil(cjk + rest/4);
}
function lorebookTokens(entries){
  return (Array.isArray(entries)? entries : []).reduce((n,e) => n + estimateTokens(e && e.content), 0);
}
/**
 * 摘掉正文**开头连续**的 `@@` 装饰器行（含其后遗留的空行）。
 *
 * 这是**唯一实现**：0.29.5 之前 lib/consistency.js 与 lib/compat/core.js 各有一份逐字相同的拷贝，
 * 注释里还互相承认「同语义」—— 而「五维回写条目正文」（Issue #7）需要第三次用到它，再抄一份就是
 * 三处漂移。所以提到这一层，两边都 import。
 */
function stripDecorators(content){
  const lines = String(content == null ? "" : content).split("\n");
  let i = 0;
  while(i < lines.length && String(lines[i]).slice(0, 2) === "@@") i++;
  while(i < lines.length && !String(lines[i]).trim()) i++;
  return lines.slice(i).join("\n");
}
/** 折叠空白后比对（五维与条目正文只差装饰器行时不算漂移）。 */
function squeezeText(v){ return String(v == null ? "" : v).replace(/\s+/g, " ").trim(); }

/**
 * 取正文**开头连续**的 `@@` 装饰器行（`stripDecorators` 的逆操作）。
 *
 * 为什么搬到这里（0.30.0）：五维面板把正文写回条目时必须**原样保留**装饰器行
 * （`@@activate` / `@@depth 4` / `@@position after_desc`）—— 否则「在工坊里改一个字」就会顺手把
 * 这一维的注入策略抹掉。以前它只在预设半（lib/agent.js）里，客户端改五维只能整段覆盖正文，
 * 所以那份实现其实一直是「只写不读」。现在两半 + 客户端共用这一份。
 */
function leadingDecorators(content){
  const lines = String(content == null ? "" : content).split("\n");
  let i = 0;
  while(i < lines.length && String(lines[i]).slice(0, 2) === "@@") i++;
  return lines.slice(0, i).map(s => String(s).trim());
}

/**
 * 某一维的「五维承载条目」—— 带 `extensions.cc_world_ref === dim` 的那一条（0.30.0）。
 *
 * **不筛 `enabled`**：`enabled` 是「要不要注入」，不是「定义存在哪」。一维的条目被禁用时，
 * 正文仍然是这一维的定义，面板与 canon 派生照样要读到它。旧数据没有 `cc_world_ref`，
 * 这时返回 null，调用方回退到 `extensions.cc_world`（见 worldOfData）。
 */
function worldEntryOf(d, dim){
  const entries = (d && d.character_book && Array.isArray(d.character_book.entries)) ? d.character_book.entries : [];
  return entries.find(x => x && x.extensions && x.extensions.cc_world_ref === dim) || null;
}

/**
 * 五维的**派生读值**（0.30.0，双源合并的第 1 步）。
 *
 * 数据流：`extensions.cc_world`（定义）与 auto 条目（定义在卡内世界书里的物化投影）曾经是两份
 * 逐字重复的数据，谁都能写，于是「改了没生效」反复出现（Issue #7）。这里把**读**收成一条：
 * 有对应条目就取条目正文（去掉装饰器行），没有才回退到 `extensions.cc_world`。
 *
 * 三种状态都自洽：
 *   · 正常卡（生成了 auto 条目）      → 读条目（与 cc_world 逐字相同，行为不变）
 *   · skip 卡（autoLorebook:false / 共享书已覆盖）→ 读 cc_world（此时没有条目，本来也不重复）
 *   · 存量卡（两份都在）              → 读条目；两份不一致时以条目为准（运行时真正注入的是它）
 *
 * 条目正文为空时不抢（退回首份）—— 只有装饰器、正文被清空的条目不该让面板内容凭空消失。
 */
function worldOfData(d){
  const ext = (d && d.extensions && typeof d.extensions.cc_world === "object" && d.extensions.cc_world) || {};
  const out = {};
  WORLD_DIMS.forEach(dim => {
    const e = worldEntryOf(d, dim);
    const fromEntry = e ? stripDecorators(e.content) : "";
    out[dim] = fromEntry ? fromEntry : (typeof ext[dim] === "string" ? ext[dim] : "");
  });
  return out;
}
/**
 * 写某一维（0.30.0）。落点与 `worldOfData` 对称：**有承载条目就改条目正文，没有就写 cc_world**。
 *
 * 0.30.0 这一版仍是「双写一致」：改条目时，若 `extensions.cc_world` 里这一维本来有值，也同步刷新，
 * 保证导出物、组体检与旧版插件看到的都是同一份内容（第 2 步才会停写并自愈删除）。
 * 返回 `{ changed, target }`，`target` 是 `"entry"` / `"world"` —— 界面据此提示「改的是哪一份」。
 * 装饰器行原样保留（只换正文）。
 */
function setWorldDim(d, dim, text){
  const s = String(text == null ? "" : text);
  const e = worldEntryOf(d, dim);
  if(e){
    const decor = leadingDecorators(e.content);
    const next = decor.length ? decor.join("\n") + "\n" + s : s;
    const changed = String(e.content == null ? "" : e.content) !== next;
    e.content = next;
    const ext = (d.extensions && typeof d.extensions.cc_world === "object") ? d.extensions.cc_world : null;
    if(ext && ext[dim] !== undefined && String(ext[dim] || "") !== s) ext[dim] = s;
    return { changed: changed, target: "entry" };
  }
  d.extensions = d.extensions || {};
  const w = (d.extensions.cc_world && typeof d.extensions.cc_world === "object") ? d.extensions.cc_world : {};
  const changed = String(w[dim] || "") !== s;
  w[dim] = s;
  d.extensions.cc_world = w;
  return { changed: changed, target: "world" };
}

/**
 * 卡内**唯一**的条目 id（0.29.8 起；0.30.1 搬到这里，两半 + 宿主端点共用）。
 *
 * 为什么需要：最早的写法是 `Date.now()+Math.floor(Math.random()*10000)` —— 而五维重建会在
 * **同一毫秒内连续生成 5 个**，同毫秒 + 同随机数就会撞（理论约 0.1%/次重建）。撞了之后
 * `find(x => x.id === id)` 命中另一条：用户侧表现为「按 id 更新改到了别的条目 / 单条开关
 * 看起来没生效」，CI 侧表现为**偶发失败**（0.29.7 发布时就命中过）。
 *
 * 现在：随机范围放大到 10 万 + 对现有条目**循环去重**；极端情况下退化为线性扫描，保证不返回已用值。
 *
 * 0.30.1：原本只有预设半有它，宿主 `cc_patchDraft` 的两处仍是旧写法（其中一处随机范围只有 1000，
 * 比当初 CI 崩掉的那次更容易撞）。现在它是卡组层的纯函数，两半与宿主端点都 import 这一份 ——
 * 别再在端点里手写 `Date.now()+random(...)`。
 */
function newEntryId(entries){
  const used = new Set((Array.isArray(entries) ? entries : []).map(e => String(e && e.id)));
  for(let i = 0; i < 100; i++){
    const id = Date.now() + Math.floor(Math.random() * 100000);
    if(!used.has(String(id))) return id;
  }
  let id = Date.now() + 1;
  while(used.has(String(id))) id++;
  return id;
}

/**
 * 把「已经由承载条目代表」的五维从 `extensions.cc_world` 里摘掉（0.31.0，双源合并第 2 步）。
 *
 * 第 1 步之后**读**已经统一（有承载条目就以条目为准），但**写**仍在两份都留 —— 卡里还是存着
 * 同一段正文两遍。这一步让 `cc_world` 只保留「没有承载条目」的维度：
 *   · 有条目且两份一致   → 删掉 `cc_world` 这一维（条目是唯一存储）
 *   · 有条目但两份不一致 → **不动**（用户卡里已经分叉，删哪一份都是猜；留给 `world-entry-drift` 报）
 *   · 没有条目           → 保留（`autoLorebook:false` / 共享书已覆盖时，它是唯一的存储位置）
 *
 * 比较用 `squeezeText`（折叠空白）—— 与 `auditWorldEntryDrift` 同口径。否则「只差一个空行」的
 * 存量卡会永远清不掉那一维。就地修改 `data`（与 `setWorldDim` 一致），返回记账：
 * `{ removed:[dim…], kept:[dim…], drifted:[dim…] }`。
 *
 * 调用点只有两处，且都是**写盘单点**：预设半的 `setDraft`（工具写草稿）、宿主的 `setDraftFor`
 * （所有草稿落盘：cc_setDraft / 槽迁移 / 载入 / 三种导入 / 分组描述回写）。
 * **别再往端点里加** —— 0.31.0 只挂在三个端点上时，导入与载入那五条路径全都漏掉了（0.32.1 修）。
 */
function pruneWorldMirror(d){
  const out = { removed: [], kept: [], drifted: [] };
  if(!d || !d.extensions) return out;
  const w = d.extensions.cc_world;
  if(!w || typeof w !== "object") return out;
  WORLD_DIMS.forEach(dim => {
    const raw = w[dim];
    // 空串既没有信息、也不该占着 cc_world（cc_patch_world 会把「这次没传的维度」写成空串，
    // 不清掉它们，卡里就会留一堆 `{"factions":""}` 之类的空槽）。不记账。
    if(typeof raw !== "string" || !raw.trim()){ delete w[dim]; return; }
    const e = worldEntryOf(d, dim);
    if(!e){ out.kept.push(dim); return; }
    const body = stripDecorators(e.content);
    if(!body.trim()){ out.kept.push(dim); return; }      // 条目正文为空时 worldOfData 也回退，不能删
    if(squeezeText(body) === squeezeText(raw)){ delete w[dim]; out.removed.push(dim); }
    else out.drifted.push(dim);
  });
  return out;
}

/** 内容签名（折叠空白 + djb2 + 长度）：只用来**筛**，真正搬运/删除前一律再逐字比对内容。 */
function contentKeyOf(entry){
  const s = String((entry && entry.content) != null ? entry.content : "").replace(/\s+/g, " ").trim();
  let h = 5381;
  for(let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return "c" + h.toString(36) + "-" + s.length;
}

/**
 * 卡组作用域的**纯组装**（零 IO）。
 *
 * 两半各自负责读盘（各自的 libDirs/groupDirs/bookDirs 与回退语义），读完统一交给它 —— 于是
 * 「模型看到的组」与「界面看到的组」形状只有一种，不会一边有 book 一边没有。
 *
 * 入参：{ groupId, cardId, group（已 normalize）, cards（该组成员的库快照行）, book（已 normalize）,
 *        bookRev, include: "summary"|"full", maxCards }
 * ⚠️ members[].entries 是**原始条目数组**（不是计数）—— 计数属于 groupMetrics 的口径，不在这一层产生，
 * 这样「数字从哪来」永远只有一个答案。返回给模型/界面时由调用方决定放摘要还是放全文。
 */
function assembleScope(input){
  const opt = input || {};
  const include = opt.include === "full" ? "full" : "summary";
  const maxCards = Number(opt.maxCards) > 0 ? Math.floor(Number(opt.maxCards)) : 50;
  const group = opt.group || null;
  const groupId = String((group && group.id) || opt.groupId || "");
  const rows = Array.isArray(opt.cards) ? opt.cards : [];
  const allIds = rows.map(r => String(r.id));
  const memberIds = allIds.slice(0, maxCards);
  const truncated = allIds.length > memberIds.length;
  const byId = new Map(rows.map(r => [String(r.id), r]));
  const members = memberIds.map(id => {
    const row = byId.get(id) || {};
    const draft = row.draft || null;
    const d = (draft && draft.data) ? draft.data : {};
    const entries = Array.isArray(d.character_book && d.character_book.entries) ? d.character_book.entries : [];
    const m = {
      id: id,
      name: String(d.name || (row.meta && row.meta.name) || ""),
      groupId: String((row.meta && row.meta.groupId) || ""),
      entries: entries,
      tokenBudget: Number(d.character_book && d.character_book.token_budget) || 2400,
      // 五维（extensions.cc_world）：组内世界观漂移检查要它 —— 是在这里顺手带出，而不是让每个
      // 检查自己去翻 draft（summary 模式本来不带 draft，翻不到就会「静默不检查」）。
      // 0.30.0：口径改成派生读值（条目优先、cc_world 兜底）—— 组内跨卡漂移检查比的是
      // 「这张卡的五维内容」，而不是「它恰好存在哪个字段里」。
      world: worldOfData(d),
    };
    if(include === "full") m.draft = draft;
    return m;
  });
  const book = opt.book || null;
  const bookEntries = (book && book.data && Array.isArray(book.data.entries))
    ? book.data.entries.filter(e => e && e.enabled !== false) : [];
  const ext = (book && book.data && book.data.extensions) || {};
  const cc = (ext.cc && typeof ext.cc === "object") ? ext.cc : {};
  return {
    ok: !!(group && groupId),
    groupId: groupId,
    group: group,
    rev: group ? (Number(group.rev) || 0) : 0,
    cardId: String(opt.cardId || ""),
    members: members,
    memberIds: memberIds,
    missing: Array.isArray(opt.missing) ? opt.missing.slice() : [],
    truncated: truncated,
    book: book ? {
      name: String((book.data && book.data.name) || ""),
      rev: Number.isFinite(Number(opt.bookRev)) ? Number(opt.bookRev) : 0,
      entries: bookEntries,
      lastPromote: (cc.lastPromote && typeof cc.lastPromote === "object") ? cc.lastPromote : null,
      // 完整的归一化文档（引用同一份，不额外占内存）：书级参数（description / scan_depth / token_budget…）
      // 与「全部条目（含 enabled:false）」只有它上面才有 —— 导出/编辑类调用点需要，摘要不够。
      doc: book,
    } : null,
  };
}

/**
 * 一条世界书条目的基础统计（「段」）。字段名与 0.9.x `lorebookMetrics` 的输出**逐字一致** ——
 * 老调用点与既有断言不许因为这次收口而变。
 */
function seg(list){
  const l = Array.isArray(list) ? list : [];
  return {
    entries: l.length,
    tokens: lorebookTokens(l),
    constant: l.filter(e => e && e.constant === true).length,
    constantTokens: l.filter(e => e && e.constant === true).reduce((n, e) => n + estimateTokens(e && e.content), 0),
    manual: l.filter(e => !isAutoEntry(e)).length,
    hasDecorator: l.some(e => String((e && e.content) || "").includes("@@")),
  };
}
/**
 * 卡组口径：**所有「多少条 / 多少 token」的数字只在这里产生**。
 *
 * 为什么收口（0.9.0/0.9.1 两轮实测的教训）：共享书改变了**数据的位置**，却没有改变工具的**度量口径** ——
 * simulate / lint / group_check / preview_export / validate 五个工具各自补了一遍「把共享书算进来」，
 * 于是连着两轮出现「改了四个、漏了第五个」。这个函数就是那唯一一处：它同时给
 * 「当前卡 / 每张成员卡 / 成员卡合计 / 共享书 / 全部」五个范围，各消费点只是挑自己那个范围。
 *
 * 入参：{ cardId?, card: 当前卡条目, members: [{id, name, entries, tokenBudget, world}], book: 共享书条目 }
 * 出参：
 *   card / book              —— 两段基本统计
 *   members.byId / .total    —— 每张成员卡 / 成员卡合计
 *   group                    —— 成员卡合计（别名，读起来顺）
 *   all                      —— 当前卡 + 成员卡 + 共享书（群聊时真正会一起进 prompt 的那些）
 *   legacy                   —— 0.9.x `lorebookMetrics` 的形状（card/shared/total/all），供旧调用点
 *   derived                  —— 派生量：群聊固定开销 / 最坏情况单次触发 / 跨卡重复触发词 / 组内五维漂移
 *
 * `opts.derived === false` 跳过派生计算（旧的 lorebookMetrics 包装用它，避免每次白算一遍）。
 * ⚠️ `derived.worstCase` 的范围是**当前卡 + 共享书**（与 0.9.x 的 cc_lint_lorebook 逐字一致）；
 * 组级的「成员卡合计最坏情况」由需要它的检查用同一个 worstCaseTrigger() 换范围算 —— 口径同一个，范围各表。
 */
function groupMetrics(input, opts){
  const opt = input || {};
  const wantDerived = !(opts && opts.derived === false);
  const card = Array.isArray(opt.card) ? opt.card : [];
  const rows = (Array.isArray(opt.members) ? opt.members : []).map(r => ({
    id: String((r && r.id) || ""),
    name: String((r && r.name) || ""),
    entries: (r && Array.isArray(r.entries)) ? r.entries : [],
    tokenBudget: Number(r && r.tokenBudget) || 2400,
    world: (r && r.world && typeof r.world === "object") ? r.world : {},
  }));
  const book = Array.isArray(opt.book) ? opt.book : [];
  const byId = {};
  const memberAll = [];
  rows.forEach(r => { byId[r.id] = seg(r.entries); memberAll.push(...r.entries); });
  const memberSeg = seg(memberAll);
  const cardSeg = seg(card);
  const bookSeg = seg(book);
  const out = {
    card: cardSeg,
    members: { byId: byId, total: memberSeg },
    book: bookSeg,
    group: memberSeg,
    all: seg(card.concat(memberAll, book)),
    legacy: { card: cardSeg, shared: bookSeg, total: seg(card.concat(book)), all: card.concat(book) },
  };
  if(!wantDerived) return out;
  // 群聊每轮固定开销 = 所有成员卡的 constant 之和 + 共享书的 constant（书在群聊里同样每轮插入）。
  // 判据与 0.9.x 的 checkGroup 完全一致（那里就是这两项相加），数字现在是同一份。
  const cardConst = rows.reduce((n, r) => n + byId[r.id].constantTokens, 0);
  const sharedConst = bookSeg.constantTokens;
  const minBudget = rows.length ? rows.reduce((n, r) => Math.min(n, r.tokenBudget), Infinity) : 2400;
  out.derived = {
    groupConstant: {
      card: cardConst, shared: sharedConst, total: cardConst + sharedConst,
      minBudget: minBudget, ratio: minBudget > 0 ? (cardConst + sharedConst) / minBudget : 0,
    },
    worstCase: worstCaseTrigger(card.concat(book)),
    duplicateKeys: duplicateKeyGroups(
      [{ kind: "card", id: String(opt.cardId || ""), entries: card }]
        .concat(rows.map(r => ({ kind: "card", id: r.id, name: r.name, entries: r.entries })))
        .concat([{ kind: "book", id: "", entries: book }])),
    worldDrift: worldDriftOf(rows),
  };
  return out;
}
/**
 * 0.9.x 的公开形状（逐字保留）：`{card, shared, total, all}`。
 * 现在只是 groupMetrics 的一层薄包装 —— 老调用点（lint / validate / 测试）一个都不用改。
 */
function lorebookMetrics(cardEntries, sharedEntries){
  return groupMetrics({ card: cardEntries, book: sharedEntries }, { derived: false }).legacy;
}
/**
 * 分段统计的**轻量投影**（去掉 `all` 原始条目数组）。
 *
 * 为什么必须瘦身：`workflow` 会随**每一个**工具的返回出去，而 `lorebookMetrics().all` 是条目的
 * 原始数组（含 content 全文）—— 0.10.0 的 LLM 侧回归实测：四卡套里一次
 * `cc_load_from_library(includeDraft:false)` 被它多带出约 1800 token，把「省 token」的初衷整个抵消。
 * 数字（entries / tokens / constant / constantTokens / manual / hasDecorator）一个不少，条目正文一个不带。
 */
function metricsBrief(m){
  const src = (m && typeof m === "object") ? m : {};
  const seg = (s) => (s && typeof s === "object") ? {
    entries: s.entries, tokens: s.tokens, constant: s.constant,
    constantTokens: s.constantTokens, manual: s.manual, hasDecorator: s.hasDecorator,
  } : null;
  return { card: seg(src.card), shared: seg(src.shared), total: seg(src.total) };
}
/**
 * 组内五维漂移：同一维度在多张成员卡上都写了、且**实质不一致**才算。
 * 逐字相同不算（同一份设定复制过去的，很正常）；一方是另一方子串也不算（详略不同）；
 * 维度内容短于 6 个字符不算（与「五维填了没」的既有判据一致，避免把「TBD」当设定）。
 */
function worldDriftOf(rows){
  const out = [];
  const list = Array.isArray(rows) ? rows : [];
  WORLD_DIMS.forEach(dim => {
    const hits = list
      .map(r => ({ id: String((r && r.id) || ""), name: String((r && r.name) || ""), text: String(((r && r.world) || {})[dim] || "").trim() }))
      .filter(h => h.text.length >= 6);
    if(hits.length < 2) return;
    const distinct = [];
    hits.forEach(h => {
      if(!distinct.some(x => x.text === h.text || x.text.indexOf(h.text) >= 0 || h.text.indexOf(x.text) >= 0)) distinct.push(h);
    });
    if(distinct.length >= 2) out.push({ dim: dim, cards: distinct });
  });
  return out;
}
/**
 * 触发词冲突（并查集口径）：同一个词被 ≥2 条条目共用 = 用户一句话会把它们同时带出来。
 * 跨来源一起算（当前卡 / 各成员卡 / 共享书）—— 群聊时它们本来就会一起进 prompt。
 * 大小写不敏感（与 cc_lint_lorebook 的既有口径一致）。
 */
function duplicateKeyGroups(sources){
  const srcs = (Array.isArray(sources) ? sources : []).map(s => ({
    kind: String((s && s.kind) || "card"),
    id: String((s && s.id) || ""),
    name: String((s && s.name) || ""),
    entries: (s && Array.isArray(s.entries) ? s.entries : []).filter(e => e && e.enabled !== false),
  }));
  const seen = new Map();
  srcs.forEach(s => s.entries.forEach(e => (Array.isArray(e.keys) ? e.keys : []).forEach(k => {
    const kk = String(k).trim().toLowerCase();
    if(!kk) return;
    if(!seen.has(kk)) seen.set(kk, []);
    seen.get(kk).push({ kind: s.kind, id: s.id, cardName: s.name, name: String(e.name || ""), content: String(e.content || "") });
  })));
  const out = [];
  seen.forEach((hits, key) => { if(hits.length > 1) out.push({ key: key, hits: hits }); });
  out.sort((a, b) => b.hits.length - a.hits.length || (a.key < b.key ? -1 : 1));
  return out;
}
/**
 * 最坏情况单次触发量（0.7.0，N2；0.10.0 搬到本文件，范围由调用方决定；0.42.1 修正口径）。
 *
 * 为什么不能只看总量：`token_budget` 管的是**一轮对话**里世界书能塞多少，而真正的坑是
 * 「用户随便一句话被好几个条目同时命中」—— 实测：总量 2272 / 预算 1200 看着只是超一点，
 * 但一句「剑冢到底是什么地方」单独就吃掉 1139 token。
 * 更糟的是它太好「修好」了：把 token_budget 调大，lint 立刻只剩一条 warning，可单次爆炸一点没变。
 *
 * 算法（0.42.1，Issue #11）：真实触发不看「条目之间有没有共用触发词」。一句
 * 「听说失色之年旧钟楼里拾刻人用热可可换旧怀表，还问暗语」就能同时命中分属不同维度、
 * 彼此没有任何共享 key 的多条条目。一条启用中的非恒常条目只要有一个非空 key，就存在一句
 * 同时包含所有条目 key 的话能把它命中（把 key 拼在一起即可）。所以保守上界 =
 * 全部「可触发」非恒常条目 token + 每轮必插的 constant；不再按共享 key 分组 —— 旧分组算法
 * 在独立实体词上会明显低报（实测 805 vs 一句 1345）。
 * 之前「单字符 key 不参与」的排除也去掉：模拟器本来就按子串命中它，计入才是真上界。
 * 永不触发的条目（非恒常且没有非空 key）不计入。`use_regex` 是否真的能匹配某句话不可静态判定，
 * 只要它有非空 key 就按可触发计入（宁可高估，也不要低估后让用户以为预算安全）。
 */
function worstCaseTrigger(entries){
  const list = (Array.isArray(entries) ? entries : []).filter(e => e && e.enabled !== false);
  const constantEntries = list.filter(e => e.constant);
  const constantTokens = constantEntries.reduce((n, e) => n + estimateTokens(e && e.content), 0);
  const triggerable = list.filter(e => {
    if(e.constant) return false;
    const keys = Array.isArray(e.keys) ? e.keys : [];
    return keys.some(k => String(k == null ? "" : k).length > 0);
  });
  const tokens = triggerable.reduce((n, e) => n + estimateTokens(e && e.content), constantTokens);
  const names = triggerable.map(e => String((e && e.name) || ""))
    .concat(constantEntries.map(e => String((e && e.name) || "")));
  return { tokens, constantTokens, entries: names };
}
/**
 * 世界书条目的**逐条质量检查** —— 一把尺子，卡内与共享书共用。
 *
 * 四类：非 constant 却没 keys / keys 只有维度名 / keys 与正文无交集 / 触发词被多条条目共用。
 *
 * 为什么收口（第五轮报告）：这四类此前只写在 `cc_lint_lorebook` 里、只作用于**卡内**，当时的理由是
 * 「共享书条目的质量走 `cc_get_shared_book` 那条线」—— 可那条线上**根本没有这个能力**（只有重复检测），
 * 于是共享书成了没人体检的一格：往书里塞一条同时踩三类的坏条目，两个工具都不出声。
 * 而共享书恰恰**比卡内更需要主动报**：它多卡共用（一条死 key 在**所有**成员卡上都不生效）、
 * 又**没有「卡」这个载体**（用户不会顺手翻到它）。
 *
 * 用法：`auditLoreEntries([{ source:"card", entries }, { source:"shared", entries: sharedEntries }])`。
 * 来源标签可以更细（0.10.0 起组体检会传 `card:<id>` / `book`）—— 单卡调用时的输出与 0.9.x 逐字一致。
 * 触发词冲突**跨来源一起算** —— 同一个词同时命中卡内与共享书的两条，是真实存在的 token 叠加。
 * 每条 issue 带 `entries`（条目名，冲突类则是**冲突的触发词**）、`contentKeys`（便于直接定位改）、
 * 与 `source`（单一来源名 / `mixed`）。
 */
function auditLoreEntries(groups){
  const gs = (Array.isArray(groups) ? groups : []).map(g => ({
    source: String((g && g.source) || "card"),
    list: (g && Array.isArray(g.entries) ? g.entries : []).filter(e => e && e.enabled !== false),
  }));
  const all = gs.reduce((n, g) => n.concat(g.list), []);
  // 来源按**对象身份**查（以前是 indexOf 线性查找 —— 条目一多就是 O(n²)，组体检会把整组条目并起来算）
  const ownerOf = new Map();
  gs.forEach(g => g.list.forEach(e => { if(!ownerOf.has(e)) ownerOf.set(e, g.source); }));
  const sourceOf = (e) => ownerOf.get(e) || "card";
  const srcOf = (items) => { const out = []; items.forEach(e => { const s = sourceOf(e); if(out.indexOf(s) < 0) out.push(s); }); return out.length > 1 ? "mixed" : (out[0] || "card"); };
  const issues = [];
  const push = (level, code, message, items) => issues.push({ level, code, message,
    entries: items.map(e => String((e && e.name) || "")).filter(Boolean),
    contentKeys: items.map(contentKeyOf), source: srcOf(items) });
  const isDimKey = k => AUTO_NAMES.has(String(k)) || ["timeline","faction","geography","power","daily"].includes(String(k));
  const nonConst = all.filter(e => !e.constant);
  const keyed = nonConst.filter(e => Array.isArray(e.keys) && e.keys.length > 0);
  const noKeys = nonConst.filter(e => !Array.isArray(e.keys) || e.keys.length === 0);
  if(noKeys.length) push("error", "no-keys", noKeys.length + " 条非 constant 条目没有 keys（永远触发不了）", noKeys);
  const dimOnly = keyed.filter(e => e.keys.every(isDimKey));
  if(dimOnly.length) push("error", "dim-only-keys", dimOnly.length + " 条条目的 keys 只有维度名，真实对话不会命中（可用 cc_simulate_trigger 验证）", dimOnly);
  const notInContent = keyed.filter(e => !e.keys.some(k => String(e.content || "").indexOf(String(k)) >= 0));
  if(notInContent.length) push("warn", "key-not-in-content", notInContent.length + " 条条目的 keys 在自身 content 里找不到（可能误填或内容已改）", notInContent);
  const seen = new Map();
  all.forEach(e => (Array.isArray(e.keys) ? e.keys : []).forEach(k => {
    const kk = String(k).toLowerCase();
    if(!seen.has(kk)) seen.set(kk, []);
    const arr = seen.get(kk);
    if(arr.indexOf(e) < 0) arr.push(e);
  }));
  const dup = [...seen.entries()].filter(p => p[1].length > 1);
  if(dup.length){
    const items = [];
    dup.forEach(p => p[1].forEach(e => { if(items.indexOf(e) < 0) items.push(e); }));
    issues.push({ level: "warn", code: "duplicate-keys",
      message: dup.length + " 个触发词被多条条目共用（会同时触发，可能互相打架）",
      entries: dup.map(p => p[0]),          // 与既有行为一致：这一项的 entries 是**冲突的触发词**
      contentKeys: items.map(contentKeyOf), source: srcOf(items) });
  }
  return { issues, errorCount: issues.filter(i => i.level === "error").length };
}

/** 0.45.0（Issue #20）泛词风险 lint：keys 混入过宽词（含维度名）也提示；只用于 cc_lint_lorebook，不阻塞校验。 */
const GENERIC_TRIGGER_WORDS = new Set(["日常","值班","年表","势力","地理","力量体系","daily","power","timeline","faction","factions","geography"]);
function auditGenericKeys(groups){
  const out = []; const gs = Array.isArray(groups) ? groups : [];
  gs.forEach(function(g){ const list = Array.isArray(g && g.entries) ? g.entries : [];
    list.forEach(function(e){
      if(!e || e.enabled === false || !Array.isArray(e.keys)) return;
      const hit = [];
      e.keys.forEach(function(k){ const s = String(k).trim(); if(s && GENERIC_TRIGGER_WORDS.has(s.toLowerCase()) && hit.indexOf(s) < 0) hit.push(s); });
      if(hit.length) out.push({ level: "warn", code: "generic-key-risk", message: "条目「" + String(e.name || "未命名") + "」的触发词过泛：" + hit.join("、") + " —— 普通对话也会命中，容易误触发、白花 token；建议改成具体实体名", entries: [String(e.name || "")], contentKeys: [contentKeyOf(e)], source: String((g && g.source) || "card"), genericKeys: hit });
    });
  });
  return out;
}
/**
 * 卡内五维与 autoLorebook 条目正文是否已经漂移（0.29.5，Issue #7 的兜底那一半）。
 *
 * 为什么需要：`extensions.cc_world`（工坊五维面板的唯一数据源）与 autoLorebook 生成的条目正文是
 * **两份逐字重复**的数据。`cc_patch_world` 会重建条目、`cc_update_lorebook_entry` 只改条目 ——
 * 只要有一条路径没写回去，界面就会显示旧内容（「改了没生效」，用户会反复改、反复改不动）。
 * 0.29.5 给 `cc_update_lorebook_entry` 加了回写（治本），本函数是**兜底探针**：任何将来的路径
 * 再次造成漂移，lint / validate 都会把它报出来，而不是静默。
 *
 * 只报**内容**不一致（去掉开头装饰器行后折叠空白比对）；条目缺失、多出维度都不在这里报 ——
 * 那些属于「条目没生成」，由 autoLorebook / 体检的其他口径负责。
 *
 * 0.31.0 起只剩**存量卡**会命中：保存自愈之后，`cc_world` 里只保留「没有承载条目」的维度，
 * 新卡不存在两份可比。所以这里刻意**直接比两份原文**（不能改成比派生值 —— 派生值就来自条目，
 * 那样等于自证无漂移）。发现不一致时也**不要自动删除**任何一份：用户卡里已经分叉，
 * 删哪一份都是猜。
 * 返回的 issue **不带 level**：lint 用 `warn`、validate 侧一律降到 `warning`，等级由调用方定。
 */
function auditWorldEntryDrift(card){
  const d = (card && card.data) || {};
  const w = (d.extensions && d.extensions.cc_world && typeof d.extensions.cc_world === "object") ? d.extensions.cc_world : {};
  const entries = (d.character_book && Array.isArray(d.character_book.entries)) ? d.character_book.entries : [];
  const issues = [];
  WORLD_DIMS.forEach(dim => {
    const want = squeezeText(w[dim]);
    if(!want) return;
    const e = entries.find(x => x && x.enabled !== false && x.extensions && x.extensions.cc_world_ref === dim);
    if(!e) return;
    const got = squeezeText(stripDecorators(e.content));
    if(got === want) return;
    issues.push({
      code: "world-entry-drift", dim: dim,
      message: "五维「" + WORLD_DIM_LABELS[dim] + "」与自动条目「" + String(e.name || "") + "」的正文不一致"
        + "（五维 " + want.length + " 字 / 条目 " + got.length + " 字）：工坊五维面板显示的是五维那一份，"
        + "对话时插入的是条目那一份 —— 用 cc_patch_world 重写该维度，或用 cc_update_lorebook_entry 改条目（会自动回写五维）",
      entries: [String(e.name || "")],
    });
  });
  return { issues, drifted: issues.length };
}

/**
 * 跨成员卡找「同一份设定」+「卡内条目与共享书逐字重复」（纯函数，0.9.0 起就有，0.10.0 搬到这里共用）。
 *
 * `candidates`：内容签名相同、出现在 **≥2 张卡**里的条目（动作 = 提升到共享书）。
 * `bookDupes`  ：卡内条目与共享书**逐字相符**（动作 = 只清理卡内副本，不必再搬进书）。
 * 只报候选、不下结论 —— 同内容不同名、同名不同内容都如实标注（nameMismatch / keysMismatch）。
 * ⚠️ 签名（contentKeyOf）只用来**筛**，判等一律再逐字比对内容 —— 哈希碰撞绝不能变成搬错数据。
 */
function scanSharedEntries(cards, bookEntries){
  const list = Array.isArray(cards) ? cards : [];
  const seen = new Map();
  list.forEach(c => {
    (Array.isArray(c.entries) ? c.entries : []).forEach(e => {
      if(!String((e && e.content) || "").trim()) return;
      const sig = contentKeyOf(e);
      if(!seen.has(sig)) seen.set(sig, { signature: sig, content: String(e.content), name: String(e.name || ""), keys: (e.keys || []).map(String), constant: e.constant === true, chars: String(e.content).length, cards: [], cardNames: [], nameMismatch: false, keysMismatch: false });
      const g = seen.get(sig);
      if(g.cards.indexOf(c.id) < 0){ g.cards.push(c.id); g.cardNames.push(c.name); }
      if(String(e.name || "") !== g.name) g.nameMismatch = true;
      if(JSON.stringify((e.keys || []).map(String)) !== JSON.stringify(g.keys)) g.keysMismatch = true;
    });
  });
  const candidates = [...seen.values()].filter(g => g.cards.length >= 2)
    .sort((a, b) => b.cards.length - a.cards.length || b.chars - a.chars)
    .map(g => Object.assign({}, g, { preview: g.content.slice(0, 80).replace(/\s+/g, " "), savedChars: g.chars * (g.cards.length - 1) }));
  // 第二轮报告 P1：还有一类重复是「卡 ↔ 共享书」—— `cc_apply_shared_book` 回填进卡里的副本。
  // 它和「卡间重复」的**动作不同**：书里已经有了，只需把卡里那份删掉，不必再往书里搬。
  // 判据同样是**逐字相符**（签名只用来筛候选）；回填过的、手工抄进卡的都算。
  const bookDupes = [];
  (Array.isArray(bookEntries) ? bookEntries : []).forEach(be => {
    const content = String((be && be.content) == null ? "" : be.content);
    const g = content.trim() ? seen.get(contentKeyOf(be)) : null;
    if(!g || g.content !== content) return;
    bookDupes.push({ kind: "card-vs-book", signature: g.signature, name: String((be && be.name) || g.name || ""),
      content, keys: (be.keys || []).map(String), chars: content.length,
      cards: g.cards.slice(), cardNames: g.cardNames.slice(),
      preview: content.slice(0, 80).replace(/\s+/g, " "), savedChars: content.length * g.cards.length });
  });
  const totalEntries = list.reduce((n, c) => n + (Array.isArray(c.entries) ? c.entries.length : 0), 0);
  return { candidates, bookDupes, stats: { cards: list.length, totalEntries,
    duplicatedEntries: candidates.reduce((n, g) => n + g.cards.length, 0),
    savedChars: candidates.reduce((n, g) => n + g.savedChars, 0),
    bookDuplicatedEntries: bookDupes.reduce((n, g) => n + g.cards.length, 0),
    bookDupeCount: bookDupes.length,
    bookSavedChars: bookDupes.reduce((n, g) => n + g.savedChars, 0) } };
}

/**
 * 卡组检查注册表 —— **卡组的下一个新功能就是往这里加一项**（0.10.0 的验收标准）。
 *
 * 为什么做成注册表而不是再多一个工具：0.8/0.9 两轮里，「卡组体检」的能力是长在 checkGroup 里的一个
 * if 序列，而「共享书质量」长在 cc_get_shared_book 里、重复检测又长在 scanSharedEntries 里 ——
 * 三个地方各报各的，用户看到的是三份格式相近、口径不同的清单（issue 的 code / level / refs 各一套）。
 * 现在一份清单、一套 issue 形状、一个 byCheck 计数；加一项检查 = 加一个 code + 一段 run 逻辑，
 * 不需要动任何既有工具的口径（`tests/group-layer-guard.test.mjs` 会钉住这一点）。
 *
 * 每个 code 只归属一个类别 —— 否则 byCheck 会出现「同一个 code 算两次」的糊涂账。
 */
const GROUP_CHECKS = [
  { id: "structure",    title: "图谱结构",       codes: ["dangling-edge", "orphan-node", "duplicate-name", "type-unknown"] },
  { id: "relations",    title: "卡内关系段",     codes: ["unrendered", "stale-render"] },
  { id: "budget",       title: "群聊固定开销",   codes: ["constant-budget"] },
  { id: "lore-quality", title: "共享书条目质量", codes: ["no-keys", "dim-only-keys", "key-not-in-content", "duplicate-keys"] },
  { id: "cross-card",   title: "跨卡一致性",     codes: ["cross-card-duplicate-keys", "book-duplicate-in-card", "world-drift", "card-auto-only"] },
];

/**
 * 跑一组检查（纯函数）。入参：
 *   { group（已 normalize）, members: [cardId], cards: [{id,name,description,constantTokens,tokenBudget}],
 *     sharedEntries, metrics（可选：groupMetrics 的结果，预算类检查的数字来源）, opts: { checks: [类别 id] } }
 * 出参：{ issues, errorCount, stats, byCheck, ran }
 *
 * `issues[].refs` 的语义与 0.8/0.9 完全一致（节点 id / 边 id / 卡 id），新增 `check` 字段标明类别。
 * **不传 metrics 时退化为自己求和** —— 这样老的 `checkGroup(group, members, cards, sharedEntries)`
 * 调用点（含既有测试）行为逐字不变。
 */
function runGroupChecks(input){
  const opt = input || {};
  const g = opt.group || {};
  const nodes = Array.isArray(g.nodes) ? g.nodes : [];
  const edges = Array.isArray(g.edges) ? g.edges : [];
  const rev = Number(g.rev) || 0;
  const cards = Array.isArray(opt.cards) ? opt.cards : [];
  const members = Array.isArray(opt.members) ? opt.members : [];
  const sharedEntries = Array.isArray(opt.sharedEntries) ? opt.sharedEntries : [];
  const metrics = opt.metrics || null;
  // scope（groupScope 的结果）：跨卡一致性检查要成员卡的**条目与五维** —— cards 摘要是给关系类检查用的，
  // 里面没有条目。没传 scope 时 cross-card 整类自动跳过（老的 checkGroup 调用点就是这个情形）。
  const scope = opt.scope || null;
  const want = (opt.opts && Array.isArray(opt.opts.checks) && opt.opts.checks.length)
    ? opt.opts.checks.map(String) : GROUP_CHECKS.map(c => c.id);
  const on = (id) => want.indexOf(id) >= 0;
  const issues = [];
  const add = (check, level, code, message, refs) => issues.push({ check: check, level: level, code: code, message: message, refs: refs || [] });

  const nodeIds = new Set(nodes.map(n => n.id));
  const byId = new Map(cards.map(c => [c.id, c]));
  const memberCards = members.map(m => byId.get(m)).filter(Boolean);

  // —— 图谱结构（0.8.0 起就在报的四类）——
  if(on("structure")){
    const dangling = edges.filter(e => !nodeIds.has(e.from) || !nodeIds.has(e.to));
    if(dangling.length) add("structure", "error", "dangling-edge", dangling.length + " 条关系的端点节点已不存在（数据可能被外部改坏）", dangling.map(e => e.id));
    const orphans = nodes.filter(n => n.kind === "card" && n.cardId && !byId.has(n.cardId));
    if(orphans.length) add("structure", "warn", "orphan-node", orphans.length + " 个节点指向的卡已不在库里：" + orphans.map(n => n.name).join("、"), orphans.map(n => n.id));
    const seen = new Map();
    nodes.forEach(n => [n.name].concat(n.aliases || []).forEach(x => {
      const k = String(x || "").toLowerCase();
      if(!k) return;
      if(!seen.has(k)) seen.set(k, []);
      if(seen.get(k).indexOf(n.id) < 0) seen.get(k).push(n.id);
    }));
    const dup = [...seen.entries()].filter(p => p[1].length > 1);
    if(dup.length) add("structure", "error", "duplicate-name", dup.length + " 组名字/别名落在多个节点上（渲染会指向同一个人）：" + dup.map(p => p[0]).join("、"), []);
    const unknown = edges.filter(e => REL_TYPES.indexOf(e.type) < 0);
    if(unknown.length) add("structure", "warn", "type-unknown", unknown.length + " 条关系用了未知类型", unknown.map(e => e.id));
  }

  // —— 卡内【关系】段（渲染过没有 / 是否落后于图谱 rev）——
  if(on("relations")){
    const unrendered = [], stale = [];
    memberCards.forEach(c => {
      const desc = String(c.description || "");
      const i = desc.indexOf(REL_BEGIN), j = desc.indexOf(REL_END);
      if(i < 0 || j < 0){ unrendered.push(c.id); return; }
      const m = /cc-relations:begin rev=(\d+)/.exec(desc.slice(i, j));
      if(!m || Number(m[1]) !== rev) stale.push(c.id);
    });
    if(unrendered.length) add("relations", "warn", "unrendered", unrendered.length + " 张成员卡的 description 里还没有【关系】段（关系目前只存在于图谱里，导出的卡看不到）", unrendered);
    if(stale.length) add("relations", "warn", "stale-render", stale.length + " 张成员卡的【关系】段落后于图谱（标记里的 rev 与当前 rev 不一致），建议重新渲染", stale);
  }

  // —— 群聊每轮固定开销（成员卡 constant + 共享书 constant vs 最小预算）——
  // 数字优先取 metrics.derived.groupConstant（卡组层那唯一一份口径）；没传就按老算法自己求和。
  const gc = (metrics && metrics.derived && metrics.derived.groupConstant) ? metrics.derived.groupConstant : null;
  const cardConst = gc ? gc.card : memberCards.reduce((n, c) => n + (Number(c.constantTokens) || 0), 0);
  const sharedConst = gc ? gc.shared : sharedEntries
    .filter(e => e && e.enabled !== false && e.constant)
    .reduce((n, e) => n + estimateTokens(e && e.content), 0);
  const constTokens = cardConst + sharedConst;
  const minBudget = gc ? gc.minBudget
    : (memberCards.length ? memberCards.reduce((n, c) => Math.min(n, Number(c.tokenBudget) || 2400), Infinity) : 2400);
  if(on("budget") && (memberCards.length > 1 || sharedConst > 0) && constTokens > minBudget * 0.8){
    add("budget", "warn", "constant-budget", "群聊每轮固定开销偏高：成员卡常驻 " + cardConst
      + (sharedConst ? " + 共享书常驻 " + sharedConst : "") + " = 合计约 " + constTokens
      + " token（已达最小预算 " + minBudget + " 的 " + Math.round(constTokens / minBudget * 100) + "%）");
  }

  // —— 共享书**自身**的条目质量（多卡共用 → 坏 key 的代价 ×成员数）——
  if(on("lore-quality") && sharedEntries.length){
    auditLoreEntries([{ source: "book", entries: sharedEntries }]).issues
      .forEach(i => issues.push({ check: "lore-quality", level: i.level, code: i.code, message: i.message, refs: [], contentKeys: i.contentKeys, source: i.source }));
  }

  // —— 跨卡一致性（0.10.0 新增的类别；用户的第 5 个卡组功能就落在这里）——
  // 单卡体检永远看不到这些问题：它们在「卡与卡之间」，而共享书既是成员又是被比较的对象。
  if(on("cross-card") && scope){
    const mems = (Array.isArray(scope.members) ? scope.members : []).map(m => ({
      id: String((m && m.id) || ""),
      name: String((m && m.name) || ""),
      entries: (m && Array.isArray(m.entries)) ? m.entries : [],
      world: (m && m.world && typeof m.world === "object") ? m.world : {},
    }));

    // ① 跨卡触发词冲突（含共享书）：全组并查集，同一个词被多条共用 → 一句话同时带出它们
    // ⚠️ 只报**涉及 ≥2 个来源**的（卡↔卡 / 卡↔书）：同一张卡内部两条条目撞词是单卡世界书的自检
    // （cc_lint_lorebook 的 duplicate-keys 已经在报），放在这里报会变成对同一个问题喊两次。
    const dupKeys = duplicateKeyGroups(
      mems.map(m => ({ kind: "card", id: m.id, name: m.name, entries: m.entries }))
        .concat([{ kind: "book", id: "", entries: sharedEntries }]))
      .filter(d => {
        const srcs = [];
        d.hits.forEach(h => { const tag = h.kind + ":" + h.id; if(srcs.indexOf(tag) < 0) srcs.push(tag); });
        return srcs.length > 1;
      });
    if(dupKeys.length){
      const who = [];
      dupKeys.forEach(d => d.hits.forEach(h => {
        const tag = (h.kind === "book") ? "共享书" : (h.cardName || h.id);
        if(tag && who.indexOf(tag) < 0) who.push(tag);
      }));
      const keys = dupKeys.map(d => String(d.key));
      add("cross-card", "warn", "cross-card-duplicate-keys",
        keys.length + " 个触发词被多张卡/共享书共用（群聊时一句话会同时把它们带进上下文）："
          + keys.slice(0, 8).join("、") + (keys.length > 8 ? " 等" : "")
          + "（涉及：" + who.slice(0, 6).join("、") + "）", keys.slice(0, 8));
    }

    // ② 卡内条目与共享书**逐字重复**：书里已经有了，卡里那几份是纯浪费（还可能双重插入）
    if(sharedEntries.length && mems.length){
      const scan = scanSharedEntries(mems.map(m => ({ id: m.id, name: m.name, entries: m.entries })), sharedEntries);
      if(scan.bookDupes.length){
        const cardsHit = [];
        scan.bookDupes.forEach(d => d.cards.forEach(cid => { if(cardsHit.indexOf(cid) < 0) cardsHit.push(cid); }));
        add("cross-card", "warn", "book-duplicate-in-card",
          scan.bookDupes.length + " 条条目在卡内与共享书逐字重复（共 " + scan.stats.bookDuplicatedEntries
            + " 份副本、约 " + scan.stats.bookSavedChars + " 字符）：共享书里已经有了，用 cc_promote_shared_entries 清掉卡里那几份即可（不会再往书里加）",
          cardsHit);
      }
    }

    // ③ 组内五维漂移：同一维度在两三张卡里写成不同设定 —— 群聊时同一件事会有两套说法
    const drift = worldDriftOf(mems);
    if(drift.length){
      const totalCards = drift.reduce((n, d) => n + d.cards.length, 0);
      add("cross-card", "warn", "world-drift",
        "世界观有 " + drift.length + " 个维度在成员卡之间不一致：" + drift.map(d => WORLD_DIM_LABELS[d.dim] || d.dim).join("、")
          + "（涉及 " + totalCards + " 张卡）—— 建议把该维度的共同设定提升进共享书，各卡只留自己独有的部分",
        drift.map(d => String(d.dim)));
    }

    // ④ 成员卡的世界书全是 autoLorebook 生成的条目：在组里等于「这张卡没有自己的设定」
    const autoOnly = mems.filter(m => {
      const live = m.entries.filter(e => e && e.enabled !== false);
      return live.length > 0 && live.every(e => isAutoEntry(e));
    });
    if(autoOnly.length){
      add("cross-card", "warn", "card-auto-only",
        autoOnly.length + " 张成员卡的世界书全是 autoLorebook 生成的条目（没有共创内容）："
          + autoOnly.map(m => m.name || m.id).join("、")
          + " —— 这些卡在组里等于没有自己的设定，补 cc_add_lorebook_entries 或把共有内容并进共享书",
        autoOnly.map(m => m.id));
    }
  }

  const byCheck = {};
  GROUP_CHECKS.forEach(c => { byCheck[c.id] = issues.filter(i => i.check === c.id).length; });
  return {
    issues: issues,
    errorCount: issues.filter(i => i.level === "error").length,
    stats: { nodes: nodes.length, edges: edges.length, members: memberCards.length,
      constantTokens: { card: cardConst, shared: sharedConst, total: constTokens }, minBudget: minBudget },
    byCheck: byCheck,
    ran: want,
  };
}

export { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END, WORLD_DIMS, WORLD_DIM_LABELS, AUTO_NAMES,
  isAutoEntry, looksLikeLegacyAuto, estimateTokens, lorebookTokens, contentKeyOf, stripDecorators,
  // 五维单一存储（0.30.0）：读派生 / 写落点 / 装饰器互逆 —— 两半与客户端共同的口径
  leadingDecorators, worldEntryOf, worldOfData, setWorldDim,
  // 保存自愈（0.31.0）：两份一致就把 cc_world 里那一维摘掉，不一致不动
  pruneWorldMirror,
  // 条目 id 唯一化（0.30.1）：两半与宿主端点共用，别再手写 Date.now()+random(...)
  newEntryId,
  assembleScope, seg, groupMetrics, lorebookMetrics, metricsBrief, worstCaseTrigger, auditLoreEntries,
  auditWorldEntryDrift, duplicateKeyGroups, worldDriftOf,
  scanSharedEntries, GROUP_CHECKS, runGroupChecks, auditGenericKeys };
