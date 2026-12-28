import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, vi } from 'vitest';
import {
  RUN_PARTS, SEEK_STEPS, canonicalTextProblems, countedModules, isObject, ladderName, linesTogether, nonZero, usesOf,
  type Batches, type CoverageEntry, type Interfaces, type JsonObject, type JsonValue, type LadderName, type ModuleRow, type RowRead, type RunPart, type RunRead, type Stored, type Uses,
} from './judges.ts';

export type { JsonObject, JsonValue } from './judges.ts';

vi.setConfig({ testTimeout: 3_600_000, hookTimeout: 3_600_000 });

export const AC = {
  1: 'AC1 #945.f842afe9',
  2: 'AC2 #945.1fc7c892',
  3: 'AC3 #945.670b0e0d',
  4: 'AC4 #945.95666b27',
  5: 'AC5 #945.ab101d8f',
  6: 'AC6 #945.0ce0018c',
} as const;
export const TASTE_CRITERION = '#945.0ce0018c';

const HERE = dirname(fileURLToPath(import.meta.url));
export const SUITE = HERE;
export const REPO = join(HERE, '..', '..', '..');
export const FIXTURES = join(HERE, 'fixtures');
export const INSTALLED_GALLERY = join(REPO, 'crates', 'deep-show', 'gallery');
export const FLICKS = 705_600_000;
export const HEX64 = /^[0-9a-f]{64}$/;
export const HEX16 = /^[0-9a-f]{16}$/;
const RUN_DEADLINE_MS = 3_000_000;
const BUILD_DEADLINE_MS = 3_500_000;

export const PLANTED = {
  gradeAsWritten: 'ladder_grade_as_written',
  corpusPlaysNothing: 'corpus_plays_nothing',
  verifiedByExit: 'verified_by_exit',
  smallestByNumber: 'ladder_smallest_by_number',
  hostClock: 'logic_reads_wall_clock',
  webSystemsSwapped: 'web_systems_swapped',
} as const;
export const PLANTED_KIND_FEATURE = 'test-ladder-kind';
export const PLANTED_KIND = 'logic.unused@1';
export const CROSS_MACHINE_ASK = '#1090';
export const WEB_ASK = '#172';

export const homeAsTilde = (text: string): string => text.split(homedir()).join('~').split(realpathSync(tmpdir())).join('<tmp>').split(tmpdir()).join('<tmp>').split(resolve(REPO)).join('<checkout>');
export const show = (value: unknown, most = 1200): string => homeAsTilde(JSON.stringify(value) ?? String(value)).slice(0, most);
export const sha256 = (bytes: Buffer | string): string => createHash('sha256').update(bytes).digest('hex');

export function blocked(reason: string): never {
  return expect.fail(`BLOCKED: ${homeAsTilde(reason)}; this is not a pass`);
}
export function inconclusive(reason: string): never {
  return expect.fail(`INCONCLUSIVE: ${homeAsTilde(reason)}; this is not a pass`);
}
export function none(failures: readonly string[], what: string): void {
  expect(failures.map(homeAsTilde), `${what}:\n  ${failures.slice(0, 40).map(homeAsTilde).join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], named: readonly string[], what: string): void {
  expect(failures.length, `${what}: the check fails the wrong program`).toBeGreaterThan(0);
  const naming = failures.filter((f) => named.every((n) => f.includes(n)));
  expect(naming.length, `${what}: a failure names ${named.join(' and ')}; the failures: ${failures.slice(0, 8).map(homeAsTilde).join(' | ')}`).toBeGreaterThan(0);
}
export function obj(value: JsonValue | undefined, what: string): JsonObject {
  if (!isObject(value)) return expect.fail(`${what} is an object, got ${show(value ?? null, 600)}`);
  return value;
}
export function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  if (!Array.isArray(value)) return expect.fail(`${what} is a list, got ${show(value ?? null, 600)}`);
  return value;
}
export function str(value: JsonValue | undefined, what: string): string {
  if (typeof value !== 'string') return expect.fail(`${what} is text, got ${show(value ?? null, 600)}`);
  return value;
}
export function int(value: JsonValue | undefined, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return expect.fail(`${what} is a whole number, got ${show(value ?? null, 600)}`);
  return value;
}

export function once<T>(make: () => T): () => T {
  let made: { value: T } | { thrown: unknown } | undefined;
  return () => {
    if (!made) {
      try { made = { value: make() }; } catch (thrown) { made = { thrown }; }
    }
    if ('thrown' in made) throw made.thrown;
    return made.value;
  };
}

const temporary: string[] = [];
export function useTemp(): (tag: string) => string {
  afterAll(() => { for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true }); });
  return (tag) => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-945-${tag}-`)));
    temporary.push(dir);
    return dir;
  };
}

const SUPPLIED_BIN_DIR = process.env['DEEP_BIN_DIR'];
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const CARGO_ENV: NodeJS.ProcessEnv = {
  CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
  CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  ...(existsSync(RUSTUP_BIN) && !(process.env['PATH'] ?? '').split(':').includes(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
};

function cargoBuild(args: string[]): string {
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_DEADLINE_MS, killSignal: 'SIGKILL', env: { ...process.env, ...CARGO_ENV } });
  if (built.error) return `cargo could not run: ${built.error.message}`;
  if (built.status !== 0) return `cargo ${args.join(' ')} failed:\n${homeAsTilde(built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(line)).join('\n').slice(-3000)}`;
  return '';
}
function executable(path: string): string {
  try { accessSync(path, constants.X_OK); return ''; } catch { return `${homeAsTilde(path)} is missing or not executable`; }
}
const showBinary = once((): string => {
  if (SUPPLIED_BIN_DIR !== undefined) {
    const path = join(resolve(SUPPLIED_BIN_DIR), 'deep-show');
    const missing = executable(path);
    if (missing) blocked(`the binary deep-show isn't there (DEEP_BIN_DIR): ${missing}`);
    return path;
  }
  const failed = cargoBuild(['build', '--locked', '--bin', 'deep-show']);
  if (failed) blocked(`the binary deep-show isn't built (cargo build --locked --bin deep-show): ${failed}`);
  const path = join(TARGET_DIR, 'debug', 'deep-show');
  const missing = executable(path);
  if (missing) blocked(`the binary deep-show isn't there: ${missing}`);
  return path;
});
const logicBinary = once((): string => {
  if (SUPPLIED_BIN_DIR !== undefined) {
    const path = join(resolve(SUPPLIED_BIN_DIR), 'deep-logic');
    const missing = executable(path);
    if (missing) blocked(`the binary deep-logic isn't there (DEEP_BIN_DIR): ${missing}`);
    return path;
  }
  const failed = cargoBuild(['build', '--locked', '--bin', 'deep-logic']);
  if (failed) blocked(`the binary deep-logic isn't built (cargo build --locked --bin deep-logic): ${failed}`);
  const path = join(TARGET_DIR, 'debug', 'deep-logic');
  const missing = executable(path);
  if (missing) blocked(`the binary deep-logic isn't there: ${missing}`);
  return path;
});
export const showBin = (): string => showBinary();
export const logicBin = (): string => logicBinary();

