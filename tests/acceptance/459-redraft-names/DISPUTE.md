# Dispute: the first draft names the shipped fixtures without a profile

This file belongs to the work, not the blind job. The redraft job wrote the other files of this folder and never saw this one.

## The disputed tests

The disputed tests are five files of `tests/acceptance/459-fixtures/`: `formulas.test.ts` (AC4, `#459.0b42435a`), `twins.test.ts` (AC5, `#459.fe53bb18`), `reference.test.ts` (AC7, `#459.c07210fc`), `lights.test.ts` (AC13, AC14 and AC15: `#459.d3e9d2f0`, `#459.39a66bf6`, `#459.0d5d1595`) and `qualification.test.ts` (AC16, `#459.3ee74a7a`).

They read the shipped fixtures as `parity/oracle/<slug>` and `parity/formula/<name>`, the names the first draft's brief gave them.

## Why no program can pass both them and #458's suite

#458's acceptance test `tests/acceptance/458/suite/twins.test.ts` ("AC1 … every shipped fixture …") requires every fixture `scripts/parity-suite.json` lists to match `^parity\/[^/]+\/[^/]+\.[a-z0-9_]+$`: `parity/<category>/<name>.<profile>`. A name without a profile fails it; a name with one fails the five files above, which look the shipped fixtures up by the bare name.

The work ships the names #458 requires: `parity/oracle/<slug>.scene` and `parity/formula/<name>.formula`. With those, #458's suite passes, and the five files stop at their first lookup of a shipped fixture.

The rest of the first draft stands: `tests/acceptance/459-fixtures/scan.test.ts` (AC2) names no fixture, and Part A (`tests/acceptance/459/`) builds its own worlds.

## The redraft

One blind job redrafted AC4, AC5, AC7, AC13, AC14, AC15 and AC16 from the issue, the design and the base (main at 3d03a6d8da), never the work, the diff or this dispute. Its brief gave the names with their profiles. Its folder is this one, `tests/acceptance/459-redraft-names/`.
