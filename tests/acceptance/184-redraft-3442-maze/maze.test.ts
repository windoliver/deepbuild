import { describe, expect, it } from 'vitest';
import {
  EXIT, FLICKS, Replicas, assemble, canon, cellOf, driveBin, mazeWat, openHub, routeBotWat, runPlaytest, said, scalar,
  shortestRoute, shown, valuesOf, type Obj, type Played,
} from './helpers.ts';

const DOC = '01JB184M000000000000000001';
const SEED = 184;
const RUNS = 20;
const SPAN_S = 120;
const STUCK_S = 10;
const RATE_HZ = 60;
const PICK_EVERY_S = 0.25;
const FRAME_CPU_NS = 4_000_000;
const CPU_SHARE = 3 / 4;
const NS_PER_FUEL = 0.25;
const FUEL_CAP = 10_000_000;
const CEILING = Math.min(FUEL_CAP, Math.floor((FRAME_CPU_NS * CPU_SHARE) / Math.ceil(RATE_HZ / 60) / NS_PER_FUEL));

const isFull = (p: Played, piece: string): boolean => p.piece === piece && p.reply['ok'] === true && Number(p.reply['steps']) > 0;
const kindOf = (bot: unknown): string => (bot && typeof bot === 'object' ? ['logic', 'policy'].find((k) => k in (bot as Obj)) ?? 'other' : 'none');

function dwellBefore(pos: unknown[], end: number): number {
  let longest = 0;
  let run = 0;
  for (let k = 0; k < end; k++) {
    run = k > 0 && canon(pos[k]) === canon(pos[k - 1]) ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return longest;
}

function visited(pos: unknown[], end: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k <= end && k < pos.length; k++) {
    const c = cellOf(pos[k]);
    const last = out[out.length - 1];
    if (!last || last[0] !== c[0] || last[1] !== c[1]) out.push(c);
  }
  return out;
}

