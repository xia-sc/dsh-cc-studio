/**
 * L3：真机 smoke（ROADMAP 4.1 L3）—— 起一个真实 dsh web 实例，走一遍「页面 / RPC / 写草稿 / 导出」。
 *
 * 为什么单独一个脚本、不进 `npm test`：它依赖本机装了 dsh（桌面版）、会占端口、会起 Electron 进程；
 * CI 上没有这些条件。L1/L2 已经覆盖「纯函数 + 组合快照」，这一层补的是**唯一**能验证
 * 「slot 真挂上、客户端资源真能加载、RPC 端点真能在宿主里跑」的东西。
 *
 * 用法（仓库根）：
 *   node scripts/e2e-smoke.mjs                 # 探测本机 dsh，跑一遍
 *   node scripts/e2e-smoke.mjs --if-installed  # 没装 dsh 就跳过（CI 用）
 *   node scripts/e2e-smoke.mjs --keep          # 保留实例与日志
 *
 * 断言顺序：起实例 → 日志里拿 token URL → 换会话 cookie → 首页 200 且带 boot 清单
 * → RPC `ping` / `cc_isCcMode` / `cc_listTargets` → `cc_setDraft` 写一张最小卡
 * → `cc_exportJson` 拿回卡并核对 spec / name / 时间锚定字段。
 *
 * 不写真实用户目录：实例由 `scripts/lib/dsh.mjs` 的 `prepareInstance()` 建在 `.compat-tmp/`，
 * 结束 kill + 清理（`--keep` 除外）。
 */
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { findDsh, freePort, prepareInstance } from './lib/dsh.mjs';

const args = process.argv.slice(2);
const ifInstalled = args.includes('--if-installed');
const keep = args.includes('--keep');

