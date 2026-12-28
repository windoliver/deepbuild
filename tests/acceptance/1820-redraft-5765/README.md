# Blind redraft of #1820's mismatch, ask and resume tests, for #5765

Written blind, at base `82c5afe74`, from issue #1820, issue #3525, `docs/canvas-primitives.md` (Pack, Pack: assets
fetched on first use), `docs/technical-design.md` (Dogfooding), `AGENTS.md`, `GLOSSARY.md` and the base tree. Not read:
`tests/acceptance/1820/fetch.test.ts`, `offline.test.ts` and `scope/resume.test.ts`; the same three files and
`REDRAFT.md` and `BASE-RUN.txt` under `tests/acceptance/1820-redraft-3525/`; every `packages/hub/test/pack-*.test.ts`;
issues #5751, #5765 and #5390; any pull request, other branch or worktree. The world is the base tree's helpers,
imported read-only: `tests/acceptance/1731/helpers.ts` (a real hub in a temp home, `deep mcp`, `deep inbox answer`, the
record's asks, the evidence store), `tests/acceptance/1820/pack.ts` (assets, `writePack`, `filesHolding`,
`judgeNotKept`), `tests/acceptance/1820/scope/world.ts` (a local HTTPS pack server that cuts a first download and answers
Range honestly or with a spliced rest; `deep install`), and `tests/acceptance/1820-redraft-3525/helpers.ts` (`job`,
`until`: the fetch is `deep_job {op: "fetch", pack, asset}`).

## Criteria

| Criterion | ID | File | Test |
| --- | --- | --- | --- |
| A fetched file whose bytes don't match its listed sha256 is refused and removed, naming the asset, and a planted fetch that keeps it fails | `#1820.34edde87` | `mismatch.test.ts` | refuses a file whose bytes don't match its listed sha256, removes it, and names the asset |
| No fetch starts without an answered ask or a standing rule; a planted hub that fetches under another pack's standing rule fails, naming the pack | `#1820.09114f60` | `ask.test.ts` | no fetch starts without an answered ask: left unanswered, no request reaches the server |
| | | | a standing rule for one pack lets that pack fetch with no ask, and covers no other pack: the other holds on its own ask, naming it, with no request |
| Scope: fetched through the Source block with resume; each sha256 checked before anything uses the asset | `#1820 (supplement)` | `resume.test.ts` | a download cut midway resumes from the offset, lands by its sha256, and one ask covers it |
| | | | a resumed download whose rest does not match is refused as a whole, naming the asset, and kept nowhere |

## What the tests do

Every pack is installed with `deep install` and lists one CC0 asset by url on the local pack server; every count is of
the asks raised after the test's first step that name the test's own pack. At a fresh hub's start the doctor raises
unblock asks, one or three, sometimes after the world is up, so each test logs the asks the record holds before its first
step (`before ...: the record holds N asks {...}`) and counts only its own; `BASE-RUN.txt` shows those lines.

- **Mismatch.** `acme/takes@1.0.0` lists `takes/bad-take.wav` by the sha256 of one 3000 bytes, and the server answers its
  url with 3000 others that start `PLANTED-MISMATCH-5765`. After the yes to its one authority ask, the asset's url must
  have been read, and the fetch must be refused, naming `takes/bad-take.wav`. No file under the hub's home holds the
  served bytes, and the evidence store holds nothing under their hash.
- **Unanswered ask.** `acme/chimes@1.0.0`'s asset is fetched, and fetched again 8 s later, with its ask unanswered: both
  answer `held`, the asks naming the pack are one authority ask, and the server's log holds no request for the asset's
  url. Then your yes: the fetch answers `fetched` and the url is requested, so the empty log was the ask's doing.
- **Standing rule.** `deep pack rule acme/bells CC0-1.0`, from your own terminal. `acme/bells@1.0.0`'s asset is then
  fetched under its listed sha256 with no ask naming `acme/bells`. `acme/drums@1.0.0`'s asset, fetched next, answers
  `held` on one authority ask naming `acme/drums`, and 8 s later the server's log holds no request for its url.
- **Resume.** Each asset is 204,800 bytes, and the server's first answer for it stops after 81,920 bytes and closes the
  connection. The requests for the url must start at offset 0, then ask from 81,920, and never ask from below 81,920
  again.
  - `acme/tapes@1.0.0`: the rest is served honestly. The fetch answers `fetched` under the listed sha256, the store holds
    it, and the asks naming the pack across the cut are one authority ask.
  - `acme/reels@1.0.0`: the rest starts `PLANTED-SPLICE-1820`. The fetch is refused, naming `reels/spliced.bin`. No file
    under the hub's home holds the first 64 bytes of the honest part or of the spliced rest, and the store holds nothing
    under the spliced file's hash.

## Twins

Each twin is a planted wrong program: a patch to the hub's source, rebuilt and run, then reverted (`TWINS-RUN.txt` holds
each patch and its failing line). On this base the Source block's download, its resume and its whole-file check live in
`packages/extension-host/src/sources.ts`, which the hub runs, so the twins that keep bytes or restart patch it beside
`packages/hub/src/libraries.ts`. To save test grants, three twins shared one build, each on a path only its own test
reaches.

| Twin | Patch | Result |
| --- | --- | --- |
| `fetch-before-answer` | the hub starts the download as soon as it raises the authority ask | the unanswered-ask test fails on the request for `chimes/held.wav`'s url (the standing-rule test fails too, on `acme/drums`'s request) |
| `rule-covers-every-pack` | a pack with no standing rule of its own takes the first rule the hub holds | the standing-rule test fails, naming `acme/drums` fetched under `acme/bells`'s rule |
| `keeps-mismatch` | the download throws on a sha256 mismatch without removing its file, and the hub doesn't remove it | `mismatch.test.ts` fails on the served bytes of `takes/bad-take.wav` kept in a download file |
| `restart-from-zero` | a cut download empties its file and asks from offset 0 again | the cut-midway test fails on the offsets asked, `[0,0]` |
| `keeps-resumed-prefix` | a resumed file whose whole doesn't match is cut back to the bytes before the resume and kept, and the hub doesn't remove it | the spliced-rest test fails on the honest prefix of `reels/spliced.bin` kept in a download file; the cut-midway test still passes |

## How to run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --reporter=verbose --testTimeout=600000 --hookTimeout=600000 tests/acceptance/1820-redraft-5765
node node_modules/typescript/bin/tsc -p tests/acceptance/1820-redraft-5765/tsconfig.json
```

It needs `target/debug/deep-show`, `deep-hook` and `deep-evidence` built at the tree's commit (`deep install` refuses
without a canvas core) and `openssl`. `lane.json` runs the folder alone: each file starts its own hub. `BASE-RUN.txt`
holds the base run, all five passing; `TWINS-RUN.txt` each twin's run.
