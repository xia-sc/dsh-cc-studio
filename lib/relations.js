/**
 * 关系图谱域（0.36.0，MODULARIZATION M3 从 lib/agent-store.js / lib/group-layer.js 收口）。
 *
 * 这里放**「卡内关系」这件事的全部纯函数**：类型枚举与中文标签、写进 description 的标记、
 * 出边口径、渲染、拼接回去。以前它们散在两处 —— 常量在 `lib/group-layer.js`，逻辑在
 * `lib/agent-store.js`，改一个标签要同时记得两边都在同一域里。
 *
 * 三条边界：
 * - **纯函数、零 IO**：不读盘、不碰 ctx；两半（宿主 / 预设）与工具都可以 import。
 * - **不是卡组体检**：`runGroupChecks()` 里的 `relations` 一类仍留在 `lib/group-layer.js`，
 *   它只是调这里的能力。别把体检项搬回来。
 * - **浏览器半不 import 本文件**：`lib/client.js` 是手写 bundle，只能 require react；它有
 *   自己的同构副本（见 AGENTS §2「客户端是手写 bundle 不能 import」）。
 */

/** 关系类型枚举（顺序即渲染排序：家族 → 敌对）。 */
const REL_TYPES = ["family","romance","mentor","friend","colleague","rival","enemy","debt","superior","other"];
const REL_TYPE_LABELS = { family:"亲属", romance:"恋慕", mentor:"师徒", friend:"挚友", colleague:"同门", rival:"竞争", enemy:"敌对", debt:"恩义", superior:"上下级", other:"其他" };
/** 写进卡 description 的【关系】段标记（`spliceRelations` 靠它幂等替换）。 */
const REL_BEGIN = "<!-- cc-relations:begin";
const REL_END = "<!-- cc-relations:end -->";

function relTypeOf(t){ const s = String(t == null ? "" : t); return REL_TYPES.indexOf(s) >= 0 ? s : "other"; }
function relLabel(edge){ return (edge && edge.label && String(edge.label).trim()) ? String(edge.label).trim() : (REL_TYPE_LABELS[(edge && edge.type) || "other"] || "其他"); }
function nameOfNode(nodes, id){ const n = (Array.isArray(nodes) ? nodes : []).find(x => x.id === id); return n ? (n.name || "未命名") : "（未知）"; }

/**
 * 节点名/别名的组内去重判定（`validateGroupOp` 的 addNode / updateNode 用它）。
 * 大小写不敏感、别名互相命中算重复；`exceptId` 是「改自己」时排除自己。
 */
function dupNodeName(g, name, aliases, exceptId){
  const wanted = [String(name || "").trim()].concat(Array.isArray(aliases) ? aliases.map(s => String(s).trim()) : [])
    .filter(Boolean).map(s => s.toLowerCase());
  if(!wanted.length) return false;
  return g.nodes.some(n => {
    if(exceptId && n.id === exceptId) return false;
    const have = [n.name].concat(Array.isArray(n.aliases) ? n.aliases : []).filter(Boolean).map(s => String(s).toLowerCase());
    return have.some(x => wanted.indexOf(x) >= 0);
  });
}

/**
 * 出边口径（渲染与 outgoing 计数**共用这一处**，避免「预览说 N 条、实际写出 M 条」）。
 * mutual（对等）边是双向的：不管它从哪一端写的，两端都该看到它 —— 所以「指向我的 mutual 边」
 * 也算我的出边。⚠️ 曾经 outgoing 只认 `from === myNodeId`，而 incoming 又显式排除 mutual，
 * 于是 mutual 边**两头都不落**、渲染时被静默丢弃（做的「对等关系」在导出的卡里彻底消失）。
 */
function outgoingEdgesOf(myNodeId, edges){
  return (Array.isArray(edges) ? edges : []).filter(e => e.from === myNodeId || (e.direction === "mutual" && e.to === myNodeId));
}
/**
 * 生成【关系】段（纯函数）。默认只写出边（我 → 他）—— 卡片是以「我」为视角的；
 * includeIncoming 时追加一节「他们眼中的我」（扮演时知道对方怎么看我，是剧情张力来源，默认关）。
 */