let failures = 0;
function pass(msg) { console.log(`PASS  ${msg}`); }
function check(msg, cond, detail = '') {
  if (cond) { pass(msg); return; }
  failures += 1;
  console.log(`FAIL  ${msg}${detail === '' ? '' : `  — ${String(detail).slice(0, 300)}`}`);
}
function log(msg) { console.log(`[e2e] ${msg}`); }
/** 实例还没建起来时用：直接退出。 */
function bail(msg) { console.error(`[e2e] FAIL ${msg}`); process.exit(1); }
/** 实例起来之后用：抛错交给 finally 清理（process.exit 会跳过 finally，会漏杀进程/漏删目录）。 */
function fail(msg) { throw new Error(msg); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dsh = findDsh();
if (!dsh) {
  if (ifInstalled) {
    log('没找到本机 dsh 安装（可用 DSH_EXE / DSH_BIN 指定），按 --if-installed 跳过');
    process.exit(0);
  }
  bail('没找到本机 dsh 安装：设置 DSH_EXE / DSH_BIN，或加 --if-installed');
}
log(`dsh: ${dsh.exe}`);

// `CC_E2E_ROOT` 是逃生口：工作区本身可能带着上一轮沙箱留下的 Low 完整性标签，
// 那时 `.compat-tmp` 下建子目录会被拒（EPERM），把实例放临时目录即可继续验，
// 不必为了跑一次 smoke 去改工作区权限。插件源仍从仓库根复制（prepareInstance 的 instanceRoot）。
const instance = prepareInstance({ name: 'e2e', ...(process.env.CC_E2E_ROOT ? { instanceRoot: process.env.CC_E2E_ROOT } : {}) });
const port = await freePort();
const base = `http://127.0.0.1:${port}`;
const logFile = join(instance.work, 'web.log');
const logFd = openSync(logFile, 'w');
log(`实例：${instance.work}（port ${port}）`);

let child = null;
function stopChild() {
  if (!child) return;
  const pid = child.pid;
  try {
    if (process.platform === 'win32') {
      // Electron 主进程会再 spawn 子进程：/T 杀整棵树；失败只报告，不误伤用户自己开着的 GUI。
      const killed = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      if (killed.status !== 0) log(`taskkill 返回 ${killed.status}（进程可能已退出）`);
    } else {
      child.kill('SIGTERM');
    }
  } catch (e) {
    log(`停止实例失败：${e && e.message}`);
  }
  child = null;
}

try {
  child = spawn(dsh.exe, [dsh.bin, '--profile', instance.profile, '--no-open', '--port', String(port)], {
    env: instance.env,
    stdio: ['ignore', logFd, logFd],
  });
  closeSync(logFd);

  // —— 等启动：日志里出现带 token 的 URL（或用时 90s 超时）——
  let tokenUrl = '';
  for (let i = 0; i < 180; i += 1) {
    await sleep(500);
    const text = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
    const m = text.match(/http:\/\/127\.0\.0\.1:\d+\/\?token=([A-Za-z0-9._~-]+)/);
    if (m) { tokenUrl = m[0]; break; }
    if (child.exitCode !== null) break;
  }
  if (!tokenUrl) {
    console.error((existsSync(logFile) ? readFileSync(logFile, 'utf8') : '').split('\n').slice(-30).join('\n'));
    fail('没等到 web 启动（日志里没有带 token 的 URL）');
  }
  log(`启动成功：${base}`);
  check('web 实例启动并打印了 token URL', tokenUrl.includes(`:${port}/?token=`), tokenUrl.replace(/token=.*/, 'token=***'));

  // —— 换会话 cookie ——
  const tokenRes = await fetch(tokenUrl, { redirect: 'manual' });
  const setCookies = typeof tokenRes.headers.getSetCookie === 'function'
    ? tokenRes.headers.getSetCookie()
    : [tokenRes.headers.get('set-cookie')].filter(Boolean);
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
  check('token URL 换到了会话 cookie', cookie.length > 0 && tokenRes.status < 400, `status=${tokenRes.status} cookie=${cookie.slice(0, 40)}`);

  // —— 首页：200 + boot 清单里有本插件 ——
  const home = await fetch(base + '/', { headers: { cookie } });
  const html = await home.text();
  check('首页 200', home.status === 200, `status=${home.status}`);
  check('首页带 boot 数据（__DSH_BOOT__）', html.includes('__DSH_BOOT__'), `len=${html.length}`);
  check('boot 清单里有本插件 @xia-sc/dsh-cc-studio', html.includes('@xia-sc/dsh-cc-studio'), '');

  // —— 客户端资源：boot 里的 entry URL 必须真的能取到 ——
  // AGENTS §6：客户端资源 URL 含 `??` 与批次 `rev`，缺一个就 404（`??` 是多模块合并的路径约定）。
  // 这里按 boot 数据原样请求一次，并验证「rev 改掉 → 404」，把这条约定钉死。
  const bootMatch = html.match(/__DSH_BOOT__"\]\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/);
  let boot = null;
  try { boot = bootMatch ? JSON.parse(bootMatch[1]) : null; } catch { /* 解析失败按缺数据算 */ }
  check('首页能解析出 __DSH_BOOT__ 的 JSON', !!boot && typeof boot.rev === 'string', boot ? boot.rev : 'unparsable');

  const pluginEntry = boot && Array.isArray(boot.entries)
    ? boot.entries.find((e) => e.id === '@xia-sc/dsh-cc-studio')
    : null;
  check('boot 里本插件有条目且 URL 带批次 rev',
    !!pluginEntry && !!pluginEntry.url && /rev=[0-9a-f]+/.test(pluginEntry.url),
    pluginEntry ? pluginEntry.url : 'missing');

  if (pluginEntry && pluginEntry.url) {
    const bundleRes = await fetch(new URL(pluginEntry.url, base + '/'), { headers: { cookie } });
    const bundleText = await bundleRes.text();
    check('客户端资源 200 且是 JS bundle',
      bundleRes.status === 200
      && /javascript/i.test(bundleRes.headers.get('content-type') || '')
      && bundleText.length > 1000,
      `status=${bundleRes.status} type=${bundleRes.headers.get('content-type')} len=${bundleText.length}`);
    check('取到的是 bundle 外壳（__ModuleLoader__），不是错误页',
      bundleText.includes('__ModuleLoader__'), bundleText.slice(0, 80).replace(/\n/g, ' '));

    // 负向断言：批次 rev 不是可忽略参数，改掉就必须 404。
    const staleUrl = pluginEntry.url.replace(/rev=[0-9a-f]+/, 'rev=000000000000');
    const staleRes = await fetch(new URL(staleUrl, base + '/'), { headers: { cookie } });
    check('rev 不匹配 → 404（批次 rev 是硬契约）', staleRes.status === 404, `status=${staleRes.status}`);

    // 页面主资源（./assets/index-*.js）也要能取到。
    const mainScript = (html.match(/<script[^>]*src="(\.\/assets\/index-[^"]+)"/) || [])[1];
    check('首页能找到主资源脚本', !!mainScript, mainScript || 'missing');
    if (mainScript) {
      const mainRes = await fetch(new URL(mainScript, base + '/'), { headers: { cookie } });
      check('主资源 200', mainRes.status === 200 && (await mainRes.text()).length > 1000, `status=${mainRes.status}`);
    }
  }

  // —— RPC：官方 /api 共享通道上的 exact Fetch route（0.27.0）——
  let seq = 0;
  async function rpc(method, payloadArgs) {
    const res = await fetch(`${base}/api/cc-studio`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({ type: 'client-request', rpcId: `e2e-${++seq}`, method, payload: { args: payloadArgs || {} } }),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* 非 JSON = 线协议坏了 */ }
    return { status: res.status, json, text };
  }

  const ping = await rpc('ping');
  check('RPC ping → 200 + server-response 信封', ping.status === 200 && ping.json && ping.json.type === 'server-response', `status=${ping.status}`);
  check('RPC ping → result.ok', !!ping.json && ping.json.result && ping.json.result.ok === true, JSON.stringify(ping.json && ping.json.result));

  const isCc = await rpc('cc_isCcMode', { sessionId: 'e2e' });
  check('cc_isCcMode → 返回 isCc 布尔（宿主里真能跑）',
    !!isCc.json && isCc.json.result && isCc.json.result.ok === true && typeof isCc.json.result.value.isCc === 'boolean',
    JSON.stringify(isCc.json && isCc.json.result));

  const targets = await rpc('cc_listTargets');
  const targetValue = targets.json && targets.json.result && targets.json.result.ok ? targets.json.result.value : null;
  check('cc_listTargets → 至少一个导出目标 + defaultTarget',
    !!targetValue && Array.isArray(targetValue.targets) && targetValue.targets.length > 0 && !!targetValue.defaultTarget,
    JSON.stringify(targetValue));

  // —— 写一张最小卡（cc_setDraft 只做结构校验）——
  const card = {
    spec: 'chara_card_v3',
    spec_version: '3.0',
    data: {
      name: 'E2E 冒烟卡',
      description: 'e2e',
      first_mes: '[时间：2026-01-01 08:00]\n开场。',
      system_prompt: '【时间线规则】每段以 [时间：YYYY-MM-DD HH:MM] 开头。',
      post_history_instructions: '生成前自检：先确认上一段时间。',
      group_only_greetings: [],
    },
  };
  const set = await rpc('cc_setDraft', { sessionId: 'e2e', draft: card });
  check('cc_setDraft → 写入成功', !!set.json && set.json.result && set.json.result.ok === true, JSON.stringify(set.json && set.json.result).slice(0, 200));

  // —— 导出：拿回卡并核对字段 ——
  const exported = await rpc('cc_exportJson', { sessionId: 'e2e' });
  const exportValue = exported.json && exported.json.result && exported.json.result.ok ? exported.json.result.value : null;
  let exportedCard = null;
  try { exportedCard = exportValue ? JSON.parse(exportValue.content) : null; } catch { /* 内容坏了 */ }
  check('cc_exportJson → 返回可解析的 JSON 卡', !!exportedCard && exportedCard.spec === 'chara_card_v3', exportedCard ? exportedCard.spec : 'missing');
  check('导出的卡保住了名字与时间锚定',
    !!exportedCard && exportedCard.data.name === 'E2E 冒烟卡'
    && /\[时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}\]/.test(exportedCard.data.first_mes || '')
    && String(exportedCard.data.system_prompt || '').includes('时间线规则'),
    JSON.stringify(exportedCard && { name: exportedCard.data.name, first: String(exportedCard.data.first_mes).slice(0, 30) }));

  // —— 0.28.0：诊断日志端到端（设等级 → 上报 → 导出）——
  const setLog = await rpc('cc_setLogLevel', { level: 'debug' });
  const setLogValue = setLog.json && setLog.json.result && setLog.json.result.ok ? setLog.json.result.value : null;
  check('cc_setLogLevel → 等级写进宿主（cc-logs/settings.json）',
    !!setLogValue && setLogValue.level === 'debug', JSON.stringify(setLogValue));

  const logInfo = await rpc('cc_getLogLevel');
  const logInfoValue = logInfo.json && logInfo.json.result && logInfo.json.result.ok ? logInfo.json.result.value : null;
  check('cc_getLogLevel → 回传目录与生效等级（目录在 cc-logs 下）',
    !!logInfoValue && logInfoValue.level === 'debug' && String(logInfoValue.dir || '').includes('cc-logs'),
    JSON.stringify(logInfoValue && { level: logInfoValue.level }));

  const posted = await rpc('cc_log', { entries: [{ level: 'info', event: 'e2e.marker', data: { tag: 'smoke' } }] });
  const postedValue = posted.json && posted.json.result && posted.json.result.ok ? posted.json.result.value : null;
  check('cc_log → 客户端上报被接收', !!postedValue && postedValue.written >= 1, JSON.stringify(postedValue));

  const dump = await rpc('cc_logDump');
  const dumpValue = dump.json && dump.json.result && dump.json.result.ok ? dump.json.result.value : null;
  const dumpText = dumpValue && typeof dumpValue.content === 'string' ? dumpValue.content : '';
  check('cc_logDump → 带诊断表头、含刚上报的标记、文件名是 .log',
    dumpText.includes('# dsh-cc-studio 诊断日志') && dumpText.includes('e2e.marker') && dumpText.includes('tag=smoke')
    && /\.log$/.test(String(dumpValue && dumpValue.filename || '')),
    dumpText.slice(0, 120));
  // —— [DEEPSEEK-TUNING] 0.29.0：DeepSeek 专项优化 → 导出 ST 正则脚本（删功能时连这段一起删）——
  // 这条只能在这一层验：规则真源在宿主（lib/yubagu.js），客户端只负责把返回值下载下来。
  const yubagu = await rpc('cc_yubaguScripts');
  const yubaguValue = yubagu.json && yubagu.json.result && yubagu.json.result.ok ? yubagu.json.result.value : null;
  let yubaguScripts = null;
  try { yubaguScripts = yubaguValue ? JSON.parse(yubaguValue.content) : null; } catch { /* 内容坏了 */ }
  check('cc_yubaguScripts → 3 条 ST 正则脚本（可解析、placement 含 AI 输出、预设安全档位、文件名是 .json）',
    Array.isArray(yubaguScripts) && yubaguScripts.length === 3
    && yubaguScripts.every((s) => typeof s.findRegex === 'string' && Array.isArray(s.placement) && s.placement.includes(2))
    && yubaguScripts.every((s) => s.markdownOnly === true && s.promptOnly === true)
    && /\.json$/.test(String(yubaguValue && yubaguValue.filename || '')),
    JSON.stringify(yubaguValue && { count: yubaguValue.count, file: yubaguValue.filename }));

  // 制卡期体检：同一个开关。关着时报告里没有 yubagu，打开时多一条 warning 且不影响 valid。
  const probe = {
    spec: 'chara_card_v3', spec_version: '3.0',
    data: {
      name: '鱼八股探针', description: 'probe',
      first_mes: '[时间：2026-01-01 08:00]\n他点了下头。我记下了。',
      system_prompt: '【时间线规则】以 [时间：YYYY-MM-DD HH:MM] 开头。',
      post_history_instructions: '生成前自检：先确认上一段时间。',
      mes_example: '{{char}}: 还行，我认。',
    },
  };
  const valOff = await rpc('validate', { card: probe });
  const valOn = await rpc('validate', { card: probe, deepseekTuning: true });
  const offValue = valOff.json && valOff.json.result && valOff.json.result.ok ? valOff.json.result.value : null;
  const onValue = valOn.json && valOn.json.result && valOn.json.result.ok ? valOn.json.result.value : null;
  const issuesOf = (v) => (v && v.consistency && Array.isArray(v.consistency.issues)) ? v.consistency.issues : [];
  const ybOff = issuesOf(offValue).filter((i) => i.code === 'yubagu');
  const ybOn = issuesOf(onValue).filter((i) => i.code === 'yubagu');
  check('validate → 开关关着时不出现 yubagu 体检项', !!offValue && ybOff.length === 0, String(ybOff.length));
  check('validate → 开关打开时出现 1 条 warning 级 yubagu（且不影响 valid）',
    !!onValue && ybOn.length === 1 && ybOn[0].level === 'warning' && onValue.valid === offValue.valid,
    JSON.stringify({ on: ybOn.length, validOn: onValue && onValue.valid, validOff: offValue && offValue.valid }));

  // —— 0.25.4：cc_getDraft 必须回传「库卡内容指纹」（originFingerprint）——
  // 它是客户端「未保存」判定的权威基线：刷新页面 / 新开会话后前端内存基线为空，只能靠宿主这份。
  const saved = await rpc('cc_saveToLibrary', { sessionId: 'e2e', draft: card });
  const savedId = saved.json && saved.json.result && saved.json.result.ok ? saved.json.result.value.id : null;
  check('cc_saveToLibrary → 落库成功（拿到 id）', !!savedId, JSON.stringify(saved.json && saved.json.result).slice(0, 200));

  const got1 = await rpc('cc_getDraft', { sessionId: 'e2e' });
  const v1 = got1.json && got1.json.result && got1.json.result.ok ? got1.json.result.value : null;
  check('cc_getDraft → 回传 originId 与 originFingerprint（库卡内容指纹）',
    !!v1 && v1.originId === savedId && typeof v1.originFingerprint === 'string' && v1.originFingerprint.length > 20,
    JSON.stringify(v1 && { originId: v1.originId, fp: String(v1.originFingerprint).slice(0, 24) }));

  // 只改草稿、不落库：指纹必须**不变**（它是「库里那张卡」的指纹，不是草稿的）——
  // 客户端正是靠「草稿指纹 ≠ originFingerprint」判出「有未保存的改动」。
  const edited = JSON.parse(JSON.stringify(card));
  edited.data.description = 'e2e 改过但还没落库';
  await rpc('cc_setDraft', { sessionId: 'e2e', draft: edited });
  const got2 = await rpc('cc_getDraft', { sessionId: 'e2e' });
  const v2 = got2.json && got2.json.result && got2.json.result.ok ? got2.json.result.value : null;
  check('草稿改了但没落库 → originFingerprint 不变',
    !!v2 && v2.originFingerprint === (v1 && v1.originFingerprint),
    JSON.stringify({ before: String(v1 && v1.originFingerprint).slice(0, 16), after: String(v2 && v2.originFingerprint).slice(0, 16) }));

  // 再保存一次 → 指纹跟着库卡内容更新（缓存必须失效，不能一直回旧值）。
  await rpc('cc_saveToLibrary', { sessionId: 'e2e', draft: edited, id: savedId });
  const got3 = await rpc('cc_getDraft', { sessionId: 'e2e' });
  const v3 = got3.json && got3.json.result && got3.json.result.ok ? got3.json.result.value : null;
  check('再保存后 originFingerprint 跟着更新（指纹缓存失效生效）',
    !!v3 && !!v3.originFingerprint && v3.originFingerprint !== (v1 && v1.originFingerprint),
    JSON.stringify({ after: String(v3 && v3.originFingerprint).slice(0, 16) }));

  // ——————————————————————————————————————————————————————————————
  // 0.29.5 审计面的真机复核（单测已覆盖逻辑，这里验「在真宿主里确实这样」）
  // ——————————————————————————————————————————————————————————————
  // ① 日志导出的下载内容不含本机绝对路径 —— 这个端点的用途就是「把日志贴给作者」
  const headerLine = dumpText.split('\n').find((l) => l.startsWith('# 文件:')) || '';
  check('cc_logDump → 表头只写文件名，不含本机绝对路径',
    !!headerLine && !/[A-Za-z]:\\|\/Users\/|\/home\//.test(headerLine), headerLine.slice(0, 80));

  // ② draftStatus 带数字 rev —— 客户端体检报告的 key 是「卡 id#rev」，少了它旧结论永远不作废
  check('cc_getDraft → draftStatus 带数字 rev',
    !!v3 && v3.draftStatus && typeof v3.draftStatus.rev === 'number' && v3.draftStatus.rev > 0,
    JSON.stringify(v3 && v3.draftStatus && { rev: v3.draftStatus.rev }));

  // ③ 库 id 白名单（P0）：路径穿越必须在真宿主里被拒，且是 200 + 失败帧（不是 500 / 不是成功）
  const traversal = '../cc-drafts/e2e-traversal-probe';
  for (const method of ['cc_loadFromLibrary', 'cc_deleteFromLibrary', 'cc_getLibraryEntry']) {
    const res = await rpc(method, { id: traversal, sessionId: 'e2e' });
    const result = res.json && res.json.result;
    check(`${method} 拒绝穿越 id（回 ok:false，不碰库外文件）`,
      res.status === 200 && !!result && result.ok === false,
      JSON.stringify({ status: res.status, ok: result && result.ok, code: result && result.error && result.error.code }));
  }

  // ④ 原子写：草稿与角色库目录里都不该留 .tmp（rename 真的发生了）
  const draftDir = join(instance.home, 'cc-drafts');
  const tmpDrafts = existsSync(draftDir) ? readdirSync(draftDir).filter((f) => f.endsWith('.tmp')) : [];
  const libDir = join(instance.home, 'cc-library');
  const tmpLib = existsSync(libDir) ? readdirSync(libDir).filter((f) => f.endsWith('.tmp')) : [];
  check('草稿 / 角色库落盘后没有 .tmp 残留（原子写）',
    tmpDrafts.length === 0 && tmpLib.length === 0,
    JSON.stringify({ drafts: tmpDrafts, library: tmpLib }));

  // ⑤ 正常 id 的载入仍然成功，且覆盖前留下备份（宿主侧 backupDraftSync）
  const reload = await rpc('cc_loadFromLibrary', { id: savedId, sessionId: 'e2e' });
  const reloadResult = reload.json && reload.json.result;
  check('cc_loadFromLibrary → 正常 id 仍能载入（白名单没误伤自生成的形态）',
    !!reloadResult && reloadResult.ok === true && reloadResult.value && reloadResult.value.originId === savedId,
    JSON.stringify(reloadResult && reloadResult.value && { originId: reloadResult.value.originId }));
  check('cc_loadFromLibrary → 回包里带 backup（覆盖前备份的回执）',
    !!reloadResult && !!reloadResult.value && !!reloadResult.value.backup && !!reloadResult.value.backup.file,
    JSON.stringify(reloadResult && reloadResult.value && reloadResult.value.backup));
  const backupDir = join(instance.home, 'cc-drafts', 'backups');
  const backups = existsSync(backupDir) ? readdirSync(backupDir).filter((f) => f.endsWith('.json')) : [];
  check('载入覆盖前生成了草稿备份（cc-drafts/backups 非空）', backups.length > 0, String(backups.length));

  // ⑥ 0.29.6：分组 id 严格校验 + 孤儿书（真宿主里验一次——这两条都在端点入口）
  const badGroup = await rpc('cc_patchBook', { groupId: 'a/b', sessionId: 'e2e' });
  const badGroupResult = badGroup.json && badGroup.json.result;
  check('cc_patchBook 拒绝被清洗后撞名的 groupId（"a/b" 不再落到 ab.json）',
    badGroup.status === 200 && !!badGroupResult && badGroupResult.ok === false
      && badGroupResult.error && badGroupResult.error.details && badGroupResult.error.details.code === 'invalid-group',
    JSON.stringify(badGroupResult && badGroupResult.error && badGroupResult.error.details));

  const orphanBook = await rpc('cc_patchBook', { groupId: 'nosuchgroup-e2e', sessionId: 'e2e' });
  const orphanResult = orphanBook.json && orphanBook.json.result;
  check('cc_patchBook 对不存在的分组回 not-found（不再新建没人认领的孤儿书）',
    !!orphanResult && orphanResult.ok === false
      && orphanResult.error && orphanResult.error.details && orphanResult.error.details.code === 'not-found',
    JSON.stringify(orphanResult && orphanResult.error && orphanResult.error.details));
} catch (e) {
  failures += 1;
  console.error(`FAIL  ${e && e.message ? e.message : e}`);
} finally {
  stopChild();
  // 等进程树退出再删目录（Windows 上句柄没松时 rm 会 EPERM/EBUSY）。
  await sleep(1200);
  if (keep) log(`实例与日志保留在 ${instance.work}（web.log）`);
  else instance.cleanup();
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'}  e2e smoke：${failures} 个失败`);
process.exit(failures === 0 ? 0 : 1);
