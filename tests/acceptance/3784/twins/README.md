# #3784's planted wrong programs

The merge base (`4d8a9eb04`) already holds the fix (`b770b00ba`), so it is no wrong program. Each twin below is kept as
its wrong lines (`lines.json`, scripts/twins-lint.mjs, the line form) and edits only `docs/spine.json`, never a file
under the test paths. All three are named for `#3784.e552c2d4` in `../twins.json`.

- `old-sha`: #315's landing merge (#706) named by its pre-rewrite SHA `dd0172924` again, in place of `f19998b37`, the
  issue's own example. Same tree and times, but not on main's first-parent line: test 1 fails at its `expect`, naming
  `dd0172924…` (and test 4 fails: #567's AC2 and AC3 fail on it).
- `other-merge`: #315's landing named by `1d58a6e30`, the merge just before `f19998b37` on main's first-parent line
  (#712), so it is on main but has another tree and other times than the `dd0172924` it replaces: test 2 fails at its
  `expect`.
- `days-moved`: `"days": 18.99` recorded as `19.99`: test 3 fails at its `expect` (and #567's AC3 fails on it).

How they were run: `/usr/bin/git clone --no-checkout` of the checkout (a local clone, so every branch of the source
came along as a remote-tracking ref, including the ones holding the pre-rewrite commits), `git checkout 4d8a9eb04`,
`node_modules` linked from the checkout, this suite copied in, each twin's `find` lines matched at exactly one place in
`docs/spine.json` and replaced by its `wrong` lines (as scripts/proof-runs.mjs, twinOverlay, does), then
`NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3784 --no-file-parallelism`, and
`docs/spine.json` restored by `git checkout` before the next twin. The clone was removed after. Results are in
`../BASE-FAILURE.txt`.
