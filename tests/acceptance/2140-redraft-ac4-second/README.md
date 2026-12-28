# Acceptance tests for #2140 AC4: the live view opens a video only by a name that is a hash

Criterion `#2140.ee6595b6`: "Given a live session whose image item names an absolute path to a real movie file as its
asset, when a frame is asked for, then the answer refuses the asset and no `decode-worker-live` child was started.
Today a worker is started on the file."

Written blind from the issue, the design sections it links (Decode worker; Export: encode job; Image `image@1`: video
frames) and base commit `ebd6c3edf`. No implementation was read.

## Run

```sh
DEEP_BIN_DIR="$PWD/target/debug" scripts/lease npx vitest run --root tests/acceptance/2140-redraft-ac4-second
```

Without `DEEP_BIN_DIR` the file builds `deep-canvas-render` with `cargo build --locked` first. It needs macOS, `cc`
(Xcode's command-line tools) and ffmpeg with libx264. When any of these is missing, a test fails `BLOCKED:`. It never
passes.

## How a started worker is seen

`start-log.c` is built at test time into a dylib that the test injects with `DYLD_INSERT_LIBRARIES` into
`deep-canvas-render session`. The live view starts its worker as a child copy of the same binary
(`decode-worker-live <file> <w> <h>`), so the dylib is loaded in the child too. Each process writes its pid and argv
as one line to `DEEP_START_LOG` before `main` runs. By the time the session exits, the log holds every process that
started, including a worker that died at once. The tests read no clock and no process table, and wait on nothing.
Each run must log the render process itself (`argv[1] == "session"`), or the test is `BLOCKED`. That way an injection
the system ignored can never pass as "no worker".

## Tests (`asset-name.test.ts`)

| Title | Checks | Fails on |
|---|---|---|
| an image item whose asset is an absolute path to a real movie is refused and starts no decode-worker-live child | the session's answer has `ok: false` and the path `items/rec/params/asset`, and nothing logs `decode-worker-live` | the base, and any program that joins the asset to the store and opens it, or starts a worker on it, before it checks the name |
| an image item whose asset is a relative path out of the store to a real movie is refused and starts no decode-worker-live child | the same checks for `../private.mp4`, which leads from the store to the same movie | a fix that refuses only absolute paths |
| the same movie named by its hash in the store plays, and its decode-worker-live child is started on the store file | the answer has `ok: true`, exactly one `decode-worker-live` was started, and it was started on `<store>/<sha>` | a program that refuses every video, or that never starts a worker; it also shows the start logger sees a worker when one starts |

The movie is 30 frames of `testsrc2` at 320 × 240 in an MP4, made by ffmpeg in a temporary folder. The same file is
also stored in that folder's `store/` under its SHA-256.

`BASE-FAILURE.txt` holds this suite's run at the base.
