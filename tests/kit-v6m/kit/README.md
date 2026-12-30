# Spark run kit, v6m

One runner for Spark runs. A session writes a plan, which is data; the kit does the rest the same way each time.
A version is not edited once it is read: a change is the next version, in its own folder, with its own reading.

## Use

    mkdir ~/runs/<run>                      # a new name: lower-case letters and digits, 3 to 20
    $EDITOR ~/runs/<run>/plan               # see examples/
    ~/.local/bin/node ~/runs/kit/v6m/kit.mjs check <run>   # says what is wrong, or prints the steps and an ASK line
    # write the ASK line in the queue; it must hold the plan's and the kit's md5 as `check` prints them
    ~/.local/bin/node ~/runs/kit/v6m/kit.mjs arm <run>     # starts the unit; it waits at its gate for the GO

A landing run also needs the issue's body in ~/runs/<run>/issues/<issue>.md.
To stop a run: `systemctl --user stop <run>`. It still writes RESULT and END.

A plan of npm-ci and static steps alone (ratchets, lints, `cargo fmt --check`; no cargo build, no packages build, no tsc, no test) is a static-first run (RULING static-first 2026-12-30): the coordinator starts it at once, and it may be cited for those steps only.
~/runs/kit/static-first.plan is one to copy: set its branch, head, main, pr, issue and session.

## The plan

JSON, one object, these keys and no others.

| Key | Holds |
|---|---|
| pr | the pull request, or null before one is open |
| issue | the issue |
| branch, head | the branch and its full sha, as `git ls-remote` gives it now |
| main | the full sha of main you read; the main at START must hold it |
| session | the name your queue lines carry |
| landing | true only for the run at the final head: it alone may run `proof.mjs before` and `trace` |
| diskGB | what the run writes; it starts only with that much free above the 40G guard |
| steps | 1 to 60 steps, run in order |
| reuse | `"off"`, or left out: with it this run builds the packages itself and keeps them for no one |
| ruledProofSeconds | left out, or the seconds a RULING gives this run's one proof, 7201 to 14400: see below, at the proof's bound |

| Step key | Holds |
|---|---|
| name | its name in RESULT and of its log |
| kind | `build` (build grant, CPUs 0-9), `test` (test grant, CPUs 10-15) or `lane` (no grant, CPUs 10-15) |
| run | the command, as a list of words: cargo, npm or node, never a shell |
| bound | seconds it may run once it has its grant |
| at | `head` (the default), `trial` (the head merged with main), `main`, `base` (their merge base), or a full sha the head holds |
| needs | the build steps it reads, at the same tree; every test and node lane names them |
| fails | for a test that must fail: words its failure prints |
| noHelpers | why a hub, cli or acceptance suite (vitest or node --test), or a proof, needs neither the helpers nor the built packages |
| bare | why a build must run without sccache |
| env | for a test step or a proof: `TLA2TOOLS`, `JAVA`, `DEEP_5510_CONVERTED_GLB` or several, each a path under ~/.local/share without that part, as `"tla/tla2tools.jar"`, `"jdk21/bin/java"` and `"deepbuild-5510/two-parts.glb"`. `DEEP_5510_CONVERTED_GLB` is the file the two real-conversion tests of #5510 read; the kit carries the path and judges nothing about the file, so whoever gives the GO checks which file it is (ANSWER i2216-glb-var, 2026-12-30). One that is not there, or leads out of that folder, blocks the step |
| endsRun | true: unless this step reads PASS, the steps after it read BLOCKED, not run. Mark only cheap steps that pass on main, and put them before the cargo builds |

Commands: `npm ci`, `npm run generate -w @deepbuild/contracts`, `npm run build --workspaces --if-present`, `cargo build, test, clippy, fmt, fetch`, `node --test`, vitest, tsc, and `node scripts/<name>.mjs`. A script that compiles or runs a suite of its own is a build or test step, not a lane: the kit can't see that, so the plan's reader does.

## What a step reads

| State | When |
|---|---|
| PASS | exit 0, and for a test at least one passed, none failed, was skipped or todo, and no node test file held no test |
| RED | the plan's `fails`: exit 1 (cargo 101), a failed test, those words in the assertion's own message, no load error |
| FAIL | a test failed at an assertion, a check found something, or a `fails` step did not fail that way (UNEXPECTED) |
| INCONCLUSIVE | its bound, a vitest that did not exit after its totals, a stop, a kill, no grant, no test ran, a skipped test, a failure with no assertion or beside a load error, a script that exits nonzero and says no reason, or the testing hour ran out |
| BLOCKED | a needed step did not pass, a path is missing, it could not load, a script threw, the machine or network failed it, or every failed test of a cargo test step is blocked: under cargo's `failures:` each of as many tests as cargo counts as failed has a section that holds a panic of the test's own thread and one line that starts `BLOCKED:`, with at most the backtrace note after them and nothing more; cargo names as many failed test programs (`error: test failed, to rerun pass`) as print a failed result the kit counts, counted anywhere in a line, so a program that crashed or ended in the middle of a test keeps FAIL; no line is an `error` of cargo's other than that one and `N targets failed:` or `1 target failed:`; and no line says a test program did not exit as it should, which covers one that crashes after its result. Anything more in such a section, a panic of another thread, a message of two lines, output cargo did not capture, a doc test, a test program without the harness, or a step with `fails` keeps what it read before, FAIL as a rule |
| INVALID | it compiled outside a build step, left the tree changed, built other packages than another run did from the same inputs, or is a cargo build during which the run's own sccache server never started |

