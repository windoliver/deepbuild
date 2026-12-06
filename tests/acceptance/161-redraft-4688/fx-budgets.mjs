import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fxPack } from '../../../benchmarks/fx-pack.mjs';
import { fingerprint, idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const env = { ...process.env, RUSTC_WRAPPER: '' };
const ids = Object.values(JSON.parse(readFileSync(join(root, 'packs', 'fx-1.0.0', 'pack.json'), 'utf8')).operators).map((operator) => operator.id);
const records = [];
let current = null;

function release(pkg, bin) {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', pkg, '--bin', bin], {
    cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'],
    // deadline: a cold release build of the GPU layer takes tens of minutes on a reference Mac; two hours only turns a hung cargo into BLOCKED
    timeout: 7_200_000,
  });
  if (built.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p ${pkg} --bin ${bin} exited ${built.status ?? built.signal}`);
  return fingerprint();
}

function once(bin, args, line) {
  const out = spawnSync(join(root, 'target', 'release', bin), args, {
    cwd: root, env, input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: one install or one deep-gpu run of 70 checks and 60 frames takes seconds; 30 minutes only turns a hung binary into BLOCKED
    timeout: 1_800_000,
  });
  if (out.status !== 0) throw Error(`BLOCKED: ${bin} ${args.join(' ')} exited ${out.status ?? out.signal}: ${(out.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
  if (bin === 'deep-gpu' && current) {
    current.checks = (answer.replies ?? []).slice(0, ids.length).map((reply, k) => ({
      id: ids[k], outcome: reply?.outcome ?? null, code: reply?.code ?? null, compile_ms: reply?.timing?.compile_ms ?? null,
      thread: reply?.timing?.thread ?? null, ui_thread: reply?.timing?.ui_thread ?? null,
    }));
  }
  return answer;
}

function runs(measure) {
  current = { warm: true };
  records.push(current);
  measure();
  const measured = [];
  for (let k = 0; k < 5; k++) {
    current = { warm: false };
    records.push(current);
    const loadStart = loadavg()[0];
    const mark = idleMark();
    const reading = measure();
    const idle = idleSince(mark);
    const loadEnd = loadavg()[0];
    Object.assign(current, reading, { loadStart, loadEnd, idle });
    measured.push({ ...reading, loadStart, loadEnd, idle });
  }
  return measured;
}

try {
  fxPack({ root, release, once, runs });
  console.log(JSON.stringify({ driver: 'fx-budgets', ok: true, cores: cpus().length, operators: ids, records }));
} catch (error) {
  console.log(JSON.stringify({ driver: 'fx-budgets', ok: false, error: String(error?.message ?? error), cores: cpus().length, operators: ids, records }));
}