describe('#184.5a3904f8 the clean grid maze played by a route bot and a seeded arrow policy', () => {
  it("#184.5a3904f8 20 runs of 120 s each of a logic bot on the shortest route and of arrow presses every 0.25 s pass: every logic-bot run reaches won, no token stays in one cell 10 s before won, no trap, no step's fuel past its class's ceiling of 10,000,000, and every track replays without its bot to the same full-state hashes", async () => {
    const bin = await driveBin();
    const maze = await assemble('maze', mazeWat());
    const bot = await assemble('route-bot', routeBotWat());
    const route = shortestRoute();
    const replicas = new Replicas(bin, 2);
    replicas.store(maze);
    replicas.store(bot);
    const piece = replicas.putDocument(DOC, {
      seed: SEED,
      budget: { class: 'work_product' },
      controls: { arrow: { kind: 'slider', range: [0, 3], increment: 1, default: 0 } },
      items: {
        maze: {
          kind: 'logic@1',
          params: { program: maze.sha, step_rate: RATE_HZ, reads: ['arrow'], writes: { pos: { type: 'i32', count: 2 }, won: { type: 'i32' } } },
        },
      },
    });
    const host = await openHub(replicas, [DOC]);

    const routeBot = { logic: { program: bot.sha, reads: ['maze.pos'], plays: { press: 'arrow' } } };
    const policy = { policy: { pick: { arrow: { from: [0, 1, 2, 3], every: PICK_EVERY_S } } } };
    const input = {
      piece, bots: [routeBot, policy], runs: RUNS, seed: SEED, span: SPAN_S,
      stuck: { measure: 'maze.pos', by: 1, within: STUCK_S }, goals: [{ name: 'won', when: 'maze.won' }],
    };
    const r = await runPlaytest(host, input);

    expect(r.outcome, `the clean maze's playtest passes: ${shown(r)}`).toBe('passed');
    expect(r.testsRun, `testsRun counts the 20 runs of each of the two bots: ${shown(r)}`).toBe(2 * RUNS);
    expect(r.failures, `the clean maze's playtest names no failure: ${shown(r)}`).toEqual([]);

    const step = FLICKS / RATE_HZ;
    const spanSteps = SPAN_S * RATE_HZ;
    const within = STUCK_S * RATE_HZ;
    const runs = replicas.log.filter((p) => isFull(p, piece) && p.call['bot'] !== undefined);
    const logicRuns = runs.filter((p) => kindOf(p.call['bot']) === 'logic');
    const policyRuns = runs.filter((p) => kindOf(p.call['bot']) === 'policy');
    expect(logicRuns.length, 'the replica played 20 runs with the logic bot').toBe(RUNS);
    expect(policyRuns.length, 'the replica played 20 runs with the policy').toBe(RUNS);
    const seeds = (list: Played[]): number[] => [...new Set(list.map((p) => Number(p.call['seed'])))].sort((a, b) => a - b);
    expect(seeds(logicRuns).length, 'each logic-bot run has a seed of its own').toBe(RUNS);
    expect(seeds(policyRuns), 'the policy\'s run i plays the seed the logic bot\'s run i plays, hash(184, i)').toEqual(seeds(logicRuns));

    const evidence = new Set(r.evidence);
    for (const run of runs) {
      const kind = kindOf(run.call['bot']);
      const name = `the ${kind} run at seed ${String(run.call['seed'])}`;
      const reply = run.reply;
      expect(Number(reply['step']), `${name} steps at 60 Hz`).toBe(step);
      expect(Number(reply['steps']), `${name} plays its whole 120 s span`).toBe(spanSteps);
      expect(reply['trap'], `${name}: the maze's logic never traps`).toBeNull();
      expect(reply['bot_trap'], `${name}: its bot never traps`).toBeNull();
      expect(evidence.has(String(reply['track'])), `${name}'s track is in the check's evidence by its hash`).toBe(true);

      const pos = valuesOf(reply, 'maze.pos');
      const won = valuesOf(reply, 'maze.won');
      expect(pos.length, `${name} recorded the token's cell at each step`).toBe(spanSteps);
      expect(won.length, `${name} recorded won at each step`).toBe(spanSteps);
      const wonAt = won.findIndex((v) => scalar(v) !== 0);
      const before = wonAt < 0 ? spanSteps : wonAt;
      const dwell = dwellBefore(pos, before);
      expect(dwell, `${name}: the token never stays in one cell for 10 s (${within} steps) before won; it stayed ${dwell} steps`).toBeLessThan(within);
      if (wonAt >= 0) expect(cellOf(pos[wonAt]), `${name} sets won at the exit`).toEqual([...EXIT]);

      if (kind === 'logic') {
        expect(wonAt, `${name} reaches won within its 120 s`).toBeGreaterThanOrEqual(0);
        expect(visited(pos, wonAt), `${name}'s token walks the shortest route, one cell a press, ${route.dirs.length} cells`).toEqual(route.cells);
        const presses = (reply['entries'] as Obj[]).filter((e) => e['writer'] === 'bot' && e['control'] === 'arrow');
        expect(presses.map((e) => Number(e['value'])), `${name}'s bot sends one arrow press per cell of the route`).toEqual(route.dirs);
      } else {
        expect(visited(pos, before).length, `${name}'s presses move the token`).toBeGreaterThan(1);
      }

      const replays = replicas.log.filter((q) => q.piece === piece && q.reply['ok'] === true && q.call['bot'] === undefined
        && q.call['seed'] === run.call['seed'] && Array.isArray(q.call['track']) && canon(q.call['track']) === canon(reply['entries']));
      expect(replays.length, `${name}'s recorded track was played again without its bot`).toBeGreaterThan(0);
      const checkpoints = reply['checkpoints'] as { step: number; hash: string }[];
      expect(checkpoints.length, `${name} holds a full-state hash at each checkpoint, every 60 steps over its 7,200`).toBeGreaterThanOrEqual(spanSteps / 60 - 1);
      if (kind === 'logic') expect(checkpoints[0]!.hash, `${name}'s full-state hash moves with the token`).not.toBe(reply['final']);
      for (const again of replays) {
        expect(again.reply['trap'], `${name}'s replay never traps`).toBeNull();
        expect(again.reply['checkpoints'], `${name}'s replay reaches the same full-state hash at every checkpoint`).toEqual(checkpoints);
        expect(again.reply['final'], `${name}'s replay ends on the same full-state hash`).toBe(reply['final']);
        expect(evidence.has(String(again.reply['track'])), `${name}'s replay's track is in the check's evidence`).toBe(true);
      }

      for (const play of [run, ...replays]) {
        const what = play === run ? name : `${name}'s replay`;
        const fuel = play.reply['fuel'] as Record<string, number[]>;
        const ceilings = play.reply['ceilings'] as Record<string, number>;
        expect(Object.keys(fuel), `${what} counts the maze's own fuel and never the bot's`).toEqual(['maze']);
        expect(fuel['maze']!.length, `${what} counts the maze's fuel at each step`).toBe(spanSteps);
        expect(Math.max(...fuel['maze']!), `${what}: the maze's steps spend fuel`).toBeGreaterThan(0);
        expect(ceilings['maze'], `${what}: the work product class's step ceiling at 60 Hz in the app is ${CEILING}: ${said(ceilings)}`).toBe(CEILING);
        const over = fuel['maze']!.findIndex((f) => f > CEILING);
        expect(over, `${what}: no step's logic fuel passes ${CEILING}; step ${over} took ${fuel['maze']![over]}`).toBe(-1);
      }
    }
    // deadline: builds of deep-drive and the assembler, then 40 runs of 120 s and their replays, inside the folder's 20-minute cap
  }, 1_140_000);
});
