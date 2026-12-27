# KISS and modularity audit, 2026-12-22

Base: main at `658b8cd641`, with main at `9ffc117ffb` merged in after the work. Asked for: audit package by package,
apply KISS, hill-climb modularity and extensibility, reduce lines, remove unnecessary tests, no regression. Then, on
December 22: close the gaps, and show it. On December 24: draw documents that hold an animation layer. And on
December 25: fix four faults this report had listed and left.

**The change stands at 28,832 lines of code fewer across 2,340 files**, this report left out. Main's programs and these
gave the same answers wherever both were asked, app walks, exports and the Linux sandbox included, but for the three
edges under "What behaves differently". Every package, crate and test program builds. Of 1,065 test files and programs
that touch the change, 966 pass, 73 fail in tests main's own record lists by name, 22 more fail on main too, and 4 need
something this run lacks. None fails only here.

**145 of main's bugs are fixed**, each named with its commit under "Fixed on the way". Thirty-nine of them came with
the request of December 24, drawing documents that hold an animation layer. Seven showed when main's newest changes
were checked. The last fifty-one came with four requests of December 25: flat pages that play in the app, a press that
reaches the page under it, stills whose GPU work failed, and a flash check that sees 3D films. They cost lines: the
count stood at 36,177 before them.

The comparisons and tests above were made before main's sixty-two newest pull requests came in. What was asked again
since is under "Checked again, with all of main in it".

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
  layer moves stood still for its sparks; main refuses such a document as a whole, and so did this then. The rest are
  corrected (`8b1a54ab40`). It also turned out that one test of this change could not fail. It is repaired, and its
  planted mistake is caught now.
- **`8b1a54ab40`**: four. An item that one clip only paints counted as moving where another clip moves a slot of the
  same name, so a landing on it was refused. In a long film the many writes of a sheet that isn't blended pushed out
  its one real jump. A marker's kind was taken for an item's name, and the repaired test had lost half of what it
  asked. All four are corrected (`fd2da83d60`).
