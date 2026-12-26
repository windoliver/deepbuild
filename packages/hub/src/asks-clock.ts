import type { Asks } from '@deepbuild/asks';
import type { Beats } from './beat.js';
import { beatGap } from './hub-shared.js';
import { awakeClock } from './awake-clock.js';

export type AsksClockHub = {
  owner: object;
  asks: Asks;
  beats: Beats;
  now: () => number;
  raw: (sql: string, params?: readonly (string | number | bigint | null)[]) => Promise<unknown[]>;
  noteSlept: (data: { from: number; to: number; slept_ms: number }) => Promise<unknown>;
  takeDefaults: () => Promise<void>;
  continues: () => Promise<void>;
  holdsAwake: () => boolean;
};

const LOOK_MS = 60_000;

export async function startAsksClock(hub: AsksClockHub): Promise<() => Promise<void>> {
  const { asks, beats, now, raw } = hub;
  const awake = awakeClock();
  let beat = { wall: Date.now(), mono: awake(), at: now(), beating: true };
  let ticking = false;
  let noted = Promise.resolve();
  const slept = (): Promise<void> => {
    const before = beat;
    const at = { wall: Date.now(), mono: awake(), at: now() };
    beat = { ...at, beating: before.beating };
    return (noted = noted.catch(() => undefined).then(() => beatGap(hub.owner, before, at, (from, to) => asks.away(from, to), hub.noteSlept)));
  };
  const landed = async (): Promise<number> => Number(((await raw(`SELECT COALESCE(MAX(log_pos), 0) AS pos FROM events WHERE kind IN ('agent.stop', 'verdict.made', 'session.gone', 'session.end')`)) as { pos: number }[])[0]?.pos ?? 0);
  let ticked = await landed();
  let looked = now();
  const due = async (): Promise<boolean> => {
    const pos = await landed();
    if (pos > ticked) { ticked = pos; return true; }
    const held = asks.heldUntil();
    if (held !== null && held <= now()) return true;
    if (now() - looked >= LOOK_MS && (await raw(`SELECT 1 FROM asks WHERE status = 'open' AND batch_id IS NULL LIMIT 1`)).length) { looked = now(); return true; }
    return (await asks.batchDue()) || (await asks.routeDue()) || (await asks.checkDue()) || (await raw(`SELECT 1 FROM asks WHERE status IN ('open', 'later') AND deadline <= ? LIMIT 1`, [now()])).length > 0;
  };
  beats.start('asleep', 1000, async () => { await slept(); return ticking; });
  beats.start('asks', 1000, async () => {
    await slept();
    const shown = await due();
    if (shown) {
      await asks.tick();
      await hub.takeDefaults();
    }
    await hub.continues();
    const waiting = (await raw(`SELECT 1 FROM asks WHERE status IN ('open', 'later') LIMIT 1`)).length > 0;
    const held = asks.heldUntil();
    const busy = shown || (held !== null && held <= now()) || hub.holdsAwake() || (await asks.checkDue());
    const unshown = asks.waitingUnshown();
    ticking = unshown && !busy;
    beat = { ...beat, beating: busy || unshown };
    if (ticking) beats.wake('asleep');
    const look = !waiting ? Infinity : looked + LOOK_MS > now() ? looked + LOOK_MS : now() + LOOK_MS;
    const at = Math.min(look, (await asks.dueAt()) ?? Infinity);
    return busy || (Number.isFinite(at) ? { dueInMs: at - now() } : false);
  });
  return slept;
}
