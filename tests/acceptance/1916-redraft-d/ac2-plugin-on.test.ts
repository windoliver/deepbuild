import { describe, expect, it } from 'vitest';
import { AC2, CONVERT_TOOL, IMPORTER, MISCOUNTING_IMPORTER, TIMEOUT, deepJob, openWorld, sha256, show, stored } from './helpers.ts';

describe(`${AC2} with the asset-tools plug-in on, a converted .glb's outside imports run headless and are parsed`, () => {
  it(`${AC2} an STL converted to .glb on the runner is imported headless on the runner by import.headless, whose asset.import parses the importer's report: true counts pass, a triangle count one short fails naming triangles`, async () => {
    const w = await openWorld();
    const listed = await deepJob(w, { op: 'list' });
    const kinds = (Array.isArray(listed.kinds) ? listed.kinds : []) as { kind: string; plugin?: string; tools?: { tool?: string }[] }[];
    const importKind = kinds.find((k) => k.kind === 'import.headless');
    expect(importKind?.plugin, `deep_job lists import.headless from deepbuild/asset-tools: ${show(listed)}`).toBe('deepbuild/asset-tools');
    expect((importKind?.tools ?? []).map((t) => t.tool).sort(), `the stand-in runner's importers joined import.headless: ${show(importKind)}`).toEqual([MISCOUNTING_IMPORTER, IMPORTER].sort());

    const converted = await deepJob(w, { op: 'run', kind: 'convert', tool: CONVERT_TOOL, params: JSON.stringify({ from: 'stl', to: 'glb' }), inputs: [{ name: 'file', sha256: w.stl }] });
    expect(converted.status, `convert runs the STL on the runner to a .glb: ${show(converted)}`).toBe('done');
    const glbSha = converted.outputs?.mesh?.sha256 as string;
    const glb = stored(w, glbSha);
    expect(glb?.readUInt32LE(0), 'the mesh output in the evidence store is a binary glTF').toBe(0x46546c67);

    const before = w.runner.calls.length;
    const imported = await deepJob(w, { op: 'run', kind: 'import.headless', tool: IMPORTER, params: '{}', inputs: [{ name: 'file', sha256: glbSha }] });
    expect(imported.status, `the importer's report of 1 mesh and 2 triangles, as the .glb holds, passes asset.import: ${show(imported)}`).toBe('done');
    expect(w.runner.calls.slice(before), 'the import ran on the runner, on the converted .glb\'s bytes').toEqual([expect.objectContaining({ path: '/import/truthful', files: [sha256(glb!)] })]);
    const report = JSON.parse(stored(w, imported.outputs?.report?.sha256)?.toString('utf8') ?? 'null');
    expect(report, 'the importer\'s report is kept as the job\'s report output').toMatchObject({ importer: IMPORTER, meshes: [{ name: 'bracket', triangles: 2 }] });
    expect(stored(w, imported.outputs?.log?.sha256)?.toString('utf8'), 'and its log as the log output').toContain(IMPORTER);

    const miscounted = await deepJob(w, { op: 'run', kind: 'import.headless', tool: MISCOUNTING_IMPORTER, params: '{}', inputs: [{ name: 'file', sha256: glbSha }] });
    expect(miscounted.status, `an importer reporting 1 triangle where the .glb holds 2 fails: ${show(miscounted)}`).toBe('failed');
    expect(miscounted.check, `it fails the output check asset.import: ${show(miscounted)}`).toBe('asset.import');
    expect(String(miscounted.reason), 'the failure names the triangle count the report got wrong').toMatch(/triangles/);
    expect(String(miscounted.reason), 'and the importer').toContain(MISCOUNTING_IMPORTER);
  }, TIMEOUT);
});
