import type { PanelMaterialId } from '../../../shared/types';

export interface PanelMaterial {
  id: PanelMaterialId;
  label: string;
  /** 密度 kg/m³ */
  density: number;
  /** 杨氏模量 Pa */
  young: number;
  /** 泊松比 */
  poisson: number;
  /** 模态损耗因子（结构阻尼），用于构造瑞利阻尼 */
  lossFactor: number;
  /** 参考频率：损耗因子在该频率处精确匹配 */
  lossRefHz: number;
}

export const MATERIALS: Record<PanelMaterialId, PanelMaterial> = {
  steel: { id: 'steel', label: '冷轧钢板', density: 7850, young: 2.1e11, poisson: 0.3, lossFactor: 0.006, lossRefHz: 1000 },
  aluminum: { id: 'aluminum', label: '铝合金板', density: 2700, young: 7.0e10, poisson: 0.33, lossFactor: 0.004, lossRefHz: 1000 },
  acrylic: { id: 'acrylic', label: '亚克力板', density: 1180, young: 3.2e9, poisson: 0.37, lossFactor: 0.05, lossRefHz: 500 },
  plywood: { id: 'plywood', label: '桦木胶合板', density: 680, young: 7.5e9, poisson: 0.28, lossFactor: 0.03, lossRefHz: 500 },
};

export const MATERIAL_LIST = Object.values(MATERIALS);
