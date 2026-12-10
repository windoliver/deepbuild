import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { it } from 'vitest';
import { chestDocument, chestGlb } from '../../../tests/acceptance/1914/fixtures.ts';
import { dfdOf, ktx } from '../../../tests/acceptance/1914/images.ts';
import * as h from '../../../tests/acceptance/1916/helpers.ts';

const VALIDATOR_VERSION = '2.0.0-dev.3.10';
const VALIDATOR = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR_VERSION}`, 'package', 'package.json');
const REPORTS = new URL('./reports/', import.meta.url);

type Rerun = { status: string; cache: string; started: number; same: boolean };
const outputs: Record<string, Record<string, string>> = {};
const reruns: Record<string, Rerun> = {};
const runs: Record<string, h.JobRun> = {};
const cacheOf = (r: h.JobRun) => String((r.outcome.value.receipt as h.Line | undefined)?.cache ?? r.outcome.value.cache ?? '');
const byHash = (name: string, sha: string): h.Input => ({ name, sha256: sha });
const writeReport = (name: string, value: unknown) => writeFileSync(new URL(name, REPORTS), `${JSON.stringify(value, null, 1)}\n`);

async function job(w: h.World, kind: string, tool: string, params: h.Line, inputs: h.Input[]): Promise<h.JobRun> {
  const first = await h.runJob(w, kind, tool, params, inputs);
  if (first.status !== 'done') throw Error(h.brief(first));
  const again = await h.runJob(w, kind, tool, params, inputs);
  outputs[kind] = first.outputs;
  reruns[kind] = { status: again.status, cache: cacheOf(again), started: again.started, same: JSON.stringify(again.outputs) === JSON.stringify(first.outputs) };
  runs[kind] = first;
  return first;
}

it('records the chest\'s chain on a real hub with the Khronos validator and ktx validate on every file it stores', async () => {
  if (!existsSync(VALIDATOR)) throw Error(`the Khronos glTF Validator ${VALIDATOR_VERSION} isn't cached at ${VALIDATOR}; run tests/acceptance/1984 once, which fetches it against its pinned sha512`);
  const validator = createRequire(VALIDATOR)('./') as { validateBytes: (b: Uint8Array, o?: h.Line) => Promise<h.Line> };
  mkdirSync(REPORTS, { recursive: true });

  const w = await h.worldWith('record-437', [h.UNWRAP, h.BAKE, h.ENGINE, h.ASSET_TOOLS]);
  const glb = h.writeInput(w, 'chest.glb', chestGlb());
  const doc = h.writeInput(w, 'chest-document.json', Buffer.from(JSON.stringify(chestDocument())));
  const unwrap = await job(w, 'unwrap', 'xatlas@1.0.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, [{ name: 'mesh', path: glb.path }]);
  const mesh = unwrap.outputs.mesh!;
  const bake = await job(w, 'bake', 'deep-bake@1.0.0', { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 }, [{ name: 'document', path: doc.path }, byHash('mesh', mesh)]);
  const pack = await job(w, 'pack', 'deep-pack@1.0.0', { orm: { r: 1, g: 'roughness', b: 'metallic' } }, [byHash('roughness', bake.outputs.roughness!), byHash('metallic', bake.outputs.metallic!)]);
  await job(w, 'texture.encode', 'ktx@4.4.2', {}, [byHash('base_color', bake.outputs.base_color!), byHash('emission', bake.outputs.emission!), byHash('normal', bake.outputs.normal!), byHash('orm', pack.outputs.orm!)]);
  const tangents = await job(w, 'tangents', 'mikktspace@1.0.0', { uv: 'uv1' }, [byHash('mesh', mesh)]);
  await job(w, 'simplify', 'meshoptimizer@1.3.0', { levels: [{ ratio: 1, max_triangles: 1600 }, { ratio: 1, max_triangles: 500 }] }, [byHash('mesh', tangents.outputs.mesh!)]);
  await job(w, 'compress', 'gltfpack@1.3.0', {}, [byHash('mesh', tangents.outputs.mesh!)]);

  const gltf: Record<string, h.Line> = {};
  for (const [kind, name] of [['unwrap', 'mesh'], ['tangents', 'mesh'], ['simplify', 'lods'], ['compress', 'mesh']] as const) {
    const bytes = h.stored(w, runs[kind]!, name);
    const uri = `${kind}.${name}.glb`;
    const report = await validator.validateBytes(new Uint8Array(bytes), { uri, maxIssues: 0, externalResourceFunction: (u: string) => Promise.reject(Error(`the .glb names the outside file ${u}`)) });
    delete report.validatedAt;
    writeReport(`${uri}.gltf-validator.json`, report);
    const i = report.issues as h.Line;
    const meshes = (JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8')) as h.Line).meshes as h.Line[];
    const attributes = [...new Set(meshes.flatMap((m) => (m.primitives as h.Line[]).flatMap((p) => Object.keys(p.attributes))))].sort();
    gltf[uri] = { sha256: h.sha256(bytes), validator: report.validatorVersion, errors: i.numErrors, warnings: i.numWarnings, infos: i.numInfos, hints: i.numHints, extensions: report.info?.extensionsUsed ?? [], attributes };
  }

  const ktx2: Record<string, h.Line> = {};
  for (const map of ['base_color', 'emission', 'normal', 'orm']) {
    const bytes = h.stored(w, runs['texture.encode']!, map);
    const ran = await ktx(['validate', '--gltf-basisu', '--format', 'json', '/a.ktx2'], { '/a.ktx2': bytes });
    const report = JSON.parse(ran.out) as h.Line;
    writeReport(`${map}.ktx2.ktx-validate.json`, { exit: ran.code, ...report });
    ktx2[`${map}.ktx2`] = { sha256: h.sha256(bytes), exit: ran.code, valid: report.valid, messages: (report.messages as unknown[] | undefined)?.length ?? 0, dfd: dfdOf(bytes) };
  }

  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: h.REPO, encoding: 'utf8' }).trim();
  writeFileSync(new URL('./chain.json', import.meta.url), `${JSON.stringify({ commit, outputs, reruns, gltf, ktx2 }, null, 1)}\n`);
}, 1_800_000);
