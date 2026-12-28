import { describe, expect, it } from 'vitest';
import { GAP_COURSE, PLENTY_MB, Replica, TIMEOUT, driveBin, gpuClients, headOf, inconclusive, leaseEvents, openSession, openStage, routeRun, show, type Obj } from './stage.ts';
import { keep } from '../1069/stage.ts';
import { pieceOf } from '../556/helpers.ts';

async function gpuLeasesTaken(frames: number[]): Promise<number> {
  const s = await openStage({ cores: 22, freeMb: PLENTY_MB });
  await openSession(s, 'a');
  const before = await headOf(s);
  const reply = (await s.replicasOf.get('a')!['play']({ ...routeRun(frames), piece: pieceOf(keep({ course: GAP_COURSE })) })) as Obj;
  expect(reply['ok'], `the play answers ok: ${show(reply, 600)}`).toBe(true);
  return (await leaseEvents(s, before)).filter((e) => e['kind'] === 'lease.acquired' && (e['data'] as Obj)?.['resource']?.['kind'] === 'gpu').length;
}

async function clientsAfter(frames: number[]): Promise<number | undefined> {
  const r = await Replica.start(driveBin('debug'));
  const reply = await r.call({ call: 'play', ...routeRun(frames), piece: pieceOf(keep({ course: GAP_COURSE })) });
  expect(reply['ok'], `the play answers ok: ${show(reply, 600)}`).toBe(true);
  return gpuClients(r.pid);
}

describe('a run that draws no frame holds no GPU', () => {
  it('a run with no frames asked holds no GPU lease in the lease record', async () => {
    expect(await gpuLeasesTaken([])).toBe(0);
  }, TIMEOUT);

  it('a run with frames asked holds the GPU lease as today', async () => {
    expect(await gpuLeasesTaken([60])).toBeGreaterThan(0);
  }, TIMEOUT);

  it('a run with no frames asked opens no GPU device among the process GPU clients', async () => {
    const drawing = await clientsAfter([60]);
    if (drawing === undefined) inconclusive(`this host (${process.platform}) gives no reading of a process's GPU clients`);
    if (drawing === 0) inconclusive('the reader saw no GPU client even for a run that draws frames, so a zero for a run that draws none proves nothing');
    expect(await clientsAfter([])).toBe(0);
  }, TIMEOUT);
});
