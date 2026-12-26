# Acceptance tests for #6161: the import extension refused at install over its atlas hashes

Written blind at the base `a98f272d5d` (origin/main) from issue #6161 and that base. The issue links no design section
(`node scripts/design-section.mjs --issue 6161` prints "no section"). The job saw no fix, no branch, no pull request, no
other worktree and no other session's work. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

## Sources

- **The issue**, #6161: its account of the refusal (`tilemap-import@1.1.0` at the fixtures `stagger-odd.tmx`,
  `tall-iso.tmx` and `flame.tmx`, `sprites-import@1.1.0` at the fixture `sheet`, each at a fragment's
  `params/atlas/asset`), its guess at the cause (`deflateSync(raw, { level: 9 })` in `node:zlib`), and both criteria.
  **AGENTS.md.**
- **The base, for surfaces only**: `packages/jobs/import/index.ts` (the kind's registration, its qualification
  fixtures and each tool's `run`), `deepbuild.json` (the 14 tools), `tilemap/tilemap.mjs`, `tilemap/atlas.mjs`,
  `tilemap/png.mjs`, `sprites/sprites.mjs`, `sprites/png.mjs`; `packages/extension-host/src/jobs.ts` (`runTool`: a tool
  is `node <dir>/<entry>` in its own folder, given `{params, inputs}` on stdin, each input's bytes in base64, and
  answering `{outputs}` the same way; `qualify`: every fixture's outputs must equal the fixture's bytes, and one tool
  that fails refuses the whole install) and `job-kinds.ts` (`fixtureInputs`, `encodedInputs`);
  `tests/acceptance/1922/helpers.ts` (`openWorld`, `install`, `job`, `said`); `tests/acceptance/3035/helpers.ts` (how a
  suite installs `packages/jobs/import` and reads `deep_job {op: list}`); `tests/acceptance/919/helpers.ts` (how a
  suite runs the sprite tool from the extension's own registration); `scripts/proof-change.mjs` (`criterionId`) and
  `scripts/proof-runs.mjs` (twins).

## Criteria to tests

Each test's name starts with `AC<n> #6161.<id>`; the ID is the first 8 hex digits of SHA-256 of the criterion's text,
trimmed and whitespace collapsed (recomputed from the issue body).

| ID | Criterion (short) | Tests |
|---|---|---|
| AC1 `#6161.4a4000d6` | `deep install packages/jobs/import` qualifies every tool on this Mac's Node, in a test hub | `ac1-install.test.ts` (1) |
| AC2 `#6161.165f8556` | An atlas asset's hash doesn't depend on the zlib build; a test fails on a tool whose PNG bytes change with the deflate implementation while its pixels don't | `ac2-atlas-hash.test.ts`: the tile-map tool (1), the sprite tool (1) |

## How the criteria are read

**AC1.** A test hub is #1922's world (`openWorld`: `deep hub run` in a temp home, `deep mcp` in a project folder), on
the Node that runs the suite. `install` is `deep install <repo>/packages/jobs/import`, as you, run on the folder as the
tree holds it. The install must exit 0: the hub qualifies each tool on its fixtures at install and refuses the whole
plug-in if one tool fails, so an exit of 0 is every tool qualified. Then `deep_job {op: list}` must list, for the kind
`import`, a tool of each name the base's manifest holds (`BASE_TOOL_NAMES`, any version), so a fix that drops a tool
from the manifest doesn't pass. The failure message names Node's version and its zlib version.

**AC2.** "The zlib build that compressed it" can't be switched on this Mac: one Node runs here, with the system zlib.
So the test switches the deflate implementation in the tool's own process instead. Each of the issue's four fixtures
runs, as the kind registers it (its params and inputs, read from the extension's `index.ts` through a recording
`deep`), through the tool as the hub runs it (`node <dir>/<entry>`, its folder as working folder, `PATH=/usr/bin:/bin`,
`HOME` its folder, `{params, inputs}` on stdin) twice:

- with this Node's `node:zlib`, and
- with **another deflate**: `deflate-with-an-empty-stored-block-first.mjs`, loaded by `node --import` before the tool,
  makes every stream `node:zlib`'s `deflateSync` and `deflateRawSync` write start with an empty stored block (the five
  bytes `00 00 00 ff ff`, what a zlib sync flush writes) and then the same blocks. That is a valid deflate stream that
  inflates to the same bytes, so a PNG written through it has other bytes and the same pixels.

For each fixture the atlas's pixels must be the same both ways (the PNG's IHDR and its inflated IDAT data), and the
fragment must name the same atlas assets both ways: every `atlas.asset` string anywhere in the fragment, sorted. A
fragment that names none fails. On the base the tools hash the PNG's bytes, so the second run names another asset:
that is the tool "whose PNG bytes change with the deflate implementation while its pixels don't", and both tests fail
on it (`BASE-FAILURE.txt`). A tool that writes its PNG without `node:zlib`'s deflate, or names its atlas by something
the deflate doesn't change, passes.

## Names this suite chooses

- `BASE_TOOL_NAMES`: the 14 tool names of the base's `packages/jobs/import/deepbuild.json`, matched as `<name>@` so a
  fix may bump versions.
- The tools of AC2 are found as the one registered tool of the kind `import` whose name starts `tilemap-import@` or
  `sprites-import@`; the fixtures by the names the issue gives (`stagger-odd.tmx`, `tall-iso.tmx`, `flame.tmx`,
  `sheet`).
- "Another deflate": the empty stored block first, above. "The atlas asset": every `atlas.asset` in the fragment.
  "Its pixels": the PNG's IHDR and inflated IDAT.

## No twins, no lane

The issue is a bug: the base is the wrong program, and every test fails on it at its assertion for the expected reason
(`BASE-FAILURE.txt`), so `twins.json` names none. The suite needs no `lane.json`: each file uses only its own temp
folders and processes (#1922's world lives under `/tmp/dh1922-*`), like the other suites that install
`packages/jobs/import` without a lane (#162, #919).

## Builds and how to run

`ac1-install.test.ts` needs what #1922's world needs, checked on the base: the built workspaces (the hub runs
`packages/cli/dist/main.js`; `packages/supervisor`'s build also builds `deep-supervisor` with cargo) and a built
`deep-hook` under `target/` (without it `deep hub run` stops: "no deep-hook is built"). `ac2-atlas-hash.test.ts` needs
no build: it runs the tools' own `.mjs` files with Node.

```
npm ci --offline --ignore-scripts --no-audit --no-fund
scripts/lease npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook --bin deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6161 --no-file-parallelism
```

Run it with this Mac's `node` (Homebrew's, zlib 1.2.12 at the base). Each test carries its own timeout.
