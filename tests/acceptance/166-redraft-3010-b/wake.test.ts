import { describe, expect, it } from 'vitest';
import { DAY_SKY, LAKE_WAVES, box, camera, material, plate, sceneDoc, sun, waterMaterial } from '../166/helpers.ts';
import {
  TIMEOUT, arr, framesOf, inconclusive, isObject, logicItem, moved, none, pathProgram, putPrograms, requireGpu, run, show, useBins, useDir, view3d, writeJson,
  type JsonObject, type JsonValue, type Program,
} from '../265/helpers.ts';

const CRITERION = '#166.59c5001c';
const SIZE: [number, number] = [320, 180];
const FPS = 30;
const SECONDS = [3, 20] as const;
const SAIL = { x: { a: -6, b: 1 / 120, c: 0 }, z: { a: 2, b: -0.0015, c: 0.0000006 } } as const;
const STEPS = 1440;

const bins = useBins(['deep-gpu']);
const dir = useDir();

type Mover = 'logic' | 'channels' | 'dragged';

function harbour(mover: Mover, wake = true): { doc: JsonObject; programs: Program[] } {
  const sail = pathProgram('sail', [SAIL.x, SAIL.z]);
  const items: Record<string, JsonObject> = {
    cam: camera([-1, 8, 10], [-1, 0, 1], 50), sky: DAY_SKY, sun: sun(3, [-35, 30, 0]),
    'harbour-water': waterMaterial({ waves: LAKE_WAVES, wake: wake ? { item: 'boat', span: 8 } : 'none' }, { roughness: 0.05 }),
    'hull-white': material({ base_color: [0.9, 0.9, 0.88, 1], roughness: 0.4 }),
    lake: plate([24, 16], [192, 128], [-1, 0, 1], 'harbour-water'),
    boat: box([1.2, 0.4, 0.5], [-6, 0.15, 2], 'hull-white'),
    ...(mover === 'dragged' ? {} : { sail: logicItem(sail, { x: 'hold', z: 'hold' }) }),
  };
  const tow: JsonObject = {
    controls: {
      tow: { kind: 'drag_along', class: 'document', label: 'Tow the boat', role: 'slider', range: [0, 1], default: 0, handle: { item: 'boat', along: { polyline: [[-6, 2], [4, 1]] }, drag: 'along' } },
    },
  };
  const moves = mover === 'dragged' ? tow : moved(mover, 'boat', 'sail', { 0: { array: 'x', path: SAIL.x }, 2: { array: 'z', path: SAIL.z } }, STEPS);
  const extra: JsonObject = { transport: { span: '24s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1', logic: '^1' } }, ...moves };
  return { doc: sceneDoc('harbour-166-redraft-3010-b', SIZE, items, extra), programs: mover === 'dragged' ? [] : [sail] };
}

function placed(name: string, f: { doc: JsonObject; programs: Program[] }): { doc: string; assets: Record<string, string> } {
  return { doc: writeJson(dir(), `${name}.json`, f.doc), assets: putPrograms(dir(), f.programs) };
}

const refusedAt = (reply: JsonObject): boolean => reply['code'] !== undefined && reply['code'] !== 'unsupported_platform';

function hashesAt(reply: JsonObject, what: string): Map<number, string> {
  return new Map(framesOf(reply, what).map((f) => [f.frame, f.pixelHash ?? '']));
}

