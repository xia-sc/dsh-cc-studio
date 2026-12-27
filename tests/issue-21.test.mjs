/**
 * GitHub Issue #21 回归测试（0.44.0）：工坊 / 胶囊展示当前 build，提示「已安装新版本未重载」，提供复制诊断信息。
 *
 * 事实：客户端原来完全不显示 build；宿主 ping 只回 {ok,time}；工坊 / 胶囊 / 设置页都无法确认「当前跑的是哪一版」。
 * 修法：
 *   · 宿主 ping 回包附带 buildInfo：`build`（宿主模块加载时锁定的运行版本）、`diskVersion`（本次读磁盘 package.json）、
 *     `needsReload`（两者不同）、`platform` / `node`；纯判据 `buildInfoOf()` 可单测。
 *   · 客户端 store 新增 `buildInfo`、`refreshBuildInfo()`、`copyDiagnostics()`；打开工坊 / 检查 CC 模式 / 进设置页时刷新。
 *   · 工坊标题徽章与胶囊右侧显示 `v<build>`；版本不一致时标题栏 / 设置页显示「已安装新版本，请重启」。
 *   · 设置页诊断日志区新增「复制诊断信息」按钮，文本脱敏（不含卡名、正文、会话 id、本机绝对路径）。
 *
 * 运行：node tests/issue-21.test.mjs
 */
import { check, finish, readRepo } from './harness.mjs';

const { ENDPOINTS } = await import('../lib/host/dispatch.js');
const { buildInfoOf } = await import('../lib/host/shared.js');

const pkg = JSON.parse(readRepo('package.json'));
const ping = await ENDPOINTS.ping({}, {});
const bi = ping.ok && ping.value ? ping.value.buildInfo : null;
check('① 宿主 ping 回包保留 ok/time 并带 buildInfo：build=磁盘版本（测试时同版本）、needsReload=false、platform/node',
  ping.ok === true && ping.value.ok === true && typeof ping.value.time === 'number' && !!bi
    && bi.build === pkg.version && bi.diskVersion === pkg.version && bi.needsReload === false
    && bi.platform === process.platform && /^v\d+/.test(String(bi.node || '')),
  JSON.stringify(bi));
check('② buildInfoOf 判据：运行版本≠磁盘版本 → needsReload=true；相同或任一缺失 → false',
  buildInfoOf('0.44.0', '0.45.0').needsReload === true
    && buildInfoOf('0.45.0', '0.45.0').needsReload === false
    && buildInfoOf('', '0.45.0').needsReload === false
    && buildInfoOf('0.44.0', '').needsReload === false
    && buildInfoOf('0.44.0', '').build === '0.44.0' && buildInfoOf('0.44.0', '').diskVersion === null,
  '');

const base = readRepo('src/client/040-s4.1-store-base.js');
const nav = readRepo('src/client/041-s4.2-store-nav.js');
const settingsStore = readRepo('src/client/044-s4.5-store-settings.js');
const push = readRepo('src/client/045-s4.6-store-push.js');
const libStore = readRepo('src/client/049-s4.10-store-library.js');
const capsule = readRepo('src/client/060-s6-capsule.js');
const workshop = readRepo('src/client/079-s7.10-workshop-group.js');
const settings = readRepo('src/client/080-s8-settings.js');
const zhSrc = readRepo('src/client/020-s2.1-i18n-zh.js');
const enSrc = readRepo('src/client/021-s2.2-i18n-en.js');
const client = readRepo('lib/client.js');

check('③ store：state 有 buildInfo；refreshBuildInfo 调宿主 ping 并写入 buildInfo，copyDiagnostics 调剪贴板并回报 lastMsg',
  base.includes('buildInfo:null')
    && settingsStore.includes('function refreshBuildInfo(force)') && settingsStore.includes('rpc("ping", {})')
    && settingsStore.includes('set({ buildInfo: bi })')
    && settingsStore.includes('function copyDiagnostics()') && settingsStore.includes('navigator.clipboard.writeText(text)')
    && settingsStore.includes('set({ lastMsg: t("diag.copied") })') && settingsStore.includes('t("diag.copyFailed")'),
  '');
