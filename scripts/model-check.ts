/**
 * 结构模型物理验证（Node 下运行，经 esbuild 打包）：
 * 1. 频率为实正值且升序
 * 2. 自由板含 3 个严格零刚体模态（平移 + 两方向转动）
 * 3. 点支撑抬升刚体模态，支撑点振型接近零
 * 4. 细化基函数后低频共振峰收敛，trustFrequency 随阶数上升
 * 5. 同频两冲击在固定模态上可相消/相长（相位叠加而非音量相加）
 * 6. 材料频谱符合板弯曲标度 f∝√(E/ρ)/h
 * 7. 粗网格高频段被标注截断不可信
 * 8. 移动支撑改变频谱
 */
import { buildPlateModel, cellToPanel } from '../src/features/structural/lib/model';
import { defaultStructural } from '../src/shared/defaults';
import type { StructuralConfig } from '../src/shared/types';

function approx(x: number, y: number, tol: number) {
  const den = Math.max(1, Math.abs(x), Math.abs(y));
  return Math.abs(x - y) / den < tol;
}
const base = defaultStructural();

// ---- 1：基本性质 ----
const model = buildPlateModel(base);
console.log('模态总数(<=bandMax*1.02):', model.keptModes, '频段内:', model.bandModes, '可信截止 Hz:', model.trustFrequency.toFixed(0));
console.log('前 10 阶频率 Hz:', model.modalFrequencies.slice(0, 10).map(f => f.toFixed(1)).join(', '));
const freqs = model.modes.map(m => m.frequency);
for (let i = 1; i < freqs.length; i++) if (freqs[i] < freqs[i - 1] * 0.999) throw new Error('频率未按升序排列');
if (model.modes.some(m => m.frequency <= 0)) throw new Error('出现非正频率模态');

// ---- 2：自由板 3 个严格零刚体模态 ----
const free: StructuralConfig = { ...base, supports: [] };
const freeModel = buildPlateModel(free);
const rigid = freeModel.modalFrequencies.slice(0, 3);
console.log('自由板前 3 阶(应近零):', rigid.map(f => f.toExponential(2)).join(', '));
if (rigid.some(f => f > 2)) throw new Error('自由板应包含 3 个近零刚体模态');
if (freeModel.modalFrequencies[3] < 5) throw new Error('自由板第 4 阶应为弹性模态');

// ---- 3：支撑抬升刚体模态，支撑点振型被压到接近零 ----
const supportedLow = model.modalFrequencies[0];
console.log('四点支撑基频 Hz:', supportedLow.toFixed(1));
if (supportedLow < 5) throw new Error('点支撑应消除零频刚体模态');
const support = base.supports[0];
const supportMotion = Math.max(...model.modes.slice(0, 6).map(m => Math.abs(m.shape(support.x, support.y))));
const freeMotion = Math.max(...model.modes.slice(0, 6).map(m => Math.abs(m.shape(0.5, 0.5))));
console.log('支撑点 |振型| 最大值:', supportMotion.toExponential(2), ' 板心参考:', freeMotion.toFixed(3));
if (supportMotion > 0.05 * Math.max(freeMotion, 1e-6)) throw new Error('支撑点位移未被有效约束');

// ---- 4：细化收敛 ----
function firstPeaks(nx: number, ny: number) {
  const m = buildPlateModel({ ...base, nx, ny });
  return m.modes.filter(x => x.frequency >= 20).slice(0, 4).map(x => x.frequency);
}
const coarse = firstPeaks(8, 6), fine = firstPeaks(12, 10), finer = firstPeaks(14, 12);
console.log('粗网格峰:', coarse.map(f => f.toFixed(1)).join(', '));
console.log('中网格峰:', fine.map(f => f.toFixed(1)).join(', '));
console.log('细网格峰:', finer.map(f => f.toFixed(1)).join(', '));
for (let i = 0; i < 4; i++) {
  if (!approx(fine[i], finer[i], 0.03)) throw new Error(`第 ${i + 1} 个共振峰在细化后未收敛（误差>3%）`);
  if (!approx(coarse[i], finer[i], 0.15)) throw new Error(`第 ${i + 1} 个共振峰粗网格偏差过大`);
}
const trust86 = buildPlateModel({ ...base, nx: 8, ny: 6 }).trustFrequency;
const trust1412 = buildPlateModel({ ...base, nx: 14, ny: 12 }).trustFrequency;
console.log('trust 8x6:', trust86.toFixed(0), 'Hz  trust 14x12:', trust1412.toFixed(0), 'Hz');
if (!(trust1412 > trust86)) throw new Error('细化后可信截止频率应升高');

