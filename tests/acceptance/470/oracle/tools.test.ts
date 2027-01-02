import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assemblyStep, BOLT, BOLT_PLACES, BRACKET, BRACKET_PLACE, matrixOf } from './assembly.ts';
import { AC, agreementFailures, closedFormFailures, failedFaceFailures, flattenFailures, keepFailures, placedBoxFailures, surfaceFailures, type ToolRun } from './judge.ts';
import { done, hub, ok, OCCT, OCCT_DATA, proof, storedMeshes, tessellate, TIMEOUT, TOOLS, USD, USD_BREPS } from './world.ts';

const SEAMS = ['box', 'plate_with_hole', 'cylinder', 'cylinder_u_seam', 'sphere', 'sphere_u_seam', 'torus', 'torus_u_seam', 'torus_v_seam'];
const brep = (name: string): string => join(USD_BREPS, `${name}.brep`);
const PARAMS = { from: 'brep', error: 0.001 };

describe(`${AC[2]} usd-brep's .brep fixtures tessellate within the error and the volume bound with each tool, on ${process.platform}`, () => {
  for (const tool of TOOLS) {
    it(`${AC[2]} through ${tool} on ${process.platform}, every fixture's vertices lie on its exact surface, its centroids and edge midpoints within error 0.001 of the bounds diagonal, and each solid's mesh volume within the bound`, async () => {
      const w = await hub();
      const failures: string[] = [];
      for (const f of SEAMS) {
        const r = await done(w, tool, brep(f), PARAMS);
        proof(`ac2-${tool}-${f}.json`, r.report);
        failures.push(...surfaceFailures(f, r.mesh, r.report));
      }
      ok(failures, `usd-brep's fixtures through ${tool} hold BRepMesh_IncrementalMesh_Test's rule and the volume bound`);
    }, TIMEOUT);
  }
});

describe(`${AC[3]} A B-rep with one face the tool can't tessellate fails the job naming the body and the face, with no mesh written`, () => {
  for (const tool of TOOLS) {
    it(`${AC[3]} usd-brep's box with its top face's plane moved 96 mm off its edges fails through ${tool}, naming the body and a face, and the evidence store holds no mesh`, async () => {
      const w = await hub();
      const text = readFileSync(brep('box'), 'utf8');
      const top = '1 0 0 4 0 0 1 1 0 -0 -0 1 0 ';
      expect(text.split('\n').filter((l) => l === top), 'the box has one top plane to move').toHaveLength(1);
      const file = join(w.tmp, `box-bad-face-${tool.replace(/\W/g, '-')}.brep`);
      writeFileSync(file, text.split('\n').map((l) => (l === top ? '1 0 0 100 0 0 1 1 0 -0 -0 1 0 ' : l)).join('\n'));
      const before = storedMeshes(w);
      const o = await tessellate(w, tool, file, PARAMS);
      proof(`ac3-${tool}.json`, o.value);
      if (o.value.status === 'BLOCKED') throw Error(`BLOCKED: ${tool} didn't run: ${o.text.slice(0, 600)}`);
      ok(failedFaceFailures(o.value, before, storedMeshes(w)), `the job through ${tool} fails naming the body and the face, with no mesh written: ${o.text.slice(0, 1200)}`);
    }, TIMEOUT);
  }
});

describe(`${AC[7]} usd-brep's plate with a hole reports exact.area and exact.volume within exact.accuracy of its dimensions, through each tool`, () => {
  for (const tool of TOOLS) {
    it(`${AC[7]} through ${tool}, the 6 × 4 mm plate with a hole of radius 1 mm reports exact.area (24 − π) mm² and exact.volume 0 within exact.accuracy, at 1e-6 or finer`, async () => {
      const w = await hub();
      const r = await done(w, tool, brep('plate_with_hole'), PARAMS);
      proof(`ac7-${tool}.json`, r.report);
      const parts = (r.report.parts ?? []) as { [k: string]: any }[];
      expect(parts, 'the plate is one part').toHaveLength(1);
      ok(closedFormFailures('plate_with_hole', parts[0]!), `the plate's exact measures through ${tool} match its closed form`);
    }, TIMEOUT);
  }
});

