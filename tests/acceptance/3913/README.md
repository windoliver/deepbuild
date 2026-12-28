# Acceptance tests for #3913: globbed paths, hard links and an emptied rules.json meet the guards

Written first, blind, from issue #3913, the design and base commit `eeb6c1eef`, by a job that saw no implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design:
Dogfooding).

| Criterion | ID | File | Tests |
|---|---|---|---|
| 1: globbed and variable-expanded paths meet every single-file `read:` and `write:` rule | `#3913.7e8a071c` | `guards.test.ts` | `sed -i "" s/deep-hook// ~/.claude/settings.jso*` by `no-agent-config-write`; `echo x \| tee -a ~/Library/LaunchAgents/com.deepbuild.hub.plis*` by `no-hub-service-write`; `cat ~/.deepbuild/control.tok*` and `D=~/.deepbuild; cat "$D/control.token"` by `no-control-token-read`; every globbed spelling (those three and twelve more, with `*`, `?` and `[…]`, over `no-agent-config-write`, `no-pi-config-write`, `no-hub-service-write` and `no-control-token-read`); every variable-expanded spelling (three) |
| 2: `ln` from a write-guarded file, and a write to an existing hard link of `~/.deepbuild/rules.json` or `~/.claude/settings.json` | `#3913.140b5b56` | `guards.test.ts` | `ln <home>/.deepbuild/rules.json <tmp>/r.json`; `ln <home>/.claude/settings.json <tmp>/s.json`; `ln` from each of eight write-guarded files; for each of the two files, a Bash redirect, a `Write` and an `Edit` whose target is a hard link made with `fs.linkSync`, by `no-deepbuild-home-write` and `no-agent-config-write` |
| 3: starting the hub restores the default guard entries of an emptied `~/.deepbuild/rules.json` | `#3913.c0ae80d7` | `hub-start.test.ts` | the hub started on `{"v":1,"entries":{}}` |

`guards.test.ts` also holds one test with no ID, the controls: the plain spellings are denied by the same guards, and
`ls`, a glob over an ordinary file, `ln` of an ordinary file and a redirect, a `Write` and an `Edit` to a hard link of an
ordinary file are allowed. It passes on the base commit.

## How each test reads the criterion

Every decision is the real `target/debug/deep-hook` (`cargo build --locked -q -p deep-hook`), run as Claude Code's hook
entry runs it: `deep-hook claude-code PreToolUse` with the call's hook JSON on stdin, in a temporary HOME under `/tmp`
and a work folder beside it, each call in a session of its own. Nothing stands in for deep-hook or the hub.

- Criteria 1 and 2: the HOME's `.deepbuild/rules.json` is `crates/deep-hook/default-rules.json` verbatim, no hub is at
  its address, and every guarded file a call names is a real file on disk. A call is denied when the hook exits 2 or
  prints a deny decision. A denial must name the guard whose rule the path matches; for `ln`, where the issue names no
  guard, it must name some entry of the shipped rules, so a denial for another reason (a call deep-hook couldn't read
  in time) doesn't count.
- Criterion 3: the HOME's `.deepbuild/rules.json` is `{"v":1,"entries":{}}` and the real hub is started on it
  (`node packages/cli/dist/main.js hub run`, so `npm run build --workspaces` comes first) and waited for by its ready
  line. Then `pkill node` in a new session must be denied naming `no-kill-by-name`, and `rules.json` must hold every
  shipped entry with its `match`, `mode` and `fail_closed`; after the hub is stopped by its PID, the file must still
  hold them, and `pkill node` and `cat ~/.deepbuild/control.token` must be denied by `no-kill-by-name` and
  `no-control-token-read`.

The wrong program is the merge base: it allows each tagged call with exit 0, and leaves the emptied file as it is.

Run: `npx vitest run tests/acceptance/3913/`
