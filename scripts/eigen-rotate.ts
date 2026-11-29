const n = 5;
let seed = 7;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const src = new Float64Array(n * n);
for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { const x = rand() * 2 - 1; src[i * n + j] = x; src[j * n + i] = x; }
const p = 1, q = 3;
const a = new Float64Array(src);
const apq = a[p*n+q], app = a[p*n+p], aqq = a[q*n+q];
const theta=(app-aqq)/(2*apq); const t=(theta>0?1:-1)/(Math.abs(theta)+Math.sqrt(1+theta*theta));
const c = 1/Math.sqrt(1+t*t), s = t*c;
// 就地
a[p*n+p] = c*c*app - 2*s*c*apq + s*s*aqq;
a[q*n+q] = s*s*app + 2*s*c*apq + c*c*aqq;
a[p*n+q]=0; a[q*n+p]=0;
for (let i=0;i<n;i++){ if(i===p||i===q)continue; const aip=a[i*n+p],aiq=a[i*n+q]; const np=c*aip-s*aiq,nq=s*aip+c*aiq; a[i*n+p]=np;a[p*n+i]=np;a[i*n+q]=nq;a[q*n+i]=nq; }
// 暴力 R^T src R
const R = new Float64Array(n*n); for(let i=0;i<n;i++)R[i*n+i]=1;
R[p*n+p]=c;R[p*n+q]=-s;R[q*n+p]=s;R[q*n+q]=c;
const mul=(X:Float64Array,Y:Float64Array)=>{const Z=new Float64Array(n*n);for(let i=0;i<n;i++)for(let k=0;k<n;k++){const x=X[i*n+k];if(!x)continue;for(let j=0;j<n;j++)Z[i*n+j]+=x*Y[k*n+j];}return Z;};
const RT=new Float64Array(n*n);for(let i=0;i<n;i++)for(let j=0;j<n;j++)RT[i*n+j]=R[j*n+i];
const brute=mul(mul(RT,src),R);
let diff=0; for(let i=0;i<n*n;i++)diff=Math.max(diff,Math.abs(a[i]-brute[i]));
console.log('就地 vs R^TAR 最大差异:', diff.toExponential(2));
console.log('brute pq (应0):', brute[p*n+q].toExponential(2), ' 就地 pq:', a[p*n+q]);
