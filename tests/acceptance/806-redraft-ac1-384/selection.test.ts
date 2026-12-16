import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, t384, useApp } from '../806/helpers.ts';
import { replayOnHubAndStandIn, replyDifferences } from './hub-replay.ts';

const showBin = t384.useShow();
const appBuilt = useApp();
afterAll(cleanup);

const PARTS = ['alpha.part-api', 'alpha.part-db'];
const REQUEST = 'why do these two talk so much?';

describe("#806 criterion 1, #384's half: the selection scenario against the hub and the app", () => {
  it("AC1 two parts selected by click and shift-click and a typed request give the stand-in's replies field for field", async () => {
    appBuilt();
    const replay = await replayOnHubAndStandIn((evidence, shot) => {
      const doc = t384.boardDoc(shot);
      const [api, db] = PARTS.map((id) => t384.center(t384.boxOf(doc, id)));
      return t384.boardScenario(evidence, shot, [
        ...t384.click(t384.slot(0), api!), ...t384.click(t384.slot(1), db!, true), t384.ask(t384.slot(2), 'main', REQUEST), t384.messagesCall(t384.slot(3)),
      ]);
    }, showBin(), 'the selection scenario');
    expect(await replyDifferences(replay), "the hub's and the app's replies against the stand-in's").toEqual([]);
  }, 1_800_000);
});
