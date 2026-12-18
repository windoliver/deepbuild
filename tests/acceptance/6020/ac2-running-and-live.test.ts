import { expect, it } from 'vitest';
import { CRATES, TIMEOUT, agePastAnyAge, build, claimWithReceipt, expectResolves, holdOnceAPackageStands, openWorld, packagesIn, sweptAway, task, type Built, type Hold, type World } from './helpers.ts';

const SIDE_BY_SIDE_WITHIN = 400_000;

it('#6020.8ed5d4e2 the package a running build is writing and the package a live attempt\'s receipt names both outlive a sweep past their age', async () => {
  const world = await openWorld();
  const named = await build(world, { project: CRATES, n: 1 });
  const unnamed = await build(world, { project: CRATES, n: 2 });
  const live = await task(world, 'Crates glow');
  await claimWithReceipt(world, live, 1, named);
  agePastAnyAge(world, [named.file], 2);
  agePastAnyAge(world, [unnamed.file], 1);

  const hold = holdOnceAPackageStands(world);
  const running = build(world, { project: CRATES, n: 3 });
  void running.catch(() => undefined);
  try {
    await whileWriting(world, named, unnamed, hold, running);
  } finally {
    hold.release();
  }
  const finished = await running;
  expectResolves(world, finished, 'the build that was writing when the sweep ran');
}, TIMEOUT);

async function whileWriting(world: World, named: Built, unnamed: Built, hold: Hold, running: Promise<Built>): Promise<void> {
  const writing = await Promise.race([hold.found, running.then(() => null)]);
  expect(writing, 'reading: a build\'s package stands in ~/.deepbuild/builds while one of that build\'s supervised runs has yet to be seen ending; this build finished and none ever did').not.toBeNull();
  agePastAnyAge(world, writing!, 3);

  let bound: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, fail) => { bound = setTimeout(() => fail(Error(`a second build didn't finish within ${SIDE_BY_SIDE_WITHIN} ms while the first was still writing its package`)), SIDE_BY_SIDE_WITHIN); }); // deadline: builds that can't run side by side fail here instead of hanging
  const sweeping = await Promise.race([build(world, { project: CRATES, n: 4 }), late]).finally(() => clearTimeout(bound));
  await sweptAway(world, [unnamed.file], 'the sweep after a build that finished while another was writing');

  const left = packagesIn(world);
  expect(left, 'the package the live attempt\'s receipt names').toContain(named.file);
  for (const file of writing!) expect(left, `${file}, which the running build is writing`).toContain(file);
  expect(left).toContain(sweeping.file);
  expectResolves(world, named, 'the live attempt\'s receipt');
}
