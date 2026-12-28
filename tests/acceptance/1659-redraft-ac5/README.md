# Blind redraft for #1659, criterion 5

Criterion: "A cell stating n = 5 whose run file holds 4 timed repeats fails, naming the cell; n = 0 is INVALID, as
the numbers check already rules for one claim."

The dispute: the first draft's n = 0 cell also stated no spread, so a program that ignored n = 0 still read INVALID
for the missing spread. Here each case has exactly one fault. Every cell is a complete measured cell: printed
"9.90 s" (the repeats' median and mean), spread "9.80 s" to "10.00 s" (the repeats' minimum and maximum at printed
precision), one planned row and column, the header's build and one settings record. The n = 5 case differs from the
control only in the run file holding 4 repeats; the n = 0 case only in stating n = 0 over 5 real repeats. The
control states n = 5 over 5 repeats and passes with no findings.

The surface is `checkTable(table, run)` from `packages/checks-numbers/src/index.ts`, the answer to the issue's open
interface question, imported lazily so each test fails on its own at the base. The tests assert the verdict and that
a finding of that verdict names the row and the column, nothing about wording beyond that.

Written by a job that saw only the issue, the design and base commit 5a45d96cc. The implementing agent doesn't edit
these files (AGENTS.md, Proof).

How it runs: `npx vitest run --root tests/acceptance/1659-redraft-ac5`. There is no `lane.json`: a folder with one
joins the alone block, and the alone lint wants a binary, timing or shared-state reason, which this pure, synchronous
Node suite does not have, so it runs in the ordinary lane.
