import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Fields = Record<string, any>;

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const AC = {
  sameBytes: 'AC1 #5734.8e98f551',
  twin: 'AC2 #5734.8190fd91',
} as const;

export const EXPORT_IN_HELD_LOOK = 'export_in_held_look';

const SESSION = 'sess-alpha';
const SIZE = [320, 240];
const RUN_LIMIT_MINUTES = 45;

const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 900);
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

const made: string[] = [];
process.on('exit', () => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });
function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-5734-'));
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
const LOOKS = { 'moss-gold': '#f0d070', 'moss-blue': '#b0c8f0' } as const;
type LookName = keyof typeof LOOKS;

function storeLook(evidence: string, name: LookName): string {
  const look = {
    ...CLEAN, id: name,
    palette: { ...CLEAN['palette'], moss_color: LOOKS[name] },
    roles: { ...CLEAN['roles'], moss: 'moss_color' },
  };
  const text = Buffer.from(JSON.stringify(look));
  const sha = sha256(text);
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), text);
  return sha;
}

interface Doc { id: string; look: LookName | null }

const FIRST: Doc = { id: '01JB57340A0000000000000001', look: 'moss-gold' };
const SECOND: Doc = { id: '01JB57340B0000000000000002', look: 'moss-blue' };
const LOOKLESS: Doc = { id: '01JB57340C0000000000000003', look: null };

function documentOf(evidence: string, doc: Doc): Json {
  const license = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
  return {
    format: 1, title: 'A leaf', description: 'One leaf, filled in a role of a look.', size: SIZE, profile: 'figure',
    ...(doc.look === null ? {} : { look: { asset: `${doc.look}@1` }, assets: { [doc.look]: { sha256: storeLook(evidence, doc.look), license } } }),
    items: { leaf: { id: 'leaf', name: 'Leaf', order: 'a0', kind: 'rect@1', params: { box: [60, 40, 200, 160], paint: { fill: { role: 'moss' } } } } },
  };
}

interface Run { evidence: string; out: string }
type Step = (run: Run) => { doc: Doc; show: boolean; call: Json };

const show = (doc: Doc): Step => ({ evidence }) =>
  ({ doc, show: true, call: { call: 'deep_show', session: SESSION, doc: doc.id, document: documentOf(evidence, doc), t: '0s', size: SIZE, include: ['issues', 'pixels'] } });

const exportOf = (doc: Doc): Step => ({ out }) =>
  ({ doc, show: false, call: { call: 'export', doc: doc.id, out, range: { still: { t: 0 } }, video: { codec: 'png_seq' } } });

const hasError = (reply: Fields): boolean => (reply['issues'] ?? []).some((issue: Fields) => issue['severity'] === 'error');

function snapshotOf(reply: Fields): string | null {
  const snapshots = reply['snapshots'] as Fields[] | undefined;
  const blank = JSON.stringify(reply['notices'] ?? []).includes('snapshot_blank');
  return reply['outcome'] === 'presented' && !hasError(reply) && !blank && snapshots?.length === 1 ? String(snapshots[0]!['sha256']) : null;
}

function play(steps: Step[], planted?: string): { replies: Fields[]; out: string } {
  if (process.platform !== 'darwin') blocked(`an export draws on macOS's Metal device, and this is ${process.platform}`);
  const dir = scratch();
  const run = { evidence: join(dir, 'evidence'), out: join(dir, 'frames') };
  mkdirSync(run.evidence);
  const played = steps.map((step) => step(run));
  const docs = [...new Set(played.map(({ doc }) => doc.id))];
  const scenario = {
    evidence: run.evidence,
    sessions: { [SESSION]: { thread: 'thread-alpha', name: 'Test agent alpha', process: { pid: 4100, start: 1000 } } },
    panels: Object.fromEntries(docs.map((id) => [`panel-${id}`, { rect: [0, 0, 1280, 800] }])),
    docs: Object.fromEntries(docs.map((id) => [id, { panel: `panel-${id}` }])),
    calls: played.map(({ call }) => call),
    ...(planted === undefined ? {} : { planted }),
  };
  const spawned = spawnSync(deepShow, ['run'], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: RUN_LIMIT_MINUTES * 60_000, killSignal: 'SIGKILL' });
  const named = `deep-show run${planted === undefined ? '' : ` with planted ${planted}`}`;
  if ((spawned.error as NodeJS.ErrnoException | undefined)?.code === 'ETIMEDOUT') blocked(`${named} didn't answer in ${RUN_LIMIT_MINUTES} minutes, waiting on the machine's GPU lease or stuck`);
  const line = `${spawned.stdout ?? ''}`.split('\n').find(Boolean);
  const answer = line === undefined ? null : JSON.parse(line) as Fields;
  const replies = answer?.['ok'] === true && Array.isArray(answer['replies']) ? answer['replies'] as Fields[] : [];
  if (replies.length !== played.length) {
    blocked(`${named} answered ${answer ? shown(answer) : `nothing, exit ${spawned.status ?? spawned.signal}: ${`${spawned.stderr ?? ''}`.slice(-900)}`}`);
  }
  played.forEach(({ show: isShow, doc }, at) => {
    if (isShow && doc.look !== null && snapshotOf(replies[at]!) === null) blocked(`the document ${doc.id} in the look ${doc.look} isn't presented: ${shown(replies[at])}`);
  });
  return { replies, out: run.out };
}

function frameIn(out: string): string | null {
  const file = join(out, '000000.png');
  return existsSync(file) ? sha256(readFileSync(file)) : null;
}

const written = (out: string): string => (existsSync(out) ? readdirSync(out).join(', ') || 'nothing' : 'no folder');

function exportedFrame(steps: Step[], planted?: string): { frame: string | null; said: string } {
  const { replies, out } = play(steps, planted);
  const reply = replies.at(-1)!;
  return { frame: reply['outcome'] === 'exported' ? frameIn(out) : null, said: `${shown(reply)}; the export wrote ${written(out)}` };
}

function frameOfTheExportAlone(doc: Doc, planted?: string): string {
  const { frame, said } = exportedFrame([show(doc), exportOf(doc)], planted);
  if (frame === null) blocked(`the png_seq export of ${doc.id} in the look ${doc.look}, shown alone, has no frame 000000.png: ${said}`);
  return frame;
}

export const OWN_FRAME = 'the frame it has with the second never shown';
export const OTHER_FRAME = 'the frame of the second document\'s look';

export function exportOfTheFirstAfterTheSecond(planted?: string): string {
  const own = frameOfTheExportAlone(FIRST, planted);
  const secondFrame = frameOfTheExportAlone(SECOND, planted);
  if (own === secondFrame) blocked(`each document's export, shown alone, has the frame ${own}: the two looks don't give the leaf two colors in an export`);
  const { frame, said } = exportedFrame([show(FIRST), show(SECOND), exportOf(FIRST)], planted);
  if (frame === null) return `no frame 000000.png: ${said}`;
  return frame === own ? OWN_FRAME : frame === secondFrame ? OTHER_FRAME : `another frame, ${frame}`;
}

export function showOfALooklessDocument(afterAnExport: boolean): { outcome: Json; issues: Json; snapshot: string | null } {
  const steps = [show(FIRST), show(SECOND), ...(afterAnExport ? [exportOf(FIRST)] : []), show(LOOKLESS)];
  const { replies } = play(steps);
  if (afterAnExport && replies[2]!['outcome'] !== 'exported') blocked(`the export of the first document isn't exported: ${shown(replies[2])}`);
  const reply = replies.at(-1)!;
  return { outcome: reply['outcome'], issues: reply['issues'], snapshot: snapshotOf(reply) };
}
