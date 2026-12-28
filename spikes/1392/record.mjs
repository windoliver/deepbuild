import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RECORD = resolve(HERE, '../../docs/spikes/1392/record.json');
const CHIPS = { 'Apple M1': 'm1', 'Apple M3': 'm3' };

const cap = process.argv.indexOf('--longest');
const passed = cap < 0 ? [] : ['--longest', process.argv[cap + 1]];

function readThisMac() {
  const folder = mkdtempSync(join(tmpdir(), 'spike-1392-'));
  const hold = join(folder, 'hold');
  const steps = [['swiftc', '-O', '-o', hold, join(HERE, 'hold.swift')], [hold, ...passed], [hold, ...passed, '--beside']];
  const said = [];
  for (const [command, ...args] of steps) {
    const run = spawnSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    if (run.error) console.error(`BLOCKED: ${run.error.message}`);
    if (run.status !== 0) break;
    said.push(run.stdout);
  }
  rmSync(folder, { recursive: true, force: true });
  if (said.length < steps.length) process.exit(1);
  return { alone: JSON.parse(said[1]), beside: JSON.parse(said[2]) };
}

function limitOf(readings) {
  const longest = Object.values(CHIPS).map((key) => readings[key].longest_ms);
  return longest.every((ms) => ms > 0) ? Math.round(Math.min(...longest) / 4) : null;
}

const { alone, beside } = readThisMac();
if (!alone.window || !beside.window) {
  console.error('INCONCLUSIVE: the window left the screen during the reading, so nothing was recorded');
  process.exit(1);
}
const reading = { chip: alone.chip, system: alone.system, window: true, longest_ms: Math.min(alone.longest_ms, beside.longest_ms), alone, beside };
console.log(`${alone.chip}: the longest submission that survived ran ${Math.round(alone.longest_ms)} ms alone and ${Math.round(beside.longest_ms)} ms beside another`);
const key = CHIPS[alone.chip];
if (!key) {
  console.log(`Nothing was recorded: the limit is read on an ${Object.keys(CHIPS).join(' and an ')}`);
  process.exit(0);
}
const record = JSON.parse(readFileSync(RECORD, 'utf8'));
record.readings[key] = reading;
record.limit_ms = limitOf(record.readings);
writeFileSync(RECORD, `${JSON.stringify(record, null, 1)}\n`);
console.log(record.limit_ms ? `The limit is ${record.limit_ms} ms` : 'No limit is set until the other chip is read');
