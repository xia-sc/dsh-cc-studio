/**
 * 通用文本工具（0.36.0，MODULARIZATION M3）：canon 与未结案钩子两套判定共用的纯函数。
 *
 * 为什么要单独成文件：这两套判定原来住在 `lib/consistency.js` 里，共用 `asText` / `squeeze` /
 * `charsOf` / `cutChars` 四个私有工具。把钩子拆出去（`lib/hooks.js`）时，如果不先给这四个函数
 * 一个共同的家，就只能要么在 hooks.js 里再抄一份（第四份同构实现）、要么让 hooks 反向依赖
 * consistency 的内部实现（两个文件从此绑死）。
 *
 * 边界：**纯函数、零 IO、零业务**。只做字符串层面的事，不认识「卡」「铁律」「钩子」。
 */
function asText(v){ return String(v == null ? "" : v); }
/** 折叠空白（换行、制表符都压成单个空格）—— 铁律是「一行一条」，不能带换行。 */
function squeeze(v){ return asText(v).replace(/\s+/g, " ").trim(); }
function charsOf(s){ return Array.from(asText(s)); }
/** 按字符（不是 UTF-16 码元）截断，CJK 才不会被切半。
 *  ⚠️ 结果**必须 ≤ max**：省略号也占一个字符。0.19.0 的初版返回 `max + "…"`（= max+1），
 *  于是「派生时截到 40 字」的结果是 41 字，而 audit 判 `> 40` 即 error ——
 *  所有旧卡一 validate 就被自己的派生结果顶死（反馈 bug 1）。这里一并做了标点优先：
 *  尽量切在逗号/句号后，不要把一个词切成两半。 */
function cutChars(v, max){
  const a = charsOf(squeeze(v));
  if(a.length <= max) return a.join("");
  const hard = Math.max(0, max - 1);   // 留一位给省略号
  let cut = hard;
  for(let i = hard; i >= Math.floor(max * 0.6); i--){
    if("，。；、：,.;:!?！？ ".indexOf(a[i]) >= 0){ cut = i; break; }
  }
  return a.slice(0, cut).join("") + "…";
}

export { asText, squeeze, charsOf, cutChars };
