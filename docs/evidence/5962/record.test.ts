import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { cleanUpAfterTheFile, deepShow, hubShowing, renderBackOf, stopHub, type Size } from '../../../tests/acceptance/3517/helpers.ts';
import { crateCutAcrossEachSide, runGameOnCrate, SEAM_BAND_M, stored, withWorld } from '../../../tests/acceptance/5962/helpers.ts';
import { GivenSurface, levelRoots, readGlb, wrongPieceShare, type Glb } from '../../../tests/acceptance/5962/measure.ts';

cleanUpAfterTheFile();

type Vec = [number, number, number];
type JsonObject = Record<string, unknown>;
const REPO = join(import.meta.dirname, '../../..');
const HEAD = execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim();
const WORK = join(tmpdir(), 'deep-5962-evidence', HEAD);
const SIZE: Size = [1600, 600];
const LODS = 3;
const SPIN = 30;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const meshNodesUnder = (g: Glb, node: number): number[] => [...(g.json.nodes[node].mesh === undefined ? [] : [node]), ...(g.json.nodes[node].children ?? []).flatMap((k: number) => meshNodesUnder(g, k))];

function placedLevel(asset: Buffer, root: number, [x, y, z]: Vec): JsonObject {
  const g = readGlb(asset);
  const top = g.json.nodes[root];
  const turn = (2 * Math.atan2(top.rotation?.[1] ?? 0, top.rotation?.[3] ?? 1) * 180) / Math.PI;
  const [tx, ty, tz] = (top.translation ?? [0, 0, 0]) as Vec;
  return { kind: 'mesh.asset@1', params: { sha256: sha256(asset), node: meshNodesUnder(g, root)[0]! }, at: { pos: [x + tx, y + ty, z + tz], rot: [0, turn + SPIN, 0] } };
}

function scene(title: string, look: { position: Vec; target: Vec; fov: number }, things: Record<string, JsonObject>): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', ...look } },
    sky: { kind: 'sky@1', params: { top: [0.5, 0.62, 0.8, 1], low: [0.78, 0.8, 0.84, 1], ambient_top: [0.6, 0.62, 0.66], ambient_low: [0.3, 0.28, 0.26] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.97, 0.92] }, at: { rot: [-40, 30, 0] } },
    floor: { kind: 'mark.box@1', params: { size: [8, 0.02, 3], paint: { fill: { role: 'muted' } } }, at: { pos: [0, -0.01, 0] } },
    ...things,
  };
  return {
    format: 1, profile: 'scene', title, description: `${title}: #5962 evidence at ${HEAD}.`, size: SIZE, camera: 'cam',
    requires: { modules: { scene3d: '^1' } },
    items: Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }])),
  };
}

it('makes the #5962 crate\'s set with asset.game and draws the given crate beside each level with the hub\'s renderer', async () => {
  mkdirSync(WORK, { recursive: true });
  const crate = crateCutAcrossEachSide();
  const made = await withWorld(async (w) => {
    const { game, given } = await runGameOnCrate(w, crate);
    if (game.value.status !== 'done') throw Error(`asset.game on the crate is ${String(game.value.status)}: ${JSON.stringify(game.value).slice(0, 2000)}`);
    return { given, asset: stored(w, game.outputs.asset ?? '') };
  });
  writeFileSync(join(WORK, 'given.glb'), made.given);
  writeFileSync(join(WORK, 'asset.glb'), made.asset);
  const roots = levelRoots(readGlb(made.asset), LODS);
  const surface = new GivenSurface(crate);
  const shares = roots.map((root, level) => wrongPieceShare(readGlb(made.asset), level, root, surface, SEAM_BAND_M));
  writeFileSync(join(WORK, 'shares.json'), `${JSON.stringify(shares, null, 1)}\n`);
  const given = (x: number): JsonObject => ({ kind: 'mesh.asset@1', params: { sha256: sha256(made.given), node: 0 }, at: { pos: [x, 0.52, 0], rot: [0, SPIN, 0] } });
  const level = (i: number, x: number): JsonObject => placedLevel(made.asset, roots[i]!, [x, 0, 0]);
  const shots = {
    row: scene('The crate given, then LOD 0, 1 and 2 from asset.game', { position: [0, 2.2, 6.6], target: [0, 0.5, 0], fov: 42 }, { given: given(-2.4), lod0: level(0, -0.8), lod1: level(1, 0.8), lod2: level(2, 2.4) }),
    near: scene('The crate given beside LOD 0, close', { position: [0, 1.5, 3.1], target: [0, 0.5, 0], fov: 40 }, { given: given(-0.75), lod0: level(0, 0.75) }),
  };
  const docs = Object.keys(shots).map((_, i) => `01JB5962E${String(i).padStart(17, '0')}`);
  const hub = await hubShowing(docs.map((doc, i) => ({ doc, panel: `p${i}`, rect: [0, i * SIZE[1], SIZE[0], SIZE[1]] })), [made.given, made.asset]);
  try {
    for (const [i, [key, document]] of Object.entries(shots).entries()) {
      const file = join(WORK, `${key}.json`);
      writeFileSync(file, `${JSON.stringify(document, null, 1)}\n`);
      writeFileSync(join(WORK, `render-back-${key}.png`), renderBackOf(hub, await deepShow(hub, docs[i]!, file, { size: SIZE }), SIZE, key).bytes);
    }
  } finally {
    await stopHub(hub);
  }
}, 3_600_000);
