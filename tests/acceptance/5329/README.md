# Acceptance tests for #5329: job tool outputs past 64 MiB, and erode at its 4,097² cap

Written first, blind, from issue #5329, the issue it follows (#969, its text only), the design and the base commit
ded4ab3592, by a job that never saw an implementation; none existed, and no other worktree, branch, pull request or
stash was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- Issue #5329. It has no "Acceptance criteria" section, so its two bullets are its criteria, each keyed by
  `scripts/proof-change.mjs`'s `criterionId` rule on the bullet's text after `- `: `#5329.4efb8dfb` (a tool hands its
  outputs to the host in a form that doesn't hold them all in one string) and `#5329.dc7fd3a5` (`erode` moves to that
  form, and a 4,097² job runs through the host).
- `docs/canvas-primitives.md`, Asset job and its As built notes. (`node scripts/design-section.mjs --issue 969` answers
  BLOCKED: #969 is not among the open issues it reads.)
- At the base, for surfaces only: `packages/extension-host/src/jobs.ts` (`JobTools.runJobTool`, `runTool`, `JOB_OUT`,
  `JOB_MS`), `job-kinds.ts` (`kindOf`, `toolOf`, `JobBytes`), `host-api.ts`; `packages/jobs/asset-tools/index.ts`
  (`erodeJob`), `erode/run-erode.mjs`, `erode/plate.mjs`, `erode/erode.mjs`; `packages/jobs/score` (a job package's
  shape); `packages/hub/src/jobs.ts` (output checks); the suites `969`, `3827` and `3569`.

## Run it

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 node scripts/throttle.mjs test --wait 20 -- npx vitest run --root tests/acceptance/5329 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5329/tsconfig.json
```

Each file opens its own extension host in the test process, on a real record, asks and supervisor, as #3827's suite
does, under `/tmp/dh5329-*`; tools run through the supervisor in the platform sandbox. Nothing leaves the machine and
no model is called. The folder runs alone (`lane.json`): `c2-erode-cap.test.ts` runs erode at 4,097² within one tool
run's 120 s.

## The tests

- `c1-files.test.ts` (`#5329.4efb8dfb`): the fixture package `acceptance/bulk` (`fixtures/bulk`) registers the kind
  `bulk.write` and its tool `bulk-write@1.0.0`, which writes two outputs as files in the folder the host gives it,
  `a` (`a`..`z` repeated) and `b` (`A`..`Z` repeated), `params.bytes` each. Through `runJobTool` with 41,943,040 bytes
  each, the host answers `a` and `b` with exactly those bytes, 80 MiB in all, past the 64 MiB a stdout answer holds. The
  same run on the same host with `DEEP_5329_PLANT=host_reads_stdout_only` fails.
- `c2-erode-folder.test.ts` (`#5329.dc7fd3a5`): erode's entry, run as the host runs it, on a 129 × 129 plate with all
  three stages, given a folder, writes its six outputs there as files named by the outputs, names them in one stdout
  line under 1 KiB, and each file holds the bytes erode answers in base64 for the same job given no folder. With
  `DEEP_5329_PLANT=erode_answers_base64` it writes no file and answers its six outputs in base64.
- `c2-erode-cap.test.ts` (`#5329.dc7fd3a5`): with `packages/jobs/asset-tools` installed, `runJobTool` runs an erode
  job of 4,097 × 4,097 samples (a plate 4,096 m square at 1 m) with one fluvial step, one thermal step and 10,000
  droplets, and answers its six outputs, past 64 MiB in all: the receipt's `size` is `[4097, 4097]` and its stages run
  in order, `height.f64` is 4,097² × 8 bytes whose SHA-256 is the last stage's, `height`, `flow` and `deposit` are
  4,097 × 4,097 16-bit greyscale PNGs, and `drainage` holds 4,097² receivers and areas. The same job with
  `DEEP_5329_PLANT=erode_answers_base64` fails through the host.

## Fixtures

- `fixtures/bulk`: `deepbuild.json`, `index.ts.fixture` and `tool/write.mjs.fixture`; the suite copies it to a temp
  folder, drops the `.fixture` suffixes and writes the copy's digest. Its qualification fixture `thirty` expects
  `a` = `abcdefghijklmnopqrstuvwxyzabcd` and `b` = `ABCDEFGHIJKLMNOPQRSTUVWXYZABCD`. Given no folder it refuses.
- Erode's params cost: at 1,025² these stages took 3 s run bare at load 91 here, so 4,097², 16 times the samples, is
  about 50 s at that load, within the host's 120 s a run.

## Assumed surfaces

Where the issue leaves a shape open, this job chose the one below; the implementer builds to it.

1. **The folder.** For each run of a tool on this machine the host makes an empty folder, grants the tool write to it
   in the sandbox, and gives its absolute path as the field `out` of the stdin object: `{"params", "inputs", "out"}`.
2. **The answer.** A tool that wrote its outputs there answers one stdout line `{"files": [name, …]}`; each name is the
   file `<out>/<name>`, whose bytes are the output of that name. The old answer, `{"outputs": {name: base64}}`, still
   works, and so does `{"refused": text}`. The stdout line stays capped at 64 MiB (`JOB_OUT`).
3. **The host's call.** `runJobTool(tool, kind, params, inputs)` answers as at the base, each output's bytes by name
   (`Record<string, Uint8Array>`), whichever way the tool handed them. A named file that is missing, a link or a folder
   fails the run naming it; no test here asserts it.
4. **Erode.** Given `out`, erode writes `height`, `flow`, `deposit`, `receipt`, `height.f64` and `drainage` as files
   there and answers `{"files": [...]}`; given no `out`, it answers in base64 on stdout as at the base (so #969's suite,
   which runs it bare, still holds), with the same bytes.
5. **Plants.** `DEEP_5329_PLANT=<name>`, read from the host's process environment at each run of a tool and passed on
   to the tool's environment beside `DEEP_TARGET_TRIPLE`: `host_reads_stdout_only` is a host that takes outputs only
   through the one stdout string; `erode_answers_base64` is an erode that ignores `out` and answers in base64 on stdout
   (`twins.json`).