export function plantedKindShow(keep: string): string {
  const failed = cargoBuild(['build', '--locked', '--bin', 'deep-show', '--features', 'test-ladder-kind']);
  expect(failed, `deep-show builds with the Cargo feature ${PLANTED_KIND_FEATURE} (README: Planted programs)`).toBe('');
  const path = join(keep, 'deep-show-test-ladder-kind');
  copyFileSync(join(TARGET_DIR, 'debug', 'deep-show'), path);
  return path;
}

const ALPHA = { id: 'sess-alpha', thread: 'thread-alpha', name: 'agent alpha', process: { pid: 4100, start: 1_000 } };
const SESSIONS: JsonObject = { [ALPHA.id]: { thread: ALPHA.thread, name: ALPHA.name, process: ALPHA.process } };
const PROCESSES: JsonObject[] = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }];
const PANELS: JsonObject = { main: { rect: [0, 0, 1280, 720] } };
export const DOC = '01JD945D000000000000000001';

export interface World {
  gallery?: string;
  corpusRuns?: readonly JsonObject[];
  scenarioPlanted?: string;
  startupPlanted?: string;
  evidence?: string;
  bin?: string;
  home?: string;
}

let sharedHome = '';
let sharedEvidence = '';
function scratch(): { home: string; evidence: string } {
  if (!sharedHome) {
    sharedHome = realpathSync(mkdtempSync(join(tmpdir(), 'deep-945-home-')));
    sharedEvidence = realpathSync(mkdtempSync(join(tmpdir(), 'deep-945-evidence-')));
    temporary.push(sharedHome, sharedEvidence);
  }
  return { home: sharedHome, evidence: sharedEvidence };
}

export function runShow(calls: JsonObject[], world: World, what: string): JsonObject[] {
  const bin = world.bin ?? showBin();
  const { home, evidence } = scratch();
  const scenario: JsonObject = {
    evidence: world.evidence ?? evidence, sessions: SESSIONS, processes: PROCESSES, panels: PANELS, docs: { [DOC]: { panel: 'main' } },
    ...(world.gallery ? { gallery: world.gallery } : {}),
    ...(world.corpusRuns ? { corpus_runs: [...world.corpusRuns] } : {}),
    ...(world.scenarioPlanted ? { planted: world.scenarioPlanted } : {}),
    calls,
  };
  const args = ['run', ...(world.startupPlanted ? ['--planted', world.startupPlanted] : [])];
  const label = `${what}: deep-show ${args.join(' ')}${world.scenarioPlanted ? ` with the scenario's planted ${world.scenarioPlanted}` : ''}`;
  const ran = spawnSync(bin, args, { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: RUN_DEADLINE_MS, killSignal: 'SIGKILL', env: { ...process.env, HOME: world.home ?? home } });
  const timedOut = ran.error !== undefined && (ran.error as NodeJS.ErrnoException).code === 'ETIMEDOUT';
  expect(timedOut, `${label} finished within its deadline`).toBe(false);
  expect(ran.error?.message ?? '', `${label} ran`).toBe('');
  const stdout = ran.stdout ?? '';
  const lines = stdout.split('\n').filter((line) => line !== '');
  expect(ran.status, `${label} exits 0; stdout: ${homeAsTilde(stdout).slice(0, 1200)}; stderr: ${homeAsTilde(ran.stderr ?? '').slice(-1200)}`).toBe(0);
  expect(lines.length, `${label} writes one answer line`).toBe(1);
  let parsed: JsonValue;
  try { parsed = JSON.parse(lines[0]!) as JsonValue; } catch { return expect.fail(`${label}: the answer line is not JSON: ${homeAsTilde(lines[0]!).slice(0, 400)}`); }
  const out = obj(parsed, `${label}: the answer`);
  expect(out['ok'], `${label} takes the scenario and every call in it (${calls.map((c) => `${String(c['call'])}${c['op'] ? ` ${String(c['op'])}` : ''}`).join(', ')}): ${show(out)}`).toBe(true);
  const replies = arr(out['replies'], `${label}: replies`).map((reply, k) => obj(reply, `${label}: replies[${k}]`));
  expect(replies.length, `${label}: one reply per call`).toBe(calls.length);
  return replies;
}

export const kinds = (op: string, fields: JsonObject = {}): JsonObject => ({ call: 'deep_kinds', op, ...fields });

export function answered(reply: JsonObject | undefined, what: string): JsonObject {
  const r = obj(reply, what);
  expect(r['error'], `${what} is answered, not refused: ${show(r)}`).toBeUndefined();
  expect(r['code'], `${what} is answered, not refused: ${show(r)}`).toBeUndefined();
  return r;
}

export interface KindEntry { name: string; module: string; available: boolean }
export interface Listing { moduleSet: string; modules: string[]; kinds: KindEntry[] }

