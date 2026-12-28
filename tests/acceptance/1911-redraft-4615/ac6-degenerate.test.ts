import { describe, expect, test } from 'vitest';
import {
  AC, CHECK, TOOL, failure, finBoxGlb, keptNothing, measure, namesNumber, plant, plantWrites, proof, readUnwrapped, runJob, show, unwrapDone,
  unwrapParams, withWorld, writeInput, type Line,
} from './helpers.ts';

const PARAMS = unwrapParams(64, 512);
const CARRIED = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'];

describe(AC[6], () => {
  test('AC6 #1911.9d566ffb the right unwrap of a mesh with 10 zero-area faces and a non-manifold edge keeps all 25 faces in order across both primitives, lists the 10 as excluded at uv1 (0, 0), and every output vertex carries its source vertex\'s position, normal, uv0, joints and weights bit for bit', async () => {
    await withWorld(async (w) => {
      const fixture = finBoxGlb();
      const input = readUnwrapped(fixture.glb);
      const done = await unwrapDone(w, TOOL, PARAMS, writeInput(w, 'fin-box', fixture.glb));
      const u = done.unwrapped;
      expect(fixture.zeroArea.length).toBe(10);
      expect(u.items.map((i) => i.id)).toEqual(['fin-box']);
      expect(u.prims[0]!.map((p) => [p.mode, p.material])).toEqual([[4, undefined], [4, undefined]]);
      expect(u.faces.length).toBe(fixture.faces);
      const sourceOf = (prim: number, v: number): number => {
        const s = u.prims[0]![prim]!.attributes._SOURCE;
        if (!s || s.componentType !== 5126 || s.type !== 'SCALAR') throw Error(`primitive ${prim}'s _SOURCE isn't FLOAT SCALAR: ${show(s && { componentType: s.componentType, type: s.type })}`);
        return s.numbers(v)[0]!;
      };
      u.faces.forEach((f, k) => {
        const given = input.faces[k]!;
        expect([f.local, f.prim], `output face ${k}`).toEqual([k, given.prim]);
        expect(f.corners.map((c) => sourceOf(f.prim, c)), `output face ${k}'s corners' sources`).toEqual(given.corners);
      });
      const m = measure(u, 64, 512);
      expect(m.excluded).toEqual(fixture.zeroArea);
      for (const k of fixture.zeroArea) expect(m.uvOf(k).map((c) => c.map((x) => x + 0)), `excluded face ${k}'s uv1`).toEqual([[0, 0], [0, 0], [0, 0]]);
      const listed = ((done.receipt.excluded ?? []) as unknown[]).map((e) => (typeof e === 'number' ? e : Number((e as Line)?.face)));
      expect([...listed].sort((a, b) => a - b)).toEqual(fixture.zeroArea);
      const mismatched: string[] = [];
      u.prims[0]!.forEach((p, prim) => {
        const from = input.prims[0]![prim]!;
        for (const name of CARRIED) {
          const a = p.attributes[name];
          const b = from.attributes[name]!;
          if (!a || a.type !== b.type || a.componentType !== b.componentType || a.normalized !== b.normalized) { mismatched.push(`primitive ${prim}'s ${name} is ${show(a && [a.type, a.componentType, a.normalized])}, the input's ${show([b.type, b.componentType, b.normalized])}`); continue; }
          for (let v = 0; v < a.count; v++) {
            const s = sourceOf(prim, v);
            if (!Number.isInteger(s) || s < 0 || s >= b.count) { mismatched.push(`primitive ${prim}'s vertex ${v} has _SOURCE ${s}`); continue; }
            if (!a.element(v).equals(b.element(s))) mismatched.push(`primitive ${prim}'s vertex ${v}'s ${name} ${a.element(v).toString('hex')} isn't its source ${s}'s ${b.element(s).toString('hex')}`);
          }
        }
      });
      expect(mismatched.slice(0, 20)).toEqual([]);
      proof('ac6-degenerate.json', { outputs: done.run.outputs, receipt: done.receipt, excluded: m.excluded, vertices: u.prims[0]!.map((p) => p.attributes.POSITION?.count) });
    });
  });

  test('AC6 #1911.9d566ffb the planted drops-degenerate unwrap fails unwrap.charts on the face count, naming the input\'s 25 faces and the count it wrote, and stores nothing', async () => {
    await withWorld(async (w) => {
      const tool = await plant(w, 'drops-degenerate');
      const fixture = finBoxGlb();
      const wrote = plantWrites(w, tool, PARAMS, fixture.glb);
      const count = wrote.unwrapped.faces.length;
      expect(count, 'the planted output keeps every face').toBeLessThan(fixture.faces);
      const ran = await runJob(w, tool, PARAMS, writeInput(w, 'fin-box', fixture.glb));
      const { check, reason } = failure(ran);
      expect(check).toBe(CHECK);
      expect(namesNumber(reason, fixture.faces) && namesNumber(reason, count), `faces in ${fixture.faces}, written ${count}; reason ${reason}`).toBe(true);
      expect(await keptNothing(w, ran)).toEqual([]);
      proof('ac6-drops-degenerate.json', { reason, faces_in: fixture.faces, faces_written: count });
    });
  });
});
