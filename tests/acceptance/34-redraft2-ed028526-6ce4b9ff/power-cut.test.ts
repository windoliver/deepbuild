import { afterAll, describe, expect, it } from 'vitest';
import {
  buildAppProbe, cleanup, control, DROPPED, eventsAfter, firstFrameStart, MINUTE, needCliAndDeepHook, showSixEventsBeforeCut, startHub, stopHub, TEST_VFS, type Hub,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

describe('#34.6ce4b9ff a power cut that drops events the app has shown: the restarted hub\'s new start ID makes the app redo its reads', () => {
  it('#34.6ce4b9ff with the test VFS, a power cut drops the events at log_pos 900 to 905 after the app has shown them; the restarted hub\'s first frame carries a new start ID, and the app redoes its reads and no longer shows those events', async () => {
    await Promise.all([buildAppProbe(), needCliAndDeepHook()]);
    const before = await showSixEventsBeforeCut();
    let hub: Hub | undefined;
    try {
      await stopHub(before.hub, 'SIGKILL');
      const from = before.app.lines.length;
      hub = await startHub({ home: before.home, vfs: TEST_VFS }, 2 * MINUTE);
      const cli = await control(hub);
      try {
        const kept = (await eventsAfter(cli, 899)).filter((e) => (e.log_pos as number) <= 905);
        if (kept.length) throw Error(`BLOCKED: the power cut under the test VFS kept the events at log_pos ${kept.map((e) => e.log_pos as number).join(', ')}`);
      } finally {
        cli.close();
      }
      const start = await firstFrameStart(hub, 905);
      expect(typeof start === 'string' && start.length > 0, `the restarted hub's first frame carries a start ID: ${JSON.stringify(start)}`).toBe(true);
      expect(start, `the restarted hub's first frame carries the start ID ${String(start)}, the one before the power cut`).not.toBe(before.start);
      const redone = await before.app.shownFrom(from, (v) => v.start === start && !v.events.some((p) => DROPPED.includes(p)), 2 * MINUTE);
      const last = before.app.last();
      const still = DROPPED.filter((p) => last?.events.includes(p));
      expect(redone, `the app still shows the events at log_pos ${still.length ? still.join(', ') : DROPPED.join(', ')}, which the power cut dropped, under start ${String(last?.start)} at log_pos ${String(last?.log_pos)}, though the restarted hub's start is ${String(start)}`).toBeDefined();
    } finally {
      before.app.stop();
      if (hub) await stopHub(hub);
    }
  }, 150 * MINUTE);
});
