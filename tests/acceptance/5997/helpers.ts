import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect } from 'vitest';
import {
  REPO, arr, blocked, camera, hex64, int, isObject, obj, present, presented, putEvidence, runShow, scenarioOf, sceneDoc, sha256, show, str,
  trackEntry, type JsonObject, type JsonValue, type Probe,
} from '../172/helpers.ts';
import { brotli11 } from '../1490/helpers.ts';
import { trackDocument } from '../923/helpers.ts';
import { LINE, OVAL_GATES, OVAL_START, PAD, RACE, WORLD as OVAL_WORLD } from '../923/fixtures.ts';

export const AC = {
  1: 'AC1 #5997.0ae52558',
  2: 'AC2 #5997.ea4faccb',
  3: 'AC3 #5997.e54342e5',
  4: 'AC4 #5997.6607b93c',
  5: 'AC5 #5997.a1cf5231',
  6: 'AC6 #5997.43080132',
  7: 'AC7 #5997.ff7f3d21',
} as const;

export const GAME3D = 'game3d';
export const FULL_SET = 'full';
export const FIGURE = 'figure';
export const RECORD = 'crates/deep-player/web/dist/sets.json';
export const WALKER = 'crates/deep-player/web/fixtures/game3d/walker.json';
export const PLANTED_PICKER = 'web_picks_full_for_3d';
export const FULL_PICKER = 'web_picks_full_set';
export const HOURS = 3_600_000;

export interface PlayerFile { path: string; sha256: string; commit: string }
export interface SetRecord { name: string; modules: string[]; module_set_digest: string; wasm: PlayerFile; glue: PlayerFile; compressed: number; code_by_module: Record<string, number> | null }

export function setsOf(raw: JsonValue): Map<string, SetRecord> {
  const sets = new Map<string, SetRecord>();
  for (const [name, v] of Object.entries(obj(obj(raw, RECORD)['sets'], `${RECORD}: sets`))) {
    const at = `${RECORD}: sets.${name}`;
    const s = obj(v, at);
    const file = (k: string): PlayerFile => {
      const f = obj(s[k], `${at}.${k}`);
      return { path: str(f['path'], `${at}.${k}.path`), sha256: hex64(f['sha256'], `${at}.${k}.sha256`), commit: str(f['commit'], `${at}.${k}.commit`) };
    };
    const code = s['code_by_module'];
    sets.set(name, {
      name, modules: arr(s['modules'], `${at}.modules`).map((m, i) => str(m, `${at}.modules[${i}]`)),
      module_set_digest: hex64(s['module_set_digest'], `${at}.module_set_digest`), wasm: file('wasm'), glue: file('glue'),
      compressed: int(s['compressed'], `${at}.compressed`),
      code_by_module: isObject(code) ? Object.fromEntries(Object.entries(code).map(([m, b]) => [m, int(b, `${at}.code_by_module.${m}`)])) : null,
    });
  }
  return sets;
}

export const readRecordText = (root = REPO): string => readFileSync(join(root, RECORD), 'utf8');
export const readSets = (root = REPO): Map<string, SetRecord> => setsOf(JSON.parse(readRecordText(root)) as JsonValue);

export function setNamed(sets: Map<string, SetRecord>, name: string): SetRecord {
  const s = sets.get(name);
  expect(s, `${RECORD} lists the set ${name}; it lists ${[...sets.keys()].join(', ')}`).toBeTruthy();
  return s!;
}

export function laySets(root = REPO): void {
  const run = spawnSync(process.execPath, [join(root, 'scripts/player-sets.mjs'), '--root', root], { cwd: root, encoding: 'utf8', env: plainGitEnv() });
  if (run.status === 2) blocked(`node scripts/player-sets.mjs can't lay the sets:\n${withoutHome(run.stdout)}`);
  expect(run.status, `node scripts/player-sets.mjs lays every set the record names:\n${withoutHome(run.stdout)}${withoutHome(run.stderr)}`).toBe(0);
}

