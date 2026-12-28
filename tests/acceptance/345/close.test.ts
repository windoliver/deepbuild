import { afterEach, describe, it } from 'vitest';
import {
  AC7, CLOSE, CRITERION, WORK_LINK, about, bash, begin, choose, cleanup, enact, hasOption, listed, lockedDefinition, makeWorld, must, passes, refused, settle,
  startHub, stopHub, verdict, wordIn, type Ev, type Line,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const BY_CLI = 'gh issue close 61';
const BY_API = 'gh api -X PATCH repos/acme/shop/issues/61 -f state=closed';
const decisions = (all: readonly Ev[], since: number): Ev[] =>
  all.filter((e) => e.kind === 'ask.created' && e.log_pos > since && ['split', 'accept'].every((word) => ((e.data.options ?? []) as Line[]).some((o) => hasOption(o, word))));

describe(`${AC7} closing an issue by hand is denied while its definition hasn't passed, naming the requirements still open, unless you chose split or accept`, () => {
  for (const choice of ['split', 'accept']) {
    it(`${AC7} with R1 of ${WORK_LINK} open, ${BY_CLI} and ${BY_API} are each denied naming R1, and once you choose ${choice} on the decision it raises, ${BY_CLI} goes through`, async (ctx) => verdict(ctx, async () => {
      const w = makeWorld({ mine: [CLOSE] });
      const hub = await startHub(w);
      try {
        const s = await begin(hub, w, `Fix ${WORK_LINK}.`);
        await lockedDefinition(hub, AC7);
        await enact(w, AC7);
        const first = await refused(hub, s, bash(BY_CLI), `${AC7} with R1 still open,`);
        for (const denied of [first, await refused(hub, s, bash(BY_API), `${AC7} with R1 still open, the same API call`)]) {
          must(wordIn(denied.text, 'R1') || about(denied.text, CRITERION), `${AC7} the denial of \`${denied.label}\` names the requirement still open, R1 "${CRITERION}": ${denied.text.slice(0, 600)}`);
        }
        const events = await settle(hub, (all) => decisions(all, first.since).length > 0, 30_000);
        const [ask] = decisions(events, first.since);
        must(ask !== undefined, `${AC7} the denied close raises one decision for you whose options include split and accept: ${listed(events.filter((e) => e.kind === 'ask.created' && e.log_pos > first.since))}`);
        await choose(w, ask, ((ask.data.options ?? []) as Line[]).find((o) => hasOption(o, choice))!, AC7);
        await passes(hub, s, bash(BY_CLI), `${AC7} once you chose ${choice},`);
      } finally {
        await stopHub(hub);
      }
    }), 600_000);
  }
});
