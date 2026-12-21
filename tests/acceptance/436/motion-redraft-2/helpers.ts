import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect } from 'vitest';
import { brief, isObject, run, sha256 } from '../../1938/helpers.ts';
import type { JsonObject, JsonValue } from './fixtures.ts';
import type { Sample } from './judges.ts';

for (const key of Object.keys(process.env)) if (key.startsWith('GIT_')) delete process.env[key];

export const AC = { 9: 'AC9 #436.8637c528', 14: 'AC14 #436.f092a58c' } as const;
export const TIMEOUT = 3_600_000;
export type Planted = 'sequence_drops_every_other_frame';

const DOC = '01JB0436M00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES: JsonObject[] = [
  { pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 },
];

export const presentCall = (document: JsonObject): JsonObject => ({ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] });
export const geometryCall: JsonObject = { call: 'geometry', doc: DOC, t: '0s' };
export const exportCall = (out: string, gltf: JsonObject): JsonObject =>
  ({ call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { ...gltf, keep: { ids: 'extras' } } });
export const scenarioOf = (evidence: string, calls: JsonObject[], more: JsonObject = {}): JsonObject =>
  ({ evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1280, 720] } }, docs: { [DOC]: { panel: 'main' } }, ...more, calls });

export function presented(reply: JsonObject | undefined, what: string): void {
  const errors = (Array.isArray(reply?.['issues']) ? reply['issues'] : []).filter((i) => isObject(i) && i['severity'] === 'error');
  expect({ outcome: reply?.['outcome'], errors }, `${what} is presented with no error: ${brief(reply, 3000)}`).toEqual({ outcome: 'presented', errors: [] });
}

export const registriesCall: JsonObject = { call: 'registries' };
export interface Profile { name: string; rules: JsonObject }
export function shippedProfiles(reply: JsonObject | undefined): { profiles: Profile[]; registries: string[] } {
  const registries = (Array.isArray(reply!['registries']) ? reply!['registries'] : []).filter(isObject);
  const profiles = registries.flatMap((r) => (Array.isArray(r['entries']) ? r['entries'] : []).filter(isObject))
    .flatMap((e) => (isObject(e['value']) && 'format' in e['value'] && 'sequences' in e['value'] ? [{ name: String(e['name']), rules: e['value'] }] : []));
  return { profiles, registries: registries.map((r) => String(r['name'])).filter((name) => name.startsWith('profile.')) };
}
export function presentedThenMorphTargetProfile(bin: string, evidence: string, document: JsonObject, what: string): string {
  const [shown, listed] = run(bin, scenarioOf(evidence, [presentCall(document), registriesCall]));
  presented(shown, what);
  const { profiles, registries } = shippedProfiles(listed);
  const found = profiles.find(({ rules }) => rules['sequences'] === 'morph_targets' && rules['format'] === 'glb' && rules['units'] === 'm');
  expect(found, `the registries serve a shipped engine export profile with format: glb, units: m and sequences: morph_targets; the profile registries are ${registries.join(', ') || 'none'} and their engine export profiles ${profiles.map((p) => `${p.name} (sequences: ${String(p.rules['sequences'])})`).join(', ') || 'none'}`).toBeDefined();
  return found!.name;
}

export function writtenGlb(reply: JsonObject | undefined, output: string, file: string): Buffer {
  expect(reply?.['outcome'], `${output} is exported: ${brief(reply, 3000)}`).toBe('exported');
  const outputs = isObject(reply!['receipt']) && isObject(reply!['receipt']['outputs']) ? reply!['receipt']['outputs'] : {};
  const row = isObject(outputs[output]) ? outputs[output] : {};
  expect(existsSync(file), `the export wrote outputs.${output}'s file: ${brief(outputs)}`).toBe(true);
  const bytes = readFileSync(file);
  expect(row['file'], `receipt.outputs.${output}.file is the written file's SHA-256`).toBe(sha256(bytes));
  return bytes;
}

const RUNNER = process.env['DEEP_PRIVATE_RUNNER'] ?? join(homedir(), '.deepbuild', 'private-runner');
const SAMPLER = 'gltf-sample@5.3.0';
const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}; this is not a pass`); };

function firstLine(child: ChildProcess): Promise<string> {
  return new Promise((resolve) => {
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; if (out.includes('\n')) resolve(out.split('\n')[0]!); });
    child.once('error', (e) => resolve(e.message));
    child.once('exit', (code) => resolve(`${out}exit ${String(code)}`));
  });
}

export async function importedAt(glb: Buffer, times: number[], rate: number): Promise<Sample[]> {
  if (!existsSync(join(RUNNER, 'serve.mjs'))) blocked('no private runner is installed (its serve.mjs is missing)');
  const child = spawn(process.execPath, [join(RUNNER, 'serve.mjs')], { cwd: RUNNER, stdio: ['ignore', 'pipe', 'ignore'] });
  const gone = new Promise<void>((resolve) => { child.once('exit', () => resolve()); child.once('error', () => resolve()); });
  try {
    const line = await firstLine(child);
    const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line)?.[1] ?? blocked(`the private runner didn't start: ${line}`);
    const report = (await (await fetch(`${url}/report`)).json()) as { capabilities?: string[] };
    if (!report.capabilities?.includes(SAMPLER)) blocked(`the private runner doesn't hold ${SAMPLER}`);
    const answer = await fetch(`${url}/gltf-sample`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ params: { times, rate }, inputs: { glb: glb.toString('base64') } }) });
    const body = (await answer.json()) as { outputs?: { samples: string }; error?: string };
    expect(body.outputs, `the importer reads the exported file: ${String(answer.status)} ${String(body.error)}`).toBeDefined();
    const read = JSON.parse(Buffer.from(body.outputs!.samples, 'base64').toString('utf8')) as { samples: { t: number; objects: Sample['meshes'] }[] };
    expect(read.samples.map((s) => s.t), 'the importer answers every asked time').toEqual(times);
    return read.samples.map((s) => ({ t: s.t, meshes: s.objects }));
  } finally {
    child.kill('SIGTERM');
    await gone;
  }
}

export { brief, isObject, run, type JsonObject, type JsonValue };
