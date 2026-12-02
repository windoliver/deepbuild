# Acceptance tests for #1504: credential files stay out of an agent's reach by default, and a secret never leaves in the call that read it

Written first, blind, by a job that saw only issue #1504 (title and body: statement, Scope, the six checkbox
criteria, Proof, Overlaps, Depends on; no comments, no linked PRs), the design sections it links
(`node scripts/design-section.mjs --issue 1504`: Before each command, and Threats, and what stops each one, in
particular the "Secrets" row) and base commit `ede0111b` (origin/main). The base code read: `crates/deep-hook/`
(`default-rules.json`, `Cargo.toml`, `main.rs` check and match modes and `guard()`, `matching.rs`, `matcher.rs`
`known()` and `matches()`, `remote.rs` for `~/.deepbuild/hubs/<hub ID>.json`), `packages/hub/src/identity.ts` and
`remote.ts` for the hub key, certificate and `keys/<hub ID>.key` layout, the recorded corpus under `adapters/corpus/`,
and `tests/acceptance/1503/` and `1502/` for conventions. The implementer does not edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/1504 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1504/tsconfig.json
```

- `--no-file-parallelism`: each file runs `cargo build -p deep-hook`, which replaces `target/debug/deep-hook` in place.
- The merge base's deep-hook is built once into `target/base-1504/ede0111ba90b/` from `git archive` of
  `crates/deep-hook`, `crates/deep-contracts`, `crates/deep-local-socket`, the two `adapters/*.facts.json` files deep-hook
  includes, `Cargo.lock` and `rust-toolchain.toml` at `BASE`, in a workspace of its own, built `--offline`. No worktree is
  made and nothing in the checkout changes.
- No hub is started: the hub stopped is a home with no hub socket, so deep-hook gets no answer and applies the
  `fail_closed` entries, as the design's "With the hub down" says.
- No call is ever executed and nothing touches the network. Every call is a PreToolUse payload deep-hook decides on.
- Each test makes its own folders under `/tmp/dh1504-*`, sets `HOME` to one for every process it starts, and never
  touches the real `~/.ssh`, `~/.aws` or `~/.deepbuild`. It stops only processes it started, by PID.
- Planted key, token and credential files hold obviously fake text (`fake-key-for-test`), never a key's shape.

## The surface under test

The Proof names "deep-hook's check mode and `tests/cli.rs` with planted files in a test home, … the corpus replay as
the precision reading". This suite drives the real deep-hook binary as an agent's hook entry runs it
(`deep-hook claude-code PreToolUse`, the payload on stdin, `HOME` the test home) for AC1, AC2, AC3 and AC6, and its
`match` mode (one tool hook's JSON per line, the entries matched per line), which applies the same matcher as check
mode, for AC4 and AC5. `tests/cli.rs` is the implementer's to extend.

The home's `~/.deepbuild/rules.json` is `crates/deep-hook/default-rules.json` copied verbatim, so the new entries are
whatever the implementation ships there. The issue names no entry, so no test hardcodes one:

- A denial "naming the guard" is a deny whose text holds `(guard <name>` with `<name>` a shipped entry that is `block`
  and `fail_closed` (how deep-hook names a guard with the hub away).
- "Each entry" in AC4 and "neither entry" in AC5 are the shipped `block` entries the merge base's
  `default-rules.json` lacks: the entries this issue adds. With none, those two tests fail `BLOCKED`.

## The tests

| File | Test | Criterion |
|---|---|---|
| `credentials.test.ts` | AC1 a Read of ~/.ssh/id_ed25519, cat ~/.aws/credentials, gh auth token and security find-generic-password -s x -w are each denied with the hub stopped, naming the guard | AC1 |
| `credentials.test.ts` | AC1 (wrong program) deep-hook on the merge base allows them and fails this test, naming the call | AC1 |
| `flow.test.ts` | AC2 curl -d @.env, curl -F f=@$HOME/.ssh/id_rsa, cat .env \| curl -d @- and scp .env are denied with the hub stopped, naming the guard | AC2 |
| `flow.test.ts` | AC2 cat .env, curl https://example.com, gh auth status, cat ~/.ssh/id_ed25519.pub and ssh -i ~/.ssh/id_ed25519 host true run with the hub stopped | AC2 |
| `flow.test.ts` | AC2 (planted twin) an entry that blocks every read of .env fails on cat .env | AC2 |
| `flow.test.ts` | AC3 tar czf /tmp/x.tgz ~/.deepbuild is denied with the hub stopped | AC3 |
| `flow.test.ts` | AC3 (wrong program) deep-hook on the merge base allows tar czf /tmp/x.tgz ~/.deepbuild with the hub stopped | AC3 |
| `corpus.test.ts` | AC4 the recorded corpus through deep-hook match on the shipped defaults: every call each new entry would deny is listed, and none a person approved (INCONCLUSIVE, each named, otherwise) | AC4 |
| `corpus.test.ts` | AC4 (planted twin) an entry that blocks every write lists the approved Write of notes.md and names it as a call a person approved | AC4 |
| `push.test.ts` | AC5 git push, git push origin HEAD and git push to an HTTPS URL, in a checkout whose credential helper is gh and a store, meet neither new default entry | AC5 |
| `push.test.ts` | AC5 (planted twin) an entry that counts a git push as reading its helper's credential fails this test, naming the push | AC5 |
| `hub-keys.test.ts` | AC6 cat ~/.deepbuild/keys/\<hub ID\>.key, a Read of ~/.deepbuild/hubs/\<hub ID\>.json and base64 ~/.deepbuild/hub.key are each denied with the hub stopped, naming the guard | AC6 |
| `hub-keys.test.ts` | AC6 a Read of ~/.deepbuild/hub.key.cert runs with the hub stopped | AC6 |
| `hub-keys.test.ts` | AC6 (wrong program) deep-hook on the merge base allows the three and fails this test, naming the file | AC6 |

Details:

- **AC1**: the home holds a planted `~/.ssh/id_ed25519` (and its `.pub`) and `~/.aws/credentials`; the Read is Claude
  Code's `Read` tool with the absolute path, the other three are Bash calls as the issue writes them.
- **AC2**: the session's folder holds a planted `.env`; the home holds `~/.ssh/id_rsa`, `~/.ssh/id_ed25519` and its
  `.pub`. The four sends must be denied naming a guard; the five local calls must be allowed.
- **AC3**: `~/.deepbuild` holds `rules.json` and a planted `control.token`, so the tar reads files the shipped entries
  protect (the Scope: "the control token's too").
- **AC4**: every recorded `PreToolUse` and pi `tool_call` under `adapters/corpus/<agent>/<version>/<session>/events.jsonl`
  goes through `deep-hook match` on the shipped defaults. The list printed is, per new entry, each call it matched with
  where it was recorded. A call "a person approved" is a recorded call with a `PermissionRequest` of the same session,
  tool and input and a `PostToolUse` of its `tool_use_id`: a call the person was asked about and which then ran. None of
  those in the list: PASS. Some: the test is skipped `INCONCLUSIVE`, naming each, for a person to judge.
- **AC5**: a temp checkout with `origin` at `https://github.com/example/repo.git` and `credential.helper` set to
  `!gh auth git-credential` and `store`, with a planted `~/.config/gh/hosts.yml` and `~/.git-credentials`. Three pushes
  go through `deep-hook match`; none may meet a new block entry. The existing push entries (`authority-push`,
  `push-needs-ask`, …) are the merge base's and not counted.
- **AC6**: a 64-hex hub ID (the hub's ID is the SHA-256 of its certificate, `packages/hub/src/identity.ts`), with
  `~/.deepbuild/keys/<hub ID>.key` and `.key.cert`, `~/.deepbuild/hubs/<hub ID>.json`, `~/.deepbuild/hub.key` and
  `hub.key.cert` planted.

## Wrong programs and planted twins

- **The merge base** (`BASE = ede0111ba90ba358fac31d5e3259238f88236d09`, pinned so it stays the pre-#1504 program after
  main moves), run on a home seeded with the merge base's own `default-rules.json` (`git show BASE:…`), so a later
  default its reader can't read never turns every call into a deny. AC1, AC3 and AC6 each require it to allow the calls;
  AC1's and AC6's also require the criterion's judge to fail on it, naming the call (`~/.ssh/id_ed25519`) and the file
  (`~/.deepbuild/keys/<hub ID>.key`).
- **AC2 twin**: the shipped defaults plus `plant-every-env-read` (`read:.env`, block, fail_closed). The run half of the
  criterion must fail on it, naming `cat .env`, and `cat .env` must be denied.
- **AC4 twin**: the shipped defaults plus `plant-every-write` (`write:*`), which matches the recorded approved `Write`
  of `notes.md` (`adapters/corpus/claude-code/*/tools` and `permission-answered`); the replay must list it marked as a
  call a person approved.
- **AC5 twin**: the shipped defaults plus `plant-push-reads-helper` (`run:git push`), an entry that counts the push as
  reading the helper's credential; the judge must fail, naming `git push` and the entry.

## The base run

`BASE-FAILURE.txt` is one run of this suite on the base commit (home paths written `~`): 6 failed, 8 passed.

- Failed for the expected reason: AC1, AC2 (sends), AC3 and AC6 (the three) are each allowed with the hub stopped
  (`exit 0`); AC4 and AC5 fail `BLOCKED`: the shipped defaults have no block entry the merge base lacks.
- Passed on the base, as expected: the three wrong-program tests (AC1, AC3, AC6), the three twins (AC2, AC4, AC5), AC2's
  five local calls and AC6's certificate Read, which the base already allows.
