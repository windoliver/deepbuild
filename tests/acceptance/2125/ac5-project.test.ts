import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BAD_PACK, BOARD_VIEW, GOOD_PACK, projectWithAGoodAndAFailingPack } from './packages.ts';
import { AC, clock, loadedIds, openHost, openWorld, settled, timeOfDay, YOU } from './world.ts';

const T0 = timeOfDay('10:00:00');

describe(`${AC[5]} A project enter that fails counts nobody in, and what it loaded stops`, () => {
  it(`${AC[5]} a trusted project with one good pack and one that fails conformance: enterProject rejects, projectViews() is empty and loaded() holds neither pack`, async () => {
    const w = await openWorld(clock(T0));
    const h = await openHost(w);
    const project = projectWithAGoodAndAFailingPack();
    await w.trust.answer(YOU, project, true);

    const entered = await settled(h.enterProject(project));
    expect(entered, 'the enter rejects, naming the pack that failed').toMatch(new RegExp(`^rejected: .*${BAD_PACK}`));
    expect(h.projectViews(), 'what the app shows of the project nobody is in').toEqual([]);
    expect(await loadedIds(h), 'the packs still loaded').toEqual([]);
  }, 240_000);

  it(`${AC[5]} after a failed enter, one enter that succeeds and one leave leave nobody in the project`, async () => {
    const w = await openWorld(clock(T0));
    const h = await openHost(w);
    const project = projectWithAGoodAndAFailingPack();
    await w.trust.answer(YOU, project, true);
    const failed = await settled(h.enterProject(project));
    if (!failed.startsWith('rejected')) throw Error(`set-up: the enter with the failing pack rejects: ${failed}`);

    writeFileSync(join(project, '.deepbuild/packs.json'), JSON.stringify({ packs: ['packs/board'] }));
    const entered = await h.enterProject(project);
    expect(entered.views.map((v) => [v.name, v.extension]), 'the project\'s views once its packs all load').toEqual([[BOARD_VIEW, GOOD_PACK]]);
    await h.leaveProject(project);
    expect(h.projectViews(), 'what the app shows once the one who entered has left').toEqual([]);
    expect(await loadedIds(h), 'the packs still loaded once the one who entered has left').toEqual([]);
  }, 240_000);
});
