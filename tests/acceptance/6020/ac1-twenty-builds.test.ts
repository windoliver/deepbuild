import { expect, it } from 'vitest';
import { BARRELS, CRATES, TIMEOUT, agePastAnyAge, build, buildAll, claimWithReceipt, expectResolves, landOnMain, openWorld, packagesIn, sweptAway, task, type State } from './helpers.ts';

const PROJECT_OF = [CRATES, CRATES, CRATES, CRATES, CRATES, CRATES, CRATES, BARRELS, BARRELS, BARRELS, CRATES, CRATES, BARRELS, BARRELS, BARRELS, BARRELS, BARRELS, BARRELS, BARRELS, BARRELS];
const KEPT = [2, 3, 4, 6, 8, 9, 10];

it('#6020.ad2a7fd4 twenty builds of twenty project states, then a sweep past their age, keep only the packages of current unlanded attempts\' receipts and of each project\'s last passing build on main, each found by its receipt\'s hash', async () => {
  const world = await openWorld();
  const states: State[] = PROJECT_OF.map((project, n) => ({ project, n }));
  const built = await buildAll(world, states, 3);
  expect(new Set(built.map((b) => b.file)).size, 'twenty project states give twenty packages').toBe(20);
  expect(packagesIn(world), 'every package is kept before any is past its age').toEqual(built.map((b) => b.file).sort());

  const replacedThenCurrent = await task(world, 'Crates stack');
  await claimWithReceipt(world, replacedThenCurrent, 1, built[0]!);
  await claimWithReceipt(world, replacedThenCurrent, 1, built[1]!);
  await claimWithReceipt(world, replacedThenCurrent, 2, built[2]!);
  await claimWithReceipt(world, replacedThenCurrent, 2, built[3]!);
  const live = await task(world, 'Crates glow');
  await claimWithReceipt(world, live, 1, built[4]!);
  await claimWithReceipt(world, live, 1, built[10]!);
  const liveBarrels = await task(world, 'Barrels roll');
  await claimWithReceipt(world, liveBarrels, 1, built[9]!);
  const firstCrates = await task(world, 'Crates land first');
  await landOnMain(world, firstCrates, await claimWithReceipt(world, firstCrates, 1, built[5]!));
  const firstBarrels = await task(world, 'Barrels land first');
  await landOnMain(world, firstBarrels, await claimWithReceipt(world, firstBarrels, 1, built[7]!));
  const lastCrates = await task(world, 'Crates land last');
  await landOnMain(world, lastCrates, await claimWithReceipt(world, lastCrates, 1, built[6]!));
  const lastBarrels = await task(world, 'Barrels land last');
  await landOnMain(world, lastBarrels, await claimWithReceipt(world, lastBarrels, 1, built[8]!));

  const kept = built.filter((_, n) => KEPT.includes(n));
  const removed = built.filter((_, n) => !KEPT.includes(n));
  agePastAnyAge(world, kept.map((b) => b.file), 2);
  agePastAnyAge(world, removed.map((b) => b.file), 1);

  const sweeping = await build(world, { project: CRATES, n: 20 });
  await sweptAway(world, removed.map((b) => b.file), 'the sweep after the twenty-first build');

  expect(packagesIn(world), 'left: the five receipts of current unlanded attempts, each project\'s last passing build on main, and the build that started the sweep').toEqual([...kept.map((b) => b.file), sweeping.file].sort());
  for (const b of kept) expectResolves(world, b, `${b.state.project} state ${b.state.n}`);
  expectResolves(world, sweeping, 'the build that started the sweep');
}, TIMEOUT);
