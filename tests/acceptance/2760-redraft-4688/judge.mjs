import { readFileSync } from 'node:fs';
import { cpus, loadavg } from 'node:os';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';

const input = JSON.parse(readFileSync(0, 'utf8'));
const machine = input.fingerprint ?? fingerprint();
const verdict = Array.isArray(input.runs)
  ? judgeLimit({ limit: input.limit, runs: input.runs, fingerprint: machine, loads: input.loads, idle: input.idle })
  : null;
const fit = judgeLimit({
  limit: 1,
  runs: [0, 0, 0, 0, 0],
  fingerprint: machine,
  loads: [0, 0, 0, 0, 0].map(() => ({ start: 0, end: 0 })),
  idle: [0, 0, 0, 0, 0].map(() => 1000),
});
process.stdout.write(`${JSON.stringify({ verdict, fit, load: loadavg()[0], cores: cpus().length })}\n`);
