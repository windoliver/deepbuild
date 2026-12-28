The brief each of the two blind jobs of 2026-12-17 was given, with its folders shortened. This is job a's. Job b's is the same with `322-redraft-6029b` for `322-redraft-6029a`. Each job was sent one note later, a machine fact and nothing of the dispute: another session held the machine's test grant for hours, so queue the base run with `--wait 240` and wait for it in the foreground.

---

You are a blind test-writing job for the DeepBuild repo. Write acceptance tests for 2 criteria of GitHub issue #322, from the issue, the design and the base commit only.

## Inputs, and only these
- Your checkout: `<tree>`. It is an export of the base commit (main 2500bfa8d8) with no git history. The coordinator is copying into it `node_modules`, every workspace's `dist`, and `target/debug`'s `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list`; the file `<logs>/READY` appears once they are all there. Write first, and run nothing that needs them before that file exists. Work only in your checkout.
- The issue's text: `<job>/issue-322.md`.
- The design sections the issue links, in `<tree>/docs/technical-design.md`, read by heading: "How runs become one of five verdicts", "What done means, fixed at the start", "An agent says it's done", "First-party extensions that ship on by default", and the Work source building block, "How it installs", "Dogfooding", "Tests written blind" and "Wrong programs".
- `AGENTS.md` and `GLOSSARY.md`.
- In `tests/acceptance/322/`: `README.md`, `helpers.ts`, `work.ts` and `fixtures/`, the world and surfaces that suite set up. Import from them; don't edit them. Of that folder's test files you may list which `#322.<8 hex>` tags each carries (a grep that prints file names and tags only); don't read them otherwise.
- The code at the base, to find the surfaces the issue and design name and to place wrong programs.

Don't read GitHub, any git repository, any other folder of this machine, any other session's notes, any folder `tests/acceptance/322-*/`, `known-failures/`, or `docs/evidence/`.

## The criteria, each tagged by its ID in the title of every test that covers it
- `#322.91ab2030`: An unproven acceptance criterion keeps the PR at "Part of"
- `#322.5c042dfa`: In this repo, each acceptance criterion's coverage comes from the tests tagged with its ID; a criterion with no tagged test is uncovered and keeps the change at Part of, and no criterion waits on a hand mapping or an approval ask to find its tests

