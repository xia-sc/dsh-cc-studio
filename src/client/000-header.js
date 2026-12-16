/**
 * @xia-sc/dsh-cc-studio — browser half
 * ⚠️ 本文件是**拼接产物**：由 `src/client/*.js` 按文件名顺序拼接而成（`npm run build:client`）。改代码请改 `src/client/`，别手改 `lib/client.js`。
 * 融合形态：dock 胶囊常驻（默认收起）+ 点击展开为 overlay 工坊（侧边按需展开/全屏沉浸）
 * 仅 require seed 词 react / cordis 等；客户端源码是一个共享作用域的 closure factory。
 *
 * ── 文件地图（改之前先看这里；用标记定位，不写行号，永不失效）──
 *   定位：`src/client/` 里按 `S7.3` 找（`node scripts/read-section.mjs S7.3` 直接打印那一段）
 *   [S1] 基础设施 · [S2] i18n 词表 · [S3] 纯函数 · [S4] createStore · [S5] 样式/探测/hooks
 *   [S6] Capsule · [S7] Workshop · [S8] SettingsView · [S9] apply
 *   子键：[S2.1-2.2] 词表 · [S4.1-4.10] store · [S5.1-5.3] 样式/探测/hooks · [S7.1-7.10] 工坊
 *   改界面先看根目录 CLIENT-MAP.md：只读相关子键那 100–500 行，别通读整个产物。
 *
 * ⚠️ 分区标记的顺序与齐全由 `tests/sections.test.mjs` 钉住。
 */
window.__ModuleLoader__.load({
  id: "@xia-sc/dsh-cc-studio", // 必须等于宿主图里的包名（dsh-client-modules 会精确匹配，写错抛 "loaded without registering"）
  factory: (require) => {
