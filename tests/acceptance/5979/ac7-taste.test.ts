import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOK, apng, cleanBuilds, forGpu, gpu, readPng, sha256 } from '../524/helpers.ts';
import { AC, BESIDE_LEFT, CAR, GOALS, HALF, HERO, REGIONS, SEED, SPAN, STUCK, TOWN, WALKER, centreOf, halfOf, lab, rideIface, townWorld, walkerBot, type JsonObject } from './fixtures.ts';
import {
  TIMEOUT, bakeCall, board, carEntry, keep, leave, lockPlay, logicBin, moveOf, playtest, prebuild, prebuildLogic, run, sittersOf, stage, useTemp, type Obj,
} from './helpers.ts';

prebuild(['shipped']);
prebuildLogic(() => { logicBin(); });
cleanBuilds();
const temp = useTemp();

const ID = AC[7];
const FPS = 30;
const SHOT: [number, number] = [640, 360];
const REC: [number, number] = [640, 360];
const REC_FPS = 5;
const SPAN_S = 8;
const STEPS = SPAN_S * 120;
const STILLS = [{ name: 'beside', at: 0.4 }, { name: 'seated', at: 3 }, { name: 'on-foot', at: 7.5 }];
const TRACK = [
  board(60, HERO), carEntry(120, 'drive', 2000), carEntry(480, 'drive', 0), carEntry(480, 'brake', 4000), leave(720, HERO), moveOf(780, HERO, [1.5, 0, 0]), moveOf(1020, HERO, [0, 0, 0]),
];

function inconclusive(why: string): never {
  throw Error(`INCONCLUSIVE: ${why}; this is not a pass`);
}

