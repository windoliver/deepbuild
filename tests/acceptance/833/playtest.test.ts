import { expect, it } from 'vitest';
import register from '../../../packages/checks/playtest/index.ts';
import { CLOCK, HOUR, START, TIMEOUT, clockEntries, deepDrive, idlePiece, inOneProcess, scalar, show, withMachineClockReader, type Obj } from './helpers.ts';

const JUMP = 120;
const STEPS = 240;

type Play = (piece: string, run: Obj) => Promise<Obj>;
async function playtest(play: Play, input: Obj): Promise<Obj> {
  let runner: ((spec: Obj, ctx: Obj) => Promise<Obj>) | undefined;
  register({
    registerCheck: (kind: string, run: (spec: Obj, ctx: Obj) => Promise<Obj>) => { if (kind === 'playtest') runner = run; },
    canvas: { play },
    source: { ask: async () => ({ status: null, body: '' }) },
  } as never);
  return runner!({ play: input }, {});
}

it('#833.b6dcf12f the idle piece grows one unit an hour and reads 8 more units at the brief\'s clock jump of 8 hours, in a playtest run and in its replay', async () => {
  const drive = await deepDrive();
  const plays: { run: Obj; reply: Obj }[] = [];
  const result = await playtest(async (_piece, run) => {
    const reply = await drive.call({ call: 'play', piece: idlePiece(), ...run });
    plays.push({ run, reply });
    if (reply['ok'] !== true) throw Error(JSON.stringify(reply['error']));
    return reply;
  }, {
    piece: 'idle@1',
    bots: [{ policy: { keys: {} } }],
    runs: 1,
    seed: 833,
    span: { steps: STEPS },
    goals: [{ name: 'grown', when: 'idle.grown >= 8' }],
    clock: { start: START, jumps: [{ at: JUMP, by: 8 * HOUR }] },
  });
  await drive.quit();

  expect([result['outcome'], result['testsRun']], `the playtest passes its one run: ${show(result['failures'])}`).toEqual(['passed', 1]);
  const played = plays.filter((p) => p.reply['steps'] === STEPS);
  const run = played.find((p) => p.run['bot']);
  const replay = played.find((p) => p.run['track']);
  expect(clockEntries(run?.reply['entries'] ?? []).length, `the run's input track holds ${CLOCK}'s readings`).toBeGreaterThan(0);
  expect(replay?.run['track'], 'the replay plays the run\'s own track').toEqual(run?.reply['entries']);
  const grown = [...Array(JUMP).fill(0), ...Array(STEPS - JUMP).fill(8)];
  expect(run?.reply['values']['idle.grown'].map(scalar), 'the run reads 8 more units from the jump\'s step on').toEqual(grown);
  expect(replay?.reply['values']['idle.grown'].map(scalar), 'the replay reads the same').toEqual(grown);
  expect(replay?.reply['final'], 'the replay ends on the run\'s full-state hash').toBe(run?.reply['final']);
}, TIMEOUT);

it('#833.b6dcf12f wrong program: a planted piece that reads the machine\'s clock in its step is refused at check, naming the item, and the idle piece without it is admitted', async () => {
  const admitted = await inOneProcess({ call: 'check', piece: idlePiece() });
  expect(admitted['ok'], `the idle piece, which reads ${CLOCK} alone, is admitted: ${show(admitted)}`).toBe(true);
  const refused = await inOneProcess({ call: 'check', piece: withMachineClockReader(idlePiece(), 'peeker') });
  expect([refused['ok'], refused['item']], `the piece is refused, naming peeker: ${show(refused)}`).toEqual([false, 'peeker']);
  expect(show(refused['refusals']), 'the refusal names the machine\'s clock').toContain('clock_time_get');
}, TIMEOUT);
