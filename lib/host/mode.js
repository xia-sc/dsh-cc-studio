/**
 * 宿主半的「CC 模式」探测（0.36.0 第 3 批，MODULARIZATION M1 从 lib/index.js 搬出）。
 *
 * 判断当前会话是不是由「CC 模式」预设驱动。两种来源，顺序不可换：
 *   ① 显式 sessionId —— 客户端拿得到会话 id 时优先用它（切会话后不会沿用上一个结论）；
 *   ② currentInitiator —— 没有显式 id 时退到「当前发起者」，只作为兜底。
 *
 * 为什么单独成文件：端点表（`host/dispatch.js`）要它，而它又只依赖 `ctx.get` ——
 * 留在入口会让端点表反向 import 入口（循环）。
 *
 * 拿不到 agents / agentPresets 时**返回 false 而不是抛错**：这两个是可选服务，
 * 缺了只意味着「不是 CC 模式」，不该让整个 `cc_isCcMode` 端点失败。
 */

function isCcPreset(ctx, sessionId){
    if(sessionId){
    try{
      const agents = ctx.get("agents");
      const presets = ctx.get("agentPresets");
      if(agents && presets){
        const ag = agents.get(sessionId);
        if(ag){
          const pid = presets.composedPreset(ag.ctx);
          if(pid) return pid === "cc";
        }
      }
    }catch{}
  }
  try{
    const agents2 = ctx.get("agents");
    const presets2 = ctx.get("agentPresets");
    if(agents2 && presets2){
      const ag2 = agents2.currentInitiator && agents2.currentInitiator();
      if(ag2){
        const pid2 = presets2.composedPreset(ag2.ctx);
        if(pid2) return pid2 === "cc";
      }
    }
  }catch{}
  return false;
}

export { isCcPreset };
