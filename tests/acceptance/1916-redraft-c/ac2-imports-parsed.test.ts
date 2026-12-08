import { describe, expect, it } from 'vitest';
import { AC2, CONVERT_TOOL, IMPORT_DROPS_ONE, IMPORT_TOOL, PLUGIN, TIMEOUT, deepJob, openWorld, show, type Line } from './helpers.ts';

const LICENSE = { name: 'CC0-1.0 chest by the fixture author', allows: ['export', 'report'] as const };

function boxStl(name: string, [w, d, h]: [number, number, number]): string {
  const c = (i: number): number[] => [i & 1 ? w : 0, i & 2 ? d : 0, i & 4 ? h : 0];
  const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
  const facets = quads.flatMap(([a, b, e, f]) => [[a, b, e], [a, e, f]]).map((t) =>
    `facet normal 0 0 0\nouter loop\n${t.map((i) => `vertex ${c(i!).join(' ')}`).join('\n')}\nendloop\nendfacet`);
  return `solid ${name}\n${facets.join('\n')}\nendsolid ${name}\n`;
}

describe(`${AC2} with the asset-tools plug-in on, a converted .glb's outside imports run headless and are parsed`, () => {
  it(`${AC2} a .glb converted from chest.stl on the runner imports headless on ${IMPORT_TOOL} and asset.import passes its report and log; ${IMPORT_DROPS_ONE}, reporting a triangle fewer than the file holds, fails asset.import naming triangles`, async () => {
    const w = await openWorld([{ name: 'chest.stl', bytes: new TextEncoder().encode(boxStl('chest', [400, 200, 100])), license: LICENSE }]);

    const listed = await deepJob(w, { op: 'list' });
    const kinds = (listed.value.kinds ?? []) as Line[];
    const headless = kinds.find((k) => k.kind === 'import.headless');
    expect(headless?.plugin, `deep_job lists import.headless from ${PLUGIN}: ${listed.text.slice(0, 1500)}`).toBe(PLUGIN);
    expect(JSON.stringify(headless), `import.headless lists ${IMPORT_TOOL} beside its output check asset.import: ${show(headless)}`).toMatch(new RegExp(`(?=.*${IMPORT_TOOL.replace(/[.@]/g, '\\$&')})(?=.*asset\\.import)`));

    const converted = await deepJob(w, { op: 'run', kind: 'convert', tool: CONVERT_TOOL, params: JSON.stringify({ from: 'stl', to: 'glb' }), inputs: [{ name: 'file', sha256: w.sources['chest.stl'] }] });
    expect(converted.value.status, `chest.stl converts to a .glb on ${CONVERT_TOOL}: ${converted.text.slice(0, 1500)}`).toBe('done');
    const glb = converted.value.outputs?.mesh?.sha256 as string;
    expect(glb, `the convert answers its mesh by hash: ${converted.text.slice(0, 1500)}`).toMatch(/^[0-9a-f]{64}$/);

    const imported = await deepJob(w, { op: 'run', kind: 'import.headless', tool: IMPORT_TOOL, params: '{}', inputs: [{ name: 'file', sha256: glb }] });
    expect(imported.value.status, `the converted .glb imports headless on ${IMPORT_TOOL} and asset.import passes its report and log: ${imported.text.slice(0, 1500)}`).toBe('done');
    expect(imported.value.outputs?.report?.sha256, `the import keeps the importer's report: ${imported.text.slice(0, 1500)}`).toMatch(/^[0-9a-f]{64}$/);
    expect(imported.value.outputs?.log?.sha256, `the import keeps the importer's log: ${imported.text.slice(0, 1500)}`).toMatch(/^[0-9a-f]{64}$/);

    const miscounted = await deepJob(w, { op: 'run', kind: 'import.headless', tool: IMPORT_DROPS_ONE, params: '{}', inputs: [{ name: 'file', sha256: glb }] });
    expect(miscounted.value.status, `an importer that reports 11 triangles of the .glb's 12 fails asset.import: ${miscounted.text.slice(0, 1500)}`).toBe('failed');
    expect(miscounted.text, `the failure names asset.import: ${miscounted.text.slice(0, 1500)}`).toContain('asset.import');
    expect(miscounted.text, `the failure names the triangles the report miscounts: ${miscounted.text.slice(0, 1500)}`).toMatch(/\btriangles\b/);
  }, TIMEOUT);
});
