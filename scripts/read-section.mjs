/**
 * 按语义键打印 `src/client/` 里的一段源码（配合 `CLIENT-MAP.md` 使用）。
 *
 * 客户端源码已经按 S 子键拆成 32 个小文件；改界面时不要通读 `lib/client.js`（那是拼接产物），
 * 先 `--list` 看目录，再按键取那一段（100–500 行，可直接对齐 read 工具的 offset/limit）。
 *
 * 用法：
 *   node scripts/read-section.mjs --list          列出全部键、文件与行数
 *   node scripts/read-section.mjs S7              整个 S7 大区（跨文件时会分段打印）
 *   node scripts/read-section.mjs S7.9            单个子键
 *   node scripts/read-section.mjs S7.9 --range    只打印「文件:行号起点-终点」
 *   node scripts/read-section.mjs S7.9 --grep 左栏  只打印范围内含关键字的行
 *
 * 退出码：0 成功；1 键不存在或参数错误。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'src/client');
const MARK_RE = /^\s*\/\/ \[([A-Z]+\d+(?:\.\d+)?)\] (.+)$/;

const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
const positional = args.filter((a) => !a.startsWith('--'));

/** 把全部源文件拼成一条全局序列（保留文件归属与文件内行号）。 */
const GLOBAL = [];
for (const file of readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort()) {
  const lines = readFileSync(join(SRC_DIR, file), 'utf8').split(/\r?\n/);
  lines.forEach((text, i) => GLOBAL.push({ file, line: i + 1, text }));
}

const marks = [];
GLOBAL.forEach((e, gi) => {
  const m = e.text.match(MARK_RE);
  if (m) marks.push({ key: m[1], title: m[2].trim(), gi });
});

/**
 * 区间：到下一个**同级或更上级**标记之前；父键延伸到下一个父键之前（含全部子键）。
 * 顶层键把上面那行装饰线也算进来；尾巴上的空行与下一个分区的装饰线不算。
 */
function spanOf(index) {
  const cur = marks[index];
  const isSub = cur.key.includes('.');
  const parent = isSub ? cur.key.split('.')[0] : null;
  let start = cur.gi;
  if (!isSub && start > 0 && /^\s*\/\/ ═{6,}/.test(GLOBAL[start - 1].text)) start -= 1;
  let end = GLOBAL.length - 1;
  for (let j = index + 1; j < marks.length; j++) {
    const k = marks[j].key;
    const stop = isSub ? (!k.includes('.') || k.split('.')[0] === parent) : !k.includes('.');
    if (stop) { end = marks[j].gi - 1; break; }
  }
  while (end > start && (GLOBAL[end].text.trim() === '' || /^\s*\/\/ ═{6,}/.test(GLOBAL[end].text))) end -= 1;
  return { start, end };
}

/** 区间涉及的文件与行号（用于 --range 与分段标题）。 */
function filesOf(start, end) {
  const out = [];
  for (let i = start; i <= end; i++) {
    const e = GLOBAL[i];
    const last = out[out.length - 1];
    if (last && last.file === e.file) last.to = e.line;
    else out.push({ file: e.file, from: e.line, to: e.line });
  }
  return out;
}

const fmtFiles = (parts) => parts.map((p) => `${p.file}:${p.from}-${p.to}`).join(' + ');

if (flags.includes('--list') || positional.length === 0) {
  console.log(`src/client 共 ${GLOBAL.length} 行 / ${readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).length} 个文件`);
  marks.forEach((m, i) => {
    const { start, end } = spanOf(i);
    const parts = filesOf(start, end);
    const depth = m.key.includes('.') ? '  ' : '';
    console.log(`${depth}${m.key.padEnd(7)} ${String(end - start + 1).padStart(4)} 行  ${fmtFiles(parts)}  ${m.title}`);
  });
  process.exit(0);
}

const key = positional[0].toUpperCase();
const index = marks.findIndex((m) => m.key === key);
if (index < 0) {
  const similar = marks.filter((m) => m.key.startsWith(key)).map((m) => m.key);
  console.error(`未找到键 ${key}${similar.length ? `；它以这些开头：${similar.join(', ')}` : ''}`);
  process.exit(1);
}

const { start, end } = spanOf(index);
const parts = filesOf(start, end);

if (flags.includes('--range')) {
  console.log(fmtFiles(parts));
  process.exit(0);
}

const grepAt = flags.indexOf('--grep');
if (grepAt >= 0) {
  const needle = flags[grepAt + 1] || '';
  const hits = [];
  for (let i = start; i <= end; i++) {
    if (GLOBAL[i].text.includes(needle)) hits.push(`${GLOBAL[i].file}:${GLOBAL[i].line}: ${GLOBAL[i].text}`);
  }
  console.log(hits.length ? hits.join('\n') : `（${key} 内没有含「${needle}」的行）`);
  process.exit(hits.length ? 0 : 1);
}

console.log(`src/client ${marks[index].key}（${end - start + 1} 行）— ${marks[index].title}`);
let currentFile = '';
for (let i = start; i <= end; i++) {
  const e = GLOBAL[i];
  if (e.file !== currentFile) {
    currentFile = e.file;
    console.log(`\n── ${e.file}`);
  }
  console.log(`${String(e.line).padStart(5)}: ${e.text}`);
}
