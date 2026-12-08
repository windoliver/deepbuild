import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { judgeLimit } from '../../../scripts/benchmark.mjs';
import { granted, lastJson, tail } from '../4393/helpers.mjs';

const MEASURE = fileURLToPath(new URL('./measure.mjs', import.meta.url));

export function measured(args) {
  const run = granted('timed', [process.execPath, MEASURE, ...args]);
  const reading = lastJson(run.stdout);
  if (run.status !== 0 || !reading) assert.fail(`BLOCKED: measure.mjs ${args.join(' ')} exited ${run.status}: ${tail(run.stderr)}\n${tail(run.stdout)}`);
  return reading;
}

export function judged(name, { runs, loads, idle }, fingerprint, limit) {
  const verdict = judgeLimit({ limit, runs, fingerprint, loads, idle });
  const shown = `${name}: ${runs.map((r) => r.toFixed(4)).join(', ')} against ${limit.toFixed(4)}; idle ${JSON.stringify(idle)} thousandths of a core; loads ${loads.map((l) => `${l.start.toFixed(1)}→${l.end.toFixed(1)}`).join(', ')}; machine ${fingerprint?.model} ${fingerprint?.chip}`;
  console.log(`${verdict.status} ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`);
  return verdict.status === 'PASS' ? [] : [`${verdict.status}: ${shown}${verdict.reason ? `: ${verdict.reason}` : ''}`];
}
