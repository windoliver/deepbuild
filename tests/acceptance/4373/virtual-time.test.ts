import { createHash } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { journey, openWorld, runOptions, type World } from '../37/helpers.ts';
import { checkoutWithJourneys, journeyFile } from './helpers.ts';

let world: World;
beforeAll(async () => { world = await openWorld(); });
afterAll(async () => { await world?.close(); });

const RUNS = 3;

it('#4373.bfbde832 a journey run on virtual time records the same motion on every run: each step\'s animations, first frame and screenshot bytes, with the mid-motion frame neither the start nor the end', async () => {
  const { runJourney } = await journey();
  const dir = checkoutWithJourneys(['motion-virtual-time']);
  const recordings: unknown[] = [];
  let frames: Record<string, string> = {};
  for (let i = 0; i < RUNS; i++) {
    const run = await runJourney(runOptions(world, dir, journeyFile('motion-virtual-time'), { reducedMotion: 'no-preference' }));
    expect(run.outcome, `run ${i + 1} of the virtual-time motion journey passes: ${run.cause ?? ''} ${JSON.stringify(run.failures)}`).toBe('passed');
    const shots = await Promise.all(run.steps.map(async (s) => [s.id, createHash('sha256').update(await world.evidence.read(s.screenshot!)).digest('hex')] as const));
    frames = Object.fromEntries(shots);
    recordings.push(run.steps.map((s) => ({ id: s.id, animations: s.animations, firstFrame: s.firstFrame, screenshot: frames[s.id] })));
  }
  const reveal = (recordings[0] as { id: string; animations: unknown[] }[]).find((s) => s.id === 'reveal');
  expect(reveal?.animations.length, 'the reveal step recorded the card\'s animation').toBeGreaterThan(0);
  expect(new Set([frames.reveal, frames.midway, frames.settled]).size, 'the frames at the reveal, 150 ms into the motion and after it differ, so the middle one is caught mid-motion').toBe(3);
  for (let i = 1; i < RUNS; i++) expect(recordings[i], `run ${i + 1}'s motion recording against run 1's`).toEqual(recordings[0]);
}, 300_000);
