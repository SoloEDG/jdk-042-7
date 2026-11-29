/**
 * 矩形薄板结构振动模型
 * --------------------
 * 控制方程（Kirchhoff–Love 薄板小挠度弯曲，线性、无几何非线性）：
 *   ρh ∂²w/∂t² + D ∇⁴w = f(x,y,t)
 *   D = E h³ / [12(1-ν²)]
 * 边界：自由边（自然边界，无位移约束）；点支撑以高刚度罚函数在支撑点约束 w≈0。
 *
 * 离散：Ritz–Galerkin，试探函数为归一化坐标 ξ=x/a∈[0,1], η=y/b∈[0,1] 上
 * 正交归一平移勒让德多项式的张量积：
 *   w(ξ,η) = Σ c_(k,l) · b_k(ξ) · b_l(η),  ∫₀¹ b_i b_j dξ = δij
 * 得到广义特征问题 K Φ = ω² M Φ；M 为对角矩阵。
 *
 * 适用范围（公布给使用者）：
 *  - 均匀、等厚、各向同性矩形薄板；小振幅线弹性；空气声负载与圆片-面板耦合刚度忽略；
 *  - 自由边界 + 弹性点支撑（罚函数近似，支撑不是理想铰支/固支）；
 *  - 冲击建模为短时半正弦力脉冲，不计接触反弹与塑性；
 *  - 截断误差：多项式阶数有限，波长短于基函数分辨能力的模态频率/振型不可信，
 *    模型会给出可信截止频率 fTrust，超过该频率的结果显式标注。
 */
import type { StructuralConfig, SupportPoint } from '../../../shared/types';
import { MATERIALS } from './materials';
import { symmetricEigen } from './eigen';

export interface PlateMode {
  index: number;
  /** 固有频率 Hz */
  frequency: number;
  /** 角频率 rad/s */
  omega: number;
  /** 瑞利阻尼系数 σ=ζω (1/s) */
  sigma: number;
  /** 阻尼固有角频率 */
  omegaDamped: number;
  /** 振型在任意 (ξ,η) 的值 */
  shape: (xi: number, eta: number) => number;
  /** 是否落在求解频段内 */
  inBand: boolean;
  /** 是否高于模型可信截止频率（截断误差主导） */
  truncated: boolean;
}

export interface PlateModel {
  config: StructuralConfig;
  modes: PlateMode[];
  /** 参与输出的模态数（频率不超过 bandMax） */
  keptModes: number;
  /** 频段内模态数 */
  bandModes: number;
  /** 模型可信截止频率 Hz，高于它的模态被标注 truncated */
  trustFrequency: number;
  /** 求解频段内是否存在不可信模态 */
  bandHasTruncated: boolean;
  /** 前若干阶频率（含刚体/近刚体模态），用于细化收敛对照 */
  modalFrequencies: number[];
  /** 弯曲刚度 D */
  flexuralRigidity: number;
  width: number;
  height: number;
  thickness: number;
}

/**
 * 归一化平移勒让德基 b_k(ξ)=√(2k+1)·P_k(2ξ-1)，在 [0,1] 上正交归一 ∫b_i b_j=δij。
 * 用多项式系数数组表示，导数直接对系数求，避免递推/链式缩放错误。
 */
