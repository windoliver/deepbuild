import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openExtensionHost, openTrust, packageDigest } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { REPO, tempFolder } from '../5965/engine.ts';
import { build, type Built, type Opened } from '../5965/helpers.ts';
import { zipName, type Row } from './engines.ts';

export const PACKAGE = join(REPO, 'packages', 'checks', 'game-project');
export const BEFORE_THE_CHANGE = 'c045b57061';
const ID = 'deepbuild/game-project';
const EVIDENCE = join(REPO, 'docs', 'evidence', '6021');

const closing: { close(): Promise<void> }[] = [];
afterAll(async () => {
  for (const open of closing.splice(0).reverse()) await open.close();
}, 120_000);

export interface Tapped extends Opened { printed: string[]; exported: Buffer[]; unheard: string[] }
export interface Heard extends Built { printed: string[]; exported: Buffer[]; unheard: string[] }

export async function openHostFrom(home: string, folder: string): Promise<Tapped> {
  const deep = join(home, '.deepbuild');
  mkdirSync(deep, { recursive: true });
  const dir = tempFolder('hub');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const started: string[] = [], printed: string[] = [], exported: Buffer[] = [], unheard: string[] = [];
  const heard = new Map<string, { chunks: Buffer[]; exportsTo: string | undefined }>();
  const start = supervisor.start.bind(supervisor);
  supervisor.start = (spec) => {
    started.push(spec.argv.join(' '));
    const at = spec.argv.findIndex((arg) => /^--export-/.test(arg));
    const exportsTo = at === -1 || spec.argv[at + 2] === undefined ? undefined : resolve(spec.cwd, spec.argv[at + 2]!);
    const output = spec.output;
    if (!output) {
      unheard.push(spec.argv.join(' '));
      return start(spec);
    }
    const chunks: Buffer[] = [];
    heard.set(spec.run, { chunks, exportsTo });
    return start({ ...spec, output: { stdout: output.stdout, stderr: (chunk) => { chunks.push(Buffer.from(chunk)); output.stderr(chunk); } } });
  };
  const wait = supervisor.wait.bind(supervisor);
  supervisor.wait = async (run) => {
    const exit = await wait(run);
    const tap = heard.get(run);
    if (tap) {
      heard.delete(run);
      printed.push(...Buffer.concat(tap.chunks).toString('utf8').split('\n').map((line) => line.trim()).filter((line) => /ERROR/.test(line)));
      if (tap.exportsTo && existsSync(tap.exportsTo)) exported.push(readFileSync(tap.exportsTo));
    }
    return exit;
  };
  expect(existsSync(join(folder, 'deepbuild.json')), `the release package ${ID} is in ${folder}`).toBe(true);
  const { version } = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as { version: string };
  const host = await openExtensionHost({
    record, asks, supervisor, now: Date.now, home: deep,
    trust: await openTrust({ record, now: Date.now }),
    evidence: await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now }),
    release: [{ id: ID, version, digest: packageDigest(folder) }],
  });
  closing.push(host);
  await host.ready();
  const installed = await host.install({ from: folder, builtBy: null });
  expect((await host.check(installed)).reasons, `${ID} passes its conformance`).toEqual([]);
  const load = await host.load(installed);
  expect(load.status === 'loaded' && load.place, `${ID} loads in the hub: ${JSON.stringify(load)}`).toBe('hub');
  return { home, host, started, printed, exported, unheard };
}

export function atHome(home: string): void {
  process.env['HOME'] = home;
  if (homedir() !== home) throw Error('BLOCKED: this worker\'s HOME doesn\'t reach os.homedir(); run the suite in the forks pool');
}

export async function buildHeard(opened: Tapped, checkout: string, deadline?: number): Promise<Heard> {
  atHome(opened.home);
  const from = { printed: opened.printed.length, exported: opened.exported.length, unheard: opened.unheard.length };
  const built = await build(opened, checkout, deadline);
  return { ...built, printed: opened.printed.slice(from.printed), exported: opened.exported.slice(from.exported), unheard: opened.unheard.slice(from.unheard) };
}

export function basePackage(): string {
  const into = tempFolder('before-the-change');
  const archive = spawnSync('git', ['-C', REPO, 'archive', '--format=tar', BEFORE_THE_CHANGE, 'packages/checks/game-project'], { maxBuffer: 256 * 1024 * 1024 });
  if (archive.status !== 0) throw Error(`BLOCKED: this clone can't give the package as it was before the change, at ${BEFORE_THE_CHANGE}: ${archive.error?.message ?? archive.stderr.toString('utf8').slice(-1000)}`);
  const untar = spawnSync('tar', ['-x', '-C', into], { input: archive.stdout, maxBuffer: 16 * 1024 * 1024 });
  if (untar.status !== 0) throw Error(`BLOCKED: tar couldn't unpack the package as it was before the change: ${untar.stderr.toString('utf8').slice(-1000)}`);
  return join(into, 'packages', 'checks', 'game-project');
}

const filesUnder = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder, { withFileTypes: true, recursive: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)) : []);
const unescaped = (text: string): string => text.replace(/\\(["'\\])/g, '$1');

export function plantedPin(onTheHost: Row, named: Row): string {
  const folder = join(tempFolder('planted-pin'), 'game-project');
  cpSync(PACKAGE, folder, { recursive: true });
  const found = { zip: 0, sha256: 0 };
  for (const file of filesUnder(folder)) {
    const text = readFileSync(file, 'utf8');
    const zips = text.split(zipName(onTheHost)), shas = zips.join(zipName(named)).split(onTheHost.sha256);
    found.zip += zips.length - 1;
    found.sha256 += shas.length - 1;
    if (zips.length > 1 || shas.length > 1) writeFileSync(file, shas.join(named.sha256));
  }
  if (!found.zip || !found.sha256) throw Error(`BLOCKED: no file of ${ID} names ${zipName(onTheHost)} and its SHA-256 as text (${found.zip} and ${found.sha256} times), so a pin naming ${zipName(named)} can't be planted in its place`);
  const manifest = JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Record<string, unknown>;
  manifest['digest'] = packageDigest(folder);
  writeFileSync(join(folder, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return folder;
}

export function whereListed(line: string): string[] {
  const holds = (file: string): boolean => {
    const text = readFileSync(file, 'utf8');
    return text.includes(line) || unescaped(text).includes(line);
  };
  return [
    ...(filesUnder(PACKAGE).some(holds) ? [] : [`no file of ${ID} lists it`]),
    ...(filesUnder(EVIDENCE).some(holds) ? [] : ['no lane reading in docs/evidence/6021/ shows it']),
  ];
}

export function expectNoLineDroppedUnlisted(heard: Heard): void {
  expect(heard.unheard, 'every step the check starts gives its output to the supervisor\'s stream').toEqual([]);
  expect(['PASS', 'FAIL'], heard.told).toContain(heard.verdict);
  const dropped = heard.printed.flatMap((line) => {
    if (heard.messages.some((message) => message.includes(line))) return [];
    const missing = whereListed(line);
    return missing.length ? [`${line} (${missing.join('; ')})`] : [];
  });
  expect(dropped, `each line the engine printed in the sandbox fails the build or is listed as the engine's own: ${heard.told}`).toEqual([]);
}
