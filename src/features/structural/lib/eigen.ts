/**
 * 实对称矩阵特征值/特征向量求解：经典循环 Jacobi 旋转法（就地更新）。
 * 对重特征值稳健；n ≤ 256 时计算量可接受。
 * 旋转矩阵 R 仅在 (p,q) 平面非平凡：
 *   R_pp=R_qq=c, R_pq=-s, R_qp=s，c=cosφ、s=sinφ、t=tanφ 取 |t|≤1。
 * 更新 A ← RᵀAR、V ← VR，从构造上保持 A = V·diag(λ)·Vᵀ。
 * 就地公式与显式 R 矩阵乘法逐元素等价（已用解析三对角矩阵对照验证至机器精度）。
 * 输入内部拷贝，不修改入参。返回升序特征值及按列存储的正交特征向量矩阵。
 */
export interface EigenResult { values: Float64Array; vectors: Float64Array }

export function symmetricEigen(input: Float64Array, n: number): EigenResult {
  const a = new Float64Array(input);
  const v = new Float64Array(n * n);
  for (let i = 0; i < n; i++) v[i * n + i] = 1;

  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) off += Math.abs(a[p * n + q]);
    let scale = 0;
    for (let i = 0; i < n; i++) scale += Math.abs(a[i * n + i]);
    if (off <= 1e-12 * (scale || 1)) break;

    for (let p = 0; p < n - 1; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = a[p * n + q];
        if (Math.abs(apq) <= 1e-300) continue;
        const app = a[p * n + p], aqq = a[q * n + q];
        // 求使 (RᵀAR)_pq=0 的 t=tanφ（|t|≤1），数值稳健求根，注意符号处理。
        let t: number;
        if (Math.abs(app - aqq) < 1e-300) t = 1;
        else {
          const theta = (app - aqq) / (2 * apq); // θ=cot(2φ)
          t = (theta > 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(1 + theta * theta));
        }
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        // 对角块 A' = RᵀAR，R_pq=-s、R_qp=+s
        a[p * n + p] = c * c * app + 2 * s * c * apq + s * s * aqq;
        a[q * n + q] = s * s * app - 2 * s * c * apq + c * c * aqq;
        a[p * n + q] = 0;
        a[q * n + p] = 0;
        // 其余行列（对称，两侧同写）：A'_ip=c A_ip+s A_iq，A'_iq=-s A_ip+c A_iq
        for (let i = 0; i < n; i++) {
          if (i === p || i === q) continue;
          const aip = a[i * n + p], aiq = a[i * n + q];
          const np = c * aip + s * aiq;
          const nq = -s * aip + c * aiq;
          a[i * n + p] = np; a[p * n + i] = np;
          a[i * n + q] = nq; a[q * n + i] = nq;
        }
        // V ← V R：第 p、q 列按同一 R 旋转
        for (let i = 0; i < n; i++) {
          const vip = v[i * n + p], viq = v[i * n + q];
          v[i * n + p] = c * vip + s * viq;
          v[i * n + q] = -s * vip + c * viq;
        }
      }
    }
  }

  const d = new Float64Array(n);
  for (let i = 0; i < n; i++) d[i] = a[i * n + i];
  const order = Array.from({ length: n }, (_, i) => i);
  order.sort((x, y) => d[x] - d[y]);
  const values = new Float64Array(n), vectors = new Float64Array(n * n);
  order.forEach((src, col) => {
    values[col] = d[src];
    for (let k = 0; k < n; k++) vectors[k * n + col] = v[k * n + src];
  });
  return { values, vectors };
}
