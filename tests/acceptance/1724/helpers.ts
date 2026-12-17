import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Stand, cleanup, makeHome, readEvidence, showArgs, showSchema, snapsOf, startHub, t26, uuidOf, type JsonObject, type Line } from '../806/helpers.ts';
import { decodePng, mostCommon } from '../1719/helpers.ts';

export { cleanup, type JsonObject, type Line };

for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete process.env[name];

export const AC = {
  scene: '#1724.35652ea7',
  claim: '#1724.49880eed',
  asks: '#1724.2ba10ffd',
  game: '#1724.c899d04b',
  readings: '#1724.62872105',
} as const;

export const TEST_MS = 1_800_000;
const HERE = fileURLToPath(new URL('.', import.meta.url));
export const REPO = join(HERE, '..', '..', '..');
const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const brief = (v: unknown, n = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, n);

export const DOC = `01JB1724D${'0'.repeat(16)}1`;
export const GAME_DOC = `01JB1724G${'0'.repeat(16)}1`;
export const SIZE: [number, number] = [640, 400];
export const PATCHED = 'crate';
export const FLOATING = 'crate';
const SLAB_TOP = 0.1;
const CRATE = 0.5;
const RESTING_Y = SLAB_TOP + CRATE / 2;
export const MOVE_X = 1.5;

export const BOX_GLB = join(REPO, 'tests', 'acceptance', '1729', 'fixtures', 'Box.glb');
export const BOX_SHA = 'ed52f7192b8311d700ac0ce80644e3852cd01537e4d62241b9acba023da3d54e';
export const STUDIO_LOOK = join(REPO, 'packs', 'studio-1.0.0', 'looks', 'physical_neutral.json');

const CC0 = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };
const CC_BY = { id: 'CC-BY-4.0', terms: 'https://creativecommons.org/licenses/by/4.0/legalcode', shareable: true, credit: 'Box: Cesium, CC BY 4.0' };
const APACHE = { id: 'Apache-2.0', terms: 'https://www.apache.org/licenses/LICENSE-2.0', shareable: true, credit: 'studio@1' };

export function studioSha(): string { return sha256(readFileSync(STUDIO_LOOK)); }

