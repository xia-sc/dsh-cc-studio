/**
 * 尺寸基线棘轮（MODULARIZATION M5）。
 *
 * 为什么不是「一律 1200 行」：本轮规划开始时 `lib/client.js` 5278 行、`lib/index.js` 3015 行，
 * 写死阈值的检查第一天就红；把豁免抬到 5278，棘轮从出生起就是废的，而且恰好对最该挡的两个
 * 文件失效。所以这里记**每个文件自己的基线**，规则只有两条：
 *
 *   ① 谁都不许涨 —— 超过基线（或新增文件超过 400 行）= 红；
 *   ② 拆小了必须同步下调基线 —— 比基线少 50 行以上却没改这个文件 = 红。
 *      没有 ② 的话，把 client.js 从 5228 拆到 3000 之后再涨回 5000 也不会有人发现。
 *
 * 基线只登记「超过 400 行」的文件；其余文件按 400 行天花板判，所以拆出来的新模块自动受约束，
 * 不用每加一个文件就来这里登记。**拆到 400 行以下的条目请直接删掉**。
 *
 * 例外：`lib/client.js` 是 `src/client/*.js` 的拼接产物（2026-12），体积由源文件约束
 * （⑥：每个源文件 ≤ 600 行），不在这里登记 —— 否则每加一行 UI 都要抬基线。
 *
 * 要抬基线（而不是拆）：在 CHANGELOG 写明为什么，再改这里 —— 与 persona 预算（`tests/persona-budget.test.mjs`）
 * 同款棘轮，理由必须留痕。
 *
 * 运行：node tests/size-budget.test.mjs   （全绿退出码 0）
 */
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { check, finish } from './harness.mjs';

/** 没登记基线的文件（含新增文件）的行数上限。 */
const NEW_FILE_MAX = 400;

/**
 * `lib/` 里**手写模块**的 gzip 总量上限（不含 `lib/client.js` —— 那是拼接产物，
 * 体积由 ⑥ 的源文件行数约束；把它算进来会让「加一行 UI 注释」就顶到天花板）。
 *
 * 2026-12 实测（排除 client.js 后）约 270 KB，取 276 KB 留一点余量。
 */
const TOTAL_GZIP_MAX = 276 * 1024;

/**
 * 已登记的超大文件基线（行数）。只降不升。
 * 数据来源：`npm run` 那支量法脚本（MODULARIZATION §1），2026-12-10 实测。
 */
const BASELINE = {
  'lib/index.js': 234,
  'lib/host/dispatch.js': 933,
  'lib/host/drafts.js': 418,
  'lib/host/st.js': 490,
  'lib/agent-store.js': 1038,
  'lib/group-layer.js': 831,
  'lib/consistency.js': 498,
  'lib/tools/world.js': 549,
  'lib/agent-runtime.js': 531,
  'lib/tools/analysis.js': 519,
  'lib/compat/core.js': 414,
  'lib/tools/group.js': 413,
};

/** 基线允许的「自然波动」：缩小不超过这个行数不算拆小了，不必改基线。 */
const SHRINK_SLACK = 50;

/** 递归列出 `lib/**` 下的全部 `.js`（相对仓库根，正斜杠）。 */
function walkLib(rel) {
  const out = [];
  for (const ent of readdirSync(new URL('../' + rel + '/', import.meta.url), { withFileTypes: true })) {
    const child = rel + '/' + ent.name;
    if (ent.isDirectory()) out.push(...walkLib(child));
    else if (ent.name.endsWith('.js')) out.push(child);
  }
  return out;
}

const files = walkLib('lib').sort();
const rows = files.map((file) => {
  const buf = readFileSync(new URL('../' + file, import.meta.url));
  return { file, lines: buf.toString('utf8').split('\n').length, gz: gzipSync(buf).length };
});

// ① 谁都不许涨
const grown = [];
for (const r of rows) {
  // 拼接产物：体积由 src/client 的 ⑥ 约束，不参与「只降不升」。
  if (r.file === 'lib/client.js') continue;
  const base = BASELINE[r.file];
  const limit = base === undefined ? NEW_FILE_MAX : base;
  if (r.lines > limit) grown.push(`${r.file} ${r.lines} > ${limit}`);
}
check(`① 没有任何文件涨过上限（未登记的新文件 ≤ ${NEW_FILE_MAX} 行；已登记的只降不升）`,
  grown.length === 0, grown.join('; '));

// ② 拆小了必须下调基线（否则棘轮被拉松）
const slack = [];
for (const [file, base] of Object.entries(BASELINE)) {
  const row = rows.find((r) => r.file === file);
  if (!row) {
    slack.push(`${file} 文件不存在，请删掉这条基线`);
    continue;
  }
  if (row.lines < base - SHRINK_SLACK) {
    slack.push(`${file} 已降到 ${row.lines} 行（基线 ${base}），请下调基线`);
  }
}
check(`② 基线只降不升：文件缩小 ${SHRINK_SLACK} 行以上必须同步下调基线`,
  slack.length === 0, slack.join('; '));

// ③ 手写模块总量也不能涨（产物 client.js 不参与，见 ⑥）
const totalGz = rows.filter((r) => r.file !== 'lib/client.js').reduce((sum, r) => sum + r.gz, 0);
check(`③ lib/ 总 gzip ≤ ${Math.round(TOTAL_GZIP_MAX / 1024)} KB`,
  totalGz <= TOTAL_GZIP_MAX, `${(totalGz / 1024).toFixed(0)} KB`);

// ④ 自检：遍历坏了会静默变成「0 个文件，全绿」
check('④ 扫描到 lib/ 下的全部模块（防止 walk 失效后空集静默通过）',
  rows.length >= 25, `${rows.length} 个文件`);

// ⑤ 基线表不能指向 lib/ 之外的路径（写错前缀会让 ① 静默失效）
const stray = Object.keys(BASELINE).filter((f) => f.indexOf('lib/') !== 0);
check('⑤ 基线表的键都以 `lib/` 开头', stray.length === 0, JSON.stringify(stray));

// ⑥ 客户端源码：真身在这里。每个分区文件 ≤ 600 行，且不许合并回单个大文件。
const SRC_CLIENT_MAX = 600;
const srcDir = new URL('../src/client/', import.meta.url);
const srcFiles = readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
const srcRows = srcFiles.map((f) => ({ file: f, lines: readFileSync(new URL(f, srcDir), 'utf8').split('\n').length }));
const srcGrown = srcRows.filter((r) => r.lines > SRC_CLIENT_MAX).map((r) => `${r.file} ${r.lines} > ${SRC_CLIENT_MAX}`);
check(`⑥ src/client 每个源文件 ≤ ${SRC_CLIENT_MAX} 行（超了就再切一个子键）`,
  srcGrown.length === 0, srcGrown.join('; '));
check('⑥b 客户端源码保持拆分（≥ 20 个分区文件，别合并回单文件）',
  srcFiles.length >= 20, `${srcFiles.length} 个文件`);

finish();
