/**
 * GitHub Issue #24 回归测试（0.45.0）：canon 语义指纹 v2 + 旧 fp 兼容。
 *
 * 现象/根因：旧 canonFingerprint 把世界书条目 content 原文（含 @@depth / @@position / @@activate 装饰器行）计入指纹，
 *   只改装饰器 / 注入形态就触发 canon-stale；真正该失效的是五维或条目正文的语义变化。
 * 修法：v2 语义指纹对 content 先 stripDecorators；keys / constant 字段 / 插入顺序本就不计入；enabled / name 照旧计入。
 *   存量 v1 fp（f 前缀，无 v2-）仍可按旧算法匹配 → 升级不集体 stale；applyCanon 在旧 fp 仍与旧算法一致时顺手迁移到 v2。
 *   真正修改五维 / 条目正文时新旧算法都对不上 → 仍报 canon-stale warning。
 */
import { check, finish } from './harness.mjs';

const cons = await import('../lib/consistency.js');
const clone = (o) => JSON.parse(JSON.stringify(o));
const baseCard = () => ({ data: {
  extensions: { cc_world: { timeline: '很久以前，城里有一座旧钟楼。' } },
  character_book: { entries: [
    { name: '日常', content: '@@activate\n值守的人用热可可配交接班记录。', enabled: true, constant: true, keys: ['热可可'], insertion_order: 0 },
    { name: '地理', content: '@@depth 4\n旧校舍在小城北侧。', enabled: true, constant: false, keys: ['旧校舍'], insertion_order: 1 },
  ] },
} });
const RULES = [{ subject: '旧校舍', fact: '旧校舍在小城北侧，现在仍在使用。' }];
const hasStale = (card) => cons.auditCanon(card).issues.some(i => i.code === 'canon-stale');
const withCanon = (card, rules = RULES, opts = { explicit: true, loreEntry: false }) =>
  cons.applyCanon(card, { rules, source: 'model', explicit: !!opts.explicit, loreEntry: opts.loreEntry }, { loreEntry: false }).card;

const base = withCanon(baseCard());
const fp0 = cons.normalizeCanon(base).fp;
check('① setup：新写入的 canon 指纹为 v2 语义指纹（v2- 前缀），与 canonFingerprint 一致，未改内容时不 stale',
  /^v2-f/.test(fp0) && fp0 === cons.canonFingerprint(base) && !hasStale(base),
  JSON.stringify({ fp0, stale: hasStale(base) }));

// —— 只改元数据：keys / constant 字段 / 插入顺序 / 装饰器行 —— 都不再失效 ——
let c = clone(base); c.data.character_book.entries[1].keys.push('新实体词', '钟楼');
check('②a 只改 keys → 指纹不变、不报 canon-stale', cons.canonFingerprint(c) === fp0 && !hasStale(c), '');
c = clone(base); c.data.character_book.entries[1].constant = true;
check('②b 只改 constant 字段本身（不动正文装饰器）→ 指纹不变、不报 canon-stale', cons.canonFingerprint(c) === fp0 && !hasStale(c), '');
c = clone(base); c.data.character_book.entries[1].insertion_order = 9;
check('②c 只改插入顺序 → 指纹不变、不报 canon-stale', cons.canonFingerprint(c) === fp0 && !hasStale(c), '');
c = clone(base); c.data.character_book.entries[1].content = '@@depth 6\n旧校舍在小城北侧。';
check('②d 只改装饰器（@@depth 4 → @@depth 6）→ 语义相同、指纹不变、不报 canon-stale（Issue #24 的核心）',
  cons.canonFingerprint(c) === fp0 && !hasStale(c),
  JSON.stringify({ fp0, now: cons.canonFingerprint(c), stale: hasStale(c) }));
c = clone(base); c.data.character_book.entries[1].content = '@@position after_desc\n旧校舍在小城北侧。';
check('②e 装饰器种类变化（@@depth → @@position）也不 stale（注入形态不是事实）', cons.canonFingerprint(c) === fp0 && !hasStale(c), '');
c = clone(base); c.data.character_book.entries[0].content = '@@position after_desc\n值守的人用热可可配交接班记录。';
check('②f 常驻条目切换装饰器（@@activate → @@position）不改变语义指纹', !hasStale(c) && cons.canonFingerprint(c) === cons.canonFingerprint(base), '');