export function codeSectionBytes(wasm: Buffer): number {
  let at = 8;
  const leb = (): number => { let n = 0, shift = 0, b = 0; do { b = wasm[at++]!; n += (b & 0x7f) * 2 ** shift; shift += 7; } while (b & 0x80); return n; };
  while (at < wasm.length) {
    const id = wasm[at++]!;
    const size = leb();
    if (id === 10) return size;
    at += size;
  }
  return 0;
}

export function sizeFailures(sets: Map<string, SetRecord>, root = REPO): string[] {
  const f: string[] = [];
  for (const s of sets.values()) {
    const files = [s.wasm, s.glue].map((p) => {
      const path = join(root, p.path);
      if (!existsSync(path)) { f.push(`the set ${s.name}'s ${p.path} isn't laid`); return null; }
      const bytes = readFileSync(path);
      if (sha256(bytes) !== p.sha256) { f.push(`the set ${s.name}'s ${p.path} hashes to ${sha256(bytes)}, the record names ${p.sha256}`); return null; }
      return bytes;
    });
    if (files[0] && files[1]) {
      const measured = brotli11(files[0]) + brotli11(files[1]);
      if (Math.abs(measured - s.compressed) > 0.01 * measured) f.push(`the set ${s.name}: the record gives ${s.compressed} B compressed, its files measure ${measured} B at Brotli 11`);
    }
  }
  return f;
}

export function quarterUnderFailures(sets: Map<string, SetRecord>): string[] {
  const game3d = sets.get(GAME3D), full = sets.get(FULL_SET);
  if (!game3d || !full) return [`${RECORD} lists no ${!game3d ? GAME3D : FULL_SET}`];
  const line = 0.75 * full.compressed;
  return game3d.compressed <= line ? [] : [`${GAME3D} is ${game3d.compressed} B compressed, ${full.compressed - game3d.compressed} B (${(100 * (1 - game3d.compressed / full.compressed)).toFixed(1)}%) under ${FULL_SET}'s ${full.compressed} B, short of 25% (at most ${Math.floor(line)} B); ${GAME3D}'s code by module: ${JSON.stringify(game3d.code_by_module)}`];
}

export function byModuleFailures(sets: Map<string, SetRecord>, root = REPO): string[] {
  const f: string[] = [];
  for (const s of sets.values()) {
    if (!s.code_by_module) { f.push(`the set ${s.name} records no code_by_module`); continue; }
    const keys = Object.keys(s.code_by_module).filter((k) => k !== 'core');
    for (const m of s.modules) if (!keys.includes(m)) f.push(`the set ${s.name}'s code_by_module leaves out the module ${m}`);
    for (const k of keys) if (!s.modules.includes(k)) f.push(`the set ${s.name}'s code_by_module names ${k}, which the set doesn't hold`);
    if (!('core' in s.code_by_module)) f.push(`the set ${s.name}'s code_by_module has no core`);
    const path = join(root, s.wasm.path);
    if (!existsSync(path)) { f.push(`the set ${s.name}'s ${s.wasm.path} isn't laid`); continue; }
    const code = codeSectionBytes(readFileSync(path));
    const sum = Object.values(s.code_by_module).reduce((a, b) => a + b, 0);
    if (code === 0 || Math.abs(sum - code) > 0.01 * code) f.push(`the set ${s.name}'s code_by_module sums to ${sum} B, its player's code is ${code} B`);
  }
  const game3d = sets.get(GAME3D), full = sets.get(FULL_SET);
  if (game3d?.code_by_module && full?.code_by_module) {
    const leftOut = full.modules.filter((m) => !game3d.modules.includes(m)).sort();
    const notRecorded = Object.keys(full.code_by_module).filter((k) => !(k in game3d.code_by_module!)).sort();
    if (JSON.stringify(leftOut) !== JSON.stringify(notRecorded)) f.push(`${FULL_SET}'s modules less ${GAME3D}'s are ${leftOut.join(', ')}; ${GAME3D}'s record leaves out ${notRecorded.join(', ')}`);
  }
  return f;
}

