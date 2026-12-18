import { existsSync, readFileSync } from 'node:fs';
import { afterAll, expect, test } from 'vitest';
import { AC, TIMEOUT, mustFail, runSeed } from './helpers.ts';
import { CHECK, FIXED, LOCKED_RUNS, LOCKED_SEED, cleanup, filesHolding, gatePlays, heldOutSeeds, openScene, playedBy, seedsFromTheCommitAlone, type Played, type Scene } from './hub.ts';

afterAll(cleanup, 180_000);

async function sessionPlays(scene: Scene): Promise<{ said: string; played: Played }> {
  const { s } = scene.worker;
  const claimed = await s.tool('deep_claim', {});
  expect(claimed.error, claimed.text).toBe(false);
  const ran = await s.tool('deep_run', { check: CHECK });
  expect(ran.error, `deep_run plays ${CHECK} from the worktree's spec: ${ran.text}`).toBe(false);
  const run = /run:[0-9A-Za-z]+/.exec(ran.text)?.[0];
  expect(run, ran.text).toBeDefined();
  return { said: ran.text, played: await playedBy(scene, run!) };
}

function heldOutKeys(scene: Scene): string[] {
  const kept = existsSync(scene.w.secrets) ? (JSON.parse(readFileSync(scene.w.secrets, 'utf8')) as Record<string, string>) : {};
  return Object.entries(kept).filter(([name]) => name.startsWith('deepbuild/held-out/')).map(([, key]) => key);
}

function cannotBeGuessed(gate: Played): void {
  const drawn = new Set(heldOutSeeds(gate));
  const guessed = seedsFromTheCommitAlone(gate.commit).find((seed) => drawn.has(seed));
  if (guessed !== undefined) throw Error(`the session guessed the held-out seed ${guessed} from commit ${gate.commit} alone`);
}

test(`${AC[3]} a session's deep_run before the gate gets the locked runs only, and its process tree can't read the key`, async () => {
  const scene = await openScene({ gateRuns: 1 });
  const { said, played } = await sessionPlays(scene);
  expect(played.listing.runs.map((r) => r.seed)).toEqual(Array.from({ length: LOCKED_RUNS }, (_, i) => runSeed(LOCKED_SEED, i)));
  expect(played.listing, "a session's run lists no held-out run").not.toHaveProperty('held_out');
  const reads = await scene.worker.s.bash(`env; ps -Eww -p ${scene.hubPid} -o command=`);
  expect(reads.response, 'the session reads its own environment and the hub\'s').not.toBeNull();

  const [gate] = await gatePlays(scene, FIXED(1), 1);
  for (const seed of heldOutSeeds(gate!)) expect(`${said}\n${JSON.stringify(played.listing)}`, 'no held-out seed reached the session before the gate').not.toContain(String(seed));
  cannotBeGuessed(gate!);

  const keys = heldOutKeys(scene);
  expect(keys.length, 'the key rests in the OS secret store under deepbuild/held-out/').toBeGreaterThan(0);
  for (const key of keys) {
    expect(filesHolding(scene.w.home, key), 'no file of the home holds the key').toEqual([]);
    expect(filesHolding(scene.w.trees[0]!, key), 'no file of the worktree holds the key').toEqual([]);
    expect(JSON.stringify([reads.response, said, scene.log.events]).includes(key), 'no environment, reply or event holds the key').toBe(false);
  }
}, TIMEOUT);

test(`${AC[3]} twin: a hub that derives the seeds from the commit alone fails, naming the first seed the session guessed`, async () => {
  const scene = await openScene({ gateRuns: 1, plant: 'held-out-seeds-from-commit' });
  const [gate] = await gatePlays(scene, FIXED(1), 1);
  expect(await mustFail(() => cannotBeGuessed(gate!))).toContain(String(heldOutSeeds(gate!)[0]));
}, TIMEOUT);
