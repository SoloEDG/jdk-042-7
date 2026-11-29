import { useCallback, useEffect, useRef } from 'react';
import type { StructuralConfig, SupportPoint, ContactMic } from '../../../shared/types';
import { COLS, ROWS } from '../../../shared/types';

interface Props {
  config: StructuralConfig;
  selectedCell: number;
  disabled: boolean;
  onChange: (next: StructuralConfig) => void;
}

const W = 460, H = 200, PAD = 18;
type DragKind = 'support' | 'mic' | null;

/** 面板几何编辑：移动/添加支撑点与接触麦，叠加 32×12 圆片冲击点网格 */
export function PlateCanvas({ config, selectedCell, disabled, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ kind: DragKind; id: string }>({ kind: null, id: '' });

  const toXy = useCallback((cx: number, cy: number) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const px = (cx - rect.left) / rect.width * W, py = (cy - rect.top) / rect.height * H;
    return {
      x: Math.min(1, Math.max(0, (px - PAD) / (W - 2 * PAD))),
      y: Math.min(1, Math.max(0, (py - PAD) / (H - 2 * PAD))),
    };
  }, []);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    // 面板
    const g = ctx.createLinearGradient(0, PAD, 0, H - PAD);
    g.addColorStop(0, '#2b3d44'); g.addColorStop(1, '#1a2a30');
    ctx.fillStyle = g; ctx.fillRect(PAD, PAD, W - 2 * PAD, H - 2 * PAD);
    ctx.strokeStyle = '#46585f'; ctx.lineWidth = 1; ctx.strokeRect(PAD + 0.5, PAD + 0.5, W - 2 * PAD, H - 2 * PAD);
    // 圆片网格（淡）
    ctx.strokeStyle = '#33464d'; ctx.fillStyle = '#3a4d54';
    for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
      const x = PAD + ((c + 0.5) / COLS) * (W - 2 * PAD), y = PAD + ((r + 0.5) / ROWS) * (H - 2 * PAD);
      ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    // 选中冲击点
    {
      const c = selectedCell % COLS, r = Math.floor(selectedCell / COLS);
      const x = PAD + ((c + 0.5) / COLS) * (W - 2 * PAD), y = PAD + ((r + 0.5) / ROWS) * (H - 2 * PAD);
      ctx.strokeStyle = '#e0b94f'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.stroke();
    }
    const px = (x: number) => PAD + x * (W - 2 * PAD), py = (y: number) => PAD + y * (H - 2 * PAD);
    // 支撑点（三角）
    config.supports.forEach(s => {
      const x = px(s.x), y = py(s.y);
      ctx.fillStyle = '#7fd0a6'; ctx.strokeStyle = '#0e1c20'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 5.5, y + 4); ctx.lineTo(x - 5.5, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    });
    // 接触麦（方块），激活的高亮
    config.mics.forEach(m => {
      const x = px(m.x), y = py(m.y), active = m.id === config.activeMicId;
      ctx.fillStyle = active ? '#e0b94f' : '#9fb6bd'; ctx.strokeStyle = '#0e1c20';
      ctx.fillRect(x - 5, y - 5, 10, 10); ctx.strokeRect(x - 5, y - 5, 10, 10);
    });
  }, [config, selectedCell]);

  function hit(kind: 'support' | 'mic', x: number, y: number): string | null {
    const list = kind === 'support' ? config.supports : config.mics;
    for (const item of list) {
      const ix = PAD + item.x * (W - 2 * PAD), iy = PAD + item.y * (H - 2 * PAD);
      if (Math.hypot((x / canvasRef.current!.getBoundingClientRect().width * W) - ix, (y / canvasRef.current!.getBoundingClientRect().height * H) - iy) < 11) return item.id;
    }
    return null;
  }

  function movePoint(e: React.PointerEvent) {
    if (!drag.current.kind || disabled) return;
    const { x, y } = toXy(e.clientX, e.clientY);
    if (drag.current.kind === 'support') {
      onChange({ ...config, supports: config.supports.map(s => s.id === drag.current.id ? { ...s, x, y } : s) });
    } else {
      onChange({ ...config, mics: config.mics.map(m => m.id === drag.current.id ? { ...m, x, y } : m) });
    }
  }

  return <canvas ref={canvasRef} width={W} height={H} className="plate-canvas"
    style={{ touchAction: 'none', cursor: disabled ? 'default' : 'crosshair' }}
    onPointerDown={e => {
      if (disabled) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width * W, ny = (e.clientY - rect.top) / rect.height * H;
      const sid = hit('support', e.clientX, e.clientY), mid = hit('mic', e.clientX, e.clientY);
      if (sid) { drag.current = { kind: 'support', id: sid }; e.currentTarget.setPointerCapture(e.pointerId); return; }
      if (mid) {
        drag.current = { kind: 'mic', id: mid }; e.currentTarget.setPointerCapture(e.pointerId);
        onChange({ ...config, activeMicId: mid });
        return;
      }
      void nx; void ny;
    }}
    onPointerMove={movePoint}
    onPointerUp={() => { drag.current = { kind: null, id: '' }; }}
    onPointerCancel={() => { drag.current = { kind: null, id: '' }; }}
    onDoubleClick={e => {
      if (disabled) return;
      const { x, y } = toXy(e.clientX, e.clientY);
      if (config.supports.length < 6) {
        const sp: SupportPoint = { id: `sp-${Date.now()}`, x, y };
        onChange({ ...config, supports: [...config.supports, sp] });
      }
    }} />;
}

export type { ContactMic };
