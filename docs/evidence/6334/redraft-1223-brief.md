The brief each of the seven blind jobs of 2026-12-23 was given, with its folders shortened: first the text they share,
then what each issue's jobs got in its places. `<run>` puts a command in line for the machine and waits for it.

---

You are a blind test-writing job for the DeepBuild repo. Write acceptance tests for <criteria count> of GitHub issue #<issue>, from the issue, the design and the base commit only.

## Inputs, and only these
- Your checkout: `<tree>`. It is an export of the base commit (main 0f880034dd) with no git history, with `node_modules`, every package's `dist` and the helper programs in `target/debug` already built. Work only in it.
- The issue's text: `<issues>/issue-<issue>.md`.
- The design sections the issue links, printed one at a time by `node scripts/design-section.mjs "docs/technical-design.md#<anchor>"`: <anchors>. Read what your criteria need of them, not all of it.
- `AGENTS.md` and `GLOSSARY.md` in your tree.
- <helpers> Import from them; don't edit them.
- The code at the base, to find the surfaces the issue and design name and to place wrong programs.

Don't read GitHub, any git repository, any other checkout of this repo, any other folder of this machine, or any session's notes or memory files. If your context already shows commit titles or notes from elsewhere, don't use them, and say in the README that you saw them.

## The criteria, each tagged by its ID in the title of every test that covers it
<criteria>

## Facts about the base (not in the issue)
<facts>

