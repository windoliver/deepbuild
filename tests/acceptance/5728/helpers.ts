import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Fields = Record<string, any>;

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  applied: 'AC1 #5728.a93659df',
  refused: 'AC2 #5728.f9584a4f',
  renderBack: 'AC3 #5728.60f1c0eb',
  twins: 'AC4 #5728.477608c9',
} as const;

export const PATCH_IN_HELD_LOOK = 'patch_in_held_look';
export const RENDER_BACK_IN_HELD_LOOK = 'render_back_in_held_look';

const SESSION = 'sess-alpha';
const SIZE = [320, 240];

const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 900);

function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

const made: string[] = [];
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5728-'));
  made.push(dir);
  return dir;
}

let deepShow = '';
export function buildDeepShow(): void {
  const args = ['build', '--locked', '--bin', 'deep-show'];
  const env = { ...process.env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' };
  const run = spawnSync('cargo', args, { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.status !== 0) blocked(`cargo ${args.join(' ')} failed: ${run.error?.message ?? run.stderr.slice(-2000)}`);
  deepShow = join(scratch(), 'deep-show');
  copyFileSync(join(process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target'), 'debug', 'deep-show'), deepShow);
}

const CLEAN = JSON.parse(readFileSync(join(REPO, 'crates/deep-canvas-marks/looks/clean.json'), 'utf8')) as Fields;
const LOOKS = { 'moss-gold': '#f0d070', 'moss-blue': '#b0c8f0', 'no-moss': null } as const;
type LookName = keyof typeof LOOKS;

function storeLook(evidence: string, name: LookName): string {
  const moss = LOOKS[name];
  const look = {
    ...CLEAN, id: name,
    palette: { ...CLEAN['palette'], ...(moss === null ? {} : { moss_color: moss }) },
    roles: { ...CLEAN['roles'], ...(moss === null ? {} : { moss: 'moss_color' }) },
  };
  const text = Buffer.from(JSON.stringify(look));
  const sha = createHash('sha256').update(text).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), text);
  return sha;
}

export type Kind = 'flat' | '3D';
export const KINDS: readonly Kind[] = ['flat', '3D'];
export interface Doc { id: string; kind: Kind; look: LookName | null; role: 'moss' | 'muted' }

const FIRST = '01JB57280A0000000000000001';
const OTHER = '01JB57280B0000000000000002';
const LOOKLESS = '01JB57280C0000000000000003';

function itemsOf({ kind, role }: Doc): Json {
  const paint = { fill: { role } };
  if (kind === 'flat') return { leaf: { id: 'leaf', name: 'Leaf', order: 'a0', kind: 'rect@1', params: { box: [60, 40, 200, 160], paint } } };
  return {
    cam: { id: 'cam', name: 'Camera', order: 'a0', kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 5], target: [0, 0.5, 0], fov: 40 } },
    sun: { id: 'sun', name: 'Sun', order: 'a1', kind: 'light.sun@1', params: { illuminance: Math.PI, shadow: false }, at: { rot: [-40, 20, 0] } },
    leaf: { id: 'leaf', name: 'Leaf', order: 'a2', kind: 'mark.box@1', params: { size: [1.6, 1, 1], paint }, at: { pos: [0, 0.5, 0] } },
  };
}

function documentOf(evidence: string, doc: Doc): Json {
  const license = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
  return {
    format: 1, title: 'A leaf', description: 'One leaf, filled in a role of a look.', size: SIZE,
    ...(doc.kind === 'flat' ? { profile: 'figure' } : { profile: 'scene', camera: 'cam', requires: { modules: { scene3d: '^1' } } }),
    ...(doc.look === null ? {} : { look: { asset: `${doc.look}@1` }, assets: { [doc.look]: { sha256: storeLook(evidence, doc.look), license } } }),
    items: itemsOf(doc),
  };
}

type Step = (evidence: string) => { doc: Doc; show: boolean; call: Json };

const show = (doc: Doc): Step => (evidence) =>
  ({ doc, show: true, call: { call: 'deep_show', session: SESSION, doc: doc.id, document: documentOf(evidence, doc), t: '0s', size: SIZE, include: ['issues', 'pixels'] } });

const patch = (doc: Doc, path: string, value: Json, extra: { dry_run?: true } = {}): Step => () => {
  const ops = [{ op: 'set', id: 'leaf', path: `items/leaf/${path}`, value }];
  const id = extra.dry_run ? '01JB57280D0000000000000004' : '01JB57280E0000000000000005';
  return { doc, show: false, call: { call: 'deep_show', session: SESSION, doc: doc.id, patch: { patch: id, doc: doc.id, base: 1, reason: 'a patch to the leaf', ops, ...extra } } };
};

const renderBack = (doc: Doc, rev: number): Step => () =>
  ({ doc, show: false, call: { call: 'render_back', session: SESSION, doc: doc.id, t: 0, rev, size: SIZE } });

const hasError = (reply: Fields): boolean => (reply['issues'] ?? []).some((issue: Fields) => issue['severity'] === 'error');

function snapshotOf(reply: Fields): string | null {
  const snapshots = reply['snapshots'] as Fields[] | undefined;
  const blank = JSON.stringify(reply['notices'] ?? []).includes('snapshot_blank');
  return reply['outcome'] === 'presented' && !hasError(reply) && !blank && snapshots?.length === 1 ? String(snapshots[0]!['sha256']) : null;
}

