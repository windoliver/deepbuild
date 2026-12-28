# #3807 evidence: the app's 3D view draws every feature this issue adds, and takes the session's rate

Recorded on this Mac at this PR's head. `record.test.ts` opens the app's canvas panel in its real window (`deep-app --canvas`, the window #1485's and #3517's suites drive). The window holds one panel for each of eight 3D documents, which a real hub presented. The app captures the window as the compositor received it, 12 times a second. macOS's own `screencapture` takes one more picture of the same window while it runs.

The session's rate is 2 from 0.5 s, and the playhead seeks to 0 and plays at 1 s, the replies #3807's AC4 hands. The rate belongs to the session, so every view in the window plays at 2. The same window is recorded again under `DEEP_CANVAS_PLANT=ignores_the_rate`, a view that ignores the rate.

The documents are the blind suite's fixtures, `tests/acceptance/3807/fixtures`. The exception is the lens-dirt look. The redraft's `lens-dirt.json` sets its bloom at 0.04 over a sunlit box, written for the count, so `record.test.ts` writes a glowing box in a look with a 0.35 bloom, whose dirt is the same checker at intensity 8.

![A frame of the video](https://github.com/windoliver/deepbuild/blob/d24777fcb07cc92887ce4abc08ae82755e76296a/docs/evidence/3807/app-3807-frame.png?raw=true)

[app-3807.mp4](https://github.com/windoliver/deepbuild/blob/d24777fcb07cc92887ce4abc08ae82755e76296a/docs/evidence/3807/app-3807.mp4?raw=true): the window for 11 s. The rate-2 views reach twice the time since the seek, and the planted ones reach about the same time.

## What the recording shows

| Panel | Criterion | The app's window | Render-back |
|---|---|---|---|
| A box painted from a base-color map | AC1 | `6bd7dcde20c8` | `6bd7dcde20c8` |
| A panel with an inset's picture | AC2 | `6ee7f4bdbb97` | `6ee7f4bdbb97` |
| A look's bloom with lens dirt | Scope | `e910adc5f264` | `e910adc5f264` |
| `arrange@1` sets the crate on the floor | AC3 | `8fa97aa70e2e` | `8fa97aa70e2e` |
| `overlay.view@1`: the view from above | AC3 | `68623ad42426` | `68623ad42426` |
| `overlay.frame@1`: the tag pinned to the box | AC3 | `803310615d6c` | `803310615d6c` |

- **Each still panel equals render-back's frame by pixel hash.** The hash is the window's 640×480 px cell 3.07 s after the seek, and render-back's frame is `deep show --snap` at the same size. [app-3807-vs-render-back.png](https://github.com/windoliver/deepbuild/blob/d24777fcb07cc92887ce4abc08ae82755e76296a/docs/evidence/3807/app-3807-vs-render-back.png?raw=true) puts each pair side by side.
- **The window macOS showed is the window the app captured.** In [app-3807-screen.png](https://github.com/windoliver/deepbuild/blob/d24777fcb07cc92887ce4abc08ae82755e76296a/docs/evidence/3807/app-3807-screen.png?raw=true), taken with `screencapture -l` while the app ran, all six still cells equal the app's capture byte for byte.
- **The views play at the session's rate.**
  - At this PR's head, 2.34 s after the seek the word and the box are at 4.43 s, and the word stops at its 8 s span 4.92 s after the seek.
  - Under `ignores_the_rate`, the same views are at 1.84 s 2.32 s after the seek.
  - A slot carries only its layer, and all eight views here share the hub's writer layer. So the two moving views are told apart by where their time stops, at each document's span: 8 s for the word, 10 s for the box.
- **Under this run's load (about 71), all eight views were drawn 1.76 s into the run, 0.85 s after the first.** Until then the lens-dirt panel is blank, while the decode worker reads its dirt image.

## What it found

A first recording showed the lens-dirt document before the others. Render-back then drew the later, look-less documents' overlays in the lens-dirt look, which the hub makes the session's, and the app drew them in the shipped clean look. The 3D pixels agreed. #3517 left it so: its view already drew a document that names no look in the clean look. It is #5868, with [session-look-3807.png](https://github.com/windoliver/deepbuild/blob/d24777fcb07cc92887ce4abc08ae82755e76296a/docs/evidence/3807/session-look-3807.png?raw=true). `record.test.ts` shows the lens-dirt document last, so every other still is drawn in the shipped session look, as AC3's runs draw it.

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/3807 --testTimeout=3600000
node docs/evidence/3807/shoot.mjs
```

The recording writes to the temp folder's `deep-3807-evidence`, and `shoot.mjs` composes its pictures and video under `out`, with `compose.swift` for the captions and ffmpeg for the video.
