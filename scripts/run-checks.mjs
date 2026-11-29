// 依次打包并运行结构声学全部验证套件。运行：node scripts/run-checks.mjs
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const suites = [
  'eigen-tridiag', 'eigen-recon', 'eigen-rotate', 'eigen-check',
  'model-check', 'respond-check', 'validate-check', 'e2e-check',
];
let failed = 0;
for (const name of suites) {
  const entry = `scripts/${name}.ts`, out = `scripts/.${name}.mjs`;
  await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' });
  try {
    execFileSync(process.execPath, [out], { stdio: 'pipe' });
    console.log(`PASS ${name}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${name}\n${String(e.stdout ?? e.message)}`);
  } finally {
    rmSync(out, { force: true });
  }
}
if (failed) { console.error(`\n${failed} 个验证套件失败`); process.exit(1); }
console.log('\n全部结构声学验证通过 ✓');
