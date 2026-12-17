import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOCUMENT_LOOK, EXPORT_TIMES, FLICKS, FPS, REPO, SEEK_TIMES, SHOT_LOOK, arr, blocked, frameOf, measure, none, obj, requireMetal, seconds, seekPlayFailures, shown,
  stillAndExportFailures, str, textured, useBins, useDir, type Frame, type JsonObject, type JsonValue, type Scene,
} from '../5244/helpers.ts';

const bin = useBins();
const dir = useDir();

function payloadOf(doc: JsonObject): JsonObject {
  const p = JSON.parse(JSON.stringify(doc)) as JsonObject;
  delete p['id']; delete p['layers'];
  for (const item of Object.values(obj(p['items'], 'items'))) delete obj(item, 'an item')['layer'];
  return p;
}

function held(scene: Scene): Scene {
  const doc = JSON.parse(JSON.stringify(scene.doc)) as JsonObject;
  for (const shot of Object.values(obj(doc['shots'], 'shots'))) {
    const s = obj(shot, 'a shot');
    s['move'] = 'hold';
    delete s['by'];
  }
  return { ...scene, doc };
}

const OWN = held(SHOT_LOOK);
const TWIN = held(DOCUMENT_LOOK);

function film2dFrames(scene: Scene, times: readonly number[], label: string): Map<number, Frame> {
  const out = join(dir(), label);
  mkdirSync(out, { recursive: true });
  const indices = times.map((t) => Math.round((t * FPS) / FLICKS));
  const count = Math.max(...indices) + 1;
  const call: JsonObject = { call: 'film2d', doc: payloadOf(scene.doc), look: scene.look, fps: FPS, from: 0, frames: count, capture: Array.from({ length: count }, (_, n) => n) };
  if (scene.looks.length > 0) call['looks'] = Object.fromEntries(scene.looks.map((l) => [str(l['id'], 'a look id'), l]));
  const input = `${JSON.stringify({ out, calls: [call] })}\n`;
  const r = spawnSync(bin('deep-gpu'), ['run'], { cwd: REPO, input, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: 600_000, killSignal: 'SIGKILL' });
  expect(r.status, `deep-gpu run film2d (${label}) exits 0: stdout ${(r.stdout ?? '').slice(0, 1500)}; stderr ${(r.stderr ?? '').slice(-2000)}`).toBe(0);
  const answer = obj(JSON.parse((r.stdout ?? '').split('\n').find((l) => l !== '') ?? 'null') as JsonValue, `film2d (${label}) answer`);
  const reply = obj(arr(answer['replies'], 'replies')[0], `film2d (${label}) reply`);
  expect(reply['code'], `film2d (${label}) answered, not refused: ${shown(reply)}`).toBeUndefined();
  const rows = arr(reply['frames'], 'film2d frames').map((f) => obj(f, 'a film2d frame'));
  const frames = new Map<number, Frame>();
  times.forEach((t, i) => {
    const row = rows.find((f) => f['frame'] === indices[i]);
    if (!row || typeof row['final'] !== 'string') blocked(`film2d (${label}) captured no frame at ${seconds(t)}: ${shown(rows)}`);
    const frame = frameOf(readFileSync(join(out, `${row['final']}.png`)), `film2d at ${seconds(t)} (${label})`);
    if (!textured(frame)) blocked(`film2d (${label}) draws the paper at ${seconds(t)} with ${measure(frame)}, so it shows no sheet to compare with`);
    frames.set(t, frame);
  });
  writeFileSync(join(out, 'reply.json'), JSON.stringify(reply));
  return frames;
}

function film2dTellingTwinApart(times: readonly number[]): Map<number, Frame> {
  const own = film2dFrames(OWN, times, 'film2d');
  const twin = film2dFrames(TWIN, times, 'film2d-twin');
  for (const t of times) {
    if (own.get(t)!.hash === twin.get(t)!.hash) blocked(`film2d draws the shot at ${seconds(t)} the same under its own look as under the document's (${own.get(t)!.hash}), so no frame tells them apart`);
  }
  return own;
}

describe('#5244 a still, an export frame and seek against play pick the paper of a shot\'s own look as film2d does', () => {
  it('a png still at 1 s and each png_seq export frame of [0.5 s, 1.5 s) at 4 fps of a film whose held shot names its own parchment look equal film2d\'s frames, where film2d draws them otherwise under the document\'s look', () => {
    requireMetal();
    const film = film2dTellingTwinApart(EXPORT_TIMES);
    none(stillAndExportFailures(bin('deep-show'), dir(), OWN, film), 'the still and every export frame draw the paper of the shot\'s own look as film2d does');
  });

  it('at 0.5 s, 1 s and 1.5 s the play side\'s and the seek side\'s GPU pixel hashes of that held film each equal film2d\'s frame\'s, where film2d draws it otherwise under the document\'s look', () => {
    requireMetal();
    const film = film2dTellingTwinApart(SEEK_TIMES);
    none(seekPlayFailures(bin('deep-show'), dir(), OWN, film), 'each side of seek against play draws the paper of the shot\'s own look as film2d does');
  });
});
