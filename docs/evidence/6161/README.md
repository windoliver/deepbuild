# Evidence for #6161: atlas hashes that don't depend on the zlib build

The stills were recorded on this Mac (Apple M5 Max) on 2026-12-20, with Homebrew's Node v26.14.0 linking the system zlib 1.2.12. The install still was taken at a one-minute load of 37.5, the atlas still at 21.9 and the app shot at 21.5.
`install.json` and `atlases.json` hold each run's answers, hashes and pixel counts. `app.json` holds the app run's job receipts and its `deep show` reply.

## Files

| File | What it is |
|---|---|
| `install-before-after.png` | `deep install packages/jobs/import` in a fresh test hub: main's package (`git archive` of the merge base) and this branch's, with what each prints |
| `install.json` | both runs: exit code, what they said (paths redacted) and the tools the import kind lists |
| `atlases-compared.png` | for `stagger-odd.tmx`, `tall-iso.tmx`, `flame.tmx` and the sprite sheet: the atlas written four times (main's tool and this branch's, each with this Node's zlib and with another deflate), then the fragment as `deep-show run` draws it, with a strip under each row |
| `atlases.json` | per fixture: each atlas's PNG and asset hash, pixels differing from the first, and the two drawn frames' hashes |
| `app-imported-after.png` | the real app: the seven #2388 maps and the #919 sprite sheet, imported through the hub's `deep_job` by this branch's tools and shown on the session's canvas |
| `app.json` | that run's job receipts and its `deep show` reply |
| `shoot.test.mjs` | what took them: `npx vitest run --root docs/evidence/6161 -t "install before"`, `-t atlases` and `-t "app shot"` |

## What was checked

- **The install (AC1).** On this Node, main's `packages/jobs/import` is refused. `tilemap-import@1.1.0` fails qualification at `stagger-odd.tmx`, `tall-iso.tmx` and `flame.tmx`, each at its fragment's atlas hash, and nothing is installed (exit 1). This branch's package installs (exit 0), and the import kind lists all 14 tools, among them `tilemap-import@1.2.0`, `sprites-import@1.2.0`, `geo-import@1.2.0` and `geotiff-import@1.1.0`.
- **The atlas hash (AC2).** "Another deflate" is `tests/acceptance/6161/deflate-with-an-empty-stored-block-first.mjs`, loaded with `--import`. It writes valid deflate streams that differ from this zlib's, as another zlib build's do.

| Fixture | Main's tool: this zlib, another deflate | This branch's tool: this zlib, another deflate | Pixels differing |
|---|---|---|---|
| `stagger-odd.tmx` (66 × 34) | `0a700b5c…`, `53bd065f…` | `e94c6170…`, `e94c6170…` | 0 of 2,244 in each |
| `tall-iso.tmx` (132 × 66) | `e156ebbf…`, `7c7d891c…` | `58060043…`, `58060043…` | 0 of 8,712 |
| `flame.tmx` (162 × 18) | `430438df…`, `f0b1164c…` | `d1eac60c…`, `d1eac60c…` | 0 of 2,916 |
| sprite `sheet` (512 × 64) | `d7c3fb29…`, `d8b87e0d…` | `2bf08624…`, `2bf08624…` | 0 of 32,768 |

- Main's hashes move with the deflate. This branch's don't, and all four atlases of a fixture hold the same pixels.
- Main's `0a700b5c…`, `e156ebbf…` and `430438df…` are the hashes its install refusal names. Its fixtures expect other ones, which a zlib other than this Mac's writes.
- Each fragment drawn by `deep-show run` from main's atlas and from this branch's gives the same frame, with 0 pixels differing. Flame is drawn at 0.35 s, its third frame.

## The app

`app-imported-after.png` is the real app (`deep-app`) with a hub in a temporary home. That hub has this branch's `packages/jobs/import` installed, on this Mac's Node.

- A Claude Code stand-in runs one `deep_job` import for each of the seven #2388 maps and one for the sprite sheet. Each is a cache miss done by `tilemap-import@1.2.0` or `sprites-import@1.2.0`.
- It shows their fragments on one board. The reply is `presented` with no issues, in seven atlas batches. The batches are named by atlas hash, and the staggered ground's, the tall walls', the hearth's and the sheet's are `e94c6170…`, `58060043…`, `d1eac60c…` and `2bf08624…`: the same hashes the atlas still shows for this branch under both deflates.
- The session's canvas draws every map, laid out as #2388's app shot laid them out with `tilemap-import@1.1.0` on 2026-12-05 (`app-imported-maps.png` on `refs/evidence/2388`, commit `218b175a7f`). The forms are at the top left, under the canvas's writer badge. Then come chunks, the color-keyed floor, the staggered ground, the pointy hexes, the tall walls, the hearth and the three sprites.
- A band over the session's notice line is greyed out, since that line names the test's own home folder.

## The taste call

Recorded on the owner's delegation (AGENTS.md, Proof): the pictures look right.

- Main's install stops at three atlas hashes, and this branch's installs every tool.
- Each atlas holds the same pixels under both deflates, and only this branch's keeps its hash.
- The app draws each layout where #2388 drew it, with nothing missing or shifted.