- **`fd2da83d60`**: that commit also let a frame pass over an animation layer, which main refuses by name, and the
  picture was wrong: what the layer moves stood still. Seven more places read only the document's own placements, so
  the refusal came back and the code for layers went out again. Layers are drawn since, in another way ("Drawing what
  the check expanded"). A sheet that a program
  holds and rewrites once was blended across that write where its poses don't all fit; it is sharp now. In a sheet with
  so many jumps that they would take more than half of its poses, none stays sharp: that is a limit, and the poses stay
  even. All of it is in `72e4c394f7`. A last look at that commit found no fault. It found that no test held the
  refusal, and one does now (`c88ed35e40`). It still holds: a frame of a document that no check has expanded names the
  layer.
- **The lint lane, on the last code**: it named three things of this change. The store that keeps a turbulence's paths
  asked the compiler for the size of a value, which the canvas crates don't allow, and its counter didn't state its
  limit. Both are written out now, with the same numbers, so no answer changes (`bf47e296ab`). A test that starts
  itself didn't say why it may wait (`6c7032ce3c`). And clippy found a plain choice hidden in a chain of calls; the
  helper takes the choice itself now (`ce2c1257df`). The other checks fail only where main's do ("Red on main").

## Red on main, not from this change

Each failed the same way on main's own text, built and asked beside this change.

**Fixed here**, each in a commit of its own (the list is under "Fixed on the way"): `deep-app` on Windows; its tests
with the `canvas-fixture` feature; twelve hub test files; the five script tests no lane ran; five more test files
whose own set-up failed; the three waits of `wait-ratchet`; the V8 flag `repo-rules` names; two of `cache-lint`'s five
findings; the three type errors that stopped `tsc` over the whole repository; and what `canvas-closures drift` found, a
closure for the word `key` of `sky@1.shafts.lights`. That field's form writes the word where the form language reads a
type, so no program offers it, and the line was never read (`7181455103`).

**Repaired on main since**: `deep-gpu`'s `host` call, which refused every document since #1369, by #6287 (this change
had a repair of its own, and main's stands); the shader list `shader_layout::closed` asks for, by #6288; the design's
line for `deep.canvas.replicas`, which `acceptance_3016_noop` missed; `acceptance_3256_twin_shaders`, which #6287
lists as known and holds by two new tests; the snapshot that `the_published_schedule_matches_its_committed_snapshot`
compares, printed again last by #6294; and two tests of forms,
`every_structured_field_prints_forms_that_take_its_own_values` and `projection_placement_closure_898`. #6330 wrote the
forms of `mesh.asset@1.visemes` and `projection@1.placement` in the form language, which windoliver/deepbuild#6221
does too.

**Fixed in pull requests that are open**, so left to them:

1. **A release `deep-show` refuses one module at start, geo.** A release build admits only the modules whose row in
   `crates/deep-show/kit-ledger.json` passed at the tree's own digest. It was six modules before #6288, and four when
   this change was first pushed; #6324 and #6294 have renewed the others since. Asked on the last code, 22 of the 23
   rows fit. geo's own kit fails on main because no planted fixture raises three of its codes;
   windoliver/deepbuild#6265 adds them.
2. **`scripts/canvas-lint.mjs`**, 2 findings, the sRGB curves in `finals.rs` and `path.rs`: windoliver/deepbuild#6299
   fixes both.
3. **`wide-target-lint`**, 3, and the other three of `cache-lint`: windoliver/deepbuild#6299.

**Still red, and nobody's yet:**

4. `loads-lint` names `tests/acceptance/284/helpers.ts:186`, `alone-lint` the folders `5877-redraft-f` and `-g`, and
   `twins-lint` 728 planted twins that hold whole files where only the wrong lines belong. These folders are written by
   a job that doesn't see the code, and only that job changes them.
5. `known-failures-check`: main's entry for a test of #2706 lapsed on December 24. The check asks to fix the test, or
   to take the entry out and let the test fail. A change to that list takes your signed approval. The taste lane names
   16 records whose maker is prose. The `field lists` lane finds entries of six registries without a description or
   with one that is too long. `catalogue-drift` names 33 words in the design and the open issues that the catalogue
   doesn't hold.

**Tests**

6. **39 Rust test programs** fail in the tests main's own recorded runs list. Twelve more failed in the same tests on
   both trees, run at the same moment. Seven of them are named above: two are fixed here (`heightmap_plate`, whose
   call main has repaired since, and `box_and_menus`) and five on main. Of the other five:
   - `acceptance_2662_redraft_5409_goldens` is retired, and the ledger says why.
   - The `chains` programs of #5335, #5365, #5367 and #5408 in `deep-logic` hold an instruction's time on this Mac
     against a limit recorded on another model. windoliver/deepbuild#6242 gives loads a price of their own.

   `busy_disk` of `deep-hook` fails now and then on a busy disk, on main too. `lists_1477` and `deep_shell_macros` are
   no failures: the first is a tool that wants a command, and the second needs a library path that only cargo sets.
7. **`work-show-race`** of the hub: the played agent pushes before the hub has recorded which session its run started,
   so the hub asks you about the push and the race waits for good. In a run on both at once the question came 23 ms too
   early on main and 26 ms here. #6275, merged since, makes the gate wait.
8. **Hub tests that fail alike on both trees**, run at the same moment. Four causes:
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
9. **`tests/acceptance/902/ac08-kit.test.ts`** compares each row of the gear pack's answers with the time in it, so no
    two runs are equal. Built in two processes, all ten examples give the same meshes and differ in nothing but that
    time, with main's own pack too.
10. **One more place reads cargo's old folder.** Since cargo 1.100 the intermediate files are no longer in
    `target/debug/deps`. `tests/acceptance/1117/seal.test.mjs` looks there, in a folder that only its own job changes.
    `bays`, which did too, is fixed here.
11. **`tests/acceptance/2570-redraft-5/exiting.test.mjs`** holds a hub at its exit by the name of the socket it closes,
    `hub.sock`. Since `090d46672d` a hub listens under another name and renames it, so the hold never takes and the
    scene waits in vain. Only the job that wrote the folder changes it.
12. **`tests/acceptance/4289/ac2-spin.test.ts`** wants the stack of a spinning program within a second and a half.
    macOS's own `sample` reads it, and on this Mac, its screen locked and its developer mode off, `sample` gave no
    answer in 98 seconds. It fails on main in the same words.
13. **`tests/acceptance/16/roles.test.ts`** stops an installed hub on the token alone, twice. Since #1865 that asks you
    first, and `16-redraft-1865` holds the corrected steps. 44 of its 46 tests pass on both trees.
14. **`regressions` of checks-command** fails 15 of its 56 tests on both trees: they want pytest, pnpm or Go, which
    this Mac doesn't have.
15. **`tests/acceptance/2330/lifecycle.test.mjs`** can't start: it compiles the command's own modules and doesn't know
    `better-sqlite3`, which they load now. A copy that knows it answers alike on both trees. The three tests of a hub
    that still answers, or never does, pass. One timing has no verdict on a busy Mac, and two expect older words.
16. **The first test of `tests/acceptance/806/unbound.test.ts`** wants a refused `deep_show` to come back without the
    error flag. Since #1415 every refusal sets it, and `806-redraft-ac3` holds the corrected test, which passes here.
17. **Three first drafts that later ones replace.** Since #2892 a web page's bundle holds the player packed.
    `tests/acceptance/1490/picks.test.ts` still looks for the unpacked one, and so does the second test of
    `172/hashes.test.ts`. `172/images.test.ts` holds a time to a limit on Macs that don't include this one, which #4688
    changed. The corrected suites are `1490-redraft-2892`, `172-redraft-2892` and `172-redraft-4688`. The first two
    pass here. The third holds times to limits, and this Mac is too warm and busy for a verdict. Its first frames come
    after 0.4 to 0.6 and 0.8 to 0.9 seconds, against a limit of three. A frame of its lab takes 20.8 to 24.2 ms in a
    pass over it, against a limit of 16.7, and main's web player, timed in turn with this one, takes 22.7 to 24.1.
18. **The three tests of `tests/acceptance/1722`** stop at the check of their own drawing: a box in the look's accent
    color and a badge in its ink have to differ by more than 24 steps in 255. Since #1593 the accent of the look they
    use is graphite, six steps from the ink, on main as here. In a scratch copy whose box has another color all three
    pass, with main's program and with this one.
19. **What the code of December 24 was asked for the first time.** Each fails on main too, in the same words or with the
    same numbers:
    - `acceptance_34` of `deep-app` can't set up its own scene after the power cut: "the log should end at 898".
    - Two timing tests of `tests/acceptance/142`, the contrast test of `1938` (`number_unsourced`), and the test of
      `1257` that wants a switch under reduced motion to land in one frame: the camera stands 13.86 m off, not 5.20.
    - The third criterion of `222-oracle` calls itself BLOCKED, over the control frames its own renderer drew. Two tests
      of `464` do too: they want a second GPU.
    - The first criterion of `538` wants three colors for ink, accent and ground. The look gives accent the ink's own.
      The same goes for `a_tap_on_a_board_presents_a_picture_drawn_with_its_entry` of `deep-show`, whose ink text lies on
      an accent ground, for `1938-redraft-contrast`, and for two tests of `deep-lottie` (`mapper` and `round_trip`).
    - Four tests of `162`: its repeater, two of its warnings and its last criterion.
    - Two tests of `543`: the edge pan carries the camera's target to 199.81 and 229.81, not to 140 and 170, and its list
      of 13 control kinds lacks the fourteenth, `device`, which came later.
    - Two first drafts of `504`: its board names the role `status`, which the check refuses, and its planted framer
      passes the check it has to fail. `504-redraft-ac1` and `504-redraft-ac8` replace them, and both pass.
    - Four first drafts of `402`: two want a serial number from a terminal popped out on the 60 Hz display, one sends a
      bracketed paste, and one wants a red kept 0.1 from the look's fail color, where it stands 0.083 off. The first
      three have redrafts, and those pass.
    - A first draft of `468`, whose wire names a point the check refuses, and one of `169`, whose 24 states draw only 16
      pictures. `468-redraft-ac3` and both redrafts of `169` pass.
    - One test of `506`, whose card names a role the check refuses. Three of `507`: two films whose frames don't differ,
      and a planted fault that names the ninth page, not the fourth. Three of `540`: a replay that answers BLOCKED, its
      planted twin, and a record that a Linux machine has to write.
    - One test of `548`: a bake holds other bytes, from byte 142 on, once the pointer has hovered over the board.
    - Three tests of `1162`: a number without a source, a formula that the accessibility tree names by its text, and
      pictures that only a full run of its check writes.
    - All ten of `4217`. They start a release build of `deep-show`, which refuses to run: the kit's ledger holds an older
      digest of `geo` (#6243).
    - `acceptance_4234`, `4294` and two redrafts of `4235` in `deep-physics-rapier` compare recorded bytes. Both trees
      give the same other ones. Two tests of `4363` and two of `4401` there want a release build.
    - `a_field_no_op_sets_is_put_back_by_a_delete_and_a_create` of `deep-show` expects a repair of two steps, and both
      programs name one, `unset`.
    - Two programs of `5364` in `deep-logic` hold an instruction's time, as the `chains` programs above do, and
      `frame_cost_cpu_rows` of `deep-show` a frame's: it passes about every other time, with either program.
    - Two redrafts of `5510` want a model that a real converter made, and call themselves BLOCKED without it.
    - Suites that hold recorded pictures, numbers or answers, where main no longer gives what was recorded: `233` (ten
      tests), `2132` and `3612` (five each), `3529` and `3530` (three each), `3034`, `3442`, `4213` and `4215` (two each),
      `1456-redraft-ac2-ac4`, `2140` and `5816-redraft-ac2` (one each), the list of tools in `2898`, and the channel
      record of `2659`, which differs from main on 13 of its 65 documents.
    - No verdict on this Mac: `1870-redraft-ac5b` was recorded on another model, `4213-redraft-ac3a` on Linux and
      `2215-redraft-ac5` from other inputs. `2324` wants Docker. `185`, `418` and `855` build programs with planted
      parts. `2660`, `2700` and `3524` want a built checkout of the commit they were written at. `4372` holds a scene of
      10,000 items to times and memory that want a quiet Mac. Side by side both programs give about the same: 200 edits
      and their undos leave 3.3 to 3.4 MiB behind on main and 3.2 to 3.8 here, against a limit of 4.
    - Three tests of `deep-replica`: `a_notice_never_covers_the_boxs_send`, `session_readout_in_pixels` and
      `replica_equals_live_tree`.
    - A line in a scaled group, exported as Lottie, misses its own fidelity check, with 20.53 dB on both.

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
| When the hub had restarted while a session it started was still running, nobody noticed the session's end: its GitHub credential went on working for up to an hour, and it kept its place among the sessions its run may have at a time. Stopping the session yourself left the credential too | Both go within a second of its end, which #6334 fixed too and whose way is kept, and at once when you stop it | `2c6e1a7e2c`, `1d0434278a` |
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
- **Reading**: `lookup` opened a second evidence store beside its record's. A store keeps its index in memory, so the
  record never saw the transcripts (`fb52ff4bd9`).
- **CLI**: `kinds` runs in a copy of the repository without a canvas core. The copy lacked the `adapters` folder that
  its packages read (`5c54bee759`).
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

**32 more came with the fixes for cloths, sheets, ribbons, bare surfaces and the health bar**, 76 up to then. Three of them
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

**Drawing what the check expanded**, December 24. The owner asked for the animation layer, which this report had listed
as drawn by nothing. What stood in its way stood in the way of more. The app's picture, a frame read back, the panel's
view and the text a drag selects were each drawn from the document alone, on a second path beside `deep_show`'s. That
path ran no program, laid out no graph and expanded nothing. Now each draws the document as the check expanded it, with
the session's own frame. The reasons are in `docs/adr/0155-every-picture-draws-what-the-check-expanded.md`.

| What went wrong on main | Now | Commit |
|---|---|---|
| **No picture drew an animation layer** (`anim.layer@1`), a kind that `deep_kinds` offers to agents. Every picture, export and page refused such a document as `module_missing`, and the app showed an empty panel | The check expands a layer into its placements, as it does a cue list. A card, a walking figure, a camera or a cue that only a layer moves is drawn, exported and played where the timeline puts it | `6b2d6f33a7`, `1baa1e180d` |
| A layer's mask held back what a clip of the document moves, but not a clip that comes from an asset | It holds back both | `6b2d6f33a7` |
| A cue list could move an item of another writer. Only a placement written out was refused | It is refused as `not_your_layer`, and the refusal names the cue list and the placement. The same goes for a layer | `1baa1e180d` |
| **The app had no picture of most flat documents that hold a cue list, a recipe, a logic game, cells or a data table**, or of an item hung from another writer's. Of 519 documents 99 were presented with neither a picture nor a scene | Each has its picture, and no other document lost one | `1baa1e180d` |
| Eleven more of its pictures were wrong: graphs without their boxes, games without their cards and shapes, labels piled up in a corner, a cut text written out in full | Each shows what `deep_show` shows | `1baa1e180d` |
| When an agent read a frame of a flat document back, 67 of the 233 that are presented were refused, and 20 more came back as another picture than `deep_show`'s | 229 are `deep_show`'s own. The other four name a camera that is no item, and are refused as on main | `1baa1e180d` |
| **After the hub restarted, a logic game went on with its numbers exchanged.** The record sorted the names of a game's arrays, and the arrays lie in the order they were written in. Of 77 games 36 gave other numbers, and 22 drew another picture two seconds in | The record keeps the written order inside the fields of a kind that says its order counts. A document stored before this keeps the order it was stored in until it is shown again | `f1a2031741` |
| A game that was shown again with its arrays in another order kept the old layout | It is laid out anew | `f1a2031741` |
| A house of walls, roofs and stairs was drawn as an empty flat picture, and the app got no scene of it | It is a 3D scene | `1baa1e180d` |
| In a frame of a 3D scene that is drawn back or exported, things that an arrangement places stood where they were written: a crate hung in the air | They stand where the arrangement puts them, at an earlier revision too | `1baa1e180d` |
| A choice you made, such as a variant or a switch, was missing from a 3D frame drawn back and from the display modes, and a clip that starts at a cue didn't play in one | Each takes the same steps as `deep_show`'s own frame | `1baa1e180d` |
| A title, a graph or a game over a 3D scene was missing from a frame drawn back, or refused it | The session's own drawing of them lies over the frame | `1baa1e180d` |
| In the app, a scene with an arrangement or another constraint and a title over it was an empty panel that said `ref_unresolved` | The title's own constraints go with it, and the scene's stay with the scene | `1baa1e180d` |
| A click or a question found a card, a box or a lamp where it was written, not where the picture has it | It finds it where the frame puts it | `1baa1e180d` |
| Text beside a card that a cue list or a game moves couldn't be selected, nor text that a driver moves, with a slider for instance. And scrubbing such a panel back showed no picture | All three read the session's own frame | `1baa1e180d` |
| A switch that changes only your own view, such as "show the roof", changed nothing in the app: no new picture came, and a 3D scene was sent without it | The page follows the switch, flat or 3D | `1baa1e180d` |
| After an input the app's picture came at half its sharpness on a Retina display, and an app that opened later got the page as it was before your inputs | It is as sharp as before, and the later app gets the page as you left it | `08660ae8d1` |
| The grain of a fill was in the app's picture and in none of the others: not in `deep_show`'s, a frame drawn back or an exported film | The drawing carries it, so all of them have it | `1baa1e180d` |
| The receipt of a Lottie export named a cue list or a cut of words as a thing that the file can't hold, though the file plays it | It names only what the file lacks | `1baa1e180d` |
| **Nothing that reads another time than the frame's was in a film.** A flip showed all its children at once, an echo no copies, a flat trail nothing, a band neither drifted nor repeated, and a chart lacked the cues that had landed. That was so in `deep_show`'s picture, an exported film, a printed page and a Lottie file. The app and a frame drawn back had them | Every picture has them, and a print puts them in the item's ink | `6b2d6f33a7`, `1baa1e180d` |
| Where an echo was drawn, its copies lay behind the whole page, so any floor hid them. A trail in a moved group lay beside its dot, and a band stood still while a channel moved the camera | The copies lie right behind their group, the trail ends at the dot, and the band goes with the camera | `6b2d6f33a7`, `1baa1e180d` |
| A band that repeats once was drawn a whole repeat to the left | It stands at its own place | `1baa1e180d` |
| A hidden group still showed what it holds on every flat page, and a flip whose children are groups showed all of them. 3D had it right | A hidden or turned away group hides what it holds: in a picture, a Lottie file, a grid of cells and a scene | `975bfb0838` |
| A click or a question reached what the page doesn't draw: a hidden card, a solid its group has turned away from, a card at the place it has inside a moved group, or one where its drifting band no longer is | It reaches what is drawn there, and nothing else | `975bfb0838` |
| A flip or an echo whose times are markers or plain numbers was ignored: the flip showed the wrong child | They read every form of time that a key takes | `975bfb0838` |
| The trail of a card that a row lays out, or that stands beside another, lay somewhere else, and so did a trail in local space | It ends where its item is drawn | `975bfb0838` |
| A game's grid of cells stayed where it was written when its group moved, and stayed on the page when its group was hidden | It goes with its group | `975bfb0838` |
| The film checks failed every title that has a shadow, a glow, a bevel or a halo, for "overlapping" its own effect | A text's own effects aren't a second text | `975bfb0838` |
| A card in a row, a column or a grid, beside another, or turned couldn't be clicked where it is drawn: the click reached nothing, or another card | It is pressed inside its drawn corners and nowhere else | `6dbc9ce96c` |
| A filter of the view that named a frame or a group with something in it got an error in place of the view | The frame is hidden with what it holds, and the view's state names them all | `6dbc9ce96c` |
| A question over a 3D scene named a drawing that isn't shown there | It names only what is drawn | `6dbc9ce96c` |
| An echo with a lag of centuries stopped the core | It reaches back to the start | `6dbc9ce96c` |
| Over a 3D scene, a label in a hidden group made the app refuse the whole scene, and a label written hidden never came when the timeline turned it on | Each label shows while the timeline or a switch shows it | `1a648ad2cd` |
| A button written hidden and turned on later couldn't be clicked | It can be clicked while it is drawn | `1a648ad2cd` |
| A page to play named a button in a state that doesn't show it, and a click there picked it. A button that the timeline had turned on by then was left out | Each state names the buttons its picture shows, and only those | `1a648ad2cd` |
| A sprite sheet of a card that the page hides was empty, and the export said it had worked | It draws the item it names | `1a648ad2cd` |
| The sprite sheet of a chart's marks was blank, and so was that of a card under a mask whose shape is a path beside it | The sheet takes the scales, the path and whatever else the item names along, unseen, each with its whole group or row | `b2e846af7a`, `e42186bade`, `d32fc57d92` |
| In a view of one item of a 3D scene alone, another item stayed when the timeline sets its visibility | What the view hides leaves the picture | `1a648ad2cd` |
| A label over a 3D scene stayed on the page after a switch had turned it off | It goes, also when nothing flat is left over the scene | `1a648ad2cd`, `fca96c0072` |

**Eighty-four new tests hold this**: 73 of `deep-show`, five of `deep-canvas-motion`, two each of `deep-canvas` and
`deep-app`, and one each of `deep-canvas-marks` and the hub. 81 of them fail on main. The other three pass there and
guard this change itself, and each failed on an earlier state of it: an unplayed tour moves nothing in the app's
picture or under a click, the film check takes no echo for an overlap and no running band for a cut, and a trail drawn
with reduced motion first is whole without it. The planted mistakes of `tests/acceptance/3965` still apply and still
fail.

What this changes beyond the bugs:

- A revision that holds a logic game has another hash than on main, because its fields keep their written order: 61 of
  the 246 documents that carry one. No module's digest changes.
- Three documents that build a house are 3D now, with everything that follows from it, such as a camera of their own.
  So are eight documents of the canvas kit: five floor plans, a house and two doors. Main draws each of them as an
  empty white picture, and a test of #6297 had recorded those pictures as what the kit draws ("Merging").
- The timeline's own answer says two things otherwise. An echo's copies no longer carry `draw_order: back`, because
  they lie right behind the thing they copy. And a flip says when its next key comes, where main says that it never
  changes.
- In a debug build and on a busy Mac, a board of 10,000 cards takes 4.3 s to show against 3.7 on main, and a question
  about it 0.59 s against 0.18, because the pointer now asks the frame where a card stands. A press on the same board
  takes 1.1 s against 1.8, and a frame drawn back 0.23 against 0.70.
- An ordinary document costs a few milliseconds more. 44 of the corpus, each three times on both programs in turn,
  take 2.8 s together to show for the first time against 2.5, 1.0 s against 0.8 to show again with another title, and
  5.4 s against 5.2 to answer a question with a picture.
- An input to a flat game draws its picture, which on main nobody drew. In a small game that makes an input 0.11 s
  against 0.08.
- The longest piece tried is seven minutes of traffic, whose arrays fill 3 GB of memory. In a debug build and on a
  busy Mac it takes 13 to 30 s to show against 4 to 17 on main, because its picture is loaded and drawn too. A switch
  in it takes 8 to 12 s against 3 to 7, a press with its release 17 against 20, and a question 0.4 against 0.8. #6321
  had made a frame of such a piece cheap. What was left is how often an input loads it: main's session does so twice,
  and the picture came on top. The session loads once now, and a press on a flat page copies nothing (`b083b2895b`).
- The app's own 3D view still refuses by name a scene that needs a physics world, a program, a graph or cells, as on
  main. A test of the app holds that. One that is written hidden and turned on by the timeline later is refused too,
  where main left it out without a word.

**Seven faults that checking main's newest changes brought to light**, December 25. Checking #6330's merge meant
looking at grounds and roads in the sun, and the first four showed there. The fifth showed when the pages of #6333
were compared, the sixth in the Rust tests, and the last when pictures were drawn while other programs made the GPU
fault. None comes from this change.

| What went wrong on main | Now | Commit |
|---|---|---|
| **Thin tiles on a ground vanished under a flat camera** when the ground's ID sorts before theirs. Faces that share a plane keep an order by a small push away from the camera. The push was a share of the depth, which is right where things shrink with distance. Under an orthographic camera it came to tens of centimetres. It has been so since `747b511516` (#421) | It is a distance there, the same 1/64 of a pixel, in the drawing and in the path tracer's item IDs | `6719c6d09e`, `6b3d8ec9c1` |
| **On a page without materials a built shape cast its shadow as if it were a 1 m cube.** The one map of the sun's shadows was fitted to such cubes, so a house threw only a corner of its shadow. With materials the same happened under a flat camera | A built shape that stands up from the ground, at least a quarter as high as it is wide, counts by its true size as well. A plate, a terrain and whatever lies low count as before, so a wide ground leaves every shadow as sharp as it was | `2cf28dd775` |
| **A dark band lay across lit ground behind whatever casts**, on a page without materials, unless the sun stood almost overhead. The one map of the sun's shadows has a far side, and ground behind it read as shadow. Behind a small scene the band is a thin line, behind a wide one it is metres wide | The shadow filter takes the far side's depth for everything behind it, so that ground is lit unless something stands before it. The map is as it was | `949c31acb8` |
| **Ground seen from far shaded itself**, on a page without materials: a dark or dotted field in front of what casts. The filter takes the depth it is given for the one at a pixel's centre. It was the one of the pixel's first sample, up to 0.4 pixels off, which on ground seen at a slant is more than the filter's tolerance once a pixel covers some centimetres | On such a page the depth is the one at the centre, as it already was on a page with a cut | `e0464b659a` |
| **A frame read back from a 3D page was blank** while a shot is on and its camera looks straight ahead. Reading a frame back asked first whether the camera can film a flat page. Such a camera can, so only the page's flat items were drawn. The picture `deep_show` returns was right all along | It asks first whether the page is 3D, as exports, slides and comparisons do. The code is three lines shorter for it | `9291f3b13e` |
| **Preparing a frame of a 3D page took memory each time**, since #6333. #1562 rules that out for a page that plays, and its test has failed on main since then. Each frame gathered the layers to skin into a new list, also on pages that hold nothing | The layers are handed over as they are walked | `5c41d77b3d` |
| **A picture with parts missing counted as good.** When any program makes the GPU fault, macOS throws away the work that other programs have in flight. #1552 made a frame notice that, but not for the groups it is drawn through (painted looks, blurs, masks): they send their work while the frame's layers are made, and the frame noted where its own work begins after that. While six such faults came within seven minutes, `film2d` and `view3d` drew a lighthouse without its roof, a boat without its shadow and strips of sea as bare paper, each with a hash, on main and here | The frame notes it before its layers are made, so it shows nothing and the next one draws whole. The record names the thread that sent a piece of work, so another view's failure stays with that view. The app draws its 3D scenes through the same view | `1b65ad355f` |

Five tests in `solids_on_a_ground` of `deep-gpu-layer` hold the first four faults. Four of them fail on main's
program: 0 pixels of the tiles show where 979 should, 1,603 pixels around a built block differ from the same box's,
and between two posts 20 m apart, where nothing shades the ground, 10,560 pixels lie in shadow seen from near and
3,760 seen from far. The fifth fails on my first repair of the shadow, which measured the ground as well and blurred a
post's shadow on a ground of 200 m and more; `2cf28dd775` corrects that. My first repair of the band moved the map's edge
instead: it helped ground at height 0 only, and it broke a test of #4429 that holds the map bit for bit. `949c31acb8`
replaces it.

A separate job compared 30 more pages with rays cast from the sun, a box over a plate at five heights under suns from
15° to 85°. Main draws lit ground dark on 24 of them. Here none has a dark spot, and the box's shadow lies where the
rays put it.

Twelve pages made to break the rule (hills, raised floors, a long wall, a coin, a house beside a small post) differ
from main's in 181 to 9,552 of 126,000 pixels. Each was drawn four times as large as well, and beside that picture
this change is the closer one on all twelve: its mean error on those pixels is 0.3 to 8.2 of 255, main's 7.3 to 36.1.
On three of them main cuts a shadow that is whole here.

Of the 123 documents here with a flat camera five draw otherwise, in 7 to 1,036 pixels, and each is right now: a
crane's back wall gets its top edge, two boxes that touch no longer show a line of ground between them, and the trees
of two gardens stand on theirs. Of all 1,853 documents twelve draw something else than on main: these five, the three
houses that are 3D scenes now, two staged shots that main leaves blank, and two painted pages in the sun, whose shadow
edges move by less than a pixel. All 1,676 drawings of `deep-gpu` and 150 of roads are main's, byte for byte.

Two suites hold pictures that these repairs move, and those count on one Mac only. `152/ac1-goldens` and
`463/ac1-goldens` keep the hashes of 52 pictures of the printed and painted looks, recorded on the M6 reference Mac on
December 21 (#6256). On any other Mac they say `INCONCLUSIVE`, so no run here can fail them. The 26 flat pictures are
main's. The 26 of a 3D scene are not: its sun casts on a page without materials, so the depth is the one at a pixel's
centre now. In 23 of them 263 to 20,317 of 2,073,600 pixels change, along the edges of shadows. In `dab`, `dot` and
`flow_brush` about half a million do, because these looks place their marks by that depth, and each mark sits 0.375
pixels further on. Main's program gives 17 of the 26 recorded hashes even on this Mac, and this change gives none. So
both suites will fail on the M6 once this is merged, until the 26 are recorded again there. The other pictures
recorded on another Mac stay as they are: #422's castle gives the same four frames on both programs, and the sun of
#1870's box casts no shadow.

The read-back has a test of its own, `a_frame_read_back_while_a_shot_is_on_shows_the_scene_deep_show_presents`, which
fails on main. Two tests in `failed_groups` of `deep-gpu` hold the last fault. One fails on main: the frame with a
failed group reads as drawn. The other fails when the frame only notes its beginning earlier, without the thread.
#6299, which is open, changes the same lines of the shadow map and keeps the cubes alone.

Three recorded judgements were made again, because one or more of their stills moved: `829` (at most 9 of 518,400
pixels in any frame), `1977` (the crane, 1,594 of 57,600) and `1075` (the park, 2,644 of 921,600). All three have a
flat camera, and what moved is the first fault above put right. They are recorded under the owner's delegation, with
[main's stills beside
these](https://github.com/windoliver/deepbuild/blob/0902661dc019aa506e60ce4a54fe6ee03031b094/docs/evidence/6311/judged-again.png?raw=true).
The suites pass with the new records. On main the one of `1977` is the owner's own call, and `scripts/taste.mjs` says
`PASS` for it. It takes mine for a reading that waits for the owner's word, as it does for the two others on main as
well.

**Four faults this report had listed as "found and not fixed"**, December 25, on the owner's word, with forty-seven
more that showed on the way. [0166](../docs/adr/0166-a-flat-page-plays-in-the-panel-and-a-press-reaches-it.md),
[0167](../docs/adr/0167-the-flash-check-draws-the-scene.md) and the end of
[0092](../docs/adr/0092-a-failed-command-buffer-reads-through-a-carried-hal-patch.md) hold the decisions.

| What went wrong on main | Now | Commit |
|---|---|---|
| **A press landed beside what it was meant for.** The app draws a page from its panel's top left, and the core measured the pointer from the panel's middle. So a card on a page of another shape than the panel answered beside its picture | A point of the panel is the point of the page drawn there. One rectangle serves the press, the drag, the wheel, the lasso, the lens and the axis markers | `7a6976c6d2` |
| **With two pages in one hub a press went to the older one**, wherever it was made, because every page has the one panel | The app names the page under the pointer, and the core turns the panel to it first. Each page keeps its own camera, selection and focus. An app from before this change is answered as it was | `7a6976c6d2` |
| **The app drew the pages of two sessions on top of each other.** Every page has the one panel, and a revision lists the layers of all of them | A session's page is drawn alone | `7a6976c6d2` |
| **A controller played the oldest page of the hub**, whichever was in front, and its players' seats belonged to the panel (#6342) | It plays the page in front. Each page keeps its own seats; one that goes behind lets go of buttons and sticks, and still knows when a controller is unplugged | `ceb6bf4a65`, `a81762d814` |
| **A flat page took no press at all outside a session's own page** | It takes one wherever it is drawn | `7a6976c6d2` |
| **A press and a question took the card written last, not the card on top**, where a card lies lower by its `z` or in a group drawn below | Both stack cards as the painter does | `7a6976c6d2` |
| **A page shown again in another size was pressed at its old size**, and one that turned from flat to 3D took no press at all | A new revision keeps your view and takes its own size and camera | `7a6976c6d2` |
| **A page whose camera jumps to a place, or pans at the edge, was drawn at one place and pressed at another** (#543, #900). The window drew it twice as far from its corner as it belongs, without its camera's zoom, and left the outline of the focus where the row had been. The app's own picture never followed the camera at all | It fills the panel with its frame in the middle, as the pictures approved for #900 show it. The picture, a press and the outline follow the camera | `90f614860c` |
| **On a page seen nearer or aside every answer named the wrong place for an item**: `deep_show`'s, the window's, the accessibility tree's, and the click areas of an exported web page, so a click on a card there did nothing | An item's box is where the picture shows the item | `90f614860c` |
| **A shot on a flat page moved the pointer and not the picture**, and so did the shot of a stage: the gallery's greenhouse stayed where it was when its summer began. Only an `eval` and an exported film showed the move | The page's picture, its press and the export look through the shot's camera, and the app and an exported web page play the move | `edf386c12c` |
| **A choice or a switch changed nothing in the panel**, on a flat page or in a scene, not even what it starts with. Only an `eval` and an export showed it | The panel and `view` show the page as its choices and switches stand. The pointer reads the same page: a press goes by the camera they set and passes through a card that one takes away | `1baa1e180d`, `edf386c12c` |
| **A press on a map or a board was entered as another place than the one you see**, once a choice, a switch, a channel or a group had moved it: one map read 29° beside the pointer | It is entered as the place the picture shows there | `edf386c12c` |
| **A row was picked where the frame on screen didn't have it**, and a click on a row didn't count while a shot moved the page under it | Rows are picked where the frame shows them, and the click counts | `edf386c12c` |
| **An exported film of a flat page left out the shots of every camera but the page's own** | The picture, the press and the export show the camera whose shot is on | `edf386c12c` |
| **An item that a choice adds was drawn nowhere.** The panel left it out, an `eval` and an export came out blank, and `view` refused the page with `bad_doc` | It lies in the page's lowest layer, unless it names one, and takes a press. An option that can't be drawn leaves the page's written picture standing | `edf386c12c` |
| **An exported web page showed neither a choice nor a switch on a flat page**, not even what the choice starts with, and on a scene a switch bound to a field did nothing | The player draws the page as its choices and switches stand | `edf386c12c` |
| **On a page whose camera names no view, a zoom, a drag or a jump moved the pointer and not the picture** | Both start from the page as it lies | `edf386c12c` |
| **A flat page with a camera made for a scene took no press**: one in perspective or isometric, one with an eye point, or one with a `fit` beside its view width. The picture leaves out what doesn't belong to a flat page. The pointer went through it, or refused every press with `out_of_range` | The pointer leaves out the same, so it sees the page as the picture does | `edf386c12c` |
| **A card over a 3D scene missed its press when the scene's camera has no eye point** and looks at a part of the page, or once the page was dragged. Such a camera shows nothing in 3D, and the card stays where the page puts it | It is pressed where it stays | `edf386c12c` |
| **After a drag over such a scene `view` refused it** with `out_of_range` | It answers, and what the camera doesn't show stays where it lies | `edf386c12c` |
| **A drag on the empty part of a flat page moved the core's view and not the picture** | The picture turns with it | `7a6976c6d2` |
| **What a press started came late**, by as much as the core's clock had run ahead of the page: 83 ms more with every call | An entry is stamped with the page's own time | `7a6976c6d2` |
| **A shot over a camera that frames an item was refused**, picture and press alike | The shot's own pose counts | `7a6976c6d2` |
| **Pointing at a drawing over a 3D scene to ask about it named the wrong one** in a panel of another shape | It names the one under the pointer | `7a6976c6d2` |
| **A flat page stood still in the app**: channels, clips, cues and layers moved nothing, and the playhead changed nothing | The app plays it, with the code the web player draws with. It draws a frame only when the last one says that the next differs. A page the app can't play itself keeps its picture | `7a6976c6d2` |
| **Reduce Motion didn't reach the canvas**: scenes, tours and camera moves played on in the app | A page or a scene stands where its motion ends and runs no tour. A film plays on with its camera cutting in the middle of a move, as the player shows it | `7a6976c6d2` |
| **The flash check judged a 3D film by its flat items alone**, so a sun that goes on and off four times a second passed | It draws the scene, in both renditions. What can't be drawn is `BLOCKED` by name | `a6c11a6c07` |
| **A flat film whose program strobes it passed** | The check runs the program | `a6c11a6c07` |
| **A page that holds still under reduced motion failed for drawing from a new seed each time**, which it doesn't | The frame drawn again is drawn in its own rendition | `a6c11a6c07` |
| **A still whose GPU work failed was kept as evidence**, or judged by a pixel check, with parts missing and without a word | It is refused with `gpu_failed` and the label of the work, nothing of it is kept, and a check on it reads `BLOCKED` | `16e2d8e232` |
| **What a world moves in an instancer stood still in stills, exports and web pages**, and a ragdoll that goes limp stayed standing. A lone body fell in all of them, and only an `eval` showed the rest | One function writes what a world moves for whoever draws from the document | `b7f71f6d94` |
| **A 3D film that changes shots by a pass of its own went black for the length of the change.** The pass also ran as an effect over each side, with no sides to read | A pass that a transition names is left out of the page's own effects | `b7f71f6d94` |
| **Under reduced motion such a change ran in full in 3D** | It is a cross-fade, as in a flat film | `b7f71f6d94` |
| **A second notebook page had no paper in the app**, neither its color nor its rules. The hub gave the new paper (#6337) to the lowest layer of the panel, and all pages share one | Each page's lowest layer carries its own paper, and a page you drag takes its rules along | `ceb6bf4a65` |
| **An `eval`'s picture of a scene showed arranged items where they were written** | It shows them where the arrangement puts them, as a still does | `b7f71f6d94` |
| **The time `frame_cost` gave for a frame of such a scene** was taken with the items where they were written (#6351) | It times the frame that is drawn | `068a7ec09d` |
| **An `eval` of a page that another writer had shown again came out empty.** Each item is refused as the first writer's, and the refusal hid the first writer's item too | A refused copy hides nothing | `9eab36db43` |
| **A button you let go in the middle of a click was held for good.** The click counts from its press, and pushed out what came after it | Both entries stand, in their order | `99273ec4ac` |
| **A page shown again with more seats kept its old number of players**, so a second controller could never join | It takes the new number, and whoever still has a seat keeps it | `99273ec4ac` |
| **A controller unplugged while the page in front plays nothing stayed a player** of the page behind | Every page that has taken input is told | `99273ec4ac` |
| **The mouse pointer stayed hidden after you left a page that had locked it** by the keyboard | It is free as soon as another page shows | `99273ec4ac` |
| **A scene that turns by itself spun on while you worked on another page**, and the app still drew it as it stood, so the next press on it missed | Its camera rests until you come back to it | `99273ec4ac` |
| **A page in a look without rules had no ground in the app.** `chalk` writes in white on a dark board, and its writing stood on the panel's own light ground | Every page that names a look lies on that look's ground | `99273ec4ac` |
| **A ruled page lost its sheet, color and all**, when you came so near that no rule was in view | The sheet stays | `99273ec4ac` |
| **A page in the dark theme lay on a white ground** in stills, evals and exports, its pale ink hardly to be seen. In the app it had no ground at all, and a web export drew it in the light theme | Every picture lies on the ground of the page's own theme. A 3D scene has no dark theme yet | `99273ec4ac` |
| **In dark mode the app showed a page's dark ink on a nearly black panel.** A page is drawn for a light ground, and its picture has none. A scene's axis markers were pale on the scene's light ground there | The panel lays the light ground under a page in a dark window, and what the app draws over a page takes the light colors too | `99273ec4ac` |
| **A text in a font that only its look names was refused**, or set in the standard font where the name is a standard one | It is set in the look's font | `edf386c12c` |
| **Every view of a split page read its stored meshes again** in the web player. One of main's own tests (#6278) asks for one mesh and failed | The views share the page's | `edf386c12c` |
| **A question about a small picture could end the canvas core**, and every agent's page with it: an image of 16 units or less at a place that doesn't round evenly, such as 8 wide at 4.2 | The question goes out with the image and the place on it | `edf386c12c` |
| **Exporting a film whose caption is taller than its frame ended the core too**, where the film's look designs its captions | The caption starts at the frame's margin | `edf386c12c` |
| **One of main's own tests didn't compile** (`stored_file_kept.rs`, #6278), so `cargo test -p deep-canvas-scene3d` ran none at all there | It reads the scene in a way that compiles and asks the same | `a9d1f7a766` |

**Four faults were this change's own, and they had been on GitHub since December 24.**

- The refusal that emptied an `eval` on main emptied every picture here, once all of them drew what the check expands: a
  page that you showed again came out blank in the app. The tests had passed. The acceptance suite `4213` failed on both
  sides, on main for a reason of its own, and only its messages told them apart. Since then the suites are compared by
  what their failures say, not by name alone.
- A text in a font that its look sets under a standard name was set in the standard font in the panel. A drag over it
  copied other letters than the ones it marked. On main only `deep_show`'s picture did that. One of main's own tests
  asks for it (`a_document_beside_one_in_another_look_keeps_its_own`), and it hadn't been run again when the panel's
  pictures took their new path. Every test of the crates that changed has been run since.
- A page whose choice adds an item came without a picture. Main's panel shows no choice at all, so it shows such a page
  as written. Here the panel had learned to show choices, and its check of the page's layers refused the added item,
  which names none. Presses on made-up pages with choices found it: fewer of those pages had a picture here than on main.
- The pointer still read such a page as written, so a press missed a card that the choice on screen had moved. On main
  the picture and the pointer agree there, since neither follows a choice.

**Five more were slips of this branch's merges, and none of them left this Mac.** The bots' look-ahead (clippy found it),
the canvas's color format in the web player's full set (the browser check), a dark page's paper (a look at a page in
each theme), a sun's map laid too wide for a flat view of a large place (the long Rust run), and one function of the
browser's sandbox that didn't compile (the train tool's build). Two of the five are code that only a browser build
compiles. Every program here that ships for a browser has since been checked from the final sources.

**137 tests hold these fixes.** 95 of them fail on main's own code, at the line they were written for: 50 of presses and
pages in the core, 18 of the app's window, 13 of the flash check, ten of stills whose GPU work failed, three of 3D
frames and one of a limp ragdoll. The other 42 ask code that main doesn't have, such as when a page needs its next
frame, or hold what main does right. Each of those was seen failing on a planted mistake, or on this change's own code
before its last repair.


**Presses against the picture itself.** 6,264 presses on 420 made-up pages were held against the picture in the panel.
Each reached what was drawn under the pointer, or nothing where nothing was drawn. The pages are flat and 3D, in panels
of another shape, seen nearer, aside and turned, and moved by shots, choices and switches. Some were dragged first, and
some have a camera that moves by itself. On main's newest code 2,503 of 3,420 such presses miss, without any drag. Of
1,858 presses on solids in 120 random scenes each reached the solid that an `eval` draws there.

**The app's window against the core's pictures.** 142 pages that move and 195 pages in another look were opened in the
app's own window, and each frame was compared at five moments with the picture the core makes of that moment. The app
draws 138 of them itself, and 137 of these are the same to the last pixel at every moment. The other one is a hand-
drawn page whose film is over. Its lines rest in the drawing they ended with, by design, and the core's picture of a
later moment shows the next drawing. 148 flat pages keep the core's picture, because the app can't draw them itself.
38 are scenes, to which the comparison doesn't apply, and 13 are refused in that look. Three chart pages had differed,
each at the end of its timeline: the window stopped one tick earlier, so a race that runs to 2001 stood at 2000. That
was this change's own fault, was never pushed, and is mended.


**The flash check on every film here.** 244 documents with a timeline were checked: 201 pass, 34 read `BLOCKED` with
the cause, and none fails. Nine gave no answer within 150 seconds in a debug build. Six of these are one-minute films,
and they pass in a release build.

**Flat films beside main's own answer.** The first eight seconds of 127 flat films were checked by both programs. 87
get the same answer. 16 pages that hold still under reduced motion failed on main as if each frame came from a new
seed, and pass here. The other 24 can't be drawn as they stand in the sample: 20 name a color or a picture that their
suite brings along, and four have a program that is refused. Main draws them as blank frames and passes them. Here
they read `BLOCKED` with the cause.

**What the flash check costs.** It draws every frame twice, as made and under reduced motion, and a 3D film's frames
whole. A one-minute film at 60 frames a second is 7,200 frames. In a release build that takes 7 seconds for one
sliding box, 39 for the gallery's breakout (20 items) and 55 for a page of 22 items at 3456 × 2234, with the Mac under
a load of 17 to 20. With five times that load it took up to two and a half times as long. On a flat page that a
program moves, a frame costs up to twice what it did, because that program now runs in the check. The core has 60
seconds for a call. A film that needs more reads `BLOCKED` with `canvas_unavailable`, never `PASS`. The gallery's
`energy-book`, 28 seconds with 189 items, does, and on a Mac that busy so would the last two of these.

**What a drag over a big board costs.** Each move is held against the page as its choices, switches and channels stand
now. On a board of 2,000 cards a move takes the core 24 ms, where it took 17 before the last fixes, and on one of 300
cards 3.5.

**What a board at rest costs.** 10,000 cards take the core 1.4 to 1.6 seconds to show and 1.2 to 1.4 to show again.
Main takes 1.5 to 1.6 for each. A press on the board takes 1.1 to 1.3 seconds, and 1.6 on main (all in debug builds).


## Found and not fixed

Met on the way, and left as they are:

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
8. **The app sends no key to a flat page**, on main alike: a key goes to the core only when a 3D scene is on the page.
   So a flat game that reads keys can't be played in the app. A press on one works. The app sends no hover either.
9. **A camera's `fit` is never framed**, on main alike. The field asks the camera to frame an item. A page that gives it
   alone is drawn as if there were nothing to frame. A scene that gives it beside an orbit's distance or a position
   passes the check and then can't be drawn: a still and the app's panel say `out_of_range` and name the field. No issue
   names it. #1613, which is open, brings a fit to a still.
10. **A label that hangs on a point of a 3D scene is half as large in the app on a Retina screen** as in `deep_show`'s
    picture and in an export, on main alike. Its sizes are in pixels of the screen (`overlay.frame@1`), and the app
    counts the screen's own dots, two to a pixel there. By reading, outlines and leader lines are counted in the same
    dots. The scene would have to know how many of them a pixel has.
11. **An unknown field on a channel's key, a driver or a shot is taken without a word**, on main alike, where an unknown
    field anywhere else is refused. A key that says `"ease": "hold"`, which should be `interp`, slides instead of
    holding. None of the 519 documents tried has such a field.
12. **The sprite sheet of a page whose picture needs a game's numbers is blank**, on main alike. A sheet is made before
    the export puts in the page's inputs, tables and recorded picks. Putting it after them changes what every sheet
    shows of a tour and of a film that waits, so it needs a look of its own. And the sheet of a solid that names a
    material is refused, `ref_unresolved`, as on main: a sheet takes the page's lights out, and in their absence the
    material would be black.
13. On a page without materials, a long low shape, a wall more than four times as long as it is high, still throws
    only the part of its shadow that main draws. Its true size would blur the shadows of what stands beside it.
14. With materials under a flat camera, a shadow that falls on ground below height 0 is cut short, on main alike. The
    scene's own filter takes everything behind the shadow map's far side for lit.
15. In a view, what a failed frame uploaded (glyphs, meshes, kept textures) isn't sent again before three frames in a row
    have failed, which is #1552's rule. And the `live` call of `deep-gpu`, which times frames for tests, still notes a
    frame's beginning after its layers are made, as the view did.
16. **Main's `deep-gpu` made the GPU fault itself, twice**, on December 25 at 15:13 and 15:14 UTC, while suites ran on it:
    a shader read from address 0, then from address 128. The GPU was overloaded, and another session's program faulted in
    the same way in those minutes. This change's program ran the same suites and has no such entry in the system's
    reports. The cause isn't known. To provoke the fault would throw away the work of the other sessions on this Mac.
17. **What a physics world moves stands still in the app's panel**, on main alike. The app's own scene view holds no
    physics module, and the page comes to it without the world's baked motion. A page that asks for the module by name
    says so in the panel instead. `deep_show`'s picture, an export and the web player show the motion.
18. **Under Reduce Motion the lines of a hand-drawn page can still shift when you press it**, on main alike, if the app
    can't play the page itself. The core draws its picture then, and nobody tells the core of the setting. Each press
    shows another of the three drawings of a line, at most 0.6 of a pixel apart.
19. **The app draws a flat page from its panel's top left**, on main alike. The design puts a page whose shape isn't the
    panel's in the middle, with bars or more of the page on both sides ("Document envelope" in `docs/canvas-primitives.md`).
    [0042](../docs/adr/0042-a-reading-lens-on-text-in-an-inset.md) has the rule the app follows. A press goes by the
    picture either way. To centre the pages would move every page a person sees, so it is the owner's call.
20. **A flat film seen straight on through a perspective camera shows its shots only in an export** (#142), on main
    alike. Its picture and its pointer show the page as it lies. No document here is one.
21. In the canvas core's own window, `deep-show screen`, the picture of the webcam you try your hands on is stretched
    when the panel has another shape than the page, on main alike. The app doesn't draw that window.
22. When you ask about a point of a 3D page that a flat camera sees nearer or aside, a vector drawing laid over the
    scene is looked for where it was written, on main alike, not where it is drawn. So the question can name it, or one
    of its parts, beside its place. No document here is one.
23. **A jump to a row or a place that you press can stop short of it**, on main alike. The camera is held to what the page
    draws as written, and a channel may have carried the row beyond that. The jump looks the row up at the clock's time,
    not at the frame's, and so does a key that sends the camera somewhere.
24. **A row of a chart drawn over a 3D scene can't be picked** while the scene's camera has an eye point, on main alike.
25. **A question about words alone is refused** (`nothing_selected`), words over a 3D scene can't be chosen, and a
    question about a page that plays reads it as it stands at rest, on main alike. The app sends no questions yet.
26. **`deep_show`'s `view` refuses a 3D scene that names no camera** (`ref_unresolved`), on main alike, though its picture
    and the app show it. And on a scene that only a flat camera sees, the region the core names as in view follows a
    drag that the picture doesn't.
27. A page whose timeline runs to and fro is drawn at every frame of the screen, also where nothing on it changes. The
    evaluator says of every such page that it may change at once (#157), on main alike.
28. A point control whose `on` is written wrongly, such as `{"set": "board"}`, is taken for one on a ground plane, on main
    alike, and isn't refused.
29. **An outlined box with round corners can show a small dark speck** where a corner's arc meets the straight side, on
    main alike, in the app, in stills and in exports. It is four pixels wide and four to eight high. At two pixels a
    unit, as on a Retina screen, 22 of 96 made-up boxes had one. The outside library that draws flat pages cuts them
    into tiles of four pixels, and on a line that lies on a tile's edge it fills a part of the tile beside it. A repair
    may move many approved pictures, so it is proposed as a task of its own.
30. **An online match can end when a player comes back to a hidden tab** (#277), on main alike. The other player's copy
    stops with `past_window`. There are two ways to it. A copy that was waiting for the other player when its tab was
    hidden takes the whole absence for waiting time, thinks it has caught up and comes back at a step long gone by. And
    a copy that did catch up comes back at the next step, which the other copy has left too far behind when the message
    needs longer than about 90 ms. `277-redraft-4688` showed it four times out of four on this loaded Mac, once of them
    on main's own programs. It is another part of the product, so it is proposed as a task of its own.

## Yours to decide

- **26 recorded pictures want recording again, on the M6, after the merge**: the 3D ones of `tests/acceptance/152/goldens`
  and `tests/acceptance/463/goldens`. As in #6256 it takes your word. Remove the 26 `*.3d.golden.json` files, then run
  `node tests/acceptance/152/record-goldens.mjs` and the command under "The goldens" in `tests/acceptance/463/README.md`.
  Each writes only what is missing. #6281, which is open, moves the same 26, so once is enough when both have landed.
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

**Main moved by sixty-two pull requests** after this change's base: #6295 (road traffic), #6270 (a bot that plays
from the picture), #6282 (instant replay), #6288 (stacks of slabs), #6275 (the differences a reference shows), #6289
(a camera leaves items out of its own picture), #6287 (finals go to the GPU a tile at a time), #6324 with #6285 inside
it (groups of steps in a material, and a final's glass, patterns and brushed metal), #6315 (a sparse volume), #6312 (a
quiet view holds no targets), #6328 (tests alone), #6294 (one record of a medium for every path), #6310 (proof runs
keep their reports), #6325 (ray-traced light without grain), #6331 (a physics world fitted to a reading), #6317 (a
race judged on the canvas), #6334 (the audit of the interface and of how agents use DeepBuild), #6335 (a final's sky
and ground), #6321 (a long game's frame costs one step), #6319 (a joint named twice), #6339 (a coat dims the glow
under it), #6320 (a view turned over a moving camera), #6327 (fog covers what stands behind it), #6332 (the story
kit), #6330 (roads, and ground cut to meet them), #6338 (a view's memory is counted at the size it draws), #6340 (a
final of a cloud is held to live's own count of its light), #6333 (what a camera holds draws in a depth of its own),
#6349 (a match's frames cross the relay as datagrams), #6344 (wings that lift and stall), #6299 (finals that stop a tile
once it is clean, and 3D exports with blur and samples), #6248 (an importer that hangs is ended), #6265 (the geo kit's
grid codes), #6342 (two to four players at one machine), #6337 (a look's ruled paper and pencil lines), #6267 (a web
export names each effect its page doesn't draw), #6367 (checks that had gone red on main), #6329 (a car that knocks a
person down), #6278 (vehicles ready for a game), #6341 (brushed glass that stretches light), #6354 (bounce light on a
screen grid), #6360 (a team sport kit), #6322 (water's clean edges), #6336 (a web page that copies only the memory a step
wrote), #6372 (test lanes), #6254 (planted programs for #1465), #6346 (panels that dent and latches that give) and #6348
(particles on a web page), #6350 to #6353 (`frame_cost` times the frames a play draws), #6368 (a forwarded hub's time
in `deep-hook`), #6370 (release checks on an older git), #6371 (a redraft of #2067's release tests), #6377 (two tests that
wait for what they need), #6379 (a design proposal), #6384 (a poll in a test may pause where its deadline is named), #6387
(ten minutes for each unit test), #6266 (a blind redraft of #1988's planted tests) and #6345 (a bike that balances by
steering). They are merged in, the later ones in merges of their own, but the three before the last in one, the two
before them in one, the seven before those in one, the ten before those in one, and the six before #6329 in one:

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
| #6334, #6317 | 372 | 61 in 41 |
| #6335 | 30 | none |
| #6321, #6319, #6339, #6320 | 170 | 30 in 25 |
| #6327, #6332 | 111 | 6 in 4 |
| #6330 | 85 | 24 in 19 |
| #6338, #6340 | 33 | 1 in 1 |
| #6333 | 138 | 22 in 18 |
| #6349 | 44 | 10 in 6 |
| #6344 | 71 | 14 in 13 |
| #6299 | 298 | 48 in 30 |
| #6248 | 4 | none |
| #6265 | 9 | none |
| #6342 | 84 | 19 in 10 |
| #6337 | 50 | 16 in 9 |
| #6267, #6367 | 16 | 2 in 1 |
| #6329 | 82 | 9 in 8 |
| #6278 | 247 | 19 in 14 |
| #6341 | 29 | none |
| #6354 | 41 | 2 in 2 |
| #6360 | 135 | 6 in 5 |
| #6322 | 31 | 2 in 2 |
| #6336 | 52 | 5 in 3 |
| #6372, #6254 | 17 | none |
| #6346 | 89 | 6 in 5 |
| #6348 | 12 | 2 in 1 |
| #6350 to #6353 | 14 | 3 in 3 |
| #6368 | 3 | 1 in 1 |
| #6370, #6371 | 9 | none |
| #6377, #6379 | 3 | 1 in 1 |
| #6384, #6387, #6266 | 19 | none |
| #6345 | 68 | 9 in 9 |

