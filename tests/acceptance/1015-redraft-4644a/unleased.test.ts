import { expect, test } from 'vitest';
import { AC8, FOCUSED, MATCHED, Session, asWritten, makeHome, readsUnleased, rowOf, sampleRepo, startHub, stopHub } from './helpers.ts';

test(`${AC8} with the hub stopped, a matched command runs as written and its session's row reads "ran unleased"; a focused run's row doesn't`, async () => {
  const home = makeHome();
  const work = sampleRepo(home);
  let hub = await startHub(home);
  const heavy = new Session(home, work);
  const focused = new Session(home, work);
  for (const s of [heavy, focused]) {
    expect(s.start().code, 'SessionStart through deep-hook').toBe(0);
    expect(s.prompt('Run the tests.').code, 'UserPromptSubmit through deep-hook').toBe(0);
  }
  await stopHub(hub);

  const matched = heavy.bash(MATCHED);
  expect(asWritten(matched.ran, MATCHED), `with the hub stopped, ${MATCHED} runs as written`).toBeNull();
  heavy.after(MATCHED, matched.id);
  const plain = focused.bash(FOCUSED);
  expect(asWritten(plain.ran, FOCUSED), `with the hub stopped, ${FOCUSED} runs as written`).toBeNull();
  focused.after(FOCUSED, plain.id);

  hub = await startHub(home);
  const row = await rowOf(hub, heavy.id);
  expect(readsUnleased(row), `the row of the session that ran ${MATCHED} with the hub stopped reads "ran unleased": ${JSON.stringify(row ?? 'no row')}`).toBe(true);
  const other = await rowOf(hub, focused.id);
  expect(other, `the session that ran ${FOCUSED} has a row`).toBeDefined();
  expect(readsUnleased(other), `a focused run matches no shipped entry, so its session's row doesn't read "ran unleased": ${JSON.stringify(other)}`).toBe(false);
}, 240_000); // deadline: two hub starts, a hub stop and six hook calls
