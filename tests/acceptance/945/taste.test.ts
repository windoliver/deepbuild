import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DOC, FLICKS, INSTALLED_GALLERY, REPO, SUITE, TASTE_CRITERION, corpusRun, declaredOf, examplesOf, inconclusive, int, none, obj, present, runFor, runShow,
  sha256, show, stage, stepRateOf, useTemp, type Example, type JsonObject, type JsonValue,
} from './helpers.ts';
import { FIRST_MODULES, FIRST_NUMBERS, firstTwelveFailures, isObject } from './judges.ts';

const temp = useTemp();
const SHOTS = join(REPO, 'target', 'acceptance', '945');
const TASTE = join(SUITE, 'TASTE.json');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? filesUnder(path) : [path]; });
}

function goldenFrame(example: Example, track: JsonObject[]): Buffer {
  const step = int(declaredOf(example).golden['step'], `${example.name}'s golden step`);
  const out = join(temp('still'), 'frame');
  stage(example);
  const still = { call: 'export', doc: DOC, out, video: { codec: 'png_seq' }, range: { still: { t: step * (FLICKS / stepRateOf(example)) } }, track };
  const replies = runShow([present(example.document), still], {}, `${example.name}'s golden frame`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `the app exports ${example.name}'s frame at its golden step ${step}: ${show(replies[1], 1500)}`).toBe('exported');
  const pictures = filesUnder(out).filter((path) => path.endsWith('.png'));
  expect(pictures.length, `the still of ${example.name} at step ${step} is one PNG`).toBe(1);
  const bytes = readFileSync(pictures[0]!);
  expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE), `${example.name}'s frame is a PNG`).toBe(true);
  const size = Array.isArray(example.document['size']) ? example.document['size'] : [];
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], `${example.name}'s frame is the document's size`).toEqual(size);
  return bytes;
}

describe(`${AC[6]} the golden frames of the first twelve examples, and the one taste call on them`, () => {
  it(`${AC[6]} the check run takes a screenshot of each of the first twelve examples' golden frame from the canvas's own frames, and the call recorded on exactly those pictures says they look right; without it the run is INCONCLUSIVE, never PASS`, () => {
    const others = readdirSync(SUITE).filter((file) => file.endsWith('.ts') && file !== 'taste.test.ts');
    const readers = others.filter((file) => { const source = readFileSync(join(SUITE, file), 'utf8'); return source.includes('TASTE' + '.json') || source.includes('png' + '_seq'); });
    expect(readers, 'no other file of this suite draws a picture or reads the taste call').toEqual([]);

    const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
    none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
    const firstTwelve = FIRST_MODULES.flatMap((module) => FIRST_NUMBERS.map((number) => examples.find((e) => e.ladder.module === module && e.ladder.number === number)!));
    const ran = corpusRun({}, {}, 'the installed ladder');
    const frames = firstTwelve.map((example) => {
      const run = runFor(ran, example, 'the installed ladder');
      expect(run.played, `${example.name}'s run played through its golden step`).toBeGreaterThanOrEqual(int(declaredOf(example).golden['step'], `${example.name}'s golden step`));
      expect(run.bot.track.length, `${example.name}'s golden frame is taken on a track its bot recorded`).toBeGreaterThan(0);
      return { name: `${example.name}.png`, bytes: goldenFrame(example, run.bot.track) };
    });
    const hashes: Record<string, string> = Object.fromEntries(frames.map((f) => [f.name, sha256(f.bytes)]));
    expect(new Set(Object.values(hashes)).size, 'the twelve examples\' golden frames are twelve different pictures').toBe(12);
    mkdirSync(SHOTS, { recursive: true });
    for (const f of frames) writeFileSync(join(SHOTS, f.name), f.bytes);
    const listed = frames.map((f) => `  ${join('target', 'acceptance', '945', f.name)}  ${hashes[f.name]}`).join('\n');
    console.log(`${TASTE_CRITERION}: the golden frames taken in this run from the canvas's own frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/945/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(945);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(TASTE_CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the twelve golden frames, one per example').toEqual(Object.keys(hashes).sort());
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${show(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${TASTE_CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
