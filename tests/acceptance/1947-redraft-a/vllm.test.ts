import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { AC, cleanup, judgeInteractions, judgeReceipt, openWorld, setUpVllm, type Flow, type World } from './helpers.ts';

let w: World | undefined;
let flow: Flow | undefined;
let blocked: string | undefined;

beforeAll(async () => {
  try {
    w = await openWorld();
    flow = await setUpVllm(w);
  } catch (error) {
    blocked = (error as Error).message;
  }
}, 2_400_000);
afterAll(cleanup, 600_000);

const world = (): { w: World; flow: Flow } => {
  if (blocked !== undefined || !w || !flow) throw Error(blocked ?? 'BLOCKED: the world was not built');
  return { w, flow };
};

describe(AC, () => {
  test('the claim of the session that set up vLLM on a named host is judged PASS with at most a host grant and one root plan from you', () => {
    const { w, flow } = world();
    expect(judgeInteractions(w, flow)).toEqual([]);
  });

  test('the receipt of that claim shows the endpoint, the benchmark, the restart test and the host\'s listeners, each read from the host', () => {
    const { w, flow } = world();
    expect(judgeReceipt(w, flow)).toEqual([]);
  });
});
