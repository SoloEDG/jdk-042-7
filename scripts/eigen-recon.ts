import { symmetricEigen } from '../src/features/structural/lib/eigen';
let seed = 42;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
for (const n of [3, 5, 10, 20, 30]) {
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const x = rand() * 2 - 1; M[i * n + j] = x; M[j * n + i] = x; }
  const { values, vectors } = symmetricEigen(M, n);
  let recon = 0, normA = 0, ortho = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let r = 0; for (let k = 0; k < n; k++) r += vectors[i * n + k] * values[k] * vectors[j * n + k];
    recon = Math.max(recon, Math.abs(r - M[i * n + j])); normA = Math.max(normA, Math.abs(M[i * n + j]));
  }
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { let dot = 0; for (let k = 0; k < n; k++) dot += vectors[k * n + i] * vectors[k * n + j]; ortho = Math.max(ortho, Math.abs(dot)); }
  console.log(`n=${n} 相对重构误差=${(recon / normA).toExponential(2)} 正交残差=${ortho.toExponential(2)} λ范围=[${values[0].toFixed(3)},${values[n - 1].toFixed(3)}]`);
}