const SAMPLES = [
  ...['box', 'cylinder', 'sphere', 'torus', 'cone', 'plate_with_hole'].map((f) => ({ file: brep(f), from: 'brep' })),
  ...['wedge_ok', 'Room', 'wing', 'mal_ecrou', 'solid'].map((f) => ({ file: join(OCCT_DATA, 'occ', `${f}.brep`), from: 'brep' })),
  { file: join(OCCT_DATA, 'step', 'screw.step'), from: 'step' },
];

describe(`${AC[8]} The two tools agree on usd-brep's fixtures and Open CASCADE's sample shapes`, () => {
  it(`${AC[8]} on ${SAMPLES.length} files, ${OCCT} and ${USD} give exact.volume and exact.area within the larger accuracy, and mesh volumes within the two jobs' volume bounds`, async () => {
    const w = await hub();
    const failures: string[] = [];
    for (const s of SAMPLES) {
      const runs: ToolRun[] = [];
      for (const tool of TOOLS) {
        const r = await done(w, tool, s.file, { from: s.from, error: 0.001 });
        runs.push({ tool, mesh: r.mesh, report: r.report });
      }
      proof(`ac8-${s.file.split('/').pop()}.json`, runs.map((r) => ({ tool: r.tool, report: r.report })));
      failures.push(...agreementFailures(s.file.split('/').pop()!, runs[0]!, runs[1]!));
    }
    ok(failures, 'the two tools agree');
  }, TIMEOUT);
});

describe(`${AC[9]} A STEP assembly of a bracket and four identical bolts keeps five placed part nodes, or flattens to one node with five parts`, () => {
  const places = BOLT_PLACES.map(matrixOf);
  const occurrences = [{ part: 'bracket' as const, place: matrixOf(BRACKET_PLACE) }, ...places.map((place) => ({ part: 'bolt' as const, place }))];
  for (const tool of TOOLS) {
    it(`${AC[9]} through ${tool}, assembly keep gives five part nodes at the file's placements within 1e-9 m, the four bolts sharing one mesh`, async () => {
      const w = await hub();
      const file = join(w.tmp, `bracket-bolts-${tool.replace(/\W/g, '-')}.stp`);
      writeFileSync(file, assemblyStep());
      const r = await done(w, tool, file, { from: 'step', assembly: 'keep' });
      proof(`ac9-keep-${tool}.json`, { report: r.report, nodes: r.mesh.placed.map((p) => ({ name: p.name, mesh: p.mesh, world: p.world })) });
      ok([
        ...keepFailures(r.mesh, occurrences),
        ...placedBoxFailures(r.mesh, /bolt/i, BOLT.min, BOLT.max, places),
        ...placedBoxFailures(r.mesh, /bracket/i, BRACKET.min, BRACKET.max, [matrixOf(BRACKET_PLACE)]),
      ], 'assembly keep keeps the file\'s structure and placements');
      const d = await done(w, tool, file, { from: 'step' });
      ok(keepFailures(d.mesh, occurrences), 'keep is the default');
    }, TIMEOUT);

    it(`${AC[9]} through ${tool}, assembly flatten gives one node with five named parts`, async () => {
      const w = await hub();
      const file = join(w.tmp, `bracket-bolts-flat-${tool.replace(/\W/g, '-')}.stp`);
      writeFileSync(file, assemblyStep());
      const r = await done(w, tool, file, { from: 'step', assembly: 'flatten' });
      proof(`ac9-flatten-${tool}.json`, r.report);
      ok(flattenFailures(r.mesh, r.report), 'assembly flatten gives one node with five named parts');
    }, TIMEOUT);
  }
});