Most were both sides adding to one list or one struct. Four calls no longer fitted, which git can't see: three in
main's new code, to a function this change had renamed or removed, and one in a file only this change has, to a
function main had changed. So main's new lines were searched for every import, changed argument list, changed type and
removed name; those four were all it found. The compilers have the last word. After #6334 and #6317 they named twelve
more: eight in the packages and four in the crates. One was a method this change had taken out because nothing called
it. Main's list of commands scrolls with it now, so it is back.

#6331 brought a tool that carries a built copy of the physics crate, made before this change's fix for a body beside a
breakable and for an item's eleventh body. In that copy the wind missed both, so a fit and the check that judges it
would have disagreed. The copy is built again from this code, and a test holds it.

**Two other audits of the same night** touched the same files, and both are merged in: #6312, the one of the canvas's
drawing, and #6334, the one of the interface and of how agents use DeepBuild. What was taken where #6334 and this
change, or #6317 and this change, had both been:

| Where | What was taken |
|---|---|
| Ceiling lists of `deep-app`, `deep-canvas`, `deep-canvas-marks` and the hub's comments | The lower number, then both ratchets again |
| Imports, in thirteen files | Both sides' names, without those nothing uses |
| `core.ts` of the hub | This change passes the parts to each other in one place, so what #6334 adds to its `wire…` methods is passed there. Every service that main's hub gives to a part was looked for in this one, and none is missing |
| `work.ts` of the hub | #6334's `unblockOf`, `pullChange` and its two row texts, on this change's one query for asks |
| `starts.ts` of the hub | #6334's watch over a run that a restarted hub took over, which looks every second. This change had one of its own for the same bug, which looked every ten; it is gone |
| `hosts.ts`, `hub-ports.ts`, `stop-judging.ts` of the hub, `packages/asks/src/index.ts` | This change's shared helper, with what #6334 adds to it |
| `play.rs`, `track.rs` of `deep-logic`; `fires.rs`, `beside.rs`, `logic.rs` of `deep-play`; `logic.rs`, `physics.rs` of `deep-show` | #6317's order of settling a race and its gates, on this change's shared readers |
| Tests | #6334's cases, on this change's shared helpers. This change asked for an issue's links a hundred at a time, where GitHub sends thirty. Main's stand-in forges know the address only without a page size, so the hub asks that one first, and for a hundred only when thirty came back |

