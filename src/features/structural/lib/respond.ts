/**
 * 结构声时域响应合成
 * ------------------
 * 模态叠加法。每个结构模态 r 是一个带阻尼的二阶谐振子：
 *   q_r'' + 2σ_r q_r' + ω_r² q_r = Q_r(t)，Q_r 为各冲击在该模态上的广义力。
 * 多个冲击作用于同一块板，通过共享的模态坐标形成带相位的振动；
 * 接触麦位置 xm 处的响应 w(xm,t)=Σ_r φ_r(xm)·q_r(t)。
 * 因此两个冲击可在某模态上相消（φ 反相）或相长，绝非简单音量相加或外加混响。
 *
 * 冲击：半正弦力脉冲 f(t)=F·sin(πt/τ)（0≤t≤τ），在接触时刻 t0 激励。
 * 对脉冲做解析的冲量响应积分，得到每个谐振子在脉冲结束后的自由衰减表达式，
 * 保证暂停后定位播放与从头播放得到完全相同的尾振（系统是线性时不变的）。
 */
import type { StructuralConfig } from '../../../shared/types';
import { buildPlateModel, cellToPanel, type PlateModel } from './model';

export interface StructuralImpact {
  /** 冲击时刻 s（编舞中的真实接触时刻） */
  time: number;
  /** 圆片编号，决定冲击点 */
  cell: number;
  /** 力幅值缩放（默认 1） */
  gain?: number;
}

export interface StructuralRenderOptions {
  impacts: StructuralImpact[];
  /** 输出采样率 */
  sampleRate: number;
  /** 渲染起点 s（用于从暂停位置继续，仍包含此前冲击的尾振） */
  startTime?: number;
  /** 渲染总时长 s（不含自动尾振扩展） */
  duration: number;
  /** 接触麦编号覆盖（默认用 config.activeMicId） */
  micId?: string;
  /** 预构建模型（避免重复求解），否则内部构建 */
  model?: PlateModel;
}

export interface StructuralRenderResult {
  samples: Float32Array;
  /** 实际渲染时长（含尾振）s */
  renderedDuration: number;
  model: PlateModel;
  /** 参与合成的模态数 */
  modeCount: number;
}

/** 半正弦脉冲对谐振子的等效速度冲量（单位模态坐标） */
function pulseKick(force: number, tau: number) {
  // 数值积分脉冲期间的广义力冲量（τ 很短，用细步长梯形积分，稳健且无解析奇异）
  const steps = Math.max(8, Math.ceil(tau * 20000));
  let impulse = 0;
  for (let k = 0; k < steps; k++) {
    const t1 = (k / steps) * tau, t2 = ((k + 1) / steps) * tau;
    impulse += (Math.sin(Math.PI * t1 / tau) + Math.sin(Math.PI * t2 / tau)) * 0.5 * (t2 - t1);
  }
  impulse *= force;
  // 脉冲相对谐振周期很小时，近似为速度增量 Δv = impulse
  return impulse;
}

export function renderStructural(config: StructuralConfig, opts: StructuralRenderOptions): StructuralRenderResult {
  const model = opts.model ?? buildPlateModel(config);
  const micId = opts.micId ?? config.activeMicId;
  const mic = config.mics.find(m => m.id === micId) ?? config.mics[0];
  const sr = opts.sampleRate;
  const startTime = opts.startTime ?? 0;

  // 仅保留求解频段内、且数值健康的模态
  const usedModes = model.modes.filter(m => m.inBand && m.omega > 1e-6);
  const modeCount = usedModes.length;

  // 每个模态在接触麦处的振型值（输出投影）
  const micPhi = usedModes.map(m => m.shape(mic.x, mic.y));
  // 每个冲击在每个模态上的振型（输入投影）
  const tau = config.impactDuration / 1000;
  const kicks = opts.impacts.map(im => {
    const p = cellToPanel(im.cell);
    const force = config.impactForce * (im.gain ?? 1);
    return {
      time: im.time,
      perMode: usedModes.map(m => {
        const v0 = pulseKick(force * m.shape(p.xi, p.eta), tau);
        return v0;
      }),
    };
  });

  // 尾振：把渲染终点延长到最后一个冲击后至少 tailSeconds，并保证衰减到 -60dB 量级
  const lastImpact = opts.impacts.reduce((mx, im) => Math.max(mx, im.time), 0);
  const endTime = Math.max(opts.duration, lastImpact + config.tailSeconds);
  const totalSamples = Math.max(1, Math.ceil((endTime - startTime) * sr));
  const out = new Float32Array(totalSamples);

  // 逐模态累加：q_r(t) 是该模态所有冲击的自由衰减之和
  for (let r = 0; r < modeCount; r++) {
    const mode = usedModes[r];
    const { omegaDamped: wd, sigma } = mode;
    const outPhi = micPhi[r];
    for (const kick of kicks) {
      const v0 = kick.perMode[r];
      if (v0 === 0) continue;
      // 该冲击脉冲结束时刻（近似冲击时刻 + τ），其后为自由衰减
      const tKick = kick.time + tau;
      const startSample = Math.max(0, Math.floor((tKick - startTime) * sr));
      for (let n = startSample; n < totalSamples; n++) {
        const t = n / sr + startTime - tKick;
        if (t < 0) continue;
        // 自由衰减 q = (v0/ωd) e^{-σt} sin(ωd t)
        const env = Math.exp(-sigma * t);
        if (env < 1e-7) break;
        out[n] += outPhi * (v0 / wd) * env * Math.sin(wd * t);
      }
    }
  }

  // 物理量纲缩放（固定常数，不随冲击数量做峰值归一化，以保留相位叠加/抵消关系）。
  // 结构声增益由用户控制；播放端再做限幅，避免不同冲击组合被归一化抹平。
  const physicalScale = 2.0 * config.structureGain;
  for (let i = 0; i < out.length; i++) out[i] *= physicalScale;

  return { samples: out, renderedDuration: endTime - startTime, model, modeCount };
}
