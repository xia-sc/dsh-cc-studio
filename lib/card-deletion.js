/**
 * 删卡级联的唯一编排（0.42.3，删卡/草稿生命周期收口）。
 *
 * 为什么要有这个文件（一次删卡曾同时改工具 / 宿主 / 客户端三层，仍反复漏清草稿）：
 * 删一张库卡不是「删一个文件」，而是一串必须一起发生的副作用：
 *   1. 删角色库文件（不存在 → 抛错，后续一步都不做）；
 *   2. 让库卡内容指纹缓存失效；
 *   3. 若删的正是当前草稿的来源卡（origin sidecar.libraryId === id）：清空当前草稿并落盘、
 *      解除 origin、释放草稿锁、复位 isNew；
 *   4. 把各分组里指向它的节点降级为 orphan（**保留节点与边** —— 那是用户建的资产）；
 *   5. 重新统计库里剩余条数，返回**唯一权威结果**给调用方。
 *
 * 工具半（lib/tools/library.js）和宿主半（lib/host/dispatch.js）都调用这里的
 * `deleteCardCascade`，不再各自决定「清不清草稿」。两半的 IO/内存实现仍各自持有一份
 * （宿主半与工具半的 runtime 刻意同构），但只是通过 ports 提供动作，**策略不再有第二份**。
 * 客户端也不再根据本地 `currentLibraryId` 猜要不要清草稿：它只消费宿主返回的
 * `draftCleared` 与草稿快照。
 *
 * ports 契约（全部由调用方提供，缺可选依赖时代码仍可运行但会少能力）：
 *   · readOrigin(sessionKey)             → { libraryId, name, ... } | null（删之前读）
 *   · deleteEntry(id)                    → Promise<void>；删不到 / IO 失败必须抛
 *   · invalidateFingerprint?(id)         → 同步 / 异步，失败不阻断删卡
 *   · clearDraftForDeletedOrigin(sessionKey) → 返回 true 表示已清空并落盘
 *   · orphanCardNodes?(id, cardName)     → Promise<string[]> 受影响的分组 id
 *   · listEntries()                      → Promise<Array> 剩余库条目
 *   · draftSnapshot?(sessionKey)         → Promise<{draft, draftStatus, originId, originFingerprint}>
 *                                           （宿主回给客户端的权威草稿快照；工具半不需要）
 *
 * 纯编排 / 无 IO。新增删除副作用一律加在这里 + ports，别再一次散回三个入口。
 */

/**
 * @param {object} ports 见文件头契约
 * @param {{ sessionKey: string, id: string }} input
 * @returns {Promise<object>}
 */
async function deleteCardCascade(ports, input){
  const p = ports || {};
  const req = input || {};
  const id = String(req.id == null ? "" : req.id);
  const sessionKey = String(req.sessionKey == null ? "" : req.sessionKey);

  // 1. origin 必须在删除前读（它决定「删的是不是当前草稿的来源卡」）。
  const origin = (typeof p.readOrigin === "function") ? p.readOrigin(sessionKey) : null;
  const wasOrigin = !!(origin && String(origin.libraryId || "") === id);

  // 2. 先删库卡：删除失败（不存在 / IO 错误）整条级联中止，草稿与分组一律不碰。
  await p.deleteEntry(id);

  // 3. 库卡已删。其后都是「删后连带」：能做的都做，结果如实回报。
  if(typeof p.invalidateFingerprint === "function"){
    try{ p.invalidateFingerprint(id); }catch{}
  }
  let draftCleared = false;
  if(wasOrigin){
    // 删的是当前草稿的来源卡 = 用户已确认放弃它：清空草稿、清 origin、释放锁。与工坊语义一致。
    draftCleared = !!(await p.clearDraftForDeletedOrigin(sessionKey));
  }
  let groupsTouched = [];
  if(typeof p.orphanCardNodes === "function"){
    // 只有「删的就是草稿来源卡」时 origin.name 才是被删卡的名字；删无关卡时用空串让节点保留自己的名字。
    groupsTouched = (await p.orphanCardNodes(id, (wasOrigin && origin && origin.name) || "")) || [];
  }
  const entries = await p.listEntries();
  const remaining = Array.isArray(entries) ? entries.length : 0;

  // 4. 唯一权威结果（两半同形）。`draftDetached` 保留给旧调用方：它等价于删除前是来源卡。
  const out = {
    id: id,
    remaining: remaining,
    originCleared: wasOrigin,
    draftCleared: !!draftCleared,
    draftDetached: wasOrigin,
    groupsTouched: Array.isArray(groupsTouched) ? groupsTouched : [],
  };

  // 5. 宿主可选带回「删除后的权威草稿快照」：客户端直接应用，不再本地猜清不清 / 再发一轮写。
  if(typeof p.draftSnapshot === "function"){
    const snap = await p.draftSnapshot(sessionKey);
    if(snap && typeof snap === "object"){
      if(snap.draft !== undefined) out.draft = snap.draft;
      if(snap.draftStatus !== undefined) out.draftStatus = snap.draftStatus;
      if(snap.originId !== undefined) out.originId = snap.originId;
      if(snap.originFingerprint !== undefined) out.originFingerprint = snap.originFingerprint;
    }
  }
  return out;
}

export { deleteCardCascade };
