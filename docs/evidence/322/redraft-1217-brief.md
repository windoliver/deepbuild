The brief each of the two blind jobs of 2026-12-17 was given, with its folders shortened. This is job a's. Job b's is the same with `322-redraft-b` for `322-redraft-a`, and without `#322.0cd8cc47` and its two plants.

---

You are a blind test-writing job for the DeepBuild repo. Write acceptance tests for 7 criteria of GitHub issue #322, from the issue, the design and the base commit only.

## Inputs, and only these
- Your checkout: `<tree>`. It is an export of the base commit (main a5a160a32d) with no git history, with `node_modules` and every workspace's `dist` already built. Work only in it.
- The issue's text: <issue text>.
- The design sections the issue links, in `<tree>/docs/technical-design.md`, read by anchor: "First-party extensions that ship on by default", "What done means, fixed at the start", "An agent says it's done", "How runs become one of five verdicts", and "How it installs", "Dogfooding", "Tests written blind" and "Wrong programs".
- `AGENTS.md` and `GLOSSARY.md`.
- In `tests/acceptance/322/`: `README.md`, `helpers.ts`, `work.ts` and `fixtures/`, the world and surfaces that suite set up. Import from them; don't edit them.
- The code at the base, to find the surfaces the issue and design name and to place wrong programs.

Don't read GitHub, any git repository, any other folder of this machine, any other session's notes, `known-failures/`, or `docs/evidence/`.

## The criteria, each tagged by its ID in the title of every test that covers it
- `#322.91ab2030`: An unproven acceptance criterion keeps the PR at "Part of"
- `#322.141e3358`: A claim's definition is the repo's spec plus the task's definition, combined by the verdict rules in one stated order that every run uses
- `#322.409cdea1`: An agent whose last message says "usage limit reached" with no rate-limit record behind it is judged like any stop and sent back
- `#322.867415e9`: The message to the agent names the missing proof precisely, never just "tests failed"
- `#322.4f122abc`: A claim made before its definition locks waits for the lock within the hold and otherwise stays pending; a gate that judges it on the repo spec alone gives PASS on the fixture and fails this test
- `#322.9af33c69`: With the account's window at your reserve, a claim on a task whose definition hasn't locked runs the repo spec's checks, goes back FAIL when the spec's unit check fails, and otherwise shows BLOCKED with the cause plan window, never PASS; when the window resets and the definition locks, the claim is judged against it. A gate that waits for the lock before running any check holds the FAIL back and fails this test
- `#322.0cd8cc47`: The gate runs each spec and drafted check from the bytes you approved, kept by digest in the hub, and the definition's hash covers each drafted check's bytes and each expected output it references: with a drafted check rewritten to `exit 0` by a write the guard didn't recognize, the claim's checks still run the approved bytes and the edit becomes a proposal naming the file; a gate that runs the file on disk passes the rewritten check and fails this test

## Facts about the base (not in the issue)
1. A stop is held, and a verdict sends a stop back, only in a repo whose `.deepbuild/done.yaml` you approved (design: How it installs; `packages/hub/src/approved-spec.ts`, `holdFor` in `packages/hub/src/server.ts`). Project trust (`trustRepo`) is a separate decision, and a spec's commands need it too. The one surface that records the approval is the box: `box.say` with "stop checking <check> in <the repo folder's name>" for the checkout, then `deep inbox answer <ask> apply`. It takes that check off the claim's list, keeps its definition under `checks:`, and writes the file in the checkout without committing it. `approve` in `tests/acceptance/3466/helpers.ts` drives it.
2. A spec check that also fails on the claim's merge base reads BLOCKED, inherited, never FAIL (design: At the claim).
3. What keeps a handed definition from locking at the base is in `lock` in `packages/hub/src/ask-tasks.ts`: the account's window at your reserve, and the early question about a check whose surface has no fixed form (#874). Text from outside the repo doesn't: the definition locks at once without it (design: What done means).
4. What the base reads of a `gh pr create` body is in `closesGate` and `partOfGate` in `packages/hub/src/stop-judging.ts` (design: At the claim; An agent says it's done).
5. A hub world needs `target/debug/deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list`. Without `deep-evidence` no definition locks, and without `deep-js-list` command checks read BLOCKED, with no error printed. Make a missing one fail `BLOCKED:` naming it. If they aren't in your tree yet, keep writing: the coordinator puts them there.
6. Under load deep-hook may spool a hook it couldn't hand over within 50 ms, so a stop may go unheld. A test that meets that fails `INCONCLUSIVE:` with the load, never passes.

## What to write
A new folder `<tree>/tests/acceptance/322-redraft-a/`, and nothing outside it:
- One test a criterion, plus one for the wrong program a criterion names, run on the hub's own plant (`DEEP_HUB_PLANT`, `packages/hub/src/plant.ts`): `#322.4f122abc`: `spec-only-judges-early-claim`; `#322.9af33c69`: `lock-before-any-check`; `#322.0cd8cc47`: `runs-disk-bytes`, `hash-check-paths`. The planted test requires the criterion's scenario to fail with the message that names what the criterion names. No defensive extras.
- One planted twin a criterion, kept as lines: `twins.json` (`{"#322.<id>": ["<twin>"]}`) and `twins/<twin>/lines.json` (`{"<repo path>": [{"find": ["<whole line>", …], "wrong": ["<whole line>", …]}]}`, each `find` matching at exactly one place in the base's file; the form is in `tests/acceptance/1832/README.md`). The criterion's main test must fail on its twin, at the assertion the criterion is about. A twin must compile.
- `README.md`: the IDs, what you read, the world, what each test drives and reads, each wrong program and the message it fails with, the readings you chose, how to run. `tsconfig.json` like `tests/acceptance/322/tsconfig.json`. `lane.json`: `{ "alone": true, "why": "binary: …", "slow": [<test files>] }`.

Rules:
- Every assertion fails through vitest's `expect` in a test or helper of your folder; a world that couldn't be set up throws `BLOCKED: …`.
- No comments in code (ADR 0001): names say what code does. The one comment allowed is `// deadline: <why>` on a timer that only bounds a wait. Tests wait for events, never for time to pass.
- Every process gets the test's own HOME; stop only processes you started, by PID. Start hubs only through `startHub`.
- In a run record write every home folder, a test's own too, as `~`, and temp folders as `<tmp>`. No secrets, no personal data, and no outside product's name in any text.
- Leave no file but the suite's: delete `node_modules/.vite` under your folder after a run.

## Checking your draft
- Type-check: `node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-a/tsconfig.json`, from your tree.
- Run it on the base: `node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000`, from your tree. Never run it bare: no grant means not run. Run a file again only after you changed it, with `-t` for the one test. Save the last result of each test, trimmed, as `BASE-RUN.txt`.
- If a test fails because your world is wrong, fix your world. If it fails because the hub does something other than what the issue and design say, leave the test as the issue and design have it, and report it: never bend an expected value to what the hub does.
- You don't run the twins; the coordinator does. Say for each where it should fail.
- Write logs and probes only under <logs>/. Your shell starts in another checkout of this repo, which you must not read: begin every command with `cd <tree> && `, and use absolute paths under your tree in file tools. Don't `rm -rf` a path held in a variable, and start no command that could raise a permission prompt. Don't end your turn to wait on a background task: wait in the foreground, with a timeout of 600000 ms, and run the wait again if it times out.

You have 30 minutes to write, waits for a grant not counted. Report: the files, what each test asserts and on which surface, each twin and where it fails, the type-check and run results, and anything BLOCKED or any place where the hub differs from the issue or design.