export const recordWith = (text: string, edit: (sets: Record<string, JsonObject>) => void): Map<string, SetRecord> => {
  const raw = JSON.parse(text) as JsonObject;
  edit(raw['sets'] as Record<string, JsonObject>);
  return setsOf(raw);
};

const ovalId = '01JB5997D00000000000000001';
export const OVAL_STEPS = 660;
export const ovalTrack = (): JsonObject[] => [
  trackEntry(3, PAD, { action: 0, repeat: 0 }), trackEntry(123, PAD, { release: 0 }),
  trackEntry(348, PAD, { stick: 'left', x: -64, y: 0 }), trackEntry(450, PAD, { stick: 'left', x: 0, y: 0 }),
  trackEntry(450, PAD, { action: 0, repeat: 0 }, 1), trackEntry(600, PAD, { release: 0 }),
];

export function ovalDoc(evidence: string, o: { net?: boolean } = {}): JsonObject {
  const { document, assets } = trackDocument({ gates: OVAL_GATES, start: OVAL_START });
  const [sha, b64] = Object.entries(assets)[0]!;
  putEvidence(evidence, Buffer.from(String(b64), 'base64'));
  const items = obj(document['items'], 'the oval\'s items');
  return sceneDoc(ovalId, 'The oval', '11s', {
    cam: camera([-20, 60, 25], [-20, 0, 25]),
    [RACE]: obj(items[RACE], RACE), [LINE]: obj(items[LINE], LINE),
    ...(o.net ? { link: { kind: 'net@1', params: {} } } : {}),
  }, {
    seed: document['seed'] as JsonValue, controls: document['controls'] as JsonValue, worlds: document['worlds'] as JsonValue,
    assets: { race_program: { sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: '#923 acceptance' } } },
  });
}

export interface Walker { document: JsonObject; track: JsonObject[] }
export function walker(evidence: string): Walker {
  const path = join(REPO, WALKER);
  expect(existsSync(path), `the walker fixture ${WALKER} is committed`).toBe(true);
  const raw = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, WALKER);
  for (const [sha, b64] of Object.entries(obj(raw['assets'], `${WALKER}: assets`))) {
    const bytes = Buffer.from(str(b64, `${WALKER}: assets.${sha}`), 'base64');
    expect(sha256(bytes), `${WALKER}: the asset named ${sha} hashes to its name`).toBe(sha);
    putEvidence(evidence, bytes);
  }
  return { document: obj(raw['document'], `${WALKER}: document`), track: arr(raw['track'], `${WALKER}: track`).map((e, i) => obj(e, `${WALKER}: track[${i}]`)) };
}

