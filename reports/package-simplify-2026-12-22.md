# KISS and modularity audit, 2026-12-22

Base: main at `658b8cd641`, with main at `3abe466bed` merged in after the work. Asked for: audit package by package,
apply KISS, hill-climb modularity and extensibility, reduce lines, remove unnecessary tests, no regression.

**The change stands at 45,015 lines fewer across 2,094 files.** Main's programs and these gave the same answers
wherever both were asked, app walks, exports and the Linux sandbox included, but for the three edges under "What
behaves differently". Every package, crate and test program builds. Of 1,065 test files and programs that touch the
change, 966 pass, 73 fail in tests main's own record lists by name, 22 more fail on main too, and 4 need something this
run lacks. None fails only here. Three of main's bugs were fixed after that ("Fixed on the way").

Everything here was measured before main's five newest pull requests came in, unless it says otherwise. What has and
hasn't run since is under "Not read, not run".

A first session did most of this on December 21 and was cut off before it could report. Its work was moved onto today's
main, read again in full against main's text, corrected, and carried further with a second pass over every area.

## What changed

| Goal | Change | Lines, about |
|---|---|---|
| Unnecessary tests | 63 acceptance test programs the ledger had already retired, each with its recorded reason. For 62 of them a live test stands at the end of the replacement chain; the subject of the last, `1551/vendored`, no longer exists. 99 ledger rows and 18 `[[test]]` targets go with them. | −12,400 |
| Unnecessary tests | Eight test files and nine single tests that another live test covers, assertion for assertion. | −500 |
| Extensibility: a name in one place | An enum of modes, kinds or planted programs has one `named` function beside it, in place of the two or three lists of the same names main kept. 48 places in 18 crates. In the GPU crates a macro, `deep_gpu::named!`, writes it from the enum's rows (16 places); the canvas crates write it out, because their lint refuses a macro. The hub's plant names are listed once too. | −770 |
| Extensibility: a default in one place | A kind's parameter table names each default once (`spec::from_default`, `without_default`), and a module's manifest is one constructor call, not 25 lines. | −2,600 |
| Modularity: one reader of a document | `document::entries_in` and `elements_in` walk an optional object or list at 505 places in 240 files. Each was four to six lines by hand. | −2,000 |
| Modularity: one home for shared maths | 3D vector, matrix, bounds and quaternion helpers were written again in 44 files beside `deep_canvas::camera`. One seeded random source, one writer of a whole number, one SHA-256 name and one flick count serve every crate that had its own. | −1,000 |
| Modularity: layers that only forward | 110 port members of the hub no domain picks and seven one-caller `wireX` methods; ten private forwarders in the extension host; in deep-shell a text system trait and an asset source trait with one implementation each, and a prompt-builder protocol with one prompt; a platform pair around each function of deep-supervisor. | −715 |
| KISS: code nothing calls | deep-shell's toolkit parts (48 style methods, the persisted dock layout, handlers, file drops), deep-pixels' APNG decoder and encoder options, unreached functions of deep-supervisor and deep-codecs, two one-off picture scripts. | −2,260 |
| KISS: one test harness a crate or package | 54 deep-show tests share `tests/common`, as do those of deep-hook, deep-gpu-layer and deep-replica. Hub and extension-host tests open their hub, box, jobs and record through one helper each. The assertions dropped are those that could not fail or read a function only tests called. | −3,835 |
| KISS: one builder for scripts | 19 pack scripts and 14 WebAssembly build scripts each carried a copy of one builder; the benchmarks carried copies of their timer, judge, socket call and folders. | −1,900 |
| KISS: a block written twice in one crate | The second pass: 681 folds, in every area, of lines one file or crate held more than once. | −8,500 |

The rest is smaller folds of the same kinds. The counts are of handwritten and generated lines together:

| Measure | Main | Now |
|---|---|---|
| Rust lines in a block of eight or more that another place repeats | 9,516 | 6,226 |
| The same in TypeScript and scripts; 6,349 are generated types, about 1,700 the job copies left on purpose | 9,309 | 8,403 |
| Public Rust items nothing else names; 36 of those left are called from the web page | 79 | 37 |
| Tests the ledger skips as retired or failing | 553 | 454 |

## What behaves differently

Nothing a person sees changed. Three edges answer in another way, all on input the shipped programs don't send:

1. **A `batch` column of `deep-show` reads base64 without padding**, as every other column does. It had a decoder of
   its own, which refused that. The shared one refuses an `=` in the middle of the text, which the old one took.
2. **`deep-supervisor serve` no longer knows the lines `start <pid>` and `mkfifo <mode> <path>`.** They answer `ERR
   unknown command`. Nothing in the repository sends either; only a hub older than this helper could.
