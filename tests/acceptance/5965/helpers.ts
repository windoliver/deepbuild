import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { openAsks } from '../../../packages/asks/src/index.ts';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { openExtensionHost, openTrust, packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { openRecord } from '../../../packages/record/src/index.ts';
import { openSupervisor } from '../../../packages/supervisor/src/index.ts';
import { REPO, placeEngine, removeTempFolders, tempFolder } from './engine.ts';
import { PRESET, PROJECT, hashesOf, writeFiles, type Files, type Hashed } from './projects.ts';

const PACKAGE = join(REPO, 'packages', 'checks', 'game-project');
const ID = 'deepbuild/game-project';
const KIND = 'game.build';
export const TIMEOUT = 5_400_000;
const DEADLINE = 900_000;

const closing: { close(): Promise<void> }[] = [];
afterAll(async () => {
  for (const open of closing.splice(0).reverse()) await open.close();
  removeTempFolders();
}, 120_000);

export function useTempHome(): string {
  const home = tempFolder('home');
  process.env['HOME'] = home;
  if (homedir() !== home) throw Error('BLOCKED: this worker\'s HOME doesn\'t reach os.homedir(); run the suite in the forks pool');
  return home;
}

export interface Opened { home: string; host: ExtensionHost; started: string[] }
export async function openHost(home: string): Promise<Opened> {
  const deep = join(home, '.deepbuild');
  mkdirSync(deep, { recursive: true });
  const dir = tempFolder('hub');
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  const started: string[] = [];
  const start = supervisor.start.bind(supervisor);
  supervisor.start = (spec) => {
    started.push(spec.argv.join(' '));
    return start(spec);
  };
  expect(existsSync(join(PACKAGE, 'deepbuild.json')), `the release package ${ID} is in packages/checks/game-project/`).toBe(true);
  const { version } = JSON.parse(readFileSync(join(PACKAGE, 'deepbuild.json'), 'utf8')) as { version: string };
  const host = await openExtensionHost({
    record, asks, supervisor, now: Date.now, home: deep,
    trust: await openTrust({ record, now: Date.now }),
    evidence: await openEvidenceStore({ root: join(dir, 'evidence'), now: Date.now }),
    release: [{ id: ID, version, digest: packageDigest(PACKAGE) }],
  });
  closing.push(host);
  await host.ready();
  const installed = await host.install({ from: PACKAGE, builtBy: null });
  expect((await host.check(installed)).reasons, `${ID} passes its conformance`).toEqual([]);
  const load = await host.load(installed);
  expect(load.status === 'loaded' && load.place, `${ID} loads in the hub: ${JSON.stringify(load)}`).toBe('hub');
  return { home, host, started };
}

export async function openHostWithTheEngine(): Promise<Opened> {
  const home = useTempHome();
  placeEngine(home);
  return openHost(home);
}
export function openedOnce(open: () => Promise<Opened>): () => Promise<Opened> {
  let opened: Promise<Opened> | undefined;
  return () => (opened ??= open());
}

export interface Receipt {
  engine: { version: string; sha256: string };
  project: string;
  preset: string;
  inputs: Hashed[];
  steps: { step: string; ended: string }[];
  package: { sha256: string; bytes: number } | null;
}
export interface Built { verdict: string; messages: string[]; readout: string[]; imports: number; exports: number; told: string }
export async function build(opened: Opened, checkout: string, deadline = DEADLINE): Promise<Built> {
  const before = opened.started.length;
  const spec = { kind: KIND, runner: ID, inputs: [], depth: 'job', oracle: 'code' as const, contract: null, build: { project: PROJECT, preset: PRESET } };
  const { verdict, cause, result } = await opened.host.judgeCheck(KIND, spec, { checkout, deadline });
  const started = opened.started.slice(before);
  const messages = result.failures.map((failure) => failure.message);
  return {
    verdict, messages, readout: result.readout ?? [],
    imports: started.filter((argv) => /(^|\s)--import(\s|$)/.test(argv)).length,
    exports: started.filter((argv) => /(^|\s)--export-/.test(argv)).length,
    told: `${verdict}, ${String(cause)}: ${JSON.stringify({ messages, readout: result.readout }).slice(0, 3000)}`,
  };
}

export function receiptOf(built: Built): Receipt {
  expect(built.readout.length, `the readout is one line, the receipt: ${built.told}`).toBe(1);
  return JSON.parse(built.readout[0]!) as Receipt;
}

export function expectAMessage(built: Built, what: string, ...holds: (string | RegExp)[]): void {
  const found = built.messages.some((message) => holds.every((want) => (typeof want === 'string' ? message.includes(want) : want.test(message))));
  expect(found, `one failure ${what}: ${built.told}`).toBe(true);
}

export function checkoutOf(files: Files, order?: string[]): string {
  const checkout = tempFolder('checkout');
  writeFiles(checkout, { 'README.md': 'A small game.\n' });
  writeFiles(join(checkout, PROJECT), files, order);
  return checkout;
}

export const buildsFolder = (home: string): string => join(home, '.deepbuild', 'builds');
export const packagesIn = (home: string): string[] => (existsSync(buildsFolder(home)) ? readdirSync(buildsFolder(home)) : []);
export const projectInputs = (checkout: string): Hashed[] => hashesOf(join(checkout, PROJECT)).filter((file) => !file.path.startsWith('.godot/'));
