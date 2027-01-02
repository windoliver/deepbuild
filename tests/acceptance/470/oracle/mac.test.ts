import { join } from 'node:path';
import { describe, it } from 'vitest';
import { AC, surfaceFailures } from './judge.ts';
import { done, hub, ok, OCCT, onMac, proof, TIMEOUT, TOOLS, USD_BREPS } from './world.ts';

const SEAMS = ['box', 'plate_with_hole', 'cylinder', 'cylinder_u_seam', 'sphere', 'sphere_u_seam', 'torus', 'torus_u_seam', 'torus_v_seam'];
const SERVO_QUESTION = 'BLOCKED: criterion 1 names no servo: which MIT-licensed STEP servo (its URL, SHA-256 and license file) does the job fetch by hash on first use, and through what surface does a test get that file? This is not a pass';

describe(`${AC[1]} An MIT-licensed STEP servo tessellates through Open CASCADE on macOS with error 0.001 within its target and volume bound, a named part a body`, () => {
  it(`${AC[1]} the servo through ${OCCT} on macOS: every body's measured error within its target, its mesh volume within exact.accuracy × exact.volume plus error.measured × exact.area, one named part a body`, async () => {
    ok(onMac(), 'this runs on the reference Mac');
    ok(SERVO_QUESTION, 'the servo is named');
  }, TIMEOUT);
});

describe(`${AC[2]} usd-brep's .brep fixtures tessellate within the error and the volume bound with each tool on macOS`, () => {
  for (const tool of TOOLS) {
    it(`${AC[2]} through ${tool} on macOS, every fixture's vertices lie on its exact surface, its centroids and edge midpoints within error 0.001 of the bounds diagonal, and each solid's mesh volume within the bound`, async () => {
      ok(onMac(), 'this runs on the reference Mac');
      const w = await hub();
      const failures: string[] = [];
      for (const f of SEAMS) {
        const r = await done(w, tool, join(USD_BREPS, `${f}.brep`), { from: 'brep', error: 0.001 });
        proof(`mac-ac2-${tool}-${f}.json`, r.report);
        failures.push(...surfaceFailures(f, r.mesh, r.report));
      }
      ok(failures, `usd-brep's fixtures through ${tool} on macOS hold BRepMesh_IncrementalMesh_Test's rule and the volume bound`);
    }, TIMEOUT);
  }
});
