import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, ID, REPO, Script, answerShow, arr, atSeconds, binOf, clipCamera, criterion, getEvidence, inconclusive, isObject, obj, prebuild, presented, runShow, scenario, sha256, show,
  str, useTemp, type JsonObject, type JsonValue,
} from './helpers.ts';
import { CONTROL, handsPiece } from './fixtures.ts';

const CRITERION = "Shown to you: screenshots of the fixture piece with the preview inset showing the clip's hand and its 21 points, and of the same moment in an evidence screenshot with the blank \"camera\" box, with a recording of 10 s of the clip driving the fixture, taken by the check run from the app's own output, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it";
const AC = criterion(7, CRITERION);

prebuild('clip');
const temp = useTemp();

const HERE = dirname(fileURLToPath(import.meta.url));
const SHOTS = join(REPO, 'target', 'acceptance', '1186');
const TASTE = join(HERE, 'TASTE.json');
const LIVE = 'preview-live.png';
const EVIDENCE = 'preview-evidence.png';
const RECORDING = 'clip-driving-fixture.apng';
const NAMES = [LIVE, EVIDENCE, RECORDING] as const;
const D = DOC(7);
const PRESS = atSeconds(1);
const MOMENT = atSeconds(6);
const FROM = atSeconds(2);
const PER_SECOND = 2;

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
  return out;
}
function chunksOf(png: Buffer): { type: string; data: Buffer }[] {
  const out: { type: string; data: Buffer }[] = [];
  for (let at = 8; at + 8 <= png.length;) {
    const size = png.readUInt32BE(at);
    out.push({ type: png.toString('latin1', at + 4, at + 8), data: png.subarray(at + 8, at + 8 + size) });
    at += size + 12;
  }
  return out;
}
function recordingOf(frames: Buffer[], perSecond: number): Buffer {
  const parts = frames.map(chunksOf);
  const header = parts[0]!.find((c) => c.type === 'IHDR')!.data;
  parts.forEach((p, i) => expect(p.find((c) => c.type === 'IHDR')!.data.equals(header), `frame ${i} has the first frame's size and pixel format`).toBe(true));
  const u32 = (n: number): Buffer => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0, 0); return b; };
  const u16 = (n: number): Buffer => { const b = Buffer.alloc(2); b.writeUInt16BE(n, 0); return b; };
  let sequence = 0;
  const out: Buffer[] = [PNG_SIGNATURE, chunk('IHDR', header), chunk('acTL', Buffer.concat([u32(frames.length), u32(0)]))];
  parts.forEach((p, i) => {
    out.push(chunk('fcTL', Buffer.concat([u32(sequence++), header.subarray(0, 8), u32(0), u32(0), u16(1), u16(perSecond), Buffer.from([0, 0])])));
    for (const c of p.filter((x) => x.type === 'IDAT')) out.push(i === 0 ? chunk('IDAT', c.data) : chunk('fdAT', Buffer.concat([u32(sequence++), c.data])));
  });
  out.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(out);
}
function runScreen(sc: JsonObject, out: string, t: number, what: string): Buffer {
  const a = answerShow(binOf('clip'), ['screen'], { ...sc, out, t, scale: 1 }, what);
  if (isObject(a.line) && a.line['code'] === 'unsupported_platform') inconclusive(`${what}: the app's window draws on macOS; this is ${process.platform}`);
  const o = obj(a.line, `${what}: deep-show screen's answer (stderr ${a.stderr})`);
  expect(o['ok'], `${what}: deep-show screen draws the window: ${show(o)}`).toBe(true);
  expect(existsSync(out), `${what}: the window's PNG is written`).toBe(true);
  return readFileSync(out);
}

describe(`${AC} the pictures of the preview and the clip driving the fixture, and the one taste call on them`, () => {
  it(`${AC} the check run takes the screenshots and the recording from the app's own output, and the call recorded on exactly those pictures says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const others = readdirSync(HERE).filter((f) => f.endsWith('.test.ts') && f !== 'ac07-taste.test.ts');
    const readers = others.filter((f) => { const s = readFileSync(join(HERE, f), 'utf8'); return s.includes('TASTE.json') || s.includes('runScreen'); });
    expect(readers, 'no other test file of this suite takes a window picture or reads the taste call').toEqual([]);

    const evidence = temp();
    const s = new Script();
    const shown = s.present(D, handsPiece(evidence));
    s.press(CONTROL, PRESS);
    const view = s.call({ call: 'view', panel: 'p1' }, MOMENT);
    const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP) }), 'the fixture through camera.clip at the moment of the pictures');
    presented(r[shown]!, 'the fixture piece');
    const snap = (r[view]!['snapshot'] ?? arr(r[view]!['snapshots'], `the evidence screenshot (${show(r[view], 400)})`)[0]) as JsonValue;
    const evidenceShot = getEvidence(evidence, str(obj(snap, 'the evidence screenshot')['sha256'], 'its sha256'), 'the evidence screenshot');

    const out = temp();
    const inputsOnly = s.calls.filter((c) => c['call'] === 'deep_show' || c['call'] === 'input');
    const shot = (t: number, name: string): Buffer => runScreen(scenario(evidence, { [D]: 'p1' }, inputsOnly, { camera: clipCamera(CLIP) }), join(out, name), t, `the window: ${name}`);
    const live = shot(MOMENT, LIVE);
    const frames = Array.from({ length: 10 * PER_SECOND }, (_, k) => shot(FROM + Math.round((k * atSeconds(1)) / PER_SECOND), `frame-${k}.png`));
    expect(new Set(frames.map(sha256)).size, 'the recording\'s frames are not all one picture').toBeGreaterThan(1);
    const files: Record<string, Buffer> = { [LIVE]: live, [EVIDENCE]: evidenceShot, [RECORDING]: recordingOf(frames, PER_SECOND) };
    mkdirSync(SHOTS, { recursive: true });
    for (const name of NAMES) writeFileSync(join(SHOTS, name), files[name]!);
    const hashes = Object.fromEntries(NAMES.map((n) => [n, sha256(files[n]!)]));
    const listed = NAMES.map((n) => `  target/acceptance/1186/${n}  ${hashes[n]}`).join('\n');
    console.log(`${ID[7]}: pictures taken in this run from the app's own output:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the call in tests/acceptance/1186/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (err) { return expect.fail(`TASTE.json is not JSON: ${(err as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(1186);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID[7]);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    const who = call['who'];
    expect(typeof who === 'string' && who.trim() !== '', 'TASTE.json: who made the call').toBe(true);
    const when = call['when'];
    expect(typeof when === 'string' && !Number.isNaN(Date.parse(when)), `TASTE.json: when, an ISO 8601 time, got ${show(when)}`).toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the two screenshots and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(who)}, ${String(when)}) was made on other pictures than this run's: ${other.map((n) => `${n} recorded ${show(recorded[n])}, taken ${hashes[n]}`).join('; ')}`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(who)}, ${String(when)}) says these don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID[7]}: taste call recorded by ${String(who)} at ${String(when)} on these pictures: looks right`);
  }, 1_800_000);
});
