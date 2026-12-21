import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { accessSync, constants, existsSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { HERE, arr, blocked, copyOutput, obj, readJson, type JsonObject, type JsonValue, type NamedMesh, type Written } from './helpers.ts';

const READER = join(HERE, 'fixtures', 'read-import.gd');
const FREE_IMPORTER = join(homedir(), '.deepbuild', 'import-oracle', 'importer');
export const MANIFEST = join(HERE, 'manifest.json');
const homely = (path: string): string => path.replace(homedir(), '~');

export interface Shape { kind: string; size: number[] }
export interface Imported { levels: NamedMesh[]; materials: string[]; shapes: Shape[]; log: string }

const numbers = (v: JsonValue | undefined, what: string): number[] => arr(v, what).map(Number);

export function importHeadless(w: Written, project: string): Imported {
  try { accessSync(FREE_IMPORTER, constants.X_OK); } catch { blocked(`the free headless importer isn't linked at ${homely(FREE_IMPORTER)}. Unblock: link it to the importer's executable in your own install`); }
  copyOutput(w, project);
  writeFileSync(join(project, 'project.godot'), 'config_version=5\n\n[application]\n\nconfig/name="chest import"\n');
  const imported = spawnSync(FREE_IMPORTER, ['--headless', '--path', project, '--import'], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  const read = spawnSync(FREE_IMPORTER, ['--headless', '--path', project, '--script', READER, '--', 'res://asset.glb'], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  const line = (read.stdout ?? '').split('\n').find((l) => l.startsWith('READ '));
  const log = `${imported.stdout ?? ''}\n${imported.stderr ?? ''}`;
  if (!line) throw Error(`the free headless importer's scene can't be read back: ${log.slice(-1500)}\n${(read.stdout ?? '').slice(-800)}\n${(read.stderr ?? '').slice(-800)}`);
  const scene = obj(JSON.parse(line.slice(5)) as JsonValue, 'the imported scene');
  if (scene['error']) throw Error(`the free headless importer: ${String(scene['error'])}; its log: ${log.slice(-1500)}`);
  const meshes = arr(scene['meshes'], 'the imported meshes').map((m) => obj(m, 'an imported mesh'));
  return {
    levels: meshes.map((m) => ({ path: String(m['path']), triangles: Number(m['triangles']) })),
    materials: meshes.flatMap((m) => arr(m['materials'], 'a mesh\'s materials')).map((m) => obj(m, 'an imported material')).filter((m) => m['base_color_map'] === true).map((m) => String(m['name'])),
    shapes: arr(scene['bodies'], 'the imported bodies').flatMap((b) => arr(obj(b, 'a body')['shapes'], 'a body\'s shapes')).map((s) => obj(s, 'a shape')).map((s) => ({ kind: String(s['kind']), size: numbers(s['size'] ?? s['bounds'], 'a shape\'s size') })),
    log,
  };
}

function privateRunnerFolder(criterion: string): string {
  const manifest = readJson(MANIFEST);
  const name = String(obj(obj(manifest['criteria'], 'the manifest\'s criteria')[criterion], `the manifest's entry for ${criterion}`)['runner']);
  const entry = obj(obj(manifest['runners'], 'the manifest\'s runners')[name], `the manifest's runner ${name}`);
  const folder = process.env[String(entry['env'])] ?? String(entry['path']).replace(/^~/, homedir());
  if (!existsSync(join(folder, 'serve.mjs'))) blocked(`${criterion} needs the private runner manifest.json names, and ${homely(folder)} holds no serve.mjs. Unblock: put the private runner there, or name its folder in ${String(entry['env'])}`);
  return folder;
}

const started: ChildProcess[] = [];
afterAll(() => { for (const child of started.splice(0)) child.kill('SIGTERM'); });
function listening(folder: string): Promise<string> {
  const child = spawn(process.execPath, [join(folder, 'serve.mjs')], { cwd: folder, stdio: ['ignore', 'pipe', 'ignore'], env: Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'PORT')) });
  started.push(child);
  return new Promise((resolve, reject) => {
    let said = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      said += d;
      const url = /^listening (http:\/\/127\.0\.0\.1:\d+)\s*$/m.exec(said)?.[1];
      if (url) resolve(url);
    });
    child.on('exit', (code) => reject(Error(`BLOCKED: the private runner stopped with ${String(code)} before it listened: ${said.slice(-500)}; this is not a pass`)));
  });
}

export async function importThroughPrivateRunner(w: Written, criterion: string): Promise<Imported> {
  const url = await listening(privateRunnerFolder(criterion));
  const reply = await fetch(`${url}/blender-import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ params: { import: {} }, inputs: { file: w.file.toString('base64') } }) });
  const body = obj(await reply.json() as JsonValue, 'the private runner\'s answer');
  if (reply.status === 404) blocked(`the private runner holds no blender-import. Unblock: install the tool its README names for the blender profile`);
  if (reply.status !== 200) throw Error(`the private runner's import of ${w.profile.name}'s file failed: ${JSON.stringify(body).slice(0, 2000)}`);
  const given = obj(body['outputs'], 'the private runner\'s outputs')['report'];
  const report: JsonObject = typeof given === 'string' ? obj(JSON.parse(Buffer.from(given, 'base64').toString('utf8')) as JsonValue, 'the import report') : obj(given, 'the import report');
  return {
    levels: arr(report['lods'], 'the report\'s lods').flatMap((l) => numbers(obj(l, 'a LOD row')['triangles'], 'a LOD row\'s triangles').map((triangles, k) => ({ path: `LOD${k}`, triangles }))),
    materials: arr(report['materials'], 'the report\'s materials').map(String),
    shapes: arr(report['shapes'], 'the report\'s shapes').map((s) => obj(s, 'a shape')).map((s) => ({ kind: String(s['kind']), size: s['size'] === undefined ? [] : numbers(s['size'], 'a shape\'s size') })),
    log: String(report['log'] ?? ''),
  };
}
