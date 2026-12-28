import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import { present, presented, runShow, scenarioOf, type JsonObject } from '../169/helpers.ts';
import { webExport } from '../172/helpers.ts';
import {
  PLAYTEST_DIR, PLAYTEST_ID, SEED, WON, blocked, playInput, played, runPlaytest, runSeed, scalar, show, tempDir,
  type CheckResult, type Hub, type Obj, type Pool,
} from '../184/helpers.ts';
import { pngFrames } from '../501/helpers.ts';
import { closeBundle, fallbackFailures, fallbackOf, openBundle, webReceipt, type Opened } from '../1040/helpers.ts';
import { bundleBytes, manifestOf } from '../1042/helpers.ts';
import { canon, type Handed, type Json, type JsonMap } from './judges.ts';
import { ARROW, FILM_STEPS, LAST_FRAME, MAZE_DOC } from './maze.ts';

export { FULL, useFileTemp, useShow } from '../169/helpers.ts';
export { Pool, TIMEOUT, driveBin, macOnly, none } from '../184/helpers.ts';
export { useBrowsers } from '../1040/helpers.ts';
export type { JsonObject, Opened };

export const AC = '#1046.07e414c3';
export const RUNS = 3;
export const RUN_SEEDS = Array.from({ length: RUNS }, (_, run) => runSeed(SEED, run));

const HOMEBREW_RUSTUP = '/opt/homebrew/opt/rustup/bin';
if (existsSync(HOMEBREW_RUSTUP) && !(process.env['PATH'] ?? '').split(':').includes(HOMEBREW_RUSTUP)) process.env['PATH'] = `${HOMEBREW_RUSTUP}:${process.env['PATH'] ?? ''}`;

export function shared<T>(make: () => Promise<T> | T): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= Promise.resolve().then(make));
}

const documents = new Map<string, JsonObject>();
const bundleDocuments = new Map<string, JsonObject>();
const handed: Handed[] = [];

export function keepDocument(document: JsonObject): string {
  const piece = `${String(document['id'])}@1`;
  documents.set(piece, document);
  return piece;
}

export function documentInBundle(folder: string, what: string): JsonObject {
  const manifest = manifestOf(folder, what);
  const named = manifest.raw['document'];
  if (typeof named !== 'string') return blocked(`${what}: its index page names no document`);
  return JSON.parse(bundleBytes(folder, manifest, named, what).toString('utf8')) as JsonObject;
}

export function keepBundle(receipt: JsonObject, folder: string, what: string): void {
  bundleDocuments.set(canon(receipt), documentInBundle(folder, what));
}

const refused = (message: string): Obj => ({ ok: false, error: { code: 'refused', message } });

const hubReplica = (pool: Pool) => async (call: Obj): Promise<Obj> => {
  const { call: _name, piece, subject, ...run } = call;
  const named = String(piece);
  const whole = subject === undefined || subject === null;
  const document = whole ? documents.get(named) : bundleDocuments.get(canon((subject as JsonMap)['export']));
  const reply = document !== undefined
    ? await pool.play({ ...run, document }, named)
    : refused(whole ? `this test's hub keeps no document ${named}` : `this test's hub keeps no web player bundle for the subject handed with ${named}`);
  handed.push({ call: call as JsonMap, reply: reply as JsonMap });
  return reply;
};

const closers: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
}, 120_000);

export async function openHub(pool: Pool): Promise<Hub> {
  const hostEntry = await import('../../../packages/extension-host/src/index.ts');
  const { openRecord } = await import('../../../packages/record/src/index.ts');
  const { openAsks } = await import('../../../packages/asks/src/index.ts');
  const { openSupervisor } = await import('../../../packages/supervisor/src/index.ts');
  const dir = tempDir('hub1046');
  const home = join(dir, 'deepbuild');
  mkdirSync(home, { recursive: true });
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  const trust = await hostEntry.openTrust({ record, now: Date.now });
  if (!existsSync(join(PLAYTEST_DIR, 'deepbuild.json'))) blocked('the playtest extension (packages/checks/playtest, #184) is not in this checkout');
  const manifest = JSON.parse(readFileSync(join(PLAYTEST_DIR, 'deepbuild.json'), 'utf8')) as Obj;
  const release = [{ id: PLAYTEST_ID, version: String(manifest['version']), digest: hostEntry.packageDigest(PLAYTEST_DIR) }];
  const host = await hostEntry.openExtensionHost({
    record, asks, supervisor, trust, home, release, now: Date.now, replica: hubReplica(pool),
  } as unknown as Parameters<typeof hostEntry.openExtensionHost>[0]) as unknown as Obj;
  closers.push(async () => {
    await host['close']().catch(() => undefined);
    await supervisor.close().catch(() => undefined);
    await record.close().catch(() => undefined);
  });
  await host['ready']();
  const installed = await host['install']({ from: PLAYTEST_DIR, builtBy: null, grant: { docs: [MAZE_DOC] } });
  const conformance = await host['check'](installed);
  expect(conformance.passed, `${PLAYTEST_ID} passes conformance: ${show(conformance)}`).toBe(true);
  const load = await host['load'](installed);
  expect(load.status === 'loaded' && load.place, `${PLAYTEST_ID} loads in the hub: ${show(load)}`).toBe('hub');
  return { host, player: null };
}