## Facts about the base (not in the issue)
1. A stop is held, and a verdict sends a stop back, only in a repo whose `.deepbuild/done.yaml` you approved (design: How it installs; `packages/hub/src/approved-spec.ts`, `holdFor` in `packages/hub/src/server.ts`). Project trust (`trustRepo`) is a separate decision, and a spec's commands need it too. The one surface that records the approval is the box: `box.say` with "stop checking <check> in <the repo folder's name>" for the checkout, then `deep inbox answer <ask> apply`. It takes that check off the claim's list, keeps its definition under `checks:`, and writes the file in the checkout without committing it. `approve` in `tests/acceptance/3466/helpers.ts` drives it.
2. A spec check that also fails on the claim's merge base reads BLOCKED, inherited, never FAIL (design: At the claim).
3. What keeps a handed definition from locking at the base is in `lock` in `packages/hub/src/ask-tasks.ts`: the account's window at your reserve, and the early question about a check whose surface has no fixed form (#874). Text from outside the repo doesn't: the definition locks at once without it (design: What done means).
4. What the base reads of a `gh pr create` body is in `closesGate` and `partOfGate` in `packages/hub/src/stop-judging.ts` (design: At the claim; An agent says it's done). Where an item's criteria get their checks when no definition is handed, and how the tests tagged with a criterion's ID are found in a checkout, is in `fromCriteria` and `taggedTests` in `packages/hub/src/ask-tasks.ts`.
5. `gh pr create` goes ahead only when the thread's ask names a pull request (guard `pr-needs-ask` in `crates/deep-hook/default-rules.json`); a prompt such as "Fix <link> and open a pull request" names one.
6. A hub world needs `target/debug/deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list`. Without `deep-evidence` no definition locks, and without `deep-js-list` command checks read BLOCKED, with no error printed. Make a missing one fail `BLOCKED:` naming it.
7. Under load deep-hook may not hand a hook to the hub within its 50 ms. It then spools the hook (its stderr says `deep-hook: spooled …` or `deep-hook: could not spool …`, and the hub records it later as late). A stop it spooled goes unheld, and a call it spooled goes ahead unjudged, unless the call matches a guard that holds while the hub is late: `gh pr create` matches `pr-needs-ask`, and deep-hook then refuses the call in its own words, not the hub's ("The hub was reached but didn't answer in time, so it couldn't rule on this call", `late_denials` in `crates/deep-hook/src/holds.rs`). A test that meets any of these fails `INCONCLUSIVE:` with the load, never passes.

## What to write
A new folder `<tree>/tests/acceptance/322-redraft-6029a/`, and nothing outside it:
- One test a criterion. Neither criterion names a wrong program, so no planted test. No defensive extras.
- One planted twin a criterion, kept as lines: `twins.json` (`{"#322.<id>": ["<twin>"]}`) and `twins/<twin>/lines.json` (`{"<repo path>": [{"find": ["<whole line>", …], "wrong": ["<whole line>", …]}]}`, each `find` matching at exactly one place in the base's file; the form is in `tests/acceptance/1832/README.md`). The criterion's main test must fail on its twin, at the assertion the criterion is about. A twin must compile.
- `README.md`: the IDs, what you read, the world, what each test drives and reads, each twin and the message it fails with, the readings you chose, how to run. `tsconfig.json` like `tests/acceptance/322/tsconfig.json`. `lane.json`: `{ "alone": true, "why": "binary: …", "slow": [<test files>] }`.

Rules:
- Every assertion fails through vitest's `expect` in a test or helper of your folder; a world that couldn't be set up throws `BLOCKED: …`.
- No comments in code (ADR 0001): names say what code does. The one comment allowed is `// deadline: <why>` on a timer that only bounds a wait. Tests wait for events, never for time to pass.
- Every process gets the test's own HOME; stop only processes you started, by PID. Start hubs only through `startHub`.
- In a run record write every home folder, a test's own temp HOME too, as `~`, temp folders as `<tmp>`, and a scratch folder that spells a user name as `-Users-<name>-`. No secrets, no personal data, and no outside product's name in any text.
- Leave no file but the suite's: delete `node_modules/.vite` under your folder after a run.

## Checking your draft
- Begin every command with `cd <tree> && export PATH=~/.local/share/fnm/node-versions/v24.22.0/installation/bin:/opt/homebrew/opt/rustup/bin:$PATH && ` (Node 24.22, the version `.node-version` names).
- Type-check: `node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-6029a/tsconfig.json`.
- Run it on the base: `node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-6029a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000`. Never run it bare: no grant means not run. Run a file again only after you changed it, with `-t` for the one test. Save the last result of each test, trimmed, as `BASE-RUN.txt`, with the one-minute load while it ran.
- If a test fails because your world is wrong, fix your world. If it fails because the hub does something other than what the issue and design say, leave the test as the issue and design have it, and report it: never bend an expected value to what the hub does.
- You don't run the twins; the coordinator does. Say for each where it should fail.
- Write logs and probes only under `<logs>/`, probes as node scripts written with the Write tool and run with `node <absolute path>`. Your shell starts in another checkout of this repo, which you must not read: use absolute paths under your tree in file tools. Don't `cd` anywhere but your tree, don't `rm -rf` a path held in a variable, and start no command that could raise a permission prompt. Don't end your turn to wait on a background task: wait in the foreground with a Bash until-loop, a timeout of 600000 ms, and run the wait again if it times out.

You have 30 minutes to write, waits for the READY file and for a grant not counted. Report: the files, what each test asserts and on which surface, each twin and where it fails, the type-check and run results, and anything BLOCKED or any place where the hub differs from the issue or design.
