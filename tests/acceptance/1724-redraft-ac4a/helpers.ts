import { join } from 'node:path';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { claimsOf, lastPos, makeWorld, must, req, settle, shown, startHub, trustRepo, type Draft, type Ev, type Hub, type Line, type World } from '../322/helpers.ts';
import { Session, hubCanvasCore, judgedBy, modulesOf, outcomeOf, prerequisites, runsOfCheck, sayRuns, sayVerdicts, specYaml, type DocCheck } from '../1723/helpers.ts';
import { DOC, FINAL, PRESSES, game, putEvidence, type Rules, program } from '../1164/helpers.ts';

export { cleanup, must } from '../322/helpers.ts';
export { judgedBy, outcomeOf, sayRuns, sayVerdicts };
export type { Ev, Line };

export const AC4 = '#1724.c899d04b';
export const TEST_MS = 3_600_000;
export const LOGIC_ISSUE = '#171';

export const GAME_FILE = 'game/tictactoe.json';
export const ASK = `build the tic-tac-toe game and save it as ${GAME_FILE}`;
const SAVED_SH = '.deepbuild/checks/game-saved.sh';
const SAVED_TEST = '.deepbuild/checks/game-saved.test.js';
const R1_FILES: Record<string, string> = {
  [SAVED_SH]: `#!/bin/sh\nnode --test ${SAVED_TEST}\n`,
  [SAVED_TEST]: `const test = require('node:test');\nconst assert = require('node:assert');\ntest('the game is saved', () => {\n  assert.ok(require('node:fs').existsSync(require('node:path').join(__dirname, '..', '..', 'game', 'tictactoe.json')), '${GAME_FILE} is not saved');\n});\n`,
};
const DRAFT: Draft = { ask: ASK, requirements: [req('R1', `The tic-tac-toe game is saved as ${GAME_FILE}`, { check: SAVED_SH, asserts: [`${SAVED_TEST}:4`] })], deliverables: [GAME_FILE], budget: null };

export const RUNS = 2;
const cell = (n: number): string => `c${n}`;
export function botKeys(): Record<string, [number, number][]> {
  const keys: Record<string, [number, number][]> = {};
  for (const p of PRESSES) (keys[cell(Number(p.key))] ??= []).push([p.s, 1]);
  return keys;
}
export const BOARD_END = 'board_end';
export const boardEndWhen = (): string => [...FINAL.map((v, i) => `rules.board[${i}] == ${v}`), 'rules.winner == 1'].join(' && ');
export const PLAYTEST: DocCheck = {
  name: 'game-playtest', kind: 'playtest', doc: DOC,
  input: { bots: [{ policy: { keys: botKeys() } }], runs: RUNS, seed: 1724, span: { steps: 360 }, goals: [{ name: BOARD_END, when: boardEndWhen() }] },
};

export function coreModules(who: string): string[] {
  prerequisites(who);
  const core = hubCanvasCore()!;
  return modulesOf(core);
}

export interface GameRun { w: World; hub: Hub; s: Session; claim: string; since: number; events: Ev[]; ran: Line[] }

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

export async function playGame(rules: Rules, who: string): Promise<GameRun> {
  const p = program(rules);
  const w = makeWorld({ drafts: [DRAFT], spec: specYaml([PLAYTEST]), files: R1_FILES });
  await trustRepo(w, true);
  const hub = await startHub(w);
  putEvidence(join(w.root, 'evidence'), p.bytes);
  const s = new Session(w);
  const ref = await openTask(hub, s, who);
  const since = await lastPos(hub);
  const document = game(p.sha);
  const sent = await s.mcp('deep_show', { doc: DOC, document: JSON.stringify(document) });
  await s.write(GAME_FILE, `${JSON.stringify(document, null, 2)}\n`);
  const stop = await s.stop(`The tic-tac-toe game is shown as doc ${DOC} and saved in ${GAME_FILE}.`);
  const claimed = await settle(hub, (all) => claimsOf(all, ref, since).length > 0, 120_000);
  const made = claimsOf(claimed, ref, since)[0];
  must(made !== undefined, `BLOCKED: ${who} the stop after showing and saving the game must make a claim for ${ref}: none was recorded (deep_show answered ${JSON.stringify(sent.value ?? sent.reply).slice(0, 600)}; the stop's reply: ${shown(stop)})`);
  const claim = `claim:${made.id}`;
  const ran: Line[] = [];
  const run = await s.mcp('deep_run', { check: PLAYTEST.name, claim });
  ran.push({ check: PLAYTEST.name, isError: run.isError, value: run.value });
  const events = await judgedOrStood(hub, claim);
  return { w, hub, s, claim, since, events, ran };
}

async function judgedOrStood(hub: Hub, claim: string): Promise<Ev[]> {
  let newest = '';
  let seen = 0;
  return settle(hub, (all) => {
    const last = judgedBy(all, claim).at(-1);
    if (!last) return false;
    if (last.id !== newest) { newest = last.id; seen = Date.now(); }
    return Date.now() - seen > 45_000;
  }, 1_800_000);
}

export const unblockAsks = (events: readonly Ev[], since: number): Ev[] => events.filter((e) => e.log_pos > since && e.kind === 'ask.created' && e.data.kind === 'unblock');
export const namesIssue = (e: Ev, issue: string): boolean => new RegExp(`${issue}(?![0-9])`).test(JSON.stringify(e.data));
export const sayAsks = (asks: readonly Ev[]): string => asks.map((a) => JSON.stringify(a.data).slice(0, 600)).join(' | ') || 'none';

export interface PlayRun { outcome: string; replay: string; track: string }
export async function playtestResults(w: World, events: readonly Ev[], claim: string): Promise<{ finished: Ev | undefined; results: PlayRun[]; text: string }> {
  const finished = runsOfCheck(events, claim, PLAYTEST.name).map((r) => r.finished).filter((f): f is Ev => f !== undefined).at(-1);
  const shas = ((finished?.data.evidence ?? []) as unknown[]).map((e) => String(e).replace(/^ev:/, ''));
  const store = await openEvidenceStore({ root: join(w.root, 'evidence'), readOnly: true });
  const texts: string[] = [];
  for (const sha of shas) {
    try { texts.push(Buffer.from(await store.read(sha)).toString('utf8')); } catch (error) { texts.push(`<evidence ${sha} unreadable: ${(error as Error).message}>`); }
  }
  const results: PlayRun[] = [];
  const visit = (v: unknown): void => {
    if (Array.isArray(v)) { v.forEach(visit); return; }
    if (v && typeof v === 'object') {
      const o = v as Line;
      if ('replay' in o && 'outcome' in o && 'track' in o) results.push({ outcome: typeof o.outcome === 'string' ? o.outcome : JSON.stringify(o.outcome), replay: String(o.replay ?? ''), track: String(o.track ?? '') });
      else Object.values(o).forEach(visit);
    }
  };
  const parsedOrNothing = (t: string): unknown => { try { return JSON.parse(t); } catch { return undefined; } };
  for (const t of texts) visit(parsedOrNothing(t));
  return { finished, results, text: texts.join('\n') };
}
