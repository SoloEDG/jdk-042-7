import { symmetricEigen } from '../src/features/structural/lib/eigen';
// 解析可验证的三对角对称矩阵（对角 2，次对角 -1），特征值 = 2-2cos(kπ/(n+1))
for (const n of [5, 10, 20]) {
  const M = new Float64Array(n * n);
  for (let i = 0; i < n; i++) { M[i * n + i] = 2; if (i > 0) { M[i * n + i - 1] = -1; M[(i - 1) * n + i] = -1; } }
  const { values } = symmetricEigen(M, n);
  const expected = Array.from({ length: n }, (_, k) => 2 - 2 * Math.cos((k + 1) * Math.PI / (n + 1)));
  let err = 0;
  for (let k = 0; k < n; k++) err = Math.max(err, Math.abs(values[k] - expected[k]));
  console.log(`n=${n} 最大特征值误差=${err.toExponential(2)}`);
  if (n === 5) console.log(' got', Array.from(values).map(x => +x.toFixed(4)), '\n exp', expected.map(x => +x.toFixed(4)));
}