**#6330 gives the road and the tree a parameter table in a file of its own.** Main writes both in its long form, where
a default stands twice. Here they name it once, as the other tables of this change do. The road's bank is a formula,
and main compiled it with a type that this change had folded into the core's one reader of formulas. The compiler
named that, and nothing else.

**#6333 moves the placement of items to a file of its own**, and with it a copy of the matrix that this change reads
from the motion crate; the copy is gone again. It also writes to the item list in the middle of a scene's evaluation,
where a closure of this change still held that list. The compiler named it, and the closure takes the list as an
argument now.

**#6321 and this change had both found the rows that stayed after a mark set's array was replaced.** Main's rule is the
finer one: rows stay while the array and the set do. It was taken, and this change's test for it stays. Main also keeps
a checked form in one shared place, and a mark set's column names its array and holds no rows. So a picture of this
change shares the checked form, or the document the live session holds, and copies a game's arrays only when neither is
what it shows. After this merge all 2,008 lines of code that main had added were looked up in the merged tree: 29 are
written otherwise there, each for a reason, and none of the lines main had taken out is left.

**#6299 and this change had both found that a film stopped when a channel turned a camera that a keyed shot had posed.**
Main's fix remembers the one camera the shot posed. This change poses every camera a page draws through, one in each
view of a page among them, and remembers all of them. Its rule was taken, and main's tests of its own fix stay as they
are. An export drew a 3D film's blur and samples in neither tree before; main's way is taken as it is, and the flash
check draws a 3D film the way the app does, without either.