export async function logicBotRun(pool: Pool, document: JsonObject, bot: JsonObject): Promise<JsonObject[]> {
  const what = 'the logic-bot run the MP4 is of';
  const reply = played(await pool.play({ document, seed: RUN_SEEDS[0], span: { steps: FILM_STEPS }, bot, values: [WON], frames: [] }, what), what);
  const won = reply['values'][WON] as unknown[];
  const entries = reply['entries'] as Obj[];
  const pressed = entries.map((entry) => (entry['control'] === ARROW && entry['writer'] === 'bot' ? entry['value'] : null));
  if (scalar(won[won.length - 1]) !== 1 || pressed.length === 0 || pressed.includes(null)) {
    blocked(`${what}: the route bot didn't press ${ARROW} to won in ${FILM_STEPS} steps; it pressed ${show(pressed)} and won ends ${show(won[won.length - 1])}`);
  }
  return entries.map((entry) => ({ t: entry['t'], seq: entry['seq'], control: entry['control'], value: entry['value'], writer: 'you', player: 1 }));
}

function receiptOf(reply: JsonObject | undefined, what: string): JsonObject {
  expect(reply?.['outcome'], `${what} is exported: ${show(reply, 2000)}`).toBe('exported');
  const receipt = reply?.['receipt'];
  if (typeof receipt !== 'object' || receipt === null || Array.isArray(receipt)) return blocked(`${what}: the export answers no receipt: ${show(reply, 600)}`);
  return receipt;
}

export interface Exports { bundle: string; web: JsonObject; mp4: string; video: JsonObject; png: string; still: JsonObject }

export function exportMaze(bin: string, evidence: string, document: JsonObject, track: JsonObject[], folder: string): Exports {
  const doc = String(document['id']);
  const bundle = join(folder, 'bundle');
  const mp4 = join(folder, 'run.mp4');
  const stills = join(folder, 'last-frame');
  const replies = runShow(bin, scenarioOf({
    evidence, docs: [doc], calls: [
      present(doc, document),
      webExport(doc, bundle),
      { call: 'export', doc, out: mp4, video: { codec: 'h264' }, track },
      { call: 'export', doc, out: stills, video: { codec: 'png_seq' }, range: { still: { t: LAST_FRAME } }, track },
    ],
  }), "the maze's exports");
  presented(replies[0], "the maze's document");
  const web = receiptOf(replies[1], "the maze's web export");
  const video = receiptOf(replies[2], 'the MP4 of the logic-bot run');
  const still = receiptOf(replies[3], "the still of the run's last frame");
  if (!existsSync(mp4) || readFileSync(mp4).subarray(4, 8).toString('latin1') !== 'ftyp') blocked(`the export of the logic-bot run wrote no MP4 at its out`);
  const frames = pngFrames(stills, "the still of the run's last frame");
  if (frames.length !== 1) blocked(`the still export wrote ${frames.length} PNG files, not the one of the run's last frame`);
  keepBundle(web, bundle, "the maze's web player bundle");
  return { bundle, web, mp4, video, png: stills, still };
}

export async function pageOpenedWithWebGpuOff(exports: Exports, keep: (opened: Opened) => Opened): Promise<string> {
  const what = "the maze's web export";
  const receipt = webReceipt({ outcome: 'exported', receipt: exports.web }, what);
  const fallback = fallbackOf(exports.bundle, receipt, what);
  const opened = keep(await openBundle(exports.bundle, { webgpu: false }));
  const failures = await fallbackFailures(opened, receipt, fallback, 'WebGPU switched off', what);
  const page = (await opened.tab.pathname()).replace(/^\/+/, '');
  await closeBundle(opened);
  expect(failures, `${what}, opened with WebGPU off, shows its fallback page and never starts the player`).toEqual([]);
  return page;
}

export interface Subject { export: JsonObject; page?: string }
export interface Ran { result: CheckResult; handed: Handed[] }

export async function playtestOf(hub: Hub, piece: string, bot: JsonObject, subject?: Subject): Promise<Ran> {
  const before = handed.length;
  const result = await runPlaytest(hub, playInput(piece, [bot], { runs: RUNS, ...(subject === undefined ? {} : { subject }) }));
  return { result, handed: handed.slice(before) };
}

export const asJson = (subject: Subject): Json => subject as unknown as Json;
