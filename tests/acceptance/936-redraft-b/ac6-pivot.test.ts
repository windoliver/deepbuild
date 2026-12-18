import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FULL, buildInto, claimId, claimOf, docId, passFailures, presented, raised, reqId, rowOf, run, scenarioOf, scene, show as showDoc, verdict, type JsonObject, type Row,
} from '../405/helpers.ts';
import { BRACKET, DOOR, bracket, door } from './fixtures.ts';
import {
  AC, TIMEOUT, assetOf, brief, finding, input, meshNodesUnder, namesNear, reading, runGame, show, stored, tempDir, withWorld, type Recipe,
} from './helpers.ts';

const DOOR_RECIPE: Recipe = { class: 'prop', prompt: 'a plain painted interior door', height: DOOR.height, budget: 'small_prop', pivot: 'hinge' };
const CENTRE_OFFSET = Math.hypot(DOOR.width / 2 + DOOR.bulge, DOOR.thickness / 2 + DOOR.bulge);
const SWING = 'swing';
const DOC = docId(936);
const SWEEP_CHECK: JsonObject = { kind: 'geometry.audit', scope: 'scene', sweeps: { [SWING]: 5 }, support: { floating: ['floor', 'door'] } };

const box = (size: [number, number, number], pos: [number, number, number]): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });
function doorInFrame(sha: string, node: number): JsonObject {
  return scene('A door swung in its frame', {
    floor: box([3, 0.1, 3], [0.45, -0.05, 0]),
    'jamb-hinge': box([0.06, 2.1, 0.1], [-0.09, 1.05, -0.02]),
    'jamb-latch': box([0.06, 2.1, 0.1], [0.96, 1.05, -0.02]),
    header: box([1.11, 0.06, 0.1], [0.435, 2.13, -0.02]),
    door: { kind: 'mesh.asset@1', params: { sha256: sha, node }, at: { pos: [0, 0.01, 0], rot: [0, 0, 0] } },
  }, {
    controls: { [SWING]: { kind: 'slider', class: 'document', label: 'Swing', role: 'slider', range: [-90, 90], default: 0 } },
    drivers: { hinge: { target: 'items/door/at/rot/1', expr: 'a', vars: { a: `controls/${SWING}/value` } } },
  }, ['scene3d', 'motion', 'input']);
}
function sweep(bin: string, asset: Buffer, sha: string, node: number): Row {
  const evidence = tempDir();
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), asset);
  const [shown, v] = run(bin, scenarioOf(evidence, [DOC], { [claimId(1)]: claimOf(DOC, reqId(1), SWEEP_CHECK) }, [showDoc(DOC, doorInFrame(sha, node)), verdict(claimId(1))]));
  presented(shown!, 'the door in its frame');
  return rowOf(v!, reqId(1), 'the door in its frame');
}

describe(`${AC[6]} a prop's pivot role: a hinge door with its origin at its centre fails pivot, one with its origin on the hinge axis passes and sweeps ±90° clear of its frame, and a 0.13 m kit_part bracket fails`, () => {
  it(`${AC[6]} a door declared pivot: hinge with its origin at its centre fails pivot, naming the role and the 0.45 m offset`, async () => {
    await withWorld(async (w) => {
      const r = await runGame(w, DOOR_RECIPE, [input(w, 'mesh', door('centre').mesh)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      expect(Math.abs(reading(r.receipt, 'pivot_offset_m') - CENTRE_OFFSET), `pivot_offset_m: ${show(r.receipt)}`).toBeLessThanOrEqual(0.01);
      const f = finding(r.reason, 'pivot');
      expect(f, `the reason has a pivot finding: ${r.reason}`).not.toBe('');
      expect(f.includes('hinge'), `it names the role: ${f}`).toBe(true);
      expect(namesNear(f, CENTRE_OFFSET, 0.01), `it names the offset ${CENTRE_OFFSET.toFixed(3)} m: ${f}`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[6]} a 0.13 m kit_part bracket fails kit_part, naming the extent that is no multiple of 0.05 m`, async () => {
    await withWorld(async (w) => {
      const r = await runGame(w, { class: 'prop', prompt: 'a steel shelf bracket', height: BRACKET.y, budget: 'kit_part' }, [input(w, 'mesh', bracket().mesh)]);
      expect({ status: r.status, check: r.value.check }, brief(r)).toEqual({ status: 'failed', check: 'asset.game' });
      const f = finding(r.reason, 'kit_part');
      expect(f, `the reason has a kit_part finding: ${r.reason}`).not.toBe('');
      expect(namesNear(f, BRACKET.x, 0.001), `it names the 0.13 m extent: ${f}`).toBe(true);
    });
  }, TIMEOUT);

  it(`${AC[6]} a door with its origin on the hinge axis passes pivot within 2 mm, and hinged at that origin a ±90° sweep passes the geometry audit against its frame, where the centre-origin door hinged the same way fails`, async () => {
    const sets = await withWorld(async (w) => {
      const hinge = await runGame(w, DOOR_RECIPE, [input(w, 'mesh', door('hinge').mesh)]);
      expect(hinge.status, brief(hinge)).toBe('done');
      expect(reading(hinge.receipt, 'pivot_offset_m'), `pivot_offset_m: ${show(hinge.receipt)}`).toBeLessThanOrEqual(0.002);
      const centre = await runGame(w, { ...DOOR_RECIPE, pivot: 'floor' }, [input(w, 'mesh', door('centre').mesh)]);
      expect(centre.status, brief(centre)).toBe('done');
      return [hinge, centre].map((r) => ({ sha: r.outputs.asset!, bytes: stored(w, r.outputs.asset!), node: meshNodesUnder(assetOf(w, r), 0)[0]! }));
    });
    const built = buildInto(FULL, tempDir());
    expect(built.error, 'deep-show builds').toBe('');
    const [hinged, centred] = sets.map((s) => sweep(built.bin, s.bytes, s.sha, s.node));
    expect(passFailures(hinged!, 'the hinge-origin door swept ±90°'), 'the hinge-origin door sweeps clear of its frame').toEqual([]);
    expect(centred!.result, `the centre-origin door swept ±90°: ${JSON.stringify(centred!.raw).slice(0, 1500)}`).toBe('FAIL');
    expect(raised(centred!).filter((i) => i.code === 'geometry.overlap' && i.ids.includes('door')).length, `an overlap naming the door: ${JSON.stringify(centred!.raw).slice(0, 1500)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
