---
name: comment-pass
description: Take the comments out of one folder of this repo, the way docs/adr/0001 says. Use when asked to do a comment pass, to lower a folder's entries in scripts/comment-ceilings.json, or to move decisions from comments into docs/adr.
---

# A comment pass over one folder

The rule is `docs/adr/0001-code-carries-no-comments.md`: code carries no comments, the lint lane's comment ratchet only goes down, and a decision lives in `docs/adr/`. A pass takes one folder there. It changes comments and white space only, and one pull request holds one folder.

## Before

1. Pick one folder, such as `packages/gate`, and branch from `origin/main`.
2. Read its counts: the folder's entries in its own `comment-ceilings.json` (a package's or crate's, such as `packages/gate/comment-ceilings.json`), or in `scripts/comment-ceilings.json` for any other folder. A file under `tests/acceptance/` or `vendor/`, and a generated file, is out of the ratchet and out of the pass.
3. Read the package's README card and the design sections its files name. You need them to tell a decision that is already written from one that isn't.

## Sort every comment

Read each comment against the code it sits on, and put it in exactly one row. Keep a tally by row for the pull request.

| The comment | What you do |
|---|---|
| repeats what the code beside it says, or only labels a section | delete it |
| is stale: the code no longer does what it says | delete it, and list it in the pull request |
| explains why the code does less than an open criterion asks | delete it, and list the criterion and its issue in the pull request; never close the gap in the pass |
| records a decision the design or the README card already states | delete it |
| records a decision written nowhere else | write it into a page under `docs/adr/`, then delete it |
| says only what a name means: a unit, a default, an invariant | delete it, once the name, the type or a test carries what it said (below) |
| is a marker another lint reads, with its reason, or a license notice | leave it; the ratchet doesn't count it |

When unsure between "repeats the code" and "what a name means", delete the comment in your head and read the name alone: if nothing is lost, it repeats the code.

## A comment that says what a name means

It goes (`docs/adr/0001`, Decisions, #3456). Before it is deleted, the code carries what it said: a unit by the name or the type, a default where the value is read and by a test that reads it absent, an invariant by a test. Any part of it that records a decision written nowhere else goes to a page, as below.

Carrying it changes code, so it isn't part of the pass, which changes comments only: it is a pull request of its own that lands first, under the folder's own tests and type check. The pass that follows deletes the comment as one that now repeats the code. A name that a stored record, a message or another package reads is a format: renaming it is a change for its own issue, so carry that meaning by a type and a test instead.

The three comments #3456 named, in `packages/gate`:

- `mb: number` in `MemoryAsk` (`src/exec.ts`), "Its expected peak, in MB: the units of `mem` it takes beside its slot": the name carries the unit and that it is a peak, `peakMb`, and the code that compares it with `mem` shows what it is counted against. The comment goes.
- `needed?: number` on a claim (`src/claim.ts`), "The clean runs it needs, one when absent": the name carries what it counts, `cleanRunsNeeded`, unless a stored claim reads the field by its name, and then a type does; the default of one goes where the value is read, with a test that a claim without it needs one clean run. The comment goes.
- `blanked` (`src/mask.ts`), "the command with the text of each quoted span blanked, its length kept": the name carries what is blanked, `quotesBlanked`, and a test carries the invariant, that the result has the command's length and the command's text outside quotes. Its last clause, that what's inside quotes is a word's and not the shell's, is a decision: it goes to a page under `docs/adr/` unless one already states it. The comment goes.

## Write the decisions down

- One page per module topic, `docs/adr/<next number>-<topic>.md`, added to the list in `docs/adr/0001`.
- Each decision is one bullet: the decision in bold, the file and the symbol it governs, then why, with the issue number the comment gave.
- Write what the comment said, in full sentences. Don't add a decision the comment didn't hold, and don't repeat what the design already states.

## Prove the pass removed nothing else

Run each once, after the last edit:

```
node scripts/comment-only.mjs <folder>
node scripts/comment-ratchet.mjs --write
node scripts/comment-ratchet.mjs
```

- `comment-only.mjs` must print PASS: every file changed under the folder holds the code its merge base does, comments and white space aside. A FAIL names the file and line; put that code back.
- `--write` lowers the folder's ceilings to the new counts and drops the entry of a file with none left. It never raises one.
- Then run the folder's own tests and the type check, since a deleted comment can still be a directive (`@ts-expect-error`, `eslint-disable`, `#[allow]` is code, not a comment).

## In the pull request

State the folder, its comment lines before and after, the tally by row, the stale comments and the excuses you deleted with their issues, the pages you added, and the three commands' output.
