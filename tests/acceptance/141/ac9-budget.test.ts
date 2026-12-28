import { accessSync, constants, statSync } from 'node:fs';
import { cpus, homedir, loadavg } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fingerprint, idleMark, idleSince, judgeMachine } from '../../../scripts/benchmark.mjs';
import { AC, TIMEOUT, arr, blocked, inconclusive, obj, runImport, shippedImportFixtures, shippedLane, sizeOf, verdictOf, world } from './helpers.ts';

const LANE_LIMIT_MS = 600_000;
const EVIDENCE_LIMIT_BYTES = 500_000_000;

interface Reading { ms: number; bytes: number; idle: number | null; load: { start: number; end: number }; cores: number; machine: { status: string; reason?: string }; unrun: string[] }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; reason: string }

function installedImporter(): string | null {
  const shipped = String(shippedLane()['importer']);
  const path = shipped.startsWith('~/') ? join(homedir(), shipped.slice(2)) : shipped;
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile() ? path : null;
  } catch {
    return null;
  }
}

function readOneRun(): Reading {
  const w = world(null);
  const start = loadavg()[0]!;
  const mark = idleMark();
  const began = performance.now();
  const record = runImport(w, { shipped: true, home: homedir() });
  const ms = performance.now() - began;
  const idle = idleSince(mark);
  const rows = arr(record['rows'], "the import lane's rows").map((r) => obj(r, 'a row'));
  const unrun = rows.filter((r) => verdictOf(r) === 'BLOCKED').map((r) => `${String(r['fixture'])}: ${String(r['reason'])}`);
  return { ms, bytes: sizeOf(w.store), idle, load: { start, end: loadavg()[0]! }, cores: cpus().length, machine: judgeMachine(fingerprint()), unrun };
}

function judged(r: Reading): Judged {
  const shown = `the lane took ${(r.ms / 1000).toFixed(1)} s and kept ${(r.bytes / 1e6).toFixed(1)} MB; load ${r.load.start.toFixed(2)} → ${r.load.end.toFixed(2)} on ${r.cores} cores; ${r.idle === null ? 'idle cores unread' : `${(r.idle / 1000).toFixed(2)} cores idle`}`;
  if (r.unrun.length) return { status: 'BLOCKED', reason: `rows that didn't run aren't a lane run: ${r.unrun.join('; ')}; ${shown}` };
  if (r.bytes >= EVIDENCE_LIMIT_BYTES) return { status: 'FAIL', reason: `the run kept 500 MB or more of local evidence: ${shown}` };
  if (r.machine.status !== 'PASS') return { status: 'INCONCLUSIVE', reason: `${r.machine.reason ?? 'off the reference Macs'}; ${shown}` };
  if (r.idle === null || r.idle < 1000) return { status: 'INCONCLUSIVE', reason: `the run left under one core idle, so it was loaded: ${shown}` };
  if (r.ms >= LANE_LIMIT_MS) return { status: 'FAIL', reason: `the lane took 10 minutes or more: ${shown}` };
  return { status: 'PASS', reason: shown };
}

it(`${AC[9]} one warm run of the import lane over the shipped fixtures, against the importer installed at the shipped path, takes under 10 minutes and keeps under 500 MB of local evidence, judged only on a reference Mac at rest`, () => {
  expect(shippedImportFixtures().length, 'the R6 import fixtures').toBeGreaterThan(0);
  if (!installedImporter()) blocked(`no importer is installed at ${String(shippedLane()['importer'])}, so no lane run against it can be read`);
  const verdict = judged(readOneRun());
  console.log(`${AC[9]} ${verdict.status}: ${verdict.reason}`);
  if (verdict.status === 'BLOCKED') blocked(verdict.reason);
  if (verdict.status === 'INCONCLUSIVE') inconclusive(verdict.reason);
  expect(verdict.status, verdict.reason).toBe('PASS');
}, TIMEOUT);
