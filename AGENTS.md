# Rules for agents working in this repo

Read the design sections your issue links before edits. `node scripts/design-section.mjs --issue <n>` prints them. `--issue` counts their tokens on its last line, and past 25,000 it prints each section's outline in place of its text, where `--all` prints the text. Keep this file under one page. Delegates follow these rules. Before delivery, review requirement → change → proof mappings; disclose deviations and unrun checks.

## The four invariants

These hold in the core and every extension:

1. An agent's word is never evidence. Only check results are.
2. Nothing missing or unrun passes. It's `BLOCKED`, `INVALID` or `INCONCLUSIVE`, never `PASS`.
3. Agents can't change checks or decisions.
4. A person sees only what needs a person, and never the same question twice.

## Proof

- Acceptance tests live in `tests/acceptance/<issue>/`: a job that sees only the issue, the design and the base commit writes them with the issue's expected values, through surfaces those name, with no comments: a test's title says what it is for, a helper's name what it does. Before writing a test it states each criterion's surface, expected value and wrong program; one it cannot state it reports `BLOCKED` to its parent with the question, once, and drafts the others: an answer reaches it only through the issue. It runs in its own worktree at the base commit while the implementation proceeds, and must finish before verification, not before coding. It has 30 minutes: one or two tests a criterion and that criterion's planted twin, the smallest real surface first, no defensive extras. A criterion for a budget, for a reading only a Mac gives or for a live agent gets a test file of its own, apart from the tests any machine runs. Never edit one; a dispute goes to that job's blind redraft (design: Dogfooding). A new suite or redraft folder says how it runs in its own `lane.json` (alone, why, and its timed and slow files), never in `scripts/lanes-lists.mjs`.
- Every behavior fix starts with a test failing for the expected reason. Commit it first only when authorized; otherwise save failing output and leave changes uncommitted. Make it pass unchanged.
- Reuse sufficient tests; add one only for required behavior or a regression existing coverage misses. It must fail on a wrong program as its criterion names (the merge base or a reverted fix for a fix; a planted twin or a mutant for new code), or it proves nothing.
- Test behavior, not implementation. A test that would still pass if every function it calls returned nothing is not a test; rewrite or delete it.
- Use the smallest test on real components: end-to-end for what users see, fast tests for logic, property tests for parsers and numbers. Mock only at boundaries you don't own.
- Never edit, skip, weaken, special-case, re-record or delete failing tests, goldens or checks to finish, or retry until green; change one that covers a criterion only by an approved proposal. If they can't pass, stop and report `BLOCKED`.
- Run relevant checks once per meaningful change, and after a correction only the ones it reaches: name the corrected paths and cite the earlier run for the rest. Full preflight needs a task or release reason. Docs-only edits need diff review, not code tests.
- Run the tests your change adds or edits and those beside the code it changes, not whole neighbouring suites. Rerun a failing file once at the merge base: failing there too, it is main's, listed and not proven. Further suites are the main watch's and the release preflight's: don't run or cite a full `affected.mjs` run (`--list` shows its reach).
- A PR that changes the canvas or the app carries screenshots or a video recorded from the real app, before and after. Judge them yourself first: fix what they show is wrong and record again. Then post them on the PR and show them to the owner in the report.
- Pictures and recordings never enter main's tree: `node scripts/evidence-media.mjs push <n> <file>…` puts them on `refs/evidence/<n>` and lists them in `docs/evidence/<n>/media.json`, and the PR links each by the commit it prints.
- A PR says `Closes #n` only when every acceptance criterion in the issue is proven. Otherwise it says `Part of #n` and lists what's open.

## Delivery

- An issue is one task: work until its PR is open, mergeable on main's head, and the issue is closed or names what's still open. Committing, pushing, opening the PR and merging main once are part of it; don't wait to be asked.
- Close every gap you can, both those you find along the way and those found before reporting: run what's unrun, fix what fails. A gap outside the issue goes in the same PR when it is small; otherwise it becomes a follow-up issue. Report once, listing only what needs a person.
- Testing a change takes at most an hour, waits for a grant and any run on the merge base included. Until 2027-02-01 a proof whose issue lists more than 20 wrong programs gets a minute more for each one past 20, up to two hours for the proof. Stop what still runs then, by PID, and report it `INCONCLUSIVE` by name; don't wait longer or run it again to finish. A lint finding that names no file you changed is main's: list it, don't prove it.
- A budget or timing criterion is best effort under load: take one reading without waiting for a timed grant or a quiet machine, and record it with the load. If it reads `INCONCLUSIVE`, leave its box unticked, say `Part of #n`, and close the issue on its other criteria.
- A taste criterion ("Shown to you") is delegated: judge the run's pictures, record the call as the owner's delegation and attach them to the PR. The owner overrules by reopening.

## Machine and safety

- Never kill processes by name or port. Stop only processes you started, by PID.
- Builds run under `scripts/lease`, tests under `node scripts/throttle.mjs test --wait <min> --`. Each waits for its grant itself: start a long one in the background and wait for its exit notice, never loop on the load, `ps` or the throttle's table. No grant in the wait means not run, never run bare.
- Never write hooks into a repo's settings; this project installs hooks at user level only.
- No CI on push or pull request. Checks run locally; everything runs once at release through preflight.
- No secrets or personal data in code, fixtures, logs, run records or evidence. Redact; write every home folder, a test's own HOME too, as `~`, and check with `node scripts/repo-rules.mjs`.
- Ported code keeps its license notice in the receiving file. Never port GPL code.

## Scope and simplicity

- Name things by their real names in [GLOSSARY.md](GLOSSARY.md), never by a word it lists to avoid.
- Keep the core to the record, gates, asks and adapters. Explain why an extension cannot meet any proposed addition.
- One PR per issue, under about 400 handwritten lines or explain why it cannot split. Note unrelated findings separately.
- Map changes, tests and tools to requirements or regression protection this change needs. Never drop or move criteria without user approval.
- Delete your additions whose removal changes neither required behavior nor proof, and code your change leaves without a caller; revert unrelated edits. Preserve others' code and work and required failing checks.
- No option, flag, fallback, config key, dependency, export or duplicate test the task doesn't need.
- Add a shared abstraction only when two callers need it now.
- Write no comments: names say what code does, and a decision goes in `docs/adr/` ([0001](docs/adr/0001-code-carries-no-comments.md)). The comment ratchet only goes down.
- Reach a module only through its public entry. No import cycles, and the core never imports an extension.
