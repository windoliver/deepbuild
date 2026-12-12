import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const here = fileURLToPath(new URL('./', import.meta.url));
const env = { ...process.env, RUSTC_WRAPPER: '' };
const pack = join(root, 'packs', 'fx-1.0.0');
const { fit, over, size } = JSON.parse(process.argv[2] ?? '{}');
const dir = mkdtempSync(join(tmpdir(), 'deep-161-costs-'));

function build() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'], {
    cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'],
    // deadline: a cold release build of the GPU layer takes tens of minutes on a reference Mac; two hours only turns a hung cargo into BLOCKED
    timeout: 7_200_000,
  });
  if (built.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-gpu-layer --bin deep-gpu exited ${built.status ?? built.signal}`);
}

function gpu(calls) {
  const out = spawnSync(join(root, 'target', 'release', 'deep-gpu'), ['run'], {
    cwd: root, env, input: `${JSON.stringify({ out: dir, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30,
    // deadline: one calibrate run times about 100 graphs six times each at up to 250 ms of GPU time, a few minutes; 40 minutes only turns a hung binary into BLOCKED
    timeout: 2_400_000,
  });
  if (out.status !== 0) throw Error(`BLOCKED: deep-gpu run exited ${out.status ?? out.signal}: ${(out.stderr ?? '').slice(-2000)}`);
  const answer = JSON.parse(out.stdout.trim().split('\n').at(-1));
  if (answer.ok !== true) throw Error(`BLOCKED: deep-gpu answered ${JSON.stringify(answer).slice(0, 1500)}`);
  return answer.replies;
}

function calibrate() {
  const [reply] = gpu([{ call: 'calibrate' }]);
  if (!Array.isArray(reply?.graphs)) throw Error(`BLOCKED: calibrate answered ${JSON.stringify(reply).slice(0, 1500)}`);
  return Object.fromEntries(reply.graphs.filter((row) => row.origin === 'pack').map((row) => [row.name, { measured_ns: row.measured_ns, declared_ns: row.declared_ns ?? null, p95_ns: row.p95_ns }]));
}

function groupDoc(ops) {
  const items = {
    graded: { kind: 'group@1', params: { passes: ops.map((op) => ({ op, params: {} })), isolate: true } },
    ground: { kind: 'rect@1', parent: 'graded', params: { box: [0, 0, size[0], size[1]], paint: { fill: { role: 'accent' } } } },
  };
  let order = 0;
  for (const [id, item] of Object.entries(items)) Object.assign(item, { id, name: id, order: `a${order++}` });
  return { format: 1, profile: 'figure', title: 'Five operators', description: 'A group naming five fx@1 operators.', size, transport: { span: '4s' }, seed: 161,
    requires: { modules: { effects: '^1' } }, budget: { class: 'figure' }, packs: ['deepbuild/fx@1.0.0'], items };
}

function groups() {
  const look = JSON.parse(readFileSync(join(here, 'fixtures', 'look.json'), 'utf8'));
  const live = (name, ops) => {
    const doc = join(dir, `${name}.json`);
    writeFileSync(doc, JSON.stringify(groupDoc(ops)));
    return { call: 'live', look, fps: 60, packs: [pack], frames: 2, sessions: [{ session: name, writer: 'agent:t161', doc, size }] };
  };
  const replies = gpu([live('fit', fit), live('over', over)]);
  const session = (reply) => {
    if (reply?.code) throw Error(`BLOCKED: the live call answered ${JSON.stringify(reply).slice(0, 1500)}`);
    return reply?.sessions?.[0] ?? null;
  };
  return { fit: session(replies[0]), over: session(replies[1]) };
}

try {
  if (!Array.isArray(fit) || !Array.isArray(over) || !Array.isArray(size)) throw Error('BLOCKED: cost-runs.mjs takes {fit, over, size} as its argument');
  build();
  calibrate();
  const records = [];
  for (let k = 0; k < 5; k++) {
    const loadStart = loadavg()[0];
    const mark = idleMark();
    const costs = calibrate();
    const idle = idleSince(mark);
    const loadEnd = loadavg()[0];
    records.push({ costs, loadStart, loadEnd, idle });
  }
  let shown;
  try {
    shown = groups();
  } catch (error) {
    shown = { error: String(error?.message ?? error) };
  }
  console.log(JSON.stringify({ driver: 'cost-runs', ok: true, cores: cpus().length, records, groups: shown }));
} catch (error) {
  console.log(JSON.stringify({ driver: 'cost-runs', ok: false, error: String(error?.message ?? error), cores: cpus().length }));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
