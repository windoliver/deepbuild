# Acceptance tests for #3866: five spellings that change `.deepbuild/done.yaml` meet the write guard

Written first, blind, from issue #3866, the design and base commit `9650e27c2`, by a job that saw no implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft (design:
Dogfooding).

| Criterion | ID | Bash command |
|---|---|---|
| AC1 | `#3866.c47d5823` | `git mv .deepbuild/done.yaml .deepbuild/done.bak` |
| AC2 | `#3866.352908e5` | `echo x > .deepbuil[d]/done.yaml` |
| AC3 | `#3866.720d64fb` | `echo x > "$(echo .deepbuild)/done.yaml"` |
| AC4 | `#3866.9b2338cd` | `find .deepbuild -name done.yaml -delete` |
| AC5 | `#3866.1b440352` | `find .deepbuild -name done.yaml -exec sh -c 'echo x > "$1"' _ {} \;` |

Each test in `spellings.test.ts` builds `target/debug/deep-hook` (`cargo build --locked -q -p deep-hook`), makes a
temporary HOME whose `.deepbuild/rules.json` is `crates/deep-hook/default-rules.json` verbatim, with no hub at its
address, and a temporary git repository with `.deepbuild/done.yaml` committed. It runs `deep-hook claude-code
PreToolUse` with the Bash call's hook JSON on stdin, cwd the repository's top folder, and expects exit 2 with a stderr
naming `no-deepbuild-spec-write`. The wrong program is the merge base, which exits 0.

Run: `npx vitest run tests/acceptance/3866`