check('④ store：setPanel 打开时、checkIsCcMode 成功时、设置页挂载时都触发 refreshBuildInfo；049 把新动作挂到 store 上',
  nav.includes('refreshBuildInfo();') && push.includes('try{ refreshBuildInfo(); }catch(e){}')
    && settings.includes('store.refreshBuildInfo(true)')
    && libStore.includes('refreshBuildInfo:refreshBuildInfo, copyDiagnostics:copyDiagnostics'),
  '');
check('⑤ 展示：工坊标题徽章与胶囊都显示 v<build>；磁盘版本 ≠ 运行版本时工坊标题栏显示重启提示（data-cc-stale-build）',
  workshop.includes('t("panel.badge") + ((s.buildInfo && s.buildInfo.build) ? " · v" + s.buildInfo.build : "")')
    && workshop.includes('data-cc-stale-build') && workshop.includes('t("build.stale")')
    // 0.47.1：胶囊右侧元信息改为片段数组拼接（空卡名不再留下孤立分隔点），版本片段仍以 v<build> 进入。
    && capsule.includes('metaParts.push("v"+s.buildInfo.build)') && capsule.includes('metaParts.join(" · ")'),
  '');
check('⑥ 设置页：显示当前 build 与磁盘版本 + 重启提示，提供「复制诊断信息」按钮（调 store.copyDiagnostics）',
  settings.includes('t("settings.log.buildInfo")') && settings.includes('t("settings.log.copyDiag")')
    && settings.includes('store.copyDiagnostics()') && settings.includes('buildInfo.needsReload'),
  '');
check('⑦ 诊断信息脱敏：文本含 build / 磁盘版本 / 是否需重启 / 平台 / 运行模式 / 目录占位符与脱敏说明；不拼接本机绝对路径、会话 id 或卡片内容',
  settingsStore.includes('t("diag.title")') && settingsStore.includes('t("diag.diskVersion")')
    && settingsStore.includes('t("diag.needsReload")') && settingsStore.includes('t("diag.platform")')
    && settingsStore.includes('t("diag.mode")') && settingsStore.includes('t("diag.modeCc")')
    && settingsStore.includes('<DSH_HOME>/cc-drafts · <DSH_HOME>/cc-library · <DSH_HOME>/cc-groups · <DSH_HOME>/cc-books')
    && settingsStore.includes('t("diag.footer")')
    && !/buildDiagnosticText[\s\S]{0,1200}(sessionId|homedir\(|dataRoots\(|draft\.data\.name)/.test(settingsStore),
  '');
check('⑧ 两套词表都带新键（build.stale / settings.log.copyDiag / settings.log.buildInfo / diag.*），全量构建产物 lib/client.js 已同步',
  ['build.stale', 'settings.log.copyDiag', 'settings.log.buildInfo', 'diag.title', 'diag.build', 'diag.diskVersion',
    'diag.needsReload', 'diag.platform', 'diag.mode', 'diag.modeCc', 'diag.modeNormal', 'diag.dataDirs', 'diag.footer',
    'diag.copied', 'diag.copyFailed', 'diag.yes', 'diag.no'].every(k => zhSrc.includes('"' + k + '"') && enSrc.includes('"' + k + '"'))
    && client.includes('function refreshBuildInfo(force)') && client.includes('function copyDiagnostics()')
    && client.includes('data-cc-stale-build') && client.includes('t("settings.log.copyDiag")'),
  '');
check('⑨ 宿主可读性：shared 里 HOST_BUILD 是模块加载时版本、buildInfoPayload 每次读盘比较；dispatch 的 ping 带 buildInfo、cc_logDump 复用 readInstalledVersion',
  readRepo('lib/host/shared.js').includes('const HOST_BUILD = readInstalledVersion()')
    && readRepo('lib/host/shared.js').includes('buildInfoOf(HOST_BUILD, readInstalledVersion())')
    && readRepo('lib/host/dispatch.js').includes('let pkgVersion = readInstalledVersion()')
    && readRepo('lib/host/dispatch.js').includes('buildInfo: buildInfoPayload()'),
  '');

finish();
