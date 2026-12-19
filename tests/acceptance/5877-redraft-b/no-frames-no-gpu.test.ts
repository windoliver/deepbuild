import { describe, expect, it } from 'vitest';
import { Replica, driveBin } from '../184/helpers.ts';
import { pieceOf } from '../556/helpers.ts';
import { GAP_COURSE, GAP_ROUTE, RATE, SEED, entriesOf } from '../1069/fixtures.ts';
import { keep } from '../1069/stage.ts';
import { gpuClients, inconclusive, machine, show, type Obj } from './stage.ts';

const routeRun = (frames: number[]): Obj => ({ piece: pieceOf(keep({ course: GAP_COURSE })), seed: SEED, span: { steps: 120 }, track: entriesOf(GAP_ROUTE, RATE, 'you'), values: [], frames });

const gpuLeasesOf = (events: Obj[]): Obj[] => events.filter((e) => e['kind'] === 'lease.acquired' && /gpu/i.test(String(e['data']?.['resource']?.['kind'])));

async function ownReplica(): Promise<Replica> {
  try {
    return await Replica.start(driveBin('debug'));
  } catch (e) {
    return inconclusive(`no replica starts on ${process.platform}: ${String((e as Error)?.message ?? e).slice(0, 400)}`);
  }
}

describe('a run that draws no frame needs no GPU', () => {
  it('a run with no frames asked opens no GPU device, read from the replica process\'s GPU clients', async () => {
    const replica = await ownReplica();
    const reply = await replica.call({ call: 'play', ...routeRun([]) });
    expect(reply['ok'], show(reply, 600)).toBe(true);
    expect(gpuClients(replica.pid)).toEqual([]);
  }, 1_800_000);

  it('a run with no frames holds no GPU lease in the lease record, and a run with frames holds the GPU lease as today', async () => {
    const m = await machine({ cores: 6, freeMb: 64_000 });
    const before = (await m.records()).length;
    const none = await m.replicas.play(routeRun([]));
    if ((none['error'] as Obj | undefined)?.['code'] === 'unavailable') inconclusive(`no replica plays on ${process.platform}: ${show(none['error'], 400)}`);
    expect(none['ok'], show(none, 600)).toBe(true);
    const afterNone = await m.records();
    expect(gpuLeasesOf(afterNone.slice(before)), show(afterNone.slice(before), 1200)).toEqual([]);
    const drawn = await m.replicas.play(routeRun([0, 60]));
    expect(drawn['ok'], show(drawn, 600)).toBe(true);
    const afterDrawn = (await m.records()).slice(afterNone.length);
    expect(gpuLeasesOf(afterDrawn).length, show(afterDrawn, 1200)).toBe(1);
  }, 1_800_000);
});
