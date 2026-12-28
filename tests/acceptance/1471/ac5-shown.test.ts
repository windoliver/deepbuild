import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOC, FIXTURE, KIND, REPO, SUITE, Script, TIMEOUT, UI_AT, WHEEL, arr, inconclusive, installed, isObject, obj, packOnDisk, prebuild, presented,
  runShow, scenario, seconds, sha256, show, showBin, str, useTemp, type JsonObject, type JsonValue,
} from './helpers.ts';

prebuild();
const temp = useTemp();
const SHOTS = join(REPO, 'target', 'acceptance', '1471');
const TASTE = join(SUITE, 'TASTE.json');
const NAMES = ['radial-4.png', 'radial-8.png'] as const;
const AT = 0.5;

function fixture(): JsonObject {
  expect(existsSync(FIXTURE), 'the pack\'s fixture document is in the checkout at packs/ui-1.0.0/fixtures/radial.json (README: The fixture document)').toBe(true);
  const doc = obj(JSON.parse(readFileSync(FIXTURE, 'utf8')) as JsonValue, 'packs/ui-1.0.0/fixtures/radial.json');
  expect(arr(doc['packs'], 'the fixture document: packs'), `the fixture document names ${UI_AT}`).toContain(UI_AT);
  const wheel = obj(obj(doc['items'], 'the fixture document: items')[WHEEL], `the fixture document: items.${WHEEL}`);
  expect(wheel['kind'], `the fixture document's ${WHEEL} is a ${KIND}`).toBe(KIND);
  expect(arr(obj(wheel['params'], `items.${WHEEL}.params`)['options'], `items.${WHEEL}.params.options`).length, `the fixture document's ${WHEEL} has 8 options`).toBe(8);
  return doc;
}
function withFour(doc: JsonObject): JsonObject {
  const copy = JSON.parse(JSON.stringify(doc)) as JsonObject;
  const params = obj(obj(obj(copy['items'], 'items')[WHEEL], WHEEL)['params'], 'params');
  params['options'] = arr(params['options'], 'options').slice(0, 4);
  return copy;
}
function pngOf(evidence: string, reply: JsonObject, what: string): Buffer {
  expect(reply['outcome'], `${what} is evaluated: ${show(reply, 800)}`).toBe('evaluated');
  const sha = str(obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`)['sha256'], `${what}: snapshots[0].sha256`);
  const path = join(evidence, sha.slice(0, 2), sha.slice(2));
  expect(existsSync(path), `${what}: the evidence store holds the canvas's frame ${sha}`).toBe(true);
  return readFileSync(path);
}

describe('#1471.91ff50e6 the pictures of the wheel at 4 and 8 options and the one taste call on them', () => {
  it('#1471.91ff50e6 the check run draws the pack\'s fixture document with 8 options and with its first 4, writes the two screenshots for a person, and passes only on one recorded taste call on exactly those bytes; with none the run is INCONCLUSIVE, never PASS', () => {
    packOnDisk();
    const eight = fixture();
    const size = arr(eight['size'], 'the fixture document: size');
    const rect: [number, number] = [Number(size[0]), Number(size[1])];
    const [D4, D8] = [DOC(60), DOC(61)];
    const evidence = temp();
    const s = new Script();
    const packs = s.packs();
    const shown4 = s.present(D4, withFour(eight));
    const shown8 = s.present(D8, eight);
    const at4 = s.pixels(D4, seconds(AT));
    const at8 = s.pixels(D8, seconds(AT));
    const r = runShow(showBin(), scenario(evidence, [D4, D8], s.calls, { rect }), 'the fixture document drawn at 4 and 8 options');
    installed(r[packs]!, 'the check run');
    presented(r[shown4]!, 'the fixture document with 4 options');
    presented(r[shown8]!, 'the fixture document with 8 options');
    const files: Record<string, Buffer> = {
      'radial-4.png': pngOf(evidence, r[at4]!, 'the wheel at 4 options'),
      'radial-8.png': pngOf(evidence, r[at8]!, 'the wheel at 8 options'),
    };
    expect(sha256(files['radial-4.png']!), 'the wheel at 4 and at 8 options draws two pictures').not.toBe(sha256(files['radial-8.png']!));
    mkdirSync(SHOTS, { recursive: true });
    const hashes: Record<string, string> = {};
    for (const name of NAMES) { writeFileSync(join(SHOTS, name), files[name]!); hashes[name] = sha256(files[name]!); }
    const listed = NAMES.map((name) => `  target/acceptance/1471/${name}  ${hashes[name]}`).join('\n');
    console.log(`#1471.91ff50e6: written from this run's frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach and show\n${listed}\nand record the call in tests/acceptance/1471/TASTE.json (README: The taste call)`);
    const call = obj(JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue, 'TASTE.json');
    expect([call['issue'], call['criterion']], 'TASTE.json: issue and criterion').toEqual([1471, '#1471.91ff50e6']);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = isObject(call['screenshots']) ? call['screenshots'] : {};
    const other = [...new Set([...Object.keys(recorded), ...NAMES])].filter((name) => recorded[name] !== hashes[name]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other bytes than this run's: ${other.map((name) => `${name} recorded ${show(recorded[name] ?? null)}, drawn ${hashes[name] ?? 'nothing'}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
  }, TIMEOUT);
});