3. **`deep-physics-vbd` skips a triangle or spring that names a particle past the end**, where main panicked. The
   document check refuses such a mesh before it gets there.

## By package

Lines are source and tests together. The acceptance suites are counted apart.

| Package or crate | Lines | What went |
|---|---|---|
| `packages/hub` | −2,077 | Unread port members; hub, session, box and ask set-ups repeated in 60 tests; the authority-ask body at 16 sites; record files, usage rows and plug-in calls read by hand in several places; the plant list written twice |
| `packages/extension-host` | −418 | Private forwarders, three copies of a loopback server, eleven hand-opened hosts in tests |
| `packages/record`, `asks` | −327 | Records opened by hand beside the helper that opens them, three writings of `ask.answered`, eight of "append and sync" |
| `packages/conformance`, `archive`, `reading`, `supervisor`, `runner` | −464 | Tests that repeated another, stand-in programs and records opened by hand, input kinds listed twice |
| Twenty-four more packages | −289 | Try/finally blocks around a world a helper can close; one judging function in four check kits |
| `deep-show` | −6,293 | 226 gallery files listed twice, planted names in eleven files, PNG and PDF writers, a kit's rows and refusals written by hand, one harness for its tests |
| `deep-canvas-scene3d` | −3,838 | Defaults written twice in every parameter table, vector maths, points and directions through a matrix, a second PNG reader, refusals written out field by field |
| `deep-logic` | −1,988 | Admission and unit reading in six bots, three judges with their own readers, the shell's screens, track entries and worlds built by hand |
| `deep-shell` | −1,685 | Toolkit parts with no caller, one-implementation traits, thirteen empty `id()` answers |
| `deep-gpu-layer`, `deep-gpu` | −1,059 | Planted names in two lists, the read-back submit at 25 places, `composed.rs` |
| `deep-canvas-marks`, `deep-canvas-motion` | −1,680 | Manifests, refusals, bounds and strokes written out by hand, the eased track in six modules |
| `deep-physics-rapier`, `deep-canvas-physics`, `deep-physics-vbd` | −1,604 | One plan constructor, one runner, checkpoint sections written and read by one pair, contact materials, planted names in one list |
| `deep-canvas` | −741 | After adding the shared helpers |
| `deep-canvas-{effects,input,loop,media,export,graph,popup,cells,geo,vector,record,drawn,sheet}` | −2,005 | Interpreter environments, particle births, track entries, one-field wrappers |
| `deep-replica`, `deep-app` | −1,197 | Native-view and wait helpers, the panel tree's readers, a state object nobody read |
| `deep-supervisor`, `deep-hook` | −963 | A platform pair around each function, three readers of the process table, one test harness, one reader of a GitHub or GitLab merge |
| `deep-pixels`, `deep-codecs`, `deep-canvas-test-modules` | −1,254 | The APNG decoder, encoder options nobody picks, `mvhd` to `dref` boxes written twice, one `test_module` instead of a `Module` literal each |
| `deep-net`, `deep-net-host`, `deep-play`, `deep-player` | −749 | Name lists, TLS set-up, a whole run and a redrawn frame written twice |
| Twenty-eight more crates | −1,203 | A few folds each |
| `scripts`, `benchmarks`, root `tests` | −3,279 | One builder, one timer and one judge for each family; five shared test helpers |
| `tests/acceptance`, `known-failures` | −12,395 | The retired suites and their ledger rows |

Read or scanned, and left as they are:
`packages/{briefs,buying,channels,otlp,resolver-decisions,routing-replay,sources,wiki,workspaces}` and 21 crates.
`packages/jobs` changed only in its formula module.

Two scans over the live package and crate tests found nothing more to remove. Of 6,190 tests, 23 pairs have bodies four
fifths alike, and each differs in the one input it is about. Of 6,211 tests, none lacks an assertion.

## Checked

Main's programs and this change's were built with the same settings and asked the same questions, on today's text.

