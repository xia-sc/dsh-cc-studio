/**
 * i18n 键集守卫（0.38.0）。
 *
 * AGENTS §3.3 写着「i18n：`zh` / `en` 两张表键集必须一致，UI 层不许出现中文字面量」，
 * 但在此之前**没有任何自动检查** —— 只靠人记得两边都加。0.38.0 新增 `st.pickCard` /
 * `st.ambiguous` 时顺手补上这条守卫。
 *
 * 两条断言：
 *   ① 两张表的键**完全相等**（多一个少一个都会让另一语言回退到 key 本身）；
 *   ② 新增文案时不能只加一边（由 ① 覆盖）—— 这里额外报告差集，便于定位。
 *
 * 不做的事：**不检查 UI 层有没有中文字面量** —— 那需要解析 JSX/渲染树，误报率高；
 * 交给人工 review 与 `tests/client-greetings.test.mjs` 这类按场景渲染的测试。
 *
 * 运行：node tests/i18n-parity.test.mjs   （全绿退出码 0）
 */
import { readRepo } from './harness.mjs';
import { check, finish } from './harness.mjs';

const src = readRepo('lib/client.js');

/** 从 `var zh={ … };` 里取全部键（词表是纯数据，按顶层缩进定位）。 */
function keysOf(name) {
  const start = src.indexOf('    var ' + name + '={');
  if (start < 0) return null;
  const end = src.indexOf('\n    };', start);
  if (end < 0) return null;
  const body = src.slice(start, end);
  return [...body.matchAll(/"([A-Za-z0-9._]+)":/g)].map((m) => m[1]);
}

const zh = keysOf('zh');
const en = keysOf('en');

check('① lib/client.js 里能定位到 zh / en 两张词表', !!zh && !!en,
  JSON.stringify({ zh: zh ? zh.length : null, en: en ? en.length : null }));

if (zh && en) {
  const sz = new Set(zh);
  const se = new Set(en);
  const onlyZh = [...sz].filter((k) => !se.has(k));
  const onlyEn = [...se].filter((k) => !sz.has(k));

  check('② zh / en 键集完全相等（新增文案必须两边都加）',
    onlyZh.length === 0 && onlyEn.length === 0,
    JSON.stringify({ onlyZh: onlyZh.slice(0, 10), onlyEn: onlyEn.slice(0, 10) }));

  check('③ 词表规模合理（防止解析失败导致 0 键却「相等」）',
    zh.length > 100 && en.length > 100,
    JSON.stringify({ zh: zh.length, en: en.length }));
}

finish();