export function walkerFailures(w: Walker): string[] {
  const f: string[] = [];
  const doc = w.document;
  const items = Object.values(isObject(doc['items']) ? doc['items'] : {}).filter(isObject);
  const kinds = items.map((i) => String(i['kind']));
  const worlds = Object.values(isObject(doc['worlds']) ? doc['worlds'] : {}).filter(isObject);
  const bodies = worlds.flatMap((wd) => Object.values(isObject(wd['bodies']) ? wd['bodies'] : {}).filter(isObject));
  if (!bodies.some((b) => b['kind'] === 'character')) f.push('the walker has no character body');
  if (!items.some((i) => isObject(i['params']) && i['params']['heights'] !== undefined)) f.push('the walker has no terrain plate (an item with heights)');
  if (!kinds.includes('sky@1')) f.push('the walker has no sky@1');
  if (!kinds.includes('logic@1')) f.push('the walker has no logic@1 item');
  if (!kinds.some((k) => k === 'text@1' || k === 'mark.text@1')) f.push('the walker has no text overlay');
  if (!isObject(doc['sounds']) || !Object.keys(doc['sounds']).length) f.push('the walker has no sound');
  const raw = obj(JSON.parse(readFileSync(join(REPO, WALKER), 'utf8')) as JsonValue, WALKER);
  const images = Object.values(obj(raw['assets'], 'assets')).map((b) => Buffer.from(String(b), 'base64'))
    .filter((b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || b.subarray(1, 7).toString('latin1') === 'KTX 20');
  if (!images.length) f.push('the walker carries no texture of its own');
  if (!w.track.length) f.push('the walker has no track');
  return f;
}

export const worldOf = (doc: JsonObject): string => Object.keys(obj(doc['worlds'], 'worlds'))[0]!;
export const logicOf = (doc: JsonObject): string => Object.entries(obj(doc['items'], 'items')).find(([, i]) => isObject(i) && i['kind'] === 'logic@1')![0];
export const stepsOf = (track: JsonObject[]): number => Math.round(Math.max(...track.map((e) => Number(e['t']))) / (705_600_000 / 60)) + 60;
export const OVAL_IDS = { world: OVAL_WORLD, logic: RACE };

export interface ModulesUsed { modules: string[]; needs: Record<string, string[]> }
export function modulesUsed(bin: string, evidence: string, document: JsonObject, what: string): ModulesUsed {
  const doc = String(document['id']);
  const r = runShow(bin, scenarioOf({ evidence, docs: [doc], calls: [present(doc, document), { call: 'modules_used', doc }] }), what);
  presented(r[0], what);
  const reply = obj(r[1], `${what}: modules_used`);
  const needs = obj(reply['needs'], `${what}: modules_used.needs`);
  return {
    modules: Object.keys(obj(reply['modules'], `${what}: modules_used.modules: ${show(reply, 1500)}`)),
    needs: Object.fromEntries(Object.entries(needs).map(([m, list]) => [m, arr(list, `${what}: needs.${m}`).map((x, i) => str(x, `${what}: needs.${m}[${i}]`))])),
  };
}
export function closedUnder(used: string[], needs: Record<string, string[]>): string[] {
  const out = new Set<string>();
  const add = (m: string): void => { if (out.has(m)) return; out.add(m); for (const n of needs[m] ?? []) add(n); };
  used.forEach(add);
  return [...out].sort();
}
export function moduleFailures(set: SetRecord, wanted: string[]): string[] {
  const held = [...set.modules].sort();
  return [
    ...held.filter((m) => !wanted.includes(m)).map((m) => `${set.name} holds the module ${m}, which neither fixture uses or needs`),
    ...wanted.filter((m) => !held.includes(m)).map((m) => `${set.name} lacks the module ${m}, which a fixture uses or needs`),
  ];
}

export interface AppSteps { world: string[]; logic: string[] }
export function appSteps(bin: string, evidence: string, document: JsonObject, ids: { world: string; logic: string }, track: JsonObject[], steps: number, what: string): AppSteps {
  const doc = String(document['id']);
  const r = runShow(bin, scenarioOf({ evidence, docs: [doc], calls: [present(doc, document), { call: 'logic', doc, steps, track }, { call: 'physics_bake', doc, world: ids.world, track }] }), `${what}: the app`);
  presented(r[0], what);
  const logic = obj(r[1], `${what}: logic`);
  expect(logic['code'], `${what}: the logic call answers: ${show(logic)}`).toBeUndefined();
  const rows = arr(logic['steps'], `${what}: logic.steps`).map((v, i) => obj(v, `${what}: logic.steps[${i}]`));
  const baked = obj(r[2], `${what}: physics_bake`);
  expect(baked['ok'], `${what}: physics_bake answers: ${show(baked)}`).toBe(true);
  return {
    world: arr(baked['step_hashes'], `${what}: step_hashes`).map((h, i) => str(h, `${what}: step_hashes[${i}]`)),
    logic: rows.map((row, i) => str(obj(row['hash'], `${what}: logic.steps[${i}].hash`)[ids.logic], `${what}: logic.steps[${i}].hash.${ids.logic}`)),
  };
}
export function stepHashFailures(where: string, p: Probe, k: number, ids: { world: string; logic: string }, app: AppSteps): string[] {
  if (p.step !== k) return [`${where}: probe().step is ${p.step}, not ${k}`];
  const f: string[] = [];
  if (p.step_hash[ids.world] !== app.world[k]) f.push(`step ${k}: ${where}: the world ${ids.world}'s step hash is ${String(p.step_hash[ids.world])}, the app's ${app.world[k]}`);
  if (k >= 1 && p.step_hash[ids.logic] !== app.logic[k - 1]) f.push(`step ${k}: ${where}: the logic item ${ids.logic}'s step hash is ${String(p.step_hash[ids.logic])}, the app's ${app.logic[k - 1]}`);
  return f;
}

export function plainGitEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...extra };
  for (const k of Object.keys(env)) if (/^GIT_/.test(k)) delete env[k];
  return env;
}
export const withoutHome = (text: string): string => String(text).split(homedir()).join('~').split(realpathSync(tmpdir())).join('<tmp>');

