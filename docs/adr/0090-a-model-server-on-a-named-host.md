# 0090: A model server on a named host, and a macOS host

Status: accepted (#1947). The issue states the criterion: a model server set up on a named host with at most a host grant and one root plan, and a receipt that shows its endpoint, its benchmark, its restart test and its listeners. The decisions below are the ones written nowhere else.

## The machine check reads the endpoint and the benchmark

- **`endpoint` and `benchmark` are fields of the machine kind, not a kind of their own.** `packages/checks-host/runtime/probe.mjs`, `MACHINE`. They are read in the same SSH call as the restart, after it: the endpoint must answer `GET /models` again within `ANSWER_S` seconds, since a model server loads its weights before it listens, and then `BENCH_RUNS` completions of at most `BENCH_TOKENS` tokens are timed on the host itself, so the network between you and the host is not in the reading.
- **The rate is `usage.completion_tokens` over curl's `time_total`, summed over the runs.** A run that isn't a 200 with a positive `usage.completion_tokens` fails the benchmark, so a server that answers without counting its tokens never passes it.
- **A host kind's run keeps what it read as a `readout`, one line a part.** `CheckResult.readout`, `packages/conformance/src/slot-types.ts`. The hub keeps it as evidence of its own, `check.readout`, beside the run (`packages/hub/src/runs.ts`), and the claim's receipt prints the newest readout of each check before its requirement lines (`packages/github/src/change.ts`, `changeOf`). So the receipt shows what the host answered, never what an agent said.

## A spec names a host check by its kind

- **A done.yaml entry with no `run` and a `kind` of `machine` or `setting` is a host check.** `packages/hub/src/spec-entries.ts`, `kindChecksIn`. Its other fields are the kind's spec, and the stop judges it like any spec check: a hub without that kind holds it `missing`, never passed.
- **A host kind runs on the hub's own link, outside the kinds' sandbox.** `packages/hub/src/kinds.ts`. That sandbox has no network, no HOME and no SSH agent, so an `ssh` there could not reach any host. The kind reaches the host as the hub's host calls do (#1942): your `~/.ssh/config`, `ssh -F`, and the host's grant.

## A macOS host

- **A Mac is a host like a Linux one, and the difference is one shell prelude.** `packages/hub/src/hosts.ts`, `SYS`, `LISTENERS`, `UNITS`. It gives a process's start time and command line (`ps`), the boot's ID (`kern.bootsessionuuid`), a file's owner (`stat -f`), listeners from `netstat` in `ss`'s form, and `flock` through perl where flock(1) is missing.
- **A remote run on a Mac is a launchd job in your user's domain, loaded with `LimitLoadToSessionType=Background`.** Without it `launchctl bootstrap user/<uid>` from an SSH session fails with an I/O error. Its wrapper writes the exit as systemd's `ExecStopPost` does on Linux, then takes the job out.
- **Lingering is always on for a Mac.** A launchd user agent starts with your user's session; there is no `loginctl enable-linger` to ask for.
- **A root plan's output folder gets an ACL on a Mac.** On macOS your user's group, `staff`, is shared with other users, so the folder can't be opened to the group as on Linux. `chmod +a` lets `$SUDO_USER` alone read it.
- **The machine check reads a launchd job on a Mac.** `launchctl print` gives its state, its pid stands in for systemd's invocation ID, `launchctl kickstart -k` restarts it, and it is enabled when its plist is in `~/Library/LaunchAgents` and `print-disabled` doesn't list it.