// —— 真实语义改动：仍触发 stale（安全不削弱）——
c = clone(base); c.data.character_book.entries[1].content = '@@depth 4\n旧校舍在上一次火灾中烧毁了。';
check('③a 真改条目正文 → 语义指纹变化并报 canon-stale（warning，不阻塞）',
  cons.canonFingerprint(c) !== fp0 && hasStale(c)
    && cons.auditCanon(c).issues.filter(i => i.code === 'canon-stale').every(i => i.level === 'warning'), '');
c = clone(base); c.data.extensions.cc_world.timeline = '遥远的未来，旧钟楼重新开始整点报时。';
check('③b 真改五维正文 → 仍报 canon-stale', hasStale(c), '');
c = clone(base); c.data.character_book.entries[1].name = '旧校舍';
check('③c 只改条目 name 仍参与指纹（实体名变化 → stale，需复核铁律是否对应）', hasStale(c), '');
c = clone(base); c.data.character_book.entries.push({ name: '新增设定', content: '@@depth 4\n钟楼地下室封存着一座校准井。', enabled: true, constant: false, keys: ['校准井'] });
check('③d 新增 enabled 条目 → 仍触发 canon-stale（防止新设定绕过铁律覆盖）', hasStale(c), '');
c = clone(base); c.data.character_book.entries[1].enabled = false;
check('③e 禁用条目（该设定不再注入）→ 仍触发 canon-stale', hasStale(c), '');

// —— 旧版（v1）存量 fp 兼容 ——
const legacyCard = clone(baseCard());
const legacyFp = cons.legacyCanonFingerprint(legacyCard);
legacyCard.data.extensions.cc_canon = { rules: RULES, source: 'model', at: 1, fp: legacyFp };
check('④a 旧算法指纹是无 v2- 前缀的 f…（模拟 ≤0.44.x 存量卡）',
  /^f[0-9a-z]+-\d+$/.test(legacyFp) && /^f/.test(cons.normalizeCanon(legacyCard).fp), legacyFp);
check('④b 旧 fp + 卡片未变 → canonFpFresh 为真、不报 stale（升级不集体 stale）',
  cons.canonFpFresh(legacyFp, legacyCard) === true && !hasStale(legacyCard), '');
c = clone(legacyCard); c.data.character_book.entries[1].keys.push('另一个触发词');
check('④c 旧 fp 下只改 keys → 仍不 stale（keys 旧算法也不计）', !hasStale(c), '');
c = clone(legacyCard); c.data.character_book.entries[1].content = '@@depth 4\n旧校舍已被拆除。';
check('④d 旧 fp 下真改正文 → 新旧算法都对不上 → 仍报 canon-stale', hasStale(c), '');
const migrated = cons.applyCanon(legacyCard, { rules: RULES, source: 'model' }, { loreEntry: false }).card;
const migratedFp = cons.normalizeCanon(migrated).fp;
check('④e 旧 fp 在卡片仍一致时再次 applyCanon（即使非 explicit）→ 指纹顺手升级为 v2 且不 stale',
  /^v2-f/.test(migratedFp) && !hasStale(migrated), migratedFp);
c = clone(migrated); c.data.character_book.entries[1].content = '@@depth 7\n旧校舍在小城北侧。';
check('④f 升级到 v2 后只改装饰器 → 不再 stale', cons.canonFingerprint(c) === migratedFp && !hasStale(c), '');
c = clone(migrated); c.data.character_book.entries[1].content = '@@depth 4\n旧校舍已经搬走了。';
check('④g 升级后真改正文 → 仍 stale', hasStale(c), '');

// —— 显式重传仍能消掉 stale，并写入 v2 ——
c = clone(base); c.data.character_book.entries[1].content = '@@depth 4\n旧校舍现在改名了。';
check('⑤a 语义改动后 stale 出现', hasStale(c), '');
const fixed = cons.applyCanon(c, { rules: RULES, source: 'model', explicit: true }, { loreEntry: false }).card;
check('⑤b 原样重传同一份 canon（显式确认）→ 指纹刷新为 v2、stale 消失', /^v2-f/.test(cons.normalizeCanon(fixed).fp) && !hasStale(fixed), '');

finish();