const scratchRoots: string[] = [];
export function useScratch(): void { afterAll(() => { for (const d of scratchRoots.splice(0)) rmSync(d, { recursive: true, force: true }); }); }

export interface Scratch { root: string; target: string }
export function scratchCheckout(name: string, depth: number): Scratch {
  const base = realpathSync(mkdtempSync(join(tmpdir(), `deep-5997-${name}-`)));
  scratchRoots.push(base);
  const root = join(base, ...Array.from({ length: depth }, (_, i) => `${name}-${i}`), 'checkout');
  mkdirSync(root, { recursive: true });
  const archive = spawnSync('sh', ['-c', `git -C "$1" archive --format=tar HEAD | tar -x -C "$2"`, 'archive', REPO, root], { env: plainGitEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });
  expect(archive.status, `git archive of HEAD into ${withoutHome(root)}: ${archive.stderr}`).toBe(0);
  const env = plainGitEnv({ GIT_AUTHOR_NAME: 'Acceptance 5997', GIT_AUTHOR_EMAIL: 'acceptance-5997@example.invalid', GIT_COMMITTER_NAME: 'Acceptance 5997', GIT_COMMITTER_EMAIL: 'acceptance-5997@example.invalid' });
  for (const args of [['init', '-q'], ['add', '-A'], ['commit', '-q', '--no-gpg-sign', '-m', 'scratch']]) {
    const g = spawnSync('git', args, { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 30 });
    expect(g.status, `git ${args.join(' ')} in ${withoutHome(root)}: ${g.stderr}`).toBe(0);
  }
  return { root, target: join(base, 'target') };
}

export function leased(s: Scratch, command: string[], what: string): { stdout: string; stderr: string } {
  const run = spawnSync('sh', [join(REPO, 'scripts', 'lease'), ...command], {
    cwd: s.root, encoding: 'utf8', maxBuffer: 1 << 30,
    env: plainGitEnv({ CARGO_TARGET_DIR: s.target, CARGO_INCREMENTAL: '0', DEEP_LEASE_WAIT: '120' }),
  });
  const said = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
  if (/^(?:INCONCLUSIVE no grant|BLOCKED throttle)\b/m.test(said)) blocked(`${what}: the throttle gave no grant:\n${withoutHome(said.slice(-3000))}`);
  if (/^BLOCKED:/m.test(said)) blocked(`${what}:\n${withoutHome(said.slice(-3000))}`);
  expect(run.status, `${what} exits 0:\n${withoutHome(said.slice(-6000))}`).toBe(0);
  return { stdout: run.stdout ?? '', stderr: run.stderr ?? '' };
}

export const buildSets = (s: Scratch, what: string): Map<string, SetRecord> => {
  leased(s, [process.execPath, 'scripts/player-wasm.mjs'], `${what}: node scripts/player-wasm.mjs`);
  return readSets(s.root);
};
export function buildShowIn(s: Scratch, what: string): string {
  leased(s, ['cargo', 'build', '--locked', '--bin', 'deep-show'], `${what}: cargo build --bin deep-show`);
  return join(s.target, 'debug', 'deep-show');
}

