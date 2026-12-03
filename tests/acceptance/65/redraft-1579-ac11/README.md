# Blind redraft of two #65 AC11 cases, in #1579's signature format

AC11 `#65.af4419b9`, its first two cases in `../sends.test.ts`. A fresh run of the blind acceptance-test job (AGENTS.md,
Proof; design, Dogfooding) at base `307789637` ("Merge pull request #4555 …"). It never saw an implementation. It edits
no file outside this folder; the earlier #65 suite (`../`), its 1579 redraft (`../redraft-1579`) and #1579's suite
(`../../1579`) are inputs it imports from and doesn't change.

## The dispute

Both cases fail at base on the app's answer step, not on what they test. `appAnswer` in `../helpers.ts` signs through
#34's `signed()`, the format before #1579: `device` and a string `signature` among the params. The hub refuses it:

```
code 'credential', path '/params/signature/signed/device',
"the signature leaves out device, so it covers too little to count"
```

So the card-in-flight case and the closed-card press case never reach their card or press. `BASE-FAILURE.txt`, run 1.

## What it read

- AGENTS.md; issue #65 (AC11's text) and issue #1579 (its Scope and five criteria, AC3: "An app answer signed in
  the new format counts, and the card's flow is otherwise unchanged").
- docs/technical-design.md: the paragraph "The trusted path is a device you paired" (the signature's shape
  `signature: {signed: {device, method, hub, at, once, params}, sig}`, `hub` the ID the hub's hello names, `at` within
  10 minutes of the hub's clock).
- `../redraft-1579` (README, BASE-FAILURE.txt, answers.test.ts, helpers.ts, tsconfig.json) and commit `3d3e54b17`, the
  precedent that swapped other #65 cases for blind redrafts.
- `../sends.test.ts`, `../helpers.ts`, `../twins.json`, `../README.md` (Wrong programs); `../../1579/helpers.ts`
  (`signNew`, how its world reads the hub ID and `test.clock`); `../../34/helpers.ts` (`signed`).

## What changed from the earlier cases

- **The app's answer.** `ask.answer {ask, option, signature}` on an app connection, signed with `signNew` from
  `../../1579/helpers.ts`: `signed = {device, method: 'ask.answer', hub, at, once, params: sha256hex(JCS({ask, option}))}`,
  `sig` the app device's Ed25519 signature over `JCS(signed)`. `hub` is the hello's `hub` field, read with
  `../redraft-1579/helpers.ts` `hubOf`; `at` is the hub's own clock, read from `test.clock {advance_ms: 0}`.
- **The hub's clock.** To serve `test.clock`, each world starts with `clock: Date.now()`, which makes `../helpers.ts`
  start the hub with `DEEP_HUB_TEST_CLOCK=<now>` and `DEEP_HUB_TEST_CLOCK_STEPS=1`. The clock is never stepped, so the
  hub's time is the wall clock's, as in the earlier cases.
- **The press case's first expect** now prints the reply, as the in-flight case's does, so a signature refusal shows
  its field.

Nothing else changed: the worlds (chat only, your account linked, the app paired, the one choice ask), the 6 s hold on
the in-flight send, the waits, "Plain files", the press of `sqlite` by `U-you`, the expected card, answer and decision
counts, and the titles with their AC tag.

## How to run

Node 24 first on `PATH`, macOS, the Rust toolchain:

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/65/redraft-1579-ac11 --no-file-parallelism --testTimeout=600000
NO_COLOR=1 DEEP_HUB_PLANT=live-buttons-after-answer scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/65/redraft-1579-ac11 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/65/redraft-1579-ac11/tsconfig.json
```

The worlds are the earlier suite's (`../README.md`, The worlds). No `lane.json`: `tests/acceptance/65/` is in
`scripts/lanes-lists.mjs`'s `alone` list, and an entry ending in `/` covers every file under it (`scripts/lanes.mjs`,
`listed`), so this folder runs alone with its parent.

## Criterion → test → wrong program

| ID | Test | Wrong program it fails on |
|----|------|---------------------------|
| `#65.af4419b9` AC11 | `sends.test.ts`: "answered in the app while chat's card is in flight: chat's card ends showing "Plain files" with no buttons" | `live-buttons-after-answer` (hub) |
| `#65.af4419b9` AC11 | `sends.test.ts`: "a press on chat's card after its ask closed changes neither the card nor the decision" | `press-after-close-counts` (hub, `../twins/press-after-close-counts/lines.json`, line form) |

AC11's third case, the failed send, signs nothing and stays in `../sends.test.ts`; `closes-on-failed-send` is its twin.

## Twins

This folder has no `twins.json` or `twins/` of its own. `scripts/proof-runs.mjs` (`twinsOf`) reads the `twins.json` of
the suite folder, `tests/acceptance/65/`, for every test under it, this folder's included, and takes each name as a
folder under `../twins/`. `../twins.json` names `#65.af4419b9` → `live-buttons-after-answer`, `closes-on-failed-send`,
`press-after-close-counts`. The before lane lays each of them for both tests here through that file:
`live-buttons-after-answer` and `closes-on-failed-send` as the whole-file twins they are, and `press-after-close-counts`
in the line form (`tests/acceptance/1832/README.md`, The line form). `live-buttons-after-answer` is also a
`DEEP_HUB_PLANT` value, run as above.

| Twin | Where it lives | Its wrong program | How it was run |
|------|----------------|-------------------|----------------|
| `live-buttons-after-answer` | `../twins/live-buttons-after-answer/` (whole file); also `DEEP_HUB_PLANT` | a card sent while its ask was answered elsewhere stays as sent, with live buttons | `DEEP_HUB_PLANT` at base (`BASE-FAILURE.txt`, run 3); on the #4469 change, as reported (run 5) |
| `press-after-close-counts` | `../twins/press-after-close-counts/lines.json` | a press on a card whose ask has closed counts: the early return in `packages/hub/src/channels.ts` (`take`) is gone, and `packages/hub/src/human-answers.ts` (`answer`) records a channel's answer on an answered ask as a later answer instead of refusing it | by hand on a copy of the base, `packages/hub` rebuilt (run 4); on the #4469 change, as reported (run 5) |

The press twin edits two files because taking out the early return alone doesn't make the press count. That laying
built, and the press test passed on it: `ask.answer` refuses an answer on a closed ask and keeps the first. In each file
the `find` lines match at exactly one place, at base and, by the report, on the #4469 change, which leaves those lines
unchanged.

**On the #4469 change**, as the session running it reports (run 5). This worktree is at base, so it neither saw nor ran
the change:

- `press-after-close-counts` fails the press test at "the answer stands": `[ 'files', 'sqlite' ]` against `[ 'files' ]`.
- `DEEP_HUB_PLANT=live-buttons-after-answer` fails the in-flight test, naming chat.

## Verified, and not

- `tsc -p` on this folder's tsconfig: no errors.
- At base (`BASE-FAILURE.txt`, run 2): 2 tests, 2 passed. Main already implements AC11; only the signer changed.
- On `DEEP_HUB_PLANT=live-buttons-after-answer` (run 3): the in-flight case fails naming chat, its card ending
  `answer, 2 buttons` rather than closed with "Plain files". The press case passes there: that plant leaves a card that
  was in flight with live buttons and doesn't touch a press on a card already closed.
- On `press-after-close-counts`, laid by hand (run 4): the press test fails at "the answer stands", with `ask.answered`
  reading `files` then `sqlite`. The before lane lays it through `../twins.json` (see Twins); that lane wasn't run here.
- The 1-minute load was about 34 during the runs; neither case has a timed bound.
