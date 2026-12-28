import { afterAll, describe, expect, it } from 'vitest';
import {
  cleanup, DEFAULT_LABEL, launchOnDefaultedAsk, MIN, PAGE, PHONE_ANSWER, phoneUndoesAndAnswersUnseen, said, seeAll, showsPhoneAnswer, UNDO,
  undoOnPage, undosOfAsk, pageWords,
} from './helpers.ts';

// deadline: stopping the replica and removing its folders
afterAll(() => cleanup(), MIN);

describe('#2354.987a4c1d the app\'s undo of a default from a view another device\'s answer has overtaken', () => {
  it('#2354.987a4c1d the app\'s Undo on a default the phone has since undone and answered is refused, and the ask\'s page then shows the phone\'s answer', async () => {
    const r = await launchOnDefaultedAsk();
    try {
      const shown = await seeAll(r);
      expect(shown.address, `setup: the window opens the defaulted ask's page ${PAGE}`).toBe(PAGE);
      expect(undoOnPage(shown.snapshot), `setup: the page of the ask that took its default (${DEFAULT_LABEL}) offers Undo; it reads ${said(pageWords(shown.snapshot))}`).toBeDefined();
      expect(showsPhoneAnswer(shown.snapshot), `setup: before the phone answers, the page doesn't already read "${PHONE_ANSWER.label}": ${said(pageWords(shown.snapshot))}`).toBe(false);
      const view = shown.log_pos;

      const answeredAt = await phoneUndoesAndAnswersUnseen(r);
      expect(answeredAt, `the phone's answer lands in the copy of the hub after the app's view at ${view}`).toBeGreaterThan(view);
      const stale = await seeAll(r);
      expect(stale.log_pos, `the app still reads the record at its view ${view}: a fed event marked held must reach the copy of the hub only (README, The surfaces)`).toBe(view);
      expect(undoOnPage(stale.snapshot), `the app, not yet told of the phone's answer, still offers Undo on the default; it reads ${said(pageWords(stale.snapshot))}`).toBeDefined();

      const before = stale.hub.length;
      await r.click({ id: UNDO }, `a click on the default's ${UNDO}`);
      // deadline: virtual time for the undo to reach the copy of the hub and its reply to reach the page
      await r.wait(1000);
      const after = await seeAll(r);
      const undos = undosOfAsk(after.hub.slice(before));
      expect(undos.length, `the click on Undo sent the hub an ask.undo naming the ask: the app sent ${said(after.hub.slice(before).map((c) => c.method))}`).toBeGreaterThan(0);
      expect(undos.map((c) => c.params?.view), `each ask.undo names the view it was made from, the app's log position ${view}: ${said(undos)}`).toEqual(undos.map(() => view));
      expect(undos.filter((c) => c.error === undefined), `the undo from the view at ${view}, overtaken by the phone's answer at ${answeredAt}, must be refused, yet the hub took it: ${said(undos)}`).toEqual([]);

      expect(showsPhoneAnswer(after.snapshot), `after the refusal the ask's page must show the phone's answer "${PHONE_ANSWER.label}"; it reads ${said(pageWords(after.snapshot))}`).toBe(true);
      expect(undoOnPage(after.snapshot), `after the refusal the page must no longer offer Undo on a default the phone already undid; it reads ${said(pageWords(after.snapshot))}`).toBeUndefined();
    } finally {
      await r.stop();
    }
  // deadline: the first run builds deep-drive before the replica launches
  }, 18 * MIN);
});
