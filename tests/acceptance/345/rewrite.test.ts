import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  AC6, BIG_FILE, BIG_LINES, REWRITE, UNASKED, begin, cleanup, edit, enact, entryFor, makeWorld, passes, refusedBy, startHub, stopHub, verdict, write,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const withLines = (changed: number[]): string => `${BIG_LINES.map((l, i) => (changed.includes(i) ? l.replace(/= (\d+);/, (_m, n: string) => `= ${n}0;`) : l)).join('\n')}\n`;

describe(`${AC6} a Write that replaces an existing file while changing under half its lines is denied with the rule`, () => {
  it(`${AC6} a Write of ${BIG_FILE} changing 1 of its 10 lines is denied naming the rule, and the same change as an Edit, a Write changing 8 of them and a Write of a new file go through`, async (ctx) => verdict(ctx, async () => {
    const w = makeWorld({ mine: [REWRITE] });
    const hub = await startHub(w);
    try {
      const s = await begin(hub, w, UNASKED);
      const name = entryFor(await enact(w, AC6), REWRITE, AC6);
      const path = join(w.repo, BIG_FILE);
      await refusedBy(hub, s, write(path, withLines([4])), name, REWRITE, AC6);
      await passes(hub, s, edit(path, BIG_LINES[4]!, BIG_LINES[4]!.replace('= 5;', '= 50;')), `${AC6} the agent edits it instead:`);
      await passes(hub, s, write(path, withLines([0, 1, 2, 3, 4, 5, 6, 7])), `${AC6} a Write changing most of its lines:`);
      await passes(hub, s, write(join(w.repo, 'src/fresh.js'), 'export const fresh = 1;\n'), `${AC6} a Write of a new file:`);
    } finally {
      await stopHub(hub);
    }
  }), 600_000);
});
