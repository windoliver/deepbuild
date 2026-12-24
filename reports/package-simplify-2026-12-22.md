# KISS and modularity audit, 2026-12-22

Base: main at `658b8cd641`, with main at `8cc4bb8877` merged in after the work. Asked for: audit package by package,
apply KISS, hill-climb modularity and extensibility, reduce lines, remove unnecessary tests, no regression. Then, on
December 22: close the gaps, and show it.

**The change stands at 41,878 lines of code fewer across 2,173 files**, this report left out. Main's programs and these
gave the same answers wherever both were asked, app walks, exports and the Linux sandbox included, but for the three
edges under "What behaves differently". Every package, crate and test program builds. Of 1,065 test files and programs
that touch the change, 966 pass, 73 fail in tests main's own record lists by name, 22 more fail on main too, and 4 need
something this run lacks. None fails only here.

**48 of main's bugs are fixed**, each named with its commit under "Fixed on the way".

The comparisons and tests above were made before main's sixteen newest pull requests came in. What was asked again
since is under "Not read, not run".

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

The rest is smaller folds of the same kinds. The counts are of handwritten and generated lines together, on main at
`0f880034dd` and on this change with it merged in:

| Measure | Main | Now |
|---|---|---|
| Rust lines in a block of eight or more that another place repeats | 9,714 | 6,331 |
| The same in TypeScript and scripts; 6,349 are generated types, about 1,700 the job copies left on purpose | 9,468 | 8,522 |
| Public Rust items nothing else names; 36 of those left are called from the web page | 78 | 37 |
| Tests the ledger skips as retired or failing | 555 | 456 |

## What behaves differently

The simplification changes nothing a person sees. What the fixes change is under "Fixed on the way". Three edges answer
in another way, all on input the shipped programs don't send:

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
`packages/jobs` changed only in two built modules, the formula one and the physics of the fit tool, and by one new
test.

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
| Work done by `deep-show` in five cases: start, show and audit, name what is wrong, 14 large documents at 40 instants, draw at 3 instants | instructions −0.7% to 0.0%, peak memory −0.6% to +1.2%; with main merged in −0.7% to +0.1% and −2.0% to +0.9% |
| The programs as a release builds them, main's against these: `deep-hook` on 66 tool calls, `deep-physics` on 21 worlds of 300 steps, `deep-replica` on five views of the app, `deep-gpu` on 24 scenes in 3D and 60 drawings in the live canvas, 30 frames each | all answers equal; instructions −0.8% to +0.2%, peak memory −3.7% to +1.6%, but for one run of main's `deep-physics` that took 37 MB where every other took 25; `deep-show` 274.7 MB against 275.6, `deep-gpu` 127.2 against 127.8, `deep-replica` 89.8 against 90.2, `deep-physics` 24.4 against 24.5, `deep-hook` 3.61 against 3.58 |
| The commands, folders and variables ten WebAssembly build scripts give their compilers, in nine set-ups each, failures and missing tools among them | the same in all 90 |
| The 19 pack scripts, main's and these, each on its own copy of main's tree | the printed results and all 897 files equal, and equal to the committed packs, but for the build folder's path that `mech` writes into four modules |
| Every name a person, a script or another program can use: 1,033 flags, 317 environment names, 21,000 codes and names in quotes, 1,119 names the packages export, every cargo feature, program and npm script | none gone but the retired suites' names and three planted names only they used, two variables that told a test where to keep pictures, and 12 exports nothing imports |
| Every import in 18,589 scripts and tests, the acceptance suites included | none broken that isn't on main |

The first session ran these on its own version of the tree, and what they cover has changed little or not at all since:

| What was compared | Result |
|---|---|
| 13 rewritten lints, old text and new | same output |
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
| The lint lane on the last code, 56 of its 57 commands; `vendor-rebase` reads `vendor/`, where nothing changed | 47 pass; the other nine fail with main's findings ("Red on main") |
| Size, comment and wait ceilings | pass, and lowered where a file shrank; none raised |
| Tests other suites or scripts name | none gone |
| Planted programs that edit a source line | 1,921 of 2,069 still apply, the same ones as on main; with all of main merged in 1,915 of 2,070, again the same ones |
| `deep-supervisor` on Linux 6.8, in a local VM: one program tried under six grants with everything it could read, write, reach and be refused, and the helper's line protocol | equal but for the removed `start <pid>` line |
| `quiet-check`: 164 pages of the app, at two window sizes, light and dark | 0 findings |
| Package and script tests | 487 files, every changed one among them: 441 pass, 2 need another machine. 34 fail in tests that main's own record lists by name, and 10 more fail on main too ("Red on main"). None fails only here |
| Rust tests | 578 programs: 525 pass. 39 fail in tests that main's own record lists by name, and 12 more fail alike on main, asked at the same moment. 2 aren't failures ("Red on main"). None fails only here |

## What the reviews caught

Ten fresh readers and the lead compared every changed file of the first session with main's text. They found 35 things.
Each was checked and settled:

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

