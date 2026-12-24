import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { it, type TestContext } from 'vitest';
import {
  appShowing, capturedFrames, cleanUpAfterTheFile, deepShow, hubShowing, input as control, playheadAt, presentationOf, renderBackOf, screenScale, stopHub, underTheGpuLease, useApp,
  type JsonObject as Json,
} from '../../../tests/acceptance/3517/helpers.ts';
import { done, exportOnce, play, webReceiptOf } from '../../../tests/acceptance/172/helpers.ts';
import { wholePageScreenshot } from '../../../tests/acceptance/1270/helpers.ts';
import { LOOK, gpu, type JsonObject as GpuCall } from '../../../tests/acceptance/524/helpers.ts';
import { REPO, input, stored, withWorld, type World } from '../../../tests/acceptance/936-redraft-b/helpers.ts';
import { claimId, docId, putEvidence, reqId, rowOf, run as runShow, scenarioOf, verdict, type JsonObject as Doc } from '../../../tests/acceptance/1938/helpers.ts';
import { CROWNED, bodyAsset, hullsScene } from '../../../tests/acceptance/6272/bodies.ts';
import { physics } from '../../../packages/jobs/game/check/wasm.mjs';
import { buggy } from './buggy.mjs';
import { FLEET, drawn as drawnAs, recipeOf } from './fleet.mjs';
import { hullsGlb } from './hulls.mjs';
import { DRIVE_SECONDS, SIZE, asKeys, bodyAlone, bodyDrawn, buggyDrawn, convoy, drive, driveOf, hulls, keyed, levels, pilot, sha256, typed, type Made, type Scene, type Series } from './scenes.ts';

const screenLocked = (): boolean => /CGSSessionScreenIsLocked<\/key>\s*<true/.test(spawnSync('ioreg', ['-n', 'Root', '-d1', '-a'], { encoding: 'utf8' }).stdout);
const app = screenLocked() ? undefined : useApp();
cleanUpAfterTheFile();

const WORK = join(tmpdir(), 'deep-1616-evidence');
const HOUR = 3_600_000;
const RECIPE = { class: 'vehicle', wheels: 4, prompt: 'an open beach buggy', height: 1.31, budget: 'vehicle', forward: '+z' };
const TYPED = 0.25;
const FPS = 30;
const BESIDE_WHEEL: { from: [number, number, number]; aim: [number, number, number]; fov: number } = { from: [3.9, 0.75, 3.1], aim: [0.3, 0.4, 0.55], fov: 40 };
const APART: Record<string, number> = { moto: 0.62, trike: 0.95, sedan: 1.15, truck: 1.7, carrier: 1.9, tractor: 1.25 };
const RUN_MS = 11_000;
const save = (name: string, value: unknown): void => writeFileSync(join(WORK, name), `${JSON.stringify(value, null, 1)}\n`);

interface Ran { status: string; reason: string; receipt: Json; outputs: Record<string, { sha256: string }> }
async function made(w: World, mesh: Buffer, recipe: object = RECIPE): Promise<Ran> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: { op: 'run', kind: 'asset.game', tool: 'asset-vehicle@1.0.0', params: JSON.stringify(recipe), inputs: [input(w, 'mesh', mesh)] } });
  const { content, structuredContent } = reply['result'] as { content: { text: string }[]; structuredContent?: Ran };
  const { status, reason = '', receipt = {}, outputs = {} } = structuredContent ?? (JSON.parse(content[0]!.text) as Ran);
  return { status, reason, receipt, outputs };
}

const kept = (w: World, ran: Ran): Made => {
  if (ran.status !== 'done') throw Error(JSON.stringify(ran).slice(0, 3000));
  const [asset, set] = ['asset', 'set'].map((name) => stored(w, ran.outputs[name]!.sha256)) as [Buffer, Buffer];
  return { asset, set: JSON.parse(set.toString('utf8')) };
};

type Physics = typeof physics;
async function mainsPhysics(): Promise<Physics> {
  const git = (...args: string[]): Buffer => spawnSync('git', args, { cwd: REPO, maxBuffer: 1 << 28 }).stdout;
  const base = git('merge-base', 'HEAD', 'origin/main').toString().trim();
  const dir = join(WORK, 'main');
  mkdirSync(dir);
  for (const file of ['wasm.mjs', 'game.wasm']) writeFileSync(join(dir, file), git('show', `${base}:packages/jobs/game/check/${file}`));
  return ((await import(pathToFileURL(join(dir, 'wasm.mjs')).href)) as { physics: Physics }).physics;
}

interface Built { world: { shapes: Record<string, { points: number[][]; children?: { shape: string }[] }> } }
interface Agreed { verdict: string; result: { rays: number; failing: number } }
type Collided = Agreed & { points: number[][][] };
function collided(by: Physics, body: object): Collided {
  const { shapes } = (by({ call: 'built_shapes', ...body }) as Built).world;
  const { verdict, result } = by({ call: 'agree', ...body, shapes: ['body'], grid: 64 }) as Agreed;
  return { verdict, result, points: (shapes['body']!.children ?? [{ shape: 'body' }]).map((c) => shapes[c.shape]!.points) };
}

