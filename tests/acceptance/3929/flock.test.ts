import { describe, expect, it } from 'vitest';
import { deepShow, Home, kitOf, LeaseWatch, lockHolders, show, signal, signalGroup, startKit, type Kit } from './helpers.ts';

async function frozenHolder(bin: string, h: Home, watch: LeaseWatch): Promise<Kit> {
  const holder = startKit(bin, h);
  expect(await watch.holds(holder.pid, 300_000), `a gpu kit (PID ${holder.pid}) with no hub took the free lease ~/.cache/deepbuild-gpu/lease within 300 s; sightings ${show(watch.seen)}`).toBe(true);
  signal(holder.pid, 'SIGSTOP');
  expect(holder.finished(), 'the holder still runs when it is stopped holding the lease').toBe(false);
  return holder;
}

describe('#3929 AC1 the file lease is an OS-reaped lock', () => {
  it('a gpu kit holding the file lease holds an OS lock on a file in ~/.cache/deepbuild-gpu, and the kernel drops it when the kit is SIGKILLed', async () => {
    const bin = await deepShow();
    const h = new Home();
    const watch = new LeaseWatch(h);
    const holder = await frozenHolder(bin, h, watch);
    const pid = holder.pid;
    const held = lockHolders(h.leaseDir);
    signalGroup(pid, 'SIGKILL');
    await holder.done;
    const after = lockHolders(h.leaseDir);
    watch.stop();
    expect(held, `while the kit (PID ${pid}) holds the lease, /proc/locks shows a lock held by it on a file in ~/.cache/deepbuild-gpu; lock holders there: ${show(held)}`).toContain(pid);
    expect(after, `once the kit (PID ${pid}) is SIGKILLed, no lock of it is left there; lock holders: ${show(after)}`).not.toContain(pid);
  }, 900_000);

  it('planted twin: a gpu kit started after the holder was SIGKILLed takes the lease and says it was the file\'s', async () => {
    const bin = await deepShow();
    const h = new Home();
    const watch = new LeaseWatch(h);
    const holder = await frozenHolder(bin, h, watch);
    signalGroup(holder.pid, 'SIGKILL');
    await holder.done;
    const next = startKit(bin, h);
    const kit = kitOf(await next.done, 'the kit after the kill');
    watch.stop();
    expect(typeof kit === 'string' ? kit : kit.lease, 'the kit after the kill holds the file lease').toMatchObject({ gpu: true, from: 'file' });
    expect(watch.firstHeld(next.pid), `the kit after the kill (PID ${next.pid}) was seen holding the lease; sightings ${show(watch.seen)}`).toBeDefined();
  }, 900_000);
});
