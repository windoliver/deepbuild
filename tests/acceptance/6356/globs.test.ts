import { expect, test } from 'vitest';
import { overlap } from '../../../packages/leases/src/index.ts';
import { MIN, mustFail, named, openWorld, PLANTS, started, startRun, waitsFor, waitUntil, type Planned, type World } from './helpers.ts';

const SEVEN = 100;
const EIGHT = 101;
const OTHER_SEVEN = 102;
const NINE = 103;
const SHARED = { live: 'src/**', ready: 'src/api/*.ts' };
const APART = { live: 'src/*.ts', ready: 'src/*.md' };
const heldPair = ({ live, ready }: typeof SHARED): Planned[] => [{ paths: live, turn: { holds: true } }, { paths: ready, turn: { holds: true } }];

async function eightWaitsOnTheFirstPair(w: World): Promise<void> {
  await started(w, SEVEN);
  await waitsFor(w, EIGHT, SEVEN, { row: '', pair: `the pair ${SHARED.ready} and ${SHARED.live}` });
}

test(named(4), async () => {
  const answers = [SHARED, APART].map(({ live, ready }) => ({ live, ready, overlap: overlap('glob', ready, live) }));
  console.log(answers.map((a) => `${a.ready} against ${a.live}: the lease table says ${a.overlap ? 'they overlap' : 'they share nothing'}`).join('\n'));
  expect(answers.map((a) => a.overlap)).toEqual([true, false]);

  const w = await openWorld([...heldPair(SHARED), ...heldPair(APART)]);
  await startRun(w, `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`);
  await startRun(w, `work through #${OTHER_SEVEN} and #${NINE} with Claude Code, two at a time`);
  await eightWaitsOnTheFirstPair(w);
  await started(w, OTHER_SEVEN);
  const nine = await waitUntil(() => w.on(NINE)[0], 5 * MIN, 500);
  expect(nine, `#${NINE} plans ${APART.ready} against #${OTHER_SEVEN}'s ${APART.live}, which share nothing, so it starts; its row reads ${(await w.show()).rows.get(NINE)?.text}`).toBeDefined();
  expect(w.on(OTHER_SEVEN).map((l) => l.ended), `#${OTHER_SEVEN}'s attempt is live beside it`).toEqual([undefined]);

  const planted = await openWorld(heldPair(SHARED), PLANTS.globsAsText);
  await startRun(planted, `work through #${SEVEN} and #${EIGHT} with Claude Code, two at a time`);
  await mustFail('a run that compares the globs as plain text', () => eightWaitsOnTheFirstPair(planted), [SHARED.ready, SHARED.live]);
}, 60 * MIN);
