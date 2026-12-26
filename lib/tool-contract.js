/**
 * 工具返回信封（0.34.0 从 lib/agent.js 拆出）。
 *
 * 33 个 cc_* 工具统一用它声明 output schema：`out(schema)` 同时给出 schema 与 render
 * （把结果序列化成一段 text）。改这里会一次影响所有工具，所以单独成一个文件提醒这一点。
 */

function out(schema){ return { schema, render: (args, result) => [{ type:"text", text: JSON.stringify(result, null, 2) }] }; }

// —— 强制工作流状态计算（0.5.0 重写）——
// 两处结构性修正，都来自 LLM 侧实测反馈：
//   ① **每一项都是三态**（missing / partial / ok），不再有 `characterOk` 与 `characterPartial` 同时为 true
//      的自相矛盾组合（模型无法据此决策，只能忽略）；
//   ② **lore 的「完成」要求至少 1 条非自动条目**：否则 autoLorebook 一次生成 5 条就顶替了第 4 步的共创，
//      而 `cc_add_lorebook_entries` 的契约写着「必调」—— 两条相反指令同时下发正是实测到的卡壳点。
//   ③ 0.43.0（Issue #25）拆开「结构」与「共创」：state.lore / structuralReady 只看合计≥5 条（与 validate 硬门槛同口径），
//      共创降为 coCreationPending 提示、不再阻塞；准确缺项在 workflow.loreGaps（含 constant / @@decorator / 泛词 keys / 预算）。
//      自动条目 + 用户确认过的 loreKeys 即可直接校验，不再逼模型为凑「共创条数」编造手动条目。

export { out };
