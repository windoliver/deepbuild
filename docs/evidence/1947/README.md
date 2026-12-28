# #1947: vLLM on a named host, end to end

The host is `mac-gpu`: an Apple M5 Max (Metal 4, 64 GB), reached over SSH. The proof ran on 2026-12-09 with this branch's hub, driven by `proof.mjs.txt`. That script stands in for Claude Code: it sends the hooks, the tool calls and the transcript, and it plays the host's OS confirm prompt through `DEEP_HUB_TEST_CONFIRM`. Every other step ran for real: SSH, launchd, vLLM, the benchmark, and the sudo password, which you typed yourself.

What you gave:
- one host grant (`asks.json`: "Let DeepBuild start runs as you on mac-gpu");
- one root plan (`root-plan.json`: raise `iogpu.wired_limit_mb` to 40960, script sha256 `bb5fa636ec58`), run with `deep host run` in your own terminal.

Files:
- `receipt.txt`: the receipt, PASS on 5054b8b. It shows the service enabled, the restart test (restarted, still active 2 s later), the endpoint (`GET /models` answered 13 s after the restart), the benchmark (57.75 tokens/s against a floor of 50) and every listener.
- `root-terminal.txt`: both root plans as you ran them. The wired limit went `0 -> 40960`, and the removal's plan undid it.
- `remote-run-output.txt`: the serve run's own output on the host: vLLM 0.34.0 with vllm-metal, answering at `http://127.0.0.1:18947/v1`.
- `remove.txt`: `deep host remove mac-gpu`. It undid the three changes made as you over SSH and sent the root change back as one root plan. The list after it is every change the hub recorded.
- `facts-before.txt` and `facts-after-remove.txt`: the host's facts before setup and after removal. The wired limit is 0 in both. After removal there is no LaunchAgent, no proof folder, and nothing on port 18947.
- `listeners.json`: the host's listeners, read before and after the verdict.
- `record.jsonl`, `proof.log`, `done.yaml`: the run's full record, the driver's log, and the repo spec it judged.
- `run5-restart-before-fix.txt`: the earlier run whose restart test read "undefined". macOS awk rejects a bare `?:` among `printf`'s arguments, so the probe's launchd state reader printed nothing. The fix is in `packages/checks-host/runtime/probe.mjs`.

What the proof leaves on the host: the root runs' copies under `/var/lib/deepbuild/ran/`, and Remote Login with the `mac-gpu` key, which were set up for this proof.
