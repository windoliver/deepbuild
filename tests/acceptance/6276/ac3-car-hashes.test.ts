import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LOGIC_ONLY, YARD_AT, differenceText, episodeOf, firstDifference, macOnly, openPool, show, type Difference } from '../5923/helpers.ts';
import { PUSH_PLAY, REWARD, SEED, WORLD_ID, yardAssets, yardDocument } from '../5923/yard.ts';
import { AC, REPO, TIMEOUT, TOOL_FOLDER, none, outputOf, train, trainingFaults, withTyredCar } from './helpers.ts';

const STEPS = 2_000;
const BESIDE_THE_CRATE: [number, number] = [8, -15];

async function firstDifferenceBesideACar(plant?: string): Promise<Difference | null> {
  macOnly();
  const yard = yardDocument();
  const document = { ...yard, worlds: { [WORLD_ID]: withTyredCar(yard['worlds'][WORLD_ID], BESIDE_THE_CRATE) } };
  const answer = train(join(REPO, TOOL_FOLDER), { document, assets: yardAssets(), play: PUSH_PLAY, reward: REWARD, steps: STEPS, seed: SEED }, plant);
  none(trainingFaults(answer, STEPS), 'the yard with a car is trained on');
  const episode = episodeOf(outputOf(answer, 'report'));
  const pool = await openPool();
  const reply = await pool.play({ document, seed: episode.seed, piece_seed: 'own', track: episode.entries, span: { steps: episode.steps }, play: PUSH_PLAY, frames: [] }, YARD_AT);
  expect(reply['ok'], `the replica plays the episode's track from its seed: ${show(reply)}`).toBe(true);
  expect(reply['checkpoints']?.length, `the replica takes more than one checkpoint in ${episode.steps} steps`).toBeGreaterThan(1);
  return firstDifference(episode.checkpoints, reply['checkpoints']);
}

it(`${AC[3]} a train copy's episode in the yard with a car whose wheels hold tyres hashes as the replica's play of its track at every checkpoint`, async () => {
  const difference = await firstDifferenceBesideACar();
  expect(difference, difference ? differenceText(difference) : '').toBeNull();
}, TIMEOUT);

it(`${AC[3]} planted ${LOGIC_ONLY}: a train copy that leaves the car's world unstepped hashes differently from the replica at a step the test names`, async () => {
  const difference = await firstDifferenceBesideACar(LOGIC_ONLY);
  expect(Number.isInteger(difference?.step), 'a first step that differs').toBe(true);
}, TIMEOUT);
