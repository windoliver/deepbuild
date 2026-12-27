# Acceptance tests for #6234: no suite hard-links `process.execPath`, and a lint names one that does

Written blind, from the issue, `docs/technical-design.md` and base commit `19e3a414dd344f856fe18bf5bce65da4a4b798b8`,
before any work existed. Never edit these; a dispute goes to this job's blind redraft (design: Dogfooding).

What this job read: issue #6234's body and its one criterion; in the design, Dogfooding and "Built to be hard to get
wrong"; `AGENTS.md`; at base, `tests/acceptance/1108/helpers.ts`, `scripts/lanes.mjs` (the lint lane's commands),
`scripts/twins-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/comment-ratchet.mjs`, and the suites
`tests/acceptance/3439` (its scratch repository for a lint) and `6110-did-it` for the format.

## Run

```sh
npm ci
node node_modules/vitest/vitest.mjs run --root tests/acceptance/6234
npx tsc --noEmit -p tests/acceptance/6234/tsconfig.json
```

Node 24. With `--root` here Vitest may write `tests/acceptance/6234/node_modules/.vite`; delete it before committing.
No hub, no GPU, no build and no timing. The second test runs every `node scripts/…` command of the lint lane in a
scratch git repository under the system temp folder, with a `cargo` stand-in first on `PATH` that exits 127, so no lint
starts cargo there; the real tree is only read.

## Criteria to tests

ID: the first 8 hex of SHA-256 of the criterion's text, trimmed.

| Tag | Test | What it requires | On the base |
|---|---|---|---|
| `#6234.7575e520` | `no suite in this checkout makes a hard link to process.execPath` | This suite's own reading of every JavaScript or TypeScript file git lists (tracked or new, not ignored) under `tests/`, in a `test/` or `tests/` folder, or named `*.test.*`: no line that isn't a comment calls `link` or `linkSync` (`fs.link`, `promises.link` included; `symlink`, `readlink` and `unlink` not) with `process.execPath`, or a name bound to it in the file, as its first argument | FAILS: `tests/acceptance/1108/helpers.ts:146` |
| `#6234.7575e520` | `a lint in the lint lane names a planted suite that hard-links process.execPath, …` | A scratch repository holds a copy of this checkout's `scripts/` (left out of git's listing), every suite file the first test reads, as the working tree has them, in one commit that `origin/main` points at, and then a second commit with two planted suites that differ only in the link: `tests/acceptance/99623401/helpers.ts` does `linkSync(process.execPath, node)` (the issue's line), `tests/acceptance/99623402/helpers.ts` does `symlinkSync(process.execPath, node)`. Of the lint lane's `node` commands, run there, at least one exits non-zero with an output line (not a `PASS`/`NOTE` line) naming the hard-linking file and none naming the symbolic one; and no such command prints a failing line that names a real suite and mentions `execPath`, a hard link or `linkSync` | FAILS: no lint names it (not run here; see `BASE-FAILURE.txt`) |

## Surfaces chosen

- **"No suite."** The test paths `scripts/lanes.mjs` gives (`tests/**`, `packages/**/test/**`, `*.test.ts`,
  `crates/*/tests/**`), read as JavaScript and TypeScript sources. A hard link made by a shell `ln` without `-s`, or a
  path reached through more than a name bound to `process.execPath`, is not read.
- **"A lint."** The lint lane, as `scripts/lanes.mjs` exports it in `checks`: every command run by `node`. Which
  script holds the rule and how its failure is worded are the implementer's; the test asks only that one fails and
  names the file. A rule kept outside the lint lane is not seen.
- **Reading the real tree.** The planted file sits among copies of every real suite, so a lint that reads a fixed
  list, or only its own fixtures, misses it, and a real suite that still hard-links `node` is named beside it.
  The plant arrives in a commit after `origin/main`, so a lint that reads only changed files sees it too. Planted
  files go only in the scratch copy, never in the real tree.
- **The symbolic twin.** The other suites make a symbolic link (the issue), so a lint that names any link to
  `process.execPath` would fail them; the twin holds the lint to hard links.

## Twins needed

No twin folder is here: the wrong programs are the merge base and lints that don't exist yet.

| Wrong program | Where the tests fail |
|---|---|
| the merge base | the first test, naming `tests/acceptance/1108/helpers.ts:146`; the second, "a lint in the lint lane fails and names …" |
| `1108`'s line kept, the lint added | the first test; the second, "names no suite of the real tree" |
| `1108` fixed, no lint | the second test's first assertion |
| a lint that reads only changed files, or a fixed list | the second test, if it reads only a list; a changed-files lint passes, as the criterion allows |
| a lint that names every link to `process.execPath` | the second test: it names the symbolic twin too, so it is not counted |

## Open questions

1. **Which folders are suites.** Read as the lanes' test paths. A suite file outside them is not read.
2. **"Names."** Read as the file's path on a failing output line. A line number is not required.
