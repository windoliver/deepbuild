import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../29/h-d.ts';
import { must, shown, waitUntil, World, type Ev, type Launch, type Line } from '../1332/helpers.ts';
import { hubHeld, type Sample } from '../1520/helpers.ts';

export { must, mustFail, waitUntil } from '../1332/helpers.ts';
export { heldWords } from '../1520/helpers.ts';
export type { Ev, Launch, Sample, World };

export const SECOND = 1000;
export const MIN = 60 * SECOND;

export const AC = { 1: 'AC1 #6365.a20e94a1', 2: 'AC2 #6365.f94311a5', 3: 'AC3 #6365.ff45c7d2', 4: 'AC4 #6365.09307692', 5: 'AC5 #6365.1d50e55d' } as const;
export const CRITERION = {
  1: "While a run's scripted agent is in the middle of a 60 s turn, `pmset -g assertions` shows the hub's child holding `PreventUserIdleSystemSleep`. A planted hub that holds it for checks alone fails, naming the attempt",
  2: 'It is held without a break from the end of one attempt to the start of the next',
  3: 'With the only attempt waiting for your answer, with the run paused, and with a plan window that resets in 3 hours, nothing is held 30 s later. A planted hub that holds it for as long as a run exists fails, naming the run',
  4: "After a hub restart in the middle of a turn, the new hub's child holds it",
  5: 'Two runs and a check at once use one child',
} as const;
export const named = (n: keyof typeof AC): string => `${AC[n]} ${CRITERION[n]}`;

export const PLANTS = { checksAlone: 'awake-for-checks-alone', whileRunExists: 'awake-while-a-run-exists' } as const;

export type Behavior = 'sixty' | 'held' | 'asks';
export const blocked = (why: string): never => { throw Error(`BLOCKED: ${why}`); };

const DISPATCH = "else if (log.behavior === 'taste') await taste();";
const TURNS = JSON.stringify(new URL('./fixtures/turns.mjs', import.meta.url).href);
const PLAY = `else if (['sixty', 'held', 'asks'].includes(log.behavior)) await (await import(${TURNS})).playTurn({ behavior: log.behavior, issue: log.issue, launch: log.launch, dir: DIR, bash, step, stop, taste });`;

export function installClaude(w: World, program: string): void {
  const next = join(w.bin, '.claude-next');
  writeFileSync(next, program, { mode: 0o755 });
  renameSync(next, join(w.bin, 'claude'));
}

export async function openWorld(turns: Record<number, Behavior[]>, plant?: string): Promise<World> {
  const unbuilt = ['deep-evidence', 'deep-js-list', 'deep-show'].filter((b) => !existsSync(join(REPO, 'target/debug', b)));
  if (unbuilt.length) blocked(`not built under target/debug: ${unbuilt.map((b) => `${b} (cargo build -p ${b})`).join(', ')}`);
  const w = await World.open({ issues: Object.keys(turns).map(() => ({})), ...(plant ? { plant } : {}) });
  const program = readFileSync(join(w.bin, 'claude'), 'utf8');
  if (!program.includes(DISPATCH)) blocked(`#1332's played agent no longer dispatches at "${DISPATCH}"`);
  installClaude(w, program.replace(DISPATCH, () => `${DISPATCH}\n${PLAY}`));
  const plan = JSON.parse(readFileSync(join(w.agents, 'plan.json'), 'utf8')) as Line;
  const issues = Object.fromEntries(Object.entries(turns).map(([n, launches]) => [n, { launches }]));
  writeFileSync(join(w.agents, 'plan.json'), `${JSON.stringify({ ...plan, issues }, null, 2)}\n`);
  return w;
}

export async function startRun(w: World, issue: number, more = ''): Promise<string> {
  const scope = `work through #${issue} with Claude Code, one at a time${more}`;
  const asked = await w.run(scope);
  if (asked.code !== 0) blocked(`deep work "${scope}" raised no approval: ${shown(asked)}`);
  return (await w.approve(asked)).ask;
}

export const launchOf = (w: World, issue: number, launch: number): Launch | undefined => w.on(issue).find((l) => l.launch === launch);
export const stepAt = (l: Launch | undefined, what: string): number | undefined => l?.steps.find((s) => s.what === what)?.at;
export const letGo = (w: World, issue: number, launch: number): void => writeFileSync(join(w.agents, `go-${issue}-${launch}`), '');

const attemptEvent = (events: readonly Ev[], ask: string, issue: number, attempt: number, step: 'started' | 'ended'): Ev | undefined =>
  events.find((e) => e.kind === 'work.attempt' && e.data.ask === ask && e.data.issue === issue && e.data.attempt === attempt && e.data.step === step);

export async function midTurn(w: World, ask: string, issue: number, attempt: number): Promise<{ words: string; began: number }> {
  const began = await waitUntil(() => stepAt(launchOf(w, issue, attempt), 'mid-turn'), 20 * MIN, SECOND);
  if (began === undefined) return blocked(`attempt ${attempt} on #${issue} never got to the middle of a turn: ${JSON.stringify(w.on(issue).map((l) => ({ launch: l.launch, behavior: l.behavior, steps: l.steps.map((s) => s.what) })))}`);
  const started = await waitUntil(async () => attemptEvent(await w.events(), ask, issue, attempt, 'started'), 2 * MIN, SECOND);
  if (!started) return blocked(`the record holds no work.attempt start for attempt ${attempt} on #${issue} under ${ask}`);
  return { words: `attempt ${attempt} on #${issue} (${String(started.data.run)})`, began };
}
export async function attemptEnded(w: World, ask: string, issue: number, attempt: number): Promise<Ev> {
  return (await waitUntil(async () => attemptEvent(await w.events(), ask, issue, attempt, 'ended'), 10 * MIN, SECOND))
    ?? blocked(`attempt ${attempt} on #${issue} under ${ask} never ended in the record`);
}
export async function rowSays(w: World, ask: string, issue: number, says: RegExp): Promise<void> {
  const row = await waitUntil(async () => {
    const last = (await w.events()).filter((e) => e.kind === 'work.state' && e.data.ask === ask && e.data.issue === issue).at(-1);
    return last !== undefined && says.test(`${String(last.data.word)}: ${String(last.data.waits_on)}`);
  }, 10 * MIN, SECOND);
  if (!row) blocked(`#${issue}'s row under ${ask} never read ${String(says)}`);
}

export const readHub = (w: World): Sample => hubHeld(w.hub.pid);
export const holders = (samples: readonly Sample[]): number[] => [...new Set(samples.flatMap((s) => s.held.map((h) => h.pid)))];
export async function samplesUntil<T>(w: World, event: () => Promise<T | undefined | false> | T | undefined | false, ms: number, samples: Sample[] = []): Promise<{ samples: Sample[]; saw: T | undefined }> {
  const saw = await waitUntil(async () => {
    samples.push(readHub(w));
    return event();
  }, ms, SECOND);
  return { samples, saw };
}
export async function mustHold(w: World, during: string): Promise<Sample> {
  const held = await waitUntil(() => {
    const read = readHub(w);
    return read.held.length > 0 && read;
  }, MIN, SECOND);
  must(held !== undefined, `the hub's child holds PreventUserIdleSystemSleep while ${during}: no pmset read over a minute showed one of the hub's`);
  return held;
}
export const heldForSeconds = (s: Sample): number => Math.max(0, ...s.held.map((h) => {
  const age = /\]\s+(\d+):(\d\d):(\d\d)\s/.exec(h.line);
  return age ? Number(age[1]) * 3600 + Number(age[2]) * 60 + Number(age[3]) : 0;
}));
