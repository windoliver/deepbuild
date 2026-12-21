import { afterAll, describe, expect, it } from 'vitest';
import { walker } from '../../526/gpu/walker.ts';
import { putEvidence } from '../../1938/helpers.ts';
import { CAMERA, exportReplies, receiptOf, sceneOf } from '../../434/export/helpers.ts';
import {
  AC, LICENSE, TIMEOUT, accessorRows, askLane, brief, deepShow, fileFor, freeImport, importFixture, importReading, isObject, laneOf, nodesOf, outputsFor,
  parseGltf, readWritten, removeTemps, runnerNamedOrBlocked, shippedProfiles, tempDir, writesGltf, type JsonObject, type JsonValue, type Written,
} from './helpers.ts';

const LOOP_DEG = 0.5;
const bare = (name: JsonValue | undefined): string => String(name ?? '').split('#').at(-1)!;
afterAll(removeTemps);

interface Keys { times: number[][]; values: number[][] }
function walkOf(w: Written): Map<string, Keys> {
  const anim = (Array.isArray(w.json['animations']) ? w.json['animations'] : []).filter(isObject).find((a) => String(a['name'] ?? '').startsWith('walk'));
  const out = new Map<string, Keys>();
  if (!anim) return out;
  const samplers = Array.isArray(anim['samplers']) ? anim['samplers'].filter(isObject) : [];
  const nodes = nodesOf(w);
  for (const c of Array.isArray(anim['channels']) ? anim['channels'].filter(isObject) : []) {
    const target = isObject(c['target']) ? c['target'] : {};
    const s = samplers[Number(c['sampler'])] ?? {};
    out.set(`${bare(nodes[Number(target['node'])]?.['name'])}/${String(target['path'])}`, { times: accessorRows(w, Number(s['input'])), values: accessorRows(w, Number(s['output'])) });
  }
  return out;
}
function skinOf(w: Written): { joints: string[]; inverse: number[][] } {
  const skin = (Array.isArray(w.json['skins']) ? w.json['skins'] : []).filter(isObject)[0] ?? {};
  const nodes = nodesOf(w);
  return {
    joints: (Array.isArray(skin['joints']) ? skin['joints'] : []).map((j) => bare(nodes[Number(j)]?.['name'])),
    inverse: typeof skin['inverseBindMatrices'] === 'number' ? accessorRows(w, skin['inverseBindMatrices']) : [],
  };
}
const near = (a: number[][], b: number[][]): boolean => a.length === b.length && a.every((row, i) => row.length === b[i]!.length && row.every((v, k) => Math.abs(v - b[i]![k]!) <= 1e-7));

const flatMatrix = (m: JsonValue): number[] => (Array.isArray(m) ? (m as unknown[]).flat(2).map(Number) : []);
function turnDegrees(a: number[], b: number[]): number {
  const axis = (m: number[], c: number): number[] => {
    const v = [m[4 * c]!, m[4 * c + 1]!, m[4 * c + 2]!];
    const l = Math.hypot(...v);
    return v.map((x) => x / l);
  };
  let trace = 0;
  for (let c = 0; c < 3; c++) trace += axis(a, c).reduce((s, x, k) => s + x * axis(b, c)[k]!, 0);
  return (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
}

describe(`${AC[6]} a rigged generated character keeps its skin and clips through the export and imports as a looping walk`, () => {
  it(`${AC[6]} the generated walker exports for each shipped profile with its skin and walk untouched; each free headless import finds the walk's last frame equal to its first within ${LOOP_DEG}° and makes a skeleton, and the walk imports as a loop`, () => {
    runnerNamedOrBlocked('#436.83ac3ec4');
    const bin = deepShow();
    const profiles = shippedProfiles(bin).filter(writesGltf);
    const character = walker({ vertices: 448 });
    const evidence = tempDir();
    const sha = putEvidence(evidence, character.glb);
    const doc = sceneOf('walker-436', {
      cam: CAMERA,
      walker: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
    }, { assets: { rig: { sha256: sha, kind: 'mesh', license: LICENSE } }, clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } } } });
    const dir = tempDir();
    const gltf: JsonObject = { keep: { ids: 'extras' }, skin: { from: 'rig' }, clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' }, loop: true } }, outputs: outputsFor(dir, profiles) };
    const [reply] = exportReplies(bin, evidence, doc, [{ out: `${dir}/walker.glb`, gltf }]);
    receiptOf(reply!, 'the walker exported for every shipped profile');
    const source = parseGltf(character.glb, dir, 'the generated walker');
    const sourceSkin = skinOf(source);
    const sourceWalk = walkOf(source);
    for (const p of profiles) {
      const file = readWritten(fileFor(dir, p), `the walker's file for ${p.name}`);
      const skin = skinOf(file);
      expect(skin.joints, `${p.name}'s file keeps the walker's joints in order`).toEqual(sourceSkin.joints);
      expect(near(skin.inverse, sourceSkin.inverse), `${p.name}'s file keeps the walker's inverse bind matrices`).toBe(true);
      const walk = walkOf(file);
      expect([...walk.keys()].sort(), `${p.name}'s file keeps every channel of the walk`).toEqual([...sourceWalk.keys()].sort());
      for (const [channel, keys] of sourceWalk) {
        const got = walk.get(channel)!;
        expect(near(got.times, keys.times) && near(got.values, keys.values), `${p.name}'s walk keeps ${channel}'s keys as delivered`).toBe(true);
      }
    }
    const free = profiles.filter(freeImport);
    expect(free.length, 'some shipped profile imports free and headless').toBeGreaterThan(0);
    const fixtures = free.map((p) => importFixture(`436/walker/${p.name}`, fileFor(dir, p), p.name));
    const replies = askLane(laneOf(fixtures), fixtures.map((f) => String(f['name'])));
    const looping: string[] = [];
    free.forEach((p, i) => {
      const reading = importReading(replies[i]!, `${p.name}'s headless import of the walker`);
      const skins = (Array.isArray(reading['skins']) ? reading['skins'] : []).filter(isObject);
      expect(skins.some((s) => Array.isArray(s['joints']) && s['joints'].length === sourceSkin.joints.length), `${p.name}'s import makes a skeleton of the walker's ${sourceSkin.joints.length} joints: ${brief(reading['skins'] as JsonValue, 600)}`).toBe(true);
      const clip = (Array.isArray(reading['clips']) ? reading['clips'] : []).filter(isObject).find((c) => String(c['name'] ?? '').startsWith('walk'));
      expect(clip, `${p.name}'s import holds the walk: ${brief(reading['clips'] as JsonValue, 600)}`).toBeDefined();
      const worlds = isObject(clip!['worlds']) ? clip!['worlds'] : {};
      expect(Object.keys(worlds).length, `${p.name}'s import reads the walk's joints`).toBeGreaterThan(0);
      for (const [joint, frames] of Object.entries(worlds)) {
        const list = Array.isArray(frames) ? frames.map(flatMatrix) : [];
        const turn = turnDegrees(list[0] ?? [], list.at(-1) ?? []);
        expect(turn, `${p.name}'s walk: joint ${joint}'s last frame is within ${LOOP_DEG}° of its first`).toBeLessThanOrEqual(LOOP_DEG);
      }
      if (clip!['loop'] === true) looping.push(p.name);
      if (p.value['clips'] === 'loop_suffix') expect(clip!['loop'], `${p.name} reads loops from a name suffix, so its import makes the walk a loop`).toBe(true);
    });
    expect(looping, 'a free headless import makes the walk a loop').not.toEqual([]);
  }, TIMEOUT);
});
