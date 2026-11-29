/**
 * 结构声响应验证：
 * A. 反相冲击点对在目标模态（窄带隔离、且接触麦非节点）上显著抵消
 * B. 暂停定位渲染与从头渲染在重叠区间样本一致（尾振可复现）
 * C. 尾振指数衰减，导出长度包含完整衰减
 * D. 多次渲染完全确定
 * E. 接触麦位置改变输出
 */
import { buildPlateModel, cellToPanel } from '../src/features/structural/lib/model';
import { renderStructural, type StructuralImpact } from '../src/features/structural/lib/respond';
import { defaultStructural } from '../src/shared/defaults';

const sr = 22050;
const base = defaultStructural();
const model = buildPlateModel(base);
const rms = (x: Float32Array, from = 0, to = x.length) => {
  let s = 0; for (let i = from; i < to; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, to - from));
};
const mic = base.mics[0];

// 在【同一个窄带模型】上，选接触麦非节点的模态，并据该模型振型找反相/同相点对。
// 先在较宽频段选目标模态，再用只含该单一模态的极窄频段隔离，做干净的抵消验证。
const probeModel = buildPlateModel({ ...base, bandMin: 120, bandMax: 260 });
const mic0 = base.mics[0];
const target = probeModel.modes.find(m => m.inBand && !m.truncated && Math.abs(m.shape(mic0.x, mic0.y)) > 0.3)!;
if (!target) throw new Error('窄带内未找到接触麦非节点的模态');
// 极窄频段：卡在相邻模态之间，只保留目标模态
const narrow = { ...base, bandMin: target.frequency * 0.97, bandMax: target.frequency * 1.03 };
const narrowModel = buildPlateModel(narrow);
const targetN = narrowModel.modes.find(m => m.inBand)!;
if (narrowModel.bandModes !== 1) throw new Error(`极窄频段应只含 1 个模态，实际 ${narrowModel.bandModes}`);
const phi = Array.from({ length: 384 }, (_, c) => { const p = cellToPanel(c); return targetN.shape(p.xi, p.eta); });
let pair: { pos: number; neg: number } | null = null;
for (let i = 0; i < 384 && !pair; i++) for (let j = i + 1; j < 384; j++) {
  if (Math.abs(phi[i]) > 0.5 && Math.abs(phi[j]) > 0.5 && Math.abs(phi[i] + phi[j]) / (Math.abs(phi[i]) + Math.abs(phi[j])) < 0.1) { pair = { pos: i, neg: j }; break; }
}
if (!pair) throw new Error('未找到反相点对');
let same = pair.neg;
for (let k = 0; k < 384; k++) if (Math.sign(phi[k]) === Math.sign(phi[pair.neg]) && Math.abs(phi[k]) > 0.5 && k !== pair.neg) { same = k; break; }
console.log('目标模态 f=', targetN.frequency.toFixed(1), 'Hz 反相对:', pair, '同相点:', same, ' 麦振型=', targetN.shape(mic.x, mic.y).toFixed(3));

const t0 = 0.3;
const duration = 2.5;
const wFrom = Math.floor((t0 + 0.05) * sr), wTo = Math.floor((t0 + 1.5) * sr);
const cancelImpacts: StructuralImpact[] = [{ time: t0, cell: pair.pos }, { time: t0, cell: pair.neg }];
const reinforceImpacts: StructuralImpact[] = [{ time: t0, cell: pair.neg }, { time: t0, cell: same }];
const rmsCancel = rms(renderStructural(narrow, { impacts: cancelImpacts, sampleRate: sr, duration, model: narrowModel, micId: mic.id }).samples, wFrom, wTo);
const rmsReinforce = rms(renderStructural(narrow, { impacts: reinforceImpacts, sampleRate: sr, duration, model: narrowModel, micId: mic.id }).samples, wFrom, wTo);
console.log('[窄带] 反相 RMS=', rmsCancel.toExponential(2), ' 同相 RMS=', rmsReinforce.toExponential(2), ' 比值=', (rmsCancel / rmsReinforce).toFixed(3));
if (!(rmsCancel < 0.3 * rmsReinforce)) throw new Error('目标模态上反相冲击未显著抵消');

// B. 暂停定位 vs 从头播放
const impacts2: StructuralImpact[] = [{ time: 0.2, cell: 50 }, { time: 0.8, cell: 200 }];
const full = renderStructural(base, { impacts: impacts2, sampleRate: sr, duration: 2, model });
const seek = renderStructural(base, { impacts: impacts2, sampleRate: sr, duration: 2, startTime: 0.7, model });
let maxDiff = 0;
const overlap = Math.min(seek.samples.length, full.samples.length - Math.floor(0.7 * sr));
for (let i = 0; i < overlap; i++) maxDiff = Math.max(maxDiff, Math.abs(seek.samples[i] - full.samples[i + Math.floor(0.7 * sr)]));
console.log('定位/从头 重叠区间最大差异:', maxDiff.toExponential(2));
if (maxDiff > 1e-4) throw new Error('暂停定位与从头播放尾振不一致');

// C. 尾振衰减与完整导出
const tail = renderStructural(base, { impacts: [{ time: 0.1, cell: 100 }], sampleRate: sr, duration: 1, model });
const early = rms(tail.samples, Math.floor(0.15 * sr), Math.floor(0.3 * sr));
const late = rms(tail.samples, tail.samples.length - Math.floor(0.2 * sr), tail.samples.length);
console.log('尾振 早期RMS=', early.toExponential(2), ' 末端RMS=', late.toExponential(2), ' 渲染时长=', tail.renderedDuration.toFixed(2), 's');
if (!(late < 0.05 * early)) throw new Error('尾振未充分衰减或导出未覆盖衰减');
if (!(tail.renderedDuration >= 0.1 + base.tailSeconds - 1e-6)) throw new Error('导出长度未包含完整尾振');

// D. 确定性
const again = renderStructural(base, { impacts: [{ time: 0.1, cell: 100 }], sampleRate: sr, duration: 1, model });
let nondet = 0; for (let i = 0; i < again.samples.length; i++) nondet = Math.max(nondet, Math.abs(again.samples[i] - tail.samples[i]));
if (nondet !== 0) throw new Error('同输入渲染不确定');
console.log('渲染确定性 ✓');

// E. 接触麦位置影响输出：两路波形不同（用逐样本差异 + 相关系数，而非总能量）
const micA = renderStructural(base, { impacts: [{ time: 0.1, cell: 100 }, { time: 0.6, cell: 300 }], sampleRate: sr, duration: 1.5, micId: base.mics[0].id, model });
const micB = renderStructural(base, { impacts: [{ time: 0.1, cell: 100 }, { time: 0.6, cell: 300 }], sampleRate: sr, duration: 1.5, micId: base.mics[1].id, model });
let dot = 0, na = 0, nb = 0, absDiff = 0;
for (let i = 0; i < micA.samples.length; i++) { const x = micA.samples[i], y = micB.samples[i]; dot += x * y; na += x * x; nb += y * y; absDiff += Math.abs(x - y); }
const correlation = dot / Math.sqrt(na * nb + 1e-30);
console.log('两路接触麦波形相关系数=', correlation.toFixed(4), ' 平均绝对差=', (absDiff / micA.samples.length).toExponential(2));
if (correlation > 0.999) throw new Error('不同接触麦位置应输出不同结构声（波形应不同）');

console.log('\n全部响应合成验证通过 ✓');
