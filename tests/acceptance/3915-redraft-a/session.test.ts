import { describe, expect, it } from 'vitest';
import { checkFile, draftFor, requirement, World } from '../1331/helpers.ts';
import { AgentSession, callFromYourTerminal, CRITERION, describeCalled, GUARDED_METHODS, paramsFor, type Called } from './helpers.ts';

const MIN = 60_000;

describe(`${CRITERION} the six terminal-only calls from inside a live session's process tree are refused with role and land nothing`, () => {
  it(`${CRITERION} land.judge, land.round, work.once, workspace.revert, record.backup and acceptance.start from a live session's tree are refused with role, no merge lands, and land.round from your own terminal then lands the change`, async () => {
    const w = await World.open({ drafts: [draftFor(100, [requirement('R1', 'x1 works', checkFile('own1'))])] });
    const change = await w.change('only', { 'src/x1.ts': "export const v = 'only';\n" });
    const judged = await w.judge();
    expect(judged.code, `BLOCKED: deep land judge from your own terminal must exit 0 so the change is ready to land: ${judged.stderr.slice(-600)}`).toBe(0);
    expect(await w.landings(), 'BLOCKED: nothing has landed before the session calls').toEqual([]);

    const session = new AgentSession(w);
    await session.start();

    const fromTheTree: Called[] = [];
    for (const method of GUARDED_METHODS) fromTheTree.push(await session.call(method, paramsFor(w, method, change.issue)));
    for (const called of fromTheTree) {
      expect(called.reply, `${CRITERION}: ${called.method} from session ${session.id}'s process tree got no reply: ${describeCalled(called)}`).not.toBeNull();
      expect(called.reply?.result, `${CRITERION}: ${called.method} from session ${session.id}'s process tree was served: ${describeCalled(called)}`).toBeUndefined();
      expect(called.reply?.error?.code, `${CRITERION}: ${called.method} from session ${session.id}'s process tree must be refused with role: ${describeCalled(called)}`).toBe('role');
    }
    expect(await w.landings(), `${CRITERION}: no merge lands on main from the session's calls`).toEqual([]);
    expect(w.forge.merges, `${CRITERION}: the forge records no merge from the session's calls`).toEqual([]);

    const landed = await callFromYourTerminal(w, 'land.round', paramsFor(w, 'land.round', change.issue));
    expect(landed.reply?.error, `${CRITERION}: land.round from your own terminal is served: ${describeCalled(landed)}`).toBeUndefined();
    expect((await w.landings()).length, `${CRITERION}: the same land.round from your own terminal lands the change on main: ${describeCalled(landed)}`).toBe(1);
    expect(w.forge.merges.map((m) => m.pr), `${CRITERION}: the forge records the change's merge from your own terminal`).toEqual([change.pr]);

    for (const method of GUARDED_METHODS.filter((m) => m !== 'land.round')) {
      const called = await callFromYourTerminal(w, method, paramsFor(w, method, change.issue));
      expect(called.reply?.error?.code, `${CRITERION}: ${method} from your own terminal is not refused with role: ${describeCalled(called)}`).not.toBe('role');
    }
  }, 20 * MIN);
});
