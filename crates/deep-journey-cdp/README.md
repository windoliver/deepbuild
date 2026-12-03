# deep-journey-cdp

## What it is for

The direct CDP engine for browser journeys (#4373): it starts Chromium with `--remote-debugging-pipe`, so the browser is controlled over file descriptors 3 and 4 and binds no TCP port, and speaks the Chrome DevTools Protocol to it as NUL-framed JSON. It finds Chromium in the user's browser cache (`PLAYWRIGHT_BROWSERS_PATH`, else `~/Library/Caches/ms-playwright` or `~/.cache/ms-playwright`; the newest headless shell first, then the newest full Chromium) and otherwise the system's Chrome. A page opens in its own browser context under the journey's profile: viewport and screen, locale, time zone, color scheme, reduced motion, focus, and no service worker registers. It replaced the Playwright driver `packages/checks-journey/runtime/driver.mjs`; `packages/checks-journey/src/run.ts` starts it, one process per run.

## Where new code goes

- `src/pipe.rs`: the transport: calls, answers matched by ID, events kept in order, deadlines.
- `src/browser.rs`: finding Chromium, its launch switches, the page's profile and closing.
- `src/lib.rs`: the public entry and where the browser cache is.
- Tests go in `tests/`; they run against the installed Chromium and are BLOCKED without one.

## What it may import

`serde_json` and `libc` (the pipe pair and the descriptors Chromium reads). No other workspace crate; the journey check kind reaches it only as a process.

## Deviations

None.
