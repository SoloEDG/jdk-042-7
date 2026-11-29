/**
 * 端到端：从完整演出文档 → 编译编舞 → 结构声缓冲（模拟 AudioContext 接口），
 * 验证多冲击共享结构、尾振延伸、频段/精度可调、接触麦切换。
 */
import { createDocument } from '../src/shared/defaults';
import { compileShow } from '../src/features/choreography/model/compile';
import { buildPlateModel } from '../src/features/structural/lib/model';
import { planToImpacts, buildStructuralBuffer } from '../src/features/structural/lib/audio';
import { renderStructural } from '../src/features/structural/lib/respond';

// 最小 AudioContext 替身（仅实现离线路径用到的接口）
class FakeBuffer {
  readonly numberOfChannels = 1;
  readonly length: number; readonly sampleRate: number;
  private data = new Float32Array(0);
  constructor(channels: number, length: number, sampleRate: number) { this.length = length; this.sampleRate = sampleRate; void channels; }
  getChannelData() { if (!this.data.length) this.data = new Float32Array(this.length); return this.data; }
  copyToChannel() { /* noop */ }
}
const ctx = { sampleRate: 22050, createBuffer: (c: number, l: number, sr: number) => new FakeBuffer(c, l, sr) } as unknown as BaseAudioContext;

const doc = createDocument();
const plan = compileShow(doc);
const impacts = planToImpacts(plan);
console.log('演出时长:', plan.duration.toFixed(2), 's  冲击(翻转)数:', impacts.length);
if (impacts.length !== plan.events.length) throw new Error('每个翻转应对应一次结构冲击');
if (impacts.some(i => i.time < 0 || i.cell < 0 || i.cell > 383)) throw new Error('冲击时刻/圆片编号非法');

const built = buildStructuralBuffer(ctx, doc.structural, plan);
console.log('结构缓冲样本数:', built.buffer.length, ' 渲染时长:', built.duration.toFixed(2), 's  模态数:', built.modeCount);
// 尾振从最后一个冲击起算覆盖 tailSeconds（演出末尾可能还有 hold 驻留）
const lastImpact = impacts.reduce((mx, i) => Math.max(mx, i.time), 0);
if (!(built.duration >= lastImpact + doc.structural.tailSeconds - 0.01)) throw new Error('导出未覆盖最后冲击后的完整尾振');
console.log('最后冲击:', lastImpact.toFixed(2), 's + 尾振', doc.structural.tailSeconds, 's =', (lastImpact + doc.structural.tailSeconds).toFixed(2), 's');

// 尾振确实衰减到接近静默
const data = built.buffer.getChannelData(0);
const tailRms = (from: number, to: number) => { let s = 0; for (let i = from; i < to; i++) s += data[i] * data[i]; return Math.sqrt(s / (to - from)); };
const head = tailRms(Math.floor(0.5 * ctx.sampleRate), Math.floor(1.0 * ctx.sampleRate));
const tail = tailRms(data.length - Math.floor(0.3 * ctx.sampleRate), data.length);
console.log('中段 RMS=', head.toExponential(2), ' 末端 RMS=', tail.toExponential(2));
if (!(tail < 0.05 * head)) throw new Error('尾振未充分衰减');

// 频段/精度可调改变模型
const finer = buildPlateModel({ ...doc.structural, nx: 14, ny: 12 });
const coarse = buildPlateModel({ ...doc.structural, nx: 6, ny: 5 });
console.log('粗网格可信截止=', coarse.trustFrequency.toFixed(0), 'Hz 细网格=', finer.trustFrequency.toFixed(0), 'Hz');
if (!(finer.trustFrequency > coarse.trustFrequency)) throw new Error('提高精度应抬升可信截止频率');

// 接触麦切换产生不同缓冲
const other = renderStructural(doc.structural, { impacts, sampleRate: ctx.sampleRate, duration: plan.duration, micId: doc.structural.mics[1].id, model: built.model });
let diff = 0; const n = Math.min(other.samples.length, data.length);
for (let i = 0; i < n; i++) diff = Math.max(diff, Math.abs(other.samples[i] - data[i]));
if (diff === 0) throw new Error('切换接触麦应改变输出');
console.log('接触麦 A/B 最大样本差:', diff.toExponential(2));

console.log('\n端到端链路验证通过 ✓');
