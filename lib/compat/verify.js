/**
 * 导入 SillyTavern 之后的**回读核对**（0.35.0）—— 纯函数、零 IO。
 *
 * 为什么要有它：`cc_stImport` 以前只能回答「导入成功」，而 0.16–0.19 的全部工作都押在三处注入
 * （`system_prompt` 时间规则 / `post_history_instructions` 自检 / `extensions.depth_prompt` 铁律）
 * 与世界书绑定（`extensions.world`）上。回读把「我们写进去了」变成「ST 里确实有」。
 *
 * 判据全部来自 ST 1.19 源码（`src/endpoints/characters.js` 的 `readFromV2` / `importFromPng`），
 * 三个必须绕开的坑写在这里：
 *   ① **卡名会被 sanitize**：`importFromPng` 里 `jsonData.data.name = sanitize(...)`，落盘文件名
 *      也来自 sanitize 后的名字 —— 含 `: * ?` 之类的卡名，读回的 `data.name` 与我们写进去的不同。
 *      这是 ST 的正常行为，**只给 warning**，但必须告诉用户「ST 里的文件名和你填的名字不一样」。
 *   ② `/api/worldinfo/get` 找不到书时**不报错**：返回 `{ entries: {} }`、HTTP 仍是 200。
 *      所以判「有没有书」只能看 entries 的条数，不能看状态码。
 *   ③ `processCharacter` 读坏卡时**也回 200**：给的是 `{ date_added:0, date_last_chat:0, chat_size:0 }`，
 *      没有 `data`。核对前先确认拿到 `data`，否则会把「读失败」误判成「字段全丢」。
 *
 * 核对范围（与 ROADMAP §1 的拍板一致）：三处注入 + 卡内世界书条数 + 世界书绑定 + ST 里那本书的条数。
 * **不逐条比世界书正文** —— 书可能很大，而且正文进 ST 时本来就会经过 `convertCharacterInfo` 重排。
 *
 * 不一致时**只报告、不自动重导**：ST 里那张卡可能已经被用户改过，重导会把他的修改冲掉。
 */

/** 只去首尾空白：ST 原样保存我们的 JSON，内部换行不该被折叠（逐字比对更严格）。 */
function trimText(v){
  return String(v == null ? "" : v).replace(/^\s+/, "").replace(/\s+$/, "");
}

/**
 * 从 `/api/characters/get` 的返回里取 `data`。
 *
 * **优先 `json_data`**（PNG 里的原始 JSON 文本），它比 `readFromV2` 之后的 `data` 更接近我们写进去的东西；
 * 解析失败或结构不符时退回 `card.data`。两个都没有 → `null`（对应坑 ③：读坏卡时该字段不存在）。
 */
export function stCardData(card){
  const raw = card && card.json_data;
  if(typeof raw === "string" && raw.trim()){
    try{
      const obj = JSON.parse(raw);
      if(obj && obj.data && typeof obj.data === "object") return obj.data;
    }catch{}
  }
  return (card && card.data && typeof card.data === "object") ? card.data : null;
}

/**
 * `/api/worldinfo/get` 的返回 → 条目数。
 * `entries` 在 ST 里是**对象**（`{ "0": {...} }`），找不到书时是 `{}`（坑 ②）。
 */
export function stWorldEntryCount(worldFile){
  const e = (worldFile && typeof worldFile === "object") ? worldFile.entries : null;
  if(!e) return 0;
  if(Array.isArray(e)) return e.length;
  if(typeof e === "object") return Object.keys(e).length;
  return 0;
}

/**
 * 逐项核对一次导入。
 *
 * @param {object} input
 * @param {object} input.card   `/api/characters/get` 的返回（读不到时传 null）
 * @param {object} [input.worldFile] `/api/worldinfo/get` 的返回（没导书时省略）
 * @param {object} input.expected 我们**写进 ST 的那份卡**（导出副本：`prepared.card`）+ 期望书名
 * @param {string} [input.worldName] 期望绑定名（导入后是 ST 返回的实际书名）
 * @returns {{ok:boolean, checked:number, passed:number, checks:object[], missing:string[], notes:string[], readback:object}}
 *
 * 每条 check：`{ field, level:"error"|"warning", pass, message, expected?, actual? }`
 * （expected/actual 只放前 120 字，避免把整段正文塞进 RPC 回包）
 */
