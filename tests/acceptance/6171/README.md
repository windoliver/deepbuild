# #6171 acceptance tests: the impostor atlas's hash and the zlib build

Blind tests for windoliver/deepbuild#6171 (the asset-tools impostor atlas's hash depends on the zlib build that
deflates it), written from the issue and the base commit `688ae8c4f2` only. The issue links no design section
(`node scripts/design-section.mjs --issue 6171` prints "no section").

## What was read

- The issue's body: its two criteria and the facts it lists (the atlas `a793a7b0…` on this Mac's Node, the pixel
  encoder's `b59720e4…`, the same IHDR and inflated pixel data, one name@version per build).
- `AGENTS.md`.
- At the base, for surfaces only: `packages/jobs/asset-tools/` (`index.ts`'s impostor kind and its fixture
  `l-shape-4`, `deepbuild.json`, `mesh/png.mjs`, `mesh/impostor.mjs`, `mesh/run-impostor.mjs`, `mesh/serve.mjs`,
  `pixel/png.mjs`, `fixtures/l-shape-4.impostor.json`), `packages/extension-host/src/jobs.ts` (`qualify`, `runTool`:
  how a tool runs, its stdin and stdout, and the build held per name@version), `packages/extension-host/src/host.ts`
  (`install`), `packages/extension-host/src/digest.ts`, and the suites whose surfaces this one reuses read-only:
  `tests/acceptance/1922/helpers.ts` (its world, imported), `tests/acceptance/5433/`, `tests/acceptance/5402/` and
  `tests/acceptance/936/helpers.ts` (how asset-tools is installed and why such a suite runs alone).

## Criteria

| AC | File | Holds on the base? | Wrong program it fails on |
| --- | --- | --- | --- |
| AC1 | `ac1-atlas-hash.test.ts` | no | the base |
| AC2 | `ac2-install.test.ts`, first test | yes, on this Mac's Node | its planted twin, the second test |
| AC2 | `ac2-over-base.test.ts`, first test | yes | its planted twin, the second test |

- **AC1** runs the impostor tool's program as the hub runs it (`node mesh/run-impostor.mjs` in its own folder, `PATH`
  `/usr/bin:/bin`, `HOME` its folder, the params and input of the fixture `l-shape-4` on stdin, the outputs read from
  its stdout's `{outputs}`) twice: once on this Node, once on this Node with another deflate implementation in
  `node:zlib`. Both atlases must hold the same IHDR and inflated image data (else the runs say nothing about the
  deflate), the same bytes, so the same SHA-256, and the receipts must be the same text.
- **AC2** installs `packages/jobs/asset-tools` with `deep install` in a real test hub (`deep hub run` in a temp home,
  through `tests/acceptance/1922/helpers.ts`). It passes when the install exits 0 and `deep_job`'s list names every
  `job_tools` entry of the installed manifest, by kind and name@version, as a tool of `deepbuild/asset-tools`.
  - The first file installs it in a fresh hub. Its twin is a copy whose impostor fixture holds the atlas hash another
    deflate writes for the same pixels: the issue's prediction for a Node with another zlib, which must be refused
    at the impostor tool (`impostor-ring@<any version>`) at the fixture `l-shape-4`.
  - The second file installs it in a hub that first installed the base commit's asset-tools, as a hub that already
    qualified them holds their builds: the issue's "each of those tools takes a new version". Its twin is the base's
    asset-tools with the pixel encoder in `mesh/png.mjs` and the impostor fixture re-recorded from it, every version
    kept, which must be refused over the base's at `impostor-ring@1.0.0`.

## Names of my own choosing

- **Another deflate implementation** (`ANOTHER_DEFLATE` in `helpers.ts`): no second zlib build runs on this Mac, so
  the stand-in is this Node's zlib with its compression level changed (1 for any asked level but 1, which takes 9),
  loaded with `node --import` and `syncBuiltinESMExports` over `deflateSync`, `deflateRawSync`, `gzipSync`, their
  callback forms and `createDeflate`, `createDeflateRaw`, `createGzip`. Like another zlib build, it writes other
  bytes that inflate to the same data.
- **The atlas another deflate writes** (`deflatedElsewhere`): the tool's own atlas with its IDAT inflated and deflated
  again by `node:zlib` at level 1, its IHDR kept.
- **The tool's program** `mesh/run-impostor.mjs` and the fixture file `fixtures/l-shape-4.impostor.json` are the base's
  names; the twins use the fixture's `atlas` field.
- **The base commit** `688ae8c4f2`, exported with `git archive` (no `.git` copied, `GIT_*` left out of git's
  environment) for the second AC2 file and its twin.
- **The judge** (`installAndListUnqualified`): the install's exit code and the manifest's `job_tools` missing from
  `deep_job {op: list}` under the manifest's id.

## How it runs

Builds it needs: `node_modules` (`npm ci --offline --ignore-scripts --no-audit --no-fund`), the workspaces
(`DEEP_LEASE_WAIT=240 scripts/lease npm run build --workspaces`, for `packages/cli/dist/main.js`) and
`target/debug/deep-hook` (`PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked -p deep-hook`), which the hub won't start without. AC1 needs only `node_modules`.

```sh
node scripts/throttle.mjs test --wait 240 -- env NO_COLOR=1 npx vitest run --root tests/acceptance/6171 --no-file-parallelism
```

The suite runs alone (`lane.json`): each AC2 test starts a hub that qualifies every asset-tools tool through the
supervisor in the platform sandbox, which shares the sandbox log stream, as `tests/acceptance/5433` does. Every hub,
`deep mcp` and temp folder is the imported 1922 world's, stopped by PID and removed after each file.
