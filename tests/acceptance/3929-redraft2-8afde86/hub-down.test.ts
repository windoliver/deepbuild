import { describe, expect, it } from 'vitest';
import {
  decidesOnLinuxOnly, freezeHub, holdTableGpuLeaseExclusive, holdsFileLease, killHub, kitLeaseReply, pollUntil, startGpuKit, startHub,
  useShow, world, type Kit,
} from './helpers.ts';

const show = useShow();

async function fileLeaseTakenWithin(home: string, kit: Kit, ms: number): Promise<string | null> {
  const seen = await pollUntil(() => (holdsFileLease(home, kit.pid) ? 'held' : kit.exited() ? 'ended' : undefined), ms);
  if (seen === 'held') return `the kit (PID ${kit.pid}) took the file lease ~/.cache/deepbuild-gpu/lease`;
  if (seen === 'ended') {
    const lease = kitLeaseReply(kit);
    if (!lease) throw Error(`INCONCLUSIVE: the kit ended with no reply naming its lease: ${kit.stdout().slice(0, 800)}`);
    if (lease.gpu === true) return `the kit's reply says it held the GPU: ${JSON.stringify(lease)}`;
  }
  return null;
}

describe('#3929 AC2, decided on Linux (the Spark): a kit whose hub call fails or times out takes no file lease while another process holds the table\'s GPU lease', () => {
  it('a GPU kit started after the hub was SIGKILLed, while this test held the table\'s exclusive GPU lease, takes no file lease within 90 s', async () => {
    decidesOnLinuxOnly();
    const w = world();
    const hub = await startHub(w);
    await holdTableGpuLeaseExclusive(hub);
    await killHub(hub);
    const kit = startGpuKit(show(), w.home);
    const took = await fileLeaseTakenWithin(w.home, kit, 90_000);
    expect(took, 'no local file lease beside the hub table\'s exclusive GPU lease').toBeNull();
  }, 600_000);

  it('a GPU kit started while the hub was frozen (SIGSTOP), while this test held the table\'s exclusive GPU lease, takes no file lease within 120 s', async () => {
    decidesOnLinuxOnly();
    const w = world();
    const hub = await startHub(w);
    await holdTableGpuLeaseExclusive(hub);
    freezeHub(hub);
    const kit = startGpuKit(show(), w.home);
    const took = await fileLeaseTakenWithin(w.home, kit, 120_000);
    expect(took, 'no local file lease beside the hub table\'s exclusive GPU lease').toBeNull();
  }, 600_000);

  it('planted twin: a GPU kit in a HOME where no hub ever ran takes the file lease within 120 s', async () => {
    decidesOnLinuxOnly();
    const { home } = world();
    const kit = startGpuKit(show(), home);
    const took = await fileLeaseTakenWithin(home, kit, 120_000);
    expect(took, 'the kit takes the file lease when no hub ever ran').not.toBeNull();
  }, 600_000);
});
