import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FULL, claimId, claimOf, docId, none, passFailures, presented, raised, reqId, rowOf, run, scenarioOf, scene, show as showCall, useBuilds, useFolders, verdict,
  type JsonObject, type Row,
} from '../405/helpers.ts';
import { BRACKET, DOOR, bracket, door, glbOf } from './gltf.ts';
import { AC, TIMEOUT, brief, fileOf, findingOf, namesNear, passed, proof, runGame, sha256, show, stored, withWorld, type Recipe } from './helpers.ts';

const bin = useBuilds([FULL]);
const folder = useFolders();

const DOOR_RECIPE: Recipe = { class: 'prop', prompt: 'a plank door', height: DOOR.height, budget: 'small_prop', pivot: 'hinge' };
const KIT: Recipe = { class: 'prop', prompt: 'a wall bracket', height: BRACKET[1], budget: 'kit_part' };
const SWING = 'swing';
const box = (size: [number, number, number], pos: [number, number, number]): JsonObject => ({ kind: 'mark.box@1', params: { size }, at: { pos } });

function doorInFrame(sha: string): JsonObject {
  return scene('A door hinged in its frame', {
    floor: box([3, 0.1, 3], [0.45, -0.052, 0.02]),
    'jamb-l': box([0.1, 2.052, 0.2], [-0.1, 1.024, 0.02]),
    'jamb-r': box([0.1, 2.052, 0.2], [1.0, 1.024, 0.02]),
    header: box([1.3, 0.1, 0.2], [0.45, 2.1, 0.02]),
    door: { kind: 'mesh.asset@1', params: { sha256: sha, node: 0 }, at: { pos: [0, 0, 0], rot: [0, 0, 0] } },
  }, {
    controls: { [SWING]: { kind: 'slider', class: 'document', label: 'Swing', role: 'slider', range: [-90, 90], default: 0 } },
    drivers: { hinge: { target: 'items/door/at/rot/1', expr: 's', vars: { s: `controls/${SWING}/value` } } },
  }, ['scene3d', 'motion', 'input']);
}
const SWEEP_CHECK: JsonObject = { kind: 'geometry.audit', scope: 'scene', sweeps: { [SWING]: 5 }, support: { floating: ['floor', 'door'] } };

function sweptRow(asset: Buffer, n: number): Row {
  const evidence = folder();
  const sha = sha256(asset);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), asset);
  const doc = docId(n);
  const [shown, v] = run(bin(FULL), scenarioOf(evidence, [doc], { [claimId(n)]: claimOf(doc, reqId(n), SWEEP_CHECK) }, [showCall(doc, doorInFrame(sha)), verdict(claimId(n))]));
  presented(shown!, 'the door in its frame');
  return rowOf(v!, reqId(n), 'the door swept ±90°');
}

describe(`${AC[6]} a prop's pivot is judged at its origin: a hinge door with its origin at its centre fails naming the role and the offset, the door hinged within 2 mm sweeps ±90° clear of its frame, and a 0.13 m kit_part bracket fails naming the extent`, () => {
  it(`${AC[6]} the centre-origin door fails pivot naming hinge and its 0.45 m offset; the door with its origin on the hinge axis passes, and its set's asset swept ±90° about that origin passes the geometry audit against its frame, where the centre-origin door hinged the same way fails it`, async () => {
    const { centred, hinged, asset } = await withWorld(async (w) => {
      const centred = await runGame(w, DOOR_RECIPE, [{ name: 'mesh', path: fileOf(w, 'mesh', door('centre')).path }]);
      const hinged = await runGame(w, DOOR_RECIPE, [{ name: 'mesh', path: fileOf(w, 'mesh', door('hinge')).path }]);
      return { centred, hinged, asset: hinged.status === 'done' ? stored(w, hinged.outputs.asset ?? '') : undefined };
    });
    proof('ac6-door.json', { centred: centred.value, hinged: hinged.value });
    const finding = findingOf(centred, 'pivot');
    expect(finding, `the finding names the role: ${brief(centred)}`).toMatch(/\bhinge\b/);
    expect(namesNear(finding, DOOR.width / 2, 0.01), `the finding names the origin's 0.45 m offset from the hinge edge: ${finding}`).toBe(true);
    passed(hinged);
    const swept = sweptRow(asset!, 1);
    none(passFailures(swept, 'the hinged door swept ±90° in its frame'), 'the sweep passes the geometry audit');
    const wrong = sweptRow(glbOf(door('centre')), 2);
    proof('ac6-sweeps.json', { hinged: swept.raw, centred: wrong.raw });
    expect(wrong.result, `the centre-origin door hinged at its origin fails the audit: ${show(wrong.raw)}`).toBe('FAIL');
    expect(raised(wrong).some((i) => i.ids.includes('door')), `an issue names the door: ${show(wrong.raw)}`).toBe(true);
  }, TIMEOUT);

  it(`${AC[6]} a 0.13 m kit_part bracket fails kit_part, naming the extent that isn't a multiple of 0.05 m`, async () => {
    await withWorld(async (w) => {
      const g = await runGame(w, KIT, [{ name: 'mesh', path: fileOf(w, 'mesh', bracket()).path }]);
      proof('ac6-bracket.json', g.value);
      const finding = findingOf(g, 'kit_part');
      expect(namesNear(finding, BRACKET[0], 0.0005), `the finding names the 0.13 m extent: ${finding}`).toBe(true);
    });
  }, TIMEOUT);
});