// ---- 5：相位叠加——同频两冲击，固定模态上可相消/相长 ----
{
  const m = buildPlateModel({ ...base, nx: 12, ny: 10 });
  const mode = m.modes.find(x => x.frequency > 120 && x.frequency < 400 && !x.truncated)!;
  const phi = Array.from({ length: 384 }, (_, c) => { const p = cellToPanel(c); return mode.shape(p.xi, p.eta); });
  const a1 = phi[100], a2 = phi[200];
  console.log('同模态振型 φ1:', a1.toFixed(3), ' φ2:', a2.toFixed(3), ' 带符号和:', (a1 + a2).toFixed(3), ' 音量叠加:', (Math.abs(a1) + Math.abs(a2)).toFixed(3));
  let cancelled = false, reinforced = false;
  for (let c1 = 0; c1 < 384 && !(cancelled && reinforced); c1++) {
    const s1 = phi[c1];
    for (let c2 = c1 + 1; c2 < 384; c2++) {
      const s2 = phi[c2];
      if (Math.abs(s1) < 0.3 || Math.abs(s2) < 0.3) continue;
      if (Math.abs(s1 + s2) / (Math.abs(s1) + Math.abs(s2)) < 0.1) cancelled = true;
      if (Math.sign(s1) === Math.sign(s2)) reinforced = true;
    }
  }
  if (!cancelled || !reinforced) throw new Error('未找到可相消与可相长的冲击点对');
  console.log('存在反相抵消点对与同相增强点对 ✓');
}

// ---- 6：材料标度 f∝√(E/ρ)/h，同序号模态配对（自由板） ----
{
  const theory: Record<string, number> = { aluminum: 0.984, acrylic: 0.318, plywood: 0.642 };
  const spectra: Record<string, number[]> = {};
  for (const material of ['steel', 'aluminum', 'acrylic', 'plywood'] as const) {
    const freeM = buildPlateModel({ ...base, material, supports: [], nx: 10, ny: 8 });
    spectra[material] = freeM.modalFrequencies.filter(f => f > 5);
  }
  for (const material of ['aluminum', 'acrylic', 'plywood'] as const) {
    const ratio = spectra[material][0] / spectra.steel[0];
    console.log(`${material} 首弹性峰相对钢倍数=${ratio.toFixed(3)} 理论=${theory[material]}`);
    if (Math.abs(ratio - theory[material]) / theory[material] > 0.12) throw new Error(`${material} 频谱不符合板弯曲标度 √(E/ρ)`);
  }
}

// ---- 7：粗网格宽频段触发截断标注 ----
const coarseWide = buildPlateModel({ ...base, nx: 6, ny: 5, bandMax: 8000 });
console.log('粗网格宽频段 bandHasTruncated:', coarseWide.bandHasTruncated, ' trust:', coarseWide.trustFrequency.toFixed(0));
if (!coarseWide.bandHasTruncated) throw new Error('粗网格高频段应被标注为不可信');

// ---- 8：移动支撑改变频谱 ----
const moved = buildPlateModel({ ...base, supports: base.supports.map((s, i) => i === 0 ? { ...s, x: 0.45, y: 0.5 } : s) });
const refPeaks = model.modes.filter(x => x.frequency > 20).slice(0, 4).map(x => x.frequency);
const movedPeaks = moved.modes.filter(x => x.frequency > 20).slice(0, 4).map(x => x.frequency);
const diff = movedPeaks.map((f, i) => Math.abs(f - refPeaks[i]) / f);
console.log('移动支撑后前 4 峰相对变化:', diff.map(d => (d * 100).toFixed(1) + '%').join(', '));
if (Math.max(...diff) < 0.02) throw new Error('移动支撑应使至少部分共振峰明显变化');

console.log('\n全部物理验证通过 ✓');
