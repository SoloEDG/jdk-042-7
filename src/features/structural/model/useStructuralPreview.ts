import { useCallback, useEffect, useRef, useState } from 'react';
import type { StructuralConfig } from '../../../shared/types';
import { buildPlateModel } from '../lib/model';
import { renderStructural, type StructuralImpact } from '../lib/respond';

/** 结构声试听：可敲单点、成组敲击，并在两套支撑配置间做 A/B 对照 */
export function useStructuralPreview(config: StructuralConfig) {
  const contextRef = useRef<AudioContext | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [playing, setPlaying] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => () => { stopRef.current?.(); void contextRef.current?.close(); }, []);

  const stop = useCallback(() => {
    stopRef.current?.(); stopRef.current = null; setPlaying(false);
  }, []);

  const playCells = useCallback(async (cells: number[], altConfig?: StructuralConfig) => {
    stop();
    const cfg = altConfig ?? config;
    try {
      contextRef.current ??= new AudioContext();
      const ctx = contextRef.current;
      await ctx.resume();
      const model = buildPlateModel(cfg);
      const impacts: StructuralImpact[] = cells.map((cell, i) => ({ time: i * 0.12, cell }));
      const { samples } = renderStructural(cfg, {
        impacts, sampleRate: ctx.sampleRate,
        duration: Math.max(1, cells.length * 0.12 + cfg.tailSeconds), model,
      });
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      gain.gain.value = 0.9;
      src.buffer = buffer; src.connect(gain).connect(ctx.destination);
      src.start();
      setPlaying(true);
      src.onended = () => { setPlaying(false); stopRef.current = null; };
      stopRef.current = () => { try { src.stop(); } catch { /* noop */ } };
      setMessage('');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '结构声试听失败。');
      setPlaying(false);
    }
  }, [config, stop]);

  return { playCells, stop, playing, message };
}