| What was compared, main's answers against these | Result |
|---|---|
| `deep-show` on 1,849 inputs: every gallery, pack and fixture document, 1,323 documents broken on purpose, pictures included | 2,885 answers equal, 0 different |
| Exports of 124 documents: PNG, PDF, SVG, slides, Lottie, GIF, glTF, web page, contact sheet, die line | all 1,028 answers and files equal but for clocks, process numbers, free disk space and the glTF validator's own run time |
| `deep-gpu`: 1,671 calls over the documents (2D layers, windows, films, live sessions, 3D views), 115 of its own suites and probes, each of its 427 planted programs | 10,646 files equal; two answers differ, in a memory reading and in the order two GPU events arrive, where main also differs from itself |
| `deep-physics` on 244 worlds; `deep-replica` on 23 app views | 3,274 and 71 answers equal, 0 different |
| Fifteen small programs that answer line by line (`deep-canvas`, `deep-layout`, `deep-motion`, `deep-input`, `deep-graph`, `deep-logic`, `deep-policy`, `deep-oracle` and others) | 24,159 answers equal; the 3 that differ are timings |
| The text programs, on 1,601 lines | 11,184 answers equal, 0 different |
| The rebuilt formula module, on 23,740 formulas | 23,740 answers equal |
| `deep-supervisor`: 160 lines, 39 command lines, the table of 1,081 processes, its leash and its watch | all equal |
| `deep-relay` under its own check client and raw requests; `deep-net-host` serving a game, and exported games | PASS on both builds; all files and answers equal |
| The app itself, without a window (`deep-drive`): 300 random walks over recorded sessions, 16,657 clicks, keys, typed texts and page opens, the whole window read after each, and 1,943 pictures | equal; 3 walks differed at first on a note the app writes ten seconds after the hub goes, as main does against itself, and each came out equal on a repeat |
| `deep-journey-cdp`: 31 journeys through a page in headless Chrome, with failing, hanging and broken ones among them | equal, their 72 pictures included; one picture differed in main's first run, and in none of 12 repeats of both |
| `deep-hook` deciding 7,832 tool calls against the shipped rules, some 970 of them refused | all equal, words included; five that main's busy first run refused with "couldn't read its guards within 500 ms" were asked five times again on both |
| `deep-hook`'s MCP server: its 16 tools and 2 actions | equal but for one line about a 50 ms wait |
| The digests of all 23 canvas modules | equal |
| Work done by `deep-show` in five cases: start, show and audit, name what is wrong, 14 large documents at 40 instants, draw at 3 instants | instructions −0.7% to 0.0%, peak memory −0.6% to +1.2% |
| The commands, folders and variables ten WebAssembly build scripts give their compilers, in nine set-ups each, failures and missing tools among them | the same in all 90 |
| The 19 pack scripts, main's and these, each on its own copy of main's tree | the printed results and all 897 files equal, and equal to the committed packs, but for the build folder's path that `mech` writes into four modules |
| Every name a person, a script or another program can use: 1,033 flags, 317 environment names, 21,000 codes and names in quotes, 1,119 names the packages export, every cargo feature, program and npm script | none gone but the retired suites' names and three planted names only they used, two variables that told a test where to keep pictures, and 12 exports nothing imports |
| Every import in 18,589 scripts and tests, the acceptance suites included | none broken that isn't on main |

The first session ran these on its own version of the tree, and what they cover has changed little or not at all since:

| What was compared | Result |
|---|---|
| 13 rewritten lints, old text and new | same output; today's 49 quick lints fail exactly where main's do |
| The changed benchmarks, old text and new: 16 modes of `canvas.mjs` and 5 more given the same recorded program; 488 readings through the 14 judges, broken ones among them | same documents, calls and printed results but for the clock; every reading judged alike |
| A kind's parameter table (342 rows), the gallery list (226 names), names to variants (2,980 pairs) | same rows; none changed its meaning |

| Check | Result |
|---|---|
| Build of every package, and of every program and test program of the Rust workspace | exit 0 |
| Type check (`tsc --noEmit`) | three errors, all main's (`reach-scope.test.ts:90` twice, `tool-replies.test.ts:7`) |
| `cargo fmt --check`; `clippy` on the workspace, every target | clean; one warning, main's (`scene_view/tests.rs:926`) |
| Linux (musl), the whole workspace and `deep-supervisor`'s tests | compiles, no finding |
| Windows, six crates | one error, main's (`hub_down` in `views.rs`) |
| The web player in its three sizes, and the 32-bit lane (`scripts/wasm32.mjs`) | compile and pass, no finding |
| Each of the 83 crates checked alone, as a release builds it; `deep-show` with every test feature | no finding |
| 22 crates of their own under `tests/acceptance` and `spikes` | 17 compile; five don't against main's text either: `1997/{shadow,table}`, `1997-redraft-ac3/table`, `2700/probe`, `4759/probe` |
| Every build feature on | one error, main's (`scene_view/tests.rs:190`, with `canvas-fixture`) |
| Size, comment and wait ceilings | pass, and lowered where a file shrank; none raised |
| Tests other suites or scripts name | none gone |
| Planted programs that edit a source line | 1,921 of 2,069 still apply, the same ones as on main |
| `deep-supervisor` on Linux 6.8, in a local VM: one program tried under six grants with everything it could read, write, reach and be refused, and the helper's line protocol | equal but for the removed `start <pid>` line |
| `quiet-check`: 164 pages of the app, at two window sizes, light and dark | 0 findings |
| Package and script tests | 487 files, every changed one among them: 441 pass, 2 need another machine. 34 fail in tests that main's own record lists by name, and 10 more fail on main too ("Red on main"). None fails only here |
| Rust tests | 578 programs: 525 pass. 39 fail in tests that main's own record lists by name, and 12 more fail alike on main, asked at the same moment. 2 aren't failures ("Red on main"). None fails only here |