**#6342 seats local players, and this change gives each page its own place in the panel.** Main keeps the seats with the
panel. Here they belong to the page, as its camera and focus do, so a controller plays the page that is in front and no
other page's piece takes its seats. A page that goes behind lets go of the buttons and sticks it held. Main had moved
the bots' turns into a file of their own (`play/seated.rs`). It's kept, written with the shorter helpers of this change.

**#6337 draws a look's pencil lines and its ruled paper in one last step, which every way of drawing a page has to take.**
Main put that step into each of its own paths. Three of them are one here, so it stands in that one, and a page the app
plays by itself takes it too: its lines are drawn by hand, it lies on its paper, and the lines wobble while the page
plays and rest with it. One fault of the new paper came to light and is mended here. The hub gave it to the lowest layer
of the whole panel, and every session's page shares one panel in the hub, so only the first page had any. A second
notebook page lay on nothing in the app. Now the lowest layer of each page carries its own, and a page you drag takes its
rules along.

**#6267 and #6367** brought two spots, both in the list of an export's planted faults, which this change had written
shorter. Git also kept both versions of one line in `packages/pi/test/tool-replies.test.ts`, mended by #6367 and by this
change in two ways; main's stands.

**#6278 reached main with its job tools still to be built.** Its own text says so. The check that ships with
`asset.game` therefore lacked that pull request's own fixes for hulls: a car with its wheels merged into its body ended in
a trap, and five of the seven tests of `6272` that ask the shipped module failed on main. The checker, the fit job's module and the
train job's tool are built here from the sources they ship with.