export function listingOf(world: World, what: string): Listing {
  const rows: JsonObject[] = [];
  let head: JsonObject | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < 400; page++) {
    const [reply] = runShow([kinds('list', cursor ? { cursor } : {})], world, `${what}: deep_kinds list`);
    const r = answered(reply, `${what}: deep_kinds list`);
    head ??= r;
    rows.push(...arr(r['registries'], `${what}: list.registries`).filter(isObject));
    if (typeof r['next'] !== 'string') break;
    cursor = r['next'];
  }
  const kindRows = rows.filter((row) => row['name'] === 'kind@1').flatMap((row) => arr(row['entries'], `${what}: kind@1's entries`)).filter(isObject);
  return {
    moduleSet: str(head!['module_set'], `${what}: list.module_set`),
    modules: arr(head!['modules'], `${what}: list.modules`).map((m, k) => str(obj(m, `${what}: list.modules[${k}]`)['name'], `${what}: list.modules[${k}].name`)),
    kinds: kindRows.map((e) => ({ name: str(e['name'], `${what}: a kind's name`), module: str(e['module'], `${what}: ${String(e['name'])}'s module`), available: e['available'] === true })),
  };
}

export interface Mode { verdict: JsonValue | undefined; ask: JsonValue | undefined }
export interface Row extends RowRead {
  ladder: LadderName; title: string; grade: JsonValue | undefined; lines: JsonValue | undefined;
  crossMachine: Mode; web: Mode; raw: JsonObject;
}
export interface GalleryListing { rows: Row[]; others: JsonObject[]; refused: JsonObject[] }

const modeOf = (row: JsonObject, mode: string): Mode => {
  const listed = isObject(row['determinism']) && isObject(row['determinism'][mode]) ? row['determinism'][mode] : {};
  return { verdict: listed['verdict'], ask: listed['ask'] };
};

export function galleryOf(world: World, what: string): GalleryListing {
  const all: JsonObject[] = [];
  const refused: JsonObject[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 400; page++) {
    const [reply] = runShow([kinds('gallery', cursor ? { cursor } : {})], world, `${what}: deep_kinds gallery`);
    const r = answered(reply, `${what}: deep_kinds gallery`);
    all.push(...arr(r['examples'], `${what}: gallery.examples`).filter(isObject));
    if (Array.isArray(r['refused'])) refused.push(...r['refused'].filter(isObject));
    if (typeof r['next'] !== 'string') break;
    cursor = r['next'];
  }
  const rows: Row[] = [];
  const others: JsonObject[] = [];
  for (const raw of all) {
    const ladder = ladderName(raw['name']);
    if (!ladder) { others.push(raw); continue; }
    rows.push({
      name: ladder.name, ladder, hash: str(raw['hash'], `${what}: ${ladder.name}'s hash`), title: typeof raw['title'] === 'string' ? raw['title'] : '',
      steps: int(raw['steps'], `${what}: ${ladder.name}'s steps`), status: raw['status'], verdict: raw['verdict'], reason: raw['reason'], played: raw['played'],
      grade: raw['grade'], lines: raw['lines'], crossMachine: modeOf(raw, 'cross_machine'), web: modeOf(raw, 'web'), raw,
    });
  }
  return { rows, others, refused };
}

export function ladderOf(world: World, what: string): Row[] {
  const { rows } = galleryOf(world, what);
  expect(rows.length, `${what}: the gallery lists ladder examples, each named <module>_<number>_<idea>`).toBeGreaterThan(0);
  return rows;
}

export interface FirstParty { interfaces: Interfaces; assets: Record<string, string> }

export const firstParty = once((): FirstParty => {
  const ran = spawnSync(logicBin(), [], { cwd: REPO, input: `${JSON.stringify({ call: 'first_party' })}\n`, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, timeout: RUN_DEADLINE_MS, killSignal: 'SIGKILL' });
  expect(ran.error?.message ?? '', 'deep-logic ran its first_party call').toBe('');
  const line = (ran.stdout ?? '').split('\n').find((l) => l.trim() !== '') ?? '';
  let parsed: JsonValue;
  try { parsed = JSON.parse(line) as JsonValue; } catch { return expect.fail(`deep-logic's first_party answer is not JSON: ${line.slice(0, 300)}`); }
  const reply = obj(parsed, 'deep-logic first_party');
  expect(reply['ok'], `deep-logic lists the build's first-party packs: ${show(reply, 600)}`).toBe(true);
  const interfaces = new Map<string, Set<string>>();
  for (const pack of arr(reply['packs'], 'first_party.packs').filter(isObject)) {
    if (!isObject(pack['interfaces'])) continue;
    for (const [name, entry] of Object.entries(pack['interfaces'])) {
      const exports = arr(obj(entry, `the interface ${name}`)['exports'], `${name}.exports`).map((e, k) => str(obj(e, `${name}.exports[${k}]`)['name'], `${name}.exports[${k}].name`));
      interfaces.set(name, new Set(exports));
    }
  }
  const assets: Record<string, string> = {};
  for (const [id, bytes] of Object.entries(obj(reply['assets'], 'first_party.assets'))) if (typeof bytes === 'string') assets[id] = bytes;
  expect(interfaces.size, 'the build\'s first-party packs declare library interfaces').toBeGreaterThan(0);
  expect([...interfaces.values()].reduce((n, e) => n + e.size, 0), 'the first-party library interfaces declare exports').toBeGreaterThan(0);
  return { interfaces, assets };
});

export const exportEntries = (party: FirstParty): string[] => [...party.interfaces].flatMap(([name, exports]) => [...exports].map((e) => `${name}.${e}`)).sort();

export interface Program { sha: string; bytes: Buffer; besideSource: boolean }
export interface Declared { golden: JsonObject; goal: JsonObject; bot: JsonObject }
export interface Example extends Stored {
  ladder: LadderName; steps: number; text: string; document: JsonObject; source: { file: string; text: string } | null;
  programs: Program[]; entry: JsonObject; logicItems: string[];
}

function strings64(value: JsonValue | undefined, into = new Set<string>()): Set<string> {
  if (typeof value === 'string') { if (HEX64.test(value)) into.add(value); }
  else if (Array.isArray(value)) for (const v of value) strings64(v, into);
  else if (isObject(value)) for (const v of Object.values(value)) strings64(v, into);
  return into;
}

export function logicItemsOf(document: JsonObject): string[] {
  const items = isObject(document['items']) ? document['items'] : {};
  return Object.entries(items).filter(([, item]) => isObject(item) && item['kind'] === 'logic@1').map(([id]) => id).sort();
}

