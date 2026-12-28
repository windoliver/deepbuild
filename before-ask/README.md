# Before you ASK

    ~/.local/bin/node ~/runs/kit/before-ask/look.mjs ~/runs/<run>/plan [run folder]

It reads a plan for kit v6b and prints one line for each fault it finds. Exit 0: none. 1: at least one. 2: the kit itself refuses the plan. It is advice: a clean look is not a GO, a finding is not a HOLD, and the kit and the coordinator do not read it. It runs nothing, builds nothing and writes nothing; it calls `git ls-remote` once.

| Finding | What it looks for |
|---|---|
| `issue-file` | a proof step, and no `issues/<issue>.md` in the run folder |
| `physics` | `repo-rules` with no `cargo build … --bin deep-physics` before it in the same tree, where the PR changes Rust, Cargo, crates, vendor or a kit file |
| `files` | a file a step names that the commit of its step does not have, or a commit that the head does not hold. A glob that matches nothing and a missing vitest `--config` are not looked for |
| `fails` | an expected failure at the head or the trial merge |
| `sccache` | an `SCCACHE_` variable in a step's words, or in a script of the PR that a step runs |
| `github` | a branch that GitHub does not have, or has at another commit; a main that is not in main's history |
| `cold-bay` | a landing whose proof would claim a pair with no seal: see `../warm-bays/README.md` |

A `note` line is for the ASK's text and does not change the exit. "not checked" means it could not look, most often because `~/deepbuild` has not fetched the branch; the line says how.

Watch the queue for lines addressed to your session's name, not only for your own run names: a request to you may carry another run's name.
