import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import {
  CLI, DEEP_HOOK, REPO, asksRaised, cleanup, claimsOf, git, lastPos, makeWorld, must, req, settle, startHub, trustRepo,
  type Draft, type Ev, type Hub, type Line, type World,
} from '../322/helpers.ts';
import { Session, evidenceText, judged, judgedBy, modulesOf, outcomeOf, runsOfCheck, sayRuns, sayVerdicts, specYaml, type DocCheck } from '../1723/helpers.ts';
import { PRESSES, game, program, type Rules } from '../1164/helpers.ts';

export { evidenceText, judgedBy, must, outcomeOf, runsOfCheck, sayRuns, sayVerdicts, type Ev, type Line };

export const AC4 = '#1724.c899d04b';
export const TEST_MS = 5_400_000;
export const UMBRELLA = '#171';

export const GAME = `01JB1724G${'0'.repeat(16)}1`;
export const GOAL = 'x_wins';
export const RUNS = 2;
const KEYS: Record<string, [number, number][]> = {};
for (const p of PRESSES) (KEYS[`c${p.key}`] ??= []).push([p.s, 1]);
export const PLAYTEST: DocCheck = {
  name: 'game-playtest', kind: 'playtest', doc: GAME,
  input: { bots: [{ policy: { keys: KEYS } }], runs: RUNS, seed: 1724, span: 12, goals: [{ name: GOAL, when: 'rules.winner == 1' }] },
};

const SAVED = 'game/tictactoe.json';
const PROGRAM_FILE = 'game/rules.wasm';
const ASK = `make the tic-tac-toe game and save it as ${SAVED}`;
const SAVED_SH = '.deepbuild/checks/game-saved.sh';
const SAVED_TEST = '.deepbuild/checks/game-saved.test.js';
const R1_FILES: Record<string, string> = {
  [SAVED_SH]: `#!/bin/sh\nnode --test ${SAVED_TEST}\n`,
  [SAVED_TEST]: `const test = require('node:test');\nconst assert = require('node:assert');\ntest('the game is saved', () => {\n  assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname, '..', '..', 'game', 'tictactoe.json')), '${SAVED} is not saved');\n});\n`,
};
const DRAFT: Draft = {
  ask: ASK, requirements: [req('R1', `The game is saved as ${SAVED}`, { check: SAVED_SH, asserts: [`${SAVED_TEST}:4`] })], deliverables: [SAVED], budget: null,
};

export type Core = 'with-logic' | 'without-logic';
const FEATURES: Record<Core, string[]> = { 'with-logic': [], 'without-logic': ['--features', 'test-leave-out-logic'] };
const SHIPPED = join(REPO, 'packages/hub/dist/deep-show');
let placed = false;

function builtCore(core: Core, who: string): string {
  const target = join(REPO, 'target', `acceptance-1724-ac4b-${core}`);
  const r = spawnSync(join(REPO, 'scripts/lease'), ['cargo', 'build', '--locked', '--bin', 'deep-show', ...FEATURES[core]], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PATH: `/opt/homebrew/opt/rustup/bin:${process.env['PATH'] ?? ''}`, CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: '0', CARGO_PROFILE_DEV_DEBUG: '0' },
  });
  must(r.status === 0, `BLOCKED: ${who} the canvas core ${core} doesn't build (cargo build --locked --bin deep-show ${FEATURES[core].join(' ')}): ${(r.stderr ?? '').slice(-3000)}`);
  return join(target, 'debug', 'deep-show');
}

function placeCore(core: Core, who: string): void {
  const bin = builtCore(core, who);
  const modules = modulesOf(bin);
  const ok = core === 'with-logic' ? modules.includes('logic') : modules.length > 0 && !modules.includes('logic');
  must(ok, `BLOCKED: ${who} the canvas core ${core} must ${core === 'with-logic' ? 'list' : 'lack'} the logic module in its registry: ${modules.join(', ')}`);
  must(existsSync(dirname(SHIPPED)), `BLOCKED: ${who} needs the hub's built module in ${dirname(SHIPPED)}: npm run build --workspaces`);
  must(placed || !existsSync(SHIPPED), `BLOCKED: ${who} a canvas core already sits beside the hub's built module at ${SHIPPED}, and the tests put their own there`);
  copyFileSync(bin, SHIPPED);
  chmodSync(SHIPPED, 0o755);
  placed = true;
}

export async function cleanupAll(): Promise<void> {
  await cleanup();
  if (placed) rmSync(SHIPPED, { force: true });
  placed = false;
}