export type ListedExample = Pick<Row, 'name' | 'ladder' | 'hash' | 'steps'>;

export function examplesOf(folder: string, world: World, what: string): Example[] {
  return examplesFrom(ladderOf(world, what), folder, world, what);
}

export function examplesFrom(rows: readonly ListedExample[], folder: string, world: World, what: string): Example[] {
  const index = obj(JSON.parse(readFileSync(join(folder, 'gallery.json'), 'utf8')) as JsonValue, `${what}: gallery.json`);
  const entries = arr(index['examples'], `${what}: gallery.json's examples`).filter(isObject);
  const replies = runShow(rows.map((row) => kinds('read', { example: row.hash })), world, `${what}: deep_kinds read of each ladder example`);
  const party = firstParty();
  return rows.map((row, k) => {
    const entry = entries.find((e) => e['name'] === row.name);
    if (!entry) return expect.fail(`${what}: ${row.name} is listed, yet the gallery index ${homeAsTilde(join(folder, 'gallery.json'))} holds no example of that name`);
    expect(entry['hash'], `${what}: ${row.name}'s hash in the gallery index is the hash it is listed with`).toBe(row.hash);
    const read = answered(replies[k], `${what}: deep_kinds read of ${row.name}`);
    const text = str(read['text'], `${what}: ${row.name}'s document as it is served`);
    expect(sha256(text), `${what}: ${row.name}'s served document hashes to the hash it is listed with`).toBe(row.hash);
    const file = str(entry['file'], `${what}: ${row.name}'s file`);
    expect(sha256(readFileSync(join(folder, file))), `${what}: ${row.name}'s document in the gallery folder (${file}) hashes to the hash it is listed with`).toBe(row.hash);
    let document: JsonValue;
    try { document = JSON.parse(text) as JsonValue; } catch { return expect.fail(`${what}: ${row.name}'s document is not JSON`); }
    const doc = obj(document, `${what}: ${row.name}'s document`);
    let source: Example['source'] = null;
    if (entry['source'] !== undefined) {
      const name = str(entry['source'], `${what}: ${row.name}'s source, one file name`);
      const stored = readFileSync(join(folder, name), 'utf8');
      const served = obj(read['source'], `${what}: ${row.name}'s logic source as it is served`);
      expect(served['text'], `${what}: ${row.name}'s served logic source is its stored bytes (${name})`).toBe(stored);
      source = { file: name, text: stored };
    } else expect(read['source'], `${what}: ${row.name} names no logic source, so none is served`).toBeUndefined();
    const logicItems = logicItemsOf(doc);
    const named = strings64(doc);
    const beside = source ? join(folder, source.file.replace(/\.[^.]+$/, '.wasm')) : '';
    const programs: Program[] = [];
    if (beside && existsSync(beside)) { const bytes = readFileSync(beside); programs.push({ sha: sha256(bytes), bytes, besideSource: true }); }
    for (const sha of named) {
      const packed = party.assets[sha];
      if (packed !== undefined && !programs.some((p) => p.sha === sha)) programs.push({ sha, bytes: Buffer.from(packed, 'base64'), besideSource: false });
    }
    const run = logicItems.map((id) => {
      const params = obj(obj(obj(doc['items'], 'items')[id], id)['params'], `${row.name}: ${id}.params`);
      return { id, sha: str(params['program'], `${row.name}: ${id}.params.program`) };
    });
    const programFor = (sha: string): Program | undefined => programs.find((p) => p.sha === sha);
    const uses: Uses = usesOf(doc, run.map((r) => programFor(r.sha)?.bytes).filter((b): b is Buffer => b !== undefined), party.interfaces);
    return {
      name: row.name, ladder: row.ladder, hash: row.hash, steps: row.steps, text, document: doc, source, programs, entry, logicItems,
      lines: linesTogether(text, source?.text ?? null), uses,
    };
  });
}

export function storedBytesFailures(example: Example): string[] {
  const failures = canonicalTextProblems(`${example.name}'s document`, Buffer.from(example.text, 'utf8'));
  if (example.source) failures.push(...canonicalTextProblems(`${example.name}'s logic source ${example.source.file}`, Buffer.from(example.source.text, 'utf8')));
  if (!isObject(example.document['items']) || Object.keys(example.document['items']).length === 0) failures.push(`${example.name}: its document holds no item`);
  if (example.logicItems.length === 0) failures.push(`${example.name}: its document holds no logic item, so nothing of it steps, seeks or reaches an end state`);
  for (const id of example.logicItems) {
    const program = obj(obj(obj(example.document['items'], 'items')[id], id)['params'], `${id}.params`)['program'];
    if (typeof program !== 'string' || !example.programs.some((p) => p.sha === program)) failures.push(`${example.name}: no stored program hashes to ${show(program ?? null)}, which its logic item ${id} names (looked beside its source and in the first-party packs)`);
  }
  const named = example.logicItems.map((id) => obj(obj(obj(example.document['items'], 'items')[id], id)['params'], `${id}.params`)['program']);
  if (example.source && !example.programs.some((p) => p.besideSource && named.includes(p.sha))) failures.push(`${example.name}: its logic source ${example.source.file} has no assembled program beside it that one of its logic items names`);
  return failures;
}

export function declaredOf(example: Example): Declared {
  return {
    golden: obj(example.entry['golden'], `${example.name}'s golden in the gallery index`),
    goal: obj(example.entry['goal'], `${example.name}'s goal in the gallery index`),
    bot: obj(example.entry['bot'], `${example.name}'s bot in the gallery index`),
  };
}

