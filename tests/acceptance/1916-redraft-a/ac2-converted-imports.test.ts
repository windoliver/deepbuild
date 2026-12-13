import { describe, expect, it } from 'vitest';
import {
  AC2, ASSET_TOOLS, TIMEOUT, b64, fromB64, gridObj, importGlb, install, installRunnerPlugin, kindsListed, objToGlb, openWorld, outputSha, runJob, sha256, show, shown, startRunner, stored,
  type Call, type Line, type Runner, type World,
} from './helpers.ts';

const CONVERT_TOOL = 'outside-convert@1.0.0';
const IMPORTERS = ['free-importer-a@1.0.0', 'free-importer-b@2.3.1'];
const ERROR_LINE = 'importer-error-line@1.0.0';
const ERROR_ENTRY = 'importer-error-entry@1.0.0';
const WRONG_COUNT = 'importer-wrong-count@1.0.0';
const PLANTED_LINE = 'ERROR: mesh deck: index 9001 is past the vertex buffer (planted e7c1)';
const PLANTED_ENTRY = 'material deck-paint: shading model unsupported (planted 5d2a)';
const SOURCE = gridObj('deck', 5, 4);
const TRIANGLES = 40;
const MISCOUNTED = 38;

function importAnswer(tool: string, glb: Buffer): { report: Line; log: string } {
  const reading = importGlb(glb);
  const log = [`importing ${glb.length} bytes`, ...reading.meshes.map((m) => `imported mesh ${m.name}: ${m.triangles} triangles`), `materials ${reading.materials}`, 'import finished'];
  const report: Line = { importer: tool, ...reading, errors: [], warnings: [] };
  if (tool === ERROR_LINE) log.splice(1, 0, PLANTED_LINE);
  if (tool === ERROR_ENTRY) report.errors = [PLANTED_ENTRY];
  if (tool === WRONG_COUNT) report.meshes = reading.meshes.map((m) => ({ ...m, triangles: MISCOUNTED }));
  return { report, log: `${log.join('\n')}\n` };
}

