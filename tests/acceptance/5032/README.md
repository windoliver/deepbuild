# Acceptance tests for #5032: the throttle's waits placed in each PR's time

Written blind from issue #5032 (its Why, Change and five acceptance criteria), the design sections it links
(docs/parallel-proof.md section 6, docs/technical-design.md "How we know version 0 works" with Dogfooding), AGENTS.md
(Proof) and the base commit `1dd40ad06`, before any work on the issue existed. Also read: `scripts/throttle.mjs`
(`folder()`, `log()`, `acquire()`'s `granted`, `turn` and `timeout` entries), `scripts/issue-time.mjs` (#3534: what it
reads, its `--json` shape), `adapters/claude-code.facts.json` (where transcripts are), `tests/acceptance/3534/helpers.mjs`
(the scratch tree, stand-in `gh` and HOME of the test's own, whose approach these helpers follow, written fresh), and
`scripts/proof-runs.mjs` (tags, twins, failing at an assertion).

## Run

From the checkout:

```
node scripts/throttle.mjs test --wait 30 -- node --test 'tests/acceptance/5032/*.test.mjs'
```

Nothing reads or writes the machine's throttle table, transcripts or forge. Each fixture lives in its own temporary
folder, removed after its file: a HOME of its own, a stand-in `gh` first on PATH, and a copy of this checkout's `scripts/`
(and `adapters/`) so the copy runs the code under test.

## Tests

| Criterion | File | What runs | Expected |
|---|---|---|---|
| `#5032.e39505a7` | throttle.test.mjs | `node scripts/throttle.mjs build -- true` from `~/work/blue/docs/notes`, `~/work/blue` a git repository under the test's HOME holding the copied scripts, `DEEP_THROTTLE_TABLE` a folder under that HOME | the top-level build `granted` entry's `checkout` is `~/work/blue` |
| `#5032.8f90829e` | grant.test.mjs | `issue-time.mjs --since 2025-04-14 --until 2025-04-14 --json`; one session in `~/work/blue`, prompt and call at 12:00, result 12:10, PR merged 12:10; log: `~/work/blue` granted 12:07 `waited` 360000, `~/work/green` granted 12:10 `waited` 600000 | PR's causes `grant` 6, `job` 4 |
| `#5032.c2c97e9b` | grant.test.mjs | same, the call replaced by a background Bash job whose turn ends 12:00 and whose notice comes 12:10 | `grant` 6, `job` 4 |
| `#5032.b2c5154c` | grant.test.mjs | the first fixture with a `turn` entry from `~/work/blue` at 12:05, `waited` 180000, in place of its grant | `grant` 3, `job` 7 |
| `#5032.f111958f` | no-checkout.test.mjs | the first fixture's session, a log of two top-level `granted` and one `timeout` entry with `waited` and no `checkout` | `--json`: `grant` 0, `job` 10; text: `grant waits with no checkout: 3` |

## Twins

Each twin is its wrong lines in `twins/<name>/lines.json` against the change as main holds it (written by a blind redraft of the twins), making the feature wrong in the named way:

- `writes-no-checkout` (throttle.mjs): the base throttle, no `checkout`.
- `writes-real-home` (throttle.mjs): `checkout` is the repository's top folder with the home folder's real path.
- `credits-whole-span` (issue-time.mjs): `grant` is a cause but no wait is placed in a session; `grant` reads 0.
- `credits-every-checkout` (issue-time.mjs): every checkout's waits are credited to the session; `grant` reads 10.
- `counts-calls-only` (issue-time.mjs): waits are placed only in a call over a minute, never in a turn's end until a notice; the background variant reads `grant` 0.
- `reads-granted-only` (issue-time.mjs): `turn` entries are ignored; the turn variant reads `grant` 0.
- `credits-unnamed-waits` (issue-time.mjs): an entry with no `checkout` is credited to every session; the PR reads `grant` 6.

## What the issue leaves open, and how these tests read it

- "The home folder" for `~`: the test's own `HOME` (`os.homedir()`), not the password database's home that the throttle
  uses for the machine's table. Criterion 1 is on "a test's own table", and a checkout under the test's HOME is the only
  way to exercise the rule without the machine's real home.
- Which `granted` entry: a `build -- true` logs the admission's top-level `granted`, then a `turn`; the test reads the
  top-level build `granted` entry and asserts only its `checkout`.
- `<dir>` and `<other>` are `~/work/blue` and `~/work/green`, git repositories under the test's HOME; the throttle
  entries write them in their `~` form. Rows' `cwd` is `<dir>` itself.
- The first prompt is at 12:00, the same second the call (or the background job) starts, so the PR's minutes are 10.
- Criterion 5's `<n>`: the log holds only entries the Change names (`granted` top-level and `timeout`, each with
  `waited`), all in the span and all overlapping the session's job span, so 3 is the count under any reading of which
  entries count. The count is matched anywhere in the text output, not as a whole line.
- `grant` appears in each PR's `causes` in `--json`, 0 when nothing is credited.
