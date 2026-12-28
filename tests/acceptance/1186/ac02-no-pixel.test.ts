import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CLIP, DOC, Script, TIMEOUT, arr, atSeconds, clipCamera, criterion, decodePng, framesOf, getEvidence, isObject, mirrorClip, none, obj, patternIn, patternInFile, prebuild, presented,
  runShow, scanFor, scenario, show, str, useTemp, type Image, type JsonObject, type JsonValue,
} from './helpers.ts';
import { CONTROL, PAGE, PREVIEW_RECT, handsPiece } from './fixtures.ts';

const CRITERION = "The clip carries a 64 × 64 px block of a fixed colour pattern in one corner. After a 60 s round of the fixture through `camera.clip`, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank \"camera\" box; a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file";
const AC = criterion(2, CRITERION);

prebuild('clip');
const temp = useTemp();

const D = DOC(2);
const TO_EVIDENCE = 'input_hands_frames_to_evidence';
const TO_TMP = 'input_hands_frame_to_tmp';
const SHOTS = [5, 12, 20, 40, 61].map(atSeconds);
const SKIN: [number, number, number][] = [[168, 116, 93], [214, 160, 130], [246, 208, 182]];

function snapshotsOf(reply: JsonObject, what: string): string[] {
  const list: JsonValue[] = isObject(reply['snapshot'] ?? null) ? [reply['snapshot']!] : arr(reply['snapshots'], `${what}: snapshots (${show(reply, 600)})`);
  return list.map((s, i) => str(obj(s, `${what}: snapshot ${i}`)['sha256'], `${what}: snapshot ${i}'s sha256`));
}
function previewFailures(im: Image, what: string): string[] {
  const [x0, y0, w, h] = PREVIEW_RECT;
  const counts = new Map<string, number>();
  let skin = 0; let total = 0;
  for (let y = Math.floor((y0 * im.height) / PAGE[1]); y < Math.floor(((y0 + h) * im.height) / PAGE[1]); y++) {
    for (let x = Math.floor((x0 * im.width) / PAGE[0]); x < Math.floor(((x0 + w) * im.width) / PAGE[0]); x++) {
      const o = (y * im.width + x) * 4;
      const c: [number, number, number] = [im.rgba[o]!, im.rgba[o + 1]!, im.rgba[o + 2]!];
      counts.set(c.join(','), (counts.get(c.join(',')) ?? 0) + 1);
      if (SKIN.some((s) => Math.max(...s.map((v, k) => Math.abs(v - c[k]!))) <= 24)) skin++;
      total++;
    }
  }
  const top = Math.max(0, ...counts.values());
  const out: string[] = [];
  if (total === 0 || top / total < 0.6) out.push(`${what}: the preview's corner ${show(PREVIEW_RECT)} is not a blank box: its commonest colour covers ${total ? (top / total).toFixed(3) : 0} of it, want at least 0.6 (a box with only its label "camera" on it)`);
  if (skin / Math.max(1, total) >= 0.01) out.push(`${what}: ${(skin / total).toFixed(3)} of the preview's corner is the clip's skin: it shows the hand, not the blank "camera" box`);
  return out;
}

function scannerFindsTheClipsBlock(): void {
  const dir = temp();
  const first = framesOf(CLIP, dir, 600, 'the clip\'s first frame')[0]!;
  const mirrored = framesOf(mirrorClip(dir), dir, 600, 'the mirror image\'s first frame')[0]!;
  expect(patternIn(decodePng(readFileSync(first))) ?? '', 'the clip carries the block, and the scan finds it at the clip\'s top-left corner').toMatch(/^the \d+ × \d+ px pattern at \([0-2], [0-2]\)$/);
  expect(patternIn(decodePng(readFileSync(mirrored))) ?? '', 'the scan finds the block, mirrored, at the mirror image\'s top-right corner').toMatch(/^the \d+ × \d+ px pattern, mirrored, at \(12[0-2]\d, [0-2]\)$/);
  expect(patternInFile(CLIP, dir), 'the scan finds the block in the clip\'s own file').not.toBeNull();
}

interface Round { failures: string[]; roots: Record<string, string> }
function round(planted?: string): Round {
  const evidence = temp();
  const state = temp();
  const tmp = temp();
  const out = join(temp(), 'export');
  mkdirSync(out, { recursive: true });
  const s = new Script();
  const shown = s.present(D, handsPiece(evidence));
  s.press(CONTROL, atSeconds(1));
  const shots = SHOTS.map((t) => s.call({ call: 'view', panel: 'p1' }, t));
  const recording = s.call({ call: 'view', panel: 'p1', record: { to: atSeconds(20), fps: 2 } }, atSeconds(10));
  const exported = s.call({ call: 'export', doc: D, out, video: { codec: 'png_seq' }, frame_rate: [1, 1] }, atSeconds(62));
  const r = runShow(scenario(evidence, { [D]: 'p1' }, s.calls, { camera: clipCamera(CLIP), state }), `a 60 s round of the fixture through camera.clip${planted ? ` on the planted ${planted}` : ''}`, { planted, env: { TMPDIR: tmp } });
  presented(r[shown]!, 'the fixture piece');
  expect(r[exported]!['code'], `the run's export answers: ${show(r[exported], 600)}`).toBeUndefined();
  const failures: string[] = [];
  const screenshots = [...shots.map((i, k) => [i, `the screenshot at ${SHOTS[k]! / atSeconds(1)} s`] as const), [recording, 'the recording from 10 s to 20 s'] as const];
  for (const [i, what] of screenshots) {
    const list = snapshotsOf(r[i]!, what);
    if (list.length === 0) failures.push(`${what} holds no picture`);
    list.forEach((h, k) => failures.push(...previewFailures(decodePng(getEvidence(evidence, h, `${what}, picture ${k}`)), `${what}, picture ${k}`)));
  }
  const roots = { 'the record': state, 'the evidence store': evidence, 'the run\'s export': out, 'the temporary folder': tmp };
  failures.push(...scanFor(roots, temp()));
  return { failures, roots };
}

describe(`${AC} no camera pixel leaves the backend`, () => {
  it(`${AC} after a 60 s round of the fixture through camera.clip, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank "camera" box`, () => {
    scannerFindsTheClipsBlock();
    none(round().failures, 'the 60 s round');
  }, TIMEOUT);

  it(`${AC} a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file`, () => {
    for (const [planted, where] of [[TO_EVIDENCE, 'the evidence store'], [TO_TMP, 'the temporary folder']] as const) {
      const { failures } = round(planted);
      expect(failures.some((f) => f.startsWith(`${where}: the file `)), `the planted ${planted} leaves the pattern in a file the scan names in ${where}: ${show(failures, 2000)}`).toBe(true);
    }
  }, TIMEOUT);
});
