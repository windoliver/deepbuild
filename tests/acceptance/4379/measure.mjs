import { spawnSync } from 'node:child_process';
import { loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const RUNS = 5;

function probe(bin, args) {
  const r = spawnSync(bin, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  if (r.status !== 0) throw Error(`${bin} ${args.join(' ')} exited ${r.status ?? r.signal}: ${(r.stderr ?? '').slice(-3000)}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1));
}

const sorted = (xs) => [...xs].sort((a, b) => a - b);
const at = (xs, q) => sorted(xs)[Math.min(xs.length - 1, Math.ceil(q * xs.length) - 1)];
const roundtrips = (r) => r.checkpoint_us.map((c, i) => c + r.restore_us[i]);

const [mode, ...rest] = process.argv.slice(2);
const read = {
  steps: ([bin, world, steps]) => {
    const r = probe(bin, ['steps', world, steps]);
    return { value: at(r.step_us, 0.95) / 1000, extra: { steps: r.step_us.length } };
  },
  cost: ([bin, world, steps, repeat]) => {
    const r = probe(bin, ['cost', world, steps, repeat]);
    return { value: at(roundtrips(r), 0.95), extra: { bytes: r.bytes, restored_same: r.restored_same, continues_same: r.continues_same } };
  },
  ratio: ([change, base, world, steps, repeat]) => {
    const c = probe(change, ['cost', world, steps, repeat]);
    const b = probe(base, ['cost', world, steps, repeat]);
    return {
      value: at(roundtrips(c), 0.5) / at(roundtrips(b), 0.5),
      extra: {
        change_bytes: c.bytes, base_bytes: b.bytes, change_roundtrip_us: at(roundtrips(c), 0.5), base_roundtrip_us: at(roundtrips(b), 0.5),
        restored_same: c.restored_same && b.restored_same, continues_same: c.continues_same && b.continues_same,
      },
    };
  },
}[mode];
if (!read) throw Error(`no mode ${mode}`);

read(rest);
const runs = [], loads = [], idle = [], extras = [];
for (let k = 0; k < RUNS; k++) {
  const start = loadavg()[0];
  const mark = idleMark();
  const { value, extra } = read(rest);
  idle.push(idleSince(mark));
  loads.push({ start, end: loadavg()[0] });
  runs.push(value);
  extras.push(extra);
}
const extra = Object.fromEntries(Object.keys(extras[0]).map((key) => [key, typeof extras[0][key] === 'boolean' ? extras.every((e) => e[key]) : extras.map((e) => e[key])]));
console.log(JSON.stringify({ runs, loads, idle, extra }));
