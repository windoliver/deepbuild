import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanup, t384, useApp, type JsonObject, type JsonValue } from '../806/helpers.ts';
import { callLabel, replay, replyDifferences, type Build, type Replayed } from './play.ts';

const bin = t384.useShow();
const appBuilt = useApp();
afterAll(cleanup);

const CAPTION = 'alpha.caption';

const captionAskedThenDeleted: Build = (evidence, shot) => t384.boardScenario(evidence, shot, [
  t384.ask(t384.slot(0), 'main', t384.WORDS, t384.center(t384.boxOf(t384.boardDoc(shot), CAPTION))),
  t384.renderBack(t384.slot(1), t384.T_POINTED, t384.REV_SEEN),
  t384.deletePatch(t384.slot(2), CAPTION),
  t384.messagesCall(t384.slot(4)),
  t384.renderBack(t384.slot(5), t384.T_POINTED, t384.REV_SEEN),
  t384.renderBack(t384.slot(6), t384.T_POINTED, t384.REV_DELETE),
  t384.renderBack(t384.slot(7), 0, t384.REV_SEEN),
]);

let played: Replayed;
beforeAll(async () => {
  appBuilt();
  played = await replay(bin(), captionAskedThenDeleted, 'the caption asked about, then deleted before the session reads it');
}, 1_800_000);

const indexOf = (call: string, nth = 0): number => played.calls.map((c, i) => [c, i] as const).filter(([c]) => c['call'] === call).map(([, i]) => i)[nth]!;

function setAt(reply: JsonObject, path: (string | number)[], value: JsonValue): void {
  let at: JsonValue = reply;
  for (const key of path.slice(0, -1)) at = (at as Record<string | number, JsonValue>)[key]!;
  (at as Record<string | number, JsonValue>)[path.at(-1)!] = value;
}

describe('AC1 #384\'s detached scenario played against the hub and the app instead of the deep-show stand-in', () => {
  it('AC1 asking about the caption, rendering back, deleting it at revision 15, reading the messages and rendering back again gets the stand-in\'s replies field for field, snapshots compared by their pixels', () => {
    expect(played.differences, 'every reply from the hub and the app equals the stand-in\'s').toEqual([]);
  });

  it('AC1 the comparison reports a hub reply with one field changed, naming the call and the field', async () => {
    const before = new Set(played.differences);
    const revisionFifteen = played.hub.replies[indexOf('render_back', 2)]!;
    const cases: [number, (string | number)[], JsonValue][] = [
      [indexOf('ask'), ['message', 'attachment', 'doc_rev'], t384.REV_SEEN - 1],
      [indexOf('messages'), ['messages', 0, 'resolved', 0, 'state'], 'live'],
      [indexOf('deep_show', 14), ['rev'], t384.REV_DELETE + 1],
      [indexOf('render_back', 1), ['snapshots', 0, 'sha256'], ((revisionFifteen['snapshots'] as JsonObject[])[0]!)['sha256']!],
    ];
    for (const [index, path, value] of cases) {
      const replies = played.hub.replies.map((r) => t384.clone(r));
      setAt(replies[index]!, path, value);
      const field = path.map((k, i) => (typeof k === 'number' ? `[${k}]` : i === 0 ? k : `.${k}`)).join('');
      const label = callLabel(played.calls[index]!, index);
      const found = (await replyDifferences(played.calls, played.standIn, { ...played.hub, replies })).filter((d) => !before.has(d));
      expect(found.some((d) => d.startsWith(label) && d.includes(`\`${field}\``)), `a hub reply to ${label} with \`${field}\` set to ${JSON.stringify(value)} is reported, naming the call and the field: ${JSON.stringify(found)}`).toBe(true);
    }
  }, 600_000);
});
