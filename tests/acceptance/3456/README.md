# Acceptance tests for #3456: what happens to a comment that says what a name means

Drafted blind from issue #3456, the maintainer's ruling on it (2026-12-16: "B: they go", so such a comment goes and the name, the type and a test carry the meaning), `docs/technical-design.md` (Dogfooding, Built to be hard to get wrong), `docs/adr/0001-code-carries-no-comments.md`, `AGENTS.md`, `scripts/lanes.mjs` (lane `lint`), `scripts/comment-ratchet.mjs`, `.claude/skills/comment-pass/SKILL.md`, the suites `tests/acceptance/3454/` and `3455/` for form, and the base commit `2d0c875754`. The implementing agent doesn't edit them; a dispute goes to a blind redraft by this job. The suite's own source files hold no comment; the doc comments written into scratch fixture files are string data.

Run with Node 22 or later, after `npm ci` (the ratchet loads the `typescript` package):

```
node --test 'tests/acceptance/3456/*.test.mjs'
```

No cargo is needed: the Rust fixture is only read. Nothing waits on a timer and no spawn has a timeout, so there is no `lane.json`.

## Surfaces

- The lint lane's comment-ratchet command, `[process.execPath, 'scripts/comment-ratchet.mjs']`, found in `scripts/lanes.mjs`'s exported `checks` (lane `lint`) and run as a process with cwd at a scratch git repository.
- `docs/adr/0001-code-carries-no-comments.md` and `.claude/skills/comment-pass/SKILL.md`, read from this checkout.

## Scratch repositories

As in #3455's suite: each lives under the realpathed system temp folder and is removed in `t.after`. It holds a copy of every flat file in this checkout's `scripts/` and a `node_modules` symlink to this checkout's, both hidden by `.git/info/exclude`, and one listed file, `packages/fixture/src/note.ts`, with one comment line and a ceiling of 1 in a force-added `scripts/comment-ceilings.json`. `origin/main` points at that base commit. Git runs with a fixture identity, no signing and no hooks.

## Readings where the issue leaves a choice

1. **The planted file.** A file new since the merge base, untracked, so it has no ceiling. Two of them, one test each: `packages/fixture/src/slot.ts`, an interface `Slot` whose field `mb: number` carries the one-line doc comment `/** Its expected peak, in MB: ... */`, and `crates/fixture/src/slot.rs`, a struct `Slot` whose field `pub mb: u32` carries `/// Its expected peak, in MB: ...`. The issue's own example, in the two languages where doc comments are most of the count.
2. **"Fails if they go".** The ruling is that they go, so the lane fails each planted file: exit 1 and a line starting `FAIL ` holding its path. The same file with no comment passes (exit 0, a `PASS ` line, no `FAIL`, `INVALID`, `BLOCKED` or `INCONCLUSIVE` line), before and after, so the failure is the comment's.
3. **The other choice, as a twin.** The base ratchet already fails the planted file, since a new file starts at zero, so the criterion-2 tests pass on the base. The twin `doc-comments-stay` implements "they stay": `scripts/comment-ratchet.mjs` leaves a doc comment (`///`, `//!`, `/**`) uncounted. On it both tests fail at the FAIL assertion. It is kept in the line form the design asks for (`twins/doc-comments-stay/lines.json`, one edit of the line that collects the uncounted comments), not as a whole copied file, so `node scripts/twins-lint.mjs --listed` passes. If the change rewrites that line, the twin's `find` no longer matches and the proof reports it stale; a redraft then re-aims it.
4. **"States under Decisions".** A heading `Decision` or `Decisions` at any level in the ADR; its section runs to the next heading of the same or a higher level. Split into blocks (paragraphs, bullets, table rows), some block must speak of a comment that says what a name means (`/name means|names? mean|what (a|its|the) name (means|stands for|holds)|meaning of (a|its|the) name/i`), say it goes (`go`, `goes`, `gone`, `delete…`, `remove…`, `drop…`, `taken out`), not say it stays (`stays`, `leave it`, `keep it`, `for now`, `until #3456`), and name each of the name, the type and a test. That the Decisions entry gives a reason is in the issue's scope but not its criterion, so it is left to review.
5. **"Has no Open section".** No heading named `Open` at any level. And no row of the ADR's table, "Where a comment's content goes", may still keep such a comment: a row naming it must say it goes and not that it stays.
6. **"The pass's written steps give the ruling's answer for the three examples".** In `SKILL.md`: no line leaves such a comment where it is (the name-means pattern with a stays word, or `until #3456`); its sort table has a row on it, and every such row says it goes; and each example appears by its backticked symbol, `` `mb ``, `` `needed `` and `` `blanked ``, in a block (with the line before it when that ends with `:`, as a list's lead-in) that says it goes, doesn't say it stays, and names what carries the meaning: the name (or a rename), the type, or a test.

## Criteria and tests

| Tag | Criterion | Tests (file: name starts) |
|---|---|---|
| `#3456.8da3b67b` | `docs/adr/0001` states under Decisions what happens to such a comment, and has no Open section | docs: *#3456.8da3b67b docs/adr/0001 states under Decisions …* |
| `#3456.0be35b6e` | The lint lane fails a planted file whose one comment is a doc comment giving a field's unit (they go) | lint: *… a planted ts file …*; *… a planted rust file …* |
| `#3456.cfe6557b` | The pass's written steps give the ruling's answer for the three examples | docs: *#3456.cfe6557b the comment pass's written steps …* |

## On the base

`BASE-FAILURE.txt` holds the runs, with the checkout's path written as `<checkout>`. Both docs tests fail at their first assertion: the ADR still has `## Open`, and the skill's row says "leave it, until #3456 is ruled". The two lint tests pass on the base, which already fails a new file's comment; laid with the twin `doc-comments-stay`, both fail at `no FAIL line naming …`, the ratchet printing PASS.

## Deviation from the brief

The brief named whole replacement files under `twins/<name>/<repo path>`; the design and `scripts/twins-lint.mjs` keep a twin as its wrong lines in `lines.json`, and fail a new whole-file twin, so the twin is written that way.
