import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOC, FLAT_SIZE, GO, flatPiece, type JsonObject } from './fixtures.ts';
import { Script, ac, firstStep, level, logicOf, none, prebuild, presented, runShow, str, useTemp, type LogicRun } from './helpers.ts';
import { MERGED_BACKEND, goEntries, padPress, runFile, type Press, type RunFile } from './surface.ts';

prebuild('deep-show');
const temp = useTemp();

const STEPS = 180;
const SAME_STEP = 61;
const PRESSES = [
  { slot: 1, at: SAME_STEP - 0.75 }, { slot: 0, at: SAME_STEP - 0.5 }, { slot: 0, at: 80 }, { slot: 1, at: 100 }, { slot: 1, at: 120 },
];
const WANTED: Press[] = PRESSES.map((p) => ({ player: p.slot + 1, step: Math.ceil(p.at) }));
const read = (order: number, player: number): number => order * 31 + player * 8 + GO;
const READ_IN_PLAYER_ORDER = read(read(0, 1), 2);

interface Session { run: LogicRun; hash: string }
const hashOf = (reply: JsonObject, what: string): string => str(reply['full_hash'], `${what}: the full-state hash`);

function twoPads(planted?: string): Session {
  const id = DOC(1);
  const piece = flatPiece(id);
  const s = new Script(id);
  const shown = s.present(piece.doc);
  [20, 30].forEach((at, slot) => padPress(s, slot, 'start', at));
  for (const p of PRESSES) padPress(s, p.slot, 'south', p.at);
  return played(s, shown, piece, planted);
}
function played(s: Script, shown: number, piece: ReturnType<typeof flatPiece>, planted?: string): Session {
  const logic = s.logic(STEPS);
  const end = s.evaluate(STEPS - 1);
  const what = `two pads on one piece${planted ? `, planted ${planted}` : ''}`;
  const replies = runShow(temp(), s, { size: FLAT_SIZE, programs: [piece.program], ...(planted ? { planted } : {}) }, what);
  presented(replies[shown]!, what);
  return { run: logicOf(replies[logic]!, what), hash: hashOf(replies[end]!, what) };
}
function replayed(file: RunFile, what: string): Session {
  const piece = flatPiece(file.piece);
  const s = new Script(file.piece);
  const shown = s.present(piece.doc);
  const logic = s.logic(file.steps, { track: file.track });
  const end = s.evaluate(file.steps - 1, { track: file.track });
  const replies = runShow(temp(), s, { size: FLAT_SIZE, programs: [piece.program] }, what);
  presented(replies[shown]!, what);
  return { run: logicOf(replies[logic]!, what), hash: hashOf(replies[end]!, what) };
}

function entryFailures(run: LogicRun): string[] {
  const got = goEntries(run.track);
  const key = (p: Press): string => `${String(p.step).padStart(6)} ${p.player}`;
  const wanted = [...WANTED].sort((a, b) => key(a).localeCompare(key(b)));
  const held = [...got].sort((a, b) => key(a).localeCompare(key(b)));
  return [
    ...wanted.flatMap((w, i) => (held[i]?.player === w.player && held[i].step === w.step ? [] : [`entry ${i}: the press at step ${w.step} is ${held[i] ? `player ${held[i].player}'s at step ${held[i].step}` : 'missing'}, not player ${w.player}'s`])),
    ...held.slice(wanted.length).map((p) => `an entry more: player ${p.player}'s at step ${p.step}`),
  ];
}
function orderFailures(run: LogicRun, what: string): string[] {
  const reads = [0, 1].map((seat) => firstStep(run, (a) => (a['level.counts'] as number[])[seat]! > 0));
  const order = level(run, SAME_STEP, 'order')[0];
  return [
    ...(reads[0] === SAME_STEP && reads[1] === SAME_STEP ? [] : [`${what}: the two presses of step ${SAME_STEP} are read at steps ${reads.join(' and ')}`]),
    ...(order === READ_IN_PLAYER_ORDER ? [] : [`${what}: step ${SAME_STEP} folds its entries to ${order}, not ${READ_IN_PLAYER_ORDER}: player 1's isn't read before player 2's`]),
  ];
}

describe(`${ac(1)} two pads on the input seam's test backend are two players`, () => {
  it(`${ac(1)} each pad's presses write entries with its own player, a step both pads press on applies in player order, and the run file replays to the same full-state hash in whatever order its entries came`, () => {
    const live = twoPads();
    none([...entryFailures(live.run), ...orderFailures(live.run, 'the session')], 'the session of two pads');
    const path = join(temp(), 'run.json');
    writeFileSync(path, JSON.stringify(runFile(DOC(1), live.run.track, STEPS)));
    const file = JSON.parse(readFileSync(path, 'utf8')) as RunFile;
    for (const [what, track] of [['the run file replayed', file.track], ['the run file replayed with its entries reversed', [...file.track].reverse()]] as const) {
      const again = replayed({ ...file, track }, what);
      none([...entryFailures(again.run), ...orderFailures(again.run, what)], what);
      expect(again.hash, `${what} reaches the session's full-state hash at step ${STEPS - 1}`).toBe(live.hash);
      expect(again.run.hashes, `${what} holds the session's hash at every checkpoint`).toEqual(live.run.hashes);
    }
  });

  it(`${ac(1)} a planted backend that merges the pads into one player fails, naming the entry`, () => {
    const failures = entryFailures(twoPads(MERGED_BACKEND).run);
    const named = `the press at step ${SAME_STEP} is player 1's at step ${SAME_STEP}, not player 2's`;
    expect(failures.some((f) => f.includes(named)), `a failure names the merged entry ("${named}"); the failures:\n  ${failures.join('\n  ')}`).toBe(true);
  });
});
