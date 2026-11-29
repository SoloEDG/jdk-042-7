import { useMemo, useState } from 'react';
import type { StructuralConfig, PanelMaterialId } from '../../../shared/types';
import { MATERIAL_LIST } from '../lib/materials';
import type { PlateModel } from '../lib/model';
import { useStructuralPreview } from '../model/useStructuralPreview';
import { PlateCanvas } from './PlateCanvas';

interface Props {
  config: StructuralConfig;
  model: PlateModel | null;
  modelError: string;
  disabled: boolean;
  onChange: (next: StructuralConfig) => void;
}

const uid = () => `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`;

export function StructuralPanel({ config, model, modelError, disabled, onChange }: Props) {
  const [selectedCell, setSelectedCell] = useState(100);
  const [altSupports, setAltSupports] = useState<StructuralConfig['supports'] | null>(null);
  const preview = useStructuralPreview(config);
  const set = (patch: Partial<StructuralConfig>) => onChange({ ...config, ...patch });

  const cellOptions = useMemo(() => Array.from({ length: 384 }, (_, i) => i), []);
  const activeMic = config.mics.find(m => m.id === config.activeMicId) ?? config.mics[0];

  return <section className="panel structural-panel">
    <div className="panel-title"><h2>结构声学实验</h2>
      <label className="toggle"><input aria-label="开启结构声" type="checkbox" checked={config.enabled} disabled={disabled} onChange={e => set({ enabled: e.target.checked })}/><span/></label></div>
    <fieldset disabled={disabled || !config.enabled}>
      <PlateCanvas config={config} selectedCell={selectedCell} disabled={disabled} onChange={onChange}/>
      <p className="hint plate-legend"><i className="lg-sup"/>支撑点（拖动移位·双击空白添加）　<i className="lg-mic"/>接触麦（点击切换）　<i className="lg-impact"/>冲击点</p>

      <div className="struct-grid">
        <label>面板材料
          <select value={config.material} onChange={e => set({ material: e.target.value as PanelMaterialId })}>
            {MATERIAL_LIST.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <label>冲击圆片
          <select value={selectedCell} onChange={e => setSelectedCell(+e.target.value)}>
            {cellOptions.map(c => <option key={c} value={c}>#{c}（列 {c % 32 + 1} · 行 {Math.floor(c / 32) + 1}）</option>)}
          </select>
        </label>
      </div>

      <div className="struct-grid">
        <label>板宽 m <input type="number" min={0.1} max={5} step={0.01} value={config.width} onChange={e => set({ width: +e.target.value })}/></label>
        <label>板高 m <input type="number" min={0.05} max={3} step={0.01} value={config.height} onChange={e => set({ height: +e.target.value })}/></label>
        <label>板厚 mm <input type="number" min={0.5} max={50} step={0.1} value={config.thickness * 1000} onChange={e => set({ thickness: +e.target.value / 1000 })}/></label>
      </div>

      <div className="struct-grid">
        <label>求解下限 Hz <input type="number" min={10} max={1000} step={10} value={config.bandMin} onChange={e => set({ bandMin: +e.target.value })}/></label>
        <label>求解上限 Hz <input type="number" min={50} max={20000} step={50} value={config.bandMax} onChange={e => set({ bandMax: +e.target.value })}/></label>
      </div>
      <div className="struct-grid">
        <label>基函数 X 阶 <input type="number" min={4} max={16} step={1} value={config.nx} onChange={e => set({ nx: Math.round(+e.target.value) })}/></label>
        <label>基函数 Y 阶 <input type="number" min={4} max={16} step={1} value={config.ny} onChange={e => set({ ny: Math.round(+e.target.value) })}/></label>
        <label>尾振 s <input type="number" min={0.5} max={15} step={0.5} value={config.tailSeconds} onChange={e => set({ tailSeconds: +e.target.value })}/></label>
      </div>

      <div className="struct-grid">
        <label>圆片本声 <output>{Math.round(config.discGain * 100)}%</output><input type="range" min={0} max={1} step={0.01} value={config.discGain} onChange={e => set({ discGain: +e.target.value })}/></label>
        <label>结构声增益 <output>{config.structureGain.toFixed(2)}</output><input type="range" min={0} max={2} step={0.05} value={config.structureGain} onChange={e => set({ structureGain: +e.target.value })}/></label>
      </div>
      <div className="struct-grid">
        <label>冲击力 N <input type="number" min={0.05} max={20} step={0.1} value={config.impactForce} onChange={e => set({ impactForce: +e.target.value })}/></label>
        <label>脉冲时长 ms <input type="number" min={0.1} max={5} step={0.1} value={config.impactDuration} onChange={e => set({ impactDuration: +e.target.value })}/></label>
      </div>

      <div className="struct-actions">
        <button onClick={() => void preview.playCells([selectedCell])}>♫ 试听敲击该点</button>
        <button onClick={() => void preview.playCells([selectedCell, (selectedCell + 37) % 384, (selectedCell + 91) % 384])}>♬ 成组敲击</button>
        <button disabled={!altSupports} onClick={() => altSupports && void preview.playCells([selectedCell], { ...config, supports: altSupports })}>A/B 听移动支撑</button>
        <button disabled={config.supports.length === 0} onClick={() => { setAltSupports(config.supports.map((s, i) => i === 0 ? { ...s, x: 0.5, y: 0.5 } : s)); }}>标记当前支撑为 A</button>
      </div>
      {preview.message && <p className="status" role="status">{preview.message}</p>}

      <div className="model-report">
        {modelError ? <p className="status error">{modelError}</p> : model && <>
          <div className="report-row"><span>参与模态</span><b className="mono">{model.bandModes}</b></div>
          <div className="report-row"><span>可信截止频率</span><b className="mono">{model.trustFrequency.toFixed(0)} Hz</b></div>
          <div className="report-row"><span>当前接触麦</span><b>{activeMic?.name}</b></div>
          {model.bandHasTruncated && <p className="status warn" role="status">⚠ 求解频段内有模态高于可信截止频率，高频结果受模型截断影响不可信；请提高基函数阶数或收窄频段。细化后低频共振峰已验证收敛。</p>}
          <details className="scope"><summary>振动模型与适用范围</summary>
            <p>Kirchhoff–Love 矩形薄板小挠度弯曲方程 ρh·w¨ + D∇⁴w = f，D=Eh³/[12(1−ν²)]；自由边界 + 弹性点支撑（罚函数）。Ritz–Galerkin 用平移勒让德张量积基离散，Jacobi 求广义特征值，模态叠加法做有相位的时域合成。</p>
            <p>适用：均匀等厚各向同性板、线弹性小振幅、半正弦冲击、空气声负载与圆片耦合刚度忽略。多个冲击经共享模态坐标叠加，可在接触麦处相消/相长，非音量相加或外加混响。波长短于基函数分辨能力（高于可信截止频率）的模态不保证准确。</p>
          </details>
        </>}
      </div>

      <div className="struct-points">
        <button className="mini" disabled={config.supports.length === 0} onClick={() => set({ supports: config.supports.slice(0, -1) })}>删除末支撑</button>
        <button className="mini" onClick={() => set({ mics: [...config.mics, { id: `mic-${uid()}`, name: `接触麦 ${config.mics.length + 1}`, x: 0.5, y: 0.5 }] })} disabled={config.mics.length >= 4}>＋接触麦</button>
      </div>
    </fieldset>
  </section>;
}
