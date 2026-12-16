/**
 * 把 `src/client/*.js` 按文件名顺序拼接成 `lib/client.js`（发布产物，仍然入库）。
 *
 * 为什么是「拼接」而不是打包器：客户端的 factory 是一个共享作用域的闭包，
 * 源码从一开始就是这种写法；按行拼接 = 物理拆文件，语义与单文件完全一致，
 * 产物可以逐字节验证（tests/build-parity.test.mjs），不需要引入打包工具。
 *
 * 用法：
 *   node scripts/build-client.mjs            写出 lib/client.js
 *   node scripts/build-client.mjs --check    只校验（产物与源不一致则退出码 1）
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = join(ROOT, 'src/client');
const OUT_FILE = join(ROOT, 'lib/client.js');

/** 期望的源文件清单：文件名前缀决定顺序，缺一个都算坏。 */
const REQUIRED = ['000-header.js', '999-footer.js'];

const files = readdirSync(SRC_DIR).filter((f) => f.endsWith('.js')).sort();
if (files.length < 10) throw new Error(`src/client 只有 ${files.length} 个文件，疑似拆坏了`);
for (const need of REQUIRED) {
  if (!files.includes(need)) throw new Error(`缺少 ${need}（头/尾壳必须在 src/client 里）`);
}

const built = files.map((f) => readFileSync(join(SRC_DIR, f), 'utf8')).join('');

// 壳校验：产物必须是 ModuleLoader 的 closure factory，否则浏览器挂载点会整块失效。
if (!built.startsWith('/**')) throw new Error('产物没有以文件头注释开头');
if (!built.includes('window.__ModuleLoader__.load({')) throw new Error('产物缺少 __ModuleLoader__.load 壳');
if (!/return module\.exports;\s*\}\s*\}\);\s*$/.test(built)) throw new Error('产物缺少 factory 收尾');

const check = process.argv.includes('--check');
const current = readFileSync(OUT_FILE, 'utf8');

if (check) {
  if (current !== built) {
    console.error('lib/client.js 与 src/client/*.js 不一致：先跑 `npm run build:client` 再提交。');
    process.exit(1);
  }
  console.log(`build-parity OK（${files.length} 个源文件，${built.split('\n').length - 1} 行）`);
  process.exit(0);
}

if (current !== built) {
  writeFileSync(OUT_FILE, built, 'utf8');
  console.log(`已重建 lib/client.js（${files.length} 个源文件，${built.split('\n').length - 1} 行）`);
} else {
  console.log(`lib/client.js 已是最新（${files.length} 个源文件，${built.split('\n').length - 1} 行）`);
}
