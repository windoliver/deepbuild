import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Canvas, checkPacks } from '../../../packages/hub/src/canvas.ts';
import { Packs, readPack } from '../../../packages/hub/src/packs.ts';
import { CHARCOAL, REPO, SNOW, STUDIO, plantedSnow, sha256, show, studioPresets, stylizedLook, word, type Json } from './helpers.ts';

const PRESETS = '#1618.cdb56d52';
const STYLIZED = '#1618.c3913912';
const TIMEOUT = 3_600_000;
const made: string[] = [];
let built = 'not built';

const temp = (tag: string): string => {
  const dir = mkdtempSync(join(tmpdir(), `dh1618-${tag}-`));
  made.push(dir);
  return dir;
};

beforeAll(() => {
  const env: NodeJS.ProcessEnv = { ...process.env, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  delete env['CARGO_TARGET_DIR'];
  for (const k of Object.keys(env)) if (k.startsWith('GIT_')) delete env[k];
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  built = run.error ? `cargo could not run: ${run.error.message}` : run.status === 0 ? '' : `cargo build --locked --bin deep-show failed:\n${run.stderr.slice(-4000)}`;
}, TIMEOUT);

afterAll(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

async function packCheck(folder: string): Promise<Json> {
  expect(built, 'the canvas core builds: cargo build --locked --bin deep-show').toBe('');
  const pack = readPack(folder, true);
  const packs = new Packs(join(temp('home'), '.deepbuild'));
  const dir = packs.stage(pack);
  const canvas = new Canvas(temp('evidence'));
  try {
    const rows = await checkPacks(canvas, [{ id: pack.id, dir }], packs.checks);
    const row = rows.find((r) => r['pack'] === pack.id && r['version'] === pack.version);
    expect(row, `the pack check answers a row for ${pack.ref}: ${show(rows)}`).toBeDefined();
    return row as Json;
  } finally {
    canvas.close();
  }
}

describe(`${PRESETS} at pack check, studio@1's presets pass material plausibility and a planted preset at base colour 0.98 is refused`, () => {
  it(`${PRESETS} the shipped studio@1 folder, presets and all, is installed by the canvas core's pack check`, async () => {
    const { materials } = studioPresets();
    expect(Object.keys(materials).length, 'studio@1 ships material presets').toBeGreaterThan(0);
    const row = await packCheck(STUDIO);
    expect({ state: row['state'], issues: row['issues'] }, `studio@1 passes its pack check: ${show(row)}`).toEqual({ state: 'installed', issues: [] });
  }, TIMEOUT);

  it(`${PRESETS} a copy of studio@1 with a planted preset at base colour 0.98 is refused at pack check, an issue naming bright_share and the preset`, async () => {
    const copy = join(temp('planted'), 'studio-1.0.0');
    cpSync(STUDIO, copy, { recursive: true });
    const { materials } = studioPresets(copy);
    const manifest = JSON.parse(readFileSync(join(copy, 'pack.json'), 'utf8')) as Json;
    manifest['materials'] = { ...(manifest['materials'] as Json), [SNOW]: plantedSnow(materials) };
    writeFileSync(join(copy, 'pack.json'), JSON.stringify(manifest, null, 2));
    const row = await packCheck(copy);
    expect(row['state'], `the planted copy is refused: ${show(row)}`).toBe('refused');
    const issues = (Array.isArray(row['issues']) ? row['issues'] : []).map((i: unknown) => (typeof i === 'string' ? i : show(i, 2000)));
    expect(issues.filter((i: string) => word('bright_share').test(i) && word(SNOW).test(i)), `an issue names bright_share and ${SNOW}: ${show(row['issues'])}`).not.toEqual([]);
  }, TIMEOUT);
});

const SESSION = 'sess-1618';
const SESSIONS = { [SESSION]: { thread: 'thread-1618', name: 'Claude Code: stylized materials', process: { pid: 4100, start: 1_000 } } };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 4100, ppid: 3000, start: 1_000 }];
const CC0 = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Made at test time by the #1618 acceptance tests.' };
const ulid = (prefix: string, n: number): string => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
const PIECE = 'charcoal_block';

