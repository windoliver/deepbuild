import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { CRITERIA, TEST_MS, blocked, expectNoProblems, logicAnswers, prebuild, showAnswers } from './helpers.ts';
import { PAST_ITEM, TRAP_FUEL, TRAP_STEPS, bakeCall, logicKitFixtures, outcomeOf, outcomeProblems, runsPastTrap, trapPiece, type Outcome } from './kit.ts';
import type { JsonObject } from './programs.ts';

prebuild();

const RECORDING = join(dirname(fileURLToPath(import.meta.url)), 'base.json');
interface Recording { commit: string; steps: number; fixtures: Record<string, { piece: JsonObject; outcome: Outcome }> }

it(`${CRITERIA.traps} on every fixture of the logic kit, a step that runs past a budget.fuel of 1,000,000 traps at the step and instruction it trapped at on the merge base, every step's hash as there`, () => {
  if (!existsSync(RECORDING)) blocked('tests/acceptance/3442/base.json, the merge base\'s recording (node tests/acceptance/3442/record.mjs at the merge base), is missing');
  const base = JSON.parse(readFileSync(RECORDING, 'utf8')) as Recording;
  const names = Object.keys(base.fixtures).sort();
  expect([names.length > 0, base.steps], 'the recording holds the logic kit\'s fixtures, each baked for the suite\'s steps').toEqual([true, TRAP_STEPS]);
  for (const name of names) {
    if (!runsPastTrap(base.fixtures[name]!.outcome)) blocked(`the recording of ${name} holds no fuel trap of ${PAST_ITEM} under a budget.fuel of ${TRAP_FUEL}`);
  }

  const [listing] = showAnswers([{ call: 'fixtures' }]);
  const kit = logicKitFixtures(listing);
  expect(kit.map((f) => f.name).sort(), 'the logic kit\'s fixtures are the ones the merge base recorded').toEqual(names);
  const problems: string[] = [];
  for (const f of kit) {
    if (JSON.stringify(trapPiece(f)) !== JSON.stringify(base.fixtures[f.name]!.piece)) problems.push(`${f.name}: the kit's fixture makes another piece than the one the merge base baked`);
  }
  const replies = logicAnswers(names.map((n) => bakeCall(base.fixtures[n]!.piece, base.steps)));
  names.forEach((n, i) => problems.push(...outcomeProblems(n, base.fixtures[n]!.outcome, outcomeOf(replies[i]))));
  expectNoProblems(problems, `every logic kit fixture under a budget.fuel of ${TRAP_FUEL}, against the merge base's bake (${base.commit.slice(0, 9)}, tests/acceptance/3442/base.json)`);
}, TEST_MS);