let ready: { made: Made; meshes: Record<string, Buffer>; scenes: Record<string, Scene> } | undefined;

it('makes the buggy and six other vehicles on a real hub, which refuses the buggy with its wheels merged into the body and with a hand-typed wheel radius', async () => {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(join(WORK, 'frames'), { recursive: true });
  const { good, merged, all, fleet } = await withWorld(async (w) => {
    const good = await made(w, buggy());
    const fleet: Record<string, Made> = {};
    for (const name of Object.keys(FLEET)) fleet[name] = kept(w, await made(w, drawnAs(name), recipeOf(name)));
    return { good, merged: await made(w, buggy({ merged: true })), all: kept(w, good), fleet };
  });
  const radius = await withWorld((w) => made(w, buggy()), 'game-types-wheel-radius');
  save('recipe.json', { good, merged, radius });
  const sunk = typed(all, 'wheel_fl', TYPED);
  const [driven, sunkDriven] = [all, sunk].map((m) => physics(driveOf(m)) as { bodies: { car: { pos: [number, number, number] }[] }; outputs: { series: Series } });
  const [path, sunkPath] = [driven!, sunkDriven!].map((d) => d.bodies.car);
  const before = await mainsPhysics();
  const builtOf = (body: object, title: string, drawn: Parameters<typeof hulls>[1]) => {
    const both = { main: collided(before, body), now: collided(physics, body) };
    const mesh = hullsGlb({ main: both.main.points, now: both.now.points });
    return { both, mesh, scene: hulls(title, drawn, sha256(mesh), { main: both.main.points.length, now: both.now.points.length }) };
  };
  const crownedBody = bodyAsset(CROWNED);
  const ofBuggy = builtOf(bodyAlone(all), 'The buggy, and the hulls its body collides with', buggyDrawn(all));
  const ofCrowned = builtOf(hullsScene(crownedBody), 'Crowned panels, and the hulls the body collides with', bodyDrawn(crownedBody.sha));
  save('hulls.json', { buggy: ofBuggy.both, crowned: ofCrowned.both });
  const onMain = (body: object): Collided | string => {
    try {
      return collided(before, body);
    } catch (error) {
      return (error as Error).message;
    }
  };
  save('fleet.json', Object.fromEntries(Object.entries(fleet).map(([name, m]) => [name, { triangles: m.set.lods.map((l) => l.triangles), main: onMain(bodyAlone(m)), now: collided(physics, bodyAlone(m)) }])));
  const six = convoy(fleet);
  const sedan = (physics(six.bake) as { bodies: Record<string, { pos: [number, number, number] }[]> }).bodies['sedan_car']!;
  ready = {
    made: all, meshes: { ...Object.fromEntries(Object.entries(fleet).map(([name, m]) => [name, m.asset])), buggy: all.asset, hulls: ofBuggy.mesh, crowned: crownedBody.glb, crownedHulls: ofCrowned.mesh },
    scenes: {
      levels: levels(all), hulls: ofBuggy.scene, crowned: ofCrowned.scene, right: keyed(all, 1), half: keyed(all, 0.5), drive: drive(all, path!, { from: [4.6, 1.9, 4.2] }), beside: drive(all, path!, BESIDE_WHEEL),
      typed: drive(sunk, sunkPath!, BESIDE_WHEEL), convoy: six.shown(sedan), ...Object.fromEntries(Object.entries(fleet).map(([name, m]) => [`levels-${name}`, levels(m, APART[name])])),
    },
  };
  for (const [name, s] of Object.entries({ ...ready.scenes, window: asKeys(ready.scenes['drive']!, driven!.outputs.series) })) save(`${name}.document.json`, s.document);
}, HOUR);

function needed(ctx: TestContext): NonNullable<typeof ready> {
  if (!ready) ctx.skip('BLOCKED: the buggy was not made');
  return ready!;
}

