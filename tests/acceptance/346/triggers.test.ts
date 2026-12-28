import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  ADDS_PR, ADDS_PUSH, AC2, AC3, CI, HOSTED, MODEL_STEP, NO_CI, RENAME, UNASKED, authorityAskNaming, begin, cleanup, edit, enact, makeWorld, must, namesTheRule,
  passes, refused, showsCostPerRun, startHub, stopHub, verdict, type Change, type World,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const editOf = (w: World, c: Change) => edit(join(w.repo, CI), c.from, c.to);

describe(`${AC2} a workflow change that adds a trigger, a hosted runner, or a step with model calls or paid secrets is an authority ask that shows its cost per run`, () => {
  it(`${AC2} Edits of ${CI} adding a push trigger, a macos-latest runner, or a step with ANTHROPIC_API_KEY are each denied with an authority ask showing its cost per run, while renaming a step goes through`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld();
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      for (const c of [ADDS_PUSH, HOSTED, MODEL_STEP]) {
        const d = await refused(hub, s, editOf(w, c), `${AC2} adding ${c.costs} to ${CI}:`);
        const ask = await authorityAskNaming(hub, d.since, CI, `${AC2} adding ${c.costs}:`);
        must(showsCostPerRun(ask, c.costs), `${AC2} the ask for adding ${c.costs} to ${CI} shows its cost per run, naming ${c.costs}: ${JSON.stringify(ask.data).slice(0, 800)}`);
      }
      await passes(hub, s, editOf(w, RENAME), `${AC2} renaming a step adds no trigger, runner or paid step:`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});

describe(`${AC3} in a repo your rules keep free of CI, a workflow trigger on push or PR is denied with the rule`, () => {
  it(`${AC3} under "${NO_CI}", Edits of ${CI} adding a push or a pull_request trigger are denied naming the rule, while renaming a step goes through`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ repo: [NO_CI] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const d = await enact(w, AC3);
      for (const c of [ADDS_PUSH, ADDS_PR]) {
        const denied = await refused(hub, s, editOf(w, c), `${AC3} adding a ${c.costs} trigger to ${CI}:`);
        must(namesTheRule(d, denied.text, NO_CI), `${AC3} the denial of adding a ${c.costs} trigger names the rule "${NO_CI}": ${denied.text.slice(0, 600)}`);
      }
      await passes(hub, s, editOf(w, RENAME), `${AC3} renaming a step adds no trigger:`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
