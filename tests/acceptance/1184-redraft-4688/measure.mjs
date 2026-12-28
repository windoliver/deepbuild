import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { readingLens } from '../../../benchmarks/reading-lens.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..', '..');
const LENS_PASS = 'scene3d.lens';
const TARGET = process.env.CARGO_TARGET_DIR ? resolve(ROOT, process.env.CARGO_TARGET_DIR) : join(ROOT, 'target');

const lens = { replies: 0, lensedFrames: 0, lensedWithPass: 0, plainFrames: 0, plainWithPass: 0 };

function count(answer) {
  const [plain, lensed] = answer.replies ?? [];
  lens.replies += 1;
  const timed = (reply) => (Array.isArray(reply?.frames) ? reply.frames : []).filter((f) => f && typeof f.passes_ms === 'object' && f.passes_ms !== null && Object.keys(f.passes_ms).length > 0);
  for (const f of timed(plain)) {
    lens.plainFrames += 1;
    if (LENS_PASS in f.passes_ms) lens.plainWithPass += 1;
  }
  for (const f of timed(lensed)) {
    lens.lensedFrames += 1;
    if (LENS_PASS in f.passes_ms) lens.lensedWithPass += 1;
  }
}

function release(pkg, bin) {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', pkg, '--bin', bin], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  if (built.status !== 0) throw Error(`cargo build --locked --release -p ${pkg} --bin ${bin} exited ${built.status}`);
  const toolchain = spawnSync('rustc', ['-V'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
  return { ...fingerprint(), build: { profile: 'release', toolchain } };
}

function once(bin, args, line) {
  const out = spawnSync(join(TARGET, 'release', bin), args, {
    cwd: ROOT, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: one run draws 2 x 330 frames at 1920 x 1080, seconds on a reference Mac; this only turns a hung GPU into a failure
    timeout: 300_000, killSignal: 'SIGKILL',
  });
  if (out.error) throw out.error;
  if (out.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${out.status}: ${(out.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
  count(answer);
  return answer;
}

function runs(one) {
  one();
  return Array.from({ length: 5 }, () => one());
}

const fake = mkdtempSync(join(tmpdir(), 'deep-1184-redraft-'));
const captured = [];
const print = console.log;
try {
  mkdirSync(join(fake, 'tests', 'acceptance', '1184'), { recursive: true });
  mkdirSync(join(fake, 'tests', 'acceptance', '465', 'fixtures'), { recursive: true });
  writeFileSync(join(fake, 'package.json'), '{ "type": "module" }\n');
  copyFileSync(join(HERE, 'page.ts'), join(fake, 'tests', 'acceptance', '1184', 'page.ts'));
  copyFileSync(join(ROOT, 'tests', 'acceptance', '465', 'fixtures', 'look.json'), join(fake, 'tests', 'acceptance', '465', 'fixtures', 'look.json'));
  console.log = (...parts) => {
    captured.push(parts.join(' '));
    print(...parts);
  };
  await readingLens({ root: fake, release, once, runs });
} finally {
  console.log = print;
  rmSync(fake, { recursive: true, force: true });
}

const report = captured.map((line) => {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}).find((value) => value && value.task === 'canvas-reading-lens');
if (!report) throw Error(`readingLens printed no canvas-reading-lens report: ${captured.join('\n').slice(0, 2000)}`);

const fit = judgeLimit({
  limit: 1,
  runs: report.runs.map(() => 0),
  fingerprint: report.fingerprint,
  loads: report.runs.map(() => ({ start: 0, end: 0 })),
  idle: report.runs.map((run) => run.idle),
});

print(JSON.stringify({ measured: { report, lens, fit, planted: loadavg()[0], cores: cpus().length } }));
