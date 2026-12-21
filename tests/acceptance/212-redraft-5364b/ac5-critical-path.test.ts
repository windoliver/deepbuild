import { describe, expect, test } from 'vitest';
import {
  askKinds, askLogic, burnerInBlocks, burnOfOneTurn, ceilingFailures, CLASSES, int, list, obj, pieceOf, TIMEOUT, turnsFor,
  type Host, type JsonObject,
} from '../546-redraft-5364b/surface.ts';

const HZ = 120;
const BLOCKS = 8;
const WORKER_BUFFERS = ['--verdict', 'worker_buffers'];

function showpieceCeilings(): Record<Host, number> {
  const table = obj(askKinds('step_ceilings')['step_ceilings'], 'step_ceilings');
  return obj(obj(table[String(HZ)], `${HZ} Hz`)['showpiece'], 'showpiece') as unknown as Record<Host, number>;
}

function threadsUnder(verdict: string): JsonObject {
  const reply = askKinds('logic_threads', ['--verdict', verdict]);
  expect(reply['verdict'], `deep_kinds answers under the ${verdict} verdict`).toBe(verdict);
  return obj(reply['logic_threads'], 'logic_threads');
}

const busiestThread = (blocks: number[], threads: number): number => {
  const dealt = new Array<number>(threads).fill(0);
  blocks.forEach((fuel, b) => { dealt[b % threads]! += fuel; });
  return Math.max(...dealt);
};

describe('#212.2d7c9aa4 logic.budget counts a step with blocks by its critical path in the app and its whole fuel on the web, on the logic threads deep_kinds publishes', () => {
  test('a showpiece step of 0.8M, 8 blocks of 0.9M and a join of 0.1M passes logic.budget in the app on 4 threads and fails it on the web, naming the host web, the step and the ceiling', () => {
    const ceiling = showpieceCeilings();
    const threads = int(threadsUnder('worker_buffers')['showpiece'], 'showpiece threads');
    const burn = burnOfOneTurn();
    const program = burnerInBlocks(turnsFor(800_000, burn), turnsFor(900_000, burn), turnsFor(100_000, burn));
    const piece = pieceOf('showpiece', {
      crowd: {
        program: program.sha, step_rate: HZ, writes: { k: { type: 'i32' } }, budget: { fuel: 1_000_000 },
        parallel: { blocks: BLOCKS, out: [{ at: 'out_at', stride: 8 }], fuel: 1_000_000 },
      },
    }, [program]);
    const steps = 6;
    const [bake, onApp, onWeb] = askLogic([
      { call: 'bake', piece, steps },
      { call: 'budget', piece, steps, on: ['app'], fuel_share: 1 },
      { call: 'budget', piece, steps, on: ['web'], fuel_share: 1 },
    ], WORKER_BUFFERS);
    expect(bake!['ok'], `the bake runs: ${JSON.stringify(bake).slice(0, 800)}`).toBe(true);
    expect(list(bake!['traps'], 'traps'), 'no block traps').toEqual([]);
    const whole = new Map<number, number>();
    const critical = new Map<number, number>();
    for (const s of list(bake!['steps'], 'steps')) {
      const row = obj(obj(obj(s, 'a step')['items'], 'items')['crowd'], 'crowd');
      const blocks = list(row['blocks'], 'blocks').map((b) => int(b, 'a block\'s fuel'));
      expect(blocks.length, 'the step ran its 8 blocks').toBe(BLOCKS);
      const k = int(obj(s, 'a step')['step'], 'step');
      const fuel = int(row['fuel'], 'fuel');
      whole.set(k, fuel);
      critical.set(k, fuel - blocks.reduce((a, b) => a + b, 0) + busiestThread(blocks, threads));
    }
    expect([...whole.values()].every((f) => f > ceiling.web), `every step's whole fuel passes the web ceiling ${ceiling.web}`).toBe(true);
    expect([...critical.values()].every((f) => f <= ceiling.app), `every step's critical path on ${threads} threads fits the app ceiling ${ceiling.app}`).toBe(true);

    expect(onApp!['verdict'], `in the app the step passes: ${JSON.stringify(onApp!['failures'])}`).toBe('PASS');
    const row = obj(obj(obj(onApp!['report'], 'report')['items'], 'items')['crowd'], 'crowd');
    const k = int(row['step'], 'the busiest step');
    expect(int(obj(row['counted'], 'counted')['app'], 'counted.app'), 'the app counts the critical path, step plus join plus the busiest thread\'s blocks').toBe(critical.get(k));

    expect(onWeb!['verdict'], 'on the web the step fails').toBe('FAIL');
    expect(ceilingFailures(onWeb!), 'each failure names the host web, the step and the ceiling, from the step\'s whole fuel')
      .toEqual([...whole].map(([step, fuel]) => ({ step, host: 'web', ceiling: ceiling.web, fuel })));
  }, TIMEOUT);

  test('deep_kinds returns 1, 2, 4 and 4 logic threads for figure, work product, showpiece and export under the worker buffers verdict, and 1 for every class under one instance, never the machine\'s cores', () => {
    const parallel = threadsUnder('worker_buffers');
    expect({ figure: parallel['figure'], work_product: parallel['work_product'], showpiece: parallel['showpiece'], export: parallel['export'] }, 'each class\'s logic threads under worker buffers')
      .toEqual({ figure: 1, work_product: 2, showpiece: 4, export: 4 });
    const single = threadsUnder('one_instance');
    expect(single, 'each class\'s logic threads under one instance').toEqual(Object.fromEntries(CLASSES.map((c) => [c, 1])));
  }, TIMEOUT);
});