**#6329 lets a hinge turn toward a pose**, and its motor then stands beside the hinge and not in it. Main asks for that
in the hinge's own lines. This change sets a hinge's and a slider's motor in one place, so it's asked there. The other
conflicts were a list of names this change keeps elsewhere, an import, and files that a script writes.

**#6278 hands a world the meshes of stored files wherever one is stepped, and keeps a file it has read.** Both had to
meet this change's one way of drawing what a document plays. Every place here that steps a world was read again: each
passes the files on. A part's color was asked in two ways, by main from the kept file and here for a page whose colors
play, and both are asked now.

**#6360 brings a bot that plays one side of a team sport.** It takes its seat as the other bots do here, and asks for its
play form and its legal moves with their words. **#6336 keeps a world's state as pages of memory instead of text**, and
this change had folded the two places that start a world from such a state. Main's is taken, in the folded place.

**#6346 lets a car's panels dent and its latches give.** Five spots met this change's shorter forms. The planted mistakes
of the physics runner have one table here, so main's two new ones stand in it. An input that doesn't fit what it aims at
is refused in one place, so the new `repair` input is refused there. A skin is drawn in one place, so a dent is too. The
solids of dents and of water are built from the same default as the others here. Three files had grown past their size
ceilings in main's merges. They are back at them.

**#6348 draws a web page's particles.** It asks each frame for the document as its writer wrote it, beside the one with
the played values. This change had folded the two calls that build a frame's particles, and the folded one takes both.

**#6350 to #6353 make `frame_cost` time the frames a document's play draws**, its worlds and rewinds among them. They
build each frame from the document's own steps. This change had folded the functions they call, and the folded ones
serve. One thing was missing: a timed 3D frame left arranged items where they were written, so it now arranges them once
before the play, as an export does. **#6368** made the hook's one large file four lines longer, and its ceiling follows.

