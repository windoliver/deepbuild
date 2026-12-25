# 0135: The hub pushes what a work run's session commits

Status: accepted (follow-up to the agentic audit of 2026-12-22, [report](../../reports/uiux-agentic-audit-2026-12-22.md)).

Decisions in `packages/hub/src/work.ts`, `settle`, `turnEnded` and `push`, `packages/hub/src/landing.ts`, `pushAndOpen`, `packages/hub/src/starts.ts`, `asAgent`, `packages/hub/src/forge-port.ts`, `authEnv`, `packages/hub/src/status.ts`, `newestClaims` and `sessionFacts`, `packages/hub/src/holds.ts`, `workOf`, and `packages/hub/src/session-flags.ts`, `appended`.

A session that `deep work` starts was told to push its branch and open a pull request. It can't: its sandbox reaches no host, and your forge login is kept out of its environment. Its issue read "working" for good and nothing landed.

- **The session commits, the hub pushes and opens the pull request.** The sandbox stays closed. Letting the session push would have put the forge's host and a token inside each agent's sandbox.
- **It waits until the turn is really over.** The gate has answered the stop and let it go. No claim is still being made for it, no check of that claim is being set up, queued or running, and no wake-up or background work is still to come; that last wait ends after 30 minutes. A session the hub has just woken, because a slow check failed after its turn ended, has ten seconds to begin. An earlier attempt's verdict doesn't end a later one that is still being checked.
- **Events count in the order they happened.** A hook the hub answers late is recorded after the ones that followed it. A call recorded after its turn's stop made the turn look unfinished, and the issue read "working" for good; a stop recorded after the next turn began would have had a running session's work pushed. The newest event is now the one that happened last, by its hook's own clock.
- **A turn that died on an error isn't pushed.** The hub waits ten minutes, the time in which it continues such a session by itself, and then ends the attempt with the error's name. Where the error is one you clear (a sign-in, a spent plan window), it waits for you.
- **Only what the agent committed is pushed.** The hub never commits for it. A turn that ends with nothing committed, or with a work-in-progress commit on the branch, ends the attempt. The next one goes on in the same worktree, and its brief names the reason.
- **A push replaces only what the hub has seen.** It is `--force-with-lease --force-if-includes`, so a later attempt may amend a commit that was pushed before. A commit someone else pushed to the branch is never overwritten.
- **It uses the agents' app, or else your login.** The app's token is made for that one push and revoked after it. Without an app the push and the pull request are in your name, as landings are. Where an app is named and the forge gives it no token, nothing is pushed: it never falls back to you. `session.pushed` names the session, its run and who approved it.
- **Git signs in to GitHub with a user name and the token as its password.** GitHub takes `Authorization: Bearer` on its API and refuses it for git, so every git call the hub signed in to GitHub over https failed: a landing's fetch, its push, a revert, a new project's first push. All of them now share `authEnv`.
- **Your answer counts for the run's later attempts at that issue.** An attempt that asks ends, and a new session goes on. The hub would have asked you the same again. Your yes or no now stands for each later attempt of that run at that issue, and for no other issue's.
- **A refusal is said, not asked.** The issue's row gives the forge's own words, the attempt keeps its slot, and the hub tries again every 30 seconds.
- **A pull request that already holds the branch is left as it is, open or closed.** A change you closed isn't opened again until the branch has a new commit.
- **An attempt ends once the record says its change landed,** whichever landing round did it. A landing round that couldn't run is tried again after 30 seconds.
- **Its session's row says what became of the commit.** The hub starts such a session, so its prompt is no request of yours: it opens no task, and no check answers its stop. The row said that it waits for a task by the session's own ID. It now says that nothing has checked the work yet, and once the commit lands it reads PASS and names the pull request. Once a landing round has judged the commit, the row no longer says that it isn't shared yet. A landing judges as a session of its own, which is the hub's bookkeeping and has no row.

## Known limits

- A session that can't be woken, or that begins later than that, has the change whose slow check failed pushed and judged once more. So may one whose stop the hub didn't hold because its hooks came late. Either still lands only on its PASS.
- A hub that restarts within seconds of its own push records that push as one no gate judged, and writes no `session.pushed` for it.
- With an `ssh` origin git signs in with your key, also where an agents' app is named. The pull request is still the app's.