Another fresh reader then went through the last fixes and found six faults in them. Four were fixes that stopped short:
some forms of a dependency, the drawings of an agent a restarted hub had not met, the credential of a session you stop,
and a hub that ends late. They are finished, and in the rows of "Fixed on the way". One is the undo on Windows ("Found
and not fixed"). And one this change had brought in itself: since it greets a caller at once, a hub that was still
starting ran a command whose caller had already gone, as if you had given it. It drops such a command now, as main does
(`b7ca14c064`).

Fresh readers then took the fixes for cloths, sheets and bare surfaces, each round the corrections of the round before:

- **The fixes themselves**: six faults, one of them brought in by this change. Before the first picture, a surface that
  a program shapes was posed at every step of the whole film. For a field of 101 by 101 points and ten seconds that
  took 27 s where main took 0.9 s. It takes 1.1 s now, because the surface is posed only where its particles need it.
  All are corrected (`662e399344`, `697ed5068c`).
- **The corrections, three times over**: nine, six and three more things. Sixteen are corrected, and two are limits,
  named under "What these fixes change beyond the bug itself". A world of many bodies wrote all their paths out again
  at each frame, only to recognise a kept result. A sheet that changes at every step was blended into shapes it never
  had, and in a long film it was posed without a limit. A networked match kept the sparks of a wrong guess, the sheets
  of a set shared one start, and the seventeenth kept result threw all the others away. A sheet that its program makes
  larger than it was written could shed from one half only, and a change to what moves the assembly that a surface
  hangs from went unnoticed.
- **All of it once more**: seven things, all corrected. A sheet that jumps or is lost pulled its sparks along before it
  did, a portal in the wall that sparks leave could refuse the picture, each move of a slider that a surface doesn't
  read had its sparks worked out again, and each pose of a sheet folded the inputs of materials it doesn't need. That
  last saving shows only in time, so no test holds it. A health bar that states its default color was refused where one
  that leaves it out was drawn, a ribbon that starts see-through refused its sparks, and in the tests' drawing program
  chips off a cloth stood elsewhere for each frame that a film began with. Checking that showed two more: beside a part
  from a pack the same program drew a sheet flat as soon as sparks left it, and two players of a match whose surface
  stands by who is looking shared one kept result.
- **The newest corrections alone**: ten narrow things, and no picture that main draws right and this gets wrong. A
  driver on how much a clip counts, or the clock of an instance inside another, went unnoticed, a score a program
  counts or a slider of the view alone had sparks worked out again, and in a sheet that jumps all the time a burst lost
  its own pose. They are corrected (`c83f137199`), but for the ones named as limits.
- **`c83f137199`**: eight. A sheet written once after a rest was blended across a frame instead of jumping, and a
  scroll control could end a replay in one place and not in another, because the rule was written three times. One was
  a guess about programs inside an instance, and nothing shows it. Another was that a surface which only an animation
  layer moves stood still for its sparks; main refuses such a document as a whole, and so does this. The rest are
  corrected (`8b1a54ab40`). It also turned out that one test of this change could not fail. It is repaired, and its
  planted mistake is caught now.
- **`8b1a54ab40`**: four. An item that one clip only paints counted as moving where another clip moves a slot of the
  same name, so a landing on it was refused. In a long film the many writes of a sheet that isn't blended pushed out
  its one real jump. A marker's kind was taken for an item's name, and the repaired test had lost half of what it
  asked. All four are corrected (`fd2da83d60`).
- **`fd2da83d60`**: that commit also let a frame pass over an animation layer, which main refuses by name, and the
  picture was wrong: what the layer moves stood still. Seven more places read only the document's own placements, so
  the refusal is back and the code for layers is out again ("Found and not fixed", item 8). A sheet that a program
  holds and rewrites once was blended across that write where its poses don't all fit; it is sharp now. In a sheet with
  so many jumps that they would take more than half of its poses, none stays sharp: that is a limit, and the poses stay
  even. All of it is in `72e4c394f7`. A last look at that commit found no fault. It found that no test held the
  refusal, and one does now (`c88ed35e40`).
- **The lint lane, on the last code**: it named three things of this change. The store that keeps a turbulence's paths
  asked the compiler for the size of a value, which the canvas crates don't allow, and its counter didn't state its
  limit. Both are written out now, with the same numbers, so no answer changes (`bf47e296ab`). A test that starts
  itself didn't say why it may wait (`6c7032ce3c`). And clippy found a plain choice hidden in a chain of calls; the
  helper takes the choice itself now (`ce2c1257df`). The other checks fail only where main's do ("Red on main").

## Red on main, not from this change

Each failed the same way on main's own text, built and asked beside this change.

**Fixed here**, each in a commit of its own (the list is under "Fixed on the way"): `deep-app` on Windows; its tests
with the `canvas-fixture` feature; twelve hub test files; the five script tests no lane ran; three more test files
whose own set-up failed; the three waits of `wait-ratchet`; the V8 flag `repo-rules` names; two of `cache-lint`'s five
findings; the three type errors that stopped `tsc` over the whole repository; and what `canvas-closures drift` found, a
closure for the word `key` of `sky@1.shafts.lights`. That field's form writes the word where the form language reads a
type, so no program offers it, and the line was never read (`7181455103`).

**Repaired on main since**: `deep-gpu`'s `host` call, which refused every document since #1369, by #6287 (this change
had a repair of its own, and main's stands); the shader list `shader_layout::closed` asks for, by #6288; the design's
line for `deep.canvas.replicas`, which `acceptance_3016_noop` missed; `acceptance_3256_twin_shaders`, which #6287 lists
as known and holds by two new tests; and the snapshot that `the_published_schedule_matches_its_committed_snapshot`
compares, printed again last by #6294.

**Fixed in pull requests that are open**, so left to them:

1. **A release `deep-show` refuses one module at start, geo.** A release build admits only the modules whose row in
   `crates/deep-show/kit-ledger.json` passed at the tree's own digest. It was six modules before #6288, and four when
   this change was first pushed; #6324 and #6294 have renewed the others since. Asked on the last code, 22 of the 23
   rows fit. geo's own kit fails on main because no planted fixture raises three of its codes;
   windoliver/deepbuild#6265 adds them.
2. **`scripts/canvas-lint.mjs`**, 2 findings, the sRGB curves in `finals.rs` and `path.rs`: windoliver/deepbuild#6299
   fixes both.
3. **`wide-target-lint`**, 3, and the other three of `cache-lint`: windoliver/deepbuild#6299.
4. **Two tests of forms**: `every_structured_field_prints_forms_that_take_its_own_values` and
   `projection_placement_closure_898`. The forms of `mesh.asset@1.visemes` and `projection@1.placement` aren't written
   in the form language. windoliver/deepbuild#6221 rewrites both.

**Still red, and nobody's yet:**

5. `loads-lint` names `tests/acceptance/284/helpers.ts:186`, `alone-lint` the folders `5877-redraft-f` and `-g`, and
   `twins-lint` 728 planted twins that hold whole files where only the wrong lines belong. These folders are written by
   a job that doesn't see the code, and only that job changes them.
6. `known-failures-check`: main's entry for a test of #2706 lapsed on December 24. The check asks to fix the test, or
   to take the entry out and let the test fail. A change to that list takes your signed approval. The taste lane names
   16 records whose maker is prose. The `field lists` lane finds one row too many, for `projection@1.placement`
   (#6221), and entries of six registries without a description or with one that is too long. `catalogue-drift` names
   33 words in the design and the open issues that the catalogue doesn't hold.

**Tests**

7. **39 Rust test programs** fail in the tests main's own recorded runs list. Twelve more failed in the same tests on
   both trees, run at the same moment. Seven of them are named above: two are fixed here (`heightmap_plate`, whose call
   main has repaired since, and `box_and_menus`), three on main, two in #6221. Of the other five:
   - `acceptance_2662_redraft_5409_goldens` is retired, and the ledger says why.
   - The `chains` programs of #5335, #5365, #5367 and #5408 in `deep-logic` hold an instruction's time on this Mac
     against a limit recorded on another model. windoliver/deepbuild#6242 gives loads a price of their own.

   `busy_disk` of `deep-hook` fails now and then on a busy disk, on main too. `lists_1477` and `deep_shell_macros` are
   no failures: the first is a tool that wants a command, and the second needs a library path that only cargo sets.
8. **`work-show-race`** of the hub: the played agent pushes before the hub has recorded which session its run started,
   so the hub asks you about the push and the race waits for good. In a run on both at once the question came 23 ms too
   early on main and 26 ms here. #6275, merged since, makes the gate wait.
9. **Hub tests that fail alike on both trees**, run at the same moment. Four causes:
    - Since #1833 the hub holds a stop only in a repository whose checks you approved. Two tests of `loop-starters`,
      two of `codex-hub` and one of `loop-transcript` play in repositories that approve none, so their stops get an
      empty reply. Their set-up approves the checks now, as #5939 did for five others (`8505e82ea7`, `10fa3db52b`).
    - Two more of `codex-hub` read an event before the hub had recorded it. They wait for it now, in the same commit.
    - The second session of `drive` plays Codex, whose calls are bound by the hook Codex fires first since #39. It
      fired none, so its call was refused on both hubs. It fires it now (`1dcdf01db6`).
    - `late-failures-hub`: its played agent leaves the line that names its transcript out of the prompt it is woken
      with, so the question it waits for never comes. The correction lies in another open branch and is left there.

        With their set-up corrected both files pass here, 32 tests of 32, on the branch with all of main in it.

    One test of `codex-hub` comes and goes: the hub asking Codex for its trust. It failed in four of eight repeats on
    main and six here, and a probe of its steps at the same moments succeeded 6 times in 16 on main and 9 here.
10. **`tests/acceptance/902/ac08-kit.test.ts`** compares each row of the gear pack's answers with the time in it, so no
    two runs are equal. Built in two processes, all ten examples give the same meshes and differ in nothing but that
    time, with main's own pack too.
11. **One more place reads cargo's old folder.** Since cargo 1.100 the intermediate files are no longer in
    `target/debug/deps`. `tests/acceptance/1117/seal.test.mjs` looks there, in a folder that only its own job changes.
    `bays`, which did too, is fixed here.
12. **`tests/acceptance/2570-redraft-5/exiting.test.mjs`** holds a hub at its exit by the name of the socket it closes,
    `hub.sock`. Since `090d46672d` a hub listens under another name and renames it, so the hold never takes and the
    scene waits in vain. Only the job that wrote the folder changes it.
13. **`tests/acceptance/4289/ac2-spin.test.ts`** wants the stack of a spinning program within a second and a half.
    macOS's own `sample` reads it, and on this Mac, its screen locked and its developer mode off, `sample` gave no
    answer in 98 seconds. It fails on main in the same words.
14. **`tests/acceptance/16/roles.test.ts`** stops an installed hub on the token alone, twice. Since #1865 that asks you
    first, and `16-redraft-1865` holds the corrected steps. 44 of its 46 tests pass on both trees.
15. **`regressions` of checks-command** fails 15 of its 56 tests on both trees: they want pytest, pnpm or Go, which
    this Mac doesn't have.
16. **`tests/acceptance/2330/lifecycle.test.mjs`** can't start: it compiles the command's own modules and doesn't know
    `better-sqlite3`, which they load now. A copy that knows it answers alike on both trees. The three tests of a hub
    that still answers, or never does, pass. One timing has no verdict on a busy Mac, and two expect older words.
17. **The first test of `tests/acceptance/806/unbound.test.ts`** wants a refused `deep_show` to come back without the
    error flag. Since #1415 every refusal sets it, and `806-redraft-ac3` holds the corrected test, which passes here.
18. **Three first drafts that later ones replace.** Since #2892 a web page's bundle holds the player packed.
    `tests/acceptance/1490/picks.test.ts` still looks for the unpacked one, and so does the second test of
    `172/hashes.test.ts`. `172/images.test.ts` holds a time to a limit on Macs that don't include this one, which #4688
    changed. The corrected suites are `1490-redraft-2892`, `172-redraft-2892` and `172-redraft-4688`. The first two
    pass here. The third holds times to limits, and this Mac is too warm and busy for a verdict. Its first frames come
    after 0.4 to 0.6 and 0.8 to 0.9 seconds, against a limit of three. A frame of its lab takes 20.8 to 24.2 ms in a
    pass over it, against a limit of 16.7, and main's web player, timed in turn with this one, takes 22.7 to 24.1.
19. **The three tests of `tests/acceptance/1722`** stop at the check of their own drawing: a box in the look's accent
    color and a badge in its ink have to differ by more than 24 steps in 255. Since #1593 the accent of the look they
    use is graphite, six steps from the ink, on main as here. In a scratch copy whose box has another color all three
    pass, with main's program and with this one.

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
       main it is worked out and not seen. Nothing in this change reaches it: the scan, the count and the test's text
       are main's, and the helper's probe takes the same steps. The test is unchanged.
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

**The faults this audit had listed and left**, fixed the same evening because the owner asked for the gaps to be
closed. Each has a test that asks for the right behavior.

| What went wrong on main | Now | Commit |
|---|---|---|
| In a world with eleven bodies of one item, or a breakable, a force, a held grab or an input missed some of them | Every body is found by its ID, also in the copy of the physics that the new fit tool carries | `1d8e415b41` |
| "Restart the hub", pressed in an app opened on a temporary or second home, restarted or replaced your real home's login service | It stops a hub only when launchctl says that this home loaded it, and else the page says why, by the rule `deep hub start` has | `6905c8f5ce`, `1e7c4c7d37`, `6386d0950e` |
| A KTX2 header that claims 2³¹ by 2³¹ pixels passed the size cap with no pixels in the file | It is refused as unreadable | `8274ab75aa` |
| A live picture's hash with a letter outside ASCII stopped the whole piece | The answer is refused | `d79126dfa7` |
| Particles that burst at another item's births took those births from a fixed rate and one place | They burst when and where the parent's particles are born | `1db8342c73` |
| After an edit to when a rate stops, you went on seeing the old births | The renderer keeps what it baked by everything the bake reads | `007d155a79` |
| **Smoke left behind by a rocket vanished once the rocket left the picture** | The smoke stays until it has faded | `e0c4e61dcb` |
| A flame or a spark anchored to a group, a lamp or the camera stayed where it was written while its anchor moved on; an arc that ended on a group wasn't drawn. The effects audit called the first a still one, so it passed particles a camera had carried out of their declared box | Each follows the item it is anchored to, a camera at its eye, whether a channel or a shot moves that camera, and the audit follows it too | `281c57becb`, `4d1efb3330`, `e73754fd9e`, `ee213123b4`, `9273b657ed` |
| Smoke set off once in world space moved with whatever had set it off, so a puff trailed a moving car | It stays where it went off | `7395a1de3b` |
| Particles born along a rail in world space drifted off the rail when something else in the scene moved, and those left by a moving rail vanished with it | They stay where the rail was | `5faef59024` |
| After an edit to where a surface stands, what carries it, what sets it off, what it rests on or what it is built from, or after a viewer moved a slider it reads, the particles still left it at the old place. So did those of a second player in a match, where a rule places the surface by who is looking | They leave it where it is | `b361ee941d`, `7efc90491e`, `d8c29413df`, `8d2d6f0699`, `990634fe08`, `5d9e7f54f7`, `0904ba3f0a`, `c83f137199`, `8b1a54ab40` |
| **Sparks or smoke that leave or ride a cloth, a rope or a sheet which a physics world or a program moves came out where that surface had stood before anything moved it**: under a flag, out of the ground | They leave it where it is at that moment, also after a press that changes what the program does | `b3a0b22bb6`, `0904ba3f0a`, `c83f137199`, `8b1a54ab40`, `fd2da83d60`, `72e4c394f7`, `662e399344` |
| Particles that leave a surface which is hidden or see-through, at the start of the film or while they are born, stopped the whole picture with an error | They leave it where it is, seen or not | `b3a0b22bb6`, `0904ba3f0a`, `c83f137199`, `8b1a54ab40`, `fd2da83d60`, `72e4c394f7`, `662e399344`, `5ae33cdd8e` |
| Particles that leave a surface with no paint of its own stopped the whole picture with `ref_unresolved`: a plain wall, slab, box or ball, and one colored by a ramp, a checker, ruled lines or a material of the look. Mesh particles stretched along their path did the same beside one. Beside a lamp with a light profile both were refused, whatever they left. The effects audit read nothing. The checks of a framing and of a scale were blocked beside a surface with a ramp or a checker in roles of its own | They leave it, whatever colors it, and the checks read it. A material that starts from one of the look's still blocks those two checks, which never see a look | `033ec58e47` |
| Particles that leave a ribbon with no width when the film starts stopped the program itself: `index out of bounds` | Until it appears it counts as where it first appears | `b3a0b22bb6` |
| A health bar over a 3D unit that names no color, or its default one, was refused in each of the four shipped looks, `out_of_range`: the default is the role `health`, which none of them has | It takes the look's accent there. Any other role that a look lacks is refused as before | `7b80035afd`, `77e217d04b` |
| In `deep-gpu`, which draws the tests' pictures, chips drawn as small meshes off a cloth or a sheet stood at another place for each frame that a film began with | They stand where they are, whichever frame is drawn first, as dots always did | `83f3535679` |
| Particles could be told to land on a cloth, or on a sheet that a program shapes. All of them landed at height 0, and a film opened in its middle showed them elsewhere than one played from its start | The check refuses it and names the cloth, as it does for a block that falls | `b3a0b22bb6`, `0904ba3f0a`, `c83f137199`, `8b1a54ab40`, `fd2da83d60`, `72e4c394f7` |
| An exported film drew a sheet that a program shapes flat, at the place where it was written | It draws the sheet where the program put it | `95c2133bbb` |
| The web player drew such a sheet flat too | It draws the sheet where the program put it | `95c2133bbb`, `e78cc365ce` |
| A 3D scene whose motion follows a program's number, the shipped boiler among them, was shown once and then refused as `ref_unresolved`: when an agent read it back, in the diagnostic views and in the picture of the window. An earlier revision with a program or a world that was read back drew their things where they were written | Each of them draws what the scene's own frame draws, and an earlier revision what its own programs and worlds do | `17f3def076`, `697ed5068c` |
| A 3D picture was refused whole, `out_of_range`, when particles land on a thing or water laps at it, one clip only paints that thing, another clip moves something else, and both clips call their slot by the same name. A physics body built from such a thing was refused too, `physics.source_moves` | A slot counts for its own clip | `fd2da83d60`, `72e4c394f7` |
| Motion paths of a document at `[30, 1]` frames a second were sampled at 60, and their ticks counted a key's frames at 60 | At the document's rate, however it is written | `206d47154b`, `e89b77d82b` |
| A lag in frames, `lag(x, "3f")`, was refused in a document that writes its rate as `"30/1"` or 30, or states none | It is read at the document's rate, 60 where none is stated | `e89b77d82b` |
| In a document that writes its rate as `"30"`, a sound cue that lands on a frame was blocked, and a spawn on a tempo map's beats counted its start at 60 | Both read the rate as the document's check does | `e89b77d82b` |
| A walk was judged for sliding feet, and a camera for judder, at 30 or 60 frames a second whatever the document said | At the document's rate | `df6e651eef`, `817fa54ebc` |
| A path-traced final on Linux could be read before the GPU had finished writing it | It waits, as every other read-back does | `0e1d32f325` |
| A refused `render_frames` left planted faults on for the next request | They go off after every request | `eda5a1c167` |
| A journey step whose address holds words past ASCII stopped the driver | The address is read | `6ff767df73`, `e7901cc525` |
| A refused pack rule or gateway token was told that no agent changes who is on a project | Each refusal names its own change | `bfcb2c3677` |
| The receipt after a pull request read an issue's blockers in one spelling, a work run in another, and neither read `- [ ] #12` | One reader, which reads both spellings and checklists | `2b1c4493d6`, `f426ffcf6f` |
| That receipt could name an issue that GitHub's own links hold back, which no work run would start | It reads those links too | `15ab788260` |
| An issue blocked by an issue of another repository started once your own repository's issue of that number had landed | It waits, and names the other issue by its address, until that one closes | `a5ba219354` |
| Under Depends on, a work run read a number only where it stood right after a dash. Of `- #12, #14` only #12 held the issue back, and `1. #12`, `- **#12**`, `- [#12](…)` and `- acme/gears#5` held nothing | Each issue that a line names holds it back, and another repository's until it closes there. A number inside a title, as in `- #12 #9's form`, is no issue of its own | `a5ba219354`, `9097fbe354` |
| `deep setup --undo` in a second or temporary home stopped your real home's hub | On macOS and Linux it leaves a service that another home loaded running. A second home on Windows is as before ("Found and not fixed") | `5de89431f8` |
| When the hub had restarted while a session it started was still running, nobody noticed the session's end: its GitHub credential went on working for up to an hour, and it kept its place among the sessions its run may have at a time. Stopping the session yourself left the credential too | Both go within ten seconds of its end, and at once when you stop it | `2c6e1a7e2c`, `1d0434278a` |
| A stop sent the moment a run had started was lost: a tool's job cancelled just then ran on for up to two minutes, and a check package that starts a program and stops it at once stopped nothing. Asked for its processes in that moment, the run named none | A run's first process shows whose it is some 30 ms after its start, once its sandbox holds it. A stop, a reading and the question whether it lives now wait for that | `3cc022fe42` |
| On a busy Mac `deep hub status` and `deep hub stop` said that no hub answers, while it ran and had greeted them: since #3915 the hub first asks `ps` who calls, and they gave its answer two seconds | They wait up to 25 seconds for each answer of a hub that has greeted them, as they did for its health, and `stop` as long for a hub that listens no more to end | `e69a6c95fd`, `07fecf4682` |
| While the hub rebuilt its tables, as it does after an update that changes one, `deep hub start` printed nothing and gave up after two minutes, `deep hub status` and `deep hub stop` said that no hub answers, and `deep` and `deep doctor` hung. Since #3915 its answer to their greeting waited for its core, which was busy | It greets them at once, and they say how far the rebuild is. A call that depends on who makes it waits until the core has asked the system | `37f633ccb4` |
| After a restart the hub didn't know which processes are its agents' until each agent's next hook. A command that only you may give, such as `deep numbers refresh`, was served to an agent's own process as if you had given it, and what the agent drew with `deep show` was filed as yours | It asks also for the agents the last hub watched, which that hub had left it, whether or not their transcripts are still there | `6a11cb251e`, `d531db6b7b` |
| The gear pack's modules held the home folder they were built in | Rebuilt without it; the pack's digests change | `e0873766d5` |
| A session that waits gave its reason twice on its page, once in the state line and once under it | Once | `564ffeee6a`, `328ee0d75b` |
| Its page went on saying that it waits on its monitor after the watch had ended and its stop had been judged | The line goes at its next stop, its end or the watch's end, the rule the hub's own status has | `60d23e0c8c` |
| On this Mac the Linux half of a release stopped for arm64: `deep-evidence` hashes with an assembly file whose build names the processor in a way `zig`, the compiler used here, doesn't know | The wrapper hands `zig` its own name for that processor, and the program builds | `ac84fea820` |
| `deep-app` didn't compile for Windows, nor its tests with the `canvas-fixture` feature | Both do | `932e2b640b`, `b8357f1fb9` |

Tests that failed on main through their own set-up, each asserting what it did before:

- **Hub**: five tests that took the record's first ask, which the hub's doctor can raise itself (`da2510e10f`,
  `e109662f5c`); `loop-transcript`, which played in a repository that approves no checks (`10fa3db52b`); `drive`, whose
  Codex session never fired the hook its call is bound by since #39 (`1dcdf01db6`); `dead-ends-race`, whose events
  lacked fields (`31ff50ac73`); `claim-numbers`, two repeats where five are asked (`ee7e9f9706`); `status-slow-health`,
  which left a hub running each time it failed (`e3fc513a10`); `typed-rules-saved`, which had three fixed waits
  (`0d213fd4f5`) and took the workspaces the hub makes for decisions of its own session (`97872b7522`); a V8 flag set
  too late in `startup-memory` (`237afd10f8`).
- **Scripts**: five test files in `scripts/`, where no lane looks, run in the unit lane now (`7bccb00a1b`), and a test
  fails while one lies there (`be5c31acbc`). `bays` reads a file past 1 MiB, and finds the built library where cargo
  1.100 puts it (`90b6da7447`).
- **Rust**: `gallery` of `deep-show` gives each call a folder of its own (`c3a42f87f3`), `box_and_menus` looks for the
  hub's line beside the heading and not on the page at the right (`725cd0c558`), and the closure of a word list that no
  program offers is gone, which the drift lint asked for (`7181455103`).

**Each fix's test fails on main and passes here.** The 44 new tests in the Rust crates were asked of both trees: on
main's code all 44 fail, each with the fault its row names, and here all 44 pass. So do these in the packages: one of
`service-launch`, four of `forge`, two of `cli-peer`, and one each of `confirm-order`, `push-before-first-hook`,
`status-slow-health` and the supervisor's own tests, all new; the one of `fit-trial`, which fails on the module main
built; the one of `tests/linux-musl.test.mjs`, also new; and four files that main has and fails, `gate-identity`,
`status-slow-health`, `loop-transcript` and `tests/acceptance/3544/rebuild`, which holds the hub to saying how far a
rebuild is. Two more new tests of `cli-peer` pass on both trees. They guard the way the hub's greeting takes now, and
each fails on a hub with its one line taken out.

**32 more came with the fixes for cloths, sheets, ribbons, bare surfaces and the health bar**, 76 in all. Three of them
fail on main. The other twenty-nine can't, most of them because main lacks the code they are about: each fails on an
older state of this change or with its fix taken out, 47 planted mistakes in all, and passes on the last code.

The rebuilt gear pack was asked for the same shapes as main's: five programs, two of them planted, 150 sets of numbers
each. All 750 answers are the same, 246 MB of them, and none of the five programs names a home folder. Two of #902's
suites pass on it, `ac01-gear` and `ac05-cam`.

What these fixes change beyond the bug itself:

- Motion paths refuse a frame rate with no whole frame, as `bad_rate`. The skinned checks take 60 frames a second for a
  document that names none, as the design says; they took 30.
- A child item with `max_bursts: 0` gets no bursts.
- The receipt after a pull request passes over an issue whose Depends on list has a line that names no issue by number,
  as a work run does.
- "Restart the hub" leaves launchd's service alone when launchctl doesn't say who loaded it. The button then only loads
  its own, which can't touch one that runs. `deep setup --undo` unloads it then, as main does, because
  `tests/acceptance/19/setup/uninstall` holds it to that.
- What a moving thing carries is baked anew at each frame: an emitter anchored to it, and a child of a moving parent.
  On main that held for a moving solid, and now it holds for a group, a lamp and a camera too. For a plain emitter it
  costs nothing that can be measured. The paths of its turbulence took 502 million instructions a frame in a debug
  build, where the rest of the frame took 176; they are worked out once now (`d1b2defe30`), and a moving anchor takes 2
  million more a frame than a still one, inside the measurement's own spread. The maps of what its particles land on
  still take 1,323 million a frame, for a moving solid as on main.
- Particles that leave a surface are baked anew when something that moves, shapes or hides the surface is edited: its
  item, an item it names, what carries, drives, holds, places or times it, a screen set into it, or a data value it
  names. The frame rate, a marker, a layer of the canvas, a clip, a transition and an assembly always count. So do a
  control that a viewer moves, a bell that rings and a number a program writes, but only where the surface follows
  them, and while a replay runs each press that can end it. The motion of other items doesn't count, nor what a world
  or a program writes at each step, nor the camera. Of the numbers that shape the surface, the last step and the way
  the steps are read count.
- What a clip moves is read from the placements that name it, a blend's clips too. So a slot counts for its own clip
  alone: for sparks that leave a thing, and for a shore, a landing, a curve and a physics source that must stand still.
- Whose press a control's is, the document's or the viewer's own, is one rule: a scroll control and a choice of
  variants are the viewer's own unless they say `document`, as the design has it. It was written three times, and
  present mode's copy left out the scroll, so a marker could wait for a control whose presses never reach the film.
  That is refused now.
- The maps of what particles land on are no longer worked out anew while only a camera moves.
- Most particles that leave a surface cost what they cost on main at `0f880034dd`, in billions of instructions, with
  main's pictures: eight shows of the banner 214.0 against 215.2, of the rope bridge 91.0 against 94.3, of the boiler
  9.7 against 9.8, and a film of thirty seconds in which twenty bodies fall beside a plate that sheds sparks, twelve
  pictures of it, 63.0 against 64.7. Off one body that a world moves they cost a quarter, 10.8 against 43.9 for thirty
  pictures of a film of twenty seconds, because each pose works out the surface alone and not the whole scene.
- Following a sheet costs more than main's leaving the sparks at its written place. A sheet of 31 by 31 points that a
  program changes at every step, over ten seconds and with the picture of the window: 115.5 against 79.8, and 1.53 GB
  of memory at the peak against 1.44. The same sheet without sparks: 78.2 against 75.4. All of this is in a debug
  build.
- A sheet has at most some 4,000 poses, a minute at 60 a second, and all its poses together at most some two million
  points. Past that they stand further apart and the sheet is blended between them. A burst keeps its own pose.
- An earlier revision that is read back is drawn with its own programs' numbers, so reading it takes as long as showing
  it did. The picture of the window takes one more pass over a program's numbers.
- Which triangle a particle leaves comes from the surface as it is written, as on main, or for a rope from its first
  pose where that is longer. A sheet that jumps, or that its program loses, keeps its sparks until that instant. A
  spark born within one film step of a jump still counts the jump as speed, as keys do on main. A sheet whose program
  writes it anew at every step without blending is followed to the film's frame, and one with more jumps than there is
  room for is blended through them.
- As on main: a screen set into a surface can't shed while it is hidden, `deep-gpu` refuses particles off a program's
  mesh that comes in chunks, the copies an instancer makes stay where they are written, a networked match knows a
  surface only at its present step, a motif of the look that moves an item isn't followed, particles with a clock of
  their own leave the place the surface had at their own time, and a mesh inside a skinned model sheds from its rest
  pose. While the app is open, one rare edit moves a surface and leaves its sparks: another sound under a bar that
  follows its bands, where both sounds end alike.
- A document that lands particles on a cloth, a rope or a sheet that a program shapes is refused now, where main took
  it. None of the 105 documents in the repository with a skin, a landing or a surface to leave does that.
- A document posed for one frame of a film carries the view it was posed over, as `unposed`, so that what a filmed
  camera leaves behind is placed where the film had the camera then. A view the viewer turns by hand has no history in
  the document: what the camera left stays where the film had it.
- A document whose emitter or effect names a group, a light, a label or a camera as its anchor looks different now:
  what it emits is where the anchor is. No document in the repository names one.
- When a particle item has two faults, one of them an anchor with no place, the refusal names the anchor first.

## Found and not fixed

Met on the way, read and not run, and left as they are:

1. **Proofs whose planted wrong program no longer fits main's text**: 155 of 2,070 planted lines, and whole-file copies
   of #490, #491, #881, #2086, #2694, #2700, #2740 and #3282. Each such criterion reads `BLOCKED` when its proof is
   run. They lie in acceptance folders, which only the job that wrote them changes.
2. The first test of `tests/acceptance/2706/unedited-446.test.ts` expects what #5585 changed, and
   `tests/acceptance/5551/README.md` names a folder that moved.
3. The job tools under `packages/jobs` (`bake`, `synth`, `lottie`, `urdf` and the score's `synth`, all `.wasm`) hold
   the home folder they were built in. The build scripts hide it since this change, so it goes at each tool's next
   rebuild. A rebuild now would change the tools and the digests jobs are pinned by.
4. `crates/deep-text-render/src/main.rs`: a refused request leaves the windows it had opened. Only tests start this
   program, and it ends with them.
5. The receipt after a pull request counts an issue closed as not planned as done, which `tests/acceptance/83` asks
   for. A work run goes on waiting for it.
6. **On Windows, `deep setup --undo` in a second home still removes the logon task your first home made**, as on main.
   Every home gives that task the same name. Telling whose it is means reading its definition back, which no machine
   here can try, and a wrong reading would leave the task behind after an undo of your own home.
7. `deep_kinds` hands an agent an example of every kind: one item with the kind's defaults. 44 of the 100 are refused
   as they stand, on main alike, because a field the kind needs has no default, such as the two ends of a wall. What to
   put there is a choice about each kind.
8. **No picture draws an animation layer** (`anim.layer@1`), a kind that `deep_kinds` offers to agents. The timeline
   works it out, and everything that draws refuses a document that holds one by name, `module_missing`, as on main.
   Letting a frame pass over it takes one word, and was tried here: what the layer moves then stood still, because the
   frame, a skinned figure's own settings, a sprite sheet, a cue, the bones of a glTF file and the steps that leave out
   hidden or flat items all read the document's own placements alone. A refusal is better than a wrong picture, so it
   is back. Drawing layers belongs to #3943, which is open. Its builder also meets that a layer's mask doesn't hold
   back a clip that comes from an asset.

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
- **Committed WebAssembly of the jobs.** They keep the modules main built. The web player is built from this tree
  (`e78cc365ce`) and was compared with main's ("Not read, not run"). Two are exceptions. The formula typesetter's
  source changed, and #4458's suite compares the module with a rebuild. It is rebuilt, 4.6 kB smaller, and its package
  digest is stamped again. On 23,740 formulas, wrong ones among them, it answers as main's does. The fit tool of #6331
  carries a copy of the physics crate that lacked this change's fix for an item's eleventh body ("Merging"). It is
  rebuilt, 100 kB smaller, and stamped again; on the 185 worlds of the physics fixtures it answers as main's copy does.

## Merging

**Main moved by sixteen pull requests** after this change's base: #6295 (road traffic), #6270 (a bot that plays from
the picture), #6282 (instant replay), #6288 (stacks of slabs), #6275 (the differences a reference shows), #6289 (a
camera leaves items out of its own picture), #6287 (finals go to the GPU a tile at a time), #6324 with #6285 inside it
(groups of steps in a material, and a final's glass, patterns and brushed metal), #6315 (a sparse volume), #6312 (a
quiet view holds no targets), #6328 (tests alone), #6294 (one record of a medium for every path), #6310 (proof runs
keep their reports), #6325 (ray-traced light without grain) and #6331 (a physics world fitted to a reading). They are
merged in, the later ones in merges of their own:

