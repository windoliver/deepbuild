import { describe, expect, it } from 'vitest';
import { newDir, openSession, recordSetup, report, runStep, seedRecord, statusRecords, stepper, useShow, waitFor, withServe, type StatusRecord } from './helpers.ts';

const show = useShow();

const held = (rs: StatusRecord[]): string[] => rs.map((r) => `${r.id === '' ? '(root)' : r.id}=${r.state}`);

describe('#2615.eb5ffff3 records by id: clear, and what a program\'s exit removes', () => {
  it('#2615.eb5ffff3 state=clear:id=a removes the records a and a/b and leaves the root record; when the program exits its working record is gone and its done record is still read', async () => {
    const { dir, db } = newDir('records');
    await seedRecord(db, false);
    const p = stepper(dir, [
      { send: report('state=idle:app=fixture') },
      { send: report('state=working:id=a') },
      { send: report('state=blocked:kind=question:id=a/b') },
      { send: report('state=clear:id=a') },
      { send: report('state=working:id=w') },
      { send: report('state=done:id=d') },
      { send: '', exit: true },
    ]);
    const seen = await withServe(show(), recordSetup(dir, db), async (s) => {
      await openSession(s, p);
      for (let i = 0; i <= 2; i++) await runStep(s, p, i);
      const three = held((await statusRecords(s)).records);
      await runStep(s, p, 3);
      const cleared = held((await statusRecords(s)).records);
      for (let i = 4; i <= 5; i++) await runStep(s, p, i);
      const beforeExit = held((await statusRecords(s)).records);
      await runStep(s, p, 6);
      const exited = held((await waitFor(() => statusRecords(s), (r) => !r.records.some((x) => x.id === 'w'), 15_000, 100)).records);
      return { three, cleared, beforeExit, exited };
    });
    expect(seen.three, 'before the clear: the root record, a and a/b').toEqual(['(root)=idle', 'a=working', 'a/b=blocked']);
    expect(seen.cleared, 'state=clear:id=a removed a and a/b and left the root record').toEqual(['(root)=idle']);
    expect(seen.beforeExit, 'before the exit: the root record, d (done) and w (working)').toEqual(['(root)=idle', 'd=done', 'w=working']);
    expect(seen.exited, 'after the program exited: its working record w is gone, its done record d and the idle root are still read').toEqual(['(root)=idle', 'd=done']);
  }, 900_000);
});
