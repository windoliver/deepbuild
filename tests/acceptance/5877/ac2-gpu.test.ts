import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, logicBin, machineFor, openStage, plainRun, prebuild, sampledPlay } from './stage.ts';

prebuild(() => { logicBin(); });

describe(`${AC[2]} a run that draws no frame takes no GPU`, () => {
  it(`${AC[2]} a run with no frames asked opens no GPU device and holds no GPU lease`, async () => {
    const s = await openStage(machineFor(4));
    const got = await sampledPlay(s, plainRun([]));
    expect(got.reply['ok'], `the run with no frames plays: ${JSON.stringify(got.reply['error'] ?? got.reply).slice(0, 600)}`).toBe(true);
    expect(Number(got.reply['steps']), 'the run with no frames plays its steps').toBe(600);
    expect(got.replicaLeases, 'the run holds a replica under the lease').toBeGreaterThanOrEqual(1);
    expect(got.gpuClients, 'the replica process opened no GPU device').toEqual([]);
    expect(got.gpuLeases, 'the lease record shows no GPU lease while it ran').toEqual([]);
  }, TIMEOUT);

  it(`${AC[2]} a run with frames holds the GPU lease as today`, async () => {
    if (process.platform !== 'darwin') throw Error(`INCONCLUSIVE: a run that records frames draws on the reference Mac's GPU; this host is ${process.platform}; this is not a pass`);
    const s = await openStage(machineFor(4));
    const got = await sampledPlay(s, plainRun([0, 300]));
    expect(got.reply['ok'], `the run with frames plays: ${JSON.stringify(got.reply['error'] ?? got.reply).slice(0, 600)}`).toBe(true);
    expect(got.gpuLeases.length, 'the run with frames holds a GPU lease while it runs').toBeGreaterThan(0);
  }, TIMEOUT);
});
