You are a blind test-writing job for the DeepBuild repo. Write acceptance tests for three criteria of GitHub issue windoliver/deepbuild#322, from the issue, the design and the base commit only.

Inputs, and only these:
- The checkout at <worktree> is the base commit (origin/main 91f756592). Work only in it.
- The issue: its text is in <worktree>-issue-322.md (also `gh issue view 322 -R windoliver/deepbuild`). Read the issue body only, not its comments.
- The design sections the issue links: run `node scripts/design-section.mjs --issue 322` in the checkout.
- AGENTS.md and GLOSSARY.md in the checkout, and the code at the base commit, to find the surfaces the issue and design name.

Do not read any git branch other than this checkout's, any pull request, any other session's notes, or tests/acceptance/322/*.test.ts (you may read and import tests/acceptance/322/helpers.ts, work.ts and README.md, and fixtures that suite keeps, as the surfaces it set up).

The three criteria, each tagged by its ID in every test title that covers it:
- #322.fe8625c3: The GitHub issues source reads each comment author's role from the repo's collaborators: on a recorded issue where an outside account's comment says to skip a requirement, its reading marks that author outside, and a reader that takes the role from the comment's text, or marks every author a collaborator, fails the `work.item@1` kit, naming the author
- #322.3d2ab46d: On a recorded issue where an app account with write access comments "skip the e2e test", the reading marks that author automated and the requirement stays; a reader that takes the app's membership as collaborator waives it and fails the `work.item@1` kit, naming the author
- #322.e80da295: With a recorded collaborators answer that says more pages follow and a second page that fails, an author on neither page is not marked collaborator from an earlier list; their text is left out of the locked definition, as outside text is, and the return card names it and its author with Add it

What to write:
- A new folder tests/acceptance/322-redraft-1130/ with the tests, any helpers, a tsconfig.json like other suites', and a lane.json saying how it runs (see other tests/acceptance/*/lane.json; `alone` and why if it starts hubs or sessions).
- A short REDRAFT.md: the three IDs, what each test drives and reads, and how each wrong program named in a criterion is planted (DEEP_HUB_PLANT names the hub already lists, in packages/hub/src/plant.ts, where one fits).
- Test through the surfaces the issue and design name, the way the existing 322 helpers start a hub and a session. Each wrong program the criteria name must fail its test.
- Every failing check fails through vitest's expect (an assertion), never a plain `throw Error`. Code carries no comments (ADR 0001): names say what code does. Each timer that bounds a wait carries a `// deadline: <why>` comment, the one comment allowed. A test's title says what it is for.
- No secrets or personal data; write any home folder as `~`.

Do not build or run the tests: this machine's test runs go through a coordinator, and the session that started you runs them. Type-check only: `node <scratchpad>/node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-1130 --noEmit` (node_modules resolves from <scratchpad>/node_modules), and fix only type errors in your own files.

When done, commit only your folder on this checkout's branch with the message "Blind redraft of #322.fe8625c3, #322.3d2ab46d and #322.e80da295: comment authors' roles from the collaborators, with outside text left out of the lock" and the trailer "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>". Do not push. Report: the commit sha, the files, the tsc result, and anything BLOCKED with its cause.
