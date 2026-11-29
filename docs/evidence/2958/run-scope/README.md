# #3086's affected run: which files are owed, and the 354 not run

Top coordinator's ruling of 2026-11-29 (asked by coord-test-runs, proposed by this PR's session): the run covers the files the PR's own code reaches and the lane tests that read the lane lists by name; the files that reach `scripts/lanes-lists.mjs` only through run mechanics are not run, a disclosed deviation the owner can overrule. If any file of `owed-lanes-read.txt` fails or reads INCONCLUSIVE for a lanes reason, the files of `not-run-lanes-mechanics.txt` become owed.

At head cd1d2191e (merge of main c1527ce75), every count from these commands:

```sh
node scripts/affected.mjs --list > all.txt
git diff --name-only origin/main...HEAD | grep -v '^scripts/lanes-lists.mjs$' > own-paths.txt
node scripts/affected.mjs --list $(cat own-paths.txt) > own.txt
files() { grep -v '^SKIP\|^NOTE\|^SETTLED\|cargo test' "$1" | sed 's/^[a-z]* [a-z]*: //' | tr ' ' '\n' | grep . | sort -u; }
files all.txt > all-files.txt; files own.txt > owed-own.txt
comm -13 owed-own.txt all-files.txt > lanes-only.txt
grep -lE 'redrafted|byHand|lanes-lists|lanes\.mjs' $(cat lanes-only.txt) | sort > owed-lanes-read.txt
comm -23 lanes-only.txt owed-lanes-read.txt > not-run-lanes-mechanics.txt
```

| Set | Files | Run |
| --- | --- | --- |
| `owed-own.txt`: reached by the PR's own paths (`own-paths.txt`, every changed path but `scripts/lanes-lists.mjs`) | 703 | yes |
| `owed-lanes-read.txt`: reached only through `scripts/lanes-lists.mjs`, and naming `redrafted`, `byHand`, `lanes-lists` or `lanes.mjs` | 143 | yes |
| `not-run-lanes-mechanics.txt`: reached only through `scripts/lanes-lists.mjs`, naming none of them | 354 | no |

`affected.mjs --list` printed no WIDE or INCONCLUSIVE line for either selection. Its cargo selection for the PR's own paths is deep-app, deep-gpu-layer, deep-groups-render, deep-marks-render, deep-panel-host, deep-replica, deep-show and deep-text-render; the whole change adds deep-logic and deep-scene3d-render, reached only through the lane lists, and they are not run on the same ground.

Why the cut: the lanes-lists.mjs edit is data, one `redrafted` entry and one `byHand` entry for `tests/acceptance/3481/hub-check.test.ts` (commit b6e692b21, owner-tagged), plus the merge keeping main's entries beside it. A test that reads those lists by name can see it; one that imports the lanes only to run its own files runs the same files as before.
