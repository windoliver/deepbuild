# Spike #4373: a Rust CDP client over `--remote-debugging-pipe`, against the Playwright driver

Issue [#4373](https://github.com/windoliver/deepbuild/issues/4373) proposes replacing `packages/checks-journey/runtime/driver.mjs`
(Node and Playwright 1.64.1) with a Rust engine that speaks the Chrome DevTools Protocol to Chromium over its pipe.
This spike measures what that engine would save before any of it is built. It doesn't port the driver: it launches
the same headless shell Playwright uses, opens one 1280×720 page, loads a local page, takes one PNG and closes, which
`playwright.mjs` also does through Playwright. It then times round trips and records five seconds of video.

```sh
cargo build --release --manifest-path spikes/4373/Cargo.toml
node spikes/4373/measure.mjs          # SPIKE_RUNS=15 by default; writes record.json
```

## Readings

Taken on December 2, 2026, on `Mac17,10` (M5 Max, 18 cores) at a one-minute load of 26.5, with Chromium
headless shell 156.0.8078.4. These are readings, not results: the load was high, and neither the M3 reference Macs
nor Linux was measured.

| Reading | Node + Playwright | Rust over the pipe | AC3 asks |
|---|---|---|---|
| Spawn to exit, p50 of 15 | 431 ms | 273 ms | ≥200 ms saved |
| Spawn to page loaded, p50 | 362 ms | 159 ms | |
| Driver peak RSS, no video | 140.4 MB | 3.0 MB | <15 MB |
| Driver peak RSS, 5 s of 720p video | 180.5 MB + ffmpeg 108.1 MB | 155.5 MB | <15 MB |
| One evaluate round trip, median | 0.476 ms | 0.084 ms | |
| Browser TCP listeners | | 0 | 0 |

## What it shows

1. **Pipe-only control works.** Chromium opened no TCP listener under `--remote-debugging-pipe` in any run. AC1's
   port half holds.
2. **Startup saves about 160 ms, under AC3's 200 ms.** The saving comes from not loading Playwright (about 60 ms)
   and the launch handshake. `run.ts` already starts the driver while the stack comes up (`prestart`), so the run
   doesn't wait on most of this. The saving a journey would see is smaller than this reading.
3. **Without video, the driver's memory is about 3 MB.** Each round trip is about 5× faster, which matters for the
   settled-screenshot loop and per-step records that call the page many times.
4. **Video breaks the 15 MB budget.** Encoding 720p AV1 with rav1e (speed 10, one thread, NEON asm) holds 85–120 MB
   of encoder state, growing with the clip: 89 MB at 0.5 s, 102 MB at 2 s, 119 MB at 10 s. Each frame takes about
   22–31 ms, inside the 67 ms a 15 fps frame allows. The engine stays under 15 MB only if the encoder runs in its
   own process, as Playwright's ffmpeg does today. Its memory then counts as video, not driver. The file is a valid
   WebM (`1a45dfa3`, AV1, 1280×720, 75 frames). The evidence player's reader (`deep-codecs`' `mkv.rs`) decodes only
   VP9, so it can't play these files yet.

## What this means for the issue

- AC1's ports, AC3's RSS without video and the round-trip cost favour the Rust engine.
- AC3's 200 ms startup saving read 158 ms here and is mostly hidden by `prestart`. A ≥200 ms reading needs either a
  quieter machine or a redefinition, and the criterion should say whether `prestart` overlap counts.
- AC3's RSS budget holds only if the video encoder runs outside the driver process, and the issue should say so.
