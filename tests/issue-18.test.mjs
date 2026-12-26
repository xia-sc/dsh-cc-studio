/**
 * GitHub Issue #18 回归测试（0.42.6）。
 *
 * 现象：删除当前来源卡后回到空草稿，顶部黄色横幅写「去右侧『已存角色』载入」，
 *   但工坊里「已存角色」实际在左侧；文案还把删卡后的空草稿说成「无历史存档，可能是 host 重启后的新会话」。
 * 修法：`workshop.draft.fresh` 中英文改为中性原因 + 「已存角色」指引；0.47.0（Issue #32）再去掉方向词，
 * 改成「已存角色」列表（不依赖左右布局）。`isNew` 分支照旧渲染这条横幅。
 *
 * 运行：node tests/issue-18.test.mjs   （全绿退出码 0）
 */
import { check, finish, readRepo } from './harness.mjs';

const zhSrc = readRepo('src/client/020-s2.1-i18n-zh.js');
const enSrc = readRepo('src/client/021-s2.2-i18n-en.js');
const client = readRepo('lib/client.js');
const panelSrc = readRepo('src/client/079-s7.10-workshop-group.js');

function copyOf(src, key) {
  const m = src.match(new RegExp('"' + key.replace(/\./g, '\\.') + '"\\s*:\\s*"([^"]*)"'));
  return m ? m[1] : '';
}
const zh = copyOf(zhSrc, 'workshop.draft.fresh');
const en = copyOf(enSrc, 'workshop.draft.fresh');

check('① 中文横幅使用中性措辞，不再依赖左右方向词（保留「已存角色」指引）',
  zh.includes('「已存角色」') && !zh.includes('左侧') && !zh.includes('右侧'), zh.slice(0, 80));
check('② 英文横幅同样为中性措辞，不再写 on the left / on the right',
  /Saved Characters/i.test(en) && !/on the left/i.test(en) && !/on the right/i.test(en), en.slice(0, 80));
check('③ 中文原因中性：覆盖新建、删除当前卡与 host 重启，不再说「无历史存档」',
  zh.includes('新建') && zh.includes('删除当前卡') && zh.includes('host 重启') && !zh.includes('无历史存档'), zh.slice(0, 100));
check('④ 英文原因同样中性：creating a new card / deleting the current one / host restart，不再写 no saved history',
  /creating a new card/i.test(en) && /deleting the current one/i.test(en) && /host restart/i.test(en) && !/no saved history/i.test(en), en.slice(0, 100));
check('⑤ 构建产物 lib/client.js 已同步中英文新文案',
  client.includes('"' + zh + '"') && client.includes('"' + en + '"'), '');
check('⑥ 空草稿 isNew 横幅仍使用 workshop.draft.fresh（文案改的是这条真实渲染路径）',
  /if\(st\.isNew\) return h\("div",\{[^\n]*t\("workshop\.draft\.fresh"\)\)/.test(panelSrc)
  && /if\(st\.isNew\) return h\("div",\{[^\n]*t\("workshop\.draft\.fresh"\)\)/.test(client), '');
check('⑦ 已恢复提示保持独立（recovered 分支仍在 isNew 之后）',
  /if\(st\.recovered\)\{/.test(panelSrc) && /if\(st\.recovered\)\{/.test(client), '');

finish();
