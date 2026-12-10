/**
 * 大文件分区守卫（0.36.0）。
 *
 * 背景：`lib/client.js`(5300+) 与 `lib/agent-store.js`(1000+) 都评估过「拆成多个文件」，
 * 但结论都是**先不拆**：
 *   · client.js —— 能懒加载的只有工坊与设置面板，入口仍 3300+ 行，而 `require.async` 会让胶囊闪空、
 *     chunk 的 rev 只从入口 mtime 派生（改 chunk 要 touch 入口）。见 MODULARIZATION M2。
 *   · agent-store.js —— 真环只有 groups ↔ books 一处，解它要上提 3 个函数；收益是「文件变小」，
 *     不是「定位不了」。见 MODULARIZATION M6。
 *
 * 两者的痛点是同一个：**在几千行里找不到东西**。解法也同一个：**语义键分区标记**。
 * 标记写成 `// [S7]` / `// [G1]` 这种形式，不写行号，所以永不失效；`rg -n "S7" lib/client.js`
 * 一步到位。文件头各有一张地图。
 *
 * 本文件钉住三件事，防止标记腐化：
 *   ① 每个文件的标记**齐全**（漏一个 = 有条目没归属）；
 *   ② 出现顺序与文件地图一致（顺序错乱会误导读者）；
 *   ③ 每条标记有说明文字（占位符等于没写）。
 *
 * 运行：node tests/sections.test.mjs   （全绿退出码 0）
 */
import { readRepo } from './harness.mjs';
import { check, finish } from './harness.mjs';

/**
 * 提取代码里的分区标记（只认行首 `//`，不认文件地图里的 ` *   [S1]` 那些行）。
 * @param {string} src
 * @param {RegExp} keyPattern 例如 /S\d+/ 或 /[GLB]\d+/
 */
function marksOf(src, keyPattern) {
  const re = new RegExp('^\\s*// \\[(' + keyPattern.source + ')\\] (.+)$', 'gm');
  return [...src.matchAll(re)].map((m) => ({ key: m[1], title: m[2].trim() }));
}

/** 一个文件的三条通用断言。 */
function assertSections(label, src, expected, mapHint) {
  const marks = marksOf(src, /[A-Z]+\d+/);
  const got = marks.map((m) => m.key);

  check(`${label}：分区标记齐全`, expected.every((k) => got.includes(k)),
    '缺失: ' + JSON.stringify(expected.filter((k) => !got.includes(k))) + ' 实际: ' + JSON.stringify(got));

  check(`${label}：标记顺序与文件地图一致`, got.join(',') === expected.join(','),
    '期望 ' + JSON.stringify(expected) + ' 实际 ' + JSON.stringify(got));

  check(`${label}：每条标记都有说明文字`, marks.every((m) => m.title.length >= 4),
    JSON.stringify(marks.filter((m) => m.title.length < 4)));

  check(`${label}：文件头有地图（改之前先看这里）`,
    /文件地图/.test(src.slice(0, 2500)) && expected.every((k) => src.slice(0, 2500).includes(`[${k}]`)),
    mapHint);
}

// —— lib/client.js：九个分区 ——
assertSections('lib/client.js', readRepo('lib/client.js'),
  ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'],
  '文件头应有「── 文件地图」与 [S1]..[S9] 索引');

// —— lib/agent-store.js：三块 ——
assertSections('lib/agent-store.js', readRepo('lib/agent-store.js'),
  ['G1', 'L1', 'B1'],
  '文件头应有「文件地图」与 [G1]/[L1]/[B1] 索引');

finish();