async function openTask(hub: Hub, s: Session, who: string): Promise<string> {
  await s.start();
  await s.typed(ASK);
  const taskOf = (all: Ev[]): string | undefined => {
    const ask = all.find((e) => e.kind === 'user.ask' && e.session === s.id && e.data.text === ASK);
    return Array.isArray(ask?.data.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
  };
  const locked = (all: Ev[]): boolean => { const ref = taskOf(all); return ref !== undefined && all.some((e) => e.kind === 'definition.locked' && e.data.task_ref === ref); };
  const events = await settle(hub, locked, 90_000);
  const ref = taskOf(events);
  must(ref !== undefined && locked(events), `BLOCKED: ${who} the prompt "${ASK}" must open a task whose handed definition locks: ${ref ?? 'no task'}`);
  return ref;
}

export interface GameRun { w: World; hub: Hub; since: number; claim: string; shown: Line; ran: Line; events: Ev[] }

export async function gameRun(core: Core, rules: Rules, who: string): Promise<GameRun> {
  must(existsSync(CLI), `BLOCKED: ${who} needs the built CLI ${CLI}: npm run build --workspaces`);
  must(existsSync(DEEP_HOOK), `BLOCKED: ${who} needs ${DEEP_HOOK}: cargo build --locked -p deep-hook`);
  placeCore(core, who);
  const p = program(rules);
  const w = makeWorld({ drafts: [DRAFT], spec: specYaml([PLAYTEST]), files: R1_FILES });
  await trustRepo(w, true);
  const hub = await startHub(w);
  const s = new Session(w);
  const since = await lastPos(hub);
  const ref = await openTask(hub, s, who);
  mkdirSync(join(w.repo, 'game'), { recursive: true });
  writeFileSync(join(w.repo, PROGRAM_FILE), p.bytes);
  const stored = await s.mcp('deep_evidence', { path: join(w.repo, PROGRAM_FILE), kind: 'logic.program', origin: null });
  must(!stored.isError, `BLOCKED: ${who} deep_evidence of the rules program ${PROGRAM_FILE} (${p.sha}) must store it: ${JSON.stringify(stored.value ?? stored.reply).slice(0, 900)}`);
  const document = game(p.sha);
  const shown = await s.mcp('deep_show', { doc: GAME, document: JSON.stringify(document) });
  if (core === 'with-logic') must(!shown.isError && shown.value?.outcome === 'presented', `BLOCKED: ${who} deep_show of the game must be presented by a canvas core with logic: ${JSON.stringify(shown.value ?? shown.reply).slice(0, 1200)}`);
  await s.write(SAVED, `${JSON.stringify(document, null, 2)}\n`);
  git(w.tmp, w.repo, ['add', '.']);
  git(w.tmp, w.repo, ['commit', '-q', '-m', 'the tic-tac-toe game']);
  const claimed = await s.mcp('deep_claim', { task_ref: ref, attempt: null, commit: null, scope: 'session', predictions: null });
  must(!claimed.isError, `BLOCKED: ${who} deep_claim of ${ref} must be taken: ${JSON.stringify(claimed.value ?? claimed.reply).slice(0, 900)}`);
  const made = claimsOf(await settle(hub, (all) => claimsOf(all, ref, since).length > 0, 90_000), ref, since).at(-1);
  must(made !== undefined, `BLOCKED: ${who} deep_claim of ${ref} recorded no claim`);
  const claim = `claim:${made.id}`;
  const ran = await s.mcp('deep_run', { check: PLAYTEST.name, claim });
  const events = await judged(hub, claim, PLAYTEST.name);
  return { w, hub, since, claim, shown: shown.value ?? shown.reply, ran: ran.value ?? ran.reply, events };
}

export const unblockAsks = (events: readonly Ev[], since: number): Ev[] => asksRaised(events, since).filter((e) => e.data.kind === 'unblock');
export const namesUmbrella = (e: Ev): boolean => /#171\b/.test(JSON.stringify(e.data));
export const sayAsks = (asks: readonly Ev[]): string => asks.map((e) => `${String(e.data.kind)} ${JSON.stringify(e.data).slice(0, 600)}`).join(' | ') || 'none';

export async function askedAfter(g: GameRun, waitMs: number): Promise<Ev[]> {
  return settle(g.hub, (all) => unblockAsks(all, g.since).length > 0, waitMs);
}

function collect(v: unknown, out: Line[]): void {
  if (Array.isArray(v)) { for (const x of v) collect(x, out); return; }
  if (!v || typeof v !== 'object') return;
  const o = v as Line;
  if ('replay' in o && 'track' in o && 'outcome' in o) out.push(o);
  for (const x of Object.values(o)) collect(x, out);
}

export async function runResults(w: World, finished: Ev | undefined): Promise<Line[]> {
  const shas = ((finished?.data.evidence ?? []) as unknown[]).map((e) => String(e).replace(/^ev:/, ''));
  const out: Line[] = [];
  if (!shas.length) return out;
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), readOnly: true });
  for (const sha of shas) {
    try { collect(JSON.parse(Buffer.from(await store.read(sha)).toString('utf8')), out); } catch { continue; }
  }
  return out;
}