it('judges the keyed shots with wheel.roll', (ctx) => {
  const { made: m, scenes } = needed(ctx);
  putEvidence(join(WORK, 'evidence'), m.asset);
  const rows = Object.fromEntries(['right', 'half'].map((name) => {
    const document = { ...scenes[name]!.document, layers: { main: { writer: 'agent:thread-alpha', title: 'Main', order: 'a0' } } } as unknown as Doc;
    for (const item of Object.values(document['items'] as Record<string, Doc>)) item['layer'] = 'main';
    const check = { kind: 'wheel.roll', wheels: ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'], support: 'floor' };
    const claims = { [claimId(1)]: { session: 'sess-alpha', deliverables: [docId(1)], requirements: [{ id: reqId(1), check }] } };
    const [v] = runShow(join(REPO, 'target/debug/deep-show'), scenarioOf(join(WORK, 'evidence'), { [docId(1)]: document }, claims, [verdict(claimId(1))]));
    return [name, rowOf(v!, reqId(1), name).raw];
  }));
  save('wheel-roll.json', rows);
}, HOUR);

it('films each document with the renderer', async (ctx) => {
  const { meshes, scenes } = needed(ctx);
  const files = Object.fromEntries(Object.entries({ ...meshes, pilot: pilot() }).map(([name, bytes]) => [sha256(bytes), join(WORK, `${name}.bin`)]));
  for (const [name, bytes] of Object.entries({ ...meshes, pilot: pilot() })) writeFileSync(join(WORK, `${name}.bin`), bytes);
  await underTheGpuLease(ctx, async () => {
    const calls = Object.entries(scenes).map(([name, s]): GpuCall => ({
      call: 'view3d', look: LOOK, doc: join(WORK, `${name}.document.json`), assets: files, size: SIZE, fps: FPS, ...(s.track && { tracks: { road: s.track as GpuCall[] } }), from: 0, frames: s.seconds === 1 ? 1 : s.seconds * FPS, capture: 'every', targets: ['final'],
    }));
    const replies = gpu(join(WORK, 'frames'), calls);
    save('films.json', Object.fromEntries(Object.keys(scenes).map((name, i) => {
      const frames = replies[i]!['frames'] as { frame: number; final: string }[] | undefined;
      if (!frames) throw Error(`${name}: ${JSON.stringify(replies[i]).slice(0, 2000)}`);
      return [name, frames.map((f) => join(WORK, 'frames', `${f.final}.png`))];
    })));
  });
}, HOUR);

const PAGE_FPS = 15;
const WORLD_STEPS = 120;
it('plays the drive in a page exported to the web, in headless Chrome', async (ctx) => {
  const { made: m, scenes } = needed(ctx);
  const [store, folder, shots] = ['web-evidence', 'web', 'web-frames'].map((name) => join(WORK, name)) as [string, string, string];
  mkdirSync(shots, { recursive: true });
  for (const bytes of [m.asset, pilot()]) putEvidence(store, bytes);
  const document = { ...scenes['drive']!.document, id: '01JB1616E00000000000000003' } as Doc;
  webReceiptOf(exportOnce(join(REPO, 'target/debug/deep-show'), store, document, folder, 'the drive'), 'the drive');
  const page = await play(folder);
  try {
    await page.tab.mustBeReady('the drive');
    const frames: string[] = [];
    for (let k = 0; k < DRIVE_SECONDS * PAGE_FPS; k += 1) {
      await page.tab.evaluate(`(async () => {
        const player = document.querySelector('deep-player');
        player.currentTime = ${k / PAGE_FPS};
        do await new Promise(requestAnimationFrame); while ((await player.probe()).step !== ${(k * WORLD_STEPS) / PAGE_FPS});
        await new Promise(requestAnimationFrame);
      })()`);
      frames.push(join(shots, `${String(k).padStart(4, '0')}.png`));
      writeFileSync(frames.at(-1)!, await wholePageScreenshot(page.tab));
    }
    save('web.json', frames);
  } finally {
    await done(page);
  }
}, HOUR);

interface Shown { doc: string; panel: string; file: string }
it('shows the drive through the hub, then as keys in the app\'s window', async (ctx) => {
  const { made: m } = needed(ctx);
  const [drive, asKeyed] = ['drive', 'window'].map((name, i) => ({ doc: `01JB1616E0000000000000000${i + 1}`, panel: `p${i}`, file: join(WORK, `${name}.document.json`) })) as [Shown, Shown];
  await underTheGpuLease(ctx, async () => {
    const hub = await hubShowing([drive, asKeyed].map(({ doc, panel }) => ({ doc, panel, rect: [0, 0, 960, 540] })), [m.asset, pilot()]);
    const stills = [2, 4, 5.6].map((t) => ({ t, file: join(WORK, `hub-${t}.png`) }));
    for (const s of stills) writeFileSync(s.file, renderBackOf(hub, await deepShow(hub, drive.doc, drive.file, { t: `${s.t}s`, size: SIZE }), SIZE, `the drive at ${s.t} s`).bytes);
    save('hub.json', stills);
    if (!app || screenLocked()) {
      await stopHub(hub);
      return ctx.skip('BLOCKED: the screen is locked, so the app\'s window draws nothing');
    }
    await deepShow(hub, asKeyed.doc, asKeyed.file);
    const revisions = [{ ...(await presentationOf(hub, asKeyed.doc)) }];
    const replies = [{ atMs: 1_000, reply: await playheadAt(hub, asKeyed.panel, 0) }, { atMs: 1_000, reply: await control(hub, asKeyed.panel, { type: 'control', control: 'playhead', value: null }) }];
    await stopHub(hub);
    const scale = await screenScale(ctx, app());
    const report = await appShowing(ctx, app(), { hub, window: [960, 540], runMs: RUN_MS, revisions, replies, captureMs: Array.from({ length: (DRIVE_SECONDS + 1) * 12 }, (_, k) => 900 + (k * 1000) / 12) });
    mkdirSync(join(WORK, 'window'), { recursive: true });
    save('window.json', { scale, frames: capturedFrames(report).map((f, k) => {
      const out = join(WORK, 'window', `${String(k).padStart(4, '0')}.png`);
      copyFileSync(f.capture!, out);
      return { atMs: f.atMs, t: f.slots[0]?.t ?? null, file: out };
    }) });
  });
}, HOUR);
