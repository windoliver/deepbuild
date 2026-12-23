import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { DOC, FLICKS, TIMEOUT, arr, binOf, blocked, obj, presented, scenario, show, showCall, type JsonObject, type JsonValue } from '../535/helpers.ts';
import { SIZE, STEP_RATE, trafficDocument } from './traffic.ts';

export const AC = { 1: 'AC1 #6297.a4ee5b39', 2: 'AC2 #6297.00699059', 3: 'AC3 #6297.812b10af' } as const;
export type Status = 'PASS' | 'FAIL' | 'INCONCLUSIVE';
export interface Export { cpu: number; resident: number; footprint: number; frames: { step: number; png: Buffer }[] }

function read(text: string, pattern: RegExp, what: string): number {
  const found = [...text.matchAll(pattern)].at(-1);
  expect(found, `/usr/bin/time -l reports ${what}: ${text.slice(-1500)}`).toBeDefined();
  return Number(found![1]);
}

export function exportLast(frames: number, seconds: number, temp: () => string): Export {
  if (process.platform !== 'darwin') blocked('/usr/bin/time -l, which reads a child\'s CPU time and peak memory, is macOS\'s');
  const [evidence, out] = [temp(), join(temp(), 'frames')];
  const what = `the last ${frames} frames of the ${seconds} s piece`;
  const range = [seconds * STEP_RATE - frames, seconds * STEP_RATE].map((step) => (step * FLICKS) / STEP_RATE);
  const calls: JsonObject[] = [showCall(DOC(1), trafficDocument(evidence, seconds)), { call: 'export', doc: DOC(1), out, range, size: SIZE, video: { codec: 'png_seq' }, frame_rate: [STEP_RATE, 1] }];
  const run = spawnSync('/usr/bin/time', ['-l', binOf(), 'run'], { input: `${JSON.stringify(scenario(evidence, [DOC(1)], calls, { rect: [0, 0, ...SIZE] }))}\n`, encoding: 'utf8', maxBuffer: 2 ** 30, timeout: TIMEOUT, killSignal: 'SIGKILL' });
  expect(run.status, `${what}: deep-show run exits 0 (${run.signal ?? run.error?.message ?? 'no signal'}): ${run.stdout?.slice(0, 800)} ${run.stderr?.slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse(run.stdout) as JsonValue, `${what}: the answer`);
  expect(answer['ok'], `${what}: deep-show run takes the scenario: ${show(answer)}`).toBe(true);
  const [shown, exported] = arr(answer['replies'], `${what}: replies`).map((reply) => obj(reply, `${what}: a reply`));
  presented(shown!, `the ${seconds} s piece`);
  expect(exported!['outcome'], `${what} are exported: ${show(exported)}`).toBe('exported');
  const names = readdirSync(out).filter((name) => name.endsWith('.png')).sort();
  expect(names.length, `${what}: a PNG each`).toBe(frames);
  return {
    cpu: read(run.stderr, /([\d.]+) user/g, 'user CPU seconds') + read(run.stderr, /([\d.]+) sys/g, 'system CPU seconds'),
    resident: read(run.stderr, /(\d+)\s+maximum resident set size/g, 'the peak resident set'),
    footprint: read(run.stderr, /(\d+)\s+peak memory footprint/g, 'the peak memory footprint'),
    frames: names.map((name, i) => ({ step: seconds * STEP_RATE - frames + i, png: readFileSync(join(out, name)) })),
  };
}
