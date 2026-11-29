export const COLS = 32;
export const ROWS = 12;
export const CELL_COUNT = COLS * ROWS;
export type Order = 'rows' | 'columns' | 'radial' | 'scatter';
export interface Scene { id: string; name: string; cells: number[]; hold: number }
export interface FlipRules { order: Order; capacity: number; duration: number; stagger: number }
export interface SoundSettings { enabled: boolean; volume: number; tone: number; spread: number }

/** 结构声学：面板材料标识，参数表见 features/structural/lib/materials.ts */
export type PanelMaterialId = 'steel' | 'aluminum' | 'acrylic' | 'plywood';
export interface SupportPoint { id: string; x: number; y: number }
export interface ContactMic { id: string; name: string; x: number; y: number }
export interface StructuralConfig {
  enabled: boolean;
  width: number;
  height: number;
  thickness: number;
  material: PanelMaterialId;
  /** 支撑点，坐标为面板归一化坐标 [0,1]，0~6 个 */
  supports: SupportPoint[];
  /** 接触麦位置，1~4 个 */
  mics: ContactMic[];
  activeMicId: string;
  /** Ritz 基函数阶数（每方向多项式项数），4~16 */
  nx: number;
  ny: number;
  /** 求解频段 Hz */
  bandMin: number;
  bandMax: number;
  /** 圆片本声音量 0~1 */
  discGain: number;
  /** 结构声增益 0~2 */
  structureGain: number;
  /** 单次冲击力 N */
  impactForce: number;
  /** 冲击脉冲半正弦持续时间 ms */
  impactDuration: number;
  /** 渲染尾振长度 s */
  tailSeconds: number;
}
export interface ShowDocument {
  version: 1;
  title: string;
  scenes: Scene[];
  rules: FlipRules;
  sound: SoundSettings;
  structural: StructuralConfig;
}
export interface FlipEvent { cell: number; from: number; to: number; start: number; end: number; sceneId: string }
export interface CueSpan { sceneId: string; start: number; settled: number; end: number; flips: number }
export interface PerformancePlan { events: FlipEvent[]; cues: CueSpan[]; duration: number; peak: number }
export interface DiscState { face: number; angle: number; moving: boolean }
