import { describe, expect, it } from 'vitest';
import { EXPECTED, TWO_PARTS_OBJ, glbOfObj, importGlb, importLog, type ImportReport } from './assets.ts';
import {
  AC2, ASSET_TOOLS, TIMEOUT, brief, install, installRunnerPlugin, openWorld, runJob, sha256, shown, startRunner, storedFile, toolsOf, type Answer, type Runner, type World,
} from './helpers.ts';

const CONVERT = 'outside-modeler@1.0.0';
const IMPORTERS = { '/import/free': 'free-importer@1.0.0', '/import/second': 'second-importer@2.1.0' } as const;
const ERROR_LOG = 'error-log-importer@1.0.0';
const MISCOUNT = 'miscount-importer@1.0.0';
const ERROR_LINES = ['ERROR: accessor 3 points past its buffer view', 'Error while binding material slate', 'Traceback (most recent call last):'];
const IMPORT_ERROR = 'the slate material binding was dropped on import';
const EXTRA_TRIANGLES = 7;

const json = (v: unknown): Buffer => Buffer.from(`${JSON.stringify(v)}\n`, 'utf8');

const convertObj: Answer = (params, file) => {
  if (params.from !== 'obj' || params.to !== 'glb') throw Error(`the stand-in converts obj to glb only, not ${JSON.stringify(params)}`);
  const mesh = glbOfObj(file.toString('utf8'));
  return { mesh, receipt: json({ tool: CONVERT, from: 'obj', to: 'glb', meshes: EXPECTED.meshes }) };
};
const importWith = (importer: string, plant: (r: ImportReport) => { report: ImportReport; log: string }): Answer => (_params, file) => {
  const honest = importGlb(importer, file);
  const { report, log } = plant(honest);
  return { report: json(report), log: Buffer.from(log, 'utf8') };
};
const honestly = (r: ImportReport) => ({ report: r, log: importLog(r) });

interface Converted { w: World; runner: Runner; chosen: string; mesh: string }
let world: Promise<Converted> | undefined;
function converted(): Promise<Converted> {
  world ??= (async () => {
    const { w, chosen } = await openWorld(Buffer.from(TWO_PARTS_OBJ, 'utf8'));
    const tools = await install(w, ASSET_TOOLS);
    expect(tools.code, `deep install packages/jobs/asset-tools loads it: ${shown(tools)}`).toBe(0);
    const runner = await startRunner({
      '/convert': convertObj,
      ...Object.fromEntries(Object.entries(IMPORTERS).map(([path, importer]) => [path, importWith(importer, honestly)])),
    });
    const joined = await installRunnerPlugin(w, 'test/private-runner', runner.host, [
      { kind: 'convert', tool: CONVERT, path: '/convert', outputs: ['mesh', 'receipt'] },
      ...Object.entries(IMPORTERS).map(([path, tool]) => ({ kind: 'import.headless', tool, path, outputs: ['report', 'log'] })),
    ]);
    expect(joined.code, `the private runner's plug-in joins ${CONVERT} to convert and two importers to import.headless at run {url} on ${runner.host}: ${shown(joined)}`).toBe(0);
    expect(await toolsOf(w, 'convert'), 'deep_job lists the runner\'s convert tool').toContain(CONVERT);
    expect(await toolsOf(w, 'import.headless'), 'deep_job lists both importers for import.headless').toEqual(expect.arrayContaining(Object.values(IMPORTERS)));

    const run = await runJob(w, 'convert', CONVERT, { from: 'obj', to: 'glb' }, chosen);
    expect(run.status, `the OBJ you chose converts to .glb on ${CONVERT}: ${brief(run)}`).toBe('done');
    const call = runner.calls.find((c) => c.path === '/convert');
    expect(call?.file, 'the runner\'s convert tool was sent the OBJ you chose, by its bytes').toBe(chosen);
    const mesh = run.outputs.mesh ?? '';
    expect(storedFile(w, mesh)?.equals(call!.answered.mesh!), `the converted .glb ${mesh} is kept by hash as the runner wrote it: ${brief(run)}`).toBe(true);
    return { w, runner, chosen, mesh };
  })();
  return world;
}

