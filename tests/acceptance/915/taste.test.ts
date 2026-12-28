import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  AC, FULL, LIGHT_EDGE, REPO, SAMPLES, SOURCE, TIMEOUT, TRACK, apng, arr, brief, counter, docId, flowRun, inconclusive, label, obj, presented, sampleAt, show,
  sliderFilm, sourcedFilm, useBuilds, useFolders, type JsonObject, type JsonValue,
} from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();
const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '915');
const TASTE = join(HERE, 'TASTE.json');
const [STILL, MOVING] = [docId(8), docId(80)];
const sha256 = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const LABELS: JsonObject[] = [
  label('input_label', counter(SOURCE), [40, 140], 'c0'), label('light_label', counter(LIGHT_EDGE), [460, 60], 'c1'), label('thermal_label', counter('heat'), [460, 220], 'c2'),
];
const pixels = (doc: string, t: number, track?: JsonObject[]): JsonObject => ({ call: 'eval', doc, t, pixels: true, ...(track ? { track } : {}) });

function pngOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${brief(reply, 800)}`).toBe('evaluated');
  const sha = String(obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`)['sha256']);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the canvas's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

describe(`${AC[8]} the pictures of the lamp and the one taste call on them`, () => {
  it(`${AC[8]} the check run takes screenshots of the lamp with its 120, 12 and 108 px bands and its labels, and a recording of the slider moving the bands, from the canvas's own frames; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS`, () => {
    const evidence = folder();
    const replies = flowRun(bin(FULL), evidence, [STILL, MOVING], {}, [
      show(STILL, sourcedFilm('The lamp, labelled', LABELS)), pixels(STILL, 0),
      show(MOVING, sliderFilm('The lamp on a slider, labelled', LABELS)), ...Array.from({ length: SAMPLES }, (_, k) => pixels(MOVING, sampleAt(k), TRACK)),
    ]);
    presented(replies[0]!, 'the lamp, labelled');
    presented(replies[2]!, 'the lamp on a slider, labelled');
    const frames = Array.from({ length: SAMPLES }, (_, k) => pngOf(evidence, replies[3 + k]!, `the slider's frame ${k}`));
    expect(sha256(frames[10]!), 'the bands move between the recording\'s frames').not.toBe(sha256(frames[50]!));
    const files: Record<string, Buffer> = { 'lamp.png': pngOf(evidence, replies[1]!, 'the lamp, labelled'), 'slider.apng': apng(frames, 33) };
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) { writeFileSync(join(SHOTS, name), bytes); hashes[name] = sha256(bytes); }
    const listed = Object.entries(hashes).map(([name, sha]) => `  target/acceptance/915/${name}  ${sha}`).join('\n');
    console.log(`${AC[8]}: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/915/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([915, AC[8]]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    const other = [...new Set([...Object.keys(recorded), ...Object.keys(hashes)])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${String(recorded[name] ?? 'nothing')}, drawn ${hashes[name] ?? 'nothing'}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