The RESULT carries one state for the run, the worst of its steps; the head, main, merge base and trial tree; how many steps passed; and by name each step that is not a plain PASS: its state, exit, up to 260 characters of what it says, and for a test the first assertion, panic or error in its log. That holds an expected RED, a step that was not run, a PASS whose build was taken from another run, kept for others or compared with one, a step with settings, one with ignored cargo tests, and one that left processes behind.
Every step, with its wait and run time, is in ~/runs/<run>/out/_readings.json, and as one line in `_result.txt` beside it. When that line cannot be written there, the queue gets it whole. In `_readings.json` alone, a step whose command was started also has `memory`: `peakGiB`, the most memory the run's unit has held from its start until that step ended (the unit's `memory.peak`: of all steps so far together, the files they read or wrote included, not of that step alone), and `maxGiB`, the unit's cap, each in GiB to a tenth; the field is left out where the peak cannot be read. Where a proof's `peakGiB` is above the step before it, the unit reached that peak during the proof, with whatever else the unit held then; where it is the same, the unit held at most that during the proof.

## What the kit does each time

- Starts only on `GO <run> <time> coord-test-runs` after the newest ASK, with the plan and kit at the md5s armed. A later HOLD, DEFER, WITHDRAWN or STOP in the queue holds it at the gate; once it has started, only `systemctl --user stop <run>` stops it. A gate that closes without a start (24 h, or a changed plan) writes an END and exits 3; it writes no START, since nothing started.
- Unit: MemoryHigh 22G, MemoryMax 24G, swap 2G, OOMPolicy continue, CPUs 0-15, RuntimeMaxSec from the plan's own bounds and waits.
- Clones afresh to ~/runs/<run>/repo, reads refs/player from ~/deepbuild rather than the network, fetches the issue's recordings when it has any (refs/evidence/<issue> and <issue>-*; a check that needs one that is missing, or one of another folder, reads BLOCKED), checks the head and main against ls-remote, and gives each commit its own worktree, so no build of one is read at another. HEAD and a clean tree, untracked files too, are checked before each step. Git runs with no user config and no hooks. It pushes nothing, and deletes nothing but folders of its own store of builds.
- Builds its worktrees in a slot, ~/runs/kit/at/<n>, the lowest free one: `head`, `trial`, `main`, `base`, and `at-1`, `at-2` for the plan's commits in their order. sccache knows a crate by its path too, so a run finds what earlier runs compiled only at a path they had. No two live runs share a slot. At the end git moves the trees to ~/runs/<run>/trees and the slot is free; END says where they are.
- A kept tree is for reading. What was built in it still names the slot's path, where another run may build by now, and cargo may not build it again after the move. To build or run something of an ended run, make a new worktree from ~/runs/<run>/repo.
- A slot stays taken when its run died before END, when a process of the run was still alive at its end, or when git could not move a tree; in the last two END says so. Later runs pass a taken slot by and never touch it. `grep -l at/<n>$ ~/runs/*/out/_slot` names the runs that had slot <n>; the one whose END is missing or says the slot stays taken holds it now. To free it, with that run ended and the owner's word: `mkdir -p ~/runs/<run>/trees`, then from ~/runs/<run>/repo `git worktree move ~/runs/kit/at/<n>/<tree> ~/runs/<run>/trees/<tree>` for each tree, then `rmdir` the slot. Git refuses a tree it left locked when its checkout was killed: `git worktree unlock` it first.
- Known limits: a process that is still dying when the run ends counts as alive, so its slot stays taken though nothing is left in it to protect; and when only some trees could be moved, END names those by folder, without their commit.
- Turns off sccache's shortcut for C files (SCCACHE_DIRECT=false): it can pass over a header that is new at a path seen before. sccache then drops the whole disk section of ~/.config/sccache/config, so the kit reads the limit there and passes it on, and refuses to run when that file is missing or sets anything but the limit in bytes. The kit reads it once, when the run starts: change that file only while no run is live, or the run's server keeps evicting to the old limit.
- Takes the grants with its own copy of `throttle.mjs` (main 9d7cdc65d8), whatever the checkout holds: `throttle.mjs build --turns 0`, which is what `scripts/lease` runs on the Spark.
- That copy differs from main's in one thing, `--reserve <GiB>`. The throttle counts a build grant under 5 minutes old as 24 GiB still to come and gives the next build its grant when 24 GiB more are there. Four steps reserve 7 GiB in place of 24, when their command is one of these, word for word: `npm ci --no-audit --no-fund`, `npm run generate -w @deepbuild/contracts`, `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json`, `cargo fetch --locked`. Any other build keeps 24. What the first two run is the tree's own: a branch whose install or generate script builds with cargo does so on 7 GiB. Of memory the machine cannot take back, a unit held at most 2.2 GiB in such a step: tsc 2.2, npm ci 1.2, contracts 0.8, cargo fetch 0.5 (kitshort1, kitv6ea, kitmixd, kitmixe). A unit's whole memory reads more, up to 5.4 GiB, since it counts the files that all its steps so far have read or written; the kernel gives those back, and the throttle's reading counts them as free. In all else they are builds: one of six grants, their turn in line behind a build that waits for its 24, and what a timed reading asks of a build.
- An older kit, a proof or `scripts/lease` works on the same table and counts such a step as 24 GiB, as before.
- Builds: at most 4 jobs, no jobserver variables, cargo offline after `cargo fetch`, a sccache server of the run's own on a socket in its out folder, which the kit starts itself before the first step, on the build CPUs and with the run's scratch folder as its temp folder (a step that starts it could give it a temp folder the step removes); a run whose server leaves no socket is refused before any step, BLOCKED. So compiles stay under the unit's caps, with the shared cache on disk. `_result.txt` gives its hits and misses. The checkout's script is not held to 4: it builds as many packages at once as the step has CPUs, 10, each within cargo's 4 jobs; its peak memory is not measured yet, and a step killed for memory reads INCONCLUSIVE.
- The packages (`npm run build --workspaces --if-present`, or `node scripts/build-packages.mjs` where the checkout has it: main since 2026-12-29, the packages built at the same time in the order they need one another) are built once for the same inputs, each of the two commands for itself. A suite that reads the packages names either in its needs, whole: the script with folders after it builds some of them, and is neither kept nor taken for the packages. Either is a build step. A tree without the script reads BLOCKED at that step, and a build by the script that throws reads FAIL like npm's, not BLOCKED. After a build that read PASS the run keeps every file of the packages' dist folders in ~/runs/kit/js-builds and says `kept as <key>`; a later run with the same key copies them in, reads them all back against the kept hashes, and says `reused, not built here: built by <run>`. A landing takes no part, nor does a build with `bare`, nor what a proof builds in its bays.
  - The key holds every file of the tree but tests, docs, benchmarks, evidence, .github, .claude and the packages' test folders; what the dist folders hold before the build; node, npm, rustc, cargo and cc as they name themselves; cargo's and npm's settings of the user; and this kit. A new input of the build counts by itself, unless it lies in a folder named here.
  - Every tenth hit, of all runs together, is built all the same and compared. A build that ends after another run kept one of the same key is compared too, and does not count as a hit. When a file differs, or the comparison breaks off, the step reads INVALID; when the build fails, it stays FAIL and says that another run built it. Either way ~/runs/kit/js-builds/STOPPED ends all reuse until someone has found out why and takes that file away, and the kept build is put aside as refused-<key>. If STOPPED cannot be written, the step says so. A tenth hit whose build ended otherwise is not compared: the step says so, and the next hit is.
  - Whatever else goes wrong with it, a file git ignores in packages/ included, the tree is put back as it was, the packages are built, and the step says why. A kept build that does not hold is replaced.
  - A kept build is used for 24 h. The store holds at most 2 GiB when a run has kept its build, the oldest out first; what is half written or put aside counts too, and goes after a day. It deletes only folders it made there, and END counts them.
  - Only the dist folders are kept. What the helper's cargo build leaves in target/ is not there after a reused build, so a step that reads it from target/ itself fails, and never passes on it.
  - What it cannot see: an input outside the tree that the key does not name, such as a system header or the linker, and whether a file under tests/ that a crate's manifest names is there. That is what the comparison is for.
