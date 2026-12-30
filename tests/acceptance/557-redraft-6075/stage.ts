import { expect } from 'vitest';
import { Pool, STEP_60, canon, driveBin, pieceOf, putPiece, runSeed, show, type Obj } from '../184/helpers.ts';
import { DOC as KEYBOARD_DOC, Script, appendedOf, atStep, presented, runShow, scenario, type JsonObject } from '../291/helpers.ts';
import { DOC, lockPlay, openHub, playtestSpec, runCheck, type Result } from '../556/helpers.ts';
import {
  CELL, COUNT, DECLARED, EAST_KEY, HEARD, INDEX, MOVES, PLAY, ROUTE, ROWS, RUNS, SEED, SPAN_STEPS, START, WON, crawlerPiece, keyboardDocument, playtestInput, stepped,
  type Cell,
} from './fixtures.ts';

export interface Run { name: string; entries: Obj[]; cells: number[][]; rows: number[][]; counts: number[]; won: number[]; heard: number[][] }
export interface Crawl { result: Result; runs: Run[] }

const numbers = (v: unknown): number[] => (Array.isArray(v) ? v : [v]).map(Number);
const everyStep = (reply: Obj, path: string): number[][] => (reply['values'][path] as unknown[]).map(numbers);
export const hex = (words: readonly number[]): string => Buffer.from(Int32Array.from(words).buffer).toString('hex');

async function replayed(pool: Pool, at: string, seed: number, track: Obj[], steps: number): Promise<Obj> {
  const reply = await pool.play({
    piece: pieceOf(at), seed, piece_seed: 'own', span: { steps }, track, values: [CELL, ROWS, COUNT, WON, HEARD], frames: [],
  });
  expect(reply['ok'], `the replica plays the track without its bot: ${show(reply, 800)}`).toBe(true);
  return reply;
}

const replica = (plant?: string): Promise<Pool> => Pool.open([{ bin: driveBin('debug'), ...(plant ? { plant } : {}) }]);

export async function crawl(plant?: string): Promise<Crawl> {
  const pool = await replica(plant);
  const hub = await openHub({ hub: pool.hub } as unknown as Parameters<typeof openHub>[0]);
  const at = putPiece(DOC.crawler, crawlerPiece());
  const result = await runCheck(hub, playtestSpec(playtestInput(at, await lockPlay(PLAY))));
  const plays = pool.log.filter((p) => p.piece === at && p.call['bot'] && 'descender' in p.call['bot'] && p.reply['ok'] === true);
  const runs: Run[] = [];
  for (let i = 0; i < RUNS; i++) {
    const seed = runSeed(SEED, i);
    const play = plays.find((p) => p.call['seed'] === seed);
    expect(play, `run ${i} (seed ${seed}) was played by the descender: ${show(result, 1200)}`).toBeDefined();
    const entries = play!.reply['entries'] as Obj[];
    const again = await replayed(pool, at, seed, entries, SPAN_STEPS);
    expect(again['final'], `run ${i}'s track played without its bot reaches the run's own final hash`).toBe(play!.reply['final']);
    runs.push({
      name: `run ${i}`, entries, cells: everyStep(again, CELL), rows: everyStep(again, ROWS), counts: everyStep(again, COUNT).map((v) => v[0]!),
      won: everyStep(again, WON).map((v) => v[0]!), heard: everyStep(again, HEARD),
    });
  }
  return { result, runs };
}

export function valueOfPressEast(evidence: string): Obj {
  const doc = KEYBOARD_DOC(1);
  const s = new Script();
  const shown = s.present(doc, keyboardDocument() as JsonObject);
  const down = s.input({ type: 'key', code: EAST_KEY, key: 'd', phase: 'down' }, atStep(10));
  s.input({ type: 'key', code: EAST_KEY, key: 'd', phase: 'up' }, atStep(12));
  const replies = runShow(scenario(evidence, [{ doc }], s.calls), 'a D press on the crawler\'s keyboard');
  presented(replies[shown]!, 'the crawler\'s keyboard');
  const written = appendedOf(replies[down]!, 'the D press').filter((e) => e.control === MOVES);
  expect(written.length, `a D press writes one entry on ${MOVES}: ${show(replies[down], 800)}`).toBe(1);
  expect(written[0]!.writer, 'the D press\'s entry is a person\'s').toBe('you');
  return written[0]!.value as Obj;
}

export async function wordsTheCrawlerReads(value: Obj): Promise<number[]> {
  const pool = await replica();
  const at = putPiece(DOC.crawler, crawlerPiece());
  const reply = await replayed(pool, at, SEED, [{ t: STEP_60, seq: 0, control: MOVES, value, writer: 'you', player: 1 }], 2);
  return everyStep(reply, HEARD)[1]!;
}

export const entriesOnMoves = (run: Run): Obj[] => run.entries.filter((e) => e['control'] === MOVES);

const rowsListedAt = (run: Run, k: number): string[] =>
  Array.from({ length: run.counts[k] ?? 0 }, (_, r) => run.rows[k]!.slice(3 * r, 3 * r + 3).join(','));

export function mistakesOnRoute(run: Run, pressed: Obj, pressedWords: readonly number[]): string[] {
  const moves = entriesOnMoves(run);
  const mistakes = moves.length === ROUTE.length ? [] : [`${run.name}: the descender writes ${moves.length} entries on ${MOVES}, not the route's ${ROUTE.length}`];
  let cell: Cell = START;
  for (const [i, direction] of ROUTE.entries()) {
    const entry = moves[i];
    cell = stepped(cell, direction);
    const row = [DECLARED.indexOf(direction), ...cell].join(',');
    if (!entry) return [...mistakes, `${run.name}: no entry for move ${i + 1}, ${direction}`];
    const k = Number(entry['t']) / STEP_60;
    if (!rowsListedAt(run, k - 1).includes(row)) mistakes.push(`${run.name}: step ${k - 1} doesn't list the move ${direction} row (${row})`);
    const want = { action: INDEX[direction], repeat: 0 };
    if (canon(entry['value']) !== canon(want)) mistakes.push(`${run.name}: the entry for the listed move ${direction} row (${row}) is ${show(entry['value'])}, not ${show(want)}`);
    if (direction !== 'east') continue;
    if (canon(entry['value']) !== canon(pressed)) mistakes.push(`${run.name}: the entry for the listed move east row is ${show(entry['value'])}, and a D press's is ${show(pressed)}`);
    if (hex(run.heard[k]!) !== hex(pressedWords)) mistakes.push(`${run.name}: the crawler reads the move east entry as ${hex(run.heard[k]!)}, and a D press's as ${hex(pressedWords)}`);
  }
  return mistakes;
}
