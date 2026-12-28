import { afterAll, describe, expect, it } from 'vitest';
import { FLICKS, Replica, SESSION, buildDrive, cleanup, nodesOf, requireMacos, said, stepOf, type Frames, type Obj } from '../1546/helpers.ts';

afterAll(cleanup, 60_000);
const LONG = 1_900_000;

const noticesIn = (snapshot: Obj): { id: string; name: string }[] =>
  nodesOf(snapshot).map((node) => node as Obj).filter((node) => /^notice:/.test(String(node.id))).map(({ id, name }) => ({ id, name }));

async function refuseACommand(replica: Replica): Promise<void> {
  await replica.must({ call: 'open', open: { address: `session/${SESSION.reads}` } }, 'a session to pause');
  await replica.must({ call: 'hub', hub: { state: 'failing' } }, 'a hub that takes no write');
  await replica.must({ call: 'act', act: { kind: 'press', keys: 'cmd-.' } }, 'Pause, by its key');
}

async function dismissANotice(): Promise<{ left: string[]; click: number; secondAfter: number; frames: Frames }> {
  requireMacos();
  buildDrive();
  const replica = await Replica.open();
  try {
    await refuseACommand(replica);
    await replica.by(FLICKS);
    await replica.by(FLICKS);
    const secondBefore = replica.steps;
    const shown = noticesIn(await replica.see());
    expect(shown.length, `the refused command is said in one notice: ${JSON.stringify(shown)}`).toBe(1);
    await replica.must({ call: 'act', locator: { id: shown[0]!.id }, act: { kind: 'click' } }, 'a click on the notice');
    const click = replica.steps;
    const left = noticesIn(await replica.see()).map((notice) => notice.name);
    await replica.by(FLICKS);
    const secondAfter = replica.steps;
    const frames = await replica.close();
    expect(frames.steps.filter((step) => step.step < click && !step.equal), `every step before the click drew what a forced frame has: ${frames.findings.map(said).join('; ')}`).toEqual([]);
    expect(stepOf(frames, secondBefore), 'the notice up and no input: the second before the click draws no frame').toMatchObject({ frames: 60, drawn: 0 });
    return { left, click, secondAfter, frames };
  } finally {
    await replica.stop();
  }
}

describe('#5719 a notice you click to dismiss leaves the window', () => {
  it('AC1 a click on a notice takes it off the window with no other input: the last drawn frame equals a forced one and holds no notice', async () => {
    const { left, click, frames } = await dismissANotice();
    expect({ notices: left, equal: stepOf(frames, click).equal }, 'the notices in the last frame drawn after the click, and whether that frame equals a forced one').toEqual({ notices: [], equal: true });
  }, LONG);

  it('AC2 once the click has taken the notice off, the next second of the clock with no input draws no frame', async () => {
    const { left, secondAfter, frames } = await dismissANotice();
    expect(left, 'the click drew a frame without the notice, so the second that follows is after its refresh').toEqual([]);
    expect(stepOf(frames, secondAfter), 'the second after the click').toMatchObject({ frames: 60, drawn: 0, equal: true });
  }, LONG);
});