function legendreCoeffs(order: number): number[][] {
  // P_k(t) 的系数（t 的升幂），三项递推 (k+1)P_{k+1}=(2k+1)tP_k-kP_{k-1}
  const P: number[][] = [[1]];
  if (order > 1) P.push([0, 1]);
  for (let k = 1; k < order - 1; k++) {
    const next = new Array(k + 2).fill(0);
    for (let p = 0; p < P[k].length; p++) next[p + 1] += (2 * k + 1) * P[k][p];
    for (let p = 0; p < P[k - 1].length; p++) next[p] -= k * P[k - 1][p];
    for (let p = 0; p < next.length; p++) next[p] /= k + 1;
    P.push(next);
  }
  // 转换到 ξ：t=2ξ-1，再乘归一化因子 √(2k+1)
  const out: number[][] = [];
  for (let k = 0; k < order; k++) {
    const inXi = new Array(k + 1).fill(0);
    for (let tp = 0; tp < P[k].length; tp++) {
      // (2ξ-1)^tp 展开
      for (let q = 0; q <= tp; q++) {
        const binom = binomial(tp, q);
        inXi[q] += P[k][tp] * binom * (2 ** q) * ((tp - q) % 2 ? -1 : 1);
      }
    }
    const norm = Math.sqrt(2 * k + 1);
    out.push(inXi.map(c => c * norm));
  }
  return out;
}
function binomial(n: number, k: number): number {
  let r = 1;
  for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1);
  return r;
}
let LEGENDRE_CACHE: { order: number; coeffs: number[][]; dcoeffs: number[][] } | null = null;
function getBasis(order: number) {
  if (LEGENDRE_CACHE && LEGENDRE_CACHE.order === order) return LEGENDRE_CACHE;
  const coeffs = legendreCoeffs(order);
  const dcoeffs = coeffs.map(poly => {
    const d = new Array(Math.max(0, poly.length - 1)).fill(0);
    for (let p = 1; p < poly.length; p++) d[p - 1] = p * poly[p];
    return d;
  });
  LEGENDRE_CACHE = { order, coeffs, dcoeffs };
  return LEGENDRE_CACHE;
}
function evalPoly(poly: number[], xi: number): number {
  let sum = 0, power = 1;
  for (const c of poly) { sum += c * power; power *= xi; }
  return sum;
}
function basisValues(order: number, xi: number): { b: Float64Array; db: Float64Array } {
  const { coeffs, dcoeffs } = getBasis(order);
  const b = new Float64Array(order), db = new Float64Array(order);
  for (let k = 0; k < order; k++) { b[k] = evalPoly(coeffs[k], xi); db[k] = dcoeffs[k].length ? evalPoly(dcoeffs[k], xi) : 0; }
  return { b, db };
}

type Matrix2D = Float64Array[];

function basisIntegrals(order: number): { e0: Matrix2D; e1: Matrix2D; e2: Matrix2D } {
  // 解析积分：∫₀¹ ξ^r dξ = 1/(r+1)；对系数多项式逐项积分，无需数值求积
  const { coeffs, dcoeffs } = getBasis(order);
  const e0: Matrix2D = [], e1: Matrix2D = [], e2: Matrix2D = [];
  for (let i = 0; i < order; i++) {
    e0.push(new Float64Array(order)); e1.push(new Float64Array(order)); e2.push(new Float64Array(order));
  }
  const polyIntegral = (p1: number[], p2: number[]): number => {
    let sum = 0;
    for (let u = 0; u < p1.length; u++) for (let v = 0; v < p2.length; v++) sum += p1[u] * p2[v] / (u + v + 1);
    return sum;
  };
  const dd = (k: number) => {
    const d = dcoeffs[k];
    const d2 = new Array(Math.max(0, d.length - 1)).fill(0);
    for (let p = 1; p < d.length; p++) d2[p - 1] = p * d[p];
    return d2;
  };
  for (let i = 0; i < order; i++) for (let j = 0; j < order; j++) {
    e0[i][j] = polyIntegral(coeffs[i], coeffs[j]);
    e1[i][j] = polyIntegral(dcoeffs[i], dcoeffs[j]);
    e2[i][j] = polyIntegral(dd(i), dd(j)); // ∫ b″_i b″_j
  }
  return { e0, e1, e2 };
}

const PENALTY_FACTOR = 1e6;

