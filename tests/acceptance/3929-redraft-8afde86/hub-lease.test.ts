import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bound, deepShow, endOf, holdExclusiveGpuLease, LeaseFileWatch, leaseFileIn, signalGroup, startHub, startKit, stopKit, tempDir, tookTheFile, type Hub } from './helpers.ts';

function homeIn(dir: string): string {
  const home = join(dir, 'h');
  mkdirSync(home, { recursive: true });
  return home;
}

async function kitBesideHeldTableLease(after: (hub: Hub) => Promise<void>, windowMs: number): Promise<string | null> {
  const bin = await deepShow();
  const home = homeIn(tempDir());
  const hub = await startHub(home);
  const { conn, reply } = await holdExclusiveGpuLease(hub);
  expect(reply?.['status'], `the hub grants this test's exclusive GPU lease: ${JSON.stringify(reply)}`).toBe('granted');
  await after(hub);
  const watch = new LeaseFileWatch(leaseFileIn(home));
  const kit = startKit(bin, home);
  const end = await endOf(kit, windowMs);
  watch.stop();
  stopKit(kit);
  signalGroup(hub.group, 'SIGCONT');
  signalGroup(hub.group, 'SIGKILL');
  conn.close();
  return tookTheFile(end?.lease) || watch.named(kit.group)
    ? `the kit (PID ${kit.group}) took the lease file while the table's exclusive GPU lease was held: reply lease ${JSON.stringify(end?.lease)}, the file held ${JSON.stringify(watch.seen.map((s) => s.pid))}`
    : null;
}

describe('#3929 AC2 a kit whose hub call fails or times out takes no file lease beside the table\'s held GPU lease', () => {
  it('planted twin: in a home where no hub ever ran, a kit takes the lease file and says its lease was the file', async () => {
    const bin = await deepShow();
    const kit = startKit(bin, homeIn(tempDir()));
    const end = await endOf(kit, 300_000);
    stopKit(kit);
    expect(end?.lease, `the kit's reply lease; stdout ${end?.stdout.slice(0, 600)}; stderr ${end?.stderr.slice(-800)}`).toEqual({ gpu: true, from: 'file' });
  }, 600_000);

  it('a kit whose hub call fails, the hub killed while another process holds its exclusive GPU lease, does not take the lease file', async () => {
    const took = await kitBesideHeldTableLease(async (hub) => {
      signalGroup(hub.group, 'SIGKILL');
      await Promise.race([hub.exited, bound(30_000)]);
    }, 90_000);
    expect(took, 'no file lease beside the held table lease when the hub call fails').toBeNull();
  }, 900_000);

  it('a kit whose hub call times out, the hub stopped while another process holds its exclusive GPU lease, does not take the lease file', async () => {
    const took = await kitBesideHeldTableLease(async (hub) => { signalGroup(hub.group, 'SIGSTOP'); }, 150_000);
    expect(took, 'no file lease beside the held table lease when the hub call times out').toBeNull();
  }, 900_000);
});