export function declarationFailures(example: Example): string[] {
  const failures: string[] = [];
  const say = (problem: string): void => { failures.push(`${example.name}: ${problem}`); };
  const { entry } = example;
  if (typeof entry['steps'] !== 'number' || !Number.isInteger(entry['steps']) || entry['steps'] < SEEK_STEPS[2]) say(`it declares a span of ${show(entry['steps'] ?? null)} steps, which is not a whole number of at least ${SEEK_STEPS[2]}, the last step its proof seeks to`);
  if (entry['steps'] !== example.steps) say(`its gallery entry declares ${show(entry['steps'] ?? null)} steps and its listing ${example.steps}`);
  const golden = entry['golden'];
  if (!isObject(golden)) say('it declares no golden');
  else {
    const step = golden['step'];
    if (typeof step !== 'number' || !Number.isInteger(step) || step < 1 || step > example.steps) say(`its golden step ${show(step ?? null)} is not a step from 1 to its ${example.steps}`);
    const deep = golden['deep_hash'];
    if (!isObject(deep) || JSON.stringify(Object.keys(deep).sort()) !== JSON.stringify(example.logicItems) || Object.values(deep).some((h) => typeof h !== 'string' || !HEX16.test(h))) say(`its golden's deep_hash ${show(deep ?? null)} is not one full-state hash for each of its logic items (${example.logicItems.join(', ')})`);
    if (typeof golden['frame'] !== 'string' || !HEX64.test(golden['frame'])) say(`its golden's frame ${show(golden['frame'] ?? null)} is not the SHA-256 of an object-ID frame`);
    const outside = typeof golden['fixture'] === 'string' && golden['fixture'].trim() !== '';
    if ((golden['regression_only'] === true) === outside) say(`its golden says neither regression_only nor the fixture whose value was set outside the implementation, or says both: ${show(golden)}`);
  }
  const goal = entry['goal'];
  if (!isObject(goal)) say('it declares no end state');
  else {
    if (typeof goal['name'] !== 'string' || goal['name'].trim() === '') say(`its goal has no name: ${show(goal)}`);
    const when = typeof goal['when'] === 'string' ? goal['when'] : '';
    const [item, array] = [when.slice(0, when.indexOf('.')), when.slice(when.indexOf('.') + 1)];
    const params = isObject(example.document['items']) && isObject(example.document['items'][item]) ? example.document['items'][item]['params'] : undefined;
    const writes = isObject(params) && isObject(params['writes']) ? Object.keys(params['writes']) : [];
    if (!when.includes('.') || !example.logicItems.includes(item) || !writes.includes(array)) say(`its goal's when ${show(goal['when'] ?? null)} is not an array one of its own logic items writes (${example.logicItems.map((id) => `${id}.*`).join(', ')})`);
  }
  const bot = entry['bot'];
  if (!isObject(bot)) say('it declares no bot');
  else {
    const forms = Object.keys(bot).filter((key) => key !== 'expect' && key !== 'share');
    if (forms.length !== 1) say(`its bot is not one bot form: ${show(bot)}`);
    if (forms.some((form) => form === 'logic' || form === 'model' || form === 'by')) say(`its bot is a program, a model or the working agent's own (${forms.join(', ')}), not a bot of the playtest plug-in`);
  }
  if (typeof example.document['description'] !== 'string' || example.document['description'].trim() === '' || example.document['description'].includes('\n')) say('its document has no one-line description');
  return failures;
}

