import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CRITERIA, REPO, SPEED, Script, TIMEOUT, arr, bakeOf, blocked, brief, decodePng, docId, encodeApng, getAsset, inconclusive, labDoc, landingTimes, num, obj, presented, runShow,
  secs, sha256, str, useBins, useFolders, type JsonObject, type JsonValue,
} from './helpers.ts';

const ID = CRITERIA[16];
const bin = useBins(['deep-show']);
const folder = useFolders();
const LAB = docId(1);
const SHOTS_DIR = join(REPO, 'docs', 'evidence', '164');
const TASTE = join(REPO, 'tests', 'acceptance', '164', 'TASTE.json');
const STILL: [number, number] = [960, 540];
const FILM: [number, number] = [480, 270];
const FPS = 6;
const NAMES = ['lab-before-launch.png', 'lab-in-flight.png', 'lab-replay.png', 'lab-after-replay.png', 'launch-and-replay.apng'] as const;
const lab = (): JsonObject => labDoc({ title: 'The launch lab', from: true, readout: 'computed', chart: true, replay: true, panel: true });

function played(s: Script): number {
  const shown = s.present(LAB, lab());
  s.enter('p1', 'speed', SPEED, secs(0.3));
  s.enter('p1', 'angle', 45, secs(0.5));
  s.enter('p1', 'fire', true, secs(2));
  return shown;
}
function pngOf(evidence: string, reply: JsonObject, what: string): Buffer {
  if (reply['code'] === 'unsupported_platform' || reply['code'] === 'gpu_unavailable') blocked(`${what}: render_back answers ${String(reply['code'])}: no GPU to draw the lab's frames on`);
  expect(reply['outcome'], `${what}: the frame is drawn: ${brief(reply, 600)}`).toBe('presented');
  const shot = obj(arr(reply['snapshots'], `${what}: snapshots`)[0], `${what}: snapshots[0]`);
  return Buffer.from(getAsset(evidence, str(shot['sha256'], `${what}: the snapshot's sha256`), what));
}

describe(`${ID} screenshots of the launch lab and a recording of a launch and its replay, and the one taste call on them`, () => {
  it(`${ID} the check run takes four stills and a recording from the canvas's own frames, and the recorded call on exactly those says they look right; with none the run is INCONCLUSIVE, never PASS`, () => {
    const first = new Script();
    const shownFirst = played(first);
    const world = first.world(LAB);
    const r1 = runShow(bin('deep-show'), folder(), { docs: [LAB] }, first.calls);
    presented(r1[shownFirst]!, 'the launch lab with its sliders, fire button, readout, chart and replay');
    const landing = landingTimes(bakeOf(r1[world]!, 'the lab after the press').rows)[0];
    expect(landing, 'the press launches the ball and it lands, so there is a launch and a replay to show').toBeDefined();
    const tc = landing!.t;

    const evidence = folder();
    const s = new Script();
    const shown = played(s);
    const rev = 1;
    const stillTimes = [secs(1.5), secs(2.7), tc + secs(4), tc + secs(10.5)];
    const stills = stillTimes.map((t) => s.renderBack(LAB, t, rev, STILL));
    const filmTimes = Array.from({ length: Math.ceil(((tc + secs(10) - secs(2)) / secs(1)) * FPS) + 1 }, (_, k) => secs(2) + Math.round((k * secs(1)) / FPS));
    const film = filmTimes.map((t) => s.renderBack(LAB, t, rev, FILM));
    const r = runShow(bin('deep-show'), evidence, { docs: [LAB] }, s.calls);
    presented(r[shown]!, 'the launch lab');
    expect(num(r[shown]!['rev'], 'the show\'s revision'), 'the lab is shown as revision 1').toBe(rev);
    const pictures = stills.map((i, k) => pngOf(evidence, r[i]!, `the still ${NAMES[k]}`));
    expect(sha256(pictures[1]!), 'the launch is in the stills: the frame in flight differs from the frame before the press').not.toBe(sha256(pictures[0]!));
    expect(sha256(pictures[2]!), 'the replay is in the stills: the frame 4 s into it differs from the frame after it').not.toBe(sha256(pictures[3]!));
    const frames = film.map((i, k) => decodePng(pngOf(evidence, r[i]!, `the recording's frame ${k}`), `the recording's frame ${k}`));
    const files: Buffer[] = [...pictures, encodeApng(frames, FPS)];
    mkdirSync(SHOTS_DIR, { recursive: true });
    const hashes: Record<string, string> = {};
    NAMES.forEach((n, k) => {
      hashes[n] = sha256(files[k]!);
      const kept = join(SHOTS_DIR, n);
      if (!existsSync(kept) || sha256(readFileSync(kept)) !== hashes[n]) writeFileSync(kept, files[k]!);
    });
    const listed = NAMES.map((n) => `  docs/evidence/164/${n}  ${hashes[n]}`).join('\n');
    console.log(`${ID}: the check run's stills and recording, from the canvas's own frames:\n${listed}`);

    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them in the session\n${listed}\nand record the answer in tests/acceptance/164/TASTE.json (README: The taste call)`);
    let parsed: JsonValue;
    try { parsed = JSON.parse(readFileSync(TASTE, 'utf8')) as JsonValue; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    const call = obj(parsed, 'TASTE.json');
    expect(call['issue'], 'TASTE.json: issue').toBe(164);
    expect(call['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(call['verdict']);
    expect(typeof call['who'] === 'string' && call['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof call['when'] === 'string' && /^\d{4}-\d\d-\d\dT/.test(call['when']) && !Number.isNaN(Date.parse(call['when'])), 'TASTE.json: when, an ISO 8601 time').toBe(true);
    const recorded = obj(call['screenshots'], 'TASTE.json: screenshots, by name');
    expect(Object.keys(recorded).sort(), 'TASTE.json names the four stills and the recording').toEqual([...NAMES].sort());
    const other = NAMES.filter((n) => recorded[n] !== hashes[n]);
    if (other.length) inconclusive(`the recorded call (${String(call['who'])}, ${String(call['when'])}) was made on other pictures than this run's: ${other.join(', ')}; this run's are written for a new call`);
    if (call['verdict'] === 'looks_wrong') expect.fail(`the taste call (${String(call['who'])}, ${String(call['when'])}) says they don't look right${typeof call['note'] === 'string' ? `: ${call['note']}` : ''}`);
    console.log(`${ID}: taste call recorded by ${String(call['who'])} at ${String(call['when'])}: looks right`);
  }, TIMEOUT);
});
