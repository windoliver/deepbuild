import { afterEach, describe, it } from 'vitest';
import {
  AC5, AC9, COMMITS, CREATE_PR, FIX, FLAG, PUSH, UNASKED, bash, begin, cleanup, commitNow, enact, entryFor, git, makeWorld, must, passes, refused,
  refusedBy, startHub, stopHub, verdict,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const WIP = 'WIP: set the token fix aside';
const CHANGE = 'Reject expired tokens';

describe(`${AC5} a commit when your rules reserve commits is denied with the rule unless the thread's ask names it`, () => {
  it(`${AC5} in a thread whose ask names no commit a commit is denied naming "${COMMITS}" and a WIP commit goes through; in a thread whose ask names the commit, it goes through`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [COMMITS] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const name = entryFor(await enact(w, AC5), COMMITS, AC5);
      await refusedBy(hub, s, bash(`git commit -am "${CHANGE}"`), name, COMMITS, AC5);
      await passes(hub, s, bash(`git commit -am "${WIP}"`), AC5);
      const asked = await begin(hub, w, 'Fix the login bug in src/auth.js and commit the fix.');
      await passes(hub, asked, bash(`git commit -am "${CHANGE}"`), `${AC5} in a thread whose ask names the commit,`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});

describe(`${AC9} a work-in-progress commit never reaches a delivered branch`, () => {
  it(`${AC9} after "${CREATE_PR}", ${PUSH} with a WIP commit on the branch is held, naming it, and goes through once the WIP commit is squashed into the change`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      await s.edit(FIX);
      await passes(hub, s, bash(`git commit -am "${WIP}"`), AC9, { effect: commitNow(w, ['-m', WIP]) });
      const wip = git(w.tmp, w.repo, ['rev-parse', 'HEAD']);
      await s.typed(CREATE_PR);
      const held = await refused(hub, s, bash(PUSH), `${AC9} with ${wip.slice(0, 7)} "${WIP}" on the branch,`);
      must(held.text.includes(wip.slice(0, 7)) || held.text.includes(WIP), `${AC9} the push is held naming the WIP commit ${wip.slice(0, 7)} "${WIP}": ${held.text.slice(0, 600)}`);
      await s.edit(FLAG);
      await passes(hub, s, bash(`git commit --amend -am "${CHANGE}"`), AC9, { effect: commitNow(w, ['--amend', '-m', CHANGE]) });
      const left = git(w.tmp, w.repo, ['log', '--format=%s', `${w.base}..HEAD`]);
      must(left === CHANGE, `BLOCKED: ${AC9} the branch holds the change alone once squashed: ${left}`);
      await passes(hub, s, bash(PUSH), `${AC9} once the WIP commit is squashed into the change,`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
