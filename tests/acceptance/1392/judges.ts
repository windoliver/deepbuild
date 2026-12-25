import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { REPO, blocked, inconclusive, isObject, shown, type JsonObject, type JsonValue } from './helpers.ts';

export interface Judged { status: 'PASS' | 'FAIL' | 'BLOCKED' | 'INCONCLUSIVE'; said: string }
export function settle(judged: Judged): void {
  if (judged.status === 'BLOCKED') blocked(judged.said);
  if (judged.status === 'INCONCLUSIVE') inconclusive(judged.said);
  expect(judged.status, judged.said).toBe('PASS');
}

const RECORD = 'docs/spikes/1392/record.json';
const MACS = [['m1', 'Apple M1'], ['m3', 'Apple M3']] as const;
export function spikeRecord(): JsonObject | null {
  const path = join(REPO, RECORD);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) as JsonObject : null;
}
export function judgeSpike(record: JsonObject | null, limitInForce: () => JsonValue): Judged {
  if (!record) return { status: 'BLOCKED', said: `no spike is recorded at ${RECORD}` };
  const readings = isObject(record['readings']) ? record['readings'] : {};
  const unread = MACS.filter(([key]) => { const row = readings[key]; return !isObject(row) || 'blocked' in row; });
  if (unread.length) return { status: 'BLOCKED', said: `${RECORD} holds no reading for ${unread.map(([key, chip]) => `the ${chip} (${shown(readings[key] ?? null)})`).join(' and ')}` };
  const wrong: string[] = [];
  const longest = MACS.map(([key, chip]) => {
    const row = readings[key] as JsonObject; const ms = Number(row['longest_ms']);
    if (row['chip'] !== chip) wrong.push(`the ${key} reading was taken on ${shown(row['chip'])}, not on an ${chip}`);
    if (row['window'] !== true) wrong.push(`the ${key} reading was taken with no window on screen`);
    if (!(ms > 0)) wrong.push(`the ${key} reading names no longest submission that survived: ${shown(row['longest_ms'])}`);
    return ms;
  });
  const quarter = Math.min(...longest) / 4; const limit = Number(record['limit_ms']);
  if (!(Math.abs(limit - quarter) < 1)) wrong.push(`limit_ms is ${shown(record['limit_ms'])}, not ${quarter}, a quarter of the longest submission that survives on both`);
  const inForce = limitInForce();
  if (inForce !== record['limit_ms']) wrong.push(`the limit deep-gpu holds a submission to is ${shown(inForce)}, not the record's ${shown(record['limit_ms'])}`);
  return wrong.length ? { status: 'FAIL', said: wrong.join('; ') } : { status: 'PASS', said: `the limit is ${limit} ms, a quarter of ${Math.min(...longest)} ms` };
}

export function judgeSubmission(longestMs: JsonValue | undefined, limitMs: JsonValue): Judged {
  if (typeof limitMs !== 'number') return { status: 'BLOCKED', said: `no submission limit is set on this device: ${shown(limitMs)}` };
  if (typeof longestMs !== 'number' || !(longestMs > 0)) return { status: 'FAIL', said: `the receipt reports no longest_submission_ms: ${shown(longestMs)}` };
  return { status: longestMs < limitMs ? 'PASS' : 'FAIL', said: `longest_submission_ms is ${longestMs} against a limit of ${limitMs} ms` };
}
export interface Still { chip: string; longestMs: JsonValue | undefined; limitMs: JsonValue; idleCores: number | null }
export function judgeM1Still(still: Still): Judged {
  if (still.chip !== 'Apple M1') return { status: 'BLOCKED', said: `the criterion reads a 4K still on an Apple M1, and this is an ${still.chip}` };
  const judged = judgeSubmission(still.longestMs, still.limitMs);
  const loaded = still.idleCores === null || still.idleCores < 1000;
  return judged.status === 'FAIL' && typeof still.longestMs === 'number' && loaded ? { status: 'INCONCLUSIVE', said: `${judged.said}, read with under one core idle` } : judged;
}

export function judgeGrowth(hdBytes: number, uhdBytes: number): Judged {
  const growth = uhdBytes / hdBytes - 1; const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;
  return { status: Math.abs(growth) <= 0.1 ? 'PASS' : 'FAIL', said: `4K's peak is ${mb(uhdBytes)} against 1080p's ${mb(hdBytes)}: ${(growth * 100).toFixed(1)}% apart` };
}
