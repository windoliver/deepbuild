import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect } from 'vitest';
import { character, packGlb, unpackGlb } from '../125/jobs/gltf.ts';
import { NODE, REPO, deep, isObject, sha256, show, type Json, type Outcome, type World } from '../125/jobs/helpers.ts';
import { encodedInputs, fixtureInputs, packageDigest, paramsOf } from '../../../packages/extension-host/src/index.ts';

export const AC1 = 'AC1 #6092.e768f0f9';
export const TIMEOUT = 3_600_000;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
const PROFILE_PATH = join('mesh', 'humanoid.json');
export const CHECK = 'clip.profile';
export const DROPPED = 'head';

export const profileKey = (root: string): string => sha256(readFileSync(join(root, PROFILE_PATH)));

export function clipWithoutHeadJoint(): Buffer {
  const g = unpackGlb(character({ animation: 'walk_wave' }));
  for (const n of g.json.nodes as Json[]) if (n.name === 'Head') n.name = 'Hood';
  return packGlb(g.json, g.bin);
}

export async function installed(w: World, folder: string): Promise<string> {
  const r = await deep(w, ['install', folder]);
  return r.code === 0 ? '' : `deep install ${folder} exits ${String(r.code)}: ${r.out}`;
}

export interface Run { status: string; check: string; reason: string; key: string; data: Json; text: string }
export function runOf(o: Outcome): Run {
  const receipt = isObject(o.value.receipt) ? (o.value.receipt as Json) : {};
  return {
    status: String(o.value.status ?? (o.isError ? 'error' : '')), check: String(o.value.check ?? ''), reason: String(o.value.reason ?? ''),
    key: String(receipt.key ?? ''), data: isObject(receipt.data) ? (receipt.data as Json) : {}, text: o.text.slice(0, 1500),
  };
}

interface Registered { jobs: Map<string, Json>; tools: Map<string, Json> }
let registering: Promise<Registered> | undefined;
function registered(): Promise<Registered> {
  registering ??= (async () => {
    const jobs = new Map<string, Json>();
    const tools = new Map<string, Json>();
    const host = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerJob') return async (kind: unknown, d: unknown) => { jobs.set(String(kind), d as Json); };
        if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { if (!tools.has(String(kind))) tools.set(String(kind), d as Json); };
        return async () => undefined;
      },
    });
    const plugin = await import(pathToFileURL(join(ASSET_TOOLS, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
    await plugin.default(host);
    return { jobs, tools };
  })();
  return registering;
}

async function toolRun(root: string, scratch: string, kind: string, params: unknown, inputs: Record<string, string | string[]>): Promise<Record<string, Buffer>> {
  const tool = (await registered()).tools.get(kind);
  expect(isObject(tool?.run) && typeof tool.run.dir === 'string', `asset-tools registers a tool of ${kind} that runs as its own files: ${show(tool, 300)}`).toBe(true);
  const dir = realpathSync(join(root, String(tool!.run.dir)));
  const out = mkdtempSync(join(scratch, 'out-'));
  const r = spawnSync(NODE, [join(dir, String(tool!.run.entry))], { cwd: dir, input: JSON.stringify({ params, inputs, out }), encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: dir }, maxBuffer: 512 * 1024 * 1024, timeout: 600_000 });
  let answer: Json | undefined;
  try { answer = JSON.parse((r.stdout ?? '').trim()) as Json; } catch { answer = undefined; }
  expect(r.status === 0 && isObject(answer?.outputs), `${String(tool!.tool)} on its own files answers {outputs}: exit ${String(r.status)}, ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  return Object.fromEntries(Object.entries(answer!.outputs as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
}

async function remadeFixtures(copy: string, scratch: string): Promise<void> {
  const { jobs } = await registered();
  const dir = join(copy, 'fixtures');
  const before = new Map(readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).map((f) => [f, readFileSync(join(dir, f))]));
  const fresh = new Map<string, string>();
  const rewrite = (old: string, now: string): void => {
    for (const [f, b] of before) if (b.toString('utf8') === old) writeFileSync(join(dir, f), now);
    fresh.set(old, now);
  };
  const boneMap = jobs.get('bone_map')!;
  const mapParams = paramsOf(boneMap.schema.params, boneMap.qualification.fixtures[0].params);
  for (const [f, b] of before) {
    const glb = f.replace(/\.bone_map\.json$/, '.glb');
    if (glb === f || !before.has(glb)) continue;
    const out = await toolRun(copy, scratch, 'bone_map', mapParams, { mesh: before.get(glb)!.toString('base64') });
    rewrite(b.toString('utf8'), out.bone_map!.toString('utf8'));
  }
  for (const kind of ['bone_map', 'retarget']) {
    const k = jobs.get(kind)!;
    for (const f of k.qualification.fixtures as Json[]) {
      const given = Object.fromEntries(Object.entries(f.inputs as Json).map(([n, v]) => [n, typeof v === 'string' ? fresh.get(v) ?? v : v]));
      const out = await toolRun(copy, scratch, kind, paramsOf(k.schema.params, f.params), encodedInputs(fixtureInputs(k.schema.inputs, given)));
      for (const [name, want] of Object.entries(f.expect as Json)) if (typeof want === 'string' && out[name]) rewrite(want, out[name]!.toString('utf8'));
    }
  }
}

export async function assetToolsWithBoneOptional(scratch: string, bone: string): Promise<string> {
  const copy = join(scratch, 'asset-tools');
  cpSync(ASSET_TOOLS, copy, { recursive: true });
  const file = join(copy, PROFILE_PATH);
  const profile = JSON.parse(readFileSync(file, 'utf8')) as Json;
  expect(profile.bones?.[bone]?.required, `the shipped humanoid profile marks ${bone} required: ${show(profile.bones?.[bone])}`).toBe(true);
  profile.bones[bone].required = false;
  writeFileSync(file, `${JSON.stringify(profile, null, 2)}\n`);
  await remadeFixtures(copy, scratch);
  const manifestPath = join(copy, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Json;
  manifest.digest = packageDigest(copy);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return copy;
}
