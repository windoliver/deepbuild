import { expect } from 'vitest';
import { runPlaytest } from '../../../packages/checks/playtest/run.ts';
import type { Play, PlayAnswer, PlaytestInput } from '../../../packages/checks/playtest/types.ts';
import type { CheckResult } from '../../../packages/conformance/src/index.ts';
import { Replica, driveBin } from '../184/helpers.ts';
import type { Fixture, JsonObject } from './fixtures.ts';
import { show } from './helpers.ts';

export interface Playtested { result: CheckResult; plays: { entries: JsonObject[] }[] }

export async function playtest(piece: Fixture, input: JsonObject): Promise<Playtested> {
  const at = `${String(piece.doc['id'])}@1`;
  const plays: Playtested['plays'] = [];
  const replica = await Replica.start(driveBin('debug'));
  let turn: Promise<unknown> = Promise.resolve();
  const play: Play = (named, run) => {
    expect(named, 'the playtest plays the piece it is given').toBe(at);
    const reply = turn.then(() => replica.call({ call: 'play', ...run, document: piece.doc, assets: { [piece.program.sha]: piece.program.bytes.toString('base64') } }));
    turn = reply.catch(() => undefined);
    return reply.then((r) => {
      if (r['error'] !== undefined || r['exited'] !== undefined) throw Error(`deep-drive refuses the play ${show(run, 600)}: ${show(r, 1500)}`);
      plays.push({ entries: r['entries'] as JsonObject[] });
      return r as unknown as PlayAnswer;
    });
  };
  const result = await runPlaytest({ piece: at, ...input } as unknown as PlaytestInput, play);
  return { result, plays };
}
export const said = (r: CheckResult): string => `${r.outcome}, testsRun ${r.testsRun}; failures: ${r.failures.map((f) => `[${f.test}] ${f.message}`).join(' | ').slice(0, 3000) || 'none'}`;