export function verifyStImport(input){
  const x = input || {};
  const exp = x.expected || {};
  const checks = [];
  const notes = [];
  const missing = [];
  const cut = (v) => {
    const s = trimText(v);
    return s.length > 120 ? s.slice(0, 120) + "…" : s;
  };
  const push = (field, level, pass, message, expected, actual) => {
    const row = { field: field, level: level, pass: !!pass, message: message };
    if(expected !== undefined) row.expected = cut(expected);
    if(actual !== undefined) row.actual = cut(actual);
    checks.push(row);
    if(!pass && level === "error") missing.push(field);
  };

  const data = stCardData(x.card);
  const readback = {
    card: !!(x.card && typeof x.card === "object"),
    cardData: !!data,
    world: !!(x.worldFile && typeof x.worldFile === "object"),
  };

  // 坑 ③：读回来 200 但没 data = 读失败，不是「字段全丢」
  if(!readback.card || !data){
    push("readback", "error", false, "SillyTavern 没有返回可解析的卡数据（导入可能失败，或卡已损坏）");
    return { ok:false, checked: checks.length, passed: 0, checks: checks, missing: missing, notes: notes, readback: readback };
  }

  // —— 三处注入 + 开场时间戳（逐字比，ST 原样保存我们的 JSON）——
  const fields = [
    ["system_prompt", exp.system_prompt, "data.system_prompt（时间规则）"],
    ["post_history_instructions", exp.post_history_instructions, "data.post_history_instructions（生成前自检）"],
    ["depth_prompt", (exp.depthPrompt === undefined ? null : exp.depthPrompt), "data.extensions.depth_prompt.prompt（Character's Note：设定铁律）"],
    ["first_mes", exp.first_mes, "data.first_mes（开场时间戳）"],
  ];
  for(const [key, want, label] of fields){
    if(want == null) continue;   // 我们的卡本来就没有这一项 → 不核对（不制造假失败）
    let got;
    if(key === "depth_prompt"){
      got = (data.extensions && data.extensions.depth_prompt && data.extensions.depth_prompt.prompt) || "";
    } else {
      got = data[key];
    }
    push(key, "error", trimText(got) === trimText(want),
      trimText(got) === trimText(want) ? label + " 已写入" : label + " 与写入内容不一致（ST 里可能是空或被改写）",
      want, got);
  }

  // —— 卡内世界书的条数（不逐条比正文）——
  if(typeof exp.loreCount === "number"){
    const bookEntries = (data.character_book && Array.isArray(data.character_book.entries)) ? data.character_book.entries.length : 0;
    push("character_book", "error", bookEntries === exp.loreCount,
      "卡内世界书条目数 " + bookEntries + " / 期望 " + exp.loreCount,
      String(exp.loreCount), String(bookEntries));
  }

  // —— 世界书绑定（`extensions.world` 必须等于 ST 里那本书的实际名字）——
  const wantWorld = trimText(x.worldName);
  if(wantWorld){
    const bound = trimText(data.extensions && data.extensions.world);
    push("world_binding", "error", bound === wantWorld,
      bound === wantWorld ? "角色↔世界书绑定已写入（" + wantWorld + "）" : "绑定名是「" + (bound || "空") + "」，期望「" + wantWorld + "」",
      wantWorld, bound);
  }

  // —— ST 里那本书的实际条数（坑 ②：找不到书也回 200 + 空 entries）——
  if(wantWorld && x.worldFile){
    const got = stWorldEntryCount(x.worldFile);
    const want = (typeof exp.loreCount === "number") ? exp.loreCount : null;
    if(want === null){
      push("world_file", "warning", got > 0, "ST 里那本世界书有 " + got + " 条", "", String(got));
    } else {
      push("world_file", "warning", got > 0,
        got > 0 ? "ST 里那本世界书有 " + got + " 条" : "ST 里找不到这本书（或它是空的）—— 绑定会悬空",
        String(want), String(got));
    }
  }

  // —— 卡名（坑 ①）：ST 会 sanitize，不同只是提示，不是我们的 bug ——
  const wantName = trimText(exp.name);
  if(wantName){
    const gotName = trimText(data.name);
    if(gotName === wantName){
      push("card_name", "warning", true, "卡名一致");
    } else {
      push("card_name", "warning", false,
        "ST 把卡名改成了「" + (gotName || "空") + "」（sanitize：文件名不能含 : * ? \\ / 等），这不是插件的问题",
        wantName, gotName);
      notes.push("ST 里的文件名与你在工坊填的名字不同：文件名由卡名 sanitize 而来，属正常行为。");
    }
  }

  const failed = checks.filter((c) => !c.pass).length;
  return {
    ok: missing.length === 0,
    checked: checks.length,
    passed: checks.length - failed,
    checks: checks,
    missing: missing,
    notes: notes,
    readback: readback,
  };
}