export function putEvidence(evidence: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export interface SeekRead { to: number; from: number; at: number | null; deepHash: Record<string, string>; hashes: Record<string, (string | null)[]> }
export interface AppRun {
  steps: number;
  stepHash: Record<string, (string | null)[]>;
  arrays: Record<string, JsonValue>[];
  checkpoints: Record<string, Map<number, string>>;
  seeks: SeekRead[];
  check: JsonObject | null;
}

const hexes = (value: JsonValue | undefined): Record<string, string> => Object.fromEntries(Object.entries(isObject(value) ? value : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));

export function everyOf(example: Example): number {
  const everies = example.logicItems.map((id) => {
    const params = obj(obj(obj(example.document['items'], 'items')[id], id)['params'], `${id}.params`);
    const checkpoint = isObject(params['checkpoint']) ? params['checkpoint']['every'] : undefined;
    return typeof checkpoint === 'number' ? checkpoint : 60;
  });
  return Math.max(60, ...everies);
}

export function appRun(example: Example, track: readonly JsonObject[], o: { steps: number; seeks?: readonly number[]; web?: JsonObject; world?: World }, what: string): AppRun {
  const { evidence } = scratch();
  for (const program of example.programs) putEvidence(o.world?.evidence ?? evidence, program.bytes);
  const logic: JsonObject = {
    call: 'logic', doc: DOC, steps: o.steps, track: [...track],
    ...(o.seeks?.length ? { seeks: o.seeks.map((to) => ({ to })) } : {}),
    ...(o.web ? { check: 'logic.determinism', compare: 'web', web: o.web } : {}),
  };
  const replies = runShow([{ call: 'deep_show', session: ALPHA.id, doc: DOC, document: example.document, include: ['issues'] }, logic], o.world ?? {}, `${what}: the app's own run of ${example.name}`);
  expect(replies[0]!['outcome'], `${what}: the app presents ${example.name}'s document: ${show(replies[0], 2000)}`).toBe('presented');
  const reply = replies[1]!;
  expect(reply['code'], `${what}: the app steps ${example.name}'s logic: ${show(reply, 2000)}`).toBeUndefined();
  expect(reply['trap'] ?? null, `${what}: ${example.name}'s logic runs ${o.steps} steps without a trap`).toBeNull();
  const rows = arr(reply['steps'], `${what}: ${example.name}'s steps`).map((row, k) => obj(row, `${what}: ${example.name}'s step ${k}`));
  expect(rows.length, `${what}: the app runs ${o.steps} steps of ${example.name}`).toBe(o.steps);
  const stepHash: Record<string, (string | null)[]> = {};
  for (const id of example.logicItems) stepHash[id] = rows.map((row) => { const h = obj(row['hash'], 'a step\'s hash')[id]; return typeof h === 'string' ? h : null; });
  const checkpoints: Record<string, Map<number, string>> = {};
  const listed = obj(reply['checkpoints'], `${what}: ${example.name}'s checkpoints`);
  for (const id of example.logicItems) {
    checkpoints[id] = new Map(arr(listed[id], `${what}: ${example.name}'s checkpoints of ${id}`).map((c, k) => {
      const checkpoint = obj(c, `${what}: checkpoint ${k} of ${id}`);
      return [int(checkpoint['step'], `${what}: checkpoint ${k}'s step`), str(checkpoint['deep_hash'], `${what}: checkpoint ${k}'s deep_hash`)] as [number, string];
    }));
  }
  const seeks = (o.seeks?.length ? arr(reply['seeks'], `${what}: ${example.name}'s seeks`) : []).map((s, k) => {
    const seek = obj(s, `${what}: seek ${k}`);
    const checkpoint = isObject(seek['checkpoint']) ? seek['checkpoint'] : null;
    const stepHashes = isObject(seek['hashes']) ? seek['hashes'] : {};
    return {
      to: int(seek['to'], `${what}: seek ${k}'s to`), from: int(seek['from'], `${what}: seek ${k}'s from`),
      at: checkpoint ? int(checkpoint['step'], `${what}: seek ${k}'s checkpoint step`) : null, deepHash: checkpoint ? hexes(checkpoint['deep_hash']) : {},
      hashes: Object.fromEntries(Object.entries(stepHashes).map(([id, list]) => [id, (Array.isArray(list) ? list : []).map((h) => (typeof h === 'string' ? h : null))])),
    };
  });
  return { steps: o.steps, stepHash, arrays: rows.map((row) => (isObject(row['arrays']) ? row['arrays'] : {})), checkpoints, seeks, check: isObject(reply['check']) ? reply['check'] : null };
}

export function firstStepHolding(run: AppRun, array: string): number | null {
  const k = run.arrays.findIndex((arrays) => nonZero(arrays[array]));
  return k < 0 ? null : k;
}

export interface SeekRecord { to: number; from: number; at: number; deepHash: Record<string, string> }
export interface Run {
  raw: JsonObject; name: string; example: string; moduleSet: string; played: number; exit: JsonValue | undefined;
  bot: { verdict: JsonValue | undefined; goal: JsonValue | undefined; step: JsonValue | undefined; track: JsonObject[] };
  seek: { verdict: JsonValue | undefined; seeks: SeekRecord[] };
  golden: { verdict: JsonValue | undefined; step: JsonValue | undefined; deepHash: Record<string, string>; frame: JsonValue | undefined };
  sameMachine: { verdict: JsonValue | undefined; failures: JsonObject[] };
  crossMachine: Mode; web: Mode;
  failures: string[];
}
export interface CorpusRun { moduleSet: string; runs: Run[] }

export function runOf(raw: JsonObject, what: string): Run {
  const name = str(raw['name'], `${what}: a run's name`);
  const part = (key: string): JsonObject => obj(raw[key], `${what}: ${name}'s ${key}`);
  const [bot, seek, golden, determinism] = [part('bot'), part('seek'), part('golden'), part('determinism')];
  const mode = (key: string): Mode => { const m = obj(determinism[key], `${what}: ${name}'s determinism.${key}`); return { verdict: m['verdict'], ask: m['ask'] }; };
  const same = obj(determinism['same_machine'], `${what}: ${name}'s determinism.same_machine`);
  return {
    raw, name, example: str(raw['example'], `${what}: ${name}'s example`), moduleSet: str(raw['module_set'], `${what}: ${name}'s module_set`),
    played: int(raw['played'], `${what}: ${name}'s played`), exit: raw['exit'],
    bot: { verdict: bot['verdict'], goal: bot['goal'], step: bot['step'], track: arr(bot['track'], `${what}: ${name}'s bot.track`).map((e, k) => obj(e, `${what}: ${name}'s bot.track[${k}]`)) },
    seek: {
      verdict: seek['verdict'],
      seeks: arr(seek['seeks'], `${what}: ${name}'s seek.seeks`).map((s, k) => {
        const one = obj(s, `${what}: ${name}'s seek.seeks[${k}]`);
        return { to: int(one['to'], `${what}: ${name}'s seek ${k}: to`), from: int(one['from'], `${what}: ${name}'s seek ${k}: from`), at: int(one['at'], `${what}: ${name}'s seek ${k}: at`), deepHash: hexes(one['deep_hash']) };
      }),
    },
    golden: { verdict: golden['verdict'], step: golden['step'], deepHash: hexes(golden['deep_hash']), frame: golden['frame'] },
    sameMachine: { verdict: same['verdict'], failures: (Array.isArray(same['failures']) ? same['failures'] : []).filter(isObject) },
    crossMachine: mode('cross_machine'), web: mode('web'),
    failures: arr(raw['failures'], `${what}: ${name}'s failures`).map((f, k) => str(f, `${what}: ${name}'s failures[${k}]`)),
  };
}

export function corpusRun(world: World, fields: JsonObject, what: string): CorpusRun {
  const [reply] = runShow([{ call: 'corpus_run', ...fields }], world, `${what}: the corpus run (corpus_run)`);
  const r = answered(reply, `${what}: the corpus run`);
  const runs = arr(r['runs'], `${what}: the corpus run's runs`).map((raw, k) => runOf(obj(raw, `${what}: runs[${k}]`), what));
  return { moduleSet: str(r['module_set'], `${what}: the corpus run's module_set`), runs };
}

export function partsOf(run: Run): Record<RunPart, JsonValue | undefined> {
  return { seek: run.seek.verdict, golden: run.golden.verdict, bot: run.bot.verdict, 'logic.determinism': run.sameMachine.verdict, cross_machine: run.crossMachine.verdict, web: run.web.verdict };
}
export const runRead = (run: Run): RunRead => ({ example: run.example, moduleSet: run.moduleSet, played: run.played, parts: partsOf(run) });
export const rawRunRead = (raw: JsonObject, what: string): RunRead => runRead(runOf(raw, what));
export const PART_NAMES: readonly RunPart[] = RUN_PARTS;

export function runFor(corpus: CorpusRun, example: { name: string; hash: string }, what: string): Run {
  const run = corpus.runs.find((r) => r.name === example.name);
  if (!run) return expect.fail(`${what}: the corpus run holds no run of ${example.name} (it holds ${corpus.runs.map((r) => r.name).join(', ') || 'none'})`);
  expect(run.example, `${what}: ${example.name}'s run names the example by its document's hash`).toBe(example.hash);
  expect(run.moduleSet, `${what}: ${example.name}'s run is on this core's module-set digest`).toBe(corpus.moduleSet);
  return run;
}

export function modeFailures(name: string, where: string, mode: Mode, key: 'cross_machine' | 'web'): string[] {
  const failures: string[] = [];
  const issue = key === 'cross_machine' ? CROSS_MACHINE_ASK : WEB_ASK;
  if (mode.verdict !== 'PASS' && mode.verdict !== 'FAIL' && mode.verdict !== 'BLOCKED') failures.push(`${name}: ${where} doesn't list ${key} (its verdict reads ${show(mode.verdict ?? null)})`);
  if (mode.verdict === 'BLOCKED' && (typeof mode.ask !== 'string' || !mode.ask.includes(issue))) failures.push(`${name}: ${where} lists ${key} BLOCKED, yet its one ask ${show(mode.ask ?? null)} doesn't name ${issue}`);
  return failures;
}

const COUNTER_WAT = readFileSync(join(FIXTURES, 'counter.wat'), 'utf8');
const COUNTER_WASM = readFileSync(join(FIXTURES, 'counter.wasm'));
export const COUNTER_PROGRAM = sha256(COUNTER_WASM);
export const COUNTER = 'counter';
export const COUNT = 'counter.count';
export const FIXTURE_STEPS = 600;
export const FIXTURE_GOLDEN_STEP = 300;
export const PRESSES: readonly [number, number][] = [[1, 1], [4, 1], [7, 1]];
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The deep_kinds gallery\'s logic example, copied by the #945 acceptance tests.' };
const fill = (role: string): JsonObject => ({ fill: { role } });
export const MARKS: Record<string, JsonObject> = {
  'rect@1': { box: [16, 16, 128, 72], paint: fill('accent') },
  'circle@1': { center: [160, 100], r: 40, paint: fill('ink') },
  'text@1': { font: 'body', size: 13, box: { w: 160, h: 20 }, text: 'A label' },
  'path@1': { d: 'M 16 16 L 144 88', paint: { stroke: { role: 'ink' } } },
  'star@1': { center: [160, 100], points: 5, outer_r: 60, inner_r: 26, paint: fill('accent') },
  'frame@1': { box: [16, 16, 288, 168], radius: 8, paint: fill('muted') },
};
export const EIGHT_KINDS = ['camera@1', 'logic@1', 'rect@1', 'circle@1', 'text@1', 'path@1', 'star@1', 'frame@1'] as const;

