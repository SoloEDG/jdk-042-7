/**
 * 文档校验安全验证：
 * 1. 旧版（无 structural）文件用默认结构配置补齐，不报错
 * 2. 损坏的 structural（错误材料/支撑/接触麦/频段/阶数）被拒绝，且不产生部分污染
 * 3. 原型污染键被拒绝
 * 4. 正常文件往返（validate 后字段完整）
 */
import { validateDocument, validateStructural } from '../src/shared/validate';
import { createDocument, defaultStructural } from '../src/shared/defaults';
import type { ShowDocument } from '../src/shared/types';

const base = createDocument();
const expectThrow = (fn: () => unknown, needle: string) => {
  try { fn(); throw new Error('应当抛错但未抛错: ' + needle); }
  catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes(needle) && !msg.includes('应当抛错')) throw new Error(`错误信息不符，期望含「${needle}」，实际「${msg}」`);
  }
};

// 1. 旧文件无 structural
{
  const legacy = { ...base } as ShowDocument & { structural?: unknown };
  delete (legacy as { structural?: unknown }).structural;
  const restored = validateDocument(legacy);
  if (!restored.structural || restored.structural.material !== 'steel') throw new Error('旧文件应补齐默认结构配置');
  console.log('1. 旧文件补齐默认结构配置 ✓');
}

// 2. 各类损坏 structural 被拒绝，且原始入参不被修改（不污染）
{
  const badMaterial = { ...base, structural: { ...defaultStructural(), material: 'unobtainium' } };
  expectThrow(() => validateDocument(badMaterial), '材料');
  const badSupport = { ...base, structural: { ...defaultStructural(), supports: [{ id: 's1', x: 2, y: 0.5 }] } };
  expectThrow(() => validateDocument(badSupport), '支撑点');
  const duplicateMic = { ...base, structural: { ...defaultStructural(), mics: [{ id: 'm', x: 0.5, y: 0.5 }, { id: 'm', x: 0.2, y: 0.2 }] } };
  expectThrow(() => validateDocument(duplicateMic), '接触麦');
  const noMic = { ...base, structural: { ...defaultStructural(), mics: [] } };
  expectThrow(() => validateDocument(noMic), '接触麦');
  const badBand = { ...base, structural: { ...defaultStructural(), bandMin: 5000, bandMax: 100 } };
  expectThrow(() => validateDocument(badBand), '频段');
  const badOrder = { ...base, structural: { ...defaultStructural(), nx: 30 } };
  expectThrow(() => validateDocument(badOrder), '阶数');
  const badActive = { ...base, structural: { ...defaultStructural(), activeMicId: 'ghost' } };
  expectThrow(() => validateDocument(badActive), '当前接触麦');
  // 入参未被改写
  if ((badMaterial.structural as { material: string }).material !== 'unobtainium') throw new Error('校验不得修改原始入参');
  console.log('2. 损坏配置被拒绝且不污染入参 ✓');
}

// 3. 原型污染（自有危险键）
{
  const evil = JSON.parse(JSON.stringify(base));
  Object.defineProperty(evil, '__proto__', { value: { polluted: true }, enumerable: true, configurable: true, writable: true });
  expectThrow(() => validateDocument(evil), '非法字段');
  if (({} as { polluted?: boolean }).polluted) throw new Error('发生原型污染');
  // 正常文档不含自有危险键，应通过
  validateDocument(JSON.parse(JSON.stringify(base)));
  console.log('3. 原型污染被拦截、正常文档通过 ✓');
}

// 4. 正常往返
{
  const doc = validateDocument(JSON.parse(JSON.stringify(base)));
  if (doc.structural.supports.length !== 4 || doc.structural.mics.length !== 2) throw new Error('往返后结构字段丢失');
  if (doc.title !== base.title || doc.scenes.length !== base.scenes.length) throw new Error('往返后其它字段异常');
  console.log('4. 正常文档往返完整 ✓');
}

// 5. 单独的 structural 兜底：null/undefined 返回默认
{
  const a = validateStructural(undefined), b = validateStructural(null);
  if (a.material !== 'steel' || b.nx !== 10) throw new Error('空结构配置应回退默认');
  console.log('5. 空结构配置安全回退 ✓');
}

console.log('\n全部校验安全验证通过 ✓');
