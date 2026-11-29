import { useEffect, useMemo, useState } from 'react';
import type { StructuralConfig } from '../../../shared/types';
import { buildPlateModel, type PlateModel } from '../lib/model';

/** 结构模型求解（带记忆化与错误兜底），配置变化时重算尾振 */
export function usePlateModel(config: StructuralConfig): { model: PlateModel | null; error: string } {
  const [error, setError] = useState('');
  const key = useMemo(() => JSON.stringify({
    m: config.material, w: config.width, h: config.height, t: config.thickness,
    nx: config.nx, ny: config.ny, sup: config.supports, lo: config.bandMin, hi: config.bandMax,
  }), [config]);
  const model = useMemo(() => {
    try {
      setError('');
      return buildPlateModel(config);
    } catch (e) {
      setError(e instanceof Error ? e.message : '结构模型求解失败。');
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { if (error) setError(''); /* 配置已变，清除旧错误 */ }, [key]);
  return { model, error };
}
