import { afterAll, describe, expect, it } from 'vitest';
import { allowed, cleanup, ClaudeSession, deepOff, loadReading, shown, withHub } from './helpers.ts';

const WITHIN_MS = 1_000;
const PUSH = 'git push origin main';

describe('#6483.a897085d deep off makes the next hook reply watch-only within a second', () => {
  afterAll(cleanup);

  it('#6483.a897085d a push the authority gate holds before deep off is let through by the next hook reply, within a second of deep off returning', async () => {
    await withHub(async (w, hub) => {
      const s = new ClaudeSession(w, w.repo);
      await s.start();
      const gated = await s.bash(PUSH);
      if (allowed(gated)) throw Error(`BLOCKED: with the gates on, ${PUSH} must be held or denied for the person's authority, or this test shows nothing: ${shown(gated)}; hub stderr ${JSON.stringify(hub.stderr().slice(-600))}`);

      const off = await deepOff(w);
      const next = await s.bash(PUSH);
      const shownAll = `deep off ${shown(off)}; next reply ${shown(next)}; before deep off ${shown(gated)}; ${loadReading()}`;

      expect(allowed(next), `the next hook reply after deep off must be watch-only, letting ${PUSH} through: ${shownAll}`).toBe(true);
      // deadline: the criterion's own bound, one second from deep off's exit to the next hook reply
      expect(next.endedAt - off.endedAt, `the watch-only reply must come within ${WITHIN_MS} ms of deep off returning: ${shownAll}`).toBeLessThanOrEqual(WITHIN_MS);
    });
  }, 600_000);
});