export function swapOnce(root: string, file: string, from: string, to: string): void {
  const path = join(root, file);
  const text = readFileSync(path, 'utf8');
  expect(text.split(from).length - 1, `${file} holds ${from} once`).toBe(1);
  writeFileSync(path, text.replace(from, to));
}

export const STEP_CONSTANT = { file: 'crates/deep-physics-rapier/src/vehicle.rs', from: '-0.2 * slip / (m.local_mprops.inv_mass + iaj.dot(iaj))', to: '-0.25 * slip / (m.local_mprops.inv_mass + iaj.dot(iaj))' };

export function addNetToGame3d(root: string): void {
  const file = 'crates/deep-player/Cargo.toml';
  const path = join(root, file);
  const text = readFileSync(path, 'utf8');
  const fullLine = text.split('\n').find((l) => /^full\s*=\s*\[/.test(l));
  const game3dLine = text.split('\n').find((l) => /^game3d\s*=\s*\[/.test(l));
  expect(fullLine, `${file} has a full feature`).toBeTruthy();
  expect(game3dLine, `${file} has a game3d feature`).toBeTruthy();
  const netEntries = [...fullLine!.matchAll(/"([^"]*)"/g)].map((m) => m[1]!).filter((e) => /net|relay/.test(e));
  const entries = [...new Set([...[...game3dLine!.matchAll(/"([^"]*)"/g)].map((m) => m[1]!), 'deep-module-catalog/net', ...netEntries])];
  writeFileSync(path, text.replace(game3dLine!, `game3d = [${entries.map((e) => JSON.stringify(e)).join(', ')}]`));
}

export function ceilingOf(root: string, set: string): number | null {
  const tasks = join(root, 'benchmarks', 'tasks');
  const file = readdirSync(tasks).filter((n) => n.endsWith('.json')).map((n) => join(tasks, n)).find((p) => (JSON.parse(readFileSync(p, 'utf8')) as JsonObject)['id'] === 'web-export');
  expect(file, 'benchmarks/tasks holds the web-export task').toBeTruthy();
  const task = obj(JSON.parse(readFileSync(file!, 'utf8')) as JsonValue, 'web-export');
  const v = obj(task['limits'], 'web-export.limits')[`report.${set}_brotli_bytes`];
  return typeof v === 'number' ? v : null;
}

export function webBench(root: string): { status: number | null; out: string; report: JsonObject | null } {
  const home = mkdtempSync(join(tmpdir(), 'deep-5997-bench-home-'));
  try {
    const run = spawnSync(process.execPath, ['benchmarks/web.mjs'], {
      cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, timeout: 600_000, killSignal: 'SIGKILL',
      env: { PATH: process.env['PATH'] ?? '', HOME: home, TMPDIR: home, XDG_CACHE_HOME: home },
    });
    const lines = (run.stdout ?? '').split('\n').filter((l) => l.trim().startsWith('{'));
    let report: JsonObject | null = null;
    try { report = lines.length ? obj(JSON.parse(lines[lines.length - 1]!) as JsonValue, 'the report') : null; } catch { report = null; }
    return { status: run.status, out: withoutHome(`${run.stdout ?? ''}\n${run.stderr ?? ''}`), report };
  } finally { rmSync(home, { recursive: true, force: true }); }
}

export function namesNumber(line: string, n: number): boolean {
  const digits = String(n);
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '[,_\\u2009\\u00a0 ]?');
  return new RegExp(`(?<![\\d.])${grouped}(?![\\d.])`).test(line);
}
export function overCeilingLine(out: string, set: string, size: number, ceiling: number): string | null {
  return out.split('\n').find((l) => new RegExp(`(?<![A-Za-z0-9])${set}(?![A-Za-z0-9])|${set}_`).test(l) && namesNumber(l, size) && namesNumber(l, ceiling) && namesNumber(l, size - ceiling)) ?? null;
}