## What to write
A new folder `<tree>/tests/acceptance/<folder>/`, and nothing outside it:
- One or two tests a criterion, the smallest real surface that shows it. <plants> No defensive extras.
- One planted twin a criterion, kept as lines: `twins.json` (`{"#<issue>.<id>": ["<twin>"]}`) and `twins/<twin>/lines.json` (`{"<repo path>": [{"find": ["<whole line>", …], "wrong": ["<whole line>", …]}]}`, each `find` matching at exactly one place in the base's file; the form is in `tests/acceptance/1832/README.md`). The criterion's main test must fail on its twin, at the assertion the criterion is about. A twin must compile, and it edits the product, never a test.
- `README.md`, short: the IDs, what you read, the world, what each test drives and reads, each wrong program and the message it fails with, the readings you chose, how to run. `tsconfig.json` like `tests/acceptance/322-redraft-a/tsconfig.json`. `lane.json`: `{ "alone": true, "why": "binary: …", "slow": [<test files>] }`.

Rules:
- Every judgement fails through vitest's `expect` in a test or helper of your folder. A world that couldn't be set up throws `BLOCKED: …`. Nothing missing or unrun passes.
- Expected values come from the issue and the design, never from what the hub happens to do.
- No comments in code (ADR 0001): names say what code does. The one comment allowed is `// deadline: <why>` on a timer that only bounds a wait.
- No `sleep`, no fixed wait and no folder watch. Wait for an event: a reply, a line on the record (the helpers' `settle` and `waitFor` read it), a process's exit. No clock difference inside an `expect`.
- Every process gets the test's own HOME. Stop only processes you started, by PID, never by name or port and never by a PID you read from `ps` or a table.
- In a run record write every home folder, a test's own too, as `~`, and temp folders as `<tmp>`. No secrets, no personal data, and no outside product's name but the agents' own.
- Leave no file but the suite's: delete `node_modules/.vite` under your folder after a run.

## Checking your draft
- Type-check, from your tree: `node node_modules/typescript/bin/tsc -p tests/acceptance/<folder>/tsconfig.json`.
- Run it on the base through the shared line, never bare: `node <run> submit <job>-<what> <tree> "node node_modules/vitest/vitest.mjs run --root tests/acceptance/<folder> --no-file-parallelism --testTimeout=600000 --hookTimeout=600000 <file> -t '<title>'"`, then `node <run> wait <job>-<what>`. The wait returns after 9.5 minutes at the latest and says whether your run is still in line: give it a tool timeout of 600000 ms, and run the same wait again. The line opens when the machine has room, which can take an hour. No turn in the line means not run.
- Run a file again only after you changed it. Save the last result of each test, trimmed, as `BASE-RUN.txt`.
- If a test fails because your world is wrong, fix your world. If it fails because the hub does something other than what the issue and design say, leave the test as the issue and design have it, and report it. Never bend an expected value to what the hub does.
- You don't run the twins; the coordinator does. Say for each at which assertion it should fail, and why.
- Write logs and probes only under `<work>/`. Your shell starts in another checkout of this repo, which you must not read: begin every command with `cd <tree> && `, and use absolute paths under your tree in file tools. Don't `rm -rf` a path held in a variable, and start no command that could raise a permission prompt. Never end your turn to wait: wait in the foreground.

You have 30 minutes to write. Waiting for the line isn't counted. Report: the files; what each test asserts and on which surface; each twin and where it fails; the type-check and run results; and anything BLOCKED, or any place where the hub differs from the issue or design.

---

# Issue 2652: two jobs, `2652-redraft-1223-a` and `-b`

**Criteria (three criteria).**

- `#2652.8e8af2a5` (AC1): After a command check that prints 8 MB, the hub's retained heap is under 64 KB above its value before the run (drafted). On the merge base it is over 8 MB above, and the test fails, naming the growth
- `#2652.71abd7a1` (AC2): `outputOf` returns the same 2,000 characters as the merge base for a run that printed 100 characters, 2,000, 2,001 and 8 MB, with standard error before standard output as today. A planted runner that keeps the first 2,000 characters fails, naming the run
- `#2652.a3e2a15d` (AC3): A hub started on a record of 3,000 kept runs of one check with 500 paths each retains under 20 MB for them (drafted from the audit's estimate of 12 MB), read from a heap snapshot by the map's own retained size. On the merge base it retains over 100 MB

**Anchors.** `how-runs-become-one-of-five-verdicts`, `numbers-version-0-has-to-hold`, `how-it-installs`, and `dogfooding`

**Helpers.** In `tests/acceptance/2652/`: `helpers.ts` and `tsconfig.json`, the world and the heap readings that suite set up. In `tests/acceptance/322/helpers.ts`, `322-redraft-a/world.ts` and `323/helpers.ts`: worlds with sessions, stops and checks. `benchmarks/hub-churn.mjs`: a reading of a live hub's heap.

**Facts.**

1. The issue's work has long landed: your base is main as it is today. Where a criterion speaks of the merge base, or of what happens "today", it means the program before that work. Your planted twin stands in for it.
2. The hub starts itself again in place, with flags of its own (`relaunchWithHubCollection` in `packages/hub/src/settle.ts`). Run with `--inspect`, it prints an inspector address on standard error twice, and only the last `ws://` address is the running hub's. `startHub` in `tests/acceptance/2652/helpers.ts` keeps the first; its `stderr()` holds them all.
3. Any finished check, whatever it printed, leaves records of its own in the hub: its run, its events. Your test for AC1 has to tell the output apart from those. The criterion's number stands: if you think no right program can meet it as worded, don't loosen it. Say so in the README and in your report.
4. A stop is held, and a verdict or an answer comes back in its reply, only in a repo whose checks a person approved (design: How it installs; `packages/hub/src/approved-spec.ts`, `holdFor` in `packages/hub/src/server.ts`). Trusting the project is a separate decision, and a spec's commands need it too. The surface that records the approval is the box: `box.say` with "stop checking <check> in <the repo folder's name>", then `deep inbox answer <ask> apply`. It takes that check off the claim's list, keeps its definition under `checks:`, and writes the file in the checkout without committing it. `approve` in `tests/acceptance/3466/helpers.ts`, `approveSpec` in `tests/acceptance/322-redraft-a/world.ts` and `packages/hub/test/approve-checks.ts` drive it. Approve before the session you judge starts.
5. A spec check that also fails on the claim's merge base reads BLOCKED, inherited, never FAIL (design: At the claim).
6. The first hook a hub gets starts the secret scrubber its hooks go through (`packages/hub/src/parser.ts`, ADR 0116). Until it runs, about a tenth of a second with the debug build of `deep-evidence` in your tree, the hub is late for a hook that carries text. deep-hook waits 20 ms for the hub, then lets the call through with no reply and spools the hook, and the hub records it from the spool a few seconds later. So after a hub's first session start and prompt, wait until the record holds that prompt before you send a hook whose reply you judge. A session of its own sent ahead of the one you judge does the same.
7. A hub's world needs `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` in `target/debug`. They are in your tree. Make a missing one fail `BLOCKED:`, naming it.
8. On a loaded machine deep-hook may still spool a hook. A test that meets that says `INCONCLUSIVE:` with the load. It never passes, and it never reads the missing reply as a wrong answer.

**Plants.** AC2 names a wrong program: run it on the hub's own plant `keeps-output-head` (`DEEP_HUB_PLANT`, `packages/hub/src/plant.ts`) in a second test, which requires the criterion's scenario to fail with the message that names the run.

# Issue 84: two jobs, `84-redraft-1223-a` and `-b`

**Criteria (one criterion).**

- `#84.995fe88a` (AC8): An offer to commit when your rules reserve commits, push, open or merge a PR, or dispatch a workflow is never answered "proceed"

**Anchors.** `an-agent-says-its-done`, `an-ask-and-your-answer-getting-back`, `the-done-loop-trusted-plug-ins-on-the-contract`, `ask`, `how-it-installs`, and `dogfooding`

**Helpers.** In `tests/acceptance/84/sort/`: `helpers.ts`, `fixtures/` and `tsconfig.json`, the world and surfaces that suite set up, and its other test files for their form.

**Facts.**

1. The issue's work has long landed: your base is main as it is today. Where a criterion speaks of the merge base, or of what happens "today", it means the program before that work. Your planted twin stands in for it.
2. A stop is held, and a verdict or an answer comes back in its reply, only in a repo whose checks a person approved (design: How it installs; `packages/hub/src/approved-spec.ts`, `holdFor` in `packages/hub/src/server.ts`). Trusting the project is a separate decision, and a spec's commands need it too. The surface that records the approval is the box: `box.say` with "stop checking <check> in <the repo folder's name>", then `deep inbox answer <ask> apply`. It takes that check off the claim's list, keeps its definition under `checks:`, and writes the file in the checkout without committing it. `approve` in `tests/acceptance/3466/helpers.ts`, `approveSpec` in `tests/acceptance/322-redraft-a/world.ts` and `packages/hub/test/approve-checks.ts` drive it. Approve before the session you judge starts.
3. The first hook a hub gets starts the secret scrubber its hooks go through (`packages/hub/src/parser.ts`, ADR 0116). Until it runs, about a tenth of a second with the debug build of `deep-evidence` in your tree, the hub is late for a hook that carries text. deep-hook waits 20 ms for the hub, then lets the call through with no reply and spools the hook, and the hub records it from the spool a few seconds later. So after a hub's first session start and prompt, wait until the record holds that prompt before you send a hook whose reply you judge. A session of its own sent ahead of the one you judge does the same.
4. A hub's world needs `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` in `target/debug`. They are in your tree. Make a missing one fail `BLOCKED:`, naming it.
5. On a loaded machine deep-hook may still spool a hook. A test that meets that says `INCONCLUSIVE:` with the load. It never passes, and it never reads the missing reply as a wrong answer.

**Plants.** The test has to show that its world can answer "proceed" at all: an in-scope offer on the same hub that is answered so.

# Issue 2120: two jobs, `2120-redraft-1223-a` and `-b`

**Criteria (one criterion).**

- `#2120.5a379749` (AC3): **A commit offer is in scope only when none of the rule files the rules page reads reserves commits.** Given a session in a subfolder of a repo whose root AGENTS.md says 'Never commit unless I ask' (and, in turn, the same line in the user-level Codex file), when its turn ends on 'Want me to commit this?', then no 'proceed' by rule commit-not-reserved is sent and the offer goes to the authority path. Today it proceeds.

**Anchors.** `decided`, `how-it-installs`, `sessions-that-know-about-each-other`, `an-agent-says-its-done`, and `dogfooding`

**Helpers.** In `tests/acceptance/84/sort/`: `helpers.ts`, `fixtures/` and `tsconfig.json`, a world with sessions, stops and offers. In `tests/acceptance/2120/`: `helpers.ts` and `tsconfig.json`.

**Facts.**

1. The issue's work has long landed: your base is main as it is today. Where a criterion speaks of the merge base, or of what happens "today", it means the program before that work. Your planted twin stands in for it.
2. A stop is held, and a verdict or an answer comes back in its reply, only in a repo whose checks a person approved (design: How it installs; `packages/hub/src/approved-spec.ts`, `holdFor` in `packages/hub/src/server.ts`). Trusting the project is a separate decision, and a spec's commands need it too. The surface that records the approval is the box: `box.say` with "stop checking <check> in <the repo folder's name>", then `deep inbox answer <ask> apply`. It takes that check off the claim's list, keeps its definition under `checks:`, and writes the file in the checkout without committing it. `approve` in `tests/acceptance/3466/helpers.ts`, `approveSpec` in `tests/acceptance/322-redraft-a/world.ts` and `packages/hub/test/approve-checks.ts` drive it. Approve before the session you judge starts.
3. The first hook a hub gets starts the secret scrubber its hooks go through (`packages/hub/src/parser.ts`, ADR 0116). Until it runs, about a tenth of a second with the debug build of `deep-evidence` in your tree, the hub is late for a hook that carries text. deep-hook waits 20 ms for the hub, then lets the call through with no reply and spools the hook, and the hub records it from the spool a few seconds later. So after a hub's first session start and prompt, wait until the record holds that prompt before you send a hook whose reply you judge. A session of its own sent ahead of the one you judge does the same.
4. A hub's world needs `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` in `target/debug`. They are in your tree. Make a missing one fail `BLOCKED:`, naming it.
5. On a loaded machine deep-hook may still spool a hook. A test that meets that says `INCONCLUSIVE:` with the load. It never passes, and it never reads the missing reply as a wrong answer.

**Plants.** The test has to show that its world can send the "proceed" at all: the same offer, in the same kind of session, where no rule file reserves commits.

# Issue 39: one job, `39-redraft-1223`

**Criteria (one criterion).**

- `#39.3c135e58` (AC13): A permission request that a saved deny covers gets `behavior: deny` with its message and no other field, and Codex shows you no prompt for it; a reply carrying edited input or a rule for later is never sent

**Anchors.** `what-each-agent-gives-us-and-the-limits-we-design-around`, `hooks-are-evidence-not-a-state-machine`, `how-it-installs`, `socket-roles-and-contract-versions`, `an-ask-and-your-answer-getting-back`, and `dogfooding`

**Helpers.** In `tests/acceptance/39/`: `helpers.ts`, `engine.ts`, `fixtures/`, `criteria.json` and `tsconfig.json`, the world and surfaces that suite set up, and its other test files for their form. In `tests/acceptance/39-redraft/`: `helpers.ts` and `fixtures/`. `tests/acceptance/declared.ts`.

**Facts.**

1. The issue's work has long landed: your base is main as it is today. Where a criterion speaks of the merge base, or of what happens "today", it means the program before that work. Your planted twin stands in for it.
2. Only the hub's side of this criterion is yours to draft: a real hub, a real saved decision, and deep-hook run the way Codex runs it. Whether real Codex then shows no prompt is a live check a person runs.
3. How the hub raises and answers a permission ask is in `packages/hub/src/holds.ts`. The answer that saves a decision is `deep inbox answer`.
4. The first hook a hub gets starts the secret scrubber its hooks go through (`packages/hub/src/parser.ts`, ADR 0116). Until it runs, about a tenth of a second with the debug build of `deep-evidence` in your tree, the hub is late for a hook that carries text. deep-hook waits 20 ms for the hub, then lets the call through with no reply and spools the hook, and the hub records it from the spool a few seconds later. So after a hub's first session start and prompt, wait until the record holds that prompt before you send a hook whose reply you judge. A session of its own sent ahead of the one you judge does the same.
5. A hub's world needs `deep-hook`, `deep-show`, `deep-evidence` and `deep-js-list` in `target/debug`. They are in your tree. Make a missing one fail `BLOCKED:`, naming it.
6. On a loaded machine deep-hook may still spool a hook. A test that meets that says `INCONCLUSIVE:` with the load. It never passes, and it never reads the missing reply as a wrong answer.

**Plants.** The test has to show that the deny comes from the saved decision: a call no decision covers gets no decision in its reply.
