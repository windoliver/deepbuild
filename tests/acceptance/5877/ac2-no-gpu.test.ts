import { describe, expect, it } from 'vitest';
import { GAP_COURSE, ROOMY_MB, TIMEOUT, inconclusive, keep, logicBin, openStage, playsHere, prebuild, show, type Stage } from './stage.ts';
import { driveBin, type Obj } from '../184/helpers.ts';
import { pieceOf } from '../556/helpers.ts';

prebuild(() => { logicBin(); driveBin('debug'); });

async function playOnce(s: Stage, at: string, frames: number[]): Promise<{ reply: Obj; gpu: string[][] }> {
  const from = s.spawned.length;
  const reply = (await s.replicas['play']({ piece: pieceOf(at), seed: 5877, span: { steps: 120 }, values: [], frames })) as Obj;
  expect(reply['ok'], `the play answers ok: ${show(reply['error'] ?? reply, 600)}`).toBe(true);
  const spawned = s.spawned.slice(from);
  expect(spawned.length, 'one replica process played it').toBe(1);
  expect(spawned[0]!.gpu.length, 'its GPU clients were read at its ready line and its reply').toBeGreaterThanOrEqual(2);
  return { reply, gpu: spawned[0]!.gpu };
}

async function gpuLeaseEvents(s: Stage): Promise<Obj[]> {
  const events = (await s.record['read']({ after: 0 })) as Obj[];
  return events.filter((e) => String(e['kind']).startsWith('lease.') && e['data']?.['resource']?.['kind'] === 'gpu');
}

describe('#5877 criterion 2: a run that draws no frame needs no GPU', () => {
  it('a run with no frames asked opens no GPU device and holds no GPU lease, read from its process GPU clients and the lease record', async () => {
    const s = await openStage({ cores: 3, freeMb: ROOMY_MB });
    const at = keep({ course: GAP_COURSE });
    await playsHere(s, at);
    const before = (await gpuLeaseEvents(s)).length;
    const { gpu } = await playOnce(s, at, []);
    expect(gpu.flat(), 'the replica process held no GPU client while it played').toEqual([]);
    expect((await gpuLeaseEvents(s)).slice(before), 'the lease record holds no GPU lease for it').toEqual([]);
  }, TIMEOUT);

  it('a run with frames asked opens the GPU device as today', async () => {
    if (process.platform !== 'darwin') inconclusive('a replica draws frames on the reference Mac only at the base');
    const s = await openStage({ cores: 3, freeMb: ROOMY_MB });
    const at = keep({ course: GAP_COURSE });
    const { reply, gpu } = await playOnce(s, at, [30]);
    expect((reply['frames'] as unknown[] | undefined)?.length, 'the frame was drawn').toBe(1);
    expect(gpu.flat().length, 'the replica process held a GPU client while it drew').toBeGreaterThan(0);
  }, TIMEOUT);
});
