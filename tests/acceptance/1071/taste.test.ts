import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, FLICKS, REPO, declaredOf, inconclusive, int, obj, present, runFor, runShow, sha256, show, stage, stepRateOf, type Example, type JsonObject, type JsonValue,
} from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';
import { effectsCorpus, effectsExamples, temp, world } from './helpers.ts';
import { LEAST, MODULE, PART_ISSUE } from './judges.ts';

const CRITERION = '#1071.bd584338';
const HERE = join(REPO, 'tests', 'acceptance', String(PART_ISSUE));
const SHOTS = join(REPO, 'target', 'acceptance', String(PART_ISSUE));
const TASTE = join(HERE, 'TASTE.json');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? filesUnder(path) : [path]; });
}

function shotAndRecording(example: Example, track: JsonObject[]): { png: Buffer; mp4: Buffer } {
  const step = int(declaredOf(example).golden['step'], `${example.name}'s golden step`);
  const [stills, film] = [join(temp('still'), 'frame'), join(temp('film'), 'run.mp4')];
  stage(example);
  const replies = runShow([
    present(example.document),
    { call: 'export', doc: DOC, out: stills, video: { codec: 'png_seq' }, range: { still: { t: step * (FLICKS / stepRateOf(example)) } }, track },
    { call: 'export', doc: DOC, out: film, video: { codec: 'h264' }, track },
  ], world(), `${example.name}'s frame and recording`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `the app exports ${example.name}'s frame at its golden step ${step}: ${show(replies[1], 1500)}`).toBe('exported');
  expect(replies[2]!['outcome'], `the app exports a recording of ${example.name} playing on its bot's track: ${show(replies[2], 1500)}`).toBe('exported');
  const pictures = filesUnder(stills).filter((path) => path.endsWith('.png'));
  expect(pictures.length, `the still of ${example.name} at step ${step} is one PNG`).toBe(1);
  const png = readFileSync(pictures[0]!);
  expect(png.subarray(0, 8).equals(PNG_SIGNATURE), `${example.name}'s frame is a PNG`).toBe(true);
  const size = Array.isArray(example.document['size']) ? example.document['size'] : [];
  expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${example.name}'s frame is the document's size`).toEqual(size);
  expect(existsSync(film), `the export wrote ${example.name}'s recording`).toBe(true);
  const mp4 = readFileSync(film);
  expect(mp4.length > 12 && mp4.toString('latin1', 4, 8) === 'ftyp', `${example.name}'s recording is an MP4`).toBe(true);
  return { png, mp4 };
}

describe(`AC3 #1071.bd584338 a frame and a recording of each ${MODULE} example, and the one taste call on them`, () => {
  it(`AC3 #1071.bd584338 the check run takes one frame of each ${MODULE} example from the canvas's own frames and a recording of it playing, and the call recorded on exactly those says they look right; without it the run is INCONCLUSIVE, never PASS`, () => {
    const others = readdirSync(HERE).filter((file) => file.endsWith('.ts') && file !== 'taste.test.ts');
    const readers = others.filter((file) => { const source = readFileSync(join(HERE, file), 'utf8'); return ['TASTE' + '.json', 'png' + '_seq', 'h2' + '64'].some((word) => source.includes(word)); });
    expect(readers, 'no other file of this suite draws a picture or reads the taste call').toEqual([]);

    const examples = effectsExamples();
    expect(examples.length, `at least ${LEAST} ${MODULE} examples`).toBeGreaterThanOrEqual(LEAST);
    const corpus = effectsCorpus();
    const taken = examples.map((example) => {
      const run = runFor(corpus, example, `the ${MODULE} examples`);
      expect(run.bot.track.length, `${example.name}'s frame is taken on a track its bot recorded`).toBeGreaterThan(0);
      return { name: example.name, ...shotAndRecording(example, run.bot.track) };
    });
    const hashes: Record<string, string> = Object.fromEntries(taken.map((t) => [`${t.name}.png`, sha256(t.png)]));
    const recordings = taken.map((t) => `${t.name}.mp4`).sort();
    expect(new Set(Object.values(hashes)).size, `the ${MODULE} examples' frames are ${taken.length} different pictures`).toBe(taken.length);
    mkdirSync(SHOTS, { recursive: true });
    for (const t of taken) { writeFileSync(join(SHOTS, `${t.name}.png`), t.png); writeFileSync(join(SHOTS, `${t.name}.mp4`), t.mp4); }
    const listed = taken.map((t) => `  target/acceptance/${PART_ISSUE}/${t.name}.png  ${hashes[`${t.name}.png`]}\n  target/acceptance/${PART_ISSUE}/${t.name}.mp4  ${sha256(t.mp4)}`).join('\n');
    console.log(`${CRITERION}: the frames and recordings taken in this run from the canvas's own frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/${PART_ISSUE}/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(PART_ISSUE);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(CRITERION);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(when) && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const maker = call['maker'];
    expect(isObject(maker) && Object.keys(maker).length === 1 && ('person' in maker || 'agent' in maker), `TASTE.json: maker, a person or an agent, got ${show(maker)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), `TASTE.json names one frame per ${MODULE} example`).toEqual(Object.keys(hashes).sort());
    expect(Object.keys(obj(call['recordings'], 'TASTE.json: recordings, by name')).sort(), `TASTE.json names one recording per ${MODULE} example`).toEqual(recordings);
    const other = Object.keys(hashes).filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((name) => `${name} recorded ${show(recorded[name])}, taken ${hashes[name]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${CRITERION}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  });
});
