/**
 * 宿主半的诊断日志 IO 层（0.36.0，MODULARIZATION M1 第 1 批从 lib/index.js 搬出）。
 *
 * 分工（0.28.0 起就是这样，只是那时两个文件都叫 index.js / log.js）：
 *   · 判定（等级 / 脱敏 / 行格式 / 是否滚动）全在 `lib/log.js` —— 纯函数、有测试、两半共用；
 *   · **IO 与环形缓冲**在这一层：落盘 `<主根>/cc-logs/`、`cc-studio.log`（超过 512KB 滚成 `.1`）、
 *     `settings.json`（用户选的等级），内存另留最近 `LOG_BUFFER_MAX` 条供「导出日志」用；
 *   · 端点（`cc_log` / `cc_setLogLevel` / `cc_getLogLevel` / `cc_logDump`）仍在 `lib/index.js`，
 *     第 2 批才搬（它们要放信封与响应组装）。
 *
 * 铁律：**任何 IO 失败都吞掉**（日志坏掉不能让插件跟着坏）；**只记结构**（端点 / id / 错误码 / 耗时），
 * 卡名与正文绝不进来（见 `lib/log.js` 的 `sanitizeLogData`）。
 *
 * ⚠️ 文件名刻意叫 log-io.js 而不是 log.js：`lib/log.js` 已经是纯判定层，同名会让 import 看起来像环路。
 */
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { dataRoots } from "./shared.js";
import { parseLogSettings, serializeLogSettings, normalizeLogLevel, shouldLog,
  formatLogLine, shouldRotate, LOG_BUFFER_MAX } from "../log.js";

function logDir(){ return dataRoots("cc-logs")[0]; }
function logFilePath(){ return join(logDir(), "cc-studio.log"); }
function logSettingsPath(){ return join(logDir(), "settings.json"); }
function logBuffer(){
  if(!globalThis.__CC_LOG_BUF__) globalThis.__CC_LOG_BUF__ = [];
  return globalThis.__CC_LOG_BUF__;
}
function readLogLevel(){
  try{ return parseLogSettings(readFileSync(logSettingsPath(), "utf8")); }catch{ return { level: "info" }; }
}
/** 当前生效等级（进程内缓存：appendLog 可能每秒被调用，别每次都读盘）。 */
function currentLogLevel(){
  if(!globalThis.__CC_LOG_LEVEL__) globalThis.__CC_LOG_LEVEL__ = readLogLevel().level;
  return globalThis.__CC_LOG_LEVEL__;
}
function writeLogLevel(level){
  try{
    mkdirSync(logDir(), { recursive: true });
    writeFileSync(logSettingsPath(), serializeLogSettings(level), "utf8");
    globalThis.__CC_LOG_LEVEL__ = normalizeLogLevel(level, "info");
    return true;
  }catch{ return false; }
}
/** 追加一条日志（等级不够直接返回；IO 失败静默）。 */
function appendLog(level, src, event, data){
  try{
    if(!shouldLog(currentLogLevel(), level)) return;
    const line = formatLogLine({ level: level, src: src, event: event, data: data });
    try{
      mkdirSync(logDir(), { recursive: true });
      const f = logFilePath();
      try{ if(shouldRotate(statSync(f).size)){ try{ unlinkSync(f + ".1"); }catch{} renameSync(f, f + ".1"); } }catch{}
      appendFileSync(f, line + "\n", "utf8");
    }catch{}
    const buf = logBuffer();
    buf.push(line);
    if(buf.length > LOG_BUFFER_MAX) buf.splice(0, buf.length - LOG_BUFFER_MAX);
  }catch{}
}

export { logDir, logFilePath, logSettingsPath, logBuffer,
  readLogLevel, currentLogLevel, writeLogLevel, appendLog };
