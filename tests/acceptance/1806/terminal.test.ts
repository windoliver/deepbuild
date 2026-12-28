import { afterAll, describe, expect, it } from 'vitest';
import { byId, CHOICE, cleanup, copyRecord, finishWorld, ID, MINUTE, NOW, PLANT, Replica, replicaWorld, SECOND, type Line, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

const gridReads = (calls: Line[]): Line[] => calls.filter((c) => c.method === 'canvas.user' && JSON.stringify(c.params ?? {}).includes('"terminal"'));

async function terminalOpenedThenClosed(plant?: string): Promise<{ session: string; failures: string[] }> {
  const w = await replicaWorld([{ key: 'store', title: 'Release notes', question: 'Which store keeps the release notes?', ...CHOICE, due: 2 * 86_400_000 }]);
  worlds.push(w);
  const session = w.sessions[0]!;
  const copy = await copyRecord(w);
  const r = await Replica.on(copy.file, plant ? { plant } : {});
  const failures: string[] = [];
  try {
    await r.at(NOW + MINUTE, 1000);
    await r.open(`session/${session}`);
    await r.at(r.now + SECOND);
    if (!byId(await r.see(), 'session-terminal')) {
      failures.push(`session/${session} draws no Terminal control (session-terminal) to open the view with`);
      return { session, failures };
    }
    const before = (await r.see()).hub.length;
    await r.pressControl('session-terminal');
    await r.at(r.now + 2 * SECOND);
    const open = gridReads((await r.see()).hub.slice(before));
    if (!open.length) failures.push(`the Terminal view of session/${session} read its grid not once in 2 s open, so a poll after it closed couldn't be seen either`);
    await r.pressControl('session-terminal');
    const closed = (await r.see()).hub.length;
    const at = r.now;
    await r.at(at + 5 * SECOND, 50);
    const after = gridReads((await r.see()).hub.slice(closed));
    if (after.length) failures.push(`the Terminal view of session/${session}, opened and then closed, kept its poll: it read its grid ${after.length} times (canvas.user ${JSON.stringify(after[0]!.params).slice(0, 160)}) over the 5 s after it closed`);
  } finally {
    await r.stop();
  }
  return { session, failures };
}

let clean: Promise<{ session: string; failures: string[] }> | undefined;
const cleanRun = (): Promise<{ session: string; failures: string[] }> => (clean ??= terminalOpenedThenClosed());

describe(`#1806 AC9 ${ID.terminal}`, () => {
  it(`${ID.terminal} with the Terminal view opened and then closed, no poll of its own fires over the next 5 s`, async () => {
    const { failures } = await cleanRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.terminal} a planted poll that outlives its view (${PLANT.pollOutlivesView}) fails, naming it`, async () => {
    const before = (await cleanRun()).failures;
    expect(before, `the clean run already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await terminalOpenedThenClosed(PLANT.pollOutlivesView);
    const caught = planted.failures.filter((f) => f.includes('kept its poll'));
    expect(caught, 'the poll that outlives its view wasn\'t caught, naming it').not.toEqual([]);
  }, 300 * MINUTE);
});
