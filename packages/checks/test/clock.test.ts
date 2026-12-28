import { describe, expect, it } from 'vitest';
import { runAccess } from '../playtest/access.ts';
import { runEdges } from '../playtest/edges.ts';
import { runPlaytest } from '../playtest/run.ts';
import type { Play } from '../playtest/types.ts';

const clock = { start: 1_798_416_000, jumps: [{ at: 100, by: 28_800 }] };
const from = { save: 'a-save' };
const base = { piece: 'doc@1', seed: 7, runs: 1, held_out: 0, span: { steps: 60 }, bots: [{ random: {} }], play: { actions: { go: { control: 'up' } } }, clock };

async function scriptsGiven(check: (play: Play) => Promise<unknown>): Promise<unknown[]> {
  const given: unknown[] = [];
  const play = ((_piece: string, call: { span?: { steps?: number }; from?: unknown; clock?: unknown }) => {
    if (call.span?.steps === 0 && !call.from) return Promise.resolve({ step: 11_760_000 });
    given.push(call.clock);
    return Promise.reject(Error('a stand-in replica plays no step'));
  }) as unknown as Play;
  await check(play);
  return given;
}

describe('the clock script of a check\'s input', () => {
  it.each<[string, (play: Play) => Promise<unknown>]>([
    ['a playtest from a save', (play) => runPlaytest({ ...base, from } as never, play)],
    ['a playtest', (play) => runPlaytest(base as never, play)],
    ['logic.edges', (play) => runEdges({} as never, base as never, play)],
    ['access', (play) => runAccess(base as never, play)],
  ])('reaches the replica in every play of %s that steps the piece or opens its save', async (_name, check) => {
    const given = await scriptsGiven(check);
    expect(given.length).toBeGreaterThan(0);
    expect(given.filter((script) => script !== clock)).toEqual([]);
  });
});
