# Spark run kit, v5

One runner for Spark runs. A session writes a plan, which is data; the kit does the rest the same way each time.
A version is not edited once it is read: a change is the next version, in its own folder, with its own reading.

## Use

    mkdir ~/runs/<run>                      # a new name: lower-case letters and digits, 3 to 20
    $EDITOR ~/runs/<run>/plan               # see examples/
    ~/.local/bin/node ~/runs/kit/v5/kit.mjs check <run>   # says what is wrong, or prints the steps and an ASK line
    # write the ASK line in the queue; it must hold the plan's and the kit's md5 as `check` prints them
    ~/.local/bin/node ~/runs/kit/v5/kit.mjs arm <run>     # starts the unit; it waits at its gate for the GO

A landing run also needs the issue's body in ~/runs/<run>/issues/<issue>.md.
To stop a run: `systemctl --user stop <run>`. It still writes RESULT and END.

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
| endsRun | true: unless this step reads PASS, the steps after it read BLOCKED, not run. Mark only cheap steps that pass on main, and put them before the cargo builds |

Commands: `npm ci`, `npm run generate -w @deepbuild/contracts`, `npm run build --workspaces --if-present`, `cargo build, test, clippy, fmt, fetch`, `node --test`, vitest, tsc, and `node scripts/<name>.mjs`. A script that compiles or runs a suite of its own is a build or test step, not a lane: the kit can't see that, so the plan's reader does.

## What a step reads

| State | When |
|---|---|
| PASS | exit 0, and for a test at least one passed, none failed, was skipped or todo, and no node test file held no test |
| RED | the plan's `fails`: exit 1 (cargo 101), a failed test, those words in the assertion's own message, no load error |
| FAIL | a test failed at an assertion, a check found something, or a `fails` step did not fail that way (UNEXPECTED) |
| INCONCLUSIVE | its bound, a stop, a kill, no grant, no test ran, a skipped test, a failure with no assertion or beside a load error, a script that exits nonzero and says no reason, or the testing hour ran out |
| BLOCKED | a needed step did not pass, a path is missing, it could not load, a script threw, or the machine or network failed it |
| INVALID | it compiled outside a build step, left the tree changed, or is a cargo build during which the run's own sccache server never started |

The RESULT carries every step's state, its wait and its run time, and one state for the run: the worst of them.

## What the kit does each time

- Starts only on `GO <run> <time> coord-test-runs` after the newest ASK, with the plan and kit at the md5s armed. A later HOLD, DEFER, WITHDRAWN or STOP in the queue holds it at the gate; once it has started, only `systemctl --user stop <run>` stops it. A gate that closes without a start (24 h, or a changed plan) writes an END and exits 3; it writes no START, since nothing started.
- Unit: MemoryHigh 22G, MemoryMax 24G, swap 2G, OOMPolicy continue, CPUs 0-15, RuntimeMaxSec from the plan's own bounds and waits.
- Clones afresh to ~/runs/<run>/repo, reads refs/player from ~/deepbuild rather than the network, checks the head and main against ls-remote, and gives each commit its own worktree in ~/runs/<run>/trees, so no build of one is read at another. HEAD and a clean tree, untracked files too, are checked before each step. Git runs with no user config and no hooks. It pushes nothing and deletes nothing.
- Takes the grants with its own copy of `throttle.mjs` (main 9d7cdc65d8), whatever the checkout holds: `throttle.mjs build --turns 0`, which is what `scripts/lease` runs on the Spark.
- Builds: at most 4 jobs, no jobserver variables, cargo offline after `cargo fetch`, a sccache server of the run's own on a socket in its out folder, so compiles stay under the unit's caps, with the shared cache on disk. RESULT gives its hits and misses.
- Tests, lanes and proof share AGENTS.md's hour, waits included. What does not fit reads INCONCLUSIVE by name.
- A proof runs whole on CPUs 10-15, its bay builds too: it takes its own grants, and its tests are what is read.
- Stops itself under 40G free; needs 70G before a proof.
- A proof may start beside another run's live proof. It does not start while a bay holds a record that no live proof answers for, or while a bay or a record there cannot be read. A live proof holds a bay when the throttle's table has a grant of that bay's number, and the grant's process runs with the start time given there, as `node .../scripts/proof.mjs`, in an active user unit other than this run's.
- On TERM, INT or HUP: stops its own processes by PID, writes RESULT and END.
- What a step writes in the tree is kept as a commit under refs/kept/<run>/<step> in the clone.
- Temporary files go to ~/runs/<run>/out/_tmp and stay there.
- Queue lines and `*.redacted.log` hold `~` for the home folder and no login or email. Raw logs stay as written.

## What it cannot do

Not yet: seal regeneration, hand runs, window shots, wrong programs laid over the tree (commit them on the branch), files from outside the checkout, lavapipe drawing, a kept clone used again.
The author still has to: name one canvas kit at a time, prepare the merge base for a suite that builds one (the #83 helper), check `twins.json` is in a redraft folder, and know which suites the Spark cannot judge.
