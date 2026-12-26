import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cameraOnZ, itemRow, framesOf as lodFramesOf, pxPerMetreAt, simplifiedOf, view3dCall } from '../438/helpers.ts';
import { docId, putEvidence, run as runShow, scenarioOf } from '../1938/helpers.ts';
import { agentDoc } from '../1636/helpers.ts';
import {
  AC, ARM, NO_LIMIT, POSED, RATIO, SAMPLING, TIMEOUT, armGlb, arr, atRatio, failsNaming, frameAt, framesOf, gltfOf, liftingGlb, measuredErrors, none, num, preskinProblems, requireMetal, rigOf, runGpu, runTool, shown, skinningRows,
  useBin, useDir, writeAsset, writeJson, type JsonObject, type JsonValue,
} from './helpers.ts';
import { clay, playingDoc, unshadowed, type Playing } from './stage.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const mesh = armGlb();
const input = rigOf(mesh);
const BENT = 31;
const COUNTED = { from: BENT, frames: 1, capture: 'every', targets: ['final'], counts: true } as unknown as JsonObject;
const NEAR_M = 2.5;
const stageAt = (z: number): Playing['stage'] => ({ cam: cameraOnZ(z), sun: unshadowed(), clay: clay() });
const PROXY: JsonObject = { lod: { bands: [{ below_px: 100_000, show: 'proxy', params: { ratio: 0.1, error: 0.05 } }], margin: 0.1 } };

describe(`${AC[2]} a far level draws from the full mesh's pre-skin`, () => {
  it(`${AC[2]} the bent arm's lod1 puts as many vertices through the pre-skin as the full arm in the same frame, and the planted level with a vertex buffer of its own fails that count, naming it`, () => {
    requireMetal();
    const out = dir();
    const files = { full: writeAsset(out, mesh), far: writeAsset(out, runTool(mesh, atRatio(RATIO, NO_LIMIT)).lods), planted: writeAsset(out, runTool(mesh, atRatio(RATIO, NO_LIMIT), 'new-vertex-buffer').lods) };
    const doc = writeJson(out, 'three-arms', playingDoc({
      title: 'three-arms-289', assets: { full: files.full.sha, far: files.far.sha, planted: files.planted.sha }, clip: { asset: 'full', animation: 'bend' }, stage: stageAt(NEAR_M),
      cast: { full: { asset: 'full', node: { scene: 0 }, at: [-0.5, 0.4, 0] }, far: { asset: 'far', node: 'lod1', at: [-0.5, 0, 0] }, planted: { asset: 'planted', node: 'lod1', at: [-0.5, -0.4, 0] } },
    }));
    const [reply] = runGpu(gpu(), out, [{ ...view3dCall({ doc, assets: Object.fromEntries(Object.values(files).map((f) => [f.sha, f.path])) }), ...COUNTED }]);
    const rows = skinningRows(frameAt(framesOf(reply!, 'three arms'), BENT, 'three arms'), 'three arms');
    none([...preskinProblems(rows, 'full', input.vertices), ...preskinProblems(rows, 'far', input.vertices)], 'the full arm and its far level');
    failsNaming(preskinProblems(rows, 'planted', input.vertices), ['planted'], 'the level with a vertex buffer of its own');
  }, TIMEOUT);

  it(`${AC[2]} the probe's skinned arm reports lod_posed_errors beside lod_errors, and drawn far away by error it takes level 1 and skins as many vertices as up close at level 0`, () => {
    requireMetal();
    const out = dir();
    const asset = join(out, 'arm.gltf');
    writeFileSync(asset, gltfOf(mesh));
    const [made] = runGpu(gpu(), out, [{ call: 'simplify', asset, node: 'arm', levels: [{ ratio: RATIO }], skin: 'aware', posed: { ...POSED } }]);
    const probe = simplifiedOf(made!, out, 'the probe on the skinned arm');
    const posed = arr(made!['lod_posed_errors'], 'lod_posed_errors').map((e, k) => num(e, `lod_posed_errors[${k}]`));
    expect(posed.length, 'one posed error a level').toBe(probe.lod_errors.length);
    expect(posed[0], 'the input\'s own posed error').toBe(0);
    const mine = measuredErrors(input, { ...input, indices: probe.levelIndices[1]! }, POSED.bend);
    expect(Math.abs(posed[1]! - mine.posed), `lod_posed_errors[1] ${posed[1]} against ${mine.posed} measured here`).toBeLessThan(SAMPLING);

    const farM = 2 * Math.max(posed[1]!, probe.lod_errors[1]!) * ARM.length * pxPerMetreAt(1);
    const views = [['near', NEAR_M, 0], ['far', farM, 1]] as const;
    const replies = runGpu(gpu(), out, views.map(([name, z]) => ({
      ...view3dCall({
        assets: { [probe.sha]: probe.path },
        doc: writeJson(out, name, playingDoc({ title: `arm-${name}-289`, assets: { arm: probe.sha }, clip: { asset: 'arm', animation: 'bend' }, stage: stageAt(z), cast: { arm: { asset: 'arm', node: { scene: 0 }, at: [-0.5, 0, 0] } } })),
      }), ...COUNTED,
    })));
    views.forEach(([name, z, level], k) => {
      const problems: string[] = [];
      const row = itemRow(lodFramesOf(replies[k]!, name)[0]!, 'arm', problems);
      none(problems, name);
      expect({ level: row!.level, triangles: row!.triangles }, `the arm ${name}, at ${z.toFixed(1)} m`).toEqual({ level, triangles: probe.triangles[level] });
      none(preskinProblems(skinningRows(frameAt(framesOf(replies[k]!, name), BENT, name), name), 'arm', input.vertices), `the arm ${name}`);
    });
  }, TIMEOUT);
});

