import { describe, expect, it } from 'vitest';
import { AC, LOGIC_ONLY, TIMEOUT, differenceText, episodeOf, firstDifference, macOnly, openPool, openYardHub, replicaCheckpoints, show, trainYard, type Difference, type Episode } from './helpers.ts';

const TRAIN_STEPS = 2_000;

async function copyAgainstReplica(plant?: string): Promise<{ episode: Episode; replica: { step: number; hash: string }[]; difference: Difference | null }> {
  macOnly();
  const pool = await openPool();
  const hub = await openYardHub(() => pool, ['train']);
  const trained = await trainYard(hub, TRAIN_STEPS, plant);
  const episode = episodeOf(trained.report);
  const replica = await replicaCheckpoints(pool, episode);
  const difference = firstDifference(episode.checkpoints, replica);
  console.log(JSON.stringify({ [AC[2]]: { plant: plant ?? null, seed: episode.seed, steps: episode.steps, checkpoints: episode.checkpoints.length, first_difference: difference } }));
  return { episode, replica, difference };
}

describe(`${AC[2]} a train copy steps the world as the replica plays it`, () => {
  it(`${AC[2]} the train job's episode 0, its world stepped by a train copy, hashes the same at each checkpoint as the replica's play of its track from its seed`, async () => {
    const { episode, replica, difference } = await copyAgainstReplica();
    expect(replica.length, `the replica's play of the episode's ${episode.steps} steps takes more than one checkpoint: ${show(replica)}`).toBeGreaterThan(1);
    expect(difference, difference ? differenceText(difference) : '').toBeNull();
  }, TIMEOUT);

  it(`${AC[2]} planted ${LOGIC_ONLY}: a train copy that steps the logic without the world hashes differently from the replica's play of its episode, naming the first step that differs`, async () => {
    const { difference } = await copyAgainstReplica(LOGIC_ONLY);
    expect(difference, 'the planted copy\'s checkpoints differ from the replica\'s at some step').not.toBeNull();
    expect(Number.isInteger(difference!.step) && difference!.step >= 0, differenceText(difference!)).toBe(true);
  }, TIMEOUT);
});
