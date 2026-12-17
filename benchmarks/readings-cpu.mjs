import { createHash } from 'node:crypto';
import { loadavg } from 'node:os';
import { readingsOf, recompute, update } from '@deepbuild/readings';

function history(sessions, turns) {
  const events = [];
  for (let s = 0; s < sessions; s++) {
    const session = `S${s}`;
    for (let t = 0; t < turns; t++) {
      const id = `${session}T${t}`, ts = 1_760_000_000_000 + (s * turns + t) * 60_000;
      events.push(
        { session, id, ts, kind: 'user.ask', data: { msg: t, text: 'go on', from: 'person', tasks: [] } },
        { session, id: `h${id}`, ts: ts + 30_000, kind: 'stop.held', data: { stop: id, total: 3500, fast: 3000, snapshot_start: 500, code_changing: true, budget_cost: [] } },
        { session, id: `u${id}`, ts: ts + 31_000, kind: 'turn.usage', data: { turn: id, covers: 'turn', tokens: { input: 1000, cached: 0, output: 200 }, cost: { basis: 'reported', usd: 0.01 } } },
      );
    }
  }
  return events;
}

const digest = (rows) => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
function measure(work, run) {
  const load = loadavg()[0];
  const start = process.cpuUsage();
  const rows = run();
  const { user, system } = process.cpuUsage(start);
  if (!rows.length) throw Error('missing readings');
  const sha256 = digest(rows);
  console.log(JSON.stringify({ work, load, cpu_ms: (user + system) / 1000, rows: rows.length, sha256 }));
  return sha256;
}

recompute(history(20, 10));
const month = history(600, 10);
measure('600 sessions', () => readingsOf(recompute(month)));
const long = history(1, 3000);
const full = measure('one long session', () => readingsOf(recompute(long)));
const previous = recompute(long.slice(0, -3));
const fresh = long.slice(-3);
const updated = measure('one more turn', () => readingsOf(update(previous, fresh)));
if (updated !== full) throw Error('incremental readings differ from a full recompute');
