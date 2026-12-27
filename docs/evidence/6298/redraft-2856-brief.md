The brief each of the two blind jobs of 2026-12-25 was given, with its folders shortened: `<R>` is the folder that held
both jobs' files, and `<j>` is `a` or `b`. `run.sh` waits for the base's programs, takes a place in the machine's shared
line and runs the job's one file there.

---

You are a blind test-writing job for the DeepBuild repo. Write the acceptance test for one criterion of GitHub issue #2856, from the issue, the design and the base commit only.

## Inputs, and only these
- Your checkout: `<R>/tree-<j>`. It is an export of the base commit (main at 82944da9d0) with no git history, with `node_modules`, every package's `dist` and the web player's built files already in place. The tests this repo already holds for #2856, and their evidence, were left out. Work only in your checkout.
- The issue's text: `<R>/issue-2856.md`.
- The design, printed one section at a time from your checkout: `node scripts/design-section.mjs "docs/canvas-primitives.md#export-web-player"` and `node scripts/design-section.mjs "docs/canvas-primitives.md#seam-and-backend"`, and `node scripts/design-section.mjs "docs/technical-design.md#dogfooding"`. Read what the criterion needs.
- `AGENTS.md` and `GLOSSARY.md` in your checkout.
- Helpers you may import and must not edit: `tests/acceptance/172/helpers.ts` (the lab and its 600-step track, its web export through `deep-show run`, the test server, headless Chrome with WebGPU and its DevTools connection), `tests/acceptance/169/helpers.ts`, `tests/acceptance/533/helpers.ts`. Read other suites' files only for their form.
- The code at the base, to find the surfaces the issue and the design name.

Don't read GitHub, any git repository, any other checkout of this repo, any other folder of this machine, or any session's notes or memory files. If your context already shows commit titles or notes from elsewhere, don't use them, and say in the README that you saw them.

## The criterion, tagged by its ID in the title of every test that covers it
- `#2856.4a55999e` (AC1): On #172's lab fixture with its 600-step track, a test shim makes the core's frame call throw at step 300. By the next display frame `paused` reads true and the page shows one `stopped` notice naming step 300 and the shim's message. `ended` hasn't fired, and in the 5 s after, the page asks for 0 animation callbacks. `probe()` answers with `stopped` naming step 300. On the merge base `paused` reads false and no notice shows, and this test fails. A planted player that catches the failure and plays on fails, naming the step

## Facts about the base (not in the issue)
1. The issue's work has long landed: your base is main as it is today. Where the criterion speaks of the merge base, it means the program before that work.
2. The planted player the criterion names stands in the product: `deep-show run`'s scenario takes it by name in its `planted` key (`crates/deep-show/src/export.rs`).
3. `deep-show` embeds the web player, so an exported page holds `crates/deep-player/web/element.js` and one set of `crates/deep-player/web/dist/<set>/`. The files under `dist/` come from a build, and every rebuild may write them differently. Nothing in the test may rest on something there that a rebuild can change while the criterion's behaviour stays as it is.
4. `node scripts/wait-ratchet.mjs` counts a new folder's fixed waits from zero. A timer that only bounds a wait is allowed with `// deadline: <why>` on it. The criterion's 5 s is a stretch the test really has to watch.
5. A page exported from the lab takes a minute or more to come out of `deep-show run` in a debug build.

## What to write
A new folder `<R>/tree-<j>/tests/acceptance/2856-redraft-<j>/`, and nothing outside it:
- One test file, `stopped.test.ts`, with two tests: the criterion on the untouched export, and the same judgement on the planted player, which has to fail it naming step 300. The smallest real surface that shows it. No defensive extras.
- `README.md`, short: the ID, what you read, the world, what each test drives and reads, the wrong program and what it fails with, the readings you chose, how to run. `tsconfig.json` like `tests/acceptance/322-redraft-a/tsconfig.json`. `lane.json`: `{ "alone": true, "why": "binary: …", "slow": ["stopped.test.ts"] }`.

Rules:
- Every judgement fails through vitest's `expect` in a test or helper of your folder. A world that couldn't be set up throws `BLOCKED: …`. Nothing missing or unrun passes. If the shim never threw, that is `BLOCKED`, not a verdict on the player.
- Expected values come from the issue and the design, never from what the player happens to do.
- No comments in code (ADR 0001): names say what code does. The one comment allowed is `// deadline: <why>` on a timer that only bounds a wait.
- No `sleep`, no fixed wait and no folder watch. No clock difference inside an `expect`.
- Stop only processes you started, by PID, never by name or port and never by a PID you read from `ps` or a table.
- In a run record write every home folder as `~` and temp folders as `<tmp>`. No secrets, no personal data, and no outside product's name but the browser's own.
- Leave no file but the suite's: delete `node_modules` under your folder after a run.

## Checking your draft
- Type-check, from your checkout: `node node_modules/typescript/bin/tsc -p tests/acceptance/2856-redraft-<j>/tsconfig.json`.
- Run it on the base only through `zsh <R>/run.sh <j> stopped.test.ts`, which takes a place in the machine's shared line and waits for it. The base's programs are still being built when you start, and the script waits for them. Start it in the background with its output sent to a file under `<R>/work-<j>/`, then wait for its exit in the foreground with an until-loop (tool timeout 600000 ms, run the loop again if it times out). No turn in the line means not run.
- Run the file again only after you changed it. Save the last result, trimmed, as `BASE-RUN.txt` in your folder.
- If a test fails because your world is wrong, fix your world. If it fails because the player does something other than what the issue and the design say, leave the test as they have it, and report it. Never bend an expected value to what the player does.
- Write logs and probes only under `<R>/work-<j>/`. Your shell starts in another checkout of this repo, which you must not read: begin every command with `cd <R>/tree-<j> && `, and use absolute paths under your checkout in file tools. Don't `rm -rf` a path held in a variable, start no command that could raise a permission prompt, and make no git commit: the coordinator takes your folder as it is. To give up a command you started, stop its background task. Never end your turn to wait: wait in the foreground.

You have 30 minutes to write. Waiting for the build and the line isn't counted. Report: the files; what each test asserts and on which surface; what the planted player's failure reads; the type-check and run results; and anything BLOCKED, or any place where the player differs from the issue or the design.
