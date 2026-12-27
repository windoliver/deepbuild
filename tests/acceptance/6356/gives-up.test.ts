import { expect, test } from 'vitest';
import { CORES, iso, load, MIN, must, mustFail, named, openWorld, PLANTS, startRun, started, tasteAsk, TOTAL, under, waitsFor, waitUntil, type Ev, type World } from './helpers.ts';

const SEVEN = 100;
const EIGHT = 101;
const SCOPE = `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`;

async function sevenAsksYou(plant?: string): Promise<{ w: World; ask: string; gaveUp: Ev }> {
  const w = await openWorld([
    { paths: 'src/cart/**', turn: { holds: true, asks: true } },
    { paths: TOTAL, turn: { holds: true } },
  ], plant);
  const approval = await startRun(w, SCOPE);
  await started(w, SEVEN);
  await waitsFor(w, EIGHT, SEVEN, { row: TOTAL, pair: TOTAL });
  w.go(SEVEN);
  const ask = `ask:${(await tasteAsk(w, approval)).id}`;
  const gaveUp = await waitUntil(async () => (await w.events()).find((e) => e.kind === 'work.attempt' && e.data.step === 'ended' && e.data.issue === SEVEN), 5 * MIN, 500);
  if (gaveUp?.data.cause !== 'gave up its slot') throw Error(`BLOCKED: #${SEVEN}'s attempt did not give up its slot for ${ask}: ${JSON.stringify(gaveUp?.data)}`);
  return { w, ask, gaveUp };
}
async function eightStarts({ w, ask, gaveUp }: Awaited<ReturnType<typeof sevenAsksYou>>): Promise<number> {
  const start = await waitUntil(() => w.on(EIGHT)[0], 3 * MIN, 250);
  must(start !== undefined, `#${EIGHT} is still held 3 minutes after #${SEVEN}'s attempt gave up its slot at ${iso(gaveUp.ts)} for ${ask}, which waits on you`);
  return start.started;
}

test(named(3), async (ctx) => {
  const real = await sevenAsksYou();
  const at = await eightStarts(real);
  const loadThen = load();
  const took = at - real.gaveUp.ts;
  const status = under(took, 10_000, loadThen);
  const reading = `#${EIGHT} started ${took} ms after #${SEVEN} gave up its slot for ${real.ask}, at a 1-minute load of ${loadThen.toFixed(1)} on ${CORES} cores: ${status}`;
  console.log(reading);

  const planted = await sevenAsksYou(PLANTS.heldThroughAsk);
  await mustFail('a run that keeps holding the issue', () => eightStarts(planted), [planted.ask, `#${EIGHT}`]);

  if (status === 'INCONCLUSIVE') ctx.skip(reading);
  expect(status).toBe('PASS');
}, 60 * MIN);
