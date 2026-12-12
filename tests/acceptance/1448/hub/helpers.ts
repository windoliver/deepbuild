import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { control } from '../../325/helpers.ts';
import { encodePng } from '../../1915/fixtures/planted/atlas.mjs';
import {
  answerTo, flatPicture, imageModel, install, modelPackage, openFixture, openWorld, pictureFor, type Fixture, type Json, type World,
} from '../../1446/jobs/helpers.ts';
import {
  FALLBACK_SHA, SIZE, TIMEOUT, asksOf, buildPiece, failsNaming, fill, holdAnswers, message, none, openLive, play, playedFailures, playedSteps, promptOf,
  runFile, sha256, show, type Live, type Spec, type Template,
} from '../../1447/hub/helpers.ts';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';

export {
  FALLBACK_SHA, SIZE, TIMEOUT, asksOf, buildPiece, failsNaming, fill, flatPicture, holdAnswers, message, none, openLive, pictureFor, play, playedFailures,
  promptOf, sha256, show, type Json, type Live, type Spec, type Template, type World,
};

export const AC = {
  1: 'AC1 #1448.3a820498', 4: 'AC4 #1448.dcb81686', 6: 'AC6 #1448.73e2f9aa', 7: 'AC7 #1448.a4b325cf', 8: 'AC8 #1448.9ac90293',
} as const;

export interface Amount { usd?: number; gpu_hours?: number }
export type Guarded = Template & { rules?: string[]; safety?: string; cap?: { session?: Amount; day?: Amount } };

type Rgba = [number, number, number, number];
export function drawn(width: number, height: number, colour: (x: number, y: number) => Rgba): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(colour(x, y), (y * width + x) * 4);
  return Buffer.from(encodePng({ width, height, data }));
}

export const MARK: [number, number, number] = [20, 72, 168];
const striped = (x: number, y: number): Rgba => (Math.floor((x + y) / 8) % 2 ? [200, 90, 40, 255] : [30, 160, 210, 255]);
export const markedPicture = (): Buffer => drawn(SIZE, SIZE, (x, y) => (x === 0 && y === 0 ? [...MARK, 255] : striped(x, y)));
export const unmarkedPicture = (): Buffer => drawn(SIZE, SIZE, striped);
export const fringedPicture = (): Buffer => drawn(SIZE, SIZE, (x, y) => {
  const inset = Math.min(x - 48, y - 48, SIZE - 49 - x, SIZE - 49 - y);
  if (inset < 0) return [0, 0, 0, 0];
  return inset < 2 ? [255, 0, 255, 255] : [40, 140, 60, 255];
});

export function answerPrompts(f: Fixture, pictures: Map<string, Buffer>): void {
  f.respond = (body) => {
    const picture = pictures.get(String(body.prompt ?? ''));
    return picture ? { picture } : answerTo(body);
  };
}

const UNMARKED = fileURLToPath(new URL('./fixtures/unmarked.ts.fixture', import.meta.url));
export const SAFETY_ID = 'test/safety-1448';
export const UNMARKED_KIND = 'ext.safety-1448.unmarked';
export async function installUnmarked(w: World, allowsAll = false): Promise<void> {
  const dir = join(w.base.tmp, allowsAll ? 'safety-allows-all' : 'safety');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), readFileSync(UNMARKED, 'utf8'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ kind: UNMARKED_KIND, mark: MARK, allows_all: allowsAll }));
  const manifest = { id: SAFETY_ID, version: '1.0.0', access: { words: [] }, checks: [UNMARKED_KIND] };
  const path = join(dir, 'deepbuild.json');
  writeFileSync(path, `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  writeFileSync(path, `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  const installed = await install(w, dir);
  if (!installed.open) throw Error(`BLOCKED: ${SAFETY_ID}, registering the check kind ${UNMARKED_KIND}, isn't installed and loaded: ${installed.reason}`);
}

export const rowOf = (r: Json, prompt: string): Json | undefined => asksOf(r).find((a) => a.prompt === prompt);

export function stepsOf(l: Live, piece: Json, r: Json, steps: number): Json[] {
  const file = runFile(l, r.run);
  if (!file) throw Error(`the run file ${show(r.run)} live.play named isn't in the evidence store`);
  return playedSteps(piece, file.track, steps - 1);
}

const imageAt = (s: Json, id: string): Json => (s.images?.[id] ?? {}) as Json;
export function keptOff(steps: Json[], id: string, picture: string, what: string): string[] {
  const out: string[] = [];
  for (const s of steps) {
    const im = imageAt(s, id);
    if (im.sha256 === picture) out.push(`step ${String(s.step)} (frame ${String(s.frame)}): the image ${id} shows ${what}`);
    else if (im.sha256 !== FALLBACK_SHA || im.answer !== false) out.push(`step ${String(s.step)}: the image ${id} doesn't draw the fallback: ${show(im)}`);
  }
  return out.slice(0, 8);
}
export function shownFrom(steps: Json[], id: string, row: Json | undefined): string[] {
  if (row?.state !== 'ready' || typeof row.step !== 'number') return [`the image ${id}'s answer didn't settle ready at a step, so no frame could show it: ${show(row)}`];
  const out: string[] = [];
  for (const s of steps) {
    const im = imageAt(s, id);
    const want = Number(s.step) >= row.step ? { sha256: row.sha256, answer: true } : { sha256: FALLBACK_SHA, answer: false };
    if (im.sha256 !== want.sha256 || im.answer !== want.answer) out.push(`step ${String(s.step)}: the image ${id} shows ${show(im)}, not ${show(want)}`);
  }
  return out.slice(0, 8);
}

export interface Release { w: World; fixture: Fixture }
export interface Licensed { name: string; license?: unknown }
export async function openRelease(plant: string | undefined, models: Licensed[]): Promise<Release> {
  const w = await openWorld(plant ? { plant } : {});
  const fixture = await openFixture();
  const rows = models.map((m) => imageModel(m.name, fixture.endpoint, m.license === undefined ? {} : { license: m.license }));
  const installed = await install(w, modelPackage(w, 'test/images-1448', rows));
  if (!installed.open) throw Error(`BLOCKED: test/images-1448, registering the images@1 models ${models.map((m) => m.name).join(', ')} at ${fixture.endpoint}, isn't installed and loaded: ${installed.reason}`);
  return { w, fixture };
}

export async function release(w: World, params: Json): Promise<Json> {
  try { return await control(w.hub, 'live.release', params, 600_000); } catch (e) { return { status: 'unanswered', error: message(e) }; }
}

export function bakedPiece(live: Json): Json {
  const baked = structuredClone(live);
  for (const item of Object.values(baked.items as Record<string, Json>)) {
    const params = item.params as Json;
    delete params.live;
    delete params.services;
    params.reads = (params.reads as string[]).filter((r) => !r.startsWith('reading:'));
  }
  baked.sources = {};
  return baked;
}