describe(`${AC2} with the asset-tools plug-in on, a converted .glb's outside imports run headless and are parsed`, () => {
  it(`${AC2} a .glb converted from an OBJ through the private runner is imported headless by two outside importers on the runner, each import done with its report and log kept by hash`, async () => {
    const { w, runner, mesh } = await converted();
    for (const [path, importer] of Object.entries(IMPORTERS)) {
      const run = await runJob(w, 'import.headless', importer, {}, mesh);
      expect(run.status, `the converted .glb's headless import on ${importer} is done: ${brief(run)}`).toBe('done');
      const call = runner.calls.filter((c) => c.path === path).at(-1);
      expect(call?.file, `${importer} on the runner was sent the converted .glb itself`).toBe(mesh);
      for (const output of ['report', 'log'] as const) {
        expect(storedFile(w, run.outputs[output] ?? '')?.equals(call!.answered[output]!), `${importer}'s ${output} is kept by hash as the importer wrote it: ${brief(run)}`).toBe(true);
      }
    }
  }, TIMEOUT);

  it(`${AC2} planted importers that exit cleanly but log error lines, or report an import error and a wrong triangle count, fail the asset.import check naming each, and nothing of theirs is kept`, async () => {
    const { w, mesh } = await converted();
    const planted = await startRunner({
      '/import/error-log': importWith(ERROR_LOG, (r) => ({ report: r, log: [importLog(r).trimEnd(), ...ERROR_LINES, ''].join('\n') })),
      '/import/miscount': importWith(MISCOUNT, (r) => {
        const report = { ...r, meshes: r.meshes.map((m, i) => (i === r.meshes.length - 1 ? { ...m, triangles: m.triangles + EXTRA_TRIANGLES } : m)), errors: [IMPORT_ERROR] };
        return { report, log: importLog(r) };
      }),
    });
    const joined = await installRunnerPlugin(w, 'test/planted-importers', planted.host, [
      { kind: 'import.headless', tool: ERROR_LOG, path: '/import/error-log', outputs: ['report', 'log'] },
      { kind: 'import.headless', tool: MISCOUNT, path: '/import/miscount', outputs: ['report', 'log'] },
    ]);
    expect(joined.code, `the planted importers join import.headless at run {url} on ${planted.host}: ${shown(joined)}`).toBe(0);

    const logged = await runJob(w, 'import.headless', ERROR_LOG, {}, mesh);
    const loggedCall = planted.calls.find((c) => c.path === '/import/error-log');
    expect(loggedCall?.file, `${ERROR_LOG} ran on the converted .glb and exited cleanly`).toBe(mesh);
    expect(logged.status, `an import whose log holds error lines fails, whatever its exit: ${brief(logged)}`).toBe('failed');
    expect(logged.outcome.value.check, `the failing check is asset.import: ${brief(logged)}`).toBe('asset.import');
    for (const line of ERROR_LINES) expect(String(logged.outcome.value.reason ?? ''), `asset.import names the log's error line ${JSON.stringify(line)}`).toContain(line);
    expect(storedFile(w, sha256(loggedCall!.answered.report!)), `nothing ${ERROR_LOG} wrote is kept`).toBeNull();

    const miscounted = await runJob(w, 'import.headless', MISCOUNT, {}, mesh);
    const miscountCall = planted.calls.find((c) => c.path === '/import/miscount');
    expect(miscountCall?.file, `${MISCOUNT} ran on the converted .glb`).toBe(mesh);
    expect(miscounted.status, `an import whose report lists an error and miscounts triangles fails: ${brief(miscounted)}`).toBe('failed');
    expect(miscounted.outcome.value.check, `the failing check is asset.import: ${brief(miscounted)}`).toBe('asset.import');
    const reason = String(miscounted.outcome.value.reason ?? '');
    expect(reason, 'asset.import names the report\'s errors entry').toContain(IMPORT_ERROR);
    expect(/triangles/.test(reason), `asset.import names the triangle count: ${reason}`).toBe(true);
    for (const n of [EXPECTED.triangles, EXPECTED.triangles + EXTRA_TRIANGLES]) expect(new RegExp(`(^|[^0-9a-f])${n}([^0-9a-f]|$)`).test(reason), `asset.import names the triangle count ${n}: ${reason}`).toBe(true);
    expect(storedFile(w, sha256(miscountCall!.answered.report!)), `nothing ${MISCOUNT} wrote is kept`).toBeNull();
  }, TIMEOUT);
});