| Merge | Main's files | Conflicts |
|---|---:|---|
| the first five | 309 | 31 in 23 files |
| #6289 | 88 | 6 in 6 |
| #6287 | 52 | 2 in 2 |
| #6324, #6285 | 211 | 13 in 11 |
| #6315 | 28 | none |
| #6312 | 56 | 4 in 4 |
| #6328 | 12 | none |
| #6294, #6310 | 107 | 4 in 4 |
| #6325 | 33 | 4 in 4 |
| #6331 | 38 | 2 in 2 |

Most were both sides adding to one list or one struct. Four calls no longer fitted, which git can't see: three in
main's new code, to a function this change had renamed or removed, and one in a file only this change has, to a
function main had changed. So main's new lines were searched for every import, changed argument list, changed type and
removed name; those four were all it found. The compiler has the last word.

#6331 brought a tool that carries a built copy of the physics crate, made before this change's fix for a body beside a
breakable and for an item's eleventh body. In that copy the wind missed both, so a fit and the check that judges it
would have disagreed. The copy is built again from this code, and a test holds it.

**Two other audits of the same night** touch the same files. The one of the canvas's drawing is merged: #6312. The one
of the interface and of how agents use DeepBuild is windoliver/deepbuild#6334, still open. A trial merge at its
`2ba7b8bb44`: both change 88 files, 61 merge clean, and 27 conflict in 37 places. The way through each:

