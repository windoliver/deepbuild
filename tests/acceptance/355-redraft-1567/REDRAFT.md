# #355 AC2 blind redraft under #1567: a proposal aimed at a wiki claim raises no ask and waits for the next read

## What was disputed

#355 AC2 reads "An agent's write to a page is refused, and its `deep_propose` lands in the inbox". Its frozen test,
`tests/acceptance/355/propose.test.ts`, holds the agent's `deep_propose` of a change to the claim
`wiki:repos/api#start-port` to be an open ask in `deep inbox` naming the change (`heliotrope`).

#1567, later and written by the owner, changes that for a proposal aimed at a wiki claim. Its Scope says such a
`deep_propose` "asks you nothing either. It raises no ask of its own: the hub keeps it as `learn.proposed`, and the
wiki's next read takes it first", and "The tool's reply says the proposal waits for the wiki's next read". It keeps the
ask only for a proposal "aimed at anything but a wiki claim, such as a rule, a check or a spec". Its ninth criterion
says "No ask is raised" for a proposal aimed at the repo's wiki page, and "A hub that raises an ask for it fails,
naming the ask". The frozen test and #1567 can't both pass.

## What changed

| Original (path › describe title › it title) | Criterion | Why the old expectation no longer holds | Replaced by |
|---|---|---|---|
| `tests/acceptance/355/propose.test.ts` › AC2 an agent's write to a page is refused, and its deep_propose lands in the inbox › AC2 deep-hook denies the agent's Write of repos/api.md; its deep_propose of a change is an open ask in deep inbox, a learn.proposed applied by no one, and the page is unchanged | #355 AC2 | #1567: a `deep_propose` aimed at a wiki claim raises no ask, is kept as `learn.proposed` for the wiki's next read, and the tool's reply says so | `tests/acceptance/355-redraft-1567/propose.test.ts` › AC2 an agent's write to a page is refused, and its deep_propose of a wiki claim raises no ask and waits for the wiki's next read › AC2 deep-hook denies the agent's Write of repos/api.md; its deep_propose of a change raises no ask in deep inbox or the record, its reply says it waits for the wiki's next read, it is a learn.proposed applied by no one, and the page is unchanged |

In the redraft, after the agent's `deep_propose`:

- the call succeeds, and its reply (the whole `tools/call` result, as JSON) matches `/next read/i`, #1567's "the
  wiki's next read";
- `deep inbox` exits 0 and its output holds neither the change's marker `heliotrope` nor the target
  `wiki:repos/api#start-port`, where the frozen test required the marker;
- the record holds no `ask.created` event whose data names the marker or the target ("raises no ask of its own").
  `ask.created` is the ask event kind in the base's generated contract types.

## What didn't change

The scenario and every other expectation are the frozen test's: the wiki writes `repos/api.md` from one claim citing
the api repo's `Procfile` at its commit; the hub runs on that home with the checkout's
`crates/deep-hook/default-rules.json` as its `rules.json`; #26's agent stand-in establishes its session in the api
repo; its Write of the page, as a PreToolUse through the deep-hook #316's helper builds, is denied and the page is
unchanged; the `deep_propose` call's arguments are the same; a `learn.proposed` targeting the claim is in the record
with `applied_by` null; no `learn.applied` or `learn.widened` names the marker; and the page is unchanged after. The
criterion tag is the frozen file's, `AC2`, at the start of the describe and it titles. The timeout (900 s) is the
frozen file's.

Everything comes from the frozen folders' helpers by relative path (`../355/helpers.ts`, `../26/helpers.ts`,
`../316/helpers.ts`); nothing under `tests/acceptance/355/` is edited. The frozen file's header comment and its two
inline comments are left out, as AGENTS.md asks of test code; what they said is the scenario above.

Not redrafted: the other files of `tests/acceptance/355/`, which #1567 doesn't touch. The frozen
`propose.test.ts` is retired by hand, with this folder's file in its place.

## What this job read

- Issue #355, live with `gh issue view 355 --repo windoliver/deepbuild`: its statement, Scope, the nine criteria,
  Proof and Depends on (closed; no comments, no pull requests).
- Issue #1567, live with `gh issue view 1567 --repo windoliver/deepbuild`: its statement, Scope, the eleven criteria,
  Proof and Depends on. Its one comment was not read. No pull request was read.
- The design, at the base: `node scripts/design-section.mjs --issue 1567` (four sections); of it, the opening of The
  learned layer (the `learn.*` kinds, Small with its evidence, Local first) and the `wiki` row of First-party
  extensions that ship on by default, located with `grep` for proposals. `--issue 355` printed BLOCKED (#355 is
  closed), so its sections were read only as far as they overlap #1567's. `docs/technical-design.md` was searched
  for `deep_propose`, `learn.proposed` and `next read`.
- `AGENTS.md`; `docs/parallel-proof.md`'s paragraph on a suite's own lane file.
- The frozen `tests/acceptance/355/`: `propose.test.ts` and `helpers.ts` in full, `README.md` (its opening, How to
  run, The surface under test as far as `Wiki`, Planted programs, What touches other suites, Files), `tsconfig.json`,
  and `BASE-FAILURE.txt`'s lines naming the proposal. From `tests/acceptance/26/helpers.ts` the signatures of `deep`,
  `events`, `Ev`, `Outcome`, `valueOf` and `Agent`. #316's helpers were not opened beyond what `helpers.ts` imports.
- For form: `tests/acceptance/1676-redraft-defaults/REDRAFT.md`, and the sibling redraft
  `tests/acceptance/355-redraft-1894/` (`lane.json`, `tsconfig.json`, the first lines of each test file).
- `scripts/lanes-lists.mjs`, by `grep`, for where `tests/acceptance/355/` runs (the `alone` list) and the lane file
  pattern; `packages/contracts/src/generated/types.ts`, by `grep`, for the `ask.*` event kinds.
- No implementation of #1567, no other branch, commit or worktree.

## Run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
node node_modules/vitest/vitest.mjs run tests/acceptance/355-redraft-1567/propose.test.ts --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/355-redraft-1567/tsconfig.json
```

The folder runs alone (`lane.json`), as `tests/acceptance/355/` does: it starts a real hub and deep-hook. The run on
the base is in `BASE-FAILURE.txt`. The type-check reports nothing in this folder.
