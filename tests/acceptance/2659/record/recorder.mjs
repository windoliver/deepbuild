import childProcess from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { basename, join } from 'node:path';

const out = process.env.RECORD_2659;
const suite = process.env.RECORD_2659_SUITE;
const lease = join(process.env.RECORD_2659_REPO, 'scripts', 'lease');
const original = childProcess.spawnSync;

const isDocument = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && typeof v.format === 'number' && v.items !== null && typeof v.items === 'object' && !Array.isArray(v.items);

function documentsIn(value, found, depth = 0) {
  if (isDocument(value)) { found.push(value); return; }
  if (depth > 6 || value === null || typeof value !== 'object') return;
  for (const inner of Object.values(value)) documentsIn(inner, found, depth + 1);
}

function note(bin, args, input) {
  const name = basename(String(bin));
  const lines = String(input ?? '').split('\n').filter((l) => l.trim() !== '').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  if (name.startsWith('deep-motion') && args[0] === 'eval') {
    for (const line of lines) appendFileSync(out, `${JSON.stringify({ suite, via: 'deep-motion eval', line })}\n`);
  } else if (name.startsWith('deep-show') || name.startsWith('deep-gpu')) {
    const found = [];
    for (const line of lines) documentsIn(line, found);
    for (const doc of found) appendFileSync(out, `${JSON.stringify({ suite, via: `${name} ${args[0]}`, line: { doc } })}\n`);
  }
}

childProcess.spawnSync = function recorded(bin, args = [], options = {}) {
  if (bin === 'cargo') return original.call(this, lease, ['cargo', ...args], options);
  note(bin, Array.isArray(args) ? args : [], options?.input);
  return original.call(this, bin, args, options);
};
syncBuiltinESMExports();