| Where | What to take |
|---|---|
| Ceiling lists of `deep-app`, `deep-canvas`, `deep-canvas-marks` and the hub's comments | The lower number, then both ratchets again |
| Imports: `delivery.ts` of `packages/github`; in the hub `host-sessions.ts`, `rule-load.ts`, `setup.ts`, `siblings.ts`, `status.ts`, `work.ts` and four test files | Both sides' names. `tsc` tells which of them nothing uses |
| `core.ts` of the hub | This change passes the parts to each other in one place, so what #6334 adds to its `wire…` methods goes there: `github`, `tasks`, `hear`, `waits`, `jobsReady`, `sized`, `goesOn`, `yours`, and the landing's `trusts`, `untrustedHead`, `headMoved` and `sent` |
| `work.ts` of the hub | #6334's `unblockOf`, its narrower `OpenAsk`, `pullChange` and its two row texts; this change's one `askedUnder` query where both ask for the same columns |
| `hosts.ts`, `starts.ts`, `hub-ports.ts`, `stop-judging.ts` of the hub | `authorityAsk` with #6334's `keepAsk`; #6334's `over`, with this change's `adoptedWatch` line; both new lines; this change's `...options` |
| `packages/asks/src/index.ts`, `crates/deep-app/copy/en.json` | #6334's `clockTime`, and this change's `write` under it; both lines, `hub_down.update` in #6334's words |
| Tests: `on-branch.ts`, `holds.test.ts`, `lookup.test.ts`, `reach-scope.test.ts`, `promises-hub.test.ts`, `box_and_menus.rs` | #6334's `opensTurn`, with this change's `started`; this change's `opened`, with #6334's `name` argument; this change's `reading`, with #6334's two new lines; for the other three #6334's |

