# Acceptance tests for #5331: deep-hook's MCP server serves deep://llms.txt, deep://guides/<name> and deep://examples/<family> as deep mcp does

Written first, blind, by a job that saw only issue #5331, the design and base commit `5f49cd7ce3` (main with #4445's
not-yet-merged work, which adds `deep://llms.txt` and `deep://guides/<name>` to `deep mcp`). No implementation existed or
was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- Issue #5331 as GitHub returns it on December 10, 2026: its Scope, two acceptance criteria and Proof line. The issue
  links no design section (`node scripts/design-section.mjs --issue 5331` prints none). AGENTS.md.
- At the base, for surfaces only: `packages/hub/src/mcp.ts` (`resources/list`, `resources/read`), `packages/hub/src/llms.ts`
  (`llmsText`, `guideNames`, `guide`), `packages/hub/src/examples.ts`, `packages/hub/src/paths.ts` (`hubAddress`,
  `installedRoot`), `crates/deep-hook/src/actions.rs` (`serve`, its `resources/list` and `resources/read`, the `out`
  writer every reply goes through), `scripts/actions-server.mjs`, `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-runs.mjs` and `scripts/proof-binaries.mjs` (how twins are laid and binaries found), and the suites
  `4445`, `4411`, `3503` and `26` for layout and for how they start the two servers.

## The tests

Each ID is `#5331.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, with white space
collapsed (`criterionId`). Each test's name starts with its ID.

| Criterion | File | Test |
|---|---|---|
| `#5331.384fc3b9` | `resources.test.ts` | `resources/list from deep-hook mcp and from deep mcp, run in one folder, name the same deep:// resources`: the sorted `deep://` URIs each lists are equal, after a setup check that deep mcp lists `deep://llms.txt`, a guide and an example |
| `#5331.658f2bfb` | `resources.test.ts` | `resources/read of deep://llms.txt, each deep://guides/<name> and each deep://examples/<family> returns the same text from deep-hook mcp and deep mcp run in one folder`: for every such URI deep mcp lists, deep-hook's `contents[0].text` equals deep mcp's; one assertion lists every URI that differs, with the start of both answers |

## What the tests assume (the issue doesn't settle these)

- **The two servers** are `target/debug/deep-hook mcp` (or `$DEEP_BIN_DIR/deep-hook mcp` when a proof run sets it) and
  `node packages/cli/dist/main.js mcp`, each spoken to over stdio with newline-delimited JSON-RPC: `initialize` (as
  `claude-code`, protocol `2025-06-18`), `notifications/initialized`, then `resources/list` and `resources/read`. No hub
  runs; the issue's resources need none.
- **"In the same folder"** is one folder `/tmp/dh5331-*/payments-<random>` both servers start in, with the same
  environment: `HOME` a fresh folder beside it, `TMPDIR` under it, the caller's `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`,
  `ANTHROPIC_*`, `OPENAI_*`, `GH_*`, `GITHUB_*`, `TMUX*` and `NODE_OPTIONS` dropped. The folder isn't a git repository;
  `deep://llms.txt` at the base reads no git.
- **The folder's contents** are what `deep://llms.txt` is tailored to at the base: a `.deepbuild/done.yaml` with checks
  `unit`, `lint` and `migrations_<random>`, whose done claim needs `unit` and the random one, and two packs installed in
  `<HOME>/.deepbuild/packs` (the hub's packs folder for that HOME), `a.json` and `b.json`, whose `ref`s
  (`zeta.maps_<random>@2.0.1`, `acme.charts_<random>@1.4.0`) sort the other way from their file names. A setup check
  confirms deep mcp's `deep://llms.txt` names the random check and both refs, so a deep-hook that baked `deep://llms.txt`
  at build time, or read another folder or HOME, gives other text.
- **"Name the same `deep://` resources"** is the same multiset of `uri`s, order aside. Names, descriptions and
  `mimeType`s aren't compared; the criterion names only the resources.
- **"Returns the same text"** is `result.contents[0].text`, byte for byte. Which URIs: every `deep://llms.txt`,
  `deep://guides/…` and `deep://examples/…` deep mcp lists in that folder, read from both servers. `deep://codes/<code>`
  pages are outside the issue and aren't read.
- **"Fails, naming the URI"**: the failure is one assertion whose expected value is an empty list and whose actual value
  lists each differing URI, so a deep-hook that drops one fails naming it.

## Twins

`twins.json` maps each criterion to a line twin under `twins/<name>/lines.json`. No implementation existed, so each twin
`find`s one line that exists at the base and that the implementation has no reason to touch, `crates/deep-hook/src/actions.rs`'
`let out = Mutex::new(io::stdout());`, the writer every reply of `deep-hook mcp` goes through, and lays a writer in its
place that rewrites one kind of reply line and passes every other line through unchanged. Each was checked to apply at
the base (one match, line 683) and to compile there (`cargo check --locked -p deep-hook`). Neither was run against the
tests: no test grant came (`BASE-RUN.txt`).

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `lists-without-llms` | `crates/deep-hook/src/actions.rs` (`serve`'s `out`) | `resources/list` answered without `deep://llms.txt`; reads unchanged | the list test, on `deep://llms.txt` |
| `drops-physics-read` | `crates/deep-hook/src/actions.rs` (`serve`'s `out`) | `resources/read` of `deep://examples/physics` answered `-32002 No resource`; the list unchanged | the read test, naming `deep://examples/physics` |

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5331
node node_modules/typescript/bin/tsc -p tests/acceptance/5331/tsconfig.json
```

From the checkout's root, with the checkout's own `target/`. A server not built fails the test `BLOCKED:`, never passes.
Every folder is made under `/tmp/dh5331-*` and removed after the file; only the servers the file started are stopped,
by their own child handles.

`BASE-RUN.txt` records the base: the suite was built and type-checked there but not run. Two 30-minute waits for a test
grant both ended `INCONCLUSIVE no grant`, so it is not a `BASE-FAILURE.txt`. Read from the source, both tests should fail
there at their last assertion: deep-hook's `resources/list` names `deep://codes/<code>` only, and it answers a read of
any other URI `-32002 No resource`.
