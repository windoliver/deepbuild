import { describe, expect, it } from 'vitest';
import {
  described, isNone, KEYS_ITEM, KEYS_PIECE, LOOK_ITEM, LOOK_PIECE, MIN, OPEN_ASK, PLAY_CONTEXT, reasonOf, Router, SESSIONS, TAG, type Row,
} from './helpers.ts';

const rowsGiving = (rows: readonly Row[], reason: string): Row[] => rows.filter((row) => reasonOf(row.why).name === reason);
const namesKeyQ = (key: unknown): boolean => typeof key === 'string' && /^(KeyQ|q)$/i.test(key);

describe(`${TAG} the replica's trace says why the router or the control dropped an input`, () => {
  it(`${TAG} a press of the piece's mapped Space key sent while the question card presents reads dropped: router with card_presented and no entry`, async () => {
    const r = await Router.launch();
    const failures: string[] = [];
    try {
      await r.show(SESSIONS.A.id, KEYS_PIECE);
      await r.openSessionShowing(SESSIONS.A.id, KEYS_ITEM);
      await r.clickItem(KEYS_ITEM);
      await r.openAsk(OPEN_ASK.handle);
      await r.press('space');
      const rows = await r.closeAndReadInputRows();
      const card = rowsGiving(rows, 'card_presented');
      if (card.length !== 1) failures.push(`looked for one input row with why card_presented for the Space press sent while ${OPEN_ASK.handle}'s card presents; the trace held ${card.length} such rows among ${described(rows)}`);
      for (const row of card) {
        if (row.dropped !== 'router') failures.push(`the card_presented row reads dropped ${JSON.stringify(row.dropped)}, not "router": ${JSON.stringify(row)}`);
        if (!isNone(row.entry)) failures.push(`the card_presented row names the entry ${JSON.stringify(row.entry)}, where a press the card took writes none: ${JSON.stringify(row)}`);
      }
    } catch (error) {
      failures.push((error as Error).message);
    } finally {
      await r.stop();
    }
    expect(failures).toEqual([]);
  }, 20 * MIN);

  it(`${TAG} in the focused piece a press of Q, which the ${PLAY_CONTEXT} context doesn't map, reads dropped: control with no_action naming the key and the context, and a hover over a look piece reads pointer_unlocked`, async () => {
    const r = await Router.launch();
    const failures: string[] = [];
    try {
      await r.show(SESSIONS.A.id, KEYS_PIECE);
      await r.show(SESSIONS.B.id, LOOK_PIECE);
      await r.openSessionShowing(SESSIONS.A.id, KEYS_ITEM);
      await r.clickItem(KEYS_ITEM);
      await r.press('q');
      await r.openSessionShowing(SESSIONS.B.id, LOOK_ITEM);
      await r.hoverItem(LOOK_ITEM);
      const rows = await r.closeAndReadInputRows();

      const unmapped = rowsGiving(rows, 'no_action');
      if (unmapped.length !== 1) failures.push(`looked for one input row with why no_action for the Q press in the focused Jump pad; the trace held ${unmapped.length} such rows among ${described(rows)}`);
      for (const row of unmapped) {
        const why = reasonOf(row.why).fields;
        if (row.dropped !== 'control') failures.push(`the no_action row reads dropped ${JSON.stringify(row.dropped)}, not "control": ${JSON.stringify(row)}`);
        if (!namesKeyQ(why.key)) failures.push(`the no_action row's why names the key ${JSON.stringify(why.key)}, not Q (KeyQ): ${JSON.stringify(row)}`);
        if (why.context !== PLAY_CONTEXT) failures.push(`the no_action row's why names the context ${JSON.stringify(why.context)}, not "${PLAY_CONTEXT}": ${JSON.stringify(row)}`);
      }

      const unlocked = rowsGiving(rows, 'pointer_unlocked');
      if (unlocked.length < 1) failures.push(`looked for an input row with why pointer_unlocked for the hover over the Look pad, a look sent with the pointer unlocked; the trace held ${described(rows)}`);
    } catch (error) {
      failures.push((error as Error).message);
    } finally {
      await r.stop();
    }
    expect(failures).toEqual([]);
  }, 20 * MIN);
});