function put(root: string, bytes: Uint8Array): string {
  const sha = sha256(bytes);
  mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function requirementRow(pbr: 'stylized' | 'physical'): { row: Json; verdict: Json } {
  expect(built, 'the canvas core builds: cargo build --locked --bin deep-show').toBe('');
  const bin = join(REPO, 'target', 'debug', 'deep-show');
  expect(existsSync(bin), `${bin} is built`).toBe(true);
  const evidence = temp('show');
  const glb = put(evidence, CHARCOAL());
  const look = stylizedLook(pbr, `look-1618-${pbr}`);
  put(evidence, look.bytes);
  const doc = ulid('01JB1618D', 1);
  const document = {
    format: 1, profile: 'scene', title: 'Charcoal block', description: `A charcoal-black block under a pbr: ${pbr} look.`, size: [480, 360],
    requires: { modules: { scene3d: '^1' } }, look: { asset: `${look.id}@1`, theme: 'light' },
    assets: { [look.id]: { sha256: look.sha, license: CC0 } },
    layers: { 'you-main': { writer: 'you:you', title: 'You', order: 'a0' } },
    items: { [PIECE]: { id: PIECE, kind: 'mesh.asset@1', name: 'Charcoal block', order: 'a0', layer: 'you-main', params: { sha256: glb, node: 0 } } },
  };
  const claim = `claim:${ulid('01JB1618C', 1)}`;
  const req = `req:${ulid('01JB1618Q', 1)}`;
  const scenario = {
    evidence, sessions: SESSIONS, processes: PROCESSES, panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [doc]: { panel: 'main', document } },
    claims: { [claim]: { session: SESSION, deliverables: [doc], requirements: [{ id: req, check: { kind: 'material.plausible', items: [PIECE] } }] } },
    calls: [{ call: 'verdict', claim }],
  };
  let stdout = '';
  let failure = '';
  try {
    stdout = execFileSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL', stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    const x = e as { stdout?: string; stderr?: string; message?: string };
    failure = `deep-show run fails: ${String(x.stderr ?? x.message ?? '').slice(-2000)}`;
  }
  expect(failure, 'deep-show run answers the scenario').toBe('');
  const answer = JSON.parse(stdout.split('\n').find((l) => l !== '') ?? '{}') as Json;
  expect(answer['ok'], `deep-show run answers ok: ${show(answer, 2000)}`).toBe(true);
  const verdict = (Array.isArray(answer['replies']) ? answer['replies'][0] : undefined) as Json | undefined;
  const row = (Array.isArray(verdict?.['requirements']) ? (verdict!['requirements'] as Json[]) : []).find((r) => r['id'] === req);
  expect(row, `the verdict has a row for the material.plausible requirement: ${show(verdict, 2000)}`).toBeDefined();
  return { row: { ...row!, req }, verdict: verdict! };
}

describe(`${STYLIZED} a requirement naming material plausibility on a piece under a pbr: stylized look is INCONCLUSIVE with one ask`, () => {
  it(`${STYLIZED} the requirement {kind: material.plausible, items: [${PIECE}]} on a charcoal piece under pbr: stylized reads INCONCLUSIVE with exactly one ask, and under pbr: physical it is neither INCONCLUSIVE nor PASS`, async () => {
    const { row, verdict } = requirementRow('stylized');
    expect(row['result'], `under pbr: stylized the requirement is INCONCLUSIVE: ${show(row, 2000)}`).toBe('INCONCLUSIVE');
    const asks = Array.isArray(row['asks']) ? (row['asks'] as unknown[]) : [];
    expect(asks.length, `the row carries exactly one ask: ${show(row['asks'] ?? null)}`).toBe(1);
    const all = Array.isArray(verdict['asks']) ? (verdict['asks'] as unknown[]) : asks;
    expect(all.filter((a) => show(a, 4000).includes(String(row['req']))).length, `the verdict asks once for the requirement: ${show(verdict['asks'] ?? null)}`).toBeLessThanOrEqual(1);
    const physical = requirementRow('physical').row;
    expect(['INCONCLUSIVE', 'PASS'], `under pbr: physical the charcoal piece's requirement is neither: ${show(physical, 2000)}`).not.toContain(physical['result']);
  }, TIMEOUT);
});
