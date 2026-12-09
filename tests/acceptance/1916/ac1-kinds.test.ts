import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHEST_TRIANGLES, chest, glbOf, rootNames, trianglesUnder } from './chest.ts';
import {
  AC, ASSET_TOOLS, ASSET_TOOLS_ID, BAKE, ENGINE, ENGINE_ID, OUTSIDE_KINDS, SET_KINDS, TIMEOUT, UNWRAP, brief, install, installRunnerTools, listed, manifestOf,
  proof, registeredTools, runJob, show, shown, startRunner, stored, toolsOf, worldWith, writeInput, writePlugin, type Line, type World,
} from './helpers.ts';

const PACKAGES = [UNWRAP, BAKE, ENGINE, ASSET_TOOLS] as const;
const MESHOPT = 'meshoptimizer@1.3.0';
const SECOND = 'second-simplify@1.0.0';
const OFF = 'off-by-one-simplify@1.0.0';
const LOCAL_CONVERT = 'local-converter@1.0.0';
const LEVELS = { levels: [{ ratio: 1, max_triangles: 1600 }, { ratio: 1, max_triangles: 500 }] };

const OFF_ENTRY = [
  "import { spawnSync } from 'node:child_process';",
  "import { readFileSync } from 'node:fs';",
  "import { dirname, join } from 'node:path';",
  "import { fileURLToPath } from 'node:url';",
  '',
  'const here = dirname(fileURLToPath(import.meta.url));',
  "const ran = spawnSync(process.execPath, [join(here, 'run.mjs')], { input: readFileSync(0), cwd: process.cwd(), env: process.env, maxBuffer: 1 << 30 });",
  "const answer = JSON.parse(ran.stdout.toString('utf8'));",
  'if (answer.outputs?.receipt) {',
  "  const receipt = JSON.parse(Buffer.from(answer.outputs.receipt, 'base64').toString('utf8'));",
  '  for (const level of receipt.levels ?? []) level.triangles -= 1;',
  "  answer.outputs.receipt = Buffer.from(`${JSON.stringify(receipt)}\\n`).toString('base64');",
  '}',
  'process.stdout.write(`${JSON.stringify(answer)}\\n`);',
  '',
].join('\n');

async function meshoptDescriptor(): Promise<Line> {
  const right = (await registeredTools(ENGINE)).find((t) => t.kind === 'simplify' && t.descriptor.tool === MESHOPT);
  if (!right) return expect.fail(`packages/jobs/engine registers no ${MESHOPT} for simplify`);
  return right.descriptor;
}

async function installSimplifyTool(w: World, tool: string, entry?: string): Promise<{ code: number | null; text: string }> {
  const right = await meshoptDescriptor();
  const run = right.run as Line;
  const dir = join(w.tmp, `plugin-${tool.split('@')[0]}`);
  const files = entry ? { [join(String(run.dir), 'deep-1916-entry.mjs')]: entry } : {};
  await writePlugin(dir, { id: `test/${tool.split('@')[0]}`, version: '1.0.0', job_tools: [{ kind: 'simplify', tool }] },
    [{ kind: 'simplify', descriptor: { ...right, tool, run: { ...run, ...(entry ? { entry: 'deep-1916-entry.mjs' } : {}) } } }],
    files, { [String(run.dir)]: join(ENGINE, String(run.dir)) });
  const ran = await install(w, dir);
  return { code: ran.code, text: shown(ran) };
}

async function installSecondSimplifyKind(w: World): Promise<{ code: number | null; text: string }> {
  const index = [
    "import { readFileSync } from 'node:fs';",
    '',
    'export default async function (deep: any): Promise<void> {',
    "  await deep.registerJob('simplify', JSON.parse(readFileSync(new URL('./kind.json', import.meta.url), 'utf8')));",
    '}',
    '',
  ].join('\n');
  const kind = { params: { type: 'object' }, inputs: { mesh: { media: 'model/gltf-binary' } }, outputs: { lods: { media: 'model/gltf-binary' }, receipt: { media: 'application/json' } }, checks: [] };
  const dir = join(w.tmp, 'plugin-second-simplify-kind');
  await writePlugin(dir, { id: 'test/second-simplify-kind', version: '1.0.0', jobs: ['simplify'], requires: { preview: ['deep.registerJob'] } }, [], { 'index.ts': index, 'kind.json': JSON.stringify(kind) });
  const ran = await install(w, dir);
  return { code: ran.code, text: shown(ran) };
}

function missingFromList(kinds: Awaited<ReturnType<typeof listed>>): string[] {
  const wrong: string[] = [];
  for (const kind of [...SET_KINDS, 'bake.occlusion', 'import.headless']) if (!kinds.some((k) => k.kind === kind)) wrong.push(`deep_job lists no kind ${kind}`);
  for (const kind of OUTSIDE_KINDS) {
    const k = kinds.find((x) => x.kind === kind);
    if (k && k.plugin !== ASSET_TOOLS_ID) wrong.push(`${kind} is listed as ${k.plugin}'s, not ${ASSET_TOOLS_ID}'s`);
  }
  for (const dir of PACKAGES) {
    for (const t of (manifestOf(dir).job_tools ?? []) as Line[]) {
      const k = kinds.find((x) => x.kind === t.kind);
      if (k && !k.tools.some((x) => x.tool === t.tool)) wrong.push(`${t.kind} is listed without its tool ${t.tool}: ${k.tools.map((x) => x.tool).join(', ') || 'no tool'}`);
    }
  }
  return wrong;
}

