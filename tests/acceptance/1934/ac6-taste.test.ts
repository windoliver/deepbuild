import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO, TIMEOUT, finalCall, finalPng, inconclusive, realtimeCall, sha256, useDir, useGpu, type JsonValue } from '../2773/helpers.ts';
import { ANGLES, plateBesideItsTwin } from './fixtures.ts';
import { AC, runWithRays } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const SHOTS = 'docs/evidence/1934';
const TASTE = 'tests/acceptance/1934/TASTE.json';

describe(`${AC[6]} the pictures of the coated plate beside its twin, and the one taste call on them`, () => {
  it(`${AC[6]} the run writes the plate at 0°, 60° and 80° in raster and traced, and the recorded call on exactly those says a lacquered glow looks right`, () => {
    const out = dir();
    const shots = ANGLES.flatMap((angle) => {
      const drawn = plateBesideItsTwin(out, angle, { coat: 1 });
      return [{ name: `plate-${angle}-raster.png`, call: realtimeCall(drawn) }, { name: `plate-${angle}-traced.png`, call: finalCall(drawn, { samples: 64 }) }];
    });
    const replies = runWithRays(gpu(), out, shots.map(({ call }) => call));
    mkdirSync(join(REPO, SHOTS), { recursive: true });
    const hashes = Object.fromEntries(shots.map(({ name }, k) => {
      const png = finalPng(out, replies[k]!, name);
      writeFileSync(join(REPO, SHOTS, name), png);
      return [name, sha256(png)];
    }));
    const listed = Object.entries(hashes).map(([name, hash]) => `  ${SHOTS}/${name}  ${hash}`).join('\n');
    console.log(`${AC[6]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(join(REPO, TASTE))) inconclusive(`no taste call is recorded: judge\n${listed}\nand record the answer in ${TASTE}`);
    const call = JSON.parse(readFileSync(join(REPO, TASTE), 'utf8')) as Record<string, JsonValue>;
    expect([call['issue'], call['criterion']], 'TASTE.json: the issue and the criterion').toEqual([1934, '#1934.6cd0be51']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (call['screenshots'] ?? {}) as Record<string, JsonValue>;
    const other = [...new Set([...Object.keys(hashes), ...Object.keys(recorded)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.join(', ')}`);
    expect(call['verdict'], `the taste call by ${String(call['who'])} at ${String(call['when'])}`).toBe('looks_right');
  }, TIMEOUT);
});
