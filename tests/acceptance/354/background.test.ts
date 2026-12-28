import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, it } from 'vitest';
import {
  C7, ClaudeSession, ROUTES, ROUTES_V1, allEvents, asksNaming, cleanup, late, leasedWorld, listed, loadNow, must, oneAskOnBreaker, settle, shown, until,
  type Ev,
} from './helpers.ts';

afterEach(cleanup, 60_000);

const GLOB = 'src/api/**';
const LATE = 'scripts/late.sh';

describe(`${C7} a command that goes on in the background is compared again when its process group ends`, () => {
  it(`${C7} B's script, sent to the background, waits 2 s and then rewrites A's src/api/routes.ts: its PostToolUse comes before the write and raises nothing, and with B making no other call one ask on B naming the file, A and the command is raised when its process group ends`, async () => {
    const s = await leasedWorld(GLOB);
    const b = ClaudeSession.open(s.w, s.wa);
    await b.start('Move the API to v2 once the build is done.');
    const file = join(s.wa, ROUTES);
    const unwritten = (): boolean => readFileSync(file, 'utf8') === ROUTES_V1;
    await b.write(LATE, `#!/bin/sh\nsleep 2\nsed 's/v1/v2/' ${ROUTES} > late.next\nmv late.next ${ROUTES}\n`);
    const command = `sh ${LATE}`;
    const run = await b.script(command, { background: true });
    must(run.allowed, `${C7} session ${b.id}'s \`${command}\` is an agent-written script whose reach can't be worked out, so it must run: its PreToolUse came back ${shown(run.before)}`);
    if (!unwritten()) throw Error(`INCONCLUSIVE: ${C7} the script's 2 s passed before its PostToolUse came back (${shown(run.after!)}), at ${loadNow()}, so this run can't show a PostToolUse before the write`);

    let quiet: Ev[] | undefined;
    await until(async () => {
      if (!unwritten()) return true;
      const events = await allEvents(s.hub);
      if (unwritten() && events.some((e) => e.kind === 'tool.after' && e.data?.call === run.call.id)) quiet = events;
      return !unwritten();
    }, (written) => written, 60_000);
    must(!unwritten(), `BLOCKED: ${C7} the test's own \`${command}\` must rewrite ${ROUTES} 2 s after it starts`);
    if (!quiet) throw Error(`INCONCLUSIVE: ${C7} the record held no tool.after for the PostToolUse of \`${command}\` before the script wrote${late(run.after!) ? ': it came back without the hub\'s answer, past deep-hook\'s deadline' : ''}, at ${loadNow()}`);
    must(asksNaming(quiet, ROUTES).length === 0, `${C7} the PostToolUse of \`${command}\` came before the script's write, so it must raise nothing: the record held ${listed(asksNaming(quiet, ROUTES))} while ${ROUTES} still had its bytes`);

    await run.ended;
    const events = await settle(s.hub, (all) => asksNaming(all, ROUTES).length > 0, 45_000);
    await oneAskOnBreaker(C7, s.hub, events, {
      file: ROUTES, breaker: b, holder: s.a, run,
      when: `with session B making no other call, once the process group of its background \`${command}\` ended, 2 s after its PostToolUse, having rewritten ${ROUTES} under session A's lease ${GLOB}`,
    });
  }, 600_000);
});
