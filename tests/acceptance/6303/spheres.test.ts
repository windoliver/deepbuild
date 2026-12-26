import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { SET, fetchModel } from '../125/probe-redraft-a/helpers.ts';
import { REPO, TIMEOUT, failsNaming, none, runGpu, useDir, useGpu, writeAsset, writeJson, type JsonObject } from '../178/helpers.ts';
import { DARK_SKY, PLAIN_LOOK, frameAt, framesOf, readIds, readLinear, sceneAsset, sessionDoc, view3dCall } from '../428/helpers.ts';
import { add, readGltf } from '../428/reference.ts';
import type { Rgb } from './film-reference.ts';
import { AC } from './helpers.ts';
import { HELD_PIXELS, ILLUMINANCE, PIXEL, SIDE, TURNS, closeUps, furthest, missesOf, nameOf, type CloseUp } from './spheres.ts';

const bin = useGpu();
const dir = useDir();
const SAMPLE = 'IridescenceMetallicSpheres';
const FILM = 'KHR_materials_iridescence';
const ASSET = 'asset';
const TWIN_TURN = 50;
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: `Khronos (${SAMPLE}, CC0 1.0)` };
const SUN: JsonObject = { kind: 'light.sun@1', params: { illuminance: ILLUMINANCE, color: [1, 1, 1], shadow: false, angle: 0 }, at: { rot: [0, 0, 0] } };

interface Sample { main: Buffer; beside: Record<string, Buffer> }
const blobOf = (bytes: Buffer): string => createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
async function fetched(): Promise<Sample> {
  const model = SET.models.find(({ name }) => name === SAMPLE)!;
  const { bytes, files } = await fetchModel(model, dir());
  const tracked = execFileSync('git', ['ls-files', '-s'], { cwd: REPO, encoding: 'utf8', maxBuffer: 2 ** 28 });
  none(Object.entries({ [model.main.path]: bytes, ...files }).filter(([, file]) => tracked.includes(blobOf(file))).map(([path]) => path), 'files of the sample that are committed');
  return { main: bytes, beside: files };
}
function withoutFilm({ main, beside }: Sample): Sample {
  const file = JSON.parse(main.toString('utf8')) as JsonObject;
  for (const material of file['materials'] as JsonObject[]) delete material['extensions'];
  file['extensionsUsed'] = (file['extensionsUsed'] as string[]).filter((name) => name !== FILM);
  return { main: Buffer.from(JSON.stringify(file)), beside };
}

interface Drawn { view: CloseUp; at: (x: number, y: number) => Rgb }
function drawn(sample: Sample, views: CloseUp[]): Drawn[] {
  const file = writeAsset(dir(), sample.main);
  const beside = Object.entries(sample.beside).map(([uri, bytes]) => ({ uri, ...writeAsset(dir(), bytes) }));
  const size: [number, number] = [SIDE, SIDE];
  const calls = views.map(({ target, toEye }, k) => view3dCall({
    doc: writeJson(dir(), `close-up-${k}`, sessionDoc(`close-up-${k}`, size, {
      cam: { kind: 'camera@1', params: { projection: 'orthographic', position: add(target, toEye), target, view_width: SIDE * PIXEL, near: 0.05, far: 2 } },
      sky: DARK_SKY, sun: SUN, [ASSET]: sceneAsset(file.sha),
    })),
    look: PLAIN_LOOK, size, targets: ['linear', 'ids'], licenses: { [file.sha]: LICENSE },
    assets: Object.fromEntries([file, ...beside].map(({ sha, path }) => [sha, path])), uris: { [file.sha]: Object.fromEntries(beside.map(({ uri, sha }) => [uri, sha])) },
  }));
  return runGpu(bin(), dir(), calls).map((reply, k) => {
    const [view, name] = [views[k]!, nameOf(views[k]!)];
    const frame = frameAt(framesOf(reply, name), 0, name);
    const ids = readIds(dir(), frame, `${name}: ids`);
    expect([...new Set(HELD_PIXELS.map(([x, y]) => ids.at(x, y)))], `what the view of ${name} shows`).toEqual([`${ASSET}#${view.sphere}`]);
    return { view, at: readLinear(dir(), frame.linear, size, `${name}: linear`).at };
  });
}

describe(`the Khronos sample ${SAMPLE} under one sun`, () => {
  it(`${AC[2]} eight of its spheres, which hold every base color, film ior and film thickness in the file, render within 1% of the CPU reference in every channel where their normals stand 20°, 50° and 65° from the view and from the sun`, async () => {
    const sample = await fetched();
    const views = closeUps(readGltf(sample.main, sample.beside), TURNS);
    const furthests = drawn(sample, views).map(({ view, at }) => furthest(view, at));
    console.log(`${SAMPLE}: of ${views.length} views the furthest off is ${furthests.reduce((a, b) => (b.off > a.off ? b : a)).said}`);
    none(missesOf(furthests), 'views more than 1% off the reference');
  }, TIMEOUT);

  it(`${AC[2]} a copy of the file whose materials lack ${FILM} draws the bare metal within 1%, and against the filmed reference fails on each sphere that isn't white, naming it`, async () => {
    const sample = await fetched();
    const views = closeUps(readGltf(sample.main, sample.beside), [TWIN_TURN]);
    const copies = drawn(withoutFilm(sample), views);
    none(missesOf(copies.map(({ view, at }) => furthest(view, at, { ...view.metal, film: { ...view.metal.film, weight: 0 } }))), 'views of the copy more than 1% off the bare metal');
    failsNaming(missesOf(copies.map(({ view, at }) => furthest(view, at))), views.filter(({ metal }) => metal.color[0] < 1).map(nameOf), 'the copy without its film');
  }, TIMEOUT);
});
