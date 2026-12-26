/**
 * 宿主半的共享底座（0.36.0，MODULARIZATION M1 第 1 批从 lib/index.js 搬出）。
 *
 * 这里只放**横跨所有端点**、且**与工具半刻意同构**的纯函数 / IO 原语：
 *   · 时间与落盘根（nowSec / dataRoots 家族）—— 每个域都要拼路径；
 *   · 原子写（writeFileAtomic*）—— 半截 JSON 会让卡「从侧栏消失」且无 .bak；
 *   · 内容指纹（stableJson / cardFingerprint / draftContentFingerprint）—— 「这次写入有没有真的改变内容」。
 *
 * ⚠️ 这些函数体与工具半（`lib/agent-runtime.js`）**逐字同构**，`tests/io-safety.test.mjs`、
 * `tests/data-root.test.mjs` 逐项比对。搬动时不要顺手「优化」—— 两边算出的指纹/路径差一个字符，
 * 就是「模型锁了宿主看不见」这类线上事故（0.29.5 审计）。
 *
 * ⚠️ 本文件不 import 任何 dsh 包（宿主半只许 `node:` 与相对路径）。
 */
import { readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { homedir } from "node:os";

function nowSec(){ return Math.floor(Date.now()/1000); }

// —— RPC 结果信封（0.36.0 第 2 批从 lib/index.js 移入）——
// 所有端点与 st.js 的探测/导入都靠这两个构造返回；`fail` 的 code 恒为 "internal"，
// 真实错误码放在 `details.code`（线协议契约，`tests/rpc-channel.test.mjs` 钉住）。
function ok(value){ return { ok:true, value }; }
function fail(code, message, details={}){
  return { ok:false, error:{ code:"internal", message, details:{...details, code} } };
}

// —— 落盘根（0.3.6 起统一）：DSH_HOME 优先，homedir()/.dsh 兜底 ——
// 预设目录一直走这里；草稿与角色库在 0.3.5 及以前写死 homedir()/.dsh，现在统一到同一套根，
// 但**读盘必须回退旧根** —— 否则自定义了 DSH_HOME 的用户升级后会看到「草稿和角色卡全没了」。
function legacyDshHomeDir(){
  try{ return join(homedir(), ".dsh"); }catch{ return join(process.cwd(), ".dsh"); }
}
function dshHomeDir(){
  const env = process.env.DSH_HOME;
  if(typeof env === "string" && env.trim().length > 0) return env.trim();
  return legacyDshHomeDir();
}
/**
 * 某个子目录的候选根：`[主根, 旧根]`。写盘只写 candidates[0]，读盘依次回退。
 * `DSH_HOME` 未设置时两个根是同一个目录 → 去重成一条，**默认安装的行为与 0.3.5 完全一致**。
 *
 * `CC_NO_LEGACY_ROOTS=1` 时**只返回主根**（0.37.0）：给真机隔离实测用 —— `dsh_web_isolated_login`
 * 把 `DSH_HOME` 指到临时目录，但旧根回退会让隔离实例读到**真实用户**的组/卡，
 * 而删除类操作（`deleteGroupFile` / `deleteLibraryEntry` / `clearDraftLockSync`）会删两个根。
 * ⚠️ 刻意不用「设了 `DSH_HOME` 就禁用回退」：那会破坏「升级后还能读到旧卡」的既有行为
 * （用户把 `DSH_HOME` 指到新位置时，老数据仍在 `~/.dsh`）。函数体与 `lib/agent-runtime.js` 逐字同构。
 */
function dataRoots(sub){
  const primary = join(dshHomeDir(), sub);
  if(process.env.CC_NO_LEGACY_ROOTS === "1") return [primary];   // 严格隔离：不回退旧根
  const legacy = join(legacyDshHomeDir(), sub);
  return primary === legacy ? [primary] : [primary, legacy];
}

/**
 * 原子写（0.29.5 审计 P1）：`.tmp` + rename，读盘侧永远不会看到半截文件。
 *
 * 为什么必须：半截 JSON 会被读盘侧的 `catch{}` 静默跳过 —— 表现就是「那张卡从侧栏消失了」，
 * 且没有 .bak 可捞。Windows 上 rename 覆盖已存在文件是允许的（MoveFileEx REPLACE_EXISTING），
 * 不需要先 unlink。写失败时清掉 tmp 再抛。与 lib/agent-runtime.js 的两个同名函数**逐字同构**。
 */
function writeFileAtomicSync(file, text){
  const tmp = file + ".tmp";
  writeFileSync(tmp, text, "utf8");
  try{ renameSync(tmp, file); }
  catch(e){ try{ unlinkSync(tmp); }catch{} throw e; }
}
async function writeFileAtomic(file, text){
  const tmp = file + ".tmp";
  await writeFile(tmp, text, "utf8");
  try{ await rename(tmp, file); }
  catch(e){ try{ await unlink(tmp); }catch{} throw e; }
}

/** 卡片内容指纹（忽略 modification_date）：判断「这次写入到底有没有真的改变内容」（N4，与工具半同构）。 */
function cardFingerprint(draft){
  try{
    const d = JSON.parse(JSON.stringify((draft && draft.data) ? draft.data : {}));
    delete d.modification_date;
    return JSON.stringify(d);
  }catch{ return ""; }
}
/**
 * 稳定 JSON（0.25.4）：递归按键名排序、数组保序、`undefined` 按 `null` 处理。
 *
 * 两半的「内容指纹」必须**逐字节同构**：库卡文件与草稿槽是两次独立写入，字段顺序不保证一致，
 * 直接用 JSON.stringify 会让同一份卡算出两个指纹（客户端那边是 `lib/client.js` 的 `stableJson`，
 * 同一套实现；`tests/fingerprint-parity.test.mjs` 会逐字比对两半的输出）。
 */
function stableJson(v){
  if(v === null || typeof v !== "object") return JSON.stringify(v === undefined ? null : v);
  if(Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
  const keys = Object.keys(v).filter(k => v[k] !== undefined).sort();
  return "{" + keys.map(k => JSON.stringify(k) + ":" + stableJson(v[k])).join(",") + "}";
}
/**
 * 草稿内容指纹（0.25.4）：整份卡（含 `spec` / `spec_version` / `data`），只摘掉
 * `data.modification_date` —— 宿主每次写草稿都刷新它，它不代表内容。
 * 客户端 `draftFingerprint` 用同一套算法；两边算出来的字符串必须完全相同。
 */
function draftContentFingerprint(draft){
  try{
    const copy = JSON.parse(JSON.stringify(draft || null));
    if(copy && copy.data && typeof copy.data === "object") delete copy.data.modification_date;
    return stableJson(copy);
  }catch{ return ""; }
}


// 0.44.0（Issue #21）：构建/安装版本信息，供客户端展示当前 build、提示「已安装新版本但未重载」与复制诊断信息。
// HOST_BUILD 在宿主模块加载时锁定 = 本进程实际运行的版本；每次 ping 再读一次磁盘 package.json 对比。
function readInstalledVersion(){
  try{ return String(JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version || ""); }catch{ return ""; }
}
const HOST_BUILD = readInstalledVersion();
/** 纯比较：只区分「运行 build」与「磁盘已装版本」是否不同；任一缺失不算需要重启。 */
function buildInfoOf(build, disk){
  return { build: build || null, diskVersion: disk || null, needsReload: !!(build && disk && build !== disk) };
}
function buildInfoPayload(){
  return Object.assign(buildInfoOf(HOST_BUILD, readInstalledVersion()), { platform: process.platform, node: process.version });
}

export { nowSec, ok, fail, legacyDshHomeDir, dshHomeDir, dataRoots,
  writeFileAtomicSync, writeFileAtomic, cardFingerprint, stableJson, draftContentFingerprint,
  readInstalledVersion, buildInfoOf, buildInfoPayload };
