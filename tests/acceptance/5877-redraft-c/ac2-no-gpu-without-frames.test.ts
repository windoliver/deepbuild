import { describe, expect, it } from 'vitest';
import { gpuClients, mazePlay, openStage, SEED, startDrive, TWENTY_AT_ONCE } from './helpers.ts';

describe('#5877 AC2 a run with no frames asked opens no GPU device and holds no GPU lease', () => {
  it('a replica\'s process that played with no frames asked holds no GPU client, and once it records a frame it does', async () => {
    const drive = await startDrive();
    const bare = await drive.call(await mazePlay(0, []));
    expect(bare['ok'], `the play with no frames answers ok: ${JSON.stringify(bare).slice(0, 600)}`).toBe(true);
    expect(gpuClients(drive.pid), `the replica's process ${drive.pid} opened no GPU device for a run that draws no frame`).toBe(0);
    const drawn = await drive.call(await mazePlay(1, [0]));
    expect(drawn['ok'], `the play with a frame answers ok: ${JSON.stringify(drawn).slice(0, 600)}`).toBe(true);
    expect((drawn['frames'] as unknown[]).length, 'the play recorded the frame it asked for').toBe(1);
    expect(gpuClients(drive.pid), `the replica's process ${drive.pid} holds a GPU client once it draws a frame`).toBeGreaterThan(0);
    drive.end();
  }, 1_800_000);

  it('the lease\'s record holds no GPU lease for a run that asked no frames', async () => {
    const stage = await openStage(TWENTY_AT_ONCE);
    const reply = await stage.play(0, { seed: SEED, span: { steps: 600 }, values: [], frames: [] });
    expect(reply['ok'], `the play with no frames answers ok: ${JSON.stringify(reply).slice(0, 600)}`).toBe(true);
    expect(stage.steps.filter((s) => s.kind === stage.replicaKind && s.what === 'granted').length, 'the run held a replica lease').toBe(1);
    expect(stage.steps.filter((s) => /gpu/i.test(s.kind)), 'no GPU lease was asked or granted for it').toEqual([]);
  }, 1_800_000);
});
