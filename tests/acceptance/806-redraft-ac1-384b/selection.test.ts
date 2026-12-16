import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, t384, useApp } from '../806/helpers.ts';
import { replay, type Build } from './play.ts';

const bin = t384.useShow();
const appBuilt = useApp();
afterAll(cleanup);

const PARTS = ['alpha.part-api', 'alpha.part-db'];
const REQUEST = 'why do these two talk so much?';

const twoPartsAsked: Build = (evidence, shot) => {
  const [api, db] = PARTS.map((id) => t384.center(t384.boxOf(t384.boardDoc(shot), id)));
  return t384.boardScenario(evidence, shot, [...t384.click(t384.slot(0), api!), ...t384.click(t384.slot(1), db!, true), t384.ask(t384.slot(2), 'main', REQUEST), t384.messagesCall(t384.slot(3))]);
};

describe('AC1 #384\'s selection scenario played against the hub and the app instead of the deep-show stand-in', () => {
  it('AC1 clicking API, shift-clicking Postgres, asking about the selection and reading the messages gets the stand-in\'s replies field for field, evidence compared by content', async () => {
    appBuilt();
    const played = await replay(bin(), twoPartsAsked, 'two parts selected and a request typed');
    expect(played.differences, 'every reply from the hub and the app equals the stand-in\'s').toEqual([]);
  }, 1_800_000);
});
