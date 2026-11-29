import { symmetricEigen } from '../src/features/structural/lib/eigen';

function residual(A: Float64Array, n: number) {
  const { values, vectors } = symmetricEigen(A, n);
  let maxRes = 0, maxOrtho = 0;
  for (let j = 0; j < n; j++) {
    const r = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) r[i] += A[i * n + k] * vectors[k * n + j];
    for (let i = 0; i < n; i++) {
      const rel = Math.abs(r[i] - values[j] * vectors[i * n + j]) / (Math.abs(r[i]) + Math.abs(values[j] * vectors[i * n + j]) + 1e-12);
      maxRes = Math.max(maxRes, rel);
    }
    for (let q = j + 1; q < n; q++) {
      let dot = 0, nj = 0, nq = 0;
      for (let i = 0; i < n; i++) { dot += vectors[i * n + j] * vectors[i * n + q]; nj += vectors[i * n + j] ** 2; nq += vectors[i * n + q] ** 2; }
      maxOrtho = Math.max(maxOrtho, Math.abs(dot) / Math.sqrt(nj * nq));
    }
  }
  return { values: Array.from(values).map(v => +v.toFixed(4)), maxRes, maxOrtho };
}

// 对角矩阵
console.log('diag:', JSON.stringify(residual(new Float64Array([2, 0, 0, 0, 5, 0, 0, 0, 9]), 3)));
// 已知特征值的 3x3：特征值 2,5,8
const A = new Float64Array([
  5, 2, 0,
  2, 5, 0,
  0, 0, 5,
]); // 特征值 7,3,5
console.log('3x3:', JSON.stringify(residual(A, 3)));
// 随机对称矩阵（固定种子）
let seed = 42;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const n of [5, 10, 20]) {
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const v = rand() * 2 - 1; M[i * n + j] = v; M[j * n + i] = v; }
  const r = residual(M, n);
  console.log(`random n=${n} res=${r.maxRes.toExponential(2)} ortho=${r.maxOrtho.toExponential(2)} vals=${r.values.slice(0, 5).join(',')}...`);
}
// 含零特征值（板模型有刚体模态）
const B = new Float64Array([
  1, -1, 0,
  -1, 1, 0,
  0, 0, 0,
]);
console.log('zero-eig:', JSON.stringify(residual(B, 3)));
