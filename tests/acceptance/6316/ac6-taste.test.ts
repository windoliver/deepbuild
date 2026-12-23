import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { look } from '../178/helpers.ts';
import { REPO, TIMEOUT, finalCall, finalPng, inconclusive, realtimeCall, runTraced, sha256, useDir, useGpu, type JsonObject, type JsonValue } from '../2773/helpers.ts';
import { LAMP_SLIDES_PAST, fourBallsInARow } from './fixtures.ts';
import { AC, SAMPLES } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = join(REPO, 'docs', 'evidence', '6316');
const TASTE = join(REPO, 'tests', 'acceptance', '6316', 'TASTE.json');
const toLookAt = (call: JsonObject): JsonObject => ({ ...call, look: { ...look(), tone_map: 'agx', exposure: 5 } });

describe(`${AC[6]} the pictures of steel, a coat, a thin film and sheen while a softbox slides past, and the one taste call on them`, () => {
  it(`${AC[6]} the run writes the four balls with the lamp at three places, in real time and as a final, from the renderer's own output, and the recorded call on exactly those says they look right`, () => {
    const out = dir();
    const shots = Object.entries(LAMP_SLIDES_PAST).flatMap(([place, x]) => {
      const drawn = fourBallsInARow(out, x);
      return [{ name: `lamp-${place}-realtime.png`, call: toLookAt(realtimeCall(drawn)) }, { name: `lamp-${place}-final.png`, call: toLookAt(finalCall(drawn, { samples: SAMPLES })) }];
    });
    const replies = runTraced(gpu(), out, shots.map((shot) => shot.call));
    mkdirSync(SHOTS, { recursive: true });
    const hashes = Object.fromEntries(shots.map(({ name }, k) => {
      const png = finalPng(out, replies[k]!, name);
      writeFileSync(join(SHOTS, name), png);
      return [name, sha256(png)];
    }));
    const listed = Object.entries(hashes).map(([name, hash]) => `  docs/evidence/6316/${name}  ${hash}`).join('\n');
    console.log(`${AC[6]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/6316/TASTE.json`);
    const call = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and the criterion').toEqual([6316, '#6316.939cf9f9']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the six pictures').toEqual(Object.keys(hashes).sort());
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}`);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])}`).toBe('looks_right');
  }, TIMEOUT);
});