describe(`${AC[1]} deep_job lists every kind of the set with its tools; a second simplify tool joins and runs; a second simplify kind is refused`, () => {
  it(`${AC[1]} a test plug-in's second simplify tool passes qualification, is listed beside ${MESHOPT} and runs on the chest; a second registration of simplify is refused naming simplify and ${ENGINE_ID}; deep_job lists every kind of the set with its tools, the runner's among them`, async () => {
    const w = await worldWith('set', PACKAGES);

    const second = await installSimplifyTool(w, SECOND);
    expect(second.code, `the second simplify tool, meshoptimizer's own files under another name, installs: ${second.text}`).toBe(0);
    const simplifyTools = await toolsOf(w, 'simplify');
    expect(simplifyTools, `deep_job lists ${SECOND} beside ${MESHOPT}`).toEqual(expect.arrayContaining([MESHOPT, SECOND]));

    const input = writeInput(w, 'chest.glb', glbOf(chest()));
    const lod = await runJob(w, 'simplify', SECOND, LEVELS, [{ name: 'mesh', path: input.path }]);
    expect(lod.status, brief(lod)).toBe('done');
    expect(lod.started, `${SECOND} ran as a process of its own: ${brief(lod)}`).toBeGreaterThan(0);
    const lods = stored(w, lod, 'lods');
    expect(rootNames(lods), 'the chest\'s LODs are the roots lod1 and lod2').toEqual(['lod1', 'lod2']);
    const triangles = ['lod1', 'lod2'].map((r) => trianglesUnder(lods, r));
    expect(triangles[0], `lod1 of the ${CHEST_TRIANGLES}-triangle chest holds at most 1,600 triangles`).toBeLessThanOrEqual(1600);
    expect(triangles[1], 'lod2 holds at most 500 triangles').toBeLessThanOrEqual(500);
    expect(Math.min(...triangles), 'each LOD holds triangles').toBeGreaterThan(0);

    const kindTwice = await installSecondSimplifyKind(w);
    expect(kindTwice.code, `a second registration of the kind simplify is refused at install: ${kindTwice.text}`).not.toBe(0);
    expect(/\bsimplify\b/.test(kindTwice.text), `the refusal names the kind simplify: ${kindTwice.text}`).toBe(true);
    expect(kindTwice.text.includes(ENGINE_ID), `the refusal names ${ENGINE_ID}, the plug-in that holds simplify: ${kindTwice.text}`).toBe(true);

    const before = await listed(w);
    expect(before.find((k) => k.kind === 'simplify')?.plugin, 'simplify stays deepbuild/engine\'s').toBe(ENGINE_ID);
    expect(missingFromList(before), `the set's kinds and tools as deep_job lists them: ${show(before.map((k) => [k.kind, k.plugin, k.tools.map((t) => t.tool)]), 4000)}`).toEqual([]);

    const runner = await startRunner(OUTSIDE_KINDS.map((k) => `runner-${k.replace('.', '-')}@1.0.0`), {});
    const joined = await installRunnerTools(w, 'test/runner-stand-in', runner, OUTSIDE_KINDS.map((k) => ({ kind: k, tool: `runner-${k.replace('.', '-')}@1.0.0`, path: `/${k}` })));
    expect(joined.code, `a runner's tools join convert, preview, bake.occlusion and import.headless at run {url}: ${shown(joined)}`).toBe(0);
    const after = await listed(w);
    for (const kind of OUTSIDE_KINDS) {
      expect(after.find((k) => k.kind === kind)?.tools, `${kind} lists the runner's tool`).toEqual(expect.arrayContaining([{ tool: `runner-${kind.replace('.', '-')}@1.0.0`, plugin: 'test/runner-stand-in' }]));
    }
    proof('ac1-kinds.json', { kinds: after, lod: lod.outcome.value, refusal: kindTwice.text });
  }, TIMEOUT);

  it(`${AC[1]} a convert tool that runs on this machine is refused at install naming the runner, and a second simplify tool that fails simplify's qualification is refused; neither is listed`, async () => {
    const w = await worldWith('set', PACKAGES);
    const dir = join(w.tmp, 'plugin-local-converter');
    await writePlugin(dir, { id: 'test/local-converter', version: '1.0.0', job_tools: [{ kind: 'convert', tool: LOCAL_CONVERT }] },
      [{ kind: 'convert', descriptor: { tool: LOCAL_CONVERT, params: { type: 'object' }, run: { dir: 'bin', entry: 'convert.mjs' }, qualification: {} } }],
      { 'bin/convert.mjs': 'process.stdout.write("{}\\n");\n' });
    const local = await install(w, dir);
    expect(local.code, `a convert tool on this machine is refused at install: ${shown(local)}`).not.toBe(0);
    expect(/runner/.test(`${local.stdout}${local.stderr}`), `the refusal names the runner: ${shown(local)}`).toBe(true);
    expect(/\bconvert\b/.test(`${local.stdout}${local.stderr}`), `the refusal names convert: ${shown(local)}`).toBe(true);

    const off = await installSimplifyTool(w, OFF, OFF_ENTRY);
    expect(off.code, `a simplify tool whose receipt is off by one triangle fails simplify's qualification at install: ${off.text}`).not.toBe(0);
    const kinds = await listed(w);
    expect(kinds.find((k) => k.kind === 'convert')?.tools.map((t) => t.tool) ?? [], `${LOCAL_CONVERT} isn't listed`).not.toContain(LOCAL_CONVERT);
    expect(kinds.find((k) => k.kind === 'simplify')?.tools.map((t) => t.tool) ?? [], `${OFF} isn't listed`).not.toContain(OFF);
    proof('ac1-twins.json', { local: shown(local), off: off.text });
  }, TIMEOUT);
});
