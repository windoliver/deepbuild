import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  bound, decidesOnLinuxOnly, emptyFileAt, exitOf, filesFlockedIn, holdsFileLease, holdsKernelFlockOnLease, killGroup, pollUntil,
  startFlockCommandHolding, startGpuKit, tempDir, useShow, world, type Kit,
} from './helpers.ts';

const show = useShow();

async function holderKilledBeforeTwoWaitingKits(): Promise<{ home: string; waiters: [Kit, Kit] }> {
  const { home } = world();
  const from = Date.now();
  const holder = startGpuKit(show(), home);
  const held = await pollUntil(() => (holdsFileLease(home, holder.pid) ? true : undefined), 180_000);
  if (!held) throw Error(`INCONCLUSIVE: the first GPU kit (PID ${holder.pid}) took no file lease within 180 s, so no holder could be killed`);
  const reach = Date.now() - from;
  const waiters: [Kit, Kit] = [startGpuKit(show(), home), startGpuKit(show(), home)];
  await bound(reach + 2_000);
  for (const w of waiters) {
    if (w.exited()) throw Error(`INCONCLUSIVE: waiting kit ${w.pid} ended before the holder was killed: ${w.stdout().slice(0, 500)}`);
    if (holdsFileLease(home, w.pid)) throw Error(`INCONCLUSIVE: kit ${w.pid} holds the file lease beside the live holder ${holder.pid}, before any kill`);
  }
  await killGroup(holder.pid);
  await exitOf(holder.child);
  return { home, waiters };
}

describe('#3929 AC1, decided on Linux (the Spark): the file lease is a kernel flock, so two waiters after a killed holder never both hold it', () => {
  it('after the holding GPU kit is SIGKILLed, exactly one of two waiting kits holds a kernel flock on the lease within 30 s, and never both at once', async () => {
    decidesOnLinuxOnly();
    const { home, waiters } = await holderKilledBeforeTwoWaitingKits();
    let most = 0;
    const end = Date.now() + 30_000;
    while (Date.now() < end) {
      most = Math.max(most, waiters.filter((w) => holdsKernelFlockOnLease(home, w.pid)).length);
      await bound(20);
    }
    expect(most, `a waiting kit (PIDs ${waiters.map((w) => w.pid).join(', ')}) holds a FLOCK in /proc/locks on a file in ~/.cache/deepbuild-gpu within 30 s of the holder's kill`).toBeGreaterThan(0);
    expect(most, 'the two waiting kits never both hold a kernel flock on the lease').toBe(1);
  }, 600_000);

  it('planted twin: after the holding GPU kit is SIGKILLed, one of two waiting kits takes the file lease within 30 s, and the lock reader sees flock(1) holding its file', async () => {
    decidesOnLinuxOnly();
    const probe = emptyFileAt(join(tempDir(), 'probe', 'lock'));
    const flock = startFlockCommandHolding(probe);
    const seen = await pollUntil(() => (filesFlockedIn(join(probe, '..'), flock).length ? true : undefined), 10_000);
    expect(seen, 'the lock reader finds flock(1)\'s kernel flock on its file in /proc/locks').toBe(true);
    const { home, waiters } = await holderKilledBeforeTwoWaitingKits();
    const taken = await pollUntil(() => waiters.find((w) => holdsFileLease(home, w.pid)), 30_000);
    expect(taken?.pid, `one of the waiting kits (PIDs ${waiters.map((w) => w.pid).join(', ')}) takes the lease its killed holder left`).toBeDefined();
  }, 600_000);
});
