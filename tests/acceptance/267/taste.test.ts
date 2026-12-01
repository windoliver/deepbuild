import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, REPO, SHA, TIMEOUT, ac, apng, bridgeDoc, ceilingDoc, framesOf, inconclusive, rainDoc, requireGpu, run, sha256, show, useBins, useDir,
  view3dCall, wallDoc, writeJson, type JsonObject, type JsonValue,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const SHOTS = join(REPO, 'target', 'acceptance', '267');
const TASTE = join(REPO, 'tests', 'acceptance', '267', 'TASTE.json');
const SCREENSHOTS = ['wall.png', 'bridge.png', 'ceiling.png', 'stretched-drops.png'] as const;
const RECORDINGS = ['landing.apng'] as const;
const SHOT: [number, number] = [640, 360];
const REC: [number, number] = [320, 180];
const FPS = 30;

describe(`${ac(8)} the screenshots and the recording, and the one taste call on them`, () => {
  it(`${ac(8)} the run writes droplets resting on the 3 m wall, on the floor under the bridge and on the ceiling underside, the stretched sphere drops, and a recording of the droplets landing, from the canvas's own frames, and the recorded call on exactly those says they look right`, () => {
    requireGpu();
    const d = dir();
    const docs = {
      wall: writeJson(d, 'wall.json', wallDoc()), bridge: writeJson(d, 'bridge.json', bridgeDoc()),
      ceiling: writeJson(d, 'ceiling.json', ceilingDoc('rest')), rain: writeJson(d, 'rain.json', rainDoc()),
    };
    const shot = (doc: string, frame: number): JsonObject => view3dCall({ doc, size: SHOT, fps: FPS, from: frame, frames: 1, capture: [frame], targets: ['final'] });
    const calls = [shot(docs.wall, 75), shot(docs.bridge, 60), shot(docs.ceiling, 60), shot(docs.rain, 45), view3dCall({ doc: docs.wall, size: REC, fps: FPS, from: 0, frames: 60, capture: 'every', targets: ['final'] })];
    const replies = run(bins.bin('deep-gpu'), d, calls);
    const png = (hash: string | null, what: string): Buffer => {
      expect(hash, `${what}: the canvas's final PNG, named by its SHA-256`).toMatch(SHA);
      const bytes = readFileSync(join(d, `${hash!}.png`));
      expect(sha256(bytes), `${what}: the PNG hashes to its name`).toBe(hash);
      return bytes;
    };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    const keep = (name: string, bytes: Buffer): void => { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); };
    SCREENSHOTS.forEach((name, i) => {
      const [f] = framesOf(replies[i]!, name);
      keep(name, png(f?.final ?? null, name));
    });
    const recorded = framesOf(replies[SCREENSHOTS.length]!, RECORDINGS[0]);
    expect(new Set(recorded.map((f) => f.final)).size, `${RECORDINGS[0]}: its frames differ as the droplets fly and land`).toBeGreaterThan(recorded.length / 2);
    keep(RECORDINGS[0], apng(recorded.map((f) => png(f.final, `${RECORDINGS[0]}: frame ${f.frame}`)), FPS, RECORDINGS[0]));
    const listed = [...SCREENSHOTS, ...RECORDINGS].map((n) => `  ${join('target', 'acceptance', '267', n)}  ${hashes[n]}`).join('\n');
    console.log(`${ac(8)}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the answer in tests/acceptance/267/TASTE.json (README: The taste call)`);
    let call: JsonValue;
    try { call = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(typeof call === 'object' && call !== null && !Array.isArray(call), 'TASTE.json is an object').toBe(true);
    const c = call as Record<string, JsonValue>;
    expect(c['issue'], 'TASTE.json: issue').toBe(267);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(CRITERIA[8]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const named = { ...(c['screenshots'] as Record<string, JsonValue> | undefined ?? {}), ...(c['recordings'] as Record<string, JsonValue> | undefined ?? {}) };
    expect(Object.keys(named).sort(), `TASTE.json names the four screenshots and the recording: ${show(named)}`).toEqual([...SCREENSHOTS, ...RECORDINGS].sort());
    const other = Object.keys(hashes).filter((n) => named[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(c['who'])}, ${String(c['when'])}) was made on other bytes than this run's: ${other.map((n) => `${n} recorded ${String(named[n])}, drawn ${hashes[n]}`).join('; ')}`);
    if (c['verdict'] === 'looks_wrong') expect.fail(`the owner's taste call (${String(c['who'])}, ${String(c['when'])}) says they don't look right${typeof c['note'] === 'string' ? `: ${c['note']}` : ''}`);
  }, TIMEOUT);
});