## What the review caught in the first session's work

Ten fresh readers and the lead compared every changed file with main's text. They found 35 things. Each was checked and
settled:

- **A test that no longer compiled**: two helpers of `Bounds` that `crates/deep-shell/tests/render.rs` calls.
- **Three planted wrong programs that could no longer build** (#1471, #2243, #5551) and a helper of #2065's test that
  plain Node could no longer load, because a name they use had gone. The names are back.
- **A web page's results post that breaks off counted as whole** in `deep-show`. It is dropped again, as on main.
- **The race form of `logic@1`**, which the first session had repaired in its own words. Main repaired it in another
  place, and its text keeps every saved game's digest. The change carries main's text.
- **Two test files of #2324 deleted without a replacement**, and with them the planted engine build they compare. All
  of it is back as on main, still listed as retired.
- **Four folds that made the code longer or harder to read.** They read as on main again.

The rest were stale words in READMEs, lane files and one design record, and comment counts.

## Red on main, not from this change

Each fails the same way on main's own text, built and asked beside this change.

**Broken programs**

1. **A release `deep-show` refuses six modules at start.** `crates/deep-show/kit-ledger.json` holds older digests of
   effects, export, geo, logic, physics and scene3d than the tree has, so `scripts/kit-ledger.mjs` fails, and a release
   build admits only what the ledger passed (`crates/deep-show/src/kit/ledger.rs`). A canvas kit run writes the new
   rows.
2. **`deep-gpu`'s `host` call refuses every document**, since #1369. `views::hosted` puts a `declared_size` into the
   document, and the envelope's list of fields doesn't name it.
3. **`deep-app` doesn't compile for Windows**: `crates/deep-app/src/views.rs` uses `crate::hub_down`, a module that is
   `#[cfg(unix)]`. **Its tests don't compile with the `canvas-fixture` feature**: `scene_view/tests.rs:190` calls an
   `as_bytes` that `painter::Overlay` doesn't have.

**Checks**

4. **`scripts/canvas-lint.mjs`**, 6 findings: `powi` in `deep-canvas-physics/src/kit/vehicles/tyres.rs` (2), a
   `HashMap` in `deep-canvas-scene3d/src/shade.rs` (2), and sRGB through `powf` in `deep-gpu-layer/src/finals.rs` and
   `deep-scene3d-render/src/path.rs`.
5. **`cache-lint`**, 5: `finals.rs:257`, two `Box::leak` in deep-player's `play.rs`, `TABLES` in deep-scene3d-render's
   `path.rs` and a `Box::leak` in its `shader_layout.rs:123`. **`wide-target-lint`**, 2: `rays.rs:20` and
   `rays/denoise.rs:13`. **`wait-ratchet`**, 3 fixed waits in `packages/hub/test/typed-rules-saved.test.ts`.
6. **`repo-rules`**: `packages/hub/test/startup-memory.test.ts:198` sets a V8 flag. **`loads-lint`**:
   `tests/acceptance/284/helpers.ts:186`. **`alone-lint`**: `5877-redraft-f` and `-g`. **`known-failures-check`**: a
   #2706 entry names the closed #5256. The taste lane names 15 records whose maker is prose.

**Tests**

7. **39 Rust test programs** fail in the tests main's own recorded runs list. Twelve more fail in the same tests on
   both trees, run at the same moment:
   - `heightmap_plate`: item 2. `acceptance_2662_redraft_5409_goldens`: retired, and the ledger says why.
   - `deep-show`'s own `the_published_schedule_matches_its_committed_snapshot`: `schedule/r2.json` holds an older
     digest of `scene3d@1`. Its `every_structured_field_prints_forms_that_take_its_own_values` and
     `projection_placement_closure_898`: the forms of `mesh.asset@1.visemes` and `projection@1.placement` aren't in the
     form language (#1371).
   - `shader_layout::closed`: `Mat` and `Inst` in `path.rs` (#178) are in no layout list.
     `acceptance_3256_twin_shaders`: main moved `const SHADER` into `scene_source.rs`. `acceptance_3016_noop`: line 415
     of the technical design.
   - `box_and_menus`, the test with the hub stopped (#6262): it looks for the hub's line at the heading's height, and
     the page on the right writes one there.
   - The `chains` programs of #5335, #5365, #5367 and #5408 in `deep-logic`: they hold an instruction's time on this
     Mac against a limit recorded on another model.

   Two more fail now and then, on main too: `busy_disk` of `deep-hook` on a busy disk, and `gallery` of `deep-show`,
   whose tests share one folder that each deletes after every call. Both passed here while main's failed beside them.
   `lists_1477` and `deep_shell_macros` are no failures: the first is a tool that wants a command, and the second needs
   a library path that only cargo sets.
8. **Hub tests that take the record's first ask** (`answer-after-restart`, `answer-options`, `notification-idle` and
   `waiter-bound`). On this Mac the hub's doctor raises an `unblock` ask of its own first, so they answer the wrong
   one. Asking for the ask by its question fixes each in one line.
9. **`dead-ends-race`** of the hub: since #5164 a `work.attempt` event must name its `agent`, and the test leaves it
   out. **`claim-numbers`**: since #5439 a timing check needs five repeats a side, and the test gives two.
10. **`work-show-race`** of the hub: the played agent pushes before the hub has recorded which session its run started,
    so the hub asks you about the push and the race waits for good. In a run on both at once the question came 23 ms
    too early on main and 26 ms here. #6275, merged since, makes the gate wait.
11. **Hub tests that fail alike on both trees, run at the same moment on a busy machine.** Only the first has a known
    cause:
    - four of `monitor-ends`: the first bug under "Fixed on the way". All four pass since the fix, and fail on main at
      the same moment;
    - two of `loop-starters`: a stop whose reply is empty;
    - one of `late-failures-hub`: the idle agent isn't woken within 10 seconds of the failed check;
    - one of `typed-rules-saved`: five decisions in the record where it expects one;
    - five of `codex-hub`: a prompt, a held stop and a resumed thread the record doesn't show yet, or shows otherwise.
      The fifth, the hub asking Codex for its trust, comes and goes: it failed in four of eight repeats on main and six
      here, and a probe of its steps at the same moments succeeded 6 times in 16 on main and 9 here.
12. **`bays`** in `tests/`, two tests: `scripts/fetch-lock.json` is now 1.06 MB, past the 1 MiB one of them reads a
    file in. The other finds no `target/debug/deps` after its build; why isn't known.

## Fixed on the way

Three of main's bugs, met in this audit and fixed after it, on December 22. Each is a commit of its own. Their tests
ran that day from 13:14 to 13:28, here and on main at the same moment, and what those runs left open in two short ones
at 16:48 and 18:33. The owner let them wait for a slot past the repository's hour.

1. **A late stop lost its claim while a monitor's watch ran** (`packages/hub/src/stop-judging.ts`, `judgeEnded`).
   `deep-hook` gives the hub about 50 ms. On a busy machine it gives up, and the hub replays the stop. With a watch
   still running, main then judged a change request at once, while the agent was still waiting on its watch, and a
   question never, not even once the watch had ended. Now nothing is judged until the watch ends, as after a stop that
   came in time. It is one more condition on one line.
   - Its test, `packages/hub/test/late-stop-watch.test.ts`, writes the late stop into the spool itself, so it needs no
     busy machine.
   - `monitor-ends`: four of its seven tests fail on main, where the stop is never judged. All seven pass here.
   - `tests/acceptance/997/replay`: its two replays fail on main with the message of windoliver/deepbuild#6280, and
     pass here. So that issue has this cause. Its two tests of the merge base's reading fail on both: they expect a row
     to read `finished`, and since #2018 it reads `says done`.
   - The same recorded session with its first stop held back on purpose: main's row reads `says done` at all four
     stops, and you are notified at each. Here it waits on its monitor three times, is judged once after the watch, and
     notifies you once.
   - Its own test has one case, a question. Main never judges it, because the late stop is judged while the watch still
     runs and not again after it. It passes here and fails on main for that reason: main records the stop and the
     session's end, and no claim. The test ends the session only once the replay is over; ended sooner, main could
     judge the question too.
   - A second case, a change request, was taken out of it. Main judges that one too early but at no fixed moment, so
     the test passed there once. The two recorded sessions above show it instead.
2. **A process with more than 16 KB of command line and environment had no run token**
   (`crates/deep-supervisor/src/macos.rs`, `read_procargs2`, since #4483). macOS answers a buffer that is too small
   with the end of the text and no error, so the token was looked for in the wrong place. The supervisor now asks once,
   with room for the longest answer macOS gives, 1 MB, as `deep-hook` already did: 20 lines fewer.
   - Its test, `crates/deep-supervisor/tests/run_token.rs`, passes here. On main it fails at 17,000 bytes, where the
     token reads as missing. The crate's seven unit tests, `leases` and the two token tests of #4483 pass here.
   - `supervisor.test.ts` failed one of its seven tests here in each of the first two runs, a different one each time.
     It passed all seven in the third, and on main. Both failures are races in main's tests, and not the fix:
     - "a filter refusal the record did not take": `leases.test.ts` also named a run `run:AGAIN`, and both files
       reached that run in the same seconds. A supervisor finds its run's processes on the whole machine by the run's
       name, so one file's cleanup stopped the other's process. Made on purpose, the clash stopped the run in 4 of 5
       tries on main and 3 of 5 here; under a name of its own it did its work in 20 of 20 on both. The run in
       `leases.test.ts` is now `run:REFUSED`.
     - "a cleaned run has no scan of its sandbox still running": the test counts child processes from a number that has
       held still for 50 ms. A supervisor starts short probe processes of its own when it opens. At load 32, 11 of 40
       of them took longer than that with main's helper and 12 of 40 with this one. The count then starts one too high
       and no scan is noticed. The test's own steps, 14 rounds on each side, showed that once, here: the count started
       at 1, a probe, and neither cleanup saw a scan. The other 27 rounds started at 0 and saw a scan in both. So on
       main it is worked out and not seen. Nothing in this change reaches it: the supervisor's TypeScript and the
       test's text are main's, and the helper's probe takes the same steps. The test is unchanged.
   - Both programs were asked for the token of a started process at 109 sizes, from 100 to 1,045,000 bytes of argument,
     most of them around the edge. This one reads every token. Main's reads the 52 whose whole text is up to 16,412
     bytes, and none of the 57 past that.
   - Time, both programs in turn over 950 processes, debug builds, load 108: at the fastest 25.6 µs a process on both,
     at the median 49 on main and 64 here. The process table, which reads no token: 2.3 ms on main and 2.4 here.
   - No process left alive by this was seen. A run that starts itself again with 40,000 or 900,000 bytes of argument
     was gone after its cleanup on both sides, in DeepBuild's sandbox and in its own.

3. **A session whose start is missing from the record got no check** (`packages/hub/src/ask-tasks.ts`, and `deep_claim`
   in `mcp-operations.ts`). The stop went through with "says done", its claim was in the record, and no check ever
   started. A task is opened under its session's own ID, but both files looked for it by the thread in the
   `session.start` event alone. Without that event a stop found no task and made a bare claim that nothing judges, and
   `deep_claim`, given no task, named the last message, which after a question is no task at all. Now both use one
   lookup, `threadSql` in `hub-shared.ts`, which takes the session's own ID when the record holds no start.
   - It was seen in 2 of 28 runs of issue 322's scenario, on a loaded machine. One way to lose a start is in
     `deep-hook`: the hub doesn't answer in time, and the write to the spool takes longer than 45 ms. That is as
     before.
   - Its two tests, in `packages/hub/test/stop-spec.test.ts`, send a real hub a prompt and no start. Both pass here and
     fail on main: the stop gets no verdict there, and `deep_claim` names the question instead of the open task. The
     file's three older tests pass on both.
   - Issue 322's scenario with the start held back: main's claim has no definition and no verdict, and this one's has
     both.
   - With a start in the record both builds answer the same, also when it names a thread other than the session.

The tests beside these files ran with them: 141 tests in 36 files, 128 pass. Of the thirteen that fail, eleven fail on
main too: three of `claim-numbers`, two each of `tests/acceptance/322/early-claim` and `997/replay`, and one each of
`deep-server`, `late-failures-hub`, `verdict-stop` and `replay-sync`. The other two are explained above.
`codex-loop-verdict` was cut off at 300 seconds on both sides; it fails at about 308 here, and in every run of main's
own watch.

The hub's real build makes the very files these tests ran on, all 290. The tests ran on a debug build of the
supervisor's helper. Its release build reads the token at all 11 lengths tried, up to 1,045,000 bytes, and main's only
at 100 and 8,000. The supervisor's two test files pass on the release build too, 12 tests.

## Found and not fixed

Bugs in main's own code, met on the way. They were read, not run, so each needs a failing test first.

1. **A body isn't found once a world has eleven or more of an ensemble, or a breakable**
   (`crates/deep-physics-rapier/src/lib.rs`, `handle_of`). It searches the list in plain text order, but the list is
   kept with `crate#2` before `crate#10`. A force on such a body is skipped, an input is refused `no_target`.
2. **The app's restart button registers a login service for any home** (`crates/deep-app/src/hub_down.rs`, `restart`),
   without the check for a temporary home that `packages/hub/src/service.ts` makes (#2203). One of the first session's
   own app walks hit it on December 21: a scratch home's hub ran as `com.deepbuild.hub` from 20:38 until it was found
   and unloaded at 20:43.
3. `crates/deep-hdr/src/ktx2.rs`, `level_bytes`: the size multiplies without a check, so a header that claims 2³¹ by
   2³¹ pixels wraps to 0 bytes in a release build and passes the cap.
4. `crates/deep-logic/src/pictures.rs`, `asset_value`: panics on a 64-byte hash that holds other than ASCII.
5. `crates/deep-canvas-effects/src/particles/eval.rs`, `fates`: a child that bursts at its parent's births takes them
   from the constant `spec.rate` and ignores a keyed rate, a moving anchor and lanes.
6. `crates/deep-scene3d-render/src/path.rs`, `read_back`: the only mapped read-back without the
   `deep_gpu::readback::to_host` barrier. On Linux with Vulkan a path-traced final could read the bytes too early.
7. `crates/deep-show/src/modes.rs` and `synth.rs`, `frame_flicks`: a frame rate written `[30, 1]` samples motion paths
   at 60 a second, and `"30/1"` isn't read in the other.
8. `crates/deep-text-render/src/main.rs`, `render_frames`: a refused frames request leaves three planted faults on for
   the next one.
9. `packages/hub/src/trusted-actions.ts`, `asYou()`: a refused pack rule or gateway token is told "Who is on a project
   changes from your own terminal", which is another action's reason.
10. `packages/hub/src/forge.ts` reads only `### Depends on`; `work.ts` reads any heading level and case. The two can
    name a different next issue of an epic.
11. `packs/mech-1.0.0/objects/{gear,cam}.wasm` and two under `plants/` hold the full path of the folder they were built
    in, a home folder included. A fix changes the pack's digests.
12. **Proofs whose planted wrong program no longer fits main's text**: 143 of 2,083 planted lines, and whole-file
    copies of #490, #491, #881, #2086, #2694, #2700, #2740 and #3282. Each such criterion reads `BLOCKED` when its
    proof is run.
13. Five test files under `scripts/` run in no lane: `approval-at-lines`, `evidence-media-push`,
    `loads-lint-made-up-idle`, `proof-rust-tests` and `proof-vitest-each-file` (`.test.mjs`).
14. `packages/hub/test/status-slow-health.test.ts` leaves a hub running each time it fails, which on this Mac is every
    time. Its clean-up needs the hub's PID, and it learns that only from the answer that didn't come.

## Yours to decide

- **wgpu descriptors, about −2,400 lines.** Some 500 places in six GPU crates write a descriptor out in full where
  every field but two or three is the default. A shared helper would touch about 100 files at once. The session's
  permission check stopped it, so it waits for you.
- **`tests/acceptance/2659/fixtures/documents.json` is 1.4 million lines** (27.7 MB). A generator would do.
- **`spikes/2401` (818 lines) and `spikes/4373` (1,528 lines).** Their issues are closed, but #1796 and #2324 may still
  refer to the first.
- **One-off picture scripts only evidence pages name**: `limit-4291-shots`, `kit-191-shots`, `checkpoint-239-reports`,
  `checkpoint-239-films` and `scripts/agents-page-shots/`.

## Left alone, with reasons

- **The png, glb and deflate copies in `packages/jobs`, and the small types repeated in `packages/channels` and
  `packages/sources`.** Each folder there is copied alone at install and may import nothing outside itself (the
  READMEs, "What it may import").
- **Copies inside `packages/checks` packs.** A fold changes the pack's stamped digest.
- **Eight retired suites still named by something live**: `149-redraft-ac5`, `214-redraft-5376`, `506-redraft-ac5`,
  `687/ac16-taste`, `1916-redraft-a` and `-b`, `212-redraft-5409/ac5-budget-threads`,
  `acceptance_2662_redraft_5409_goldens`.
- **What still repeats in Rust**: trait signatures, the ported jpeg code, constant tables with other numbers, two
  interpreters on a hot path, and the self-contained job tools.
- **36 exports of `crates/deep-player/src/page.rs` no Rust names.** The web page calls them.
- **Committed WebAssembly.** The web player and the jobs keep the modules main built. The formula typesetter is the
  exception: its source changed, and #4458's suite compares the module with a rebuild. It is rebuilt, 4.6 kB smaller,
  and its package digest is stamped again. On 23,740 formulas, wrong ones among them, it answers as main's does.

## Merging

**Main moved by five pull requests** after this change's base: #6295 (road traffic), #6270 (a bot that plays from the
picture), #6282 (instant replay), #6288 (stacks of slabs) and #6275 (the differences a reference shows). They are
merged in: 31 conflicts, in 23 of the 309 files main had changed. Most were both sides adding to one list. Two calls in
main's new code used a function this change had renamed or removed, which git can't see. So main's new lines were
searched for every import, changed argument list, changed type and removed file; those two were all it found. The
compiler has the last word.

**Two other audits of the same night** touch the same files. A trial merge on copies, before main's five came in:

| Worktree | Files both changed | Merge clean | What conflicts, and the way through |
|---|---|---|---|
| `canvas-rendering-audit-2ded70` | 17 | 13 | `deep-canvas/src/document/variants.rs`: its `already_set` test goes inside this change's `elements_in` loop. `deep-play/src/scene.rs`: the import list. Two ceiling lists of `deep-scene3d-render`: the lower number, then the ratchet again. |
| `uiux-simplify-agentic-dd7f9f` | 44 | 34 | Four ceiling lists. In the hub `core.ts` (its `hear` line goes into this change's `events` wiring), `work.ts` (this change's one `askedUnder` query against its narrower `OpenAsk`), the imports of `rule-load.ts`, `siblings.ts` and `run-answers.test.ts`, and `holds.test.ts` (this change's `opened` helper takes its `name` argument). |

Whichever lands second takes these on.

**The 37 pull requests open at 08:30**, each tried against this change. Seven conflict with main already. Of the other
30, nine merge clean and 21 conflict, in one to six files each: 52 conflicts over 40 files, 15 of them ceiling lists
and ledger rows. The most are in #6289 and #6282 (six each; the second is merged in since), #6242 and #6285 (five
each).

So the cheap order is: the pull requests that are ready first, then one more merge of main into this change.

The retired test files are a commit of their own, the first, because merging it is what approves their removal (#3850).

## Not read, not run

**On the tree with main merged in**

- Passed: `cargo fmt`, the lock file, the types of the 99 TypeScript files main had changed, and the 49 quick lints.
  The lints that fail give the findings under "Red on main" and no other.
- **Not compiled, and no test run yet.** Both wait for a turn in this Mac's build line, asked for at 15:18.

**Past the repository's limits**

- Testing a change may take an hour here. The two test turns took 75 minutes, the repeats after them fifteen more, and
  the waits for grants hours. The change is too wide for one hour, and stopping there would have left 19 files and
  programs without an answer.
- The first session had paused its `clippy` run for a grant and may have held up other sessions' cargo for about 80
  seconds.

**Not run**

- **The live acceptance suites, 3,126 folders.** Their Rust programs ran where the workspace builds them; the others
  did not. What stands in for them: the program comparison above, and the checks of the names, imports, paths and
  planted lines they use.
- **The windowed programs of `deep-shell`, `deep-live` and `deep-app`.** They open real windows on the owner's screen.
  The app was driven without a window instead.
- **PowerPoint decks** were compared up to `blocked`, because this Mac has no LibreOffice.
- **Benchmarks on a release build.** The scripts' text was compared, so no real timing was taken. Edited and never
  started: `doctor`, `pi-client`, `hub`, `hub-launchd`, `hub-soak`, `hub-churn`, `phone-reads`, `app-select-700`,
  `playtest`, `particle-landing`, `operator-subset` and `export-436`, and `scripts/kit-191-shots.mjs` and
  `limit-4291-shots.mjs`. Main's own `deep-list`, `inbox`, `package-processes` and the 60 Hz half of `hosted-terminals`
  don't finish on this Mac either.
- **The committed WebAssembly was not rebuilt**, but for the formula module. No check compares the other modules with a
  rebuild.
- **Sixteen unchanged package tests beside changed source**: `regressions` of checks-command, `github`,
  `confirm-enroll`, `drive`, `gate-identity`, `loop-transcript`, `mcp-tool-digests` and `shared-runs-hub` of the hub,
  and eight of the supervisor (`check-host`, `denied-ceiling`, `egress`, `egress-absolute-form`, `guarded-writes`,
  `node-runtime`, `scan`, `seatbelt`).

**Not read in search of folds**

- `deep-hook`: `shell.rs` (2,434 lines), `matcher.rs` (1,610) and `matcher/` (about 4,500), the guard's own reading of
  a command. Left alone on purpose: a fold there could let a refused command through.
- `deep-canvas-vector/src/svg.rs` (2,268), most of `deep-canvas-export/src/pptx.rs`, `deep-canvas-geo`: `layer.rs` and
  `furniture.rs` from line 520, `deep-shell`: `ui/app.rs` and `ui/test_support.rs`.
- `deep-supervisor`: `macos.rs` and the rest of `linux.rs`; `deep-evidence`: `scrub.rs` and `fields.rs` from line
  1,000.
- `scripts`: `agent-harness`, `census`, `import-lane`, `oracle-lane` and `foley-pack` in part, `corpus`,
  `cldr-number-marks`, `physics-build`, `job-look`, `body-fixtures`, the other `checkpoint-*` and `corpus-*`, and about
  40 small ones; `benchmarks/canvas.mjs` from line 130.
- Most tests of `deep-app` and `deep-hook`, and the unit tests inside the canvas crates, were sampled, not read
  through.