- Tests, lanes and proof share AGENTS.md's hour, waits included. What does not fit reads INCONCLUSIVE by name.
- A proof whose issue lists more than 20 wrong programs may be bounded past the hour (#6506, the owner's rule until 2027-02-01, UTC): at 3300 s and 60 s more for each one past 20, at most 7200 s. The testing time grows by those same seconds, at most 3900, and only the proof spends them. All of a proof's seconds count, so a long proof goes last: a step after it can find the hour spent.
  - The count is of the names in the `twins.json` of tests/acceptance/<issue> and <issue>-*, each name once a suite, and none from a file that the proof lane would refuse. No plan states it. `check` reads it at the plan's head, fetching what ~/deepbuild lacks of it to ~/runs/<run>/count, and prints it with the bound in the ASK line. The run counts again in the tree the proof runs in, and a bound past that tree's reads BLOCKED.
  - Whoever gives the GO reads the proof's bound in the plan against `at most <s> s, for the <n> wrong programs` that `check` prints.
- One proof may be bounded past those two hours, by a ruling for that run alone. Its plan names the seconds in `ruledProofSeconds`, 7201 to 14400, and has one proof. After the run's ASK the coordinator writes `RULING <run> <time> coord-test-runs ...: one proof of at most <those seconds> s`. The words after the first colon past the coordinator's name begin with `one proof of at most`, and the newest line after the ASK that starts with `RULING <run> ` decides, whoever wrote it and whatever its shape, so any later one takes it back. It stands before the GO: the gate ends the run with nothing started when its GO comes without that line, and the name is then spent. The proof step reads it again and is BLOCKED without it, so no new ASK for the run is written once it is ruled. The testing time grows by those seconds less 3300, only the proof spends them, and every other plan keeps the limit of its count. It ends with the longer bound, on 2027-02-01.
  - This reads past AGENTS.md's Delivery line, "up to two hours for the proof". It was made on the parent session's decision of 2026-12-29 for #29's one landing proof (queue NOTE i29-long-proof), not on a change of that line; the owner may overrule it, and then this version is withdrawn.
- A proof step writes `<step>.times` beside its log: for each line of the log, in order, the seconds since the step began, to a quarter second. The log itself is as the lane wrote it.
- A proof runs whole on CPUs 10-15, its bay builds too: it takes its own grants, and its tests are what is read. It compiles with 2 jobs, not 4, and with line tables only as its debug information (`CARGO_PROFILE_DEV_DEBUG=line-tables-only`): a backtrace keeps its file and line, a debugger shows no variables. With full debug information one link of deep-show took 10.8 GiB, and three at once held a run still at the unit's MemoryHigh (warm2b); with line tables only it took 5.1 GiB (kitlink2, 2026-12-30; the links of test programs were not measured). The first proof in each bay after this change compiles that bay's Rust again, once for each side of the pair. A test's own build that takes the level from the environment gets line tables too, where it had none, or full debug information if it named no level of its own.
- A step that is vitest itself, not one that a proof runs, and has printed the line of each test and then its totals, gets 120 s to exit. Then the kit stops it, and the step reads INCONCLUSIVE with the totals, whatever they say; the steps after it keep the rest of the hour. One that hangs after a `todo` test, or whose log holds other lines that look like a test's, still runs to its bound. Totals of another vitest, in a test's failure message or printed by a test still running, with a number that happens to fit and followed by 120 s with no test done, would stop a run that is still at work: INCONCLUSIVE too, never a PASS.
- Stops itself under 40G free; needs 70G before a proof.
- A proof starts beside another run's proof only when three things hold at its own start (RULING two-proofs, 2026-12-29): 72 GiB of memory available, the bay pair that the throttle gives next with its two seals and a build under each, and CPUs 10-15 busy 3 of 6 or less over a minute, which it measures then and which counts as testing time. What does not hold reads BLOCKED by name, and what held stands beside the reading. There is no place for a third.
  - Another proof is seen by its process, before it holds a bay, wherever below the home folder it runs. It looks again when the minute is over. Two that start within the same second do not see each other: whoever gives the GO keeps them apart.
  - Whether a seal still holds is seen only when the proof claims the pair. One that does not hold makes the pair cold, and the proof slow.
  - That neither proof took more than 2400 s when it last ran alone is for the GO, too.
- A proof does not start while a bay holds a record that no live proof answers for, or while a bay or a record there cannot be read. A live proof holds a bay when the throttle's table has a grant of that bay's number, and the grant's process runs with the start time given there, as `node .../scripts/proof.mjs`, in an active user unit other than this run's.
- On TERM, INT or HUP: stops its own processes by PID, writes RESULT and END.
- What a step writes in the tree is kept as a commit under refs/kept/<run>/<step> in the clone.
- Temporary files go to ~/runs/<run>/out/_tmp and stay there.
- Queue lines and `*.redacted.log` hold `~` for the home folder and no login or email. Raw logs stay as written.

## What it cannot do

Not yet: seal regeneration, hand runs, window shots, wrong programs laid over the tree (commit them on the branch), files from outside the checkout, lavapipe drawing, a kept clone used again.
The author still has to: name one canvas kit at a time, prepare the merge base for a suite that builds one (the #83 helper), check `twins.json` is in a redraft folder, and know which suites the Spark cannot judge.