export interface FixtureSpec {
  name: string; title: string;
  marks?: readonly string[];
  lines?: number;
  writtenGrade?: number;
  golden?: { deepHash: string; frame: string };
}
export interface FixtureExample { name: string; file: string; source: string; text: string; hash: string; lines: number; kinds: string[] }
export interface FixtureGallery { dir: string; examples: FixtureExample[] }

function fixtureDocument(spec: FixtureSpec, padding: number): string {
  const item = (id: string, kind: string, order: string, params: JsonObject): string => `    ${JSON.stringify(id)}: ${JSON.stringify({ id, kind, name: id, order, params })}`;
  const items = [
    item('cam', 'camera@1', 'a0', { projection: 'orthographic', target: [160, 90, 0], view_width: 320 }),
    ...(spec.marks ?? []).map((kind, k) => item(`mark${k}`, kind, `b${String(k).padStart(3, '0')}`, MARKS[kind]!)),
    ...Array.from({ length: padding }, (_, k) => item(`pad${k}`, 'rect@1', `c${String(k).padStart(4, '0')}`, { box: [4 + (k % 60) * 5, 4 + Math.floor(k / 60) * 5, 3, 3], paint: fill('muted') })),
    item(COUNTER, 'logic@1', 'z9', { program: COUNTER_PROGRAM, reads: ['press'], writes: { count: { type: 'i32' } }, preview: { reads: [], writes: { next: { type: 'i32' } } } }),
  ];
  return [
    '{',
    '  "format": 1,',
    '  "profile": "figure",',
    `  "title": ${JSON.stringify(spec.title)},`,
    `  "description": ${JSON.stringify(`${spec.title}: a counter of presses, written by the #945 acceptance tests.`)},`,
    '  "size": [320, 180],',
    '  "seed": 7,',
    '  "camera": "cam",',
    '  "transport": {"span": "10s", "frame_rate": [60, 1]},',
    '  "requires": {"modules": {"input": "^1", "logic": "^1"}},',
    '  "controls": {"press": {"kind": "slider", "class": "document", "label": "Press", "role": "slider", "range": [0, 1], "default": 0, "increment": 1}},',
    '  "items": {',
    items.join(',\n'),
    '  },',
    `  "assets": {"counter_program": ${JSON.stringify({ sha256: COUNTER_PROGRAM, license: LICENSE })}}`,
    '}',
    '',
  ].join('\n');
}

export function writeFixtureGallery(dir: string, specs: readonly FixtureSpec[], index: JsonObject = {}): FixtureGallery {
  const examples: FixtureExample[] = specs.map((spec) => {
    const bare = linesTogether(fixtureDocument(spec, 0), COUNTER_WAT);
    const padding = spec.lines === undefined ? 0 : spec.lines - bare;
    if (padding < 0) throw Error(`the fixture ${spec.name} can't be as short as ${String(spec.lines)} lines: unpadded it holds ${bare}`);
    const text = fixtureDocument(spec, padding);
    const [file, source] = [`${spec.name}.json`, `${spec.name}.wat`];
    writeFileSync(join(dir, file), text);
    writeFileSync(join(dir, source), COUNTER_WAT);
    writeFileSync(join(dir, `${spec.name}.wasm`), COUNTER_WASM);
    const kindsUsed = [...new Set(['camera@1', 'logic@1', ...(spec.marks ?? []), ...(padding ? ['rect@1'] : [])])].sort();
    return { name: spec.name, file, source, text, hash: sha256(text), lines: linesTogether(text, COUNTER_WAT), kinds: kindsUsed };
  });
  writeFileSync(join(dir, 'gallery.json'), `${JSON.stringify({
    examples: specs.map((spec, k) => ({
      file: examples[k]!.file, hash: examples[k]!.hash, title: spec.title, steps: FIXTURE_STEPS, words: ['counter', 'fixture'], source: examples[k]!.source, name: spec.name,
      golden: { step: FIXTURE_GOLDEN_STEP, deep_hash: { [COUNTER]: spec.golden?.deepHash ?? '0'.repeat(16) }, frame: spec.golden?.frame ?? '0'.repeat(64), regression_only: true },
      goal: { name: 'pressed', when: COUNT },
      bot: { policy: { keys: { press: PRESSES.map(([t, value]) => [t, value]) } } },
      ...(spec.writtenGrade === undefined ? {} : { grade: spec.writtenGrade }),
    })),
    guides: [],
    ...index,
  }, null, 2)}\n`);
  return { dir, examples };
}