function renderRelationsSection(myNodeId, nodes, edges, opts){
  const o = opts || {};
  const byId = new Map((Array.isArray(nodes) ? nodes : []).map(n => [n.id, n]));
  const nameOf = (id) => { const n = byId.get(id); return n ? (n.name || "未命名") : "（未知）"; };
  const all = (Array.isArray(edges) ? edges : []).filter(e => byId.has(e.from) && byId.has(e.to));
  const outgoing = outgoingEdgesOf(myNodeId, all);
  // incoming 仍排除 mutual：同一条对等关系不必在两节各说一遍（出边那节已带「，互向」标记）
  const incoming = all.filter(e => e.to === myNodeId && e.direction !== "mutual");
  const otherOf = (e) => (e.from === myNodeId ? e.to : e.from);   // mutual 边可能是反向写着的，对方在 from 端
  const order = (t) => { const i = REL_TYPES.indexOf(t); return i < 0 ? REL_TYPES.length : i; };
  const fmt = (e, otherId) => "- " + nameOf(otherId) + "（" + relLabel(e) + "｜" + e.strength + "/5" + (e.direction === "mutual" ? "，互向" : "") + "）" + (e.note ? "：" + e.note : "");
  const byTypeThenStrength = (other) => (a, b) => (order(a.type) - order(b.type)) || (b.strength - a.strength) || nameOf(other(a)).localeCompare(nameOf(other(b)));
  const lines = ["【关系】"];
  if(!outgoing.length) lines.push("- （暂无）");
  else outgoing.slice().sort(byTypeThenStrength(otherOf)).forEach(e => lines.push(fmt(e, otherOf(e))));
  if(o.includeIncoming && incoming.length){
    lines.push("", "【他们眼中的我】");
    incoming.slice().sort(byTypeThenStrength(e => e.from)).forEach(e => lines.push(fmt(e, e.from)));
  }
  return lines.join("\n");
}
/** 幂等替换 description 里的【关系】段：有标记就换掉，没有就追加；`section` 为空则整段摘掉。 */
function spliceRelations(description, section, meta){
  const desc = String(description || "");
  const i = desc.indexOf(REL_BEGIN), j = desc.indexOf(REL_END);
  const block = section ? (REL_BEGIN + (meta ? " " + meta : "") + " -->\n" + section + "\n" + REL_END) : "";
  if(i >= 0 && j > i){
    const before = desc.slice(0, i).replace(/\s*$/, "");
    const after = desc.slice(j + REL_END.length);
    const head = block ? (before + (before ? "\n\n" : "") + block) : before;
    return (head + after).replace(/\n{3,}/g, "\n\n").trim();
  }
  if(!block) return desc;
  const head = desc.replace(/\s*$/, "");
  return (head + (head ? "\n\n" : "") + block).trim();
}

/**
 * 卡被删除后，把组内指向它的节点降级为 orphan（0.42.3 从宿主 store-ops 收口）。
 * **不删边** —— 关系是用户手工建的资产；节点保留名字，cardId 置空并记 orphanOf。
 * 返回是否命中；命中时调用方负责 writeGroup。宿主半与工具半共用这一份，避免只有界面删卡
 * 才降级节点、工具删卡留下 dangling-edge。
 */
function orphanCardNodesOf(group, cardId, cardName){
  const want = String(cardId == null ? "" : cardId);
  if(!want) return false;
  const nodes = (group && Array.isArray(group.nodes)) ? group.nodes : [];
  let hit = false;
  nodes.forEach(n => {
    if(n && n.kind === "card" && String(n.cardId == null ? "" : n.cardId) === want){
      n.cardId = null;
      n.orphanOf = String(cardName || n.name || "").slice(0, 60);
      hit = true;
    }
  });
  return hit;
}

export { REL_TYPES, REL_TYPE_LABELS, REL_BEGIN, REL_END,
  relTypeOf, relLabel, nameOfNode, dupNodeName, outgoingEdgesOf, renderRelationsSection, spliceRelations,
  orphanCardNodesOf };
