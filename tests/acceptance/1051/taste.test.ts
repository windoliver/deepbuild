import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, FULL, REPO, TIMEOUT, apng, arr, brief, docId, fl, flowRun, inconclusive, keepProgram, kettleScene, obj, presented, ribbonItem, show,
  useBuilds, useFolders, type JsonObject, type JsonValue,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '1051');
const TASTE = join(HERE, 'TASTE.json');
const [FLAT, ROUND] = [docId(10), docId(11)];
const LOW_S = 0.25;
const HIGH_S = 1.75;
const FRAMES = 30;
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const pixels = (doc: string, t: number): JsonObject => ({ call: 'eval', doc, t, pixels: true });

function pngOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  const sha = String(obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`)['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the renderer's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

describe(`${AC[3]} the pictures of the flat and round ribbons and the one taste call on them`, () => {
  it(`${AC[3]} the check run takes screenshots of a flat and a round ribbon between two 3D anchors at two bound values and a recording of the dashes marching, from the renderer's own frames; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, () => {
    const evidence = folder();
    const program = keepProgram(evidence);
    const replies = flowRun(bin(FULL), evidence, [FLAT, ROUND], [
      show(FLAT, kettleScene('A flat ribbon from a kettle to a jar', program, ribbonItem({ profile: 'flat' }))),
      show(ROUND, kettleScene('A round ribbon from a kettle to a jar', program, ribbonItem({ profile: 'round' }))),
      pixels(FLAT, fl(LOW_S)), pixels(FLAT, fl(HIGH_S)), pixels(ROUND, fl(LOW_S)), pixels(ROUND, fl(HIGH_S)),
      ...Array.from({ length: FRAMES }, (_, k) => pixels(FLAT, fl(k / 30))),
    ]);
    presented(replies[0]!, 'the flat ribbon');
    presented(replies[1]!, 'the round ribbon');
    const stills: [string, string][] = [['flat-low.png', 'the flat ribbon at 0.25 s'], ['flat-high.png', 'the flat ribbon at 1.75 s'], ['round-low.png', 'the round ribbon at 0.25 s'], ['round-high.png', 'the round ribbon at 1.75 s']];
    const files: Record<string, Buffer> = Object.fromEntries(stills.map(([name, what], k) => [name, pngOf(evidence, replies[2 + k]!, what)]));
    const frames = Array.from({ length: FRAMES }, (_, k) => pngOf(evidence, replies[6 + k]!, `the dashes' frame ${k}`));
    expect(sha256(files['flat-low.png']!), 'the flat ribbon at its two bound values draws two pictures').not.toBe(sha256(files['flat-high.png']!));
    expect(sha256(frames[0]!), 'the dashes move between the recording\'s frames').not.toBe(sha256(frames[FRAMES - 1]!));
    files['dashes.apng'] = apng(frames, 33);
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const listed = Object.entries(hashes).map(([name, sha]) => `  target/acceptance/1051/${name}  ${sha}`).join('\n');
    console.log(`${AC[3]}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/1051/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([1051, AC[3]]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    const other = [...new Set([...Object.keys(recorded), ...Object.keys(hashes)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name] ?? 'nothing')}, drawn ${hashes[name] ?? 'nothing'}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