export function buildPlateModel(config: StructuralConfig): PlateModel {
  const mat = MATERIALS[config.material];
  const { width: a, height: b, thickness: h, nx, ny } = config;
  const D = mat.young * h ** 3 / (12 * (1 - mat.poisson * mat.poisson));
  const n = nx * ny;

  const ix = basisIntegrals(nx), iy = basisIntegrals(ny);
  const K = new Float64Array(n * n);
  const scale = D / (a * a * b * b);
  const at = (k: number, l: number) => k * ny + l;
  for (let k = 0; k < nx; k++) for (let l = 0; l < ny; l++) {
    const alpha = at(k, l);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const beta = at(i, j);
      // 板弯曲应变能（归一化坐标），e2=∫b″b″、e1=∫b′b′、e0=∫bb=δ
      const bend =
        (b / a) ** 2 * ix.e2[k][i] * iy.e0[l][j] +
        (a / b) ** 2 * ix.e0[k][i] * iy.e2[l][j] +
        2 * mat.poisson * ix.e2[k][i] * iy.e2[l][j] +
        2 * (1 - mat.poisson) * ix.e1[k][i] * iy.e1[l][j];
      K[alpha * n + beta] = scale * bend;
    }
  }
  // 点支撑罚函数：K += kp · Φ(ξs,ηs) Φᵀ，kp 相对弯曲刚度取大值以近似 w=0
  const kp = PENALTY_FACTOR * scale;
  for (const s of config.supports) addSupport(K, nx, ny, s, kp);

  // 勒让德基正交归一（e0=I），故广义质量 M = m0·I 为对角阵，逐元素白化即可，
  // 且不会把刚体模态的极小特征值压入浮点噪声。
  const m0 = mat.density * h * a * b;
  const whitened = new Float64Array(n * n);
  for (let r = 0; r < n * n; r++) whitened[r] = K[r] / m0;
  const eigen = symmetricEigen(whitened, n);

  // 瑞利阻尼：在参考频率 ω0 及其倍频处匹配损耗因子 η0
  const omega0 = 2 * Math.PI * mat.lossRefHz;
  const betaD = mat.lossFactor / (3 * omega0);
  const alphaD = (2 / 3) * mat.lossFactor * omega0;

  // 可信截止：阶数为 k 的勒让德多项式最高可表示约 (k+1)/2 个半波，
  // 对应可分辨弯曲半波数 m_x≈(nx)/2、m_y≈(ny)/2，再由板色散关系 ω²=D/ρh·κ⁴ 反推频率。
  const kxMax = Math.PI * Math.max(1, nx / 2) / a;
  const kyMax = Math.PI * Math.max(1, ny / 2) / b;
  const kx2 = kxMax * kxMax, ky2 = kyMax * kyMax;
  const kbMax4 = kx2 * kx2 + ky2 * ky2 + 2 * kx2 * ky2; // =(κx²+κy²)²
  // ω = √(D/ρh · κ⁴)，只开一次平方
  const trustFrequency = Math.sqrt(kbMax4 * D / (mat.density * h)) / (2 * Math.PI);

  const vectors = eigen.vectors;
  const modes: PlateMode[] = [];
  let keptModes = 0, bandModes = 0, bandHasTruncated = false;
  const modalFrequencies: number[] = [];
  for (let m = 0; m < n; m++) {
    const lambda = eigen.values[m];
    if (lambda < 0) continue; // 数值残差为负的伪模态丢弃
    const omega = Math.sqrt(lambda);
    const frequency = omega / (2 * Math.PI);
    modalFrequencies.push(frequency);
    if (frequency > config.bandMax * 1.02) continue;
    keptModes++;
    const coeff = new Float64Array(n);
    for (let r = 0; r < n; r++) coeff[r] = vectors[r * n + m];
    const shape = (xi: number, eta: number) => {
      const bx = basisValues(nx, xi).b, by = basisValues(ny, eta).b;
      let sum = 0;
      for (let k = 0; k < nx; k++) for (let l = 0; l < ny; l++) sum += coeff[at(k, l)] * bx[k] * by[l];
      return sum;
    };
    const zeta = Math.max(1e-5, (alphaD / Math.max(omega, 1e-6) + betaD * omega) / 2);
    const sigma = zeta * omega;
    const inBand = frequency >= config.bandMin && frequency <= config.bandMax;
    const truncated = frequency > trustFrequency;
    if (inBand) { bandModes++; if (truncated) bandHasTruncated = true; }
    modes.push({ index: keptModes - 1, frequency, omega, sigma, omegaDamped: Math.sqrt(Math.max(0, omega * omega - sigma * sigma)), shape, inBand, truncated });
  }
  return {
    config, modes, keptModes, bandModes, trustFrequency, bandHasTruncated,
    modalFrequencies: modalFrequencies.slice(0, 12), flexuralRigidity: D,
    width: a, height: b, thickness: h,
  };
}

function addSupport(K: Float64Array, nx: number, ny: number, support: SupportPoint, kp: number) {
  const n = nx * ny;
  const bx = basisValues(nx, support.x).b, by = basisValues(ny, support.y).b;
  const phi = new Float64Array(n);
  for (let k = 0; k < nx; k++) for (let l = 0; l < ny; l++) phi[k * ny + l] = bx[k] * by[l];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) K[r * n + c] += kp * phi[r] * phi[c];
}

/** 圆片网格单元中心到面板归一化坐标 */
export function cellToPanel(cell: number): { xi: number; eta: number } {
  const col = cell % 32, row = Math.floor(cell / 32);
  return { xi: (col + 0.5) / 32, eta: (row + 0.5) / 12 };
}