**#6345 adds a bike that balances by steering.** Its five planted mistakes stand in the one table this change keeps for a
vehicle's, and its part of a checkpoint is framed by the helper the other parts use. It also brought the job tools of
#6278 built anew, and they pass the tests they had failed. The three that carry the physics are built once more here,
from the joined sources.

**One test that came with #6278 doesn't compile on main.** It takes a scene apart, and since #4949 a scene can't be
taken apart, so `cargo test -p deep-canvas-scene3d` stops there. It reads the scene here instead and asks the same.

**Seven things of main's own are put right.** #6332 changed the logic module and left the published schedule and the
canvas skill's page at the set of modules before it (`67f8175017`). Two tests of `box_and_menus` wrote into one folder
and failed when they ran side by side (`de9964250b`). One line of #6332 calls a helper this change had simplified in a
way the linter refuses (`6e4d8faa83`). A road's `kind` is `street` or `path`, but the form #6330 publishes names
`path` the type, which is any text; it names the word now (`28a5de4a2e`). And #6340 changed two shaders of the web
player and landed without the rebuilt one, so main's own check of the player is red. This change's sets hold them
(`3142828a68`). Two tests of `deep-show` had gone stale and fail on main as well (`7f87c386a3`).
`a_tap_on_a_board_presents_a_picture_drawn_with_its_entry` colored a board like the entry a tap plays on it, so the
picture could not change. `a_field_no_op_sets_is_put_back_by_a_delete_and_a_create` used a field that an operation
sets now. Each takes another value and holds its behavior again.

**The web player.** This change carries the three sets built from it. Eight of the pull requests open now carry
rebuilt ones too: #6131, #6281, #6343, #6355, #6358, #6366, #6375 and #6376. Every two of them conflict in the five files that build writes. Whichever lands second runs `node scripts/player-merge.mjs`, which
merges main in and settles those files, and then builds the player again.

**The 39 other pull requests open on December 26 at 16:21 UTC**, each tried against this change in memory. 14 conflict
with main already. Of the other 25, ten merge clean and 15 conflict, in 46 places over 34 files. The most are in #6358
(13) and #6388 (6), then one to four each.

So merging this one first costs those fifteen a merge of main. One of its decision records is number 0155, which #6343
uses too, and another is 0166, which #6281 and #6366 use. Whichever lands later takes a new number.

Letting them go first costs this one a
merge, a new web player and a test run as they land. That has been twenty-seven merges so far, for sixty-two pull
requests.

