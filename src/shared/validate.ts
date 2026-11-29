import { CELL_COUNT, type ShowDocument, type StructuralConfig, type PanelMaterialId } from './types';
import { defaultStructural } from './defaults';

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}
function isPoint(value: unknown): value is { x: number; y: number } {
  return !!value && typeof value === 'object' && inRange((value as {x?:unknown}).x, 0, 1) && inRange((value as {y?:unknown}).y, 0, 1);
}
function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}
const MATERIALS: PanelMaterialId[] = ['steel', 'aluminum', 'acrylic', 'plywood'];
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function validateStructural(value: unknown): StructuralConfig {
  const fallback = defaultStructural();
  // 旧版演出没有结构声学配置：用默认值补齐，不视为损坏
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'object') throw new Error('结构声学配置无效。');
  const d = value as Record<string, unknown>;
  const out: StructuralConfig = { ...fallback };
  if (typeof d.enabled !== 'boolean') throw new Error('结构声学开关无效。');
  out.enabled = d.enabled;
  if (typeof d.material !== 'string' || !MATERIALS.includes(d.material as PanelMaterialId)) throw new Error('面板材料不在支持列表中。');
  out.material = d.material as PanelMaterialId;
  if (!inRange(d.width, 0.1, 5) || !inRange(d.height, 0.05, 3) || !inRange(d.thickness, 0.0005, 0.05)) throw new Error('面板尺寸超出支持范围。');
  out.width = d.width; out.height = d.height; out.thickness = d.thickness;
  if (!Array.isArray(d.supports) || d.supports.length > 6) throw new Error('支撑点数量需为 0–6 个。');
  const supportIds = new Set<string>();
  out.supports = d.supports.map((raw, i) => {
    const r = asRecord(raw);
    if (!isPoint(raw) || typeof r.id !== 'string' || !ID_RE.test(r.id) || supportIds.has(r.id)) throw new Error(`第 ${i + 1} 个支撑点无效或标识重复。`);
    supportIds.add(r.id);
    return { id: r.id, x: r.x as number, y: r.y as number };
  });
  if (!Array.isArray(d.mics) || d.mics.length < 1 || d.mics.length > 4) throw new Error('接触麦数量需为 1–4 个。');
  const micIds = new Set<string>();
  out.mics = d.mics.map((raw, i) => {
    const r = asRecord(raw);
    if (!isPoint(raw) || typeof r.id !== 'string' || !ID_RE.test(r.id) || micIds.has(r.id)) throw new Error(`第 ${i + 1} 个接触麦无效或标识重复。`);
    micIds.add(r.id);
    const name = r.name;
    return { id: r.id, name: typeof name === 'string' && name.length <= 30 ? name : `接触麦 ${i + 1}`, x: r.x as number, y: r.y as number };
  });
  if (typeof d.activeMicId !== 'string' || !micIds.has(d.activeMicId)) throw new Error('当前接触麦不存在。');
  out.activeMicId = d.activeMicId;
  if (!inRange(d.nx, 4, 16) || !Number.isInteger(d.nx) || !inRange(d.ny, 4, 16) || !Number.isInteger(d.ny)) throw new Error('基函数阶数需为 4–16 的整数。');
  out.nx = d.nx; out.ny = d.ny;
  if (!inRange(d.bandMin, 10, 1000) || !inRange(d.bandMax, 50, 20000) || d.bandMax <= d.bandMin) throw new Error('求解频段无效。');
  out.bandMin = d.bandMin; out.bandMax = d.bandMax;
  if (!inRange(d.discGain, 0, 1) || !inRange(d.structureGain, 0, 2) || !inRange(d.impactForce, 0.05, 20) || !inRange(d.impactDuration, 0.1, 5) || !inRange(d.tailSeconds, 0.5, 15)) throw new Error('冲击或混音参数超出范围。');
  out.discGain = d.discGain; out.structureGain = d.structureGain;
  out.impactForce = d.impactForce; out.impactDuration = d.impactDuration; out.tailSeconds = d.tailSeconds;
  return out;
}

export function validateDocument(value: unknown): ShowDocument {
  if (!value || typeof value !== 'object') throw new Error('请选择有效的演出文件。');
  // 原型污染防护：仅拒绝对象自有的危险键（继承的 constructor 属正常）
  const own = Object.getOwnPropertyNames(value);
  if (own.includes('__proto__') || own.includes('constructor') || own.includes('prototype')) throw new Error('演出文件包含非法字段。');
  const data = value as ShowDocument;
  if (data.version !== 1) throw new Error('这份演出文件的版本暂不支持。');
  if (typeof data.title !== 'string' || data.title.length > 80) throw new Error('演出名称无效。');
  if (!Array.isArray(data.scenes) || !data.scenes.length || data.scenes.length > 12) throw new Error('演出需要 1–12 个场景。');
  const ids = new Set<string>();
  for (const scene of data.scenes) {
    if (!scene || typeof scene.id !== 'string' || !scene.id || ids.has(scene.id)) throw new Error('场景标识重复或缺失。');
    ids.add(scene.id);
    if (typeof scene.name !== 'string' || scene.name.length > 80 || !inRange(scene.hold, 0.2, 5)) throw new Error('场景名称或驻留时间无效。');
    if (!Array.isArray(scene.cells) || scene.cells.length !== CELL_COUNT || !scene.cells.every(v => v === 0 || v === 1)) throw new Error('点阵数据需要完整的 32 × 12 个二值圆片。');
  }
  const r = data.rules, s = data.sound;
  if (!r || !['rows','columns','radial','scatter'].includes(r.order) || !inRange(r.capacity,1,48) || !Number.isInteger(r.capacity) || !inRange(r.duration,80,400) || !inRange(r.stagger,0,40)) throw new Error('翻转规则超出支持范围。');
  if (!s || typeof s.enabled !== 'boolean' || !inRange(s.volume,0,1) || !inRange(s.tone,0,1) || !inRange(s.spread,0,1)) throw new Error('声场参数无效。');
  const structural = validateStructural((data as {structural?:unknown}).structural);
  return structuredClone({ ...data, structural });
}
