import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTAINER_TIMEOUT, CRITERIA, MATRIX_COUNT, REPO, TIMEOUT, ask, blocked, decompose, decompositionsOf, differingCases, none, notADecomposition, onLane,
  onWasm32, prebuild, referenceMac, seededMatrices, show, type Decomposition,
} from '../2434/helpers.ts';
import { listedByTheLint, listedNamesOfTheOtherTests, rowTestRefusal } from './helpers.ts';

prebuild();

const ID = CRITERIA[1];
const DECOMPOSITION_TEST = 'tests/acceptance/2434-redraft-ac1/ac1-decomposition.test.ts';
const matrices = seededMatrices();
const call = decompose(matrices);

function decomposedOnThisMac(): Decomposition[] {
  referenceMac();
  const built = matrices.every((m) => m.length === 6 && m.every((x) => Number.isInteger(x) && Math.abs(x) < 2 ** 24) && m.slice(3).every((x) => x !== 0));
  expect([matrices.length, built], 'the cases are 1,000 symmetric matrices, each six 24-bit integers with every off-diagonal term set').toEqual([MATRIX_COUNT, true]);
  const here = decompositionsOf(ask([call], { where: 'this Mac' })[0], MATRIX_COUNT, 'this Mac');
  none(notADecomposition(matrices, here, 'this Mac'), 'each answer is a decomposition of its matrix: three moments on a frame of three unit axes at right angles that rebuild it');
  return here;
}

function carriedGlamx(): string | null {
  const config = readFileSync(join(REPO, '.cargo', 'config.toml'), 'utf8');
  const patches = (config.split(/^\[patch\.crates-io\]$/m)[1] ?? '').split(/^\[/m)[0]!;
  return /^glamx\s*=\s*\{[^}\n]*\bpath\s*=\s*"([^"]+)"/m.exec(patches)?.[1] ?? null;
}

function carriedPatchRows(): string[][] {
  const page = readFileSync(join(REPO, 'vendor', 'gpui-pre-apple', 'upstream', 'README.md'), 'utf8');
  const table = (page.split(/^## Carried patches$/m)[1] ?? '').split(/^## /m)[0]!;
  return table.split('\n').filter((l) => l.startsWith('|')).slice(2).map((l) => l.split('|').slice(1, -1).map((cell) => cell.trim()));
}

describe(`${ID} the decomposition of 1,000 seeded symmetric 3 × 3 matrices with off-diagonal terms returns the same bits on the reference Mac, on Linux x86_64 and in wasm32`, () => {
  it(`${ID} the 1,000 matrices built from 24-bit integers decompose in the wasm32 build to the bits this Mac returns for the three moments and the nine frame entries, a difference naming the first case`, () => {
    const here = decomposedOnThisMac();
    const there = decompositionsOf(onWasm32([call])[0], MATRIX_COUNT, 'wasm32');
    none(differingCases(matrices, here, there, 'on the Mac', 'in wasm32'), 'the Mac and wasm32 return the same bits for every case');
  }, TIMEOUT);

  it(`${ID} the 1,000 matrices built from 24-bit integers decompose on Linux x86_64 to the bits this Mac returns for the three moments and the nine frame entries, a difference naming the first case`, () => {
    const here = decomposedOnThisMac();
    const there = decompositionsOf(onLane('linux/amd64', [call])[0], MATRIX_COUNT, 'Linux x86_64');
    none(differingCases(matrices, here, there, 'on the Mac', 'on Linux x86_64'), 'the Mac and Linux x86_64 return the same bits for every case');
  }, CONTAINER_TIMEOUT);

  it(`${ID} the choice between a carried glamx patch and the backend's own decomposition is recorded with its reason, and a carried patch has a row naming this file's decomposition test, as the carried-patch lint lists it, and the upstream release that retires it`, ({ task }) => {
    const listed = listedByTheLint(REPO, DECOMPOSITION_TEST);
    const accepted = listedNamesOfTheOtherTests(task, listed, ID);
    if (accepted.length !== 2) blocked(`the list the carried-patch lint reads for ${DECOMPOSITION_TEST} (node node_modules/vitest/vitest.mjs list ${DECOMPOSITION_TEST} --json, from the checkout's root) holds ${accepted.length} of this file's two decomposition tests, so no row's Test can be judged here: ${show(listed)}`);
    const carried = carriedGlamx();
    const folder = join(REPO, 'docs', 'adr');
    const pages = readdirSync(folder).filter((name) => name.endsWith('.md')).filter((name) => /^Status:.*#2434\b/m.test(readFileSync(join(folder, name), 'utf8')));
    expect(pages.length, `one page of docs/adr/ records the choice, its Status line naming #2434: ${pages.join(', ')}`).toBe(1);
    const page = readFileSync(join(folder, pages[0]!), 'utf8');
    const chosen = carried ? 'carried patch' : 'pinned operations';
    expect(page.includes(chosen), `docs/adr/${pages[0]} says what the checkout does (glamx ${carried ? `is carried from ${carried}` : 'is not carried'}): the words "${chosen}"`).toBe(true);
    expect(/^## Why\n+\S/m.test(page), `docs/adr/${pages[0]} gives the reason under a "## Why" heading`).toBe(true);
    const rows = carriedPatchRows().filter((cells) => cells[1] === '#2434');
    if (!carried) {
      expect(rows.length, 'no glamx patch is carried, so the carried-patch list has no row for #2434').toBe(0);
      return;
    }
    expect(rows.length, 'the carried-patch list has one row for #2434, the glamx patch').toBe(1);
    const [, , files, cell, , removal] = rows[0]!;
    expect(files?.includes(`${carried}/`), `the row's Files name the carried crate under ${carried}/: ${files}`).toBe(true);
    const refusal = rowTestRefusal(cell, DECOMPOSITION_TEST, listed ?? [], accepted);
    expect(refusal, `the row's Test names one of this file's two decomposition tests, as the carried-patch lint lists it, yet ${refusal}: ${cell}; the lint and this test both take ${accepted.map((name) => `\`${DECOMPOSITION_TEST} › ${name}\``).join(' or ')}`).toBe('');
    expect(/glamx/.test(removal ?? '') && /release|\d+\.\d+/.test(removal ?? ''), `the row's Removal names the glamx release that retires the patch: ${removal}`).toBe(true);
  }, TIMEOUT);
});
