# #29: head trust from `push.record@1` readings, and the reading's kit

Blind acceptance tests for five of #29's criteria (13 to 17), written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29 as saved for this job (Scope bullets on head trust and the `push.record@1` kit; criteria 13 to 17);
  `AGENTS.md`; `docs/technical-design.md` (the extension-slot table row for `push.record@1`, the github extension's row,
  Threats: Untrusted PR heads); `tests/acceptance/1832/README.md` (line twins) and `tests/acceptance/28-ids-runs/`
  (folder shape). Product code at the base: `packages/gate/src/head.ts`, `packages/github/src/pushes.ts`,
  `packages/github/src/delivery.ts` (`openGitHub`, `trusted`), `packages/github/src/rest.ts`,
  `packages/hub/src/landing-judge.ts`, and the callers in `packages/hub/src/core.ts` (`openGitHub`),
  `stop-judging.ts` (`refuseUntrusted` before a run outside the sandbox) and `landing.ts`. No test of another folder,
  PR, branch or issue comment was read, and none of `tests/acceptance/29/` beyond the harness's import lines.
- No harness file of `tests/acceptance/29/` is imported: `world.ts` here holds its own git, temp-folder and forge helpers.
  Nothing in it decides trust: every answer comes from product code. Its folders sit under the OS temp folder and go
  after each test; the stand-in GitHub server listens on 127.0.0.1 only and is closed by the test that opened it; no
  network, no credentials, no model. `world()` opens the github extension as the hub's core does, with `yours` as
  `github.yours`, and the hub's `LandingJudge` over it with the project trusted; `refusal()` is
  `LandingJudge.refuseUntrusted`'s message, or null when it lets the run out of the sandbox. No source file here
  carries comments (the comment ratchet's ceiling for a new file is 0).

## The surface and its production callers

| Surface | What the tests drive | Production caller |
|---|---|---|
| `openGitHub(...).trusted(repo, cwd, sha, landing)` (`@deepbuild/github`) | built as the hub's core builds it (`core.ts` `openGitHub`), over a stand-in for GitHub's REST API on 127.0.0.1 (`/user`, `/repos/{r}`, `/activity`, `/compare`, `/pulls`) and a stand-in record that answers which commits sessions recorded | `LandingJudge.trusts` → `services.github.trusted` (hub), and the github extension's own status post |
| `LandingJudge.refuseUntrusted(landsOn)` (hub) | built with `services.github` = the `openGitHub` above, project trusted | `StopJudging` (`stop-judging.ts`) calls it before any run outside the sandbox or on a stack; it throws `untrusted head: … so nothing of it leaves the sandbox or gets your credentials` and marks the landing `untrusted: 'head'` |
| `headTrust`, `runPushRecordKit`, `pushRecordKit` (`@deepbuild/gate`) | the gate's rule with a reader passed in, and the kit | `openGitHub.trusted` calls `headTrust(..., reader: githubPushReader())`; `headTrust` replays the kit through a reader before reading it |
| `githubPushReader()` (`@deepbuild/github`) | the production reader and its planted `author-as-pusher` twin | `openGitHub` |

GitHub's API is the one mock: a boundary DeepBuild doesn't own. Git repositories are real.

## Criteria

| Criterion | Tests (`head.test.ts`, `kit.test.ts`) | Twins and what each breaks |
|---|---|---|
| `#29.328653c7` fork or unnamed pusher: no check outside the sandbox, cause untrusted head | fork PR pushed by the stranger: `trusted` false, `refuseUntrusted` throws `untrusted head: …` naming the head and the sandbox, landing marked `head`; a repo branch pushed by `dev-x` (yours: `cloud-agent`): same; the same branch pushed by `cloud-agent` is trusted and not refused; a session-recorded commit under a stranger's fork commit is untrusted; your push on top of `dev-x`'s commit is untrusted | `one-recorded-enough`: one session-recorded commit trusts the head; `head-commit-only`: only the head commit's pusher is judged; `named-ignored`: `github.yours` is dropped, so the account you named isn't yours; `refusal-only-unread`: the hub refuses only when the pusher couldn't be read, so an untrusted head runs outside the sandbox; `cause-unnamed`: the refusal drops `untrusted head: ` |
| `#29.1f328950` all commits recorded from your sessions: checks as usual | two session-recorded commits pushed by an account nobody named: `trusted` true, not refused, landing unmarked; the gate's rule trusts each recorded commit | `recorded-ignored`: the record's session commits are ignored, so the pusher alone decides; `session-ignored`: the gate's rule drops the recorded-from-session branch |
| `#29.bbce4b03` author/committer naming you never count | authored and committed as `you`, pushed by a stranger to a fork: untrusted and refused naming untrusted head; same pushed to the repo by `dev-x`; committer alone `you`: untrusted | `author-counts` / `committer-counts`: the gate's rule trusts a commit whose author / committer field is yours; `author-in-record`: the github extension records the commit's author login as the push's pusher |
| `#29.f8ada210` empty pusher or no reading counts as unnamed | GitHub's activity with `actor: null`, and with `login: ''`, of a commit authored as you: untrusted and refused; a commit with no push record at all: untrusted and refused; in the gate's rule, an empty pusher and a missing reading each leave their commit untrusted beside a trusted one | `empty-counts`: an empty pusher is taken as yours; `no-reading-counts`: a commit with no reading is trusted; `empty-as-author`: an empty actor is filled with the commit's author |
| `#29.729bcdf6` the kit, and an unvetted reader is never read | the kit holds a fork's push, a stranger's push of a commit authored as `you` (the kit's own name for your account), and an empty actor; `githubPushReader()` passes with no failures; the planted `author-as-pusher` reader fails naming exactly the commits whose author isn't their recorded pusher; a reader filling empty actors with the author fails naming those commits; a reader wrong only on fork pushes fails naming the fork's commits; `headTrust` with the planted reader leaves a stranger-pushed commit authored as you untrusted and never passes that commit to the reader; a reader that passed is read (your push trusted) | `unvetted-reader`: `headTrust` reads any reader, kit or not; `kit-reads-author`: the kit expects the author where the actor is empty, so the honest reader fails and the empty-as-author one passes; `kit-without-forks`: the kit's fork pushes are gone; `failures-unnamed`: a kit failure names no commit |

Every `find` occurs exactly once at the base (checked with `node -e`). Each twin keeps every local it touches in use,
so the packages still build under the root tsconfig's `noUnusedLocals` (round 2: `recorded-ignored` and
`unvetted-reader` had left `rows` and `passes` unread; reviewed by hand, not compiled with the twins laid). Each tagged test is meant to fail at an
assertion on at least one twin under its own id, and to pass on the base.

## Readings where the criteria leave a choice

- "Runs no check outside the sandbox, and its claim names the cause untrusted head" is read through the hub's
  `LandingJudge.refuseUntrusted`, the step `StopJudging` takes before any run outside the sandbox: on an untrusted head
  it throws `untrusted head: …, so nothing of it leaves the sandbox or gets your credentials` and marks the landing
  `untrusted: 'head'`. The tests don't drive a whole claim to its verdict line; that the refusal's text reaches the
  claim's reasons is the hub's wiring (`work.ts`, `landing.ts`), not read here.
- "An account you named" is `github.yours` in your settings, plus the login DeepBuild reads with (`/user`), as
  `openGitHub.trusted` builds it.
- "A commit with no `push.record@1` reading at all" is a commit since the base that GitHub's activity and the open
  pulls never mention.
- The kit's content test reads "authored as you" as a push whose author is `you`, the name the kit and the tests use
  for your account, with a recorded pusher that isn't.

## What is not proven

- No test runs a check in the platform sandbox, or proves the BLOCKED (cause: untrusted head, owner: you) verdict
  line when the sandbox is absent. `headTrust` returns a `plan` (`sandbox` with no network and no credentials, or
  `blocked` with cause and owner), but no production code reads that `plan` or `cause`: `openGitHub.trusted` uses only
  `commits`. Testing it would test an entry with no production caller, so these tests don't; this is a gap to report.
- The status the github extension posts on an untrusted head (`pending`, `…: untrusted head: …`) is not driven.
- The hub's flow from a real `gh pr create` or landing to the refusal is not driven end to end; the hub's own
  `LandingJudge` is built over a stand-in record with just the queries `trusted` and the drain make.
- No test was run on this machine (brief: no tests here). `tsc --noEmit -p` was run on the tests at the base, with no
  twin laid, using the main checkout's `node_modules/typescript` (this worktree has none): it reported no error in
  this folder; no twin was compiled; it reported errors in
  `packages/` from resolving `@deepbuild/*` against the main checkout's `node_modules`, which are not this folder's.
