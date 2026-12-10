import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, finishWorld, genericIn, ID, MINUTE, NOTE_REFUSAL, noteOnRealApp, noteOnReplica, noteWorld, PLANT, quote, type NoteRun, type ReplicaNote, type World } from './helpers.ts';

const worlds: World[] = [];
afterAll(async () => {
  for (const w of worlds.splice(0)) await finishWorld(w);
  await cleanup();
}, 5 * MINUTE);

let shared: Promise<World> | undefined;
const sharedWorld = (): Promise<World> => (shared ??= noteWorld().then((w) => { worlds.push(w); return w; }));
let clean: Promise<NoteRun> | undefined;
const cleanRealRun = (): Promise<NoteRun> => (clean ??= sharedWorld().then((w) => noteOnRealApp(w)));
let replica: Promise<ReplicaNote> | undefined;
const cleanReplicaRun = (): Promise<ReplicaNote> => (replica ??= sharedWorld().then((w) => noteOnReplica(w)));

function sameWords(real: NoteRun, copy: ReplicaNote): string[] {
  const out: string[] = [];
  const who = 'session.note refused from a session\'s box';
  if (!copy.error) out.push(`${who}: the replica's hub copy refused it in no words the app read`);
  else if (genericIn([copy.error]).length) out.push(`${who}: the replica reads its hub copy's refusal as the generic line "${copy.error}"`);
  if (!copy.line) out.push(`${who}: the replica's window shows no line for its hub copy's refusal; it reads ${quote(copy.texts)}`);
  else if (copy.error && !copy.line.includes(copy.error)) out.push(`${who}: the replica's window shows "${copy.line}", not its hub copy's words "${copy.error}"`);
  const realWords = real.line?.match(NOTE_REFUSAL)?.[0];
  if (!real.line || !realWords) out.push(`${who}: the real app shows "${real.line ?? 'nothing'}", not the hub's remediation, so the replica's "${copy.line ?? 'nothing'}" can't read the same`);
  else if (copy.line && copy.error && real.line.replace(realWords, copy.error) !== copy.line) out.push(`${who}: the replica shows "${copy.line}" where the real app shows "${real.line}" for the hub's own refusal`);
  return out;
}

describe(`#5208 AC1 ${ID.ac1} a view's call`, () => {
  it(`${ID.ac1} with the real hub refusing a view's call (session.note from a session's box), the window shows the hub's remediation, never the generic line`, async () => {
    const { failures } = await cleanRealRun();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.ac1} a planted app that reads message (DEEP_HUB_PLANT=${PLANT}) fails the view's call, naming session.note`, async () => {
    const before = (await cleanRealRun()).failures;
    expect(before, `the clean app already fails, so the plant can't be told from it: ${before.join('\n')}`).toEqual([]);
    const planted = await noteOnRealApp(await sharedWorld(), PLANT);
    const caught = planted.failures.filter((f) => f.startsWith('session.note'));
    expect(caught, `the app that reads message wasn't caught naming session.note: ${planted.failures.join('\n') || quote(planted.texts)}`).not.toEqual([]);
  }, 300 * MINUTE);
});

describe(`#5208 AC2 ${ID.ac2} the replica's hub copy`, () => {
  it(`${ID.ac2} a replica run shows the same words for its hub copy's refusal of session.note as the real app shows for the hub's`, async () => {
    const real = await cleanRealRun();
    const copy = await cleanReplicaRun();
    const failures = [...real.failures, ...sameWords(real, copy)];
    expect(failures, failures.join('\n')).toEqual([]);
  }, 300 * MINUTE);

  it(`${ID.ac2} the replica's hub copy's refusal carries remediation and no message: an app that reads message (DEEP_HUB_PLANT=${PLANT}) shows the generic line for it`, async () => {
    const copy = await cleanReplicaRun();
    const carried = copy.error !== null && genericIn([copy.error]).length === 0;
    expect(carried, `the clean replica reads its hub copy's refusal as "${copy.error ?? 'nothing'}", not words of its own`).toBe(true);
    const planted = await noteOnReplica(await sharedWorld(), PLANT);
    const generic = genericIn([planted.error ?? '', planted.line ?? '']);
    expect(generic, `an app that reads message read the hub copy's refusal as "${planted.error ?? 'nothing'}" and shows "${planted.line ?? 'nothing'}", so the refusal still carries message`).not.toEqual([]);
  }, 300 * MINUTE);
});
