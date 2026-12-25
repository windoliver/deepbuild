import { describe, expect, it } from 'vitest';
import { AC, GPU_KIND, PIECE, SEED, TIMEOUT, boundKind, gpuClients, leaseHolds, maze, openHub, runPlayer, show, startDrive } from './helpers.ts';

const run = (frames: number[]) => ({ seed: SEED, span: { steps: 7200 }, values: ['maze.pos'], frames });

describe(`${AC[2]} a run with no frames holds no GPU`, () => {
  it(`${AC[2]} a run with no frames holds no GPU lease in the lease record, and a run with frames holds one`, async () => {
    const hub = await openHub({ kinds: [boundKind(2), GPU_KIND], player: true });
    const input = { piece: PIECE, seed: SEED, runs: 1, span: 120 };
    const [none] = await runPlayer(hub, input, [{ piece: PIECE, run: run([]) }]);
    expect(none?.['ok'], `the run with no frames plays: ${show(none, 400)}`).toBe(true);
    expect((await leaseHolds(hub.record, 'gpu')).map((h) => `${h.holder} (${h.id})`).join('; '), 'the GPU leases the lease record holds after the run with no frames').toBe('');
    const [framed] = await runPlayer(hub, input, [{ piece: PIECE, run: run([0]) }]);
    expect(framed?.['ok'], `the run with frames plays: ${show(framed, 400)}`).toBe(true);
    const held = await leaseHolds(hub.record, 'gpu');
    expect(held.length, `the GPU leases the lease record holds after the run with frames: ${show(held)}`).toBe(1);
  }, TIMEOUT);

  it(`${AC[2]} a replica playing a run with no frames is no client of the GPU`, async () => {
    const drive = await startDrive();
    const { piece, assets } = await maze();
    const reply = await drive.call({ call: 'play', piece, assets, ...run([]) });
    expect(reply['ok'], `the run with no frames plays: ${show(reply, 400)}`).toBe(true);
    expect(await gpuClients(drive.pid), `the GPU devices the replica process ${drive.pid} holds open after its play`).toEqual([]);
    await drive.end();
  }, TIMEOUT);
});
