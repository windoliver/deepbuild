# #1821 acceptance, criterion 2 redraft: media's kit still passes its bell fixture in a build with scene3d

This folder is a blind redraft of one criterion of issue #1821. It is a fresh test for criterion 2 only. Criterion 1
(the build without scene3d, the 2D film's strip, the planted manifest) belongs to the first draft's job and isn't
covered here. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- The issue, live with `gh issue view 1821`: the description, Scope, both acceptance criteria and Proof ("… and the
  kit run with scene3d").
- `AGENTS.md` and `docs/technical-design.md` at the base (the Canvas modules, The media module and Dogfooding
  sections).
- The base commit `e678f7a3c` ("Merge pull request #4193"), read only through `git show`, `git grep` and
  `git ls-tree` at that commit. Nothing in the working tree's `crates/` or `tests/acceptance/1821/` was read, and no
  diff, branch or PR of this issue was read.
- Sibling suites at the base, for their conventions: `tests/acceptance/499/module/` (the `full` build, `deep-show run`,
  the `kit` and `manifest` replies), `tests/acceptance/1868-redraft-ac2/` (the redraft layout),
  `tests/acceptance/2204-redraft-ac3/twins/README.md` and `tests/acceptance/1113-redraft-3296/` (`twins.json` and
  `lines.json`), and `scripts/lanes-lists.mjs` (`LANE_FILE`, `laneLists`).

## The criterion

> In a build with scene3d, media's kit still passes its bell fixture

Its ID is `#1821.ced841a8`: `#1821.` followed by the first 8 hex digits of the SHA-256 of the trimmed,
whitespace-collapsed text (`criterionId`, `scripts/budget-window.mjs:24` at the base). The describe and the it both
start with the ID.

## Run

From the repo root, with Node 24:

```sh
npx vitest run tests/acceptance/1821-redraft-ac2/ --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1821-redraft-ac2/tsconfig.json --noEmit
```

### The build

Before its test, the file runs
`cargo build --locked --bin deep-show --no-default-features --features full` once (honoring `CARGO_TARGET_DIR`), then
copies the binary to a temporary folder. If the build fails, the test fails with cargo's error. If cargo can't run, the
error starts `BLOCKED:`. `full` is the only build the test uses. At the base it seals scene3d
(`crates/deep-show/src/main.rs:1955`) and media (`main.rs:1983-1987`, `if set >= BuildSet::Full`).

`lane.json` puts the folder in the `alone` list, since it makes a cargo build and runs the kit over media.

## Requirement, check, proof

| Requirement | Check (`bell.test.ts`, one test) | Proof it can fail |
|---|---|---|
| "In a build with scene3d" | The `registry` reply's `build_set` is `"full"`, and its `modules` hold `scene3d` and `media`. | A build without either fails here. |
| "its bell fixture" | The `manifest` reply's `fixtures` hold exactly one entry with `module: "media"` whose `name` matches `parity/media/bell.<profile>`. Its `document` holds a non-empty `emitters` map. | Twin `bell-never-registered` (`twins.json`) fails here: the manifest lists no media bell. |
| "media's kit … passes" it | The `kit` call over `modules: ["media"]` (100 sequences, 50 param sets, as #499's suite runs it). Its `fixtures` part holds at least one case whose `fixture` is the bell's manifest name. Every case in any part whose `fixture` is that name has `verdict: "PASS"`. No module-level or part-level failure's JSON names the bell. | A kit that skipped the bell fails at "the kit's fixtures part runs …". A bell case that is FAIL, INVALID or BLOCKED fails at "every kit case on … passes". A failure naming the bell fails at "the kit raises no failure naming …". |

## Reply fields read, checked against the base

| Field | Producer at the base |
|---|---|
| `deep-show run` writes one line `{"ok": true, "replies": [...]}` | `crates/deep-show/src/answer.rs:49` |
| call names `registry`, `manifest`, `kit` | `crates/deep-show/src/main.rs:532`, `:774`, `:773`; `hub.rs:1452`, `:1659`, `:1598` |
| `registry.build_set` (`"full"`), `registry.modules` (module names) | `crates/deep-show/src/frames.rs:177`, `:180`; `BuildSet::name`, `crates/deep-canvas/src/registry/mod.rs:152-158` |
| the scene3d module's name `scene3d` | `crates/deep-canvas-scene3d/src/module.rs:101` |
| the media module's name `media` | `crates/deep-canvas-media/src/module.rs:33` |
| `manifest.fixtures[]` as `{name, module, category, profile, document, sidecar}` | `crates/deep-show/src/kit/manifest.rs:127-132`, `:239-246` |
| a module fixture's `name` is `parity/<category>/<name>.<profile>`. `category` is the module's name when the fixture sets none, and `profile` is the document's `profile` or `board`. `module` is the registering module's name. | `crates/deep-show/src/kit/manifest.rs:163-194`. `media` is on the category list (`:32`). |
| the bell is registered as `r.fixture("bell", …)`, sidecar `{"codes": []}` | `crates/deep-canvas-media/src/module.rs:120-122`; `Registrar::fixture`, `crates/deep-canvas/src/registry/mod.rs:935-946` |
| the bell document's `profile: "scene"` and its `emitters` map (so its manifest name at the base is `parity/media/bell.scene`) | `crates/deep-canvas-scene3d/src/emitters.rs:136-155` |
| the `kit` call's keys `modules`, `sequences`, `param_sets` | `crates/deep-show/src/kit/mod.rs:128-210` |
| `kit.modules[]` as `{module, version, digest, verdict, parts, failures}` | `crates/deep-show/src/kit/mod.rs:476-481` |
| `parts[]` as `{part, verdict, declared, ran, exit, cases, failures}` | `crates/deep-show/src/kit/mod.rs:729-737` |
| `cases[]` as `{case, verdict, …fields}`, verdicts spelled `PASS`, `BLOCKED`, `INVALID`, `FAIL` | `Case::new`/`to_json`, `crates/deep-show/src/kit/mod.rs:248-283`; `Verdict::name`, `:230-237` |
| a case on a fixture carries `fixture: <manifest name>` | e.g. the fixtures part's `#codes` case, `crates/deep-show/src/kit/fixtures.rs:360-376` (`f.name` is the manifest `Entry`'s name) |
| the part name `fixtures` | `crates/deep-show/src/kit/mod.rs:527` |
| failures as `{code, module, part, …fields}`, a fixture's naming it in `fixture` or `case` | `failure`, `crates/deep-show/src/kit/mod.rs:310-319`; `judge_part`'s `failed_case`, `:691-698` |
| the scenario shape (`evidence`, `sessions`, `processes`, `panels`, `docs`, `calls`) | `crates/deep-show/src/main.rs:982-1030`, `:1664`; as `tests/acceptance/499/module/helpers.ts` sends it |

## On the base

The test is expected to pass at the base:

- `full` seals scene3d and media.
- The media module registers the bell with sidecar `{"codes": []}`.
- The kit's `fixtures` part runs it as `parity/media/bell.scene#codes`.

It was **not run**: disk is tight, so the brief allowed no cargo or deep-show build. The base's code was read instead.
The tsc type-check above was run and is clean.

A finding about the base, not a test choice: the bell's document has `profile: "scene"`, so the kit treats it as a
scene. Its `#codes` case plays it through `play_scene` (`crates/deep-show/src/kit/catalog.rs:289-296`), but the bell
has no `calls`, so no issues come back and the case passes on `codes: []`. Then the `fixtures` part stops for a scene
(`fixtures.rs:377-379`). The kit's check of the bell at the base is therefore shallow, and this test can't make it
deeper. It holds the kit to what the kit already judges.

## Not named by the issue, so assumed

- **"Its bell fixture"** is the media module's fixture named `bell`. In the manifest that is the one entry with
  `module: "media"` named `parity/media/bell.<profile>`. The profile is left open, because a change could give the
  document another profile. Its document must hold an emitter, because the issue's Scope says the bell needs a 3D item
  (the emitter's).
- **"Passes"** means every kit case on the bell is `PASS` (so BLOCKED and INVALID don't pass, per invariant 2), at
  least one such case runs in the `fixtures` part, and no failure names the bell. The test doesn't require the whole
  media module's verdict to be PASS. That would hold the bell criterion to every other media fixture (the reverb, for
  instance), which criterion 2 doesn't name.
- **"A build with scene3d"** is the shipped `full` set, the one shipped build that holds both modules. No test feature
  is needed.

## Wrong programs

| Twin | What it does wrong | Where the test fails |
|---|---|---|
| `bell-never-registered` (`twins.json`, `twins/README.md`) | The media module never registers its bell fixture, in any build | "the manifest lists media's bell fixture" |

Also covered without a twin: a bell case that fails or is BLOCKED, and a kit that drops the bell from its `fixtures`
part.

## Not tested here

- Criterion 1: the build without scene3d, the 2D film's looping strip through a reverb bus, and the planted manifest
  refused at the seal.
- That the bell registers *only* with scene3d in the build (a Scope line, not this criterion).
- The other media fixtures' kit results.

## Outside this folder, for the implementer

- Write `twins/bell-never-registered/lines.json` against the change, as `twins/README.md` describes.

## Safety

The binary and each test's evidence store live under the OS temp folder and are removed after use. Nothing reaches the
network or reads a secret.