function wakeFromBakeProblems(): string[] {
  requireGpu();
  const logic = placed('sailed', harbour('logic'));
  const channels = placed('keyed', harbour('channels'));
  const calm = placed('calm', harbour('logic', false));
  const frames = SECONDS.map((s) => s * FPS);
  const last = Math.max(...frames);
  const [played] = run(bins.bin('deep-gpu'), dir(), [view3d({ ...logic, size: SIZE, fps: FPS, from: 0, frames: last + 1 })]);
  const sought = frames.map((n) => run(bins.bin('deep-gpu'), dir(), [view3d({ ...logic, size: SIZE, fps: FPS, from: n, frames: 1 })])[0]!);
  const others = run(bins.bin('deep-gpu'), dir(), frames.flatMap((n) => [channels, calm].map((d) => view3d({ ...d, size: SIZE, fps: FPS, from: n, frames: 1 }))));
  const replies = [played!, ...sought];
  const refusals = replies.filter(refusedAt);
  if (refusals.length) return refusals.map((r) => `the wake of material harbour-water behind boat, which the logic item sail moves, was refused at check instead of read from the logic item's bake: ${show(r)}`);
  const play = hashesAt(played!, 'the harbour played from 0 s');
  const failures: string[] = [];
  frames.forEach((n, i) => {
    const at = `${n / FPS} s`;
    const p = play.get(n);
    const s = hashesAt(sought[i]!, `the harbour sought to ${at}`).get(n);
    const keyed = hashesAt(others[2 * i]!, `the harbour whose boat hold channels move, sought to ${at}`).get(n);
    const still = hashesAt(others[2 * i + 1]!, `the harbour without its wake, sought to ${at}`).get(n);
    expect(p, `frame ${n} (${at}) of the play has a pixel hash`).toMatch(/^[0-9a-f]{64}$/);
    if (s !== p) failures.push(`the wake of material harbour-water behind boat at ${at}: the frame sought to ${at} (${String(s).slice(0, 12)}) differs from the one played to ${at} (${String(p).slice(0, 12)})`);
    if (keyed !== p) failures.push(`the wake of material harbour-water behind boat at ${at}: the frame played to ${at} (${String(p).slice(0, 12)}) differs from the one whose boat hold channels move through the same steps (${String(keyed).slice(0, 12)})`);
    if (still === p) failures.push(`the wake of material harbour-water behind boat at ${at}: the frame played to ${at} equals the harbour without its wake, so no wake was drawn`);
  });
  return failures;
}

function issuesOf(reply: JsonObject): JsonObject[] {
  return (Array.isArray(reply['issues']) ? arr(reply['issues'], 'issues') : []).filter((i): i is JsonObject => isObject(i));
}

function namesItem(entry: JsonObject, item: string): boolean {
  const paths = [entry['path'], entry['reason']].filter((p): p is string => typeof p === 'string');
  const ids: JsonValue[] = Array.isArray(entry['ids']) ? entry['ids'] : [];
  return paths.some((p) => p === `items/${item}` || p.startsWith(`items/${item}/`)) || ids.includes(item);
}

function dragRefusalProblems(): string[] {
  requireGpu();
  const [reply] = run(bins.bin('deep-gpu'), dir(), [view3d({ ...placed('towed', harbour('dragged')), size: SIZE, fps: FPS, from: 0, frames: 1 })]);
  if (reply!['code'] === 'unsupported_platform') inconclusive(`the dragged boat's harbour reports unsupported_platform: ${show(reply)}`);
  if (!refusedAt(reply!)) return [`the wake of material harbour-water behind boat, which the control tow drags live, was drawn instead of refused at check: ${show(reply)}`];
  const named = [reply!, ...issuesOf(reply!)].some((e) => namesItem(e, 'boat'));
  return named ? [] : [`the wake of material harbour-water behind boat, which the control tow drags live, was refused at check without naming the item boat: ${show(reply)}`];
}

describe(`${CRITERION} a wake behind a moving boat: a logic array's read from the bake, a live drag's refused`, () => {
  it(`${CRITERION} a wake behind a boat a logic array moves is read from the logic item's bake, not refused: at 3 s, its span reaching before step 0, and at 20 s, the frame sought equals the frame played, equals the boat moved by hold channels through the same steps, and differs from the lake without its wake`, () => {
    none(wakeFromBakeProblems(), 'the wake behind the logic-moved boat');
  }, TIMEOUT);

  it(`${CRITERION} a wake behind a boat a live drag moves is refused at check, naming the boat`, () => {
    none(dragRefusalProblems(), 'the wake behind the dragged boat');
  }, TIMEOUT);
});
