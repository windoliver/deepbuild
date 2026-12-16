import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, t384, useApp, type JsonObject, type JsonValue } from '../806/helpers.ts';
import { describeCall, replayOnHubAndStandIn, replyDifferences, type Replay } from './hub-replay.ts';

const showBin = t384.useShow();
const appBuilt = useApp();
afterAll(cleanup);

const CAPTION = 'alpha.caption';
let played: Promise<Replay> | undefined;
const deleteReplay = (): Promise<Replay> => (played ??= replayOnHubAndStandIn((evidence, shot) => t384.boardScenario(evidence, shot, [
  t384.ask(t384.slot(0), 'main', t384.WORDS, t384.center(t384.boxOf(t384.boardDoc(shot), CAPTION))),
  t384.renderBack(t384.slot(1), t384.T_POINTED, t384.REV_SEEN),
  t384.deletePatch(t384.slot(2), CAPTION),
  t384.messagesCall(t384.slot(4)),
  t384.renderBack(t384.slot(5), t384.T_POINTED, t384.REV_SEEN),
  t384.renderBack(t384.slot(6), t384.T_POINTED, t384.REV_DELETE),
  t384.renderBack(t384.slot(7), 0, t384.REV_SEEN),
]), showBin(), 'the caption deleted before the session reads it'));

function withFieldSet(reply: JsonObject, path: (string | number)[], value: JsonValue): JsonObject {
  const copy = t384.clone(reply);
  let at: JsonValue = copy;
  for (const key of path.slice(0, -1)) at = (at as Record<string | number, JsonValue>)[key]!;
  (at as Record<string | number, JsonValue>)[path.at(-1)!] = value;
  return copy;
}
const indexOf = (r: Replay, test: (c: JsonObject) => boolean, nth = 0): number => r.calls.map((c, i) => (test(c) ? i : -1)).filter((i) => i >= 0)[nth]!;
const shaOf = (reply: JsonObject): string => String((reply['snapshots'] as JsonObject[])[0]!['sha256']);

describe("#806 criterion 1, #384's half: the detached scenario against the hub and the app", () => {
  it("AC3 the caption deleted at revision 15 before the session reads it, and render-back at 4.2 s and revisions 14 and 15, give the stand-in's replies field for field, snapshots compared by content", async () => {
    appBuilt();
    expect(await replyDifferences(await deleteReplay()), "the hub's and the app's replies against the stand-in's").toEqual([]);
  }, 1_800_000);

  it('a hub reply with the detached revision or a snapshot of other content in place of its own is reported, naming the call and the field', async () => {
    appBuilt();
    const r = await deleteReplay();
    const read = indexOf(r, (c) => c['call'] === 'messages');
    const after = indexOf(r, (c) => c['call'] === 'render_back' && c['rev'] === t384.REV_SEEN, 1);
    const rev15 = indexOf(r, (c) => c['call'] === 'render_back' && c['rev'] === t384.REV_DELETE);
    const twins: [number, (string | number)[], JsonValue][] = [
      [read, ['messages', 0, 'resolved', 0, 'removed', 'rev'], t384.REV_SEEN],
      [after, ['snapshots', 0, 'sha256'], shaOf(r.hub[rev15]!)],
    ];
    for (const [i, path, value] of twins) {
      const hub = r.hub.map((reply, j) => (j === i ? withFieldSet(reply, path, value) : reply));
      const field = `\`${path.map((k) => (typeof k === 'number' ? `[${k}]` : `.${k}`)).join('').replace(/^\./, '')}\``;
      const named = (await replyDifferences(r, hub)).filter((d) => d.startsWith(describeCall(r.calls[i]!, i)) && d.includes(field));
      expect(named, `the comparison reports ${describeCall(r.calls[i]!, i)} with ${field} set to ${JSON.stringify(value)}`).toHaveLength(1);
    }
  }, 1_800_000);
});