function answer(call: Call): { status: number; body: Line } {
  const file = fromB64(call.body.inputs?.file);
  if (call.path === '/convert') {
    const glb = objToGlb(file.toString('utf8'));
    return { status: 200, body: { outputs: { mesh: b64(glb), receipt: b64(JSON.stringify({ tool: CONVERT_TOOL, from: 'obj', to: 'glb', triangles: importGlb(glb).meshes[0]?.triangles })) } } };
  }
  const tool = decodeURIComponent(call.path.replace(/^\/import\//, ''));
  const { report, log } = importAnswer(tool, file);
  return { status: 200, body: { outputs: { report: b64(JSON.stringify(report)), log: b64(log) } } };
}

interface Converted { w: World; runner: Runner; glbSha: string; glb: Buffer }
let opened: Promise<Converted> | undefined;
function converted(): Promise<Converted> {
  opened ??= (async () => {
    const { w, sourceSha } = await openWorld({ name: 'deck.obj', bytes: Buffer.from(SOURCE) });
    const assetTools = await install(w, ASSET_TOOLS);
    expect(assetTools.code, `deep install packages/jobs/asset-tools loads it: ${shown(assetTools)}`).toBe(0);
    const kinds = await kindsListed(w);
    for (const kind of ['convert', 'import.headless']) {
      const k = kinds.find((x) => x.kind === kind);
      expect(k?.plugin, `deep_job lists the job kind ${kind} from deepbuild/asset-tools; it lists ${kinds.map((x) => `${String(x.kind)} (${String(x.plugin)})`).join(', ')}`).toBe('deepbuild/asset-tools');
    }
    const tools = [CONVERT_TOOL, ...IMPORTERS, ERROR_LINE, ERROR_ENTRY, WRONG_COUNT];
    const runner = await startRunner(tools, answer);
    const plugin = await installRunnerPlugin(w, 'test/runner-stand-in', runner.host, runner.url, [
      { kind: 'convert', tool: CONVERT_TOOL, path: '/convert', outputs: ['mesh', 'receipt'] },
      ...tools.slice(1).map((tool) => ({ kind: 'import.headless', tool, path: `/import/${encodeURIComponent(tool)}` })),
    ]);
    expect(plugin.code, `the runner stand-in's plug-in, joining ${tools.join(', ')} at run {url} on ${runner.host}, installs: ${shown(plugin)}`).toBe(0);
    const ran = await runJob(w, 'convert', CONVERT_TOOL, { from: 'obj', to: 'glb' }, [{ name: 'file', sha256: sourceSha }]);
    expect(ran.value.status, `the convert of deck.obj to .glb on ${CONVERT_TOOL} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
    const glbSha = outputSha(ran, 'mesh');
    const glb = stored(w, glbSha);
    expect(glb && sha256(glb), `the evidence store holds the converted .glb under outputs.mesh.sha256 (${show(ran.value.outputs, 600)})`).toBe(glbSha);
    expect(importGlb(glb!).meshes, 'the converted .glb holds the deck as the runner wrote it').toEqual([{ name: 'deck', triangles: TRIANGLES }]);
    return { w, runner, glbSha, glb: glb! };
  })();
  return opened;
}

const importsOf = (runner: Runner, tool: string): Call[] => runner.calls.filter((c) => c.path === `/import/${encodeURIComponent(tool)}`);

describe(`${AC2} with the asset-tools plug-in on, a converted .glb's outside imports run headless and are parsed`, () => {
  it(`${AC2} a .glb converted through the runner is imported headless by each free outside importer, each import done with its report and log kept once asset.import has parsed them`, async () => {
    const { w, runner, glbSha, glb } = await converted();
    for (const tool of IMPORTERS) {
      const before = importsOf(runner, tool).length;
      const ran = await runJob(w, 'import.headless', tool, {}, [{ name: 'file', sha256: glbSha }]);
      expect(ran.value.status, `the headless import of the converted .glb on ${tool} is done: ${ran.text.slice(0, 1500)}`).toBe('done');
      const calls = importsOf(runner, tool).slice(before);
      expect(calls.map((c) => sha256(fromB64(c.body.inputs?.file))), `${tool} on the runner was sent the converted .glb once`).toEqual([glbSha]);
      const wrote = importAnswer(tool, glb);
      const report = stored(w, outputSha(ran, 'report'));
      const log = stored(w, outputSha(ran, 'log'));
      expect(report && JSON.parse(report.toString('utf8')), `the evidence store holds ${tool}'s report under outputs.report.sha256 (${show(ran.value.outputs, 600)})`).toEqual(wrote.report);
      expect(log?.toString('utf8'), `the evidence store holds ${tool}'s log under outputs.log.sha256 (${show(ran.value.outputs, 600)})`).toBe(wrote.log);
    }
  }, TIMEOUT);

  it(`${AC2} planted importers that answer success are failed by asset.import naming the error line in the log, the error in the report, and the triangle count that differs from the .glb`, async () => {
    const { w, glbSha } = await converted();
    const planted: [string, (reason: string) => boolean, string][] = [
      [ERROR_LINE, (r) => r.includes(PLANTED_LINE.replace(/^ERROR: /, '')), `names the log's line ${JSON.stringify(PLANTED_LINE)}`],
      [ERROR_ENTRY, (r) => r.includes(PLANTED_ENTRY), `names the report's error ${JSON.stringify(PLANTED_ENTRY)}`],
      [WRONG_COUNT, (r) => /triangles/i.test(r) && new RegExp(`\\b${TRIANGLES}\\b`).test(r) && new RegExp(`\\b${MISCOUNTED}\\b`).test(r), `names the triangle count with the .glb's ${TRIANGLES} and the report's ${MISCOUNTED}`],
    ];
    for (const [tool, names, what] of planted) {
      const ran = await runJob(w, 'import.headless', tool, {}, [{ name: 'file', sha256: glbSha }]);
      const reason = String(ran.value.reason ?? ran.text);
      expect(ran.value.status, `the import on the planted ${tool} is failed, never done: ${ran.text.slice(0, 1500)}`).toBe('failed');
      expect(ran.value.check, `the planted ${tool}'s import is failed by its output check asset.import: ${ran.text.slice(0, 1500)}`).toBe('asset.import');
      expect(names(reason), `asset.import, failing ${tool}, ${what}: ${reason.slice(0, 1500)}`).toBe(true);
      expect(ran.value.outputs, `the planted ${tool}'s failed import keeps no output`).toBeUndefined();
    }
  }, TIMEOUT);
});
