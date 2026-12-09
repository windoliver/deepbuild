# Acceptance test for #1689: the hub never branches on an agent's name (review check's second-model agent)

Written blind from issue #1689, the design's review check ("A review's second model reads the diff…", in
[Check](../../../docs/technical-design.md)) and base commit `7f4249e00`. The implementing agent doesn't edit these
files (AGENTS.md, Proof). The `.mjs` files hold no comments apart from each timer's `// deadline:` marker.

## The family

At the base, `packages/hub/src/kinds.ts` submits the review check's second-model job with
`agent: of.agent === 'codex' ? 'codex' : 'claude-code'`: a Codex session's review runs as a Codex job, every other
session's as a Claude Code job, chosen by the session's agent name.

| AC | ID | Test | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-review-agent.test.mjs` | fails at the fake's assertion; see `BASE-FAILURE.txt` |

## What the test proves

One real hub (`deep hub run`, HOME a fresh folder under `/tmp`) and three sessions, each in its own git repo, sent as
hook lines on the hub's socket. Each session types a prompt whose definition is handed through
`DEEP_HUB_TEST_DRAFTS` and locks, edits `src/auth.js`, opens PR 21 with `gh pr create` and stops; that claim on a PR
runs the review check, whose second model the runner submits as a `review` job. The test reads that job from the
outside: its `agent` in `job.list`, and what the stub binary on the runner's login PATH printed it was run with
(`job.output`).

- **The fake** (`tamsin`): an adapter registered through `DEEP_HUB_TEST_FACTS` with Codex's facts under its own name
  and Codex's shipped parts (`fixtures/tamsin.parts.mjs`), its transcript a Codex rollout. Its review job must be a
  `codex` job, launched exactly as the Codex control's (same stub, same argv with paths masked): Codex's read-only
  job launch (`exec --json …`).
- **Control 1**: a real Codex session gets a `codex` job, launched as `codex exec --json …`.
- **Control 2**: a Claude Code session gets a `claude-code` job, launched as `claude -p …`.

On the base the fake's job is a `claude-code` job, so the test fails at the fake's first assertion.

The second model is `fixtures/stub.sh`, installed as `claude` and `codex` in `<home>/bin`, first on the runner's
login PATH: it answers `--version` with the newest version each agent's facts cover and otherwise prints one line
naming itself and its arguments. Its runs end without a review answer, so each review check ends without a verdict
of its own; the test reads only which job ran and how it was launched. Made-up sign-ins (`~/.claude.json`,
`~/.claude/.credentials.json`, `~/.codex/auth.json`) keep the runner off any real keychain, and a window reading for
each account lets each job start.

## What it does not cover

- Review passes (#2748): they submit through the same `ask` in `kinds.ts`, but no pass is set up here.
- The independence rule (a review answered by the change's own model is uncounted), the verdict, and the send-back.
- Any other family of #1689, and AC1 and AC3.
- Real `claude` or `codex` binaries: the launch is read from the stub's arguments.

## Run

From the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces`, `cargo build -p deep-hook` and
`cargo build -p deep-evidence`:

```sh
node scripts/throttle.mjs test --wait 30 -- node --test --test-concurrency=1 'tests/acceptance/1689-review-agent/*.test.mjs'
```