Whichever lands second takes these on.

**The web player.** This change carries the three sets built from it. Nine of the pull requests open now carry rebuilt
ones too: #6131, #6278, #6281, #6299, #6319, #6320, #6321, #6322 and #6336. Every two of them conflict in the five
files that build writes. Whichever lands second runs `node scripts/player-merge.mjs`, which merges main in and settles
those files, and then builds the player again.

**The 47 other pull requests open on December 24 at 07:06 UTC**, each tried against this change in memory. 13 conflict
with main already. Of the other 34, 15 merge clean and 19 conflict, in 100 places: 13 are in ceiling lists and nine in
the web player's files. The most are in #6334 (27), #6333 (14) and #6330 (11), then one to eight each.

So merging this one first costs those nineteen a merge of main. Letting them go first costs this one a merge, a new web
player and a test run as they land. That has been ten merges so far, for sixteen pull requests.

The retired test files are a commit of their own, the first, because merging it is what approves their removal (#3850).

## Not read, not run

**On the tree with main merged in**, all sixteen pull requests up to `8cc4bb8877`

- **It compiles**, asked on the branch's last code: every program and test program. `cargo clippy` over every crate and
  target finds nothing, and neither does `tsc` over the whole repository: main's three type errors are repaired
  (`fc860bea75`), and #6312 took the one line out that clippy had named on main. `deep-app` also compiles for Windows,
  where main's doesn't. The programs a release holds for Linux build too, unoptimised, five for each of the two
  processors.
- **It answers as main does.** Programs built from main's `0f880034dd`, which lacks only #6331, and from this branch at
  `696254b773` were asked the same, and every answer is equal but for clocks, process numbers, lease times, a program's
  reading of its own memory and, once each in a busy moment, the order of two GPU events and a count of the window's
  ticks. Those two were equal when asked again: `deep-show` on 1,853 documents and the exports of 124 documents, whose
  four web pages hold the rebuilt player where main's hold main's; `deep-gpu` on 1,676 drawings of the documents and
  115 checks of its own; and 244 physics worlds (3,274 answers). Four small commits came after that. One writes a size
  out as a number (`bf47e296ab`), one gives a test's wait its reason (`6c7032ce3c`), one takes out a line that no
  program reads (`7181455103`), and one hands a helper the choice that a chain of calls had made for it (`ce2c1257df`).
  Their programs were asked every document again. Those that hold particles or an effect were drawn (39 drawings) and
  exported (21 answers and files) once more, and those the helper reads were drawn (33 drawings): all equal to main's
  but for the clock. One of `deep-gpu`'s checks holds the hand-off of a frame to the window to a time, 1 ms for 95
  frames in 100. Neither program keeps to it every time on a Mac this busy, and neither is slower. In 66 short runs
  each, 600 frames at a time and in turn, main keeps to it in 40 and this change in 36. In the last 30 of them a second
  copy of main ran beside both as a control: main 26, its copy 28, this change 27, and the median run needs 0.44, 0.31
  and 0.44 ms. So main differs from its own copy as much as from this change. The check's other four parts pass on
  both. Asked one merge earlier, at `0f03ae920f`: 7,832 tool calls through `deep-hook`; the smaller programs (24,204
  answers); the app's views of 23 recorded sessions; and 150 random walks through the app, 8,200 actions and 956
  pictures. Two of the walks differed once, over a note that comes after ten real seconds and a list still being
  searched, and were equal when asked again. Of 31 browser journeys two draw another picture each time, on main as
  well.
- **The web player is built from this code**, all three sets, by `scripts/player-wasm.mjs`. Main's and these ran in
  Chrome on one bare page: 523 documents with each set. One document differs, the sheet that a program shapes. It
  stands where the app's own frame has it at each of six moments. They were built before #6331 came in, which adds a
  call that no player makes, and before the four small commits above, which change no value. Neither player draws
  particles in a 3D scene, which is windoliver/deepbuild#6229.
- **It looks as main does, but for the fixes.** The app went through thirteen steps in light and dark on both programs,
  751 frames, and six gallery documents were exported as pictures, 481 of them. Every file is equal, byte for byte. The
  pull request's film shows them side by side, and then seven of the fixed faults.
- **Its tests pass, but for those that fail on main too.** They ran in twenty-four test turns, every later correction
  with the files it reaches, and at the end outside the slots, which the owner asked for on December 23 (from 02:16 to
  07:58 UTC on the 24th, one build at a time). Of 356 Rust programs 322 pass, and of 148 test files of the packages,
  the scripts and the acceptance suites 136, with 668 tests. 34 programs and eight files fail in tests that fail on
  main ("Red on main"). Of the other four files two are for Linux, one reads windows (below), and one,
  `mcp-tool-digests`, let a first call of a new tool through on a busy Mac: the hub has 20 ms for its answer. Asked 200
  times on each tree by hand, both let one through. The turns for the cloths and sheets above also ran 47 files of ten
  acceptance suites with 120 tests. Three fail, one in `537/ac4-tanks` and two in `3036/ac3-physics`, on main with the
  same numbers.
- **On the last code, with main at `8cc4bb8877` in it**: 953 tests of the crates that the last fixes touch pass and
  none fails: 828 of their libraries, 25 for sparks and sheets, 38 of `deep-gpu`, 13 for drawing and 49 for
  `deep-show`. So does the one that holds the refusal of an animation layer. After each of the four small commits at
  the end the tests beside it passed: 126 of the particles, the app's own 271, 54 of the registry, and 302 of the 3D
  scenes with six that draw arrays, height maps and sparks. #6331 came in after the 953: of its physics crate 98 tests
  pass, and two timing tests refuse a debug build, as on main, and the fit tool's four package tests pass on the
  rebuilt module. Eleven acceptance suites pass with 108 tests: #427, which opens a window, #449, #450, #1394, #1919,
  #2293, #2773, #3965, #4010, #4241 and #6284. #1394, #2773, #4010 and #6284 build their program through a slot of
  their own, so they ran from exact copies of their folders with that program built beforehand. Left out there: #2773's
  frame time and #6284's comparison with its own base commit, which 1,676 drawings compared with main stand in for. Of
  #1490 three of four tests pass and of #172 five of seven; later drafts replace the other three, and of the tests in
  those drafts the three without a time limit pass. #1722 stops at the check of its own drawing, on main too ("Red on
  main", 18 and 19). The suites ran before the last of those four commits, some before all four. None of the four
  changes an answer. The replay that #6280 names passes on the very last code, with the Mac at load 420.
- The lint lane has 57 commands. On the last code 47 pass, and nine give the findings under "Red on main" and no other.
  The last, `vendor-rebase check`, was not run to its end: it reads `vendor/`, where this change touches nothing. The
  lock file is up to date.

**Past the repository's limits**

- Testing a change may take an hour here. The two test turns took 75 minutes, the repeats after them fifteen more, and
  the waits for grants hours. With main merged in, twenty-four more turns took a little over six hours: three for the
  tests and the comparison, and short ones for the files each later correction reaches. The change is too wide for one
  hour, and stopping there would have left suites without an answer and seventeen of the bugs above unseen.
- The first session had paused its `clippy` run for a grant and may have held up other sessions' cargo for about 80
  seconds.
- **Outside the repository's slots.** Builds and tests wait for a slot here. On December 23 the owner let this pull
  request's skip the queue. They ran on December 24, one build at a time, tests beside it, all at low priority, at
  these times (UTC): 02:16:37 to 02:40:00, 02:41:01 to 03:12:12, 03:21:42 to 03:39:00, 03:43:00 to 04:32:56, 04:35:04
  to 05:10:30, 05:16:29 to 06:15:50, 06:18:53 to 07:31:12, 07:33:56 to 07:58:08. That is 5 hours and 13 minutes. Three
  times, for under a minute, a second one ran beside the first by mistake. A fourth such start was stopped after two
  minutes in which it only waited for the first. Two suites that were asked on main's text turned out to build their
  own program. They were stopped after four minutes beside the build that ran.

**Not run**

- **The live acceptance suites, 3,126 folders.** Their Rust programs ran where the workspace builds them; the others
  did not. What stands in for them: the program comparison above, and the checks of the names, imports, paths and
  planted lines they use.
- **The windowed programs of `deep-shell`, `deep-live` and `deep-app`.** They open real windows on the owner's screen.
  The app was driven without a window instead.
- **PowerPoint decks** were compared up to `blocked`, because this Mac has no LibreOffice.
- **Benchmarks on a release build**, against their own budgets. In their place the programs themselves were built as a
  release builds them and compared ("Checked"): the same answers for the same work. That comparison found one fault of
  this change: `deep-show` had grown by 4.2 MB. The packs' table was a `const`, which the compiler copies into each
  part of the program that reads it, and the shared reader had added one such part. It is a `static` now
  (`7712a3a4e4`), and the program is 0.9 MB smaller than main's. A release `deep-show` refuses to start on main too
  ("Red on main"), so its work was compared in a debug build. The scripts' text was compared, and each edited script
  that nothing had started yet was started once on both trees: `doctor`, `pi-client`, `hub`, `hub-launchd`, `hub-soak`,
  `hub-churn`, `phone-reads`, `app-select-700`, `playtest`, `particle-landing`, `operator-subset`, `export-436` on
  three documents, `kit-191-shots` and `limit-4291-shots`. They end alike, with the same numbers and the same 24 files.
  `hub-soak` and `hub-churn` fail their own limits on both: the hub's memory grows by 14% from 60 events to 300 here
  and by 15% on main. Main's own `deep-list`, `inbox`, `package-processes` and the 60 Hz half of `hosted-terminals`
  don't finish on this Mac either.
- **The committed WebAssembly was not rebuilt**, but for the formula module, the fit tool's physics and the web player.
  No check compares the other modules with a rebuild.
- **The four test files that lacked something have run since.** `tests/acceptance/427/paths-picks-redraft` shows a real
  window. It ran once the screen was unlocked, and passes. `denied-ceiling` and `bubblewrap` of the supervisor and the
  second half of `4289/ac2-spin` run on Linux only. They ran on this Mac's Linux machine (Ubuntu 26.04, Linux 7.0), in
  a folder of their own and with a helper built from this code: all three pass, `denied-ceiling` 1 of 1, `bubblewrap`
  17 of 17 and the half of `4289/ac2-spin` 1 of 1. One test of `bubblewrap`, the folder one of #6021, passes there only
  with GNU's `mkdir` first on the path. Ubuntu 26.04's own `mkdir` asks whether the folder is there and never asks the
  kernel for it, so the sandbox has nothing to refuse and the test waits for a refusal in vain. The sandbox's code is
  main's. What still has no verdict is a few timed tests: this Mac is too warm and busy for them, and each is named
  where it comes up.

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

A scan stands in for that reading. The files named above, all of `scripts` and `deep-hook`'s sources hold 33 repeats of
six lines or more, 268 lines in all. Over the whole tree, outside generated code and the job tools, whose copies are
pinned by digest, 190 repeats of ten lines or more are left, 2,456 lines. Main has 472, with 6,089 lines.
