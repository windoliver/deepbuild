# Acceptance tests for #6563: the proof prints each line once it is settled, and a stopped proof keeps its lines

Drafted blind from issue #6563, AGENTS.md, the two design sections the issue links and the base commit `973796ce04`,
which has no implementation of the issue.

## Surface

`node scripts/proof.mjs before trace` on a fixture repository in temporary copies, under a HOME of its own, with its
output written to a file. The fixture is an npm workspace of one package, `a`, whose build logs which program it builds
(the merge base, the change or a wrong program) and the proof's output as it stands when that build starts. So a line
is "printed before a wrong program's build starts" when it is in that snapshot; no time is read.

Three proofs run on identical fixtures: this checkout's lane, finished; the merge base's lane (its `scripts/` from
`git merge-base HEAD origin/main`), finished; this checkout's lane, stopped with SIGTERM to its process group once the
second wrong program's build has started (that build waits until the stop).

The fixture's tests: one that fails on the change; one that fails on the merge base at its assertion; one with two wrong
programs that fails on the first; one that fails only on the second; one whose second wrong program does not apply;
a parent whose two subtests fail on the first and on the second wrong program.

## Criteria

| ID | Expected | Wrong program |
|---|---|---|
| `#6563.737ef2e9` | the FAIL line and its Fix line of the test failing on the change, as the merge base's lane words it, are in the output when the first wrong program's build starts | the merge base (prints at the end) |
| `#6563.96c89924` | the merge-base-proven PASS is out before the first wrong program's build; the PASS of the test failing on the first wrong program is out before the second's build | the merge base |
| `#6563.68682a5e` | no PASS for the test whose wrong program does not apply; the parent's PASS is not out when the second wrong program's build starts, and is printed at the end | twin `prints-pass-after-each-wrong-program` |
| `#6563.97b1ed57` | the state lines (with Fix lines) equal the merge base lane's as sets, none twice, same exit | twin `prints-each-pass-twice` |
| `#6563.6696fd5d` | the stopped proof holds the merge base lane's lines of the four tests settled before the second build, no trace line, a non-zero exit | the merge base (leaves no line); twin `prints-trace-pass-when-stopped` |

The twins edit `scripts/proof-runs.mjs` or `scripts/proof.mjs` at one line of the base commit; one whose line the change
rewrites reads `BLOCKED` and needs a blind redraft.

## Running it

`node --test tests/acceptance/6563/early-lines.test.mjs` with the repository's packages installed, Node 24, macOS or
Linux, no network, GPU, hub or cargo. `lane.json` runs it alone: its three proofs install and build with npm.

## Not proven here

- The mutation lane's ordering, and a test no wrong program proved while the mutation lane runs.
- A proof in a bay pair, and a proof cut at its own time bound rather than stopped from outside.
- Seconds, which the issue makes a reading.
