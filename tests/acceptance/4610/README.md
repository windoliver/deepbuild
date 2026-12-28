# Acceptance tests for #4610: a lint that read nothing says so

Written blind at the base `5aee25592` from the issue, the design sections it links and the interface fixed before the
work: each of the thirteen scripts started as `node scripts/<name>.mjs --root <folder>` prints, at a folder missing what
it reads, one `BLOCKED <label>: <root> holds no <folder>` line (home folder as `~`) and an indented `Fix:` line on
stdout and exits 2; the lane's check is `node scripts/empty-root-lint.mjs [--root <checkout>]`, listed in the lint lane
of `scripts/lanes.mjs`. No implementation existed.

Run: `node --test tests/acceptance/4610/<file>.test.mjs`. Node only; nothing builds. Each test makes its own folders
under the system temporary folder and sets `HOME` to one of them, so a root under the home folder must print as `~/...`.

- `empty-root.test.mjs` (criteria 1 and 3): each of the six at an empty git folder prints exactly
  `BLOCKED <label>: ~/empty holds no <first folder>` with a Fix line and exits 2 (first folder: `packages/hub/src`,
  `crates`, `crates`, `crates/deep-app/src`, `scripts`, `crates/deep-app/src`); each of the seven prints one BLOCKED
  line with a Fix line and exits 2, with no stack-trace line and no path under a home folder. Each test names its script.
- `panels.test.mjs` (criterion 2): a git folder holding copies of `crates/deep-app/src` and
  `crates/deep-canvas-marks/looks`, and no `crates/deep-app/panels`, makes `color-literal-guard` print
  `BLOCKED color literal: ~/empty holds no crates/deep-app/panels` and exit 2.
- `lane.test.mjs` (criterion 4): a planted checkout whose `scripts/lanes.mjs` lint lane lists a lint printing PASS at an
  empty folder, one that throws there and one that says BLOCKED makes the check exit 1 with one FAIL line naming each
  of the first two; a planted lint-lane entry naming `--root` is started once at an empty folder with no other edit,
  and one naming no `--root` is not; at this checkout the lint lane lists the check and it exits 0 with its PASS line.
- `main-tree.test.mjs` (criterion 5): each of the thirteen at this checkout exits 0 with its PASS line; the three that
  gain a count (`bounded wait`, `color literal`, `selection`) say how many files or lines they read.
- `twins.json` maps criteria 1 and 2 to `<script>-passes-at-empty` twins, which turn the BLOCKED line into a PASS line
  and exit 2 into 0, so the script passes at a folder it never read; and criterion 3 to `<script>-read-throws` twins,
  which read the script's folder unguarded right after `root` is set, so the read throws as today. Each is one edit of
  the script's `const { root, ... } = lintRoot(...)` line, which every one of the thirteen holds once at the change's
  head `556e578e7` (redrafted blind from the base's `const root = ...` line; `twins/REDRAFT.txt` is the proof). Criteria 4 and 5 rest on
  their tests failing at the merge base (the check does not exist; three PASS lines hold no count).
- `lane.json`: alone, and both slow files named, for the reason it gives.

`BASE-FAILURE.txt` is the run at the base. `main-guard-lint` and `record-reader-guard` also fail criterion 5 at the
base on findings main holds (`scripts/adr-paths.mjs:77`; `hub.rs` and `words.rs` reading `numbers.read`).