export function fixtureAsExample(gallery: FixtureGallery, name: string, world: World, what: string): Example {
  const example = examplesOf(gallery.dir, world, what).find((e) => e.name === name);
  if (!example) return expect.fail(`${what}: the gallery folder's ${name} is listed`);
  return example;
}

export function pieceOf(example: Example): JsonObject {
  const items = obj(example.document['items'], 'items');
  const budget = isObject(example.document['budget']) ? example.document['budget']['class'] : undefined;
  return {
    seed: typeof example.document['seed'] === 'number' ? example.document['seed'] : 0,
    controls: isObject(example.document['controls']) ? example.document['controls'] : {},
    items: Object.fromEntries(example.logicItems.map((id) => [id, { kind: 'logic@1', params: obj(obj(items[id], id)['params'], `${id}.params`) }])),
    ...(budget === undefined ? {} : { class: budget }),
    ...(example.document['libraries'] === undefined ? {} : { packs: example.document['libraries'] }),
    assets: Object.fromEntries(example.programs.map((p) => [p.sha, p.bytes.toString('base64')])),
  };
}

export function logicCalls(calls: JsonObject[], planted: string | null, what: string, env: NodeJS.ProcessEnv = {}): JsonObject[] {
  const args = planted ? ['--planted', planted] : [];
  const ran = spawnSync(logicBin(), args, { cwd: REPO, input: `${calls.map((c) => JSON.stringify(c)).join('\n')}\n`, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 * 1024, timeout: RUN_DEADLINE_MS, killSignal: 'SIGKILL', env: { ...process.env, ...env } });
  expect(ran.error?.message ?? '', `${what}: deep-logic ${args.join(' ')} ran`).toBe('');
  const lines = (ran.stdout ?? '').split('\n').filter((line) => line.trim() !== '');
  expect(lines.length, `${what}: deep-logic answers one line per call; stderr: ${homeAsTilde(ran.stderr ?? '').slice(-600)}`).toBe(calls.length);
  return lines.map((line, k) => obj(JSON.parse(line) as JsonValue, `${what}: deep-logic's answer ${k}`));
}

export const present = (document: JsonObject): JsonObject => ({ call: 'deep_show', session: ALPHA.id, doc: DOC, document, include: ['issues'] });

export function stage(example: Example, world: World = {}): void {
  const { evidence } = scratch();
  for (const program of example.programs) putEvidence(world.evidence ?? evidence, program.bytes);
}

export function stepRateOf(example: Example): number {
  const rates = example.logicItems.map((id) => {
    const rate = obj(obj(obj(example.document['items'], 'items')[id], id)['params'], `${id}.params`)['step_rate'];
    return typeof rate === 'number' ? rate : 60;
  });
  expect(new Set(rates).size, `${example.name}'s logic items step at one rate (${rates.join(', ')} Hz)`).toBe(1);
  return rates[0]!;
}

export interface Coverage {
  moduleSet: string; verdict: JsonValue | undefined; uncovered: string[];
  modules: ModuleRow[];
  entries: (CoverageEntry & { of: JsonValue | undefined })[];
}

export function coverageOf(world: World, what: string): Coverage {
  const [reply] = runShow([kinds('coverage')], world, `${what}: the coverage report (deep_kinds coverage)`);
  const r = answered(reply, `${what}: the coverage report`);
  return {
    moduleSet: str(r['module_set'], `${what}: coverage.module_set`), verdict: r['verdict'],
    uncovered: arr(r['uncovered'], `${what}: coverage.uncovered`).map((e, k) => str(e, `${what}: coverage.uncovered[${k}]`)),
    modules: arr(r['modules'], `${what}: coverage.modules`).map((m, k) => { const row = obj(m, `${what}: coverage.modules[${k}]`); return { name: str(row['name'], `${what}: coverage.modules[${k}].name`), state: row['state'], issue: row['issue'] }; }),
    entries: arr(r['entries'], `${what}: coverage.entries`).map((e, k) => { const row = obj(e, `${what}: coverage.entries[${k}]`); return { entry: str(row['entry'], `${what}: coverage.entries[${k}].entry`), of: row['of'], examples: row['examples'], smallest: row['smallest'] }; }),
  };
}

export function batchesOf(folder: string): Batches {
  const index = obj(JSON.parse(readFileSync(join(folder, 'gallery.json'), 'utf8')) as JsonValue, 'gallery.json');
  const table = isObject(index['batches']) ? index['batches'] : {};
  return Object.fromEntries(Object.entries(table).map(([module, row]) => [module, { closed: isObject(row) && row['closed'] === true }]));
}

export function expectedEntries(listing: Listing, batches: Batches, party: FirstParty): { kinds: string[]; exports: string[]; all: string[] } {
  const counted = countedModules(listing.modules, batches);
  const kindNames = listing.kinds.filter((k) => k.available && counted.includes(k.module)).map((k) => k.name).sort();
  const exports = exportEntries(party);
  return { kinds: kindNames, exports, all: [...kindNames, ...exports] };
}

export function galleryOfOne(dir: string, example: Example): string {
  const file = str(example.entry['file'], `${example.name}'s file`);
  writeFileSync(join(dir, file), example.text);
  if (example.source) {
    writeFileSync(join(dir, example.source.file), example.source.text);
    const beside = join(INSTALLED_GALLERY, example.source.file.replace(/\.[^.]+$/, '.wasm'));
    if (existsSync(beside)) copyFileSync(beside, join(dir, example.source.file.replace(/\.[^.]+$/, '.wasm')));
  }
  writeFileSync(join(dir, 'gallery.json'), `${JSON.stringify({ examples: [example.entry], guides: [] }, null, 2)}\n`);
  return dir;
}
