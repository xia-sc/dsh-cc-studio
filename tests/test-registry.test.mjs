/**
 * 测试清单守卫（0.29.5，审计发现）。
 *
 * 背景：`npm test` 是 `package.json` 里一条手写的 `node tests/x.test.mjs && …` 链。
 * 0.29.5 新增 `tests/world-lore-sync.test.mjs` 时**忘了往清单里加**，于是那个回归测试
 * 在 `npm test`（以及 CI）里一次都没跑过 —— 文档说「npm test 全绿」，实际新测试根本没执行。
 * 这不是一次性疏忽：只要清单是手写的，下一个新文件就会重演。
 *
 * 这条守卫把「磁盘上有、清单里没有」变成红灯；顺带守住反向（清单里有、文件没了）。
 * 将来若要迁到 `node --test`（ROADMAP 4.5），删掉本文件即可。
 *
 * 运行：node tests/test-registry.test.mjs   （全绿退出码 0）
 */
import { readFileSync, readdirSync } from 'node:fs';

import { check, finish } from './harness.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const script = String((pkg.scripts && pkg.scripts.test) || '');

const onDisk = readdirSync(new URL('./', import.meta.url))
  .filter((f) => f.endsWith('.test.mjs'))
  .sort();
const inList = [...script.matchAll(/tests\/([a-z0-9-]+)\.test\.mjs/g)].map((m) => m[1] + '.test.mjs');
const listed = [...new Set(inList)].sort();

const missing = onDisk.filter((f) => listed.indexOf(f) < 0);
const ghosts = listed.filter((f) => onDisk.indexOf(f) < 0);

check('① 磁盘上的每个 *.test.mjs 都在 npm test 清单里（新增测试忘了登记 = 它永远不跑）',
  missing.length === 0, JSON.stringify(missing));
check('② 清单里没有指向不存在文件的条目（否则 npm test 直接报错）',
  ghosts.length === 0, JSON.stringify(ghosts));
check('③ 清单用的都是 `node tests/<名>.test.mjs` 形态（别混入其他命令绕过守卫）',
  inList.length === listed.length && script.split('&&').every((s) => /^\s*node tests\/[a-z0-9-]+\.test\.mjs\s*$/.test(s)),
  JSON.stringify(script.split('&&').filter((s) => !/^\s*node tests\/[a-z0-9-]+\.test\.mjs\s*$/.test(s)).slice(0, 3)));

finish();
