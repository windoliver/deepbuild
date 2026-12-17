import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, t384, useApp } from '../806/helpers.ts';
import { replayOnHubAndStandIn, replyDifferences, type ScenarioOf } from './hub-replay.ts';

const showBin = t384.useShow();
const appBuilt = useApp();
afterAll(cleanup);

const pointingAt = (item: string, words: string): ScenarioOf => (evidence, shot) =>
  t384.boardScenario(evidence, shot, [t384.ask(t384.slot(0), 'main', words, t384.center(t384.boxOf(t384.boardDoc(shot), item))), t384.messagesCall(t384.slot(1))]);
const pointingAtPoint = (point: t384.Point, words: string): ScenarioOf => (evidence, shot) =>
  t384.boardScenario(evidence, shot, [t384.ask(t384.slot(0), 'main', words, point), t384.messagesCall(t384.slot(1))]);
const pointingInsidePage = (point: t384.Point, words: string): ScenarioOf => (evidence) =>
  t384.pageScenario(evidence, [t384.ask(t384.slot(0), 'page', words, point), t384.messagesCall(t384.slot(1))]);

const SCENARIOS: [string, ScenarioOf][] = [
  ['the caption at 4.2 s and revision 14', pointingAt('alpha.caption', t384.WORDS)],
  ['the injected caption', pointingAt('alpha.note', t384.WORDS)],
  ['the journey screenshot', pointingAtPoint([692, 228], 'the pay button is cut off')],
  ['the HTML deliverable', pointingInsidePage([200, 50], 'make the heading smaller')],
];

describe("#806 criterion 1, #384's half: the attachment scenarios against the hub and the app", () => {
  it("AC2 pointing at the caption, the injected caption, the screenshot and the HTML deliverable gives the stand-in's replies field for field", async () => {
    appBuilt();
    const found: string[] = [];
    for (const [name, scenarioOf] of SCENARIOS) {
      const replay = await replayOnHubAndStandIn(scenarioOf, showBin(), `pointing at ${name}`);
      found.push(...(await replyDifferences(replay)).map((d) => `${name}: ${d}`));
      await cleanup();
    }
    expect(found, "the hub's and the app's replies against the stand-in's").toEqual([]);
  }, 3_600_000);
});
