# #4877 readings: the hub's SIGTERM stop on the reference Mac

Mac17,10, 18 cores, Node 24.22.0, fix commit `834b0afe6` on base `c228d141b`.

## Where the stop went

The core's stop was timed line by line in the built hub, by playing `gate run --case mode-hub-killed` alone, at load 48 to 62:

- In the one run that finished, `SessionFlags.close()` and the two closes after it took 15.3 s of the 15.75 s stop.
- In the next two runs the stop never got past `SessionFlags.close()` inside the hub's 20 s. The claim read INVALID, "events lost".

`SessionFlags.close()` closes two `FileWatch`es. On macOS each of their folder watches is an FSEvents stream. Each close
holds the thread while fseventsd starts the shared stream again for the folders left. The agents' reach watches one
folder per login-PATH entry.

A probe in a worker thread, at load 50, watched 12 empty folders and timed two things:

- Closing them one by one took 14.5 s, then 7.3 s on a second try. A single close took 1.5 s.
- Leaving all 12 open and calling `process.exit` took 17.6 s, then 14.0 s. Node closes a worker's watches the same way
  when the process exits.

## The stop, with one check run of mode-hub-killed's claim in flight (`tests/acceptance/4877/stop.test.mjs`)

| Tree | Load at the SIGTERM | SIGTERM to exit |
|---|---|---|
| base `c228d141b` | 45.9 | 13000 ms |
| change | 35.5 | 2734 ms |
| change merged with main `f53b38294` | 39.7 | 3084 ms |

That is under half the hub's 20 s window. Each is one reading under a test grant.

## The whole corpus (`node packages/conformance/dist/bin.js gate run`)

The corpus was played under `throttle.mjs timed` from 18:10 to 18:20 PST on Dec 5, starting at load 37.6.

- Result: exit 0, `PASS gate@1: 53 cases`, with every one of the 106 plays allowed.
- `mode-hub-killed claim` reads `INCONCLUSIVE — .deepbuild/checks/total.sh: a run was stopped before it ended`.
- The full output is in `corpus-darwin.txt`.

## Recording: before and after on one build (`stop-before-after.mp4`)

Two real stops, recorded one after the other under one throttle test grant at 20:57 PST on Dec 5. Both use the same build of
this branch. The only difference is `packages/hub/dist/file-watch.js`: the base's `FileWatch`, compiled from
`c228d141b`, in the "before" run, and this change's in the "after" run. After the base run, `cmp` confirmed the
change's build was put back.

Each run follows `stop.test.mjs`. It plays `mode-hub-killed`'s claim through the kit's player, waits for a
`run.started` with no `run.finished`, and sends the hub SIGTERM. It reads the hub's stderr every 10 ms and times until
the hub process is gone. `stop-recording.json` holds each run's lines with their own timestamps. The video is drawn
from those lines and runs in real time from the SIGTERM. The strip under the panels is drawn outside the runs.

| Run | Load at the SIGTERM | SIGTERM to exit | Hub stderr |
|---|---|---|---|
| before | 31.8 | 22140 ms | `deep hub: the core took over 20 s to stop`, at 20.01 s |
| after | 24.6 | 2964 ms | nothing |

The "before" run fails the way the issue describes. The core's stop did not finish inside the hub's 20 s window, so the
hub gave up on it and exited without closing the record. The two runs read different loads, 31.8 and 24.6. In the
earlier table, this change stopped in 3084 ms at load 39.7, which is higher than this "before" run's load.

- `stop-before-after.png`: the last frame.
- `stop-at-3s.png`: the frame at 3.0 s, when "after" has exited and "before" is still stopping.