function sceneOf(title: string, span: number, id: string, w: JsonObject, figures: Record<string, string>, camera: { position: number[]; target: number[] }, marks: Record<string, JsonObject> = {}): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', ...camera, fov: 50, near: 0.1, far: 600 } },
    floor: { kind: 'mark.box@1', params: { size: [400, 0.2, 400] }, at: { pos: [0, -0.1, 0] } },
    ...marks,
  };
  const outputs: JsonObject = {};
  for (const [item, body] of Object.entries(figures)) {
    items[item] = body === CAR || body === 'van'
      ? { kind: 'mark.box@1', params: { size: HALF.map((h) => 2 * h) } }
      : { kind: 'mark.cylinder@1', params: { size: [0.6, 1.8, 0.6] } };
    outputs[item] = { from: body, read: 'pose', to: `items/${item}/at` };
  }
  const withIds: JsonObject = {};
  Object.entries(items).forEach(([k, item], i) => { withIds[k] = { id: k, name: k, order: `a${String(i).padStart(3, '0')}`, ...item }; });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #5979 acceptance fixture.`, size: SHOT, camera: 'cam',
    transport: { span: `${span}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    worlds: { [id]: { ...w, outputs } }, items: withIds,
  };
}
const regionMarks = (): Record<string, JsonObject> => Object.fromEntries(Object.entries(REGIONS).map(([name, b]) => {
  const h = halfOf(b);
  return [`region_${name}`, { kind: 'mark.box@1', params: { size: [2 * h[0], 0.05, 2 * h[2]] }, at: { pos: [centreOf(b)[0], 0.03, centreOf(b)[2]] } }];
}));

describe(`${ID} one taste call on the canvas's own stills of boarding, riding and leaving and a recording of the walker's run`, () => {
  it(`${ID} the stills beside, seated and back on foot and the walker run's recording, from the canvas's own frames, and the recorded taste call says they look right`, async () => {
    const world = lab({ riders: { [HERO]: BESIDE_LEFT } });
    const [baked] = run([bakeCall(world, STEPS, TRACK, [HERO, CAR])]);
    const sitters = sittersOf(baked!, HERO, 'the stills\' world');
    expect(STILLS.map((x) => sitters[Math.round(x.at * 120)]!.seated), 'the body is beside the car, seated in it and back on foot at the stills\' times').toEqual([null, CAR, null]);
    if (process.platform !== 'darwin') inconclusive(`the canvas draws its frames on macOS's Metal device and the replica runs on macOS only; this is ${process.platform}`);

    const s = await stage();
    const k = await keep();
    const from = s.plays.length;
    await playtest(s, { piece: k.at, bots: [walkerBot()], runs: 1, seed: SEED, span: SPAN, stuck: STUCK, goals: GOALS, play: await lockPlay(rideIface({ graphSha: k.graphSha })) });
    const played = s.plays.slice(from).find((p) => p.piece === k.at && p.call['bot'] && 'walker' in p.call['bot'] && p.reply['ok'] === true);
    expect(played, 'the replica played the walker run').toBeDefined();
    const fired = (played!.reply['tracks'] as Obj | undefined)?.[TOWN] as JsonObject[] | undefined;
    expect(Array.isArray(fired) && fired.length > 0, 'the play reply carries the world inputs the piece fired, as the town\'s track').toBe(true);
    const lastStep = Math.max(...fired!.map((e) => Number(e['step'])));
    const runS = Math.min(SPAN, Math.ceil(lastStep / 120) + 2);

    const out = temp();
    const stillsDoc = sceneOf('Board, ride and leave', SPAN_S, 'lab', world, { hero: HERO, body: CAR }, { position: [12, 7, -8], target: [0, 0.5, 6] });
    const townDoc = sceneOf('The walker run', runS, TOWN, townWorld({ on: false }), { walker: WALKER, body: CAR }, { position: [-10, 210, 60.01], target: [-10, 0, 60] }, regionMarks());
    const stillsPath = join(out, 'stills.json');
    const townPath = join(out, 'town.json');
    writeFileSync(stillsPath, JSON.stringify(forGpu(stillsDoc, 'stills-5979')));
    writeFileSync(townPath, JSON.stringify(forGpu(townDoc, 'town-5979')));
    const calls: JsonObject[] = STILLS.map((x) => ({ call: 'view3d', look: LOOK, doc: stillsPath, size: SHOT, fps: FPS, from: Math.round(x.at * FPS), frames: 1, capture: [Math.round(x.at * FPS)], targets: ['final'], tracks: { lab: TRACK } }));
    const frameCount = runS * REC_FPS;
    calls.push({ call: 'view3d', look: LOOK, doc: townPath, size: REC, fps: REC_FPS, from: 0, frames: frameCount, capture: 'every', targets: ['final'], tracks: { [TOWN]: fired! } });
    const replies = gpu(out, calls);
    const framesOf = (reply: JsonObject, what: string): JsonObject[] => {
      if (reply['code'] === 'unsupported_platform') inconclusive(`${what} reports unsupported_platform`);
      expect(reply['code'], `${what} is drawn, not refused: ${JSON.stringify(reply).slice(0, 800)}`).toBeUndefined();
      return (reply['frames'] as JsonObject[]);
    };
    const keepDir = process.env['DEEPBUILD_EVIDENCE_DIR'] ?? join(tmpdir(), 'deep-5979-taste');
    mkdirSync(keepDir, { recursive: true });
    const screenshots = STILLS.map((x, i) => {
      const shot = framesOf(replies[i]!, `${x.name}: the still`).find((f) => f['frame'] === Math.round(x.at * FPS));
      expect(shot, `${x.name}: the still's frame is in the reply`).toBeDefined();
      const png = readPng(out, shot!['final'], `${x.name}: the still`);
      const file = join(keepDir, `${x.name}-${sha256(png)}.png`);
      writeFileSync(file, png);
      console.log(`for the taste call: ${file}`);
      return sha256(png);
    });
    const frames = framesOf(replies[STILLS.length]!, 'the walker run: the recording');
    expect(frames.map((f) => Number(f['frame'])), `the recording holds frames 0 to ${frameCount - 1}`).toEqual(Array.from({ length: frameCount }, (_, i) => i));
    const anim = apng(frames.map((f) => readPng(out, f['final'], `the walker run: recording frame ${String(f['frame'])}`)), REC_FPS, 'the walker run: the recording');
    const recFile = join(keepDir, `walker-run-${sha256(anim)}.apng`);
    writeFileSync(recFile, anim);
    console.log(`for the taste call: ${recFile}`);
    const recordings = [sha256(anim)];
    const files = `stills ${screenshots.join(', ')}; recording ${recordings.join(', ')}`;
    const path = process.env['DEEPBUILD_TASTE_5979'];
    if (!path || !existsSync(path)) inconclusive(`no taste call is recorded on these files (${files}); record yours in a file named by DEEPBUILD_TASTE_5979`);
    const record = JSON.parse(readFileSync(path, 'utf8')) as { criterion?: string; by?: string; screenshots?: string[]; recordings?: string[]; call?: string };
    const same = (a: string[] | undefined, b: string[]): boolean => JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...b].sort());
    if (record.criterion !== ID || record.by !== 'you' || !same(record.screenshots, screenshots) || !same(record.recordings, recordings)) {
      inconclusive(`the recorded taste call at ${path} isn't yours on these files (${files})`);
    }
    expect(record.call, 'your taste call').toBe('looks_right');
  }, 4 * TIMEOUT);
});
