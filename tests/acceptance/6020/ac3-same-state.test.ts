import { expect, it } from 'vitest';
import { BARRELS, TIMEOUT, agePastAnyAge, build, expectResolves, openWorld, packagesIn, sweptAway } from './helpers.ts';

it('#6020.9f15d360 two builds of one project state keep one file, and the sweep after the second, past the first\'s age, leaves the second\'s receipt resolvable', async () => {
  const world = await openWorld();
  const other = await build(world, { project: BARRELS, n: 1 });
  const first = await build(world, { project: BARRELS, n: 2 });
  agePastAnyAge(world, [first.file], 2);
  agePastAnyAge(world, [other.file], 1);

  const second = await build(world, { project: BARRELS, n: 2 });
  expect(second.receipt.package, 'one project state, one package').toEqual(first.receipt.package);
  await sweptAway(world, [other.file], 'the sweep after the second build');

  expect(packagesIn(world), 'one file for the one project state').toEqual([second.file]);
  expectResolves(world, second, 'the second build\'s receipt');
}, TIMEOUT);
