import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect } from 'vitest';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  1: 'AC1 #5726.aba3c225',
  2: 'AC2 #5726.192d5683',
  3: 'AC3 #5726.a376101b',
  4: 'AC4 #5726.08059f8a',
} as const;

export type Json = Record<string, any>;
export type Problems = Record<string, string[]>;
export type Planted = 'dry_run_in_held_look' | 'dry_run_keeps_look';
type Kind = 'flat' | '3D';
const KINDS: readonly Kind[] = ['flat', '3D'];
const REFUSAL: Record<Kind, string> = { flat: 'role_unresolved', '3D': 'ref_unresolved' };

const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 700);

let home = '';
let evidence = '';
const looks: Record<string, string> = {};

export function useDeepShow(): void {
  beforeAll(() => {
    if (process.platform !== 'darwin') expect.fail(`INCONCLUSIVE: the 3D document draws on macOS's Metal device and this is ${process.platform}; this is not a pass`);
    const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
    const build = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    expect(build.status, `cargo build --locked --bin deep-show: ${build.error?.message ?? build.stderr.slice(-3000)}`).toBe(0);
    home = mkdtempSync(join(tmpdir(), 'da5726-'));
    evidence = join(home, 'evidence');
    copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), join(home, 'deep-show'), constants.COPYFILE_FICLONE);
    looks['mossy'] = storedLook('mossy', 'moss', '#c5dd8f');
    looks['ferny'] = storedLook('ferny', 'fern', '#9fc9f2');
  }, 3_600_000);
  afterAll(() => { if (home) rmSync(home, { recursive: true, force: true }); });
}

function storedLook(id: string, role: string, color: string): string {
  const look = JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as Json;
  const bytes = JSON.stringify({ ...look, id, palette: { ...look.palette, [role]: color }, roles: { ...look.roles, [role]: role, accent: role } });
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha256.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha256.slice(0, 2), sha256.slice(2)), bytes);
  return sha256;
}

const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
const SIZE = [320, 200];

function filled(kind: Kind, role: string, look?: 'mossy' | 'ferny'): Json {
  const paint = { fill: { role } };
  const items: Json = kind === 'flat'
    ? { block: { kind: 'rect@1', params: { box: [80, 50, 160, 100], paint } } }
    : {
      cam: { kind: 'camera@1', params: { projection: 'perspective', position: [1.6, 3.6, 5.6], target: [0, 0, 0], fov: 34 } },
      sun: { kind: 'light.sun@1', params: { illuminance: 2, color: [1, 1, 1], shadow: true }, at: { rot: [-55, 25, 0] } },
      block: { kind: 'mark.box@1', params: { size: [1.6, 1.6, 1.6], paint } },
    };
  return {
    format: 1, title: `A ${kind} block`, description: `A ${kind} block filled in a role of a look.`, size: SIZE,
    ...(kind === 'flat' ? { profile: 'figure' } : { profile: 'scene', camera: 'cam', requires: { modules: { scene3d: '^1' } } }),
    ...(look ? { look: { asset: `${look}@1` }, assets: { [look]: { sha256: looks[look], license: LICENSE } } } : {}),
    items: Object.fromEntries(Object.entries(items).map(([id, item], i) => [id, { id, name: id, order: `a${i}`, ...item }])),
  };
}

const SESSION = 'sess-alpha';
const DOCS = { before: '01JB5726D00000000000000001', checked: '01JB5726D00000000000000002', later: '01JB5726D00000000000000003', last: '01JB5726D00000000000000004' } as const;
const show = (doc: keyof typeof DOCS, document: Json): Json =>
  ({ call: 'deep_show', session: SESSION, doc: DOCS[doc], document, t: '0s', size: SIZE, include: ['issues', 'pixels'] });
const dryRun = (doc: keyof typeof DOCS, document: Json): Json => ({ ...show(doc, document), dry_run: true });