interface Posable { id: string; glb: Buffer }
const POSABLE: Posable[] = [{ id: 'arm', glb: mesh }, { id: 'finger', glb: liftingGlb() }];
const bandedDoc = ({ id }: Posable, sha: string, extra: JsonObject): JsonObject =>
  playingDoc({ title: `${id}-proxy-289`, assets: { [id]: sha }, clip: { asset: id, animation: 'bend' }, stage: stageAt(NEAR_M), cast: { [id]: { asset: id, node: { scene: 0 }, at: [id === 'arm' ? -0.5 : 0, 0, 0], extra } } });

function stringsIn(value: JsonValue | undefined): string[] {
  if (typeof value === 'string') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(stringsIn) : [];
}
const refusesLod = (reply: JsonObject, id: string): boolean => reply['frames'] === undefined && reply['outcome'] !== 'presented' && stringsIn(reply).some((s) => s.startsWith(`items/${id}/lod`));

function admittedProxies(out: string, planted?: 'admits_posed_proxy'): string[] {
  return POSABLE.flatMap((p) => {
    const file = writeAsset(out, p.glb);
    const view = (name: string, extra: JsonObject): JsonObject => ({ ...view3dCall({ doc: writeJson(out, `${p.id}-${name}`, bandedDoc(p, file.sha, extra)), assets: { [file.sha]: file.path } }), from: 0, frames: BENT + 1, capture: [0, BENT], targets: ['final'] });
    const [banded, bare] = runGpu(gpu(), out, [view('proxy', PROXY), view('bare', {})], planted);
    if (refusesLod(banded!, p.id)) return [];
    if (banded!['frames'] === undefined) return [`items/${p.id}: refused without naming items/${p.id}/lod: ${shown(banded!)}`];
    const hashes = (reply: JsonObject): JsonValue[] => { const frames = framesOf(reply, p.id); return [0, BENT].map((n) => frameAt(frames, n, p.id)['pixel_hash']!); };
    const [straight, bent] = hashes(banded!);
    const [bareStraight, bareBent] = hashes(bare!);
    expect(bareStraight, `${p.id} with no band draws another frame once it has bent`).not.toBe(bareBent);
    return [`items/${p.id}/lod: the proxy band is admitted, and the drawn proxy ${straight === bent ? 'doesn\'t bend: its frames straight and bent are the same' : 'changes as the item bends'}`];
  });
}

describe(`${AC[4]} no proxy band on an item that bends`, () => {
  it(`${AC[4]} view3d and deep show each refuse a proxy band on a skinned arm and on a morphed finger at items/<id>/lod, and take both items without it`, () => {
    requireMetal();
    const out = dir();
    none(admittedProxies(out), 'view3d on the two proxy bands');
    const evidence = dir();
    const calls = POSABLE.flatMap((p, k) => {
      const sha = putEvidence(evidence, p.glb);
      return [PROXY, {}].map((extra, j): JsonObject => ({ call: 'deep_show', session: 'sess-alpha', doc: docId(2 * k + j + 1), document: agentDoc(bandedDoc(p, sha, extra)), include: ['issues'] }));
    });
    const replies = runShow(show(), scenarioOf(evidence, {}, {}, calls));
    POSABLE.forEach(({ id }, k) => {
      const [banded, bare] = [replies[2 * k]!, replies[2 * k + 1]!];
      expect(refusesLod(banded, id), `deep show refuses ${id}'s proxy band at items/${id}/lod: ${shown(banded)}`).toBe(true);
      expect(bare['outcome'], `deep show takes ${id} without the band: ${shown(bare)}`).toBe('presented');
    });
  }, TIMEOUT);

  it(`${AC[4]} the planted check that admits the band draws a static proxy that doesn't bend, and fails naming each item`, () => {
    requireMetal();
    const problems = admittedProxies(dir(), 'admits_posed_proxy');
    failsNaming(problems, POSABLE.map(({ id }) => `items/${id}/lod: the proxy band is admitted, and the drawn proxy doesn't bend`), '--planted admits_posed_proxy');
  }, TIMEOUT);
});
