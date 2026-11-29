import type { PerformancePlan, StructuralConfig } from '../../../shared/types';
import { buildPlateModel, type PlateModel } from './model';
import { renderStructural, type StructuralImpact } from './respond';

/** 把编舞翻转事件转换为结构冲击（接触时刻 = 翻转完成的敲击瞬间 event.end） */
export function planToImpacts(plan: PerformancePlan): StructuralImpact[] {
  return plan.events.map(e => ({ time: e.end, cell: e.cell }));
}

export interface StructuralAudio {
  buffer: AudioBuffer;
  model: PlateModel;
  /** 缓冲相对演出零点的起始时间 s（含尾振延伸，通常为 0） */
  startOffset: number;
  /** 实际渲染时长 s */
  duration: number;
  modeCount: number;
  bandHasTruncated: boolean;
  trustFrequency: number;
}

/**
 * 离线渲染整段演出的结构声到一个 AudioBuffer（含完整尾振）。
 * 模型在同一 config 下只求解一次并复用到渲染。
 */
export function buildStructuralBuffer(context: BaseAudioContext, config: StructuralConfig, plan: PerformancePlan): StructuralAudio {
  const model = buildPlateModel(config);
  const impacts = planToImpacts(plan);
  const result = renderStructural(config, {
    impacts,
    sampleRate: context.sampleRate,
    duration: plan.duration,
    model,
  });
  const buffer = context.createBuffer(1, result.samples.length, context.sampleRate);
  buffer.getChannelData(0).set(result.samples);
  return {
    buffer,
    model,
    startOffset: 0,
    duration: result.renderedDuration,
    modeCount: result.modeCount,
    bandHasTruncated: model.bandHasTruncated,
    trustFrequency: model.trustFrequency,
  };
}
