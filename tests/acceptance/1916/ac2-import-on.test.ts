import { describe, expect, it } from 'vitest';
import { CHEST_MATERIAL, CHEST_NAME, CHEST_TRIANGLES, chest, countsOf, glbOf, gltfJson, objOf, readObj } from './chest.ts';
import {
  AC, ASSET_TOOLS, TIMEOUT, brief, installRunnerTools, proof, runJob, shown, startRunner, stored, worldWith, writeInput, type Handler, type JobRun, type Line, type Runner, type World,
} from './helpers.ts';

const CONVERTER = 'outside-converter@1.0.0';
const IMPORTERS = { honest: 'free-importer@4.3.0', 'error-line': 'free-importer-error-line@4.3.0', short: 'free-importer-short@4.3.0', errors: 'free-importer-errors@4.3.0' } as const;
type Variant = keyof typeof IMPORTERS;
const ERROR_LINE = `ERROR: material ${CHEST_MATERIAL} uses a shading model this importer drops`;
const REPORTED_ERROR = `mesh ${CHEST_NAME}: 12 degenerate faces removed`;

const b64 = (b: Buffer | string): string => Buffer.from(b).toString('base64');
const fileOf = (body: Line): Buffer => Buffer.from(String(body.inputs?.file ?? ''), 'base64');

const convert: Handler = (body) => {
  const glb = glbOf(readObj(fileOf(body)));
  return { outputs: { mesh: b64(glb), receipt: b64(JSON.stringify({ from: body.params?.from ?? 'obj', to: 'glb', contents: [{ path: CHEST_NAME, kind: 'mesh', state: 'kept', why: '' }] })) } };
};
const importer = (variant: Variant): Handler => (body) => {
  const c = countsOf(fileOf(body));
  const meshes = c.meshes.map((m, i) => ({ name: m.name, triangles: variant === 'short' && i === 0 ? m.triangles - 1 : m.triangles }));
  const report = { importer: IMPORTERS[variant], meshes, materials: c.materials, skins: c.skins, animations: c.animations, errors: variant === 'errors' ? [REPORTED_ERROR] : [], warnings: [] };
  const log = [`reading ${fileOf(body).length} bytes`, ...(variant === 'error-line' ? [ERROR_LINE] : []), `imported ${meshes.length} mesh, ${meshes.reduce((n, m) => n + m.triangles, 0)} triangles, ${c.materials} material`, 'done'].join('\n');
  return { outputs: { report: b64(JSON.stringify(report)), log: b64(`${log}\n`) } };
};

interface Rig { w: World; runner: Runner }
let rig: Promise<Rig> | undefined;
function openRig(): Promise<Rig> {
  rig ??= (async () => {
    const w = await worldWith('on', [ASSET_TOOLS]);
    const routes: Record<string, Handler> = { '/convert': convert };
    for (const v of Object.keys(IMPORTERS) as Variant[]) routes[`/import/${v}`] = importer(v);
    const runner = await startRunner([CONVERTER, ...Object.values(IMPORTERS)], routes);
    const joined = await installRunnerTools(w, 'test/runner-stand-in', runner, [
      { kind: 'convert', tool: CONVERTER, path: '/convert', outputs: ['mesh', 'receipt'] },
      ...(Object.entries(IMPORTERS) as [Variant, string][]).map(([v, tool]) => ({ kind: 'import.headless', tool, path: `/import/${v}` })),
    ]);
    expect(joined.code, `the runner stand-in's converter and importers join convert and import.headless at run {url}: ${shown(joined)}`).toBe(0);
    return { w, runner };
  })();
  return rig;
}

async function converted(r: Rig): Promise<{ run: JobRun; sha: string; glb: Buffer }> {
  const obj = writeInput(r.w, 'chest.obj', objOf(chest()));
  const run = await runJob(r.w, 'convert', CONVERTER, { from: 'obj', to: 'glb' }, [{ name: 'file', path: obj.path }]);
  expect(run.status, `the chest's .obj converted to .glb through the runner: ${brief(run)}`).toBe('done');
  const glb = stored(r.w, run, 'mesh');
  return { run, sha: run.outputs.mesh!, glb };
}

async function importOf(r: Rig, sha: string, variant: Variant): Promise<JobRun> {
  return runJob(r.w, 'import.headless', IMPORTERS[variant], {}, [{ name: 'file', sha256: sha }]);
}

function failedOn(run: JobRun): string {
  expect(run.status, `the import is failed by its output check, never done on the importer's word: ${brief(run)}`).toBe('failed');
  expect(String(run.outcome.value.check ?? ''), brief(run)).toBe('asset.import');
  return String(run.outcome.value.reason ?? run.outcome.text);
}

describe(`${AC[2]} with the asset-tools plug-in on, a converted .glb's outside imports run headless and are parsed`, () => {
  it(`${AC[2]} the chest converted from .obj to .glb through the runner is binary glTF 2.0 holding the chest, and a free outside importer's headless import of it is done with its report and log stored and its counts the file's own`, async () => {
    const r = await openRig();
    const conv = await converted(r);
    const json = gltfJson(conv.glb);
    expect(json.asset?.version, 'the converted file is glTF 2.0').toBe('2.0');
    const counts = countsOf(conv.glb);
    expect({ meshes: counts.meshes, materials: counts.materials }, 'the converted .glb holds the chest').toEqual({ meshes: [{ name: CHEST_NAME, triangles: CHEST_TRIANGLES }], materials: 1 });
    expect(r.runner.posts()['/convert'], 'the convert went to the runner').toBeGreaterThan(0);

    const imp = await importOf(r, conv.sha, 'honest');
    expect(imp.status, `the honest import passes asset.import: ${brief(imp)}`).toBe('done');
    const report = JSON.parse(stored(r.w, imp, 'report').toString('utf8')) as Line;
    expect(report.meshes, 'the stored report is the importer\'s reading').toEqual([{ name: CHEST_NAME, triangles: CHEST_TRIANGLES }]);
    expect(stored(r.w, imp, 'log').toString('utf8'), 'the stored log is the importer\'s text').toContain(`${CHEST_TRIANGLES} triangles`);
    expect(r.runner.posts()[`/import/honest`], 'the import ran on the runner').toBeGreaterThan(0);
    proof('ac2-on.json', { convert: conv.run.outcome.value, import: imp.outcome.value, counts });
  }, TIMEOUT);

  it(`${AC[2]} an import whose log holds an ERROR line, whose report is one triangle short, or whose report lists an error fails asset.import naming that line, the count with both values, or that error`, async () => {
    const r = await openRig();
    const conv = await converted(r);

    const line = failedOn(await importOf(r, conv.sha, 'error-line'));
    expect(line, 'the failure names the log\'s error line').toContain(ERROR_LINE);

    const short = failedOn(await importOf(r, conv.sha, 'short'));
    expect(short, 'the failure names the triangle count').toMatch(/triangles/);
    expect(short, 'and the importer\'s count').toMatch(new RegExp(`\\b${CHEST_TRIANGLES - 1}\\b`));
    expect(short, 'and the file\'s own count').toMatch(new RegExp(`\\b${CHEST_TRIANGLES}\\b`));

    const errors = failedOn(await importOf(r, conv.sha, 'errors'));
    expect(errors, 'the failure names the report\'s error').toContain(REPORTED_ERROR);
    proof('ac2-planted-imports.json', { line, short, errors });
  }, TIMEOUT);
});
