import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDir } from '../1461/helpers.ts';
import { inconclusive, timingProblem } from '../1551/helpers.ts';
import { cleanup, flat, Replica, replicaBin, REPO, type SNode, type Snapshot } from '../4439/helpers.ts';

export { cleanup, flat, inconclusive, Replica, replicaBin, REPO, tempDir, timingProblem, type SNode, type Snapshot };

export const ID = {
  subtitle: '#1464.4162c2f9',
  planted: '#1464.e175058b',
  safety: '#1464.db598f87',
  names: '#1464.eca90964',
  hubStopped: '#1464.f3abe7be',
  strip: '#1464.5a83bf4e',
  speed: '#1464.b4151b2e',
  roles: '#1464.cc644676',
  untitled: '#1464.1c706dcb',
  controls: '#1464.e971c411',
  shown: '#1464.47db74f7',
} as const;

export const MIN = 60_000;
export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const QUIET_CHECK = join(REPO, 'scripts/quiet-check.mjs');
export const SAFETY = join(REPO, 'crates/deep-app/safety.json');
export const MOVES = join(REPO, 'crates/deep-app/moves.json');
export const COPY = join(REPO, 'crates/deep-app/copy/en.json');
export const BUSY = join(REPO, 'crates/deep-replica/fixtures/quiet-busy.events.jsonl');
export const UNTITLED = '01MCBH57';
export const WINDOWS = ['960x640', '1512x982'] as const;
export const THEMES = ['light', 'dark'] as const;
export const FIXTURES = ['empty', 'busy', 'hub stopped', 'source unreadable'] as const;
export const ONE_LOOK = ['--window', '1512x982', '--theme', 'light'];
export const SUBTITLE = 'Everything this session did, in one place';
export const BUDGET_MS = 60_000;
const NOWHERE = 'http://127.0.0.1:9';

export const PLANT = {
  subtitle: 'quiet-subtitle',
  fourthSize: 'fourth-text-size',
  secondAccent: 'quiet-second-accent',
  rowBorder: 'quiet-row-border',
  titleStatusColor: 'quiet-title-status-color',
  phraseThrice: 'quiet-phrase-three-times',
  noEvidence: 'quiet-card-no-evidence',
  noHoldStill: 'quiet-card-no-hold-still',
  dropsName: 'quiet-row-drops-name',
  calmWhileDown: 'stage-calm-while-hub-down',
  countsZero: 'quiet-hub-down-counts-0',
  statusStrip: 'quiet-status-strip',
  proportionalTime: 'quiet-proportional-time',
  icon18: 'icon-18-on-page',
  pageFades: 'page-fades-250ms',
  rowDrawsId: 'quiet-row-draws-id',
  popOutAsText: 'quiet-pop-out-as-text',
  controlsAlike: 'quiet-card-controls-alike',
  target18: 'quiet-target-18',
} as const;

export interface Checked { status: number | null; out: string; ms: number }
export interface SafetyRow { string: string; issue: string }
export interface Move { from: string; to: string; by: string }
export interface ReportPage { fixture: string; page: string; window: string; theme: string; picture: string }
export interface Report { pages: ReportPage[]; findings: string[] }
export interface Taste { verdict: string | null; who: string | null; when: string | null; files: Record<string, string>; note?: string }

export const said = (v: unknown): string => (JSON.stringify(v) ?? String(v)).slice(0, 400);
export const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;
export const sha256File = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');
export const isPng = (path: string): boolean => existsSync(path) && readFileSync(path).subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
export const copyText = (key: string): string => readJson<Record<string, string>>(COPY)[key] ?? '';

function envWithoutModels(plant?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const key of Object.keys(env)) if (key === 'DEEP_HUB_PLANT' || /API_KEY|AUTH_TOKEN|OAUTH_TOKEN/.test(key)) delete env[key];
  return { ...env, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0', HTTP_PROXY: NOWHERE, HTTPS_PROXY: NOWHERE, ALL_PROXY: NOWHERE, NO_PROXY: 'localhost,127.0.0.1', ...(plant ? { DEEP_HUB_PLANT: plant } : {}) };
}

export async function runQuietCheck(o: { plant?: string; args?: string[] } = {}): Promise<Checked> {
  if (!existsSync(QUIET_CHECK)) return { status: null, out: `no quiet check at ${QUIET_CHECK}`, ms: 0 };
  const base = await replicaBin(false);
  const drive = o.plant ? await replicaBin(true) : base;
  const t0 = performance.now();
  const r = spawnSync(process.execPath, [QUIET_CHECK, '--drive', drive, '--base', base, ...(o.args ?? [])], { cwd: REPO, env: envWithoutModels(o.plant), encoding: 'utf8', timeout: 15 * MIN, maxBuffer: 64 * 1024 * 1024 });
  const ms = performance.now() - t0;
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? ` ${r.error.message}` : ''}`, ms };
}

export const findingsOf = (out: string): string[] => out.split('\n').filter((line) => / · rule [^:]+: /.test(line));
export const findingsUnder = (out: string, rule: string): string[] => findingsOf(out).filter((line) => line.includes(` · rule ${rule}: `));
export const tail = (c: Checked): string => `exit ${c.status}:\n${c.out.slice(-3000)}`;

export function withRows<T>(path: string, rows: T[]): string {
  const file = join(tempDir(), path.split('/').pop()!);
  writeFileSync(file, `${JSON.stringify([...readJson<T[]>(path), ...rows], null, 2)}\n`);
  return file;
}

export function untitledSession(): string | undefined {
  if (!existsSync(BUSY)) return undefined;
  const lines = readFileSync(BUSY, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { session_id?: string; event?: { kind?: string; data?: Record<string, unknown> } });
  const id = lines.map((l) => l.session_id).find((s): s is string => typeof s === 'string' && s.startsWith(UNTITLED));
  if (!id) return undefined;
  const titled = lines.some((l) => l.session_id === id && ((l.event?.kind === 'task.created' && l.event.data?.title) || l.event?.kind === 'prompt.submitted' || (typeof l.event?.data?.name === 'string' && l.event.data.name)));
  return titled ? undefined : id;
}

export interface BusyRead { drawn: string[]; rowNames: string[]; keptName: string | undefined }

export async function readBusy(session: string): Promise<BusyRead> {
  const r = await Replica.start();
  try {
    await r.launch({ from: 'fixture', fixture: BUSY, size: [1512, 982], theme: 'light' });
    await r.wait(1000);
    const first = (await r.see()).snapshot;
    await r.open(`session/${session}`);
    await r.wait(1000);
    const page = (await r.see()).snapshot;
    const nodes = flat(first.tree);
    const rows = nodes.filter((n) => typeof n.id === 'string' && n.id.startsWith('session:') && n.name);
    const kept = nodes.find((n) => n.id === 'list' && n.name) ?? nodes.find((n) => typeof n.id === 'string' && n.id.startsWith('heading:') && n.name);
    const drawn = [first, page].flatMap((s) => (s.runs ?? []).map((run) => run.text));
    return { drawn, rowNames: [...new Set(rows.map((n) => n.name!))], keptName: kept?.name ?? undefined };
  } finally {
    await r.stop();
  }
}
