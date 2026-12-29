import { describe, expect, it } from 'vitest';
import {
  CRITERIA, GB, LeastRecentlyRead, MB, REMOVES_CURRENT, SPAN_FRAMES, TIMEOUT, ask, bakeCall, cacheCall, caught, currentSeekFailures,
  diskBytes, keysListed, none, removedKeys, rng, seekCall, session, show, useBins, useTemp, type JsonObject,
} from './helpers.ts';

const ID = CRITERIA[1];
const REVISIONS = 30;
const GOLDEN = 0;
const bins = useBins([undefined, REMOVES_CURRENT]);
const temp = useTemp();

type Step = { bake: number; bytes: number; names: string[] } | { seek: number; frame: number };

function planOf(seed: number, room: number, sizeOf: (next: () => number) => number): { steps: Step[]; model: LeastRecentlyRead } {
  const next = rng(seed);
  const planned = new LeastRecentlyRead(room);
  const steps: Step[] = [];
  for (let r = 0; r < REVISIONS; r += 1) {
    const names = r === GOLDEN ? ['golden', 'revision'] : ['revision'];
    const bytes = sizeOf(next);
    planned.write(r, bytes, names);
    steps.push({ bake: r, bytes, names });
    for (let k = next() % 4; k > 0; k -= 1) {
      const present = planned.present();
      const read = present[next() % present.length]!;
      planned.read(read);
      steps.push({ seek: read, frame: next() % (SPAN_FRAMES + 1) });
    }
    planned.read(r);
    steps.push({ seek: r, frame: next() % (SPAN_FRAMES + 1) });
  }
  return { steps, model: new LeastRecentlyRead(room) };
}

interface Checked { failures: string[]; currentFailures: string[]; frames: Map<string, string> }

async function runBudget(bin: string, store: string, budget: number, steps: Step[], model: LeastRecentlyRead, budgetBytesLimit: number): Promise<Checked> {
  const s = session(bin);
  const failures: string[] = [];
  const currentFailures: string[] = [];
  const keys = new Map<number, string>();
  const frames = new Map<string, string>();
  let current = -1;
  try {
    for (const step of steps) {
      if ('bake' in step) {
        const expected = model.write(step.bake, step.bytes, step.names);
        current = step.bake;
        const reply = await s.call(bakeCall(step.bake, store, { budget, pad_to: step.bytes, kept_while: step.names }));
        expect(reply['ok'], `the bake of revision ${step.bake} is kept: ${show(reply)}`).toBe(true);
        keys.set(step.bake, String(reply['key']));
        const removed = removedKeys(reply);
        const want = expected.removed.map((r) => keys.get(r) ?? `revision ${r}`);
        if (show(removed) !== show(want)) failures.push(`after revision ${step.bake}'s bake: removed ${show(removed)}, least recently read first is ${show(want)}`);
        const listed = keysListed(await s.call(cacheCall(store)));
        const kept = model.present().map((r) => keys.get(r) ?? `revision ${r}`).sort();
        if (show(listed) !== show(kept)) failures.push(`after revision ${step.bake}'s bake: the store keeps ${show(listed)}, the budget keeps ${show(kept)}`);
        for (const named of [GOLDEN, current]) if (!listed.includes(keys.get(named)!)) failures.push(`after revision ${step.bake}'s bake: the bake revision ${named} names (${keys.get(named)}) is gone`);
        const disk = diskBytes(store);
        if (disk > budgetBytesLimit) failures.push(`after revision ${step.bake}'s bake: the entries take ${disk} bytes on disk, over ${budgetBytesLimit}`);
      } else {
        model.read(step.seek);
        const reply = await s.call(seekCall(step.seek, store, step.frame));
        if (step.seek === current) currentFailures.push(...currentSeekFailures(reply, keys.get(step.seek) ?? `revision ${step.seek}`));
        frames.set(`${step.seek}@${step.frame}`, String(reply['pixel_hash']));
      }
    }
  } finally {
    s.stop();
  }
  return { failures, currentFailures, frames };
}

function framesWithNoBudget(bin: string, store: string, steps: Step[]): Map<string, string> {
  const seeks = steps.flatMap((s) => ('seek' in s ? [s] : []));
  const calls: JsonObject[] = [
    ...Array.from({ length: REVISIONS }, (_, r) => bakeCall(r, store)),
    ...seeks.map((s) => seekCall(s.seek, store, s.frame)),
  ];
  const replies = ask(bin, calls).slice(REVISIONS);
  const out = new Map<string, string>();
  replies.forEach((reply, i) => {
    const hash = reply['pixel_hash'];
    expect(typeof hash === 'string' && /^[0-9a-f]{64}$/.test(hash), `the no-budget seek answers a frame's pixel hash: ${show(reply)}`).toBe(true);
    out.set(`${seeks[i]!.seek}@${seeks[i]!.frame}`, String(hash));
  });
  return out;
}

describe(`${ID} with a 1 GB budget a physics lab's 30 revisions of 80 MB bakes keep at most 1 GB on disk, the current revision's and the golden's bakes stay, the others go least recently read first, and its frames match a run with no budget`, () => {
  it(`${ID} the lab's 30 bakes of 80 MB under a 1 GB budget remove least recently read first, keep the current and golden bakes and at most 1 GB on disk, and every seek's pixel hash is the no-budget run's`, async () => {
    const { steps, model } = planOf(579, GB, () => 80 * MB);
    const got = await runBudget(bins.bin(), temp(), GB, steps, model, GB);
    none(got.failures, 'the budget keeps the lab within 1 GB, removing least recently read first');
    none(got.currentFailures, 'every seek of the current revision reads its kept bake');
    const reference = framesWithNoBudget(bins.bin(), temp(), steps);
    const differ = [...got.frames].filter(([at, hash]) => reference.get(at) !== hash).map(([at, hash]) => `revision@frame ${at}: ${hash}, with no budget ${reference.get(at)}`);
    none(differ, 'the lab\'s frames under the budget match by pixel hash those of the run with no budget');
  }, TIMEOUT);

  it(`${ID} over seeded random read sequences and bake sizes, the order removed is least recently read first and the bytes kept stay within the budget`, async () => {
    for (const seed of [11, 12, 13]) {
      const room = 100 * MB;
      const { steps, model } = planOf(seed, room, (next) => (4 + (next() % 9)) * MB);
      const got = await runBudget(bins.bin(), temp(), room, steps, model, room);
      none(got.failures, `seed ${seed}: the removal order and the bytes kept`);
      none(got.currentFailures, `seed ${seed}: the current revision's bake stays`);
    }
  }, TIMEOUT);

  it(`${ID} a planted manifest that removes the bake the current revision names makes the next seek simulate again and fails, naming the key`, async () => {
    const { steps, model } = planOf(579, GB, () => 80 * MB);
    const got = await runBudget(bins.bin(REMOVES_CURRENT), temp(), GB, steps, model, GB);
    caught(got.currentFailures, 'the seek of the current revision under test-cache-removes-current');
    expect(got.currentFailures[0], 'the failure names the current revision\'s bake key').toMatch(/bake [0-9a-f]{16,} simulated again/);
  }, TIMEOUT);
});
