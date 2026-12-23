# Acceptance tests for #6189: a tool's build covers the files its run reads

Written first, blind, by a job that saw the issue, the design and the base commit (`8993ba82`) only; no implementation
of #6189 exists there. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #6189: the description (one name@version is one build; a shared `run.dir` re-versions every tool in it) and
  its two criteria.
- `docs/canvas-primitives.md`: Asset job's Semantics (a tool's build, qualification, `deep.registerJobTool`) and
  "A tool's build as built" (#6189): the build covers the entry, every file of `run.dir` a counted script names by a
  quoted path relative to the script's own folder, as an import or as data, and each `package.json` above a counted
  file; "A file the tool doesn't count can change and the tool keeps its build and its name@version, while every tool
  that counts the file is refused under its old one."
- `docs/technical-design.md`: Dogfooding, Wrong programs, Criteria to tests, Repo guards. `AGENTS.md`.
- At the base, for surfaces and conventions only: `packages/extension-host/src/job-kinds.ts` (`buildOf`, the
  `job-build-entry-only` plant), `packages/extension-host/src/jobs.ts` (`qualify`: the order tools are judged in, the
  refusal's words, how a tool's process is started), `packages/jobs/asset-tools/mesh` and `packages/jobs/game/tool`
  (how a tool reads a data file: `readFileSync(new URL('./x', import.meta.url))`), and the suites `1922` (its world,
  imported here; its `more` plug-in and `rebuild.test.ts` as the template), `6171` and `1910` (layout).

## Criteria and files

| AC | ID | File | Tests |
|---|---|---|---|
| AC1 | `#6189.3ad0ff31` | `ac1-keeps.test.ts` | two, one per changed file: the package installs again, the tools that don't read the file keep name@version and build and run, the reader joins at its next version |
| AC2 | `#6189.47ffc735` | `ac2-refused.test.ts` | two, one per changed file: every version kept, the install is refused naming the reader; the same judge fails the hub planted as `job-build-entry-only`, naming the file |

## The surface under test

All of it is #1922's, through `tests/acceptance/1922/helpers.ts`: a real hub (`deep hub run`) in a temp home, plug-ins
installed with `deep install <folder>` (refused = a non-zero exit; "naming" reads stdout and stderr together),
`deep_job {op: list}` through a `deep mcp` for each tool's `plugin` and `build`, `deep_job {op: run}` for a run, and
`DEEP_HUB_PLANT` for the planted hub. Each world first installs #1922's `test/upper-kind`, which holds the kind
`test.upper` and its three qualification fixtures.

## The fixture package (`fixtures/shared`, laid out by `helpers.ts` `sharedPlugin`)

`test/shared-run` registers three tools of `test.upper` through `deep.registerJobTool`, all with `run.dir` = `tool`.
`probe.json`, written per use, names each tool's name@version and entry; the manifest's `job_tools` lists them in the
order below.

| Tool | Entry | Files its run reads |
|---|---|---|
| `shared-plain` | `tool/plain.mjs` | imports `./case.mjs` |
| `shared-import` | `tool/marked.mjs` | imports `./case.mjs` and `./mark.mjs` |
| `shared-data` | `tool/table.mjs` | imports `./case.mjs`; reads `./table.json` with `readFileSync(new URL('./table.json', import.meta.url))` |

`case.mjs` holds what every tool does (the text in upper case, the stdin and stdout of #1922's tool). `mark.mjs` and
`table.json` each hold the text `mark-a`; a change writes `mark-b` there, so the file changes and what each tool
writes doesn't. The two changes, each read by one tool only:

| Changed file | Its reader | How |
|---|---|---|
| `tool/mark.mjs` | `shared-import` | imports it |
| `tool/table.json` | `shared-data` | reads it as data |

## How each criterion is read

- **AC1** (`judgeKeeps`): `test/shared-run@1.0.0` is installed with every tool at `1.0.0`, and `deep_job` lists a
  build for each. The package is installed again as `1.0.1` with the one file changed and its reader at `1.0.1`, the
  other two tools still at `1.0.0`. The test asserts the install exits 0, then that the judge found nothing: each
  other tool is listed at `1.0.0` under `test/shared-run` with the build it had before, and runs "abc" to "ABC" by
  hash; the reader is listed at `1.0.1`.
- **AC2** (`judgeRefused`): after the same first install, the package is installed again as `1.0.0` with the one file
  changed and every tool still at `1.0.0`. The test asserts the install exits non-zero, then that the judge found
  nothing: the refusal names the reader's `name@1.0.0`, and `deep_job` still lists it with the build it qualified as.
  The same judge then runs in a hub started with `DEEP_HUB_PLANT=job-build-entry-only`, where it must report exactly
  one failure that says the reader "was accepted" and names the changed file.

## The wrong program each test fails on

| Test | Wrong program | How it fails there |
|---|---|---|
| AC1, both | the base, whose build is the digest of the whole `run.dir` | the second install is refused at `shared-plain@1.0.0`, so `expect(again.code).toBe(0)` fails |
| AC2, both | the base | every tool's build changed, the refusal names `shared-plain@1.0.0`, the first tool judged, and not the reader, so `expect(right.failures).toEqual([])` fails |
| AC2, both | a host that hashes only the entry | the install is accepted: `expect(right.again.code).not.toBe(0)` fails. The base ships it as the plant, which the test's second half reads; a twin of the same lines fails the first half |
| AC2, both | a host that stops comparing builds (a twin, added by someone else) | the install is accepted: `expect(right.again.code).not.toBe(0)` fails |

No twin and no `twins.json` is written here.

## Choices where the issue and the design are silent

- **The package's version.** "Installing the package again" is read as the package at its next version when one of
  its tools takes a new version (AC1), and at the same version when no tool's version changes (AC2, as #1922's AC6
  installs a changed tool again).
- **"Keeps its name@version and qualifies"** is read as: the install is not refused, `deep_job` lists the tool under
  the same name@version with the same `build`, and it runs. The build staying the same is the design's ("the tool
  keeps its build and its name@version").
- **"Still refused under its old name@version"** is read as the install exiting non-zero with the reader's
  name@version in what it says. Which builds the refusal names is #1922 AC6's, not read here.
- **Reads as data** is the base's own tools' way, `readFileSync(new URL('./table.json', import.meta.url))`: a quoted
  path relative to the script's own folder.
- **One test per changed file holds both halves of AC2**, the right hub and the planted one, so each test carrying the
  criterion's ID fails on the base and on either wrong host.

## Run them

As #1922's suite: the workspaces built (`packages/cli/dist/main.js`) and `target/debug/deep-hook`, then

```sh
NO_COLOR=1 npx vitest run --root tests/acceptance/6189 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6189/tsconfig.json
```

The suite runs alone (`lane.json`): every test starts real hubs (six in all) that qualify and run tools through the
supervisor in the platform sandbox, as #1922's folder does. Every hub, `deep mcp` and temp folder is the imported 1922
world's, under `/tmp/dh1922-*`, stopped by PID and removed after each file. The proof of each run is written to
`$TMPDIR/deep-6189-proof/`. This suite adds no wait of its own; the 500 ms window after a run is #1922's `runJob`.

## Not covered

- The sandbox holding a run to its counted files ("a read of any other file there fails"): no criterion of the issue
  reads it.
- A file reached through a second script (entry imports A, A imports B), a folder named whole, `package.json` above a
  counted file, and tools that count their whole `run.dir` (a path that isn't a quoted string, a provider, the decode
  worker, the canvas core): the design names them, the criteria don't.
- "A build recorded as the whole folder's digest stands for as long as the folder is unchanged": a hub that
  qualified the package on the base and is then upgraded isn't started here; both installs are one host's.
- asset-tools' `mesh/` and game's `tool/` themselves: the criteria are read on a test package, so no pinned
  name@version of another suite is touched.
- A host that stops comparing builds has no plant at the base; AC2 fails on it by reading (the install is accepted),
  proven only once its twin is added.
