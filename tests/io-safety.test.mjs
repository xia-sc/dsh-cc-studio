/**
 * IO 安全回归（0.29.5，审计 P1）。
 *
 * ① CHARX 解压无输出上限 → zip 炸弹。CHARX 是用户从网上下载的文件（不可信输入），
 *    只限输入字节挡不住 1000:1 的 DEFLATE，GB 级输出会把整个 dsh 进程 OOM。
 * ② 所有落盘直接覆盖 → 半截 JSON 被读盘侧 `catch{}` 静默跳过，表现为「卡从侧栏消失」。
 * ③ 诊断日志的下载内容里带本机绝对路径（`C:\Users\<用户名>\…`），而这个端点就是为了
 *    让用户把日志贴给作者。
 *
 * 运行：node tests/io-safety.test.mjs   （全绿退出码 0）
 */
import { deflateSync } from 'node:zlib';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpHome = mkdtempSync(join(tmpdir(), 'cc-iosafe-'));
process.env.DSH_HOME = tmpHome;
process.env.HOME = tmpHome;
process.env.USERPROFILE = tmpHome;

const core = await import('../lib/compat/core.js');
const mod = await import('../lib/agent.js');

import { check, finish, readRepo, readAgentSource, readHostSource} from './harness.mjs';

const host = readHostSource();
// 0.34.0：工具半的落盘运行时搬到了 lib/agent-runtime.js（agent.js 只留工具定义）——
// 拼接两份再断言，正则与断言意图都不变。
const agent = readAgentSource() + '\n' + readRepo('lib/agent-runtime.js');

// —— ① zip 炸弹 ——
/** 造一个单条目的 ZIP（method=8 DEFLATE），内容是 `size` 字节全零。 */
function bombZip(size) {
  const payload = Buffer.alloc(size);
  const comp = deflateSync(payload);
  const name = Buffer.from('card.json', 'utf8');
  const head = Buffer.alloc(30);
  head[0] = 0x50; head[1] = 0x4B; head[2] = 0x03; head[3] = 0x04;
  head[8] = 8;                                  // method = DEFLATE
  head.writeUInt32LE(comp.length, 18);          // compressed size
  head.writeUInt16LE(name.length, 26);          // name length
  return new Uint8Array(Buffer.concat([head, name, comp]));
}
{
  let err = null;
  try { core.parseZipEntries(bombZip(33 * 1024 * 1024)); } catch (e) { err = e; }
  check('①a 解压后 33MB 的条目被拒绝（此前会真的解出 33MB 内存）',
    !!err && /压缩炸弹|32MB/.test(String(err.message)), err ? String(err.message).slice(0, 60) : '居然解出来了');
  check('①b 正常小文件照常解析（上限不能误伤真实 CHARX）',
    (() => {
      const ok = core.parseZipEntries(bombZip(16 * 1024));
      return ok.length === 1 && ok[0].name === 'card.json' && ok[0].data.length === 16 * 1024;
    })(), '');
  check('①c 解压上限常量只写在 compat/core.js 里（原生 zlib 的 maxOutputLength 必须真的传了）',
    /maxOutputLength:\s*ZIP_ENTRY_MAX_OUTPUT/.test(readRepo('lib/compat/core.js')), '');
}

// —— ③ 日志导出不含绝对路径 ——
check('③ 日志下载头只写文件名（不再带 C:\\Users\\<用户名>\\…）',
  /"# 文件: " \+ String\(logFilePath\(\)\)\.split\(\/\[\\\\\/\]\/\)\.pop\(\)/.test(host),
  '');
check('③b 完整路径仍在返回字段里（客户端显示用，不进下载内容）',
  /path: logFilePath\(\), dir: logDir\(\)/.test(host), '');

// —— ② 原子写：两半都先写 .tmp 再 rename ——
check('②a 两半都有 writeFileAtomicSync / writeFileAtomic（同构）',
  /function writeFileAtomicSync\(file, text\)/.test(host) && /function writeFileAtomicSync\(file, text\)/.test(agent)
  && /async function writeFileAtomic\(file, text\)/.test(host) && /async function writeFileAtomic\(file, text\)/.test(agent), '');
check('②b 草稿落盘走原子写（两半 persistDraftSync）',
  /function persistDraftSync\(key, draft\)\{[\s\S]{0,700}writeFileAtomicSync\(draftPath\(key\)/.test(host)
  && /function persistDraftSync\(key, draft\)\{[\s\S]{0,700}writeFileAtomicSync\(draftPath\(key\)/.test(agent), '');
check('②c 库卡 / 分组 / 共享书写入都走原子写（不再裸 writeFile）',
  !/await writeFile\((groupPath|bookPath|join\(dir, safeLibraryId|found\.path|rawOne\.path)/.test(host)
  && !/await writeFile\(join\(dir,safeLibraryId/.test(agent), '');
{
  // 行为：写一次草稿后目录里不该留 .tmp
  const tools = new Map();
  mod.apply({ get() { return null; }, tools: { register(d) { tools.set(d.name, d); } } });
  const exec = { agent: { session: { id: 'session-iosafe' } } };
  await tools.get('cc_patch_character').execute({ name: '原子写探针' }, exec);
  const dir = mod.draftDirs()[0];
  const leftovers = readdirSync(dir).filter((f) => f.endsWith('.tmp'));
  check('②d 写入成功后目录里没有 .tmp 残留（rename 真的发生了）',
    leftovers.length === 0, JSON.stringify(leftovers));
  check('②e 草稿文件本身仍然可读（原子写没有把内容写丢）',
    readdirSync(dir).some((f) => f.endsWith('.json') && !f.endsWith('.origin.json') && !f.endsWith('.lock.json')), '');
}

rmSync(tmpHome, { recursive: true, force: true });
finish();
