# #2067, second blind redraft: release checks when the repo has no local main or master

Written blind from issue #2067, its design sections (What done means, fixed at the start; How runs become one of five
verdicts), AGENTS.md, GLOSSARY.md and the code at the base, and nothing else. Base: origin/main at
`9d6e8b1d142c120bbf15821c0928294838b64801`, which holds `f0142259a1c483474df75a8313ce61378100a504`.

## How it runs

```bash
cargo build --locked -p deep-hook -p deep-evidence -p deep-js-list
```

```bash
npx vitest run tests/acceptance/2067-redraft2-acf4
```

Each test starts `deep hub run` with a home of its own, plays one Claude Code session through
`target/debug/deep-hook` (`fixtures/agent.mjs` is that session's Claude Code process), and reads the record back
through the hub's socket. The hub needs `target/debug/deep-evidence` (without it the session's prompts are withheld
and the work item never opens) and `deep-js-list` (the command checks' runner). A missing binary or a hub that doesn't
start is `BLOCKED:`, a setup error, never an assertion. A checkout made with no `target/` (as `proof before` makes
its checkouts) needs the three binaries copied or built there first, or every test reads `BLOCKED:`. Every verdict is a `node:assert` failure in `helpers.ts`'s `must`. `lane.json` runs the
folder alone.

## The world

A fixture repo whose spec `.deepbuild/done.yaml` has the done claim's `unit` check and
`release: {checks: [preflight]}`, `preflight` being `node --test tests/release.test.js`. The session starts from a
test work item (one requirement, an expired token is rejected), works on branch `fix` cut from the base, while the
main line has moved on one commit. It fixes the requirement, stops green, waits for that claim's PASS, commits, calls `gh pr create`
saying `Closes #n` and then `Part of #n. Open items: R1`, and stops naming the PR. A claim on a PR also runs the
review check: its second model is `fixtures/reviewer.pl`, a stand-in `claude` first on the runner's login PATH that
finds nothing, beside a made-up sign-in, and the hub is told the plan window stands at 5%, since a review job waits
for the account's first window reading and the slow lane, where release checks run, waits for the review. The preflight fails only on the PR's head merged with a
main line that holds `src/limits.js` (strict) when the change allows legacy tokens.

| World | Main line |
| --- | --- |
| `origin-trunk` | local branch `trunk`, `refs/remotes/origin/trunk` at the moved-on commit and `refs/remotes/origin/HEAD` pointing at it; origin's URL is a folder that doesn't exist, so a fetch could only fail |
| `none` | local branch `trunk` only, no remote refs |
| `local-main` | local branch `main` |

## Criterion → test → twin

| Criterion | Test | Twin (in the hub's release code) |
| --- | --- | --- |
| AC1 `#2067.97392e0a` trunk repo: claim FAIL on preflight, Closes refused naming it | `trunk.test.ts`: Closes refused naming preflight; preflight's run fails on a commit whose parents are the PR's head and origin's trunk; the claim's verdict is FAIL naming preflight | `local-refs-only-drops-release`: `mainOf` reads only local `main`/`master`, and a missing main line drops the release checks from the claim and from the Closes rule, as the merge base did |
| AC2 `#2067.47a66ecb` no main line: BLOCKED naming it, Closes refused | `no-main-line.test.ts`: Closes refused naming "no main line found"; preflight stands on the claim as `missing` with that cause; the claim is BLOCKED | `no-main-line-drops-release`: `releaseChecks` returns no check when the main line is missing, and the Closes rule skips it |
| AC3 `#2067.fa764398` `release.checks` names an undefined `preflight`: BLOCKED naming it | `undefined-check.test.ts`: preflight stands on the claim as `missing`, its cause naming preflight; the claim is BLOCKED | `undefined-release-check-dropped`: `releaseChecks` keeps only names `checks` defines |
| AC4 `#2067.51b5aef6` the twin: a local `main` runs release checks once per head on the same merged commit | `local-main.test.ts`: preflight passes on a commit with parents head then main, the merge's tree, and the fixed date (0); a second claim on the same head runs it no more | `merge-parents-swapped`: the merge commit is written with main as its first parent |

## Left out

- "Nothing is fetched" (Scope): the origin URL is a folder that doesn't exist, so a fetch would fail the claim's
  merge, but no test reads the refs for it.
- A merge that conflicts (Scope, "as today"): no criterion names it.
- The `remote HEAD, else its main or master` order past `origin/HEAD`: only the recorded head is exercised.

## Proof

Run `i2067r2acf4g` (2026-12-26T12:22:23Z) at the base: the four files pass, 4/4; each twin, laid on the hub's
release code with the hub rebuilt, fails its criterion's file at an `AssertionError` in `helpers.ts`'s `must`:
`local-refs-only-drops-release` and `no-main-line-drops-release` by a `Closes` PR call allowed,
`undefined-release-check-dropped` by preflight never standing as missing, `merge-parents-swapped` by the merge commit
having main as its first parent.
