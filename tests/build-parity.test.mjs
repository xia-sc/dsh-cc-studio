/**
 * 客户端产物一致性守卫（2026-12，配合 scripts/build-client.mjs）。
 *
 * `lib/client.js` 是 **`src/client/*.js` 按文件名顺序拼接的产物**，仍然入库（发布物就是它）。
 * 这条测试挡住两类事故：
 *   ① 改了 `src/client/` 忘了重建 —— 产物落后于源；
 *   ② 有人直接手改 `lib/client.js` —— 下次 `npm run build:client` 会把改动冲掉。
 *
 * 运行：node tests/build-parity.test.mjs   （全绿退出码 0）
 */
import { readdirSync, readFileSync } from 'node:fs';

import { check, finish } from './harness.mjs';

const SRC_DIR = new URL('../src/client/', import.meta.url);
const files = readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
const built = files.map((f) => readFileSync(new URL(f, SRC_DIR), 'utf8')).join('');
const shipped = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');

check('src/client 源文件齐全（头尾壳 + 足够多的分区文件）',
  files.length >= 20 && files[0] === '000-header.js' && files[files.length - 1] === '999-footer.js',
  JSON.stringify(files));

check('lib/client.js 与 src/client/*.js 逐字节一致（改了源码要 `npm run build:client`）',
  built === shipped,
  `源 ${built.length} 字节 / 产物 ${shipped.length} 字节；先跑 npm run build:client`);

check('产物是 ModuleLoader 的 closure factory（壳被拆坏会让三个挂载点全失效）',
  shipped.includes('window.__ModuleLoader__.load({') && /return module\.exports;\s*\}\s*\}\);\s*$/.test(shipped));

// 每个源文件都得有自己的 S 标记，否则 read-section.mjs / sections.test.mjs 会摸不到它。
const noMark = files.filter((f) => f !== '000-header.js' && f !== '999-footer.js'
  && !/^\s*\/\/ \[S\d+(?:\.\d+)?\]/m.test(readFileSync(new URL(f, SRC_DIR), 'utf8')));
check('每个分区源文件都带自己的 S 标记', noMark.length === 0, noMark.join(', '));

finish();
