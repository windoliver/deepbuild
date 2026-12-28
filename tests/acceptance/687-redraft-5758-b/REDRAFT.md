# #687 blind redraft b (5758): the one taste call on the contact sheet

## What was read

- Issue #687's body as filed: its Scope, its acceptance criteria and its Proof.
- The design: `node scripts/design-section.mjs --issue 687` (Films and figures on the canvas; Scenes, physics and the
  canvas core; the canvas primitives it links), and in `docs/technical-design.md` the sections "How we know version 0
  works", "Ask" and "An ask, and your answer getting back", for what a taste call is and that a default or a model's
  reading never passes.
- The base commit `9be34d6237`, for surfaces only: `AGENTS.md`, `GLOSSARY.md`, `scripts/taste.mjs` (the record shape,
  `verdict`), `scripts/evidence-media.mjs` (how `push` commits a picture onto `refs/evidence/<n>` and lists it in
  `docs/evidence/<n>/media.json`), and `tests/acceptance/1445/` and `tests/acceptance/3423/` for how suites call
  `scripts/taste.mjs`.

No other draft for #687 was read; none exists at the base.

## The criterion

`#687.b78765b2`, AC16:

> Whether the drawn look reads like a book's illustration and whether the lesson teaches its point is one taste call on
> the piece's contact sheet, answered in the app and recorded; without it the run stays INCONCLUSIVE, never PASS, and
> no criterion above reads a picture to judge it

## How the judge decides

`judgeTheContactSheetCall(root)` in `ac16-taste-call.test.mjs` reads a checkout and gives `PASS`, `FAIL` or
`INCONCLUSIVE`, with its reasons:

1. **The pictures the evidence ref holds.** Each row of `docs/evidence/687/media.json` counts only when its commit is
   on `refs/evidence/687` (that ref's tip or an ancestor of it) and that commit holds `docs/evidence/687/<name>` with
   the row's bytes and SHA-256. A row naming a commit off the ref (a picture committed to the source tree), or bytes
   the ref doesn't hold, counts for nothing. No `media.json` or no `refs/evidence/687` in the checkout: nothing counts,
   and the reason names `git fetch origin refs/evidence/687:refs/evidence/687`.
2. **The reviewed picture is the sheet `media.json` lists now.** The evidence tool replaces a row by its name, so a
   sheet pushed again under its name leaves the list and only its newest bytes are reviewed. An earlier sheet stays in
   the ref's history, and its record stays in the tree, but a call speaks only for the hashes it names.
3. **The calls.** Every git-tracked `TASTE.json`, `taste.json` or `taste-call.json` outside a twins folder whose
   `criterion` is `#687.b78765b2`. A call is on the reviewed picture when its `screenshots` name at least one hash and
   every hash they name is a counted picture. Any other call decides nothing.
4. **What each call gives** comes from `node scripts/taste.mjs verdict --record <file> --root <root>`: a person's
   looks_right is `PASS`, a looks_wrong `FAIL`, an agent's looks_right reading no approver signed `INCONCLUSIVE`.
5. Among the calls on the reviewed picture that give `PASS` or `FAIL`, the newest by `when` decides. With none, or no
   record at all, the run is `INCONCLUSIVE`.

The real test runs the judge on this checkout and requires `PASS`. The planted programs are scratch git repositories
under the OS temp folder: each `git init`s, commits a 1 × 1 PNG onto `refs/evidence/687` as `push` does (a blob, a
tree from a private index on the ref's tip, `commit-tree` with the tip as parent, `update-ref`), writes `media.json` and
the records, commits them, and the same judge runs on it with the checkout's `scripts/taste.mjs`. Git runs there with
every `GIT_*` variable stripped, its identity given by `-c` on the test's own commits only.

## Criterion → test → planted program

| Criterion part | Test | Planted program | Expected |
|---|---|---|---|
| A person's call on the sheet, recorded | real: the checkout | this checkout at the base: no sheet, no call | `INCONCLUSIVE`, test fails |
| PASS only on a person's looks_right on the held sheet | planted | a right program: a person's looks_right on the sheet the ref holds as listed | `PASS` |
| An earlier call on another picture doesn't decide | planted | a right program whose older looks_wrong on an earlier sheet stays beside the looks_right on the re-pushed sheet | `PASS` |
| Without the call, never PASS | planted | the sheet pushed and listed, no call recorded | `INCONCLUSIVE` |
| A call on a different picture | planted | a person's looks_right naming another picture's hash | `INCONCLUSIVE` |
| A picture the ref doesn't hold with those bytes | planted | a `media.json` row listing bytes the ref doesn't hold, the call on that row's hash | `INCONCLUSIVE` |
| A picture kept in the source tree | planted | the sheet committed to the source tree, its row naming that commit, an earlier sheet on the ref | `INCONCLUSIVE` |
| An agent's word is never a call | planted | an agent's looks_right reading on the held sheet, no approver's signed tag | `INCONCLUSIVE` |
| An earlier call on another picture doesn't decide | planted | an older person's looks_right on an earlier sheet, none on the re-pushed sheet | `INCONCLUSIVE` |
| A looks_wrong on the reviewed picture fails | planted | a person's explicit looks_wrong on the held sheet | `FAIL` |

Each planted program is also held to the reason it gives, so one built wrong can't pass for another.

## What this suite does not prove

- That the call was answered in the app: the record's `maker` is read as written; a person's maker is a person's call.
- That the contact sheet shows the piece: the suite checks the call is on the bytes the ref holds, not what they show.
- "No criterion above reads a picture to judge it": a property of the other criteria's tests, which this job doesn't
  read.

## How to run it

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node --test --test-reporter=spec tests/acceptance/687-redraft-5758-b/ac16-taste-call.test.mjs
```

No network, cargo, GPU or `node_modules` is needed. The real test fails until `docs/evidence/687/media.json` lists the
sheet, `refs/evidence/687` is fetched, and a person's looks_right on it is recorded. `BASE-RUN.txt` is the run at the
base.