**One of them decides anew where a page ends.** #6369 makes the web player stop one tick before the end of every piece,
so that a clip which ends there keeps its last picture (#6220). The app's flat pages do that too, but only when a clip
does end there. Otherwise they show the end itself, as the core's picture does. So with #6369 as it stands, a race that
runs to 2001 would end on 2001 in the app and on 2000 in an exported web page.

The retired test files are a commit of their own, the first, because merging it is what approves their removal (#3850).

**Merging approves one replaced test too** (`390b93777c`). The third criterion of #6297 says that the canvas kit draws
the same pixels as before. Its record holds eight empty white pictures: five floor plans, a house and two doors, which
main leaves blank and this change draws. Nobody edits such a test here. A job that saw only the issue, the design and
this branch's tree drafted the criterion again, as `tests/acceptance/6297-redraft-ac3`: 217 documents, each at five
moments. It passes here. On main's program it fails and names twelve: those eight, and two walls with openings, a
stair and a room that a session refuses for a planted fault. The first draft stays as it is and runs by hand only. Its
record was taken again on December 25 (`72d09e74c4`), because repairs of this change draw eight of the 217 documents
otherwise on purpose: seven with a flat camera, at the edges where two faces meet, and one painted page along its
shadow's edge. A second job, told only what each repair is for, compared the pictures of both programs, traced each
difference to its cause, and wrote it into the folder's README.

## Checked again, with all of main in it

**With flat pages that play, presses that land and main up to `9ffc117ffb` merged in** (`300a9082dd`), on December 25 and 26:

- **The new tests.** 137 tests hold the four fixes and what came up beside them. 95 of them fail on main's
  own code at the line they were written for. The others ask code that main doesn't have, such as when a page needs its
  next frame. Each of those was seen failing on this change's own code before a repair, or fails on a planted mistake.
- **Rust tests.** 569 test programs ran on this code: 4,418 tests pass and 53 don't. 46 of the 53 had failed in the run before it, and
  each was traced then: to main's own code, or to a test that gives no verdict on this Mac, such as a stopwatch under
  load, a picture recorded on another chip or a file that nobody keeps. Two more fail on main's own code as well:
  `deep-lottie` expects the accent color its test look had before #1593. The last five refuse a million nested signs in
  under one millisecond where 50 are allowed, but give no verdict while the machine is loaded. The run before had also
  found two faults of this change, in four tests: the look's fonts and a sun's map laid too wide. They are mended.
- **Acceptance suites.** With main at `b3aa8e541e` merged in, 236 suites were asked beside main's own programs: 88 pass whole and
  134 fail only where main's programs fail. The other 14 were looked into one by one: a race, a budget under load, three
  that needed the new web player and pass with it, a draft that a later one replaced, and eight more of those kinds.
  Since then 151 suites were asked again, the last of them on the final code: 1,388 tests pass. 69 suites pass whole, 60
  fail only where main's programs fail, and 22 had something else:
  - seven are stopwatches that give no verdict on a loaded Mac: `157`, `1637`, `169`, `277`, `463-redraft-4688`,
    `5876-redraft-13e84bf5` and `-68ba2782`;
  - seven pass once they have what they lacked, a git checkout, a planted program or the machine to themselves: `502`,
    `1217`, `1498-redraft-5593a`, `3222`, `6269`, `6272` and `6298`. One test of `3222` hangs, on main too: its harness
    stops the hub while one of the test's own calls is still in line;
  - three need Docker or a package that isn't on this Mac: `1783`, `5986-redraft-laps` and `6007`;
  - one wants a built copy of an older commit: `2306`;
  - three fail for a reason that is main's own: `2717` (#933), `5993`, whose approved picture main's renderer no longer
    draws, and `5876-redraft-3c548282`, since main raised its step ceiling;
  - `549/ac2-join-only` is a first draft that later ones replaced.
  The one test of `277-redraft-4688` fails on main's programs too. It led to a fault of main that is listed below.
- **The app's own window.** It was recorded while it ran, optimized, on main's code and on this: the film and the pictures in the pull request.
  142 pages that move and 195 pages in another look were opened in it, and each frame was held against the core's own
  picture of that moment. Of the 138 that the app draws itself, 137 are the same to the last pixel. The other one is a
  hand-drawn page whose film is over: its lines rest, by design.
- **It answers as main does, but for what it set out to change.** 519 documents were asked of
  main's newest program and of this one. 273 are refused, the same ones on both sides. Of the other 246 main leaves 99
  without a picture, and each of them has one here. 122 have main's to the last byte, eleven draw something else on
  purpose, 14 stored 3D scenes hold the same content in another order of fields, and none is lost.
  Main's own scene of a person knocked down by a car (#5994) is the same picture to the last byte in a still, an `eval`
  and an export.
- **The web player.** All three sets are built from this code (`862d42371d`), and main's checks of its shaders and of its
  merge script pass. In Chrome each set was put beside main's newest one on all 523 documents. The small and the middle
  set draw every one exactly as main's. The full one draws 508 exactly. The other 15 are pages that this change draws
  otherwise on purpose, the same ones as on December 25: a sheet that a program lowers, two machine figures, three
  houses, two gardens, a crane, a park and five more scenes. Six made-up pages with a choice, a switch or a
  shot show in the new sets what main's leave out. The sets load in the same time and are 0.3 to 0.7% larger, packed:
  2,993,327, 6,269,725 and 10,008,063 bytes against 2,971,285, 6,249,761 and 9,961,587.
- **Lint.** Clippy finds nothing in the 30 crates that changed since, tests included. `repo-rules.mjs` passes, and so do
  `tsc` over the whole repository, the ratchets, the format of every changed Rust file and the check of the app for
  Windows. Of the lint lane's 47 checks that only read, 43 pass. The other four are red on main itself: `loads-lint`
  (#284), `known-failures-check` (#2706), the taste lane's 18 records, and `doc-ceilings` since #6345 made a section of
  `docs/canvas-primitives.md` too long. Of the six that compile, `kit-ledger`, `canvas-skill`, `relay-kit`,
  `train-tool` and `quiet-check` pass, the last one on 164 pages of the app held against main's own. `canvas-lint` has eleven
  findings, all on main's own lines: five in `memo.rs`, five in `wheels.rs`, one in `fixtures.rs`. It had six more, for
  one small function of this change that was called `size_of`, like Rust's own. That has another name now
  (`d5d3bb7b30`). It and the layout of one test's line (`57e4377fd2`) are all that came after the tests above. The
  crate's 452 tests pass on them, and the train job's tool built from them is the same, byte for byte.
- **Five readers** went over the fixes, each without having seen them made, and named 69 things the tests had
  passed. Each was checked. Those that held are mended, with tests, or named under "Found and not fixed". An acceptance suite, `6302`, found one
  more: the axis markers beside a turned view stood where a moving camera had them at another moment. Two blind drafts
  of #900's picture test found that this change had moved pages whose camera jumps to a place. Looking at a page in each
  theme and in dark mode found the grounds. And the last long run of the Rust tests found two: a sun's map laid too wide
  for a flat view of a large place, which was never pushed, and the look's fonts, which had been.
- **Outside the repository's slots**, as the owner allowed: 157 builds and test runs since December 25, 12 hours and 9 minutes in all, one build at a time.

**With main's four newest pull requests merged in as well** (#6330, #6338, #6340 and #6333), on December 25, up to
`949c31acb8`. The repair on failed GPU work came after that; what was asked again for it stands at the end of the
point on the suites:

- **It answers as main does, but for what it set out to change.** Main's programs at `a25c0f3dad` and these were asked
  the same again. Of 1,853 documents twelve draw something else, each on purpose: the three houses that are 3D scenes
  now, two staged shots that main leaves blank, five pages with a flat camera, and two painted pages in the sun, whose
  shadow edges move by less than a pixel. The keys of a logic game's nodes differ too, and nothing else does. 95 pages
  with roads, 60 of them random networks of five to eleven roads over hills, give the same 549 answers: the issues,
  the audit, the roads' and the ground's meshes, 41 rays at each, the verdicts. 244 physics worlds (3,274 answers),
  1,676 drawings of `deep-gpu` and 150 of its drawings of roads are equal too. The exports of 124 documents are, but
  for two with a flat camera, which show what "Fixed on the way" says.
- **What main added and what this change adds work together.** A road, or the ground under it, that an animation layer
  moves or reshapes is drawn and built as the page with the same clip placed plainly is, at three moments. An item
  that a camera holds, moved by a layer, is drawn as with the plain clip and as with a channel of its own, at four
  moments in three rooms. 49 pages with held items look as main draws them in 52 of 54 pictures. The other two are
  blank on main when read back, because a shot is on; here they show their scene.
- **The app's own pictures** were compared on the code of `949c31acb8`. Of 519 documents 273 are refused, the same
  ones on both sides. Of the other 246 main leaves 99 empty, and each of them has a picture here. 122 have main's,
  eleven differ as said, 14 stored 3D scenes hold the same content in another order of fields, and none is lost.
- **Rust tests.** With #6333 merged in, 420 programs give 3,221 passes and 59 failures. 58 of the 59 failed before
  that merge too. 57 of these fail on main as well or have no verdict on this Mac. Most are named under "Red on main".
  The others: `1397_ledger` and `3799_release` fail on main with the same message, a kernel step that no row of the
  ledger names. Two redrafts of `2656` compare pictures drawn on another chip. `1141_memory` wants a reference Mac,
  and `acceptance_34` calls itself BLOCKED in its own setup. The 58th, `2142_dead_export`, found crates in its folder
  that an earlier run had built with another compiler; in a clean folder it passes, as on main. The 59th is the memory
  test of #1562, which #6333 broke; it passes since `5c41d77b3d`. The two tests of `deep-show` that had gone stale
  pass again. The programs that the drawing repairs reach were run once more on them: 163 programs give 2,245 passes
  and 12 failures, all of them among the 58.
- **Acceptance suites.** Of the 116 suites main's merge reaches, 961 tests pass, 408 fail and 12 are skipped; none
  fails only here. On the programs of `949c31acb8` 177 suites were asked once more beside main's, those with a picture
  or a film first: 1,247 tests pass, 814 fail and 38 are skipped. 32 suites pass whole, 135 fail the same tests on
  main's program, by name, one fails fewer and one is skipped whole. Five named a test that fails only here, each with
  its reason: two pass when asked again on a calmer Mac (`3524`, `435`), one plants a fault that goes unseen on main
  as well when asked alone (`508`), one is the first draft of #6297's third criterion, which its redraft replaces, and
  `829` held a judgement that is made again. Three ran past the time limit and were asked file by file, with the same
  result on both programs: `1381` passes 8 of 8 tests, `1637` 7 of 8 and `945` 19 of 27. The failing ones lack what
  this Mac hasn't got (a reference Mac at rest, Docker, a checkout with history, a recorded call on exactly these
  pictures), want a planted build, or are red on main. A comparison by test name misses a picture that moved where the
  test has no verdict on this Mac, so the pictures were compared too. All 243 suites that keep a judgement of pictures
  were asked, 187 of them by their picture test alone: 72 pass, 115 fail on both. The hashes they print are main's,
  but for the 26 pictures and the three judgements under "Fixed on the way", and for views of the app that show the
  time. The last repair, on failed GPU work, came after that round. With it 52 frames of 27 calls are the same, byte
  for byte, the three judged suites pass, and so do the suites on failed GPU work with their own planted programs: 13
  of 13 tests in three files of #1552 and 4 of 4 of #5607. `deep-gpu` passes its 121 tests, and four crates beside it
  their 413.
- **The web player is built from this code** (`3142828a68`), all three sets, and main's check of its shaders passes
  again. In Chrome each set was put beside main's own on all 523 documents. The small and the middle set draw every
  one exactly as main's. The full one draws 507 exactly, and the other 16 are those this change means to draw
  otherwise: a sheet that a program lowers, two machine figures, three houses, two gardens, a crane, a park and six
  painted pages in the sun. The sets load in the same time and are 0.2 to 0.9% larger, packed: 2,970,242, 6,141,763
  and 9,788,342 bytes against 2,943,477, 6,129,675 and 9,753,623.
- **Clippy finds nothing** in the whole workspace. Of the 49 light checks 42 pass, and the 7 that don't say what they
  say on main: `alone-lint`, `cache-lint`, `known-failures-check`, `loads-lint`, `taste`, `wait-ratchet` and
  `wide-target-lint`. Two more build first: `canvas-lint` names the three places it names on main, and `kit-ledger`
  the row of the `geo` module, which is stale on main too (#6243, and #6265 repairs it).
- **Outside the repository's slots**, as the owner allowed: 44 builds, one after the other, 5 hours and 50 minutes in
  all, between 08:37 and 16:16 UTC on December 25. The tests ran beside them, everything at low priority.

**Before that, with animation layers drawn and main up to #6332 merged in** (`fcc6b33961`; what follows it is tests and
texts), on December 24:

- **It answers as main does, but for what it set out to change.** Main's programs at `fa2746682c` and these were asked
  the same. `deep-show` on 1,853 documents: three answer otherwise, the houses that are 3D scenes now, and the nodes
  of a logic game carry another internal key, because its fields keep their order. Of the canvas kit's 209 documents
  eight more are drawn, which main draws as an empty white picture, and none else changes. The exports of 124
  documents: one Lottie receipt no longer names a cut of words that the file plays. 1,676 drawings of `deep-gpu` are
  equal, byte for byte, and so are 723 answers and pictures of the app's command list and a baked physics world. 414
  inputs replayed from recorded sessions give the same replies.
- **The app's pictures, on 519 documents.** 99 have one that had none, eleven are other pictures, listed above, and
  none is lost. 229 of the 233 frames drawn back are `deep_show`'s own picture, where main has 146. Five documents
  that the check refuses are no longer drawn back at their start. 77 games, opened again from the record, all look as
  before.
- **1,150 sprite sheets** of 502 documents: 1,104 are main's own. The other 46 were blank there or refused, and none
  that main draws went blank or changed. 606 more were drawn of random pages, whose item leans on cards, groups and
  rows beside it. Each shows what the page shows. On main, 87 of 150 don't.
- **Random pages against twins written out by hand:** 1,781 pages with echoes, bands, flips and hidden groups, the
  last 360 of them on the last code. All give the same bytes but seven bands, whose twins lack the skew that a turned
  group in an uneven scale has. 101 such pages exported as film frames: all 1,010 frames are the page's own picture at
  that moment. Sixteen random walks of edits, on a page that a layer, a cue list, a game and a slider move, leave the
  running hub with the same pictures as a fresh one.
- **Random presses and buttons against the picture itself.** A twin has the same fault as its page, so it can't show a
  wrong press. Here every one of 5,998 presses on 345 random pages picks what the picture shows, and so do 799
  questions on 40. On main 3,062 of 5,055 presses don't, nor do 462 of 808 questions, and 214 of 273 states of a page
  to play name other buttons than their picture shows.
- **Random live pages.** 60 pages, changed 718 times over 1,200 moments: a frame was presented for every change. 148
  more were drawn though nothing changed.
- **Rust tests.** All 273 test programs of the canvas crates ran on the merged tree: 2,261 tests pass and 34 fail. 33
  of those failed before the last merge too, and each is main's ("Red on main") or wants a quiet Mac. The last came
  with #6332, which had left the published schedule as it was; `67f8175017` puts that right. `deep-app`'s 30 programs
  ran on the code before that merge: 346 pass, and the five that fail are main's too or want a quiet Mac. Clippy finds
  nothing in the whole workspace, `tsc` passes, `deep-app` compiles for Windows, and the five programs a release
  builds for Linux compile for both processors. After the last change to the code the core's 444 tests and 98 of
  `deep-show` ran again and pass.
- **Acceptance suites.** The suite of #3965 itself passes unchanged, all 8 tests. With it 115 suites were asked,
  because they draw, export, play or hold recorded answers: 744 tests pass and 142 don't, and 70 suites pass in full.
  One of the 142 failed only here, the third criterion of #6297, and is replaced ("Merging"). Every other one fails on
  main's program too, or can't give a verdict on this Mac ("Red on main").
- **The hub.** All 97 of its test files: 528 tests pass and three fail. Two of those fail on main in the same words
  (`limit-stop` and `workspace-landing`), and the third waited for a stuck build cache and passes without it.
- **The web player is built from this code**, all three sets. Main's sets and these played 523 documents each in
  Chrome, on one bare page. The two smaller sets give the same pixels for all of them, and the full one for 519. The
  other four are meant: the sheet that a program shapes, and three houses, which are 3D scenes now. Of 120 random
  pages with echoes, bands and hidden groups, all 120 play as their twins do. In main's player 23 do. One commit
  since, `fcc6b33961`, takes a shortcut out of a comparison in the core, which changes no result.
- Of the lint lane's commands, the ones that name findings name main's. The canvas lint names three places in the
  renderers, the kit's ledger one digest (#6243), the list of known failures one entry of #2706, the lanes' lint two
  folders of `5877`, and the ratchet on waits one line of `played_panel.rs` of `deep-app`. This change touches none of
  them.
- **Four independent readers** went over the change. The first found ten faults and the second fourteen, four of them
  this change's own. The third found fourteen more, most of them in the repairs for the second, and an old acceptance
  suite (`548`) one. The fourth found four, two of them caused by the last repairs, five more in the repairs for
  those, and three small ones in a last round. Drawing 1,150 sprite sheets on both programs then caught one more
  before it was committed: games' sheets went blank. Random pages found the last: a sheet cut in the wrong place
  beside a group or a row. All are fixed, each with a test.
- **No verdict here:** slides (`pptx`), which want LibreOffice, and the second machine of `408-redraft-ac5`, which
  wants Docker. The time that suite holds a film check to was read by hand: 112 to 181 ms in a debug build, main's 109
  to 184.

**The audit alone, on the tree with main's first sixteen pull requests merged in**, up to `8cc4bb8877`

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
  main", 17 and 18). The suites ran before the last of those four commits, some before all four. None of the four
  changes an answer. The replay that #6280 names passes on the very last code, with the Mac at load 420.
- The lint lane has 57 commands. On the last code 47 pass, and nine give the findings under "Red on main" and no other.
  The last, `vendor-rebase check`, was not run to its end. This change touches one file in `vendor/`, `wgpu-hal`'s
  record of failed buffers, and on that crate alone the check finds nothing. The lock file is up to date.

## Not read, not run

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
  to 05:10:30, 05:16:29 to 06:15:50, 06:18:53 to 07:31:12, 07:33:56 to 07:58:08. That is 5 hours and 13 minutes.
  Animation layers took more, on the same day and in the same way: 16 hours and 54 minutes, in 27 spans between 09:00
  and 04:11 UTC. Three times, for under a minute, a second one ran beside the first by mistake. A fourth such start
  was stopped after two minutes in which it only waited for the first. Two suites that were asked on main's text
  turned out to build their own program. They were stopped after four minutes beside the build that ran.

**Not run**

- **The live acceptance suites, 3,126 folders.** Their Rust programs ran where the workspace builds them; the others
  did not. What stands in for them: the program comparison above, and the checks of the names, imports, paths and
  planted lines they use.
- **The windowed programs of `deep-shell`, `deep-live` and `deep-app`.** They open real windows on the owner's screen.
  The app was driven without a window instead.
- **PowerPoint decks** were compared up to `blocked`, because this Mac has no LibreOffice.
- **`tests/acceptance/1552/over-limit.test.ts`** makes the GPU fault on purpose. That would throw away the work of the
  other sessions on this Mac. The suite's three other files pass.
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
