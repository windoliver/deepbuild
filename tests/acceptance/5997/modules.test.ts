import { describe, it } from 'vitest';
import { FULL, TIMEOUT, failsNaming, none, useShow, useTemp } from '../172/helpers.ts';
import { logicBin, prebuild } from '../923/helpers.ts';
import {
  AC, FULL_SET, GAME3D, closedUnder, moduleFailures, modulesUsed, ovalDoc, readRecordText, readSets, recordWith, setNamed, walker, walkerFailures,
} from './helpers.ts';

prebuild(() => { logicBin(); });
const shows = useShow([FULL]);
const temp = useTemp();

describe(`${AC[2]} game3d holds what its two fixtures use and need, and no more`, () => {
  it(`${AC[2]} ${GAME3D}'s modules are the union of the modules the check finds in the oval and the walker, closed under what each needs; a set with one more module neither uses or needs fails, naming it`, () => {
    const sets = readSets();
    const game3d = setNamed(sets, GAME3D);
    const evidence = temp();
    const w = walker(evidence);
    none(walkerFailures(w), 'the walker is a character body walking a terrain plate under a sky, with logic, a sound, a text overlay and its own textures');
    const oval = modulesUsed(shows(FULL), evidence, ovalDoc(evidence), 'the oval');
    const walked = modulesUsed(shows(FULL), evidence, w.document, 'the walker');
    const needs = { ...oval.needs, ...walked.needs };
    const wanted = closedUnder([...oval.modules, ...walked.modules], needs);
    none(moduleFailures(game3d, wanted), `${GAME3D}'s modules against the fixtures' ${wanted.join(', ')}`);

    const extra = setNamed(sets, FULL_SET).modules.find((m) => !wanted.includes(m))!;
    const planted = recordWith(readRecordText(), (s) => { (s[GAME3D]!['modules'] as string[]).push(extra); });
    failsNaming(moduleFailures(setNamed(planted, GAME3D), wanted), extra, `a ${GAME3D} that adds ${extra}`);
  }, TIMEOUT);
});
