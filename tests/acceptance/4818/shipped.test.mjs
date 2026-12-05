import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { AC4, BENCH_PASSES, REFERENCE_MODELS, REPO, SHIPPED_COSTS, requireReferenceMac } from './helpers.mjs';

const SIDES = ['rw_bytes_per_px', 'us_per_mb', 'step_mb', 'us_per_mb_above'];
const builds = [['cargo', 'build', '--locked', '--bin', 'deep-gpu'], ['cargo', 'build', '--locked', '--release', '-p', 'deep-show']];

function buildForTheBench() {
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  for (const build of builds) {
    const built = spawnSync('sh', ['scripts/lease', ...build], { cwd: REPO, encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 });
    assert.equal(built.status, 0, `sh scripts/lease ${build.join(' ')} builds what the bench runs: ${built.error?.message ?? built.stderr.slice(-3000)}`);
  }
}

const missingSides = (terms) => BENCH_PASSES.flatMap((pass) => {
  const missing = SIDES.filter((k) => !(typeof terms?.[pass]?.[k] === 'number' && terms[pass][k] >= 0));
  return missing.length ? [`${pass} lacks ${missing.join(', ')}: ${JSON.stringify(terms?.[pass])}`] : [];
});

const table = (terms) => BENCH_PASSES.map((pass) => `| ${pass} | ${terms[pass].rw_bytes_per_px} | ${terms[pass].us_per_mb} | ${terms[pass].step_mb} | ${terms[pass].us_per_mb_above} |`).join('\n');

test(`${AC4} the shipped terms of every pass the bench measures are written on a reference Mac at both sides of the step, and this reference Mac's bench measures both`, { timeout: 7_200_000 }, () => {
  const shipped = JSON.parse(readFileSync(SHIPPED_COSTS, 'utf8'));
  assert.ok(REFERENCE_MODELS.includes(shipped.fingerprint?.model), `crates/deep-canvas/costs.json was written on a reference Mac (${REFERENCE_MODELS.join(', ')}); its fingerprint is ${JSON.stringify(shipped.fingerprint)}`);
  assert.deepEqual(missingSides(shipped.terms), [], 'crates/deep-canvas/costs.json writes each measured pass a term each side of its step, the traffic between them and its bytes a pixel read and written');
  console.log(`shipped on ${shipped.fingerprint.model}\n| Pass | Bytes a pixel read and written | µs a MB under | Step, MB | µs a MB above |\n|---|---|---|---|---|\n${table(shipped.terms)}`);
  requireReferenceMac();
  buildForTheBench();
  const bench = spawnSync(process.execPath, [join(REPO, 'benchmarks', 'canvas.mjs'), 'costs'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3_000_000, killSignal: 'SIGKILL' });
  assert.equal(bench.status, 0, `node benchmarks/canvas.mjs costs runs: ${bench.stderr.slice(-3000)}`);
  const report = JSON.parse(bench.stdout.trim().split('\n').at(-1));
  assert.deepEqual(missingSides(report.terms), [], `node benchmarks/canvas.mjs costs on this ${report.fingerprint?.model} measures each pass a term each side of its step`);
  console.log(`measured on ${report.fingerprint.model}\n| Pass | Bytes a pixel read and written | µs a MB under | Step, MB | µs a MB above |\n|---|---|---|---|---|\n${table(report.terms)}`);
});
