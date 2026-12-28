# Acceptance tests for #4611: a path a decision record names is in the tree

Written blind at the base `a2053e605` from the issue, the design section and the interface fixed before the work
(`node scripts/adr-paths.mjs [--root <tree>]`, exit 0 PASS, 1 FAIL, 2 BLOCKED; `scripts/adr-path-examples.json`). No
implementation existed. Planted trees are small git repos made in a temporary folder, with tracked files and a
`docs/adr/*.md`; the lint runs on them through `--root`.

Run: `node --test tests/acceptance/4611/<file>.test.mjs`. Node only; nothing builds.

- `base.test.mjs` (criterion 1): the real tree exits 0 with `PASS adr-paths: read <n> paths in <m> records`, n at least
  1,378 (the issue's count) and m the number of `docs/adr/*.md`; a planted record holding ADR 0053's two old paths at
  lines 8 and 23, with the files tracked under `kinds/`, fails with a line for each naming the record, line, old path
  and the new tracked path.
- `planted.test.mjs` (criterion 2): an untracked path from the root fails naming the line; a short path two tracked
  files end in fails naming both; a short path one file ends in, and a root folder, pass.
- `lane.test.mjs` (criterion 3): the lint lane in `scripts/lanes.mjs` runs `scripts/adr-paths.mjs`; moving a script a
  record names fails naming the record and line. The planted lint is `twins/crates-only-lint/lines.json`, in the
  line form: one edit of `scripts/adr-paths.mjs` that reads only paths whose first part is `crates`. The proof lane
  lays it over the real script, and the moved-script test must then fail.
- `list.test.mjs` (criterion 4): a listed example passes unreported; an entry no record holds fails naming it; an entry
  with an empty reason fails naming it; `docs/adr` missing, or with no record, reads BLOCKED (exit 2), never PASS.
- `twins.json` maps criterion 3 to the planted lint.
- No `lane.json`: the tests only spawn node in their own temporary folders and read the checkout, so they run in the
  parallel block.
