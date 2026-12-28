import { describe, expect, it } from 'vitest';
import { alive, bound, deepShow, Home, holdGpuExclusive, kitOf, LeaseWatch, lockHolders, loadNow, none, show, signalGroup, startKit } from './helpers.ts';

const WATCHED_MS = 400_000;

async function kitWhenTheHubGoes(how: 'SIGKILL' | 'SIGSTOP'): Promise<string[]> {
  const bin = await deepShow();
  const h = new Home();
  await h.startHub();
  const a = await holdGpuExclusive(h);
  const watch = new LeaseWatch(h);
  const b = startKit(bin, h);
  const f: string[] = [];
  if (!(await b.said(/gpu/i, 120_000))) return [`the kit (PID ${b.pid}) never said it waits in the hub's queue behind process A's exclusive gpu lease; stderr: ${b.stderr().slice(-800)}`];
  if (watch.firstHeld(b.pid) !== undefined) f.push(`the kit (PID ${b.pid}) held the file lease while the hub still answered`);
  signalGroup(h.hubPid, how);
  const sighted = await Promise.race([watch.holds(b.pid, WATCHED_MS), b.done.then(() => false), bound(WATCHED_MS).then(() => false)]);
  const locks = lockHolders(h.leaseDir);
  const aStill = alive(a.pid);
  watch.stop();
  console.log(`#3929 hub ${how} (${loadNow()}): kit ${b.pid} sighted holding the file lease: ${sighted}; ended: ${b.finished()}; process A alive: ${aStill}`);
  if (!aStill) f.push(`process A (PID ${a.pid}), which holds the table's exclusive gpu lease, is gone`);
  if (sighted) f.push(`after the hub got ${how}, the kit (PID ${b.pid}) took the file lease ~/.cache/deepbuild-gpu/lease while process A held the table's exclusive gpu lease; sightings ${show(watch.seen.filter((s) => s.holders.length))}`);
  if (locks.includes(b.pid)) f.push(`after the hub got ${how}, the kit (PID ${b.pid}) holds a lock in ~/.cache/deepbuild-gpu while process A held the table's exclusive gpu lease`);
  if (b.finished()) {
    const kit = kitOf(await b.done, 'the kit');
    if (typeof kit === 'string') f.push(kit);
    else {
      if (kit.lease['gpu'] !== false) f.push(`after the hub got ${how}, the kit answered with a gpu lease while process A held the table's exclusive one: ${show(kit.lease)}`);
      if (kit.drew) f.push(`after the hub got ${how}, the kit drew on the GPU while process A held the table's exclusive gpu lease: ${show(kit.gpu)}`);
    }
  }
  return f;
}

describe('#3929 AC2 a kit whose hub stops answering takes no file lease beside the table\'s exclusive one', () => {
  it('a gpu kit waiting behind process A\'s exclusive table lease neither takes the file lease nor draws when the hub is SIGKILLed', async () => {
    none(await kitWhenTheHubGoes('SIGKILL'), 'a kit whose hub was killed');
  }, 1_800_000);

  it('a gpu kit waiting behind process A\'s exclusive table lease neither takes the file lease nor draws when the hub is SIGSTOPped and its calls time out', async () => {
    none(await kitWhenTheHubGoes('SIGSTOP'), 'a kit whose hub stopped answering');
  }, 1_800_000);

  it('planted twin: with no hub ever run in its HOME a gpu kit holds the file lease and says {"gpu":true,"from":"file"}', async () => {
    const bin = await deepShow();
    const h = new Home();
    const watch = new LeaseWatch(h);
    const k = startKit(bin, h);
    const kit = kitOf(await k.done, 'the kit with no hub');
    watch.stop();
    expect(typeof kit === 'string' ? kit : kit.lease, 'the kit with no hub says its lease was the file\'s').toMatchObject({ gpu: true, from: 'file' });
    expect(watch.firstHeld(k.pid), `the kit with no hub (PID ${k.pid}) was seen holding ~/.cache/deepbuild-gpu/lease; sightings ${show(watch.seen)}`).toBeDefined();
  }, 900_000);
});
