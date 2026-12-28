# Evidence for #6161: atlas hashes that don't depend on the zlib build

The stills were recorded on this Mac (Apple M5 Max) on 2026-12-20, under two of its own Nodes, whose zlibs write different bytes:

- Homebrew's v26.14.0, which links the system zlib 1.2.12;
- v24.22.0, the version this repo pins, which bundles zlib 1.3.2.1-motley.

The installs ran at one-minute loads of 69.1 and 64.6, the atlas still at 62.7 and the app shot, on v26.14.0 alone, at 21.5.
`install.json` and `atlases.json` hold each run's answers, hashes and pixel counts. `app.json` holds the app run's job receipts and its `deep show` reply.

## Files

| File | What it is |
|---|---|
| `install-before-after.png` | `deep install packages/jobs/import` in a fresh test hub, under each Node: main's package (`git archive` of the merge base) and this branch's, with what each prints |
| `install.json` | the two runs under each Node: exit code, what they said (paths redacted) and the tools the import kind lists |
| `atlases-compared.png` | for `stagger-odd.tmx`, `tall-iso.tmx`, `flame.tmx` and the sprite sheet: the atlas written four times (main's tool and this branch's, each under v26.14.0 and under v24.22.0), then the fragment as `deep-show run` draws it, with a strip under each row |
| `atlases.json` | per fixture: each atlas's PNG and asset hash, pixels differing from the first, and the two drawn frames' hashes |
| `nodes.json` | every import fixture run through its tool under three Nodes (these two and v26.15.0, zlib 1.4), for main and for this branch: which outputs change bytes, and which aren't what the fixture expects |
| `canvas-before-after.mp4`, `canvas-before-after.gif` | one 44 s video: the install and the eight imports through a real test hub on v26.14.0, with main's package and then this branch's. The canvas under the caption is each `deep_show` document drawn by `deep-show run`, not the app's window. Waits over 4 s are cut to 4 s |
| `canvas.json` | both runs' answers, job receipts and the `deep show` reply |
| `app-imported-after.png` | the real app: the seven #2388 maps and the #919 sprite sheet, imported through the hub's `deep_job` by this branch's tools and shown on the session's canvas |
| `app.json` | that run's job receipts and its `deep show` reply |
| `shoot.test.mjs` | what took them: `npx vitest run --root docs/evidence/6161 -t "install before"`, `-t atlases` and `-t "canvas video"`. `-t "app video"` films the app's window the same way and needs an unlocked screen. The app shot was taken by this file's `-t "app shot"` at `ffb8201f83`. The install run is made once under each Node, and `-t atlases` takes the second one from `DEEP_6161_OTHER_NODE` |

## What was checked

- **The install (AC1).** Main's `packages/jobs/import` is refused under both Nodes, and nothing is installed (exit 1):
  - under v26.14.0, `tilemap-import@1.1.0` fails qualification at `stagger-odd.tmx`, `tall-iso.tmx` and `flame.tmx`, each at its fragment's atlas hash;
  - under v24.22.0 those match, and `geotiff-import@1.0.0` fails at `geo/cone.tif`, at its heightmap's bytes.

  This branch's package installs under both (exit 0), and the import kind lists all 14 tools, among them `tilemap-import@1.2.0`, `sprites-import@1.2.0`, `geo-import@1.2.0` and `geotiff-import@1.1.0`.
- **Every fixture.** Each of the 50 fixtures ran through the tools that take it, 55 runs under each of three Nodes. On main, 11 runs write other bytes from one Node to another, and no Node writes everything the fixtures expect: v26.14.0 misses `stagger-odd.tmx`, `tall-iso.tmx`, `flame.tmx` and `sheet`, and the other two miss `geo/cone.tif`, for both geo tools. On this branch all 55 write the same bytes, and all are what the fixtures expect.
- **The atlas hash (AC2).** The same atlas, written under both Nodes:

| Fixture | Main's tool: v26.14.0, v24.22.0 | This branch's tool: v26.14.0, v24.22.0 | Pixels differing |
|---|---|---|---|
| `stagger-odd.tmx` (66 × 34) | `0a700b5c…`, `694a8434…` | `e94c6170…`, `e94c6170…` | 0 of 2,244 in each |
| `tall-iso.tmx` (132 × 66) | `e156ebbf…`, `fd757f65…` | `58060043…`, `58060043…` | 0 of 8,712 |
| `flame.tmx` (162 × 18) | `430438df…`, `4ececad7…` | `d1eac60c…`, `d1eac60c…` | 0 of 2,916 |
| sprite `sheet` (512 × 64) | `d7c3fb29…`, `c45a2c35…` | `2bf08624…`, `2bf08624…` | 0 of 32,768 |

- Main's hashes move with the Node. This branch's don't, and all four atlases of a fixture hold the same pixels.
- Main's `0a700b5c…`, `e156ebbf…` and `430438df…` are the hashes its install refusal names. The ones its fixtures expect, `694a8434…`, `fd757f65…` and `4ececad7…`, are what v24.22.0 writes.
- Each fragment drawn by `deep-show run` from main's atlas and from this branch's gives the same frame, with 0 pixels differing. Flame is drawn at 0.35 s, its third frame.

## The video

- **Main:** the install is refused at the three atlas hashes. A `deep_job` import then answers `no installed package registers the job kind import`, and the canvas stays empty.
- **This branch:** the package installs. The seven #2388 maps and the #919 sprite sheet are imported and shown one at a time, and each `deep show` reply is `presented` with no issues.
- The closing board plays from 0 to 1.6 s, twice: the hearth's flame tile steps through its four frames, and the sprites through theirs.

## The app

`app-imported-after.png` is the real app (`deep-app`) with a hub in a temporary home. That hub has this branch's `packages/jobs/import` installed, on Homebrew's Node.

- A Claude Code stand-in runs one `deep_job` import for each of the seven #2388 maps and one for the sprite sheet. Each is a cache miss done by `tilemap-import@1.2.0` or `sprites-import@1.2.0`.
- It shows their fragments on one board. The reply is `presented` with no issues, in seven atlas batches. The batches are named by atlas hash, and the staggered ground's, the tall walls', the hearth's and the sheet's are `e94c6170…`, `58060043…`, `d1eac60c…` and `2bf08624…`: the same hashes the atlas still shows for this branch under both Nodes.
- The session's canvas draws every map, laid out as #2388's app shot laid them out with `tilemap-import@1.1.0` on 2026-12-05 (`app-imported-maps.png` on `refs/evidence/2388`, commit `218b175a7f`). The forms are at the top left, under the canvas's writer badge. Then come chunks, the color-keyed floor, the staggered ground, the pointy hexes, the tall walls, the hearth and the three sprites.
- A band over the session's notice line is greyed out, since that line names the test's own home folder.

## The taste call

Recorded on the owner's delegation (AGENTS.md, Proof): the pictures look right.

- Main's install is refused under each Node, and this branch's installs every tool under both.
- Each atlas holds the same pixels under both Nodes, and only this branch's keeps its hash.
- The app draws each layout where #2388 drew it, with nothing missing or shifted.
