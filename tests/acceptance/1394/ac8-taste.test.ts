import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hallDoc, smokeDoc } from './fixtures.ts';
import { AC, EVIDENCE, REPO, TIMEOUT, firstFrame, inconclusive, liveCall, mediaOf, obj, readNamed, referenceCall, requireMetal, runGpu, sha256, useDir, useGpu, writeJson, type JsonValue, type Size } from './helpers.ts';

const gpu = useGpu();
const dir = useDir();
const TASTE = join(REPO, 'tests', 'acceptance', '1394', 'TASTE.json');
const SIZE: Size = [480, 270];
const SAMPLES = 1024;
const NAMES = ['fog-live.png', 'fog-reference.png', 'smoke-live.png', 'smoke-reference.png'];

describe(`${AC[8]} the pictures and the one taste call on them`, () => {
  it(`${AC[8]} the run writes fog and smoke live beside their reference from the fixture documents, and the recorded call on exactly those says they look right`, () => {
    requireMetal();
    const out = dir(); const smoke = smokeDoc(out, SIZE);
    const fog = { doc: writeJson(out, 'fog', hallDoc({ size: SIZE })), size: SIZE }; const plume = { doc: writeJson(out, 'smoke', smoke.doc), size: SIZE, assets: smoke.assets };
    const replies = runGpu(gpu(), out, [liveCall(fog), referenceCall({ ...fog, samples: SAMPLES }), liveCall(plume), referenceCall({ ...plume, samples: SAMPLES })]);
    const frames = replies.map((r, k) => firstFrame(r, NAMES[k]!));
    ([['mist', 0], ['plume', 2]] as const).forEach(([item, k]) => expect(mediaOf(obj(frames[k]!['volumes'], `${NAMES[k]}: volumes`)['media'], item, NAMES[k]!), `${item}: live and reference read one medium`).toEqual(mediaOf(replies[k + 1]!['media'], item, NAMES[k + 1]!)));
    mkdirSync(EVIDENCE, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((name, k) => { const png = readNamed(out, frames[k]!['final'], 'png', name); writeFileSync(join(EVIDENCE, name), png); hashes[name] = sha256(png); });
    const listed = NAMES.map((n) => `  docs/evidence/1394/${n}  ${hashes[n]}`).join('\n');
    console.log(`${AC[8]}: written from this run's pixels:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/1394/TASTE.json`);
    const c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>;
    expect([c['issue'], c['criterion']], 'TASTE.json: issue and criterion').toEqual([1394, '#1394.80b0b79a']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = (c['screenshots'] ?? {}) as Record<string, JsonValue>;
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four pictures').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${String(recorded[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right`);
  }, TIMEOUT);
});
