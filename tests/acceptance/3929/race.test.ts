import { describe, it } from 'vitest';
import { bound, deepShow, Home, kitOf, LeaseWatch, loadNow, none, show, signal, signalGroup, startKit, type Kit, type KitEnd } from './helpers.ts';

const REPETITIONS = 10;
const STILL_RUNNING: KitEnd = { code: null, signal: 'still running', at: Infinity, stdout: '', stderr: '' };
const endOf = (kit: Kit, ms: number): Promise<KitEnd> => Promise.race([kit.done, bound(ms).then(() => STILL_RUNNING)]);

async function twoWaitersAfterAKill(bin: string, round: number): Promise<string[]> {
  const f: string[] = [];
  const h = new Home();
  const watch = new LeaseWatch(h);
  const holder = startKit(bin, h);
  if (!(await watch.holds(holder.pid, 300_000))) return [`round ${round}: the holder kit (PID ${holder.pid}) never took the free lease; sightings ${show(watch.seen)}`];
  signal(holder.pid, 'SIGSTOP');
  const waiters = [startKit(bin, h), startKit(bin, h)];
  const free = new Home();
  const freeWatch = new LeaseWatch(free);
  const probe = startKit(bin, free);
  const probeHeld = await freeWatch.holds(probe.pid, 300_000);
  const probeEnd = await endOf(probe, 600_000);
  freeWatch.stop();
  const took = freeWatch.firstHeld(probe.pid);
  if (!probeHeld || took === undefined || probeEnd.at === Infinity) return [`round ${round}: INCONCLUSIVE: a kit on a free lease (PID ${probe.pid}) took ${took ?? 'no lease'} and ended ${probeEnd.at}`];
  const work = probeEnd.at - took;
  for (const w of waiters) if (w.finished() || watch.firstHeld(w.pid) !== undefined) f.push(`round ${round}: waiter ${w.pid} held or ended before the holder was killed`);
  signalGroup(holder.pid, 'SIGKILL');
  await holder.done;
  const ends = await Promise.all(waiters.map((w) => endOf(w, 900_000)));
  watch.stop();
  ends.forEach((e, i) => {
    const kit = kitOf(e, `round ${round} waiter ${waiters[i]!.pid}`);
    if (typeof kit === 'string') f.push(kit);
    else if (kit.lease['gpu'] !== true || kit.lease['from'] !== 'file') f.push(`round ${round}: waiter ${waiters[i]!.pid} never held the file lease after the holder was killed: ${show(kit.lease)}`);
  });
  const [first, second] = ends[0]!.at <= ends[1]!.at ? [0, 1] : [1, 0];
  const gap = ends[second]!.at - ends[first]!.at;
  console.log(`#3929 race round ${round} (${loadNow()}): a kit's work on the lease ${work} ms; waiters ended ${gap} ms apart`);
  if (work < 200) f.push(`round ${round}: INCONCLUSIVE: a kit's work on the lease took ${work} ms, too short to tell one holder from two`);
  else if (gap < work / 2) f.push(`round ${round}: both waiters held the file lease at once: they ended ${gap} ms apart, while a kit's work on the lease alone takes ${work} ms`);
  const overlap = watch.seen.find((s) => waiters.every((w) => s.locks.includes(w.pid)));
  if (overlap) f.push(`round ${round}: both waiters held a lock in ~/.cache/deepbuild-gpu at ${overlap.at}: ${show(overlap.locks)}`);
  return f;
}

describe('#3929 AC1 two waiters after a killed holder never both hold the file lease', () => {
  it(`two gpu kits waiting on a SIGKILLed holder's file lease never both hold it, over ${REPETITIONS} rounds, and each holds it in turn`, async () => {
    const bin = await deepShow();
    const f: string[] = [];
    for (let round = 1; round <= REPETITIONS; round++) f.push(...(await twoWaitersAfterAKill(bin, round)));
    none(f, 'two waiters after a killed holder');
  }, 7_200_000);
});
