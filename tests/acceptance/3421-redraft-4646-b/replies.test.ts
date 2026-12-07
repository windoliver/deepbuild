import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup } from '../316/helpers.ts';
import {
  difference, FORMS, headBinary, missed, prepare, recordedCalls, runHook, standInHub, TAG, tookReply, useForm, useMergeBase,
  type Call, type Form, type Out, type StandIn,
} from './helpers.ts';

const ATTEMPTS = 3;
const base = useMergeBase();
let HEAD = '';
let HUB: StandIn;
beforeAll(async () => {
  HEAD = await headBinary();
  HUB = await standInHub();
}, 3_600_000); // deadline: this checkout's deep-hook build under the shared machine's load
afterAll(cleanup, 60_000); // deadline: stopping the stand-in hub and removing the temp folders

type Mode = 'away' | Form;
const shownMode = (mode: Mode): string => (mode === 'away' ? 'with the hub away' : `through the stand-in hub's ${mode} reply`);

async function pair(baseBin: string, call: Call, mode: Mode): Promise<{ base: Out; head: Out } | { missed: string }> {
  let last = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const hub = mode === 'away' ? null : HUB;
    if (mode !== 'away') useForm(HUB, mode);
    prepare(call, hub && hub.socket);
    const b = await runHook(baseBin, call);
    const bMissed = missed(b, call, hub);
    prepare(call, hub && hub.socket);
    const h = await runHook(HEAD, call);
    const hMissed = missed(h, call, hub);
    if (bMissed === null && hMissed === null) return { base: b, head: h };
    last = bMissed !== null ? `the merge base's run: ${bMissed}` : `this checkout's run: ${hMissed}`;
  }
  return { missed: last };
}

describe(`${TAG} deep-hook's replies for #316's recorded calls are byte for byte the merge base's`, () => {
  it(`${TAG} every recorded call of #316, with the hub away and through each stand-in hub reply, gets the merge base's exit, stdout and stderr byte for byte`, async () => {
    const { rev, binary } = base();
    const calls = recordedCalls();
    const differences: string[] = [];
    const problems: string[] = [];
    for (const call of calls) {
      for (const mode of ['away', ...FORMS] as Mode[]) {
        const ran = await pair(binary, call, mode);
        if ('missed' in ran) {
          problems.push(`INCONCLUSIVE ${call.label} ${shownMode(mode)}: ${ATTEMPTS} tries, each cut short by time (${ran.missed})`);
          continue;
        }
        if (mode !== 'away' && !tookReply(mode, ran.base)) {
          problems.push(`BLOCKED ${call.label} ${shownMode(mode)}: the merge base's deep-hook did not print the stand-in hub's reply, so the stand-in is not reached as a hub (exit ${ran.base.code}, stdout ${JSON.stringify(ran.base.stdout.toString('utf8').slice(0, 300))}, stderr ${JSON.stringify(ran.base.stderr.toString('utf8').slice(0, 300))})`);
          continue;
        }
        const why = difference(ran.base, ran.head);
        if (why !== null) differences.push(`${call.label} ${shownMode(mode)}: ${why}`);
      }
    }
    expect(differences, `deep-hook's replies that differ from the merge base ${rev.slice(0, 12)}'s, by call:\n${differences.join('\n')}${problems.length ? `\nand calls not compared:\n${problems.join('\n')}` : ''}`).toEqual([]);
    if (problems.length) throw Error(`${problems.length} of ${calls.length * (FORMS.length + 1)} replies were not compared:\n${problems.join('\n')}`);
  }, 3_600_000); // deadline: about 600 hook runs of two binaries on a loaded machine
});