function replies(calls: Json[], planted?: Planted): Json[] {
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1_000 } } },
    panels: Object.fromEntries(Object.keys(DOCS).map((name) => [name, { rect: [0, 0, 1280, 800] }])),
    docs: Object.fromEntries(Object.entries(DOCS).map(([name, id]) => [id, { panel: name }])),
    calls, ...(planted ? { planted } : {}),
  };
  const run = spawnSync(join(home, 'deep-show'), ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const answer = JSON.parse(run.stdout.trim() || '{}') as Json;
  if (planted && answer['code'] === 'bad_input') expect.fail(`BLOCKED: deep-show run knows no planted ${planted}: ${shown(answer)}; this is not a pass`);
  expect(answer['ok'], `deep-show run answers the scenario: ${shown(answer)} ${run.stderr.slice(-1500)}`).toBe(true);
  return answer['replies'] as Json[];
}

function unlikeTheShow(want: { dry: string; show: string }, calls: Json[], planted?: Planted): { problems: string[]; show: Json } {
  const answers = replies(calls, planted);
  const [dry, shownAfter] = answers.slice(-2) as [Json, Json];
  for (const before of answers.slice(0, -2)) expect(before['outcome'], `the document shown before: ${shown(before)}`).toBe('presented');
  expect(shownAfter['outcome'], `the show: ${shown(shownAfter)}`).toBe(want.show);
  const problems = [];
  if (dry['outcome'] !== want.dry) problems.push(`the dry run answers ${dry['outcome']}, not ${want.dry}, where the show answers ${want.show}`);
  if (JSON.stringify(dry['issues']) !== JSON.stringify(shownAfter['issues'])) problems.push(`the dry run's issues are ${shown(dry['issues'])}, the show's ${shown(shownAfter['issues'])}`);
  return { problems, show: shownAfter };
}

export function roleOnlyItsOwnLookHas(planted?: Planted): Problems {
  const problems: Problems = {};
  for (const kind of KINDS) {
    const document = filled(kind, 'moss', 'mossy');
    const both = [dryRun('checked', document), show('checked', document)];
    const want = { dry: 'checked', show: 'presented' };
    problems[`${kind}, as the first call`] = unlikeTheShow(want, both, planted).problems;
    problems[`${kind}, after a document whose look lacks the role`] = unlikeTheShow(want, [show('before', filled(kind, 'fern', 'ferny')), ...both], planted).problems;
  }
  return problems;
}

export function roleItsOwnLookLacks(planted?: Planted): Problems {
  const problems: Problems = {};
  for (const kind of KINDS) {
    const document = filled(kind, 'moss', 'ferny');
    const calls = [show('before', filled(kind, 'moss', 'mossy')), dryRun('checked', document), show('checked', document)];
    const judged = unlikeTheShow({ dry: 'refused', show: 'refused' }, calls, planted);
    expect(judged.show['issues'].map((i: Json) => i['code']), `the show's refusal: ${shown(judged.show)}`).toContain(REFUSAL[kind]);
    problems[`${kind}, after a document whose look has the role`] = judged.problems;
  }
  return problems;
}

const seen = ({ outcome, issues, snapshots }: Json): Json => ({ outcome, issues, snapshots: snapshots.map((s: Json) => s['sha256']) });

export function showsAfterADryRun(planted?: Planted): Problems {
  const problems: Problems = {};
  for (const kind of KINDS) {
    const shownBefore = { 'with nothing shown before': [], 'after a document with a look': [show('before', filled(kind, 'fern', 'ferny'))] };
    for (const [order, before] of Object.entries(shownBefore)) {
      const later = [show('later', filled(kind, 'accent')), show('last', filled(kind, 'moss'))];
      const without = replies([...before, ...later], planted).slice(-2).map(seen) as [Json, Json];
      expect([without[0]['outcome'], without[0]['snapshots'].length, without[1]['outcome']], `the later shows without the dry run: ${shown(without)}`).toEqual(['presented', 1, 'refused']);
      const after = replies([...before, dryRun('checked', filled(kind, 'moss', 'mossy')), ...later], planted).slice(-2).map(seen);
      ['accent', 'moss'].forEach((role, i) => {
        const same = JSON.stringify(after[i]) === JSON.stringify(without[i]);
        problems[`${kind}, filled in ${role}, ${order}`] = same ? [] : [`with the dry run the show answers ${shown(after[i])}, without it ${shown(without[i])}`];
      });
    }
  }
  return problems;
}

export const failing = (problems: Problems): Problems => Object.fromEntries(Object.entries(problems).filter(([, list]) => list.length > 0));
export const passing = (problems: Problems): string[] => Object.keys(problems).filter((name) => problems[name]!.length === 0);
