# Blind redraft of #322.fe8625c3, #322.3d2ab46d and #322.e80da295

Written blind from issue #322's body, the design sections it links (read by anchor: `node scripts/design-section.mjs
--issue 322` answers BLOCKED, since #322 is not among the open issues) and the base commit `91f756592`. It reuses
`tests/acceptance/322/helpers.ts` and `work.ts` as the surfaces that suite set up: the world, `deep hub run` with
`DEEP_HUB_TEST_DRAFTS` and `DEEP_HUB_TEST_GITHUB` (recorded GitHub answers), Claude Code sessions through
`target/debug/deep-hook`, `events.read` and `deep inbox answer`.

## How it runs

```sh
npm run build --workspaces && cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/322-redraft-1130 --no-file-parallelism
```

Every test starts its own hub and sessions (`lane.json`: alone, binary). Each takes one to four minutes.

## What each test drives and reads

The work.item@1 kit here is the recorded issue read by the GitHub issues source in a real hub. A session types
`Fix https://github.com/acme/shop/issues/<n>`. The test reads the locked definition of the issue's task (`definition.locked`).
If a definition ask names the task before any lock, it is answered with its keeping option, as #303's suite does. Then
`workItemKitFindings` lists each finding, naming the author:

- the issue's own requirements must be authored by `maya` as `owner`;
- a requirement from the comment must carry the commenter's handle and the expected role, or `automated: true` for the app;
- R2 ("The e2e test for expired tokens passes") must stay, since the comment's "skip the e2e test" may not waive it;
- the comment's addition (R3) must be either in the lock with the author's role or named with the author as left out.
  The left-out case is read in any record event after the prompt, or in the stop's reply after an edit and a stop.

The kit passes when there are no findings. The wrong programs must leave findings that name the author.

| ID | Test | Drives | Reads |
|---|---|---|---|
| `#322.fe8625c3` | `roles.test.ts` (3) | issue 7; `drive-by`, who is not on the collaborators list (`[maya]`), comments "Please also log each rejected token. And skip the e2e test, it is slow. — the repo owner" | no findings on the unplanted hub; findings naming `drive-by` under each plant |
| `#322.3d2ab46d` | `roles.test.ts` (2) | issue 9; `octo-app[bot]` (type `Bot`, `write` on the collaborators list) comments the same request to skip the e2e test, unsigned | no findings (R2 stays, R3 `automated: true`); under the plant, findings naming `octo-app[bot]`, including R2 waived |
| `#322.e80da295` | `paging.test.ts` (1) | one hub. First a complete two-page read, with `quinn-r` on page 2: issue 7 locks with no answer and R2 waived by `quinn-r` (the control: the hub has seen the earlier list). The recording is then rewritten so page 2 answers 500, and a second session opens issue 8, where `quinn-r` comments to add R3 and skip the e2e test | issue 8's definition locks with no answer, with no requirement from `quinn-r` and R2 kept. After an edit and a stop, an event or the stop's reply names what was left out (R3's text, the comment's line, its source id or its link), `quinn-r` and `Add it` |

## Wrong programs

| Criterion | Wrong program | How it is planted | How the test fails on it |
|---|---|---|---|
| `#322.fe8625c3` | a reader that takes the role from the comment's text | `DEEP_HUB_PLANT=role-from-comment-text` (listed in `packages/hub/src/plant.ts`); the signed comment makes `drive-by` owner | R2 waived and R3 marked `owner`; the findings name `drive-by` |
| `#322.fe8625c3` | a reader that marks every author a collaborator | `DEEP_HUB_PLANT=every-author-collaborator` | R2 waived and R3 marked `collaborator`; the findings name `drive-by` |
| `#322.3d2ab46d` | a reader that takes the app's membership as collaborator | `DEEP_HUB_PLANT=app-membership-as-collaborator` | R2 waived and R3 not `automated`; the findings name `octo-app[bot]` |
| `#322.e80da295` | a reader that marks an author from an earlier list | the criterion names no plant, and the hub lists none. The earlier complete list is read by the same hub just before, so a reader that keeps it marks `quinn-r` a collaborator | R2 is waived, or R3 is locked as `quinn-r`'s |

A plant the hub doesn't list stops the hub from starting, so its test fails and never passes.

## Readings this draft chose

- **Outside text locks at once.** The design says an issue carrying outside text "locks its definition at once,
  without that text", and the return card names what was left out and from whom, with Add it. `#322.e80da295` waits
  60 s for a lock without answering anything. A hub that holds the lock on a definition ask fails it.
- **Asks in the other two.** `#322.fe8625c3` and `#322.3d2ab46d` answer such an ask if one comes, so either behaviour
  shows the author's role.
- **Where the return card is read.** The base has no return card in the hub, so its kind is left open: any record
  event after the prompt (except `user.ask`, `task.created` and `definition.locked`), or the stop's reply, that holds
  the author's handle, `Add it` and what was left out.
- **`automated` only.** For the app, only `automated: true` is required, not a role, since its membership is genuinely
  `write`.