export function scene(crateLift = 0): JsonObject {
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 3, 9], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 60 } },
    sky: { kind: 'sky@1', params: { top: [0.3, 0.32, 0.36, 1], low: [0.55, 0.5, 0.45, 1], ambient_top: [0.4, 0.4, 0.45], ambient_low: [0.25, 0.22, 0.2] } },
    sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 0.95, 0.9], shadow: true }, at: { rot: [-45, 30, 0] } },
    slab: { kind: 'mark.box@1', params: { size: [8, SLAB_TOP, 6] }, at: { pos: [0, SLAB_TOP / 2, 0] } },
    tower: { kind: 'composites.tower@1', params: { width: 1.2, height: 2.4, merlons: 3 }, at: { pos: [-2.2, SLAB_TOP, -0.5] } },
    model: { kind: 'mesh.asset@1', params: { sha256: BOX_SHA, node: { scene: 0 } }, at: { pos: [2.2, SLAB_TOP + 0.5, -0.5] } },
    [PATCHED]: { kind: 'mark.box@1', params: { size: [CRATE, CRATE, CRATE] }, at: { pos: [-0.75, RESTING_Y + crateLift, 1] } },
  };
  const out: JsonObject = {};
  let k = 0;
  for (const [id, item] of Object.entries(items)) out[id] = { id, name: id, order: `a${String(k++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title: 'A lit yard', description: 'A lit yard: a #1724 dry-run fixture.', size: SIZE, camera: 'cam',
    transport: { span: '2s' }, requires: { modules: { scene3d: '^1', building: '^1' } }, packs: ['deepbuild/composites@1.0.0'],
    look: { asset: 'physical_neutral@1' },
    assets: { physical_neutral: { sha256: studioSha(), license: APACHE }, box_model: { sha256: BOX_SHA, kind: 'mesh', license: CC_BY } },
    items: out,
  };
}
export const CLEAN = (): JsonObject => scene(0);
export const TWIN = (): JsonObject => scene(0.2);
export const MOVE = (): JsonObject => ({ op: 'set', id: PATCHED, path: `items/${PATCHED}/at/pos`, value: [-0.75 + MOVE_X, RESTING_Y, 1] });

export interface DocCheck { name: string; kind: string; doc: string; input: JsonObject }
export const SCENE_CHECKS: DocCheck[] = [
  { name: 'scene-validate', kind: 'document.validate', doc: DOC, input: {} },
  { name: 'scene-audit', kind: 'geometry.audit', doc: DOC, input: { scope: 'scene', support: { floating: ['slab'] } } },
  { name: 'scene-determinism', kind: 'document.determinism', doc: DOC, input: { at_times: ['0s', '1s'], compare: 'same_machine' } },
];

export function specYaml(checks: readonly DocCheck[]): string {
  const lines = ['claims:', '  done:', `    checks: [${checks.map((c) => c.name).join(', ')}]`, 'checks:'];
  for (const c of checks) lines.push(`  ${c.name}:`, `    kind: ${c.kind}`, `    doc: "${c.doc}"`, `    input: ${JSON.stringify(c.input)}`);
  lines.push(
    'asks:',
    '  deadline: { taste: 3d, authority: 1d, unblock: 2d, exception: 2d, choice: 2d, definition: 4h }',
    '  default: { taste: recommended, authority: "no", unblock: stay-blocked, exception: no-change, choice: recommended, definition: leave-out }',
    '  fallback: [change-owner]',
  );
  return `${lines.join('\n')}\n`;
}

function makeRepo(dir: string, spec: string): string {
  mkdirSync(join(dir, '.deepbuild'), { recursive: true });
  writeFileSync(join(dir, '.deepbuild', 'done.yaml'), spec);
  const env = { PATH: process.env['PATH'] ?? '', HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid' };
  const git = (...args: string[]): string => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: dir, env, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '-A');
  git('commit', '-q', '-m', 'fixture');
  return git('rev-parse', 'HEAD');
}

export function putEvidence(home: string, bytes: Buffer): string {
  const h = sha256(bytes);
  const dir = join(t26.rootOf(home), 'evidence', h.slice(0, 2));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, h.slice(2)), bytes);
  return h;
}

export function hubCanvasCore(): string | undefined {
  const dist = join(REPO, 'packages', 'hub', 'dist', 'deep-show');
  if (existsSync(dist)) return dist;
  const built = ['release', 'debug'].map((p) => join(REPO, 'target', p, 'deep-show')).filter((p) => existsSync(p));
  return built.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}
export function modulesOf(bin: string): string[] {
  const evidence = join(t26.tempDir(), 'evidence');
  mkdirSync(evidence, { recursive: true });
  const sc = { evidence, sessions: {}, panels: { main: { rect: [0, 0, 800, 600] } }, docs: {}, calls: [{ call: 'registry' }] };
  const r = spawnSync(bin, ['run'], { cwd: REPO, input: `${JSON.stringify(sc)}\n`, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 300_000, killSignal: 'SIGKILL' });
  rmSync(evidence, { recursive: true, force: true });
  const last = (r.stdout ?? '').trim().split('\n').at(-1) ?? '';
  let modules: unknown;
  try { modules = (JSON.parse(last) as Line).replies?.[0]?.modules; } catch { modules = undefined; }
  if (!Array.isArray(modules)) throw Error(`BLOCKED: ${bin} run answered no registry: ${last.slice(0, 600)} ${(r.stderr ?? '').slice(-600)}`);
  return modules.map((m) => (typeof m === 'string' ? m : String((m as Line)?.name ?? JSON.stringify(m))));
}
export function prerequisites(who: string): void {
  if (!existsSync(t26.CLI)) throw Error(`BLOCKED: ${who} needs the built CLI ${t26.CLI}: npm run build --workspaces`);
  if (!existsSync(join(REPO, 'target', 'debug', 'deep-hook'))) throw Error(`BLOCKED: ${who} needs target/debug/deep-hook: cargo build --locked -p deep-hook`);
  if (!hubCanvasCore()) throw Error(`BLOCKED: ${who} needs the canvas core the hub runs: cargo build --locked -p deep-show`);
}

export interface Call { n: number; name: string; tool: string; args: string; reply: string; isError: boolean; refusal: string; tokens: number }
export interface Run { home: string; tmp: string; work: string; commit: string; hub: t26.Hub; stand: Stand; calls: Call[]; since: number }

export async function openRun(spec: string, label: string, seed: (home: string) => void = () => undefined): Promise<Run> {
  const { tmp, home } = makeHome();
  const work = join(tmp, 'work');
  mkdirSync(work);
  const commit = makeRepo(work, spec);
  writeFileSync(join(home, '.claude.json'), `${JSON.stringify({ projects: { [realpathSync(work)]: { allowedTools: [], hasTrustDialogAccepted: true } } }, null, 2)}\n`);
  seed(home);
  const hub = await startHub(home);
  const stand = Stand.start(home, realpathSync(work), 'claude-code', uuidOf(`1724:${label}:${randomBytes(4).toString('hex')}`));
  await stand.establish(hub);
  await t26.initialize(stand);
  const since = (await t26.events(hub)).at(-1)?.log_pos ?? 0;
  return { home, tmp, work: realpathSync(work), commit, hub, stand, calls: [], since };
}

const REFUSED = new Set(['refused', 'rejected', 'error', 'module_missing', 'pack_missing', 'unavailable']);
export function refusalIn(value: unknown): string {
  if (typeof value !== 'object' || value === null) return '';
  const v = value as Line;
  if (REFUSED.has(String(v['outcome']))) return `${String(v['outcome'])}${v['code'] ? ` ${String(v['code'])}` : ''}`;
  if (typeof v['code'] === 'string' && REFUSED.has(v['code'])) return v['code'];
  return '';
}

export async function call(r: Run, who: string, name: string, tool: string, args: Line): Promise<any> {
  const sent = tool === 'deep_show' ? showArgs(args, await showSchema(r.stand)) : args;
  const o = await t26.callTool(r.stand, tool, sent, 900_000);
  const replyText = JSON.stringify(o.reply ?? null);
  const c: Call = { n: r.calls.length + 1, name, tool, args: sha256(JSON.stringify(sent)), reply: sha256(replyText), isError: o.isError || o.protocolError, refusal: refusalIn(o.value), tokens: Math.ceil(replyText.length / 4) };
  r.calls.push(c);
  if (c.isError || c.refusal) throw Error(`${who} the scene run fails at call ${c.n}, ${name} (${tool}): ${c.isError ? 'answered with isError' : `refused, ${c.refusal}`}: ${brief(o.value ?? o.reply, 1500)}`);
  return o.value;
}

export async function renderBack(r: Run, who: string, rev: number): Promise<{ reply: Line; share: number; color: string; snapshot: string }> {
  const reply = await call(r, who, `render-back of revision ${rev}`, 'deep_show', { doc: DOC, rev, t: '0s', size: SIZE, include: ['pixels'] }) as Line;
  const snap = snapsOf(reply as JsonObject)[0];
  if (!snap) throw Error(`${who} the render-back of revision ${rev} holds no snapshot: ${brief(reply)}`);
  const { color, share } = mostCommon(decodePng(await readEvidence(r.home, snap.sha256)));
  return { reply, share, color, snapshot: snap.sha256 };
}

export function visibleBox(reply: Line, id: string): number[] | undefined {
  const rows = Array.isArray(reply['visible']) ? (reply['visible'] as Line[]) : [];
  const row = rows.find((x) => x?.['id'] === id);
  return Array.isArray(row?.['box']) ? (row!['box'] as number[]) : undefined;
}

export interface SceneRun { r: Run; shown: Line; first: Awaited<ReturnType<typeof renderBack>>; second: Awaited<ReturnType<typeof renderBack>>; claim: string }

export async function sceneRun(who: string, document: JsonObject, label: string): Promise<SceneRun> {
  prerequisites(who);
  const r = await openRun(specYaml(SCENE_CHECKS), label, (home) => { putEvidence(home, readFileSync(BOX_GLB)); putEvidence(home, readFileSync(STUDIO_LOOK)); });
  await call(r, who, 'deep_kinds sheet', 'deep_kinds', { op: 'sheet' });
  await call(r, who, 'deep_kinds word BoxGeometry', 'deep_kinds', { op: 'word', word: 'BoxGeometry' });
  const shown = await call(r, who, 'deep_show of the whole revision', 'deep_show', { doc: DOC, document, t: '0s', size: SIZE, include: ['issues', 'pixels'] }) as Line;
  const rev = Number(shown['rev']);
  const first = await renderBack(r, who, rev);
  const applied = await call(r, who, 'deep_show of the patch moving the crate', 'deep_show', { doc: DOC, patch: { patch: t26.ulid(), doc: DOC, base: rev, reason: 'move the crate right', ops: [MOVE()] } }) as Line;
  const second = await renderBack(r, who, Number(applied['rev']));
  const claimed = await call(r, who, 'deep_claim', 'deep_claim', { task_ref: `task:${t26.ulid()}`, attempt: 1, commit: r.commit, scope: 'session' }) as Line;
  const claim = String(claimed?.['claim'] ?? claimed?.['handle'] ?? (claimed?.['id'] ? `claim:${String(claimed['id'])}` : ''));
  for (const c of SCENE_CHECKS) await call(r, who, `deep_run ${c.name}`, 'deep_run', { check: c.name, claim: null });
  return { r, shown, first, second, claim };
}

export const verdictsOf = (events: readonly t26.Ev[], claim: string): t26.Ev[] =>
  events.filter((e) => e.kind === 'verdict.made' && (e.data['claim'] === claim || e.subject === claim || `claim:${String(e.data['claim'])}` === claim));
export const claimOf = (events: readonly t26.Ev[], r: Run): string => {
  const made = events.filter((e) => e.kind === 'claim.made' && e.log_pos > r.since && e.session === r.stand.id).at(-1);
  return made ? `claim:${made.id}` : '';
};
export const runsOn = (events: readonly t26.Ev[], claim: string): { check: string; run: string; outcome: string; finished: t26.Ev | undefined }[] =>
  events.filter((e) => e.kind === 'run.started' && (e.data['claim'] === claim || `claim:${String(e.data['claim'])}` === claim)).map((s) => {
    const finished = events.find((f) => f.kind === 'run.finished' && f.data['run'] === s.data['run']);
    return { check: String(s.data['check']), run: String(s.data['run']), outcome: String(finished?.data['outcome'] ?? 'unfinished'), finished };
  });
export async function settled(hub: t26.Hub, done: (all: t26.Ev[]) => boolean, timeoutMs = 600_000): Promise<t26.Ev[]> {
  let all = await t26.events(hub);
  for (const until = Date.now() + timeoutMs; !done(all) && Date.now() < until;) { await t26.sleep(1000); all = await t26.events(hub); }
  return all;
}
export async function judged(r: Run, claim: string, checks: readonly string[]): Promise<{ events: t26.Ev[]; verdict: t26.Ev | undefined }> {
  const events = await settled(r.hub, (all) => {
    const runs = runsOn(all, claim);
    const last = runs.filter((x) => x.finished).map((x) => x.finished!.log_pos).reduce((a, b) => Math.max(a, b), 0);
    return checks.every((c) => runs.some((x) => x.check.includes(c) && x.finished)) && verdictsOf(all, claim).some((v) => v.log_pos > last);
  });
  return { events, verdict: verdictsOf(events, claim).at(-1) };
}
export async function evidenceOf(home: string, finished: t26.Ev | undefined): Promise<string> {
  const out: string[] = [];
  for (const e of ((finished?.data['evidence'] ?? []) as unknown[]).map((x) => String(x).replace(/^ev:/, ''))) {
    if (!/^[0-9a-f]{64}$/.test(e)) { out.push(e); continue; }
    try { out.push((await readEvidence(home, e)).toString('utf8')); } catch { out.push(`<evidence ${e} unreadable>`); }
  }
  return out.join('\n');
}

export function asksAndYou(events: readonly t26.Ev[], since: number): string[] {
  const after = events.filter((e) => e.log_pos > since);
  return [
    ...after.filter((e) => e.kind === 'ask.created').map((e) => `the run raised ask:${e.id} (${String(e.data['kind'])}: ${String(e.data['question'] ?? '').slice(0, 120)})`),
    ...after.filter((e) => e.writer === 'you' || String(e.writer).startsWith('you')).map((e) => `the record holds ${e.kind} ${e.id} written by you${e.data['ask'] ? `, answering ${String(e.data['ask'])}` : ''}`),
  ];
}

export interface Readings { calls: number; refusals: number; rounds: number; tokens: number[]; asks: number }
export function readingsOf(r: Run, events: readonly t26.Ev[]): Readings {
  const shows = r.calls.filter((c) => c.tool === 'deep_show' && !c.name.startsWith('render-back'));
  return {
    calls: r.calls.length,
    refusals: r.calls.filter((c) => c.refusal || c.isError).length,
    rounds: shows.length,
    tokens: r.calls.map((c) => c.tokens),
    asks: events.filter((e) => e.log_pos > r.since && e.kind === 'ask.created').length,
  };
}
export async function keepReadings(r: Run, who: string, readings: Readings | Line): Promise<{ sha: string; value: Line }> {
  const file = 'dry-run-readings.json';
  const bytes = `${JSON.stringify({ readings, transcript: r.calls })}\n`;
  writeFileSync(join(r.work, file), bytes);
  const o = await t26.callTool(r.stand, 'deep_evidence', { path: file, kind: 'readings' }, 120_000);
  if (o.isError || o.protocolError) throw Error(`${who} deep_evidence of the run's readings is answered with isError: ${brief(o.value ?? o.reply)}`);
  const value = (o.value ?? {}) as Line;
  const sha = String(value['sha256'] ?? value['evidence'] ?? value['hash'] ?? '').replace(/^ev:/, '');
  return { sha, value: { ...value, expected: sha256(bytes) } };
}