function play(steps: Step[], planted?: string): Fields[] {
  if (process.platform !== 'darwin') blocked(`a 3D revision draws on macOS's Metal device, and this is ${process.platform}`);
  const evidence = scratch();
  const played = steps.map((step) => step(evidence));
  const docs = [...new Set(played.map(({ doc }) => doc.id))];
  const scenario = {
    evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1000 } } },
    panels: Object.fromEntries(docs.map((id) => [`panel-${id}`, { rect: [0, 0, 1280, 800] }])),
    docs: Object.fromEntries(docs.map((id) => [id, { panel: `panel-${id}` }])),
    calls: played.map(({ call }) => call),
    ...(planted === undefined ? {} : { planted }),
  };
  const run = spawnSync(deepShow, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
  const line = `${run.stdout ?? ''}`.split('\n').find(Boolean);
  const answer = line === undefined ? null : JSON.parse(line) as Fields;
  const replies = answer?.['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] as Fields[] : [];
  if (replies.length !== played.length) {
    blocked(`deep-show run${planted === undefined ? '' : ` with planted ${planted}`} answered ${answer ? shown(answer) : `nothing, exit ${run.status ?? run.signal}: ${`${run.stderr ?? ''}`.slice(-900)}`}`);
  }
  played.forEach(({ show: isShow, doc }, at) => {
    const drawsNoLookOfItsOwn = doc.look === null;
    if (isShow && !drawsNoLookOfItsOwn && snapshotOf(replies[at]!) === null) blocked(`the document ${doc.id} in the look ${doc.look} isn't presented: ${shown(replies[at])}`);
  });
  return replies;
}

const first = (kind: Kind, look: LookName, role: Doc['role']): Doc => ({ id: FIRST, kind, look, role });
const other = (kind: Kind, look: LookName, role: Doc['role']): Doc => ({ id: OTHER, kind, look, role });

const ROLE_CODE = { flat: 'role_unresolved', '3D': 'ref_unresolved' } as const;

export const APPLIED = 'applied';
export const REFUSED_OVER_ROLE = 'refused over the leaf\'s role';

function patchReading(kind: Kind, reply: Fields): string {
  if (reply['outcome'] === 'applied' && !hasError(reply)) return APPLIED;
  const overRole = (reply['issues'] ?? []).some((issue: Fields) => issue['code'] === ROLE_CODE[kind] && `${issue['path']}`.startsWith('items/leaf/params/paint/fill'));
  return reply['outcome'] === 'refused' && overRole ? REFUSED_OVER_ROLE : shown(reply);
}

export function renameAfterALookWithoutItsRole(kind: Kind, planted?: string): { dryRun: string; patch: string } {
  const doc = first(kind, 'moss-gold', 'moss');
  const steps = [show(doc), show(other(kind, 'no-moss', 'muted')), patch(doc, 'name', 'A renamed leaf', { dry_run: true }), patch(doc, 'name', 'A renamed leaf')];
  const replies = play(steps, planted);
  return { dryRun: patchReading(kind, replies[2]!), patch: patchReading(kind, replies[3]!) };
}

export function fillInARoleItsLookLacks(kind: Kind, planted?: string): string {
  const doc = first(kind, 'no-moss', 'muted');
  const steps = [show(doc), show(other(kind, 'moss-gold', 'moss')), patch(doc, 'params/paint/fill/role', 'moss')];
  return patchReading(kind, play(steps, planted)[2]!);
}

export const OWN_PICTURE = 'the picture it has with the second never shown';
export const OTHER_PICTURE = 'the picture of the second document\'s look';

export function renderBackAfterAnotherLook(patched: boolean, planted?: string): string {
  const doc = first('flat', 'moss-gold', 'moss');
  const second = other('flat', 'moss-blue', 'moss');
  const looksBack = [...(patched ? [patch(doc, 'name', 'A renamed leaf')] : []), renderBack(doc, patched ? 2 : 1)];
  const own = snapshotOf(play([show(doc), ...looksBack], planted).at(-1)!);
  const replies = play([show(doc), show(second), ...looksBack], planted);
  const secondPicture = snapshotOf(replies[1]!);
  if (own === null || own === secondPicture) blocked(`with the second document never shown, the first one's render-back is ${own ?? 'not presented'}, the second one's picture ${secondPicture}`);
  const back = snapshotOf(replies.at(-1)!);
  return back === own ? OWN_PICTURE : back === secondPicture ? OTHER_PICTURE : shown(replies.at(-1));
}

export function showOfALooklessDocument(kind: Kind, withCalls: boolean): { outcome: Json; issues: Json; snapshot: string | null } {
  const doc = first(kind, 'moss-gold', 'moss');
  const lookless: Doc = { id: LOOKLESS, kind, look: null, role: 'moss' };
  const calls = withCalls ? [patch(doc, 'name', 'A renamed leaf'), renderBack(doc, 1)] : [];
  const reply = play([show(doc), show(other(kind, 'moss-blue', 'moss')), ...calls, show(lookless)]).at(-1)!;
  return { outcome: reply['outcome'], issues: reply['issues'], snapshot: snapshotOf(reply) };
}
