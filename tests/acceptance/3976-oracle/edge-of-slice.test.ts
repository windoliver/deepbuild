/*
 * SPDX-License-Identifier: Apache-2.0 WITH LLVM-exception
 * Copyright (c) the Wasmtime project authors
 * Ported from wasmtime tests/misc_testsuite/simd/edge-of-memory.wast at commit 3c8a3e79aa3188a1a12b3aebbaa097abccceac92
 */
import { describe, expect, it } from 'vitest';
import { expectNoProblems, logicDebug, prebuild, type Baked } from '../212/helpers.ts';
import { ITEM, bakesOf, sameTrapProblems, titlePrefix, trapProblems, webBakesOf } from '../3976/helpers.ts';
import { EDGE, LATER_LOWER_WRITE, OUT3_END, SOURCES as SUITE_SOURCES, blockAtStepInNode, programOf } from '../3976/programs.ts';
import { HERE, SOURCES, WIDTHS, WIDTH_NAMES, edgeOfSliceName } from './programs.ts';

prebuild(logicDebug);
const ID = titlePrefix(1);
const TEST_LIMIT_MS = 20 * 60_000;
const NAMES = WIDTH_NAMES.map(edgeOfSliceName);
const program = (name: string): ReturnType<typeof programOf> => programOf(name, { ...SUITE_SOURCES, ...SOURCES }, HERE);
const EXPECTED = { step: EDGE.strayStep, block: EDGE.block, offset: OUT3_END };

let web: Promise<Baked[]> | undefined;
const inChrome = async (): Promise<Baked[]> => (web ??= webBakesOf(NAMES.map(program)));

describe(`${ID} upstream's edge-of-memory rule on block 3's slice: an access of n bytes ending at out[3]'s last byte runs, and one starting a byte later traps block_write at out[4]'s first byte`, () => {
  it(`${ID} each width's block 3 writes n bytes ending at byte ${OUT3_END - 1} at step ${EDGE.edgeStep}, changing nothing outside its slice, and n bytes ending at ${OUT3_END} at step ${EDGE.strayStep}, read in Node's own engine`, () => {
    for (const name of NAMES) {
      expect(blockAtStepInNode(program(name), EDGE.edgeStep, EDGE.block).changedOutsideOwn, `INVALID unless ${name}'s in-bounds write stays in block 3's slice`).toEqual([]);
      const stray = blockAtStepInNode(program(name), EDGE.strayStep, EDGE.block).changedOutsideOwn;
      expect([stray.includes(OUT3_END), stray[0]], `INVALID unless ${name}'s write a byte later changes byte ${OUT3_END} and then ${LATER_LOWER_WRITE}: ${stray.slice(0, 8).join(', ')}`).toEqual([true, LATER_LOWER_WRITE]);
    }
  }, TEST_LIMIT_MS);

  for (const [width, name] of WIDTH_NAMES.map((w, i) => [w, NAMES[i]!] as const)) {
    it(`${ID} ${width} of ${WIDTHS[width]} bytes: at ${OUT3_END - WIDTHS[width]} it runs at step ${EDGE.edgeStep}, and at ${OUT3_END - WIDTHS[width] + 1} it traps block_write naming block 3 and offset ${OUT3_END}, on worker_buffers on 4 threads, one_instance and headless Chrome`, async () => {
      const native = bakesOf(program(name), [{ verdict: 'worker_buffers', threads: 4 }, { verdict: 'one_instance', threads: 1 }]);
      const runs = [...native, (await inChrome())[NAMES.indexOf(name)]!];
      expectNoProblems([...runs.flatMap((run) => trapProblems(run, EXPECTED)), ...sameTrapProblems(runs)], `${ITEM}: ${width} at the edge of block 3's slice`);
    }, TEST_LIMIT_MS);
  }
});
