/**
 * 大文件分区守卫（0.36.0 起；0.40 起支持二级子键）。
 *
 * 背景：`lib/client.js`(5500+) 与 `lib/agent-store.js`(1000+) 都评估过「拆成多个文件」，
 * 但结论都是**先不拆**（运行时只有一个 bundle，见 MODULARIZATION M2 / M6）。
 * 两者的痛点是同一个：**在几千行里找不到东西**。解法也同一個：**语义键分区标记**。
 *
 *   · 顶层键 `// [S7] …` —— 一个文件里的九个大区（文件头有地图）。
 *   · 子键   `// [S7.3] …` —— 大区内的章节，rg 一步到底，配合根目录 `CLIENT-MAP.md` 使用。
 *
 * 标记只写语义键与说明，**不写行号**，所以永不失效。
 * 本文件钉住五件事，防止标记腐化：
 *   ① 顶层键齐全；② 顶层键顺序与文件地图一致；③ 子键必须挂在已出现的父键之后、同父序号递增；
 *   ④ 每条标记都有说明文字；⑤ 文件头有地图。
 *
 * 运行：node tests/sections.test.mjs   （全绿退出码 0）
 */
import { readRepo } from './harness.mjs';
import { check, finish } from './harness.mjs';

/**
 * 提取代码里的分区标记（只认行首 `//`，不认文件地图里 ` *   [S1]` 那些行）。
 * @param {string} src
 */
function marksOf(src) {
  const re = /^\s*\/\/ \[([A-Z]+\d+(?:\.\d+)?)\] (.+)$/gm;
  return [...src.matchAll(re)].map((m) => ({ key: m[1], title: m[2].trim() }));
}

/** 一个文件的全套断言。expectedTop 只列顶层键（如 S1..S9）。 */
function assertSections(label, src, expectedTop, mapHint) {
  const marks = marksOf(src);
  const top = marks.filter((m) => !m.key.includes('.')).map((m) => m.key);
  const head = src.slice(0, 3000);

  check(`${label}：顶层分区标记齐全`, expectedTop.every((k) => top.includes(k)),
    '缺失: ' + JSON.stringify(expectedTop.filter((k) => !top.includes(k))) + ' 实际: ' + JSON.stringify(top));

  check(`${label}：顶层标记顺序与文件地图一致`, top.join(',') === expectedTop.join(','),
    '期望 ' + JSON.stringify(expectedTop) + ' 实际 ' + JSON.stringify(top));

  check(`${label}：每条标记都有说明文字`, marks.every((m) => m.title.length >= 4),
    JSON.stringify(marks.filter((m) => m.title.length < 4)));

  // 子键：父键必须先出现；同父下的序号必须递增（防止插错位置）。
  const seen = new Set();
  const last = {};
  let bad = null;
  for (const m of marks) {
    if (!m.key.includes('.')) { seen.add(m.key); continue; }
    const dot = m.key.indexOf('.');
    const parent = m.key.slice(0, dot);
    const n = Number(m.key.slice(dot + 1));
    if (!seen.has(parent)) { bad = `${m.key} 出现在父键 ${parent} 之前`; break; }
    if (last[parent] !== undefined && n <= last[parent]) {
      bad = `${m.key} 序号未递增（前一个 ${parent}.${last[parent]}）`;
      break;
    }
    last[parent] = n;
  }
  check(`${label}：子键挂在父键之后且序号递增`, bad === null, bad || '');

  check(`${label}：文件头有地图（改之前先看这里）`,
    /文件地图/.test(head) && expectedTop.every((k) => head.includes(`[${k}]`)),
    mapHint);
}

// —— lib/client.js：九个顶层分区 + 子键 ——
assertSections('lib/client.js', readRepo('lib/client.js'),
  ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'],
  '文件头应有「── 文件地图」与 [S1]..[S9] 索引');

// —— lib/agent-store.js：三块（暂无子键）——
assertSections('lib/agent-store.js', readRepo('lib/agent-store.js'),
  ['G1', 'L1', 'B1'],
  '文件头应有「文件地图」与 [G1]/[L1]/[B1] 索引');

finish();
