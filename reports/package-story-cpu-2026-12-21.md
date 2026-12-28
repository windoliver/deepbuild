# What happens when an agent reads a file

On main, a tool call that named one file made the hub read every folder of the repository to look for rule files, each time a three-second cache had run out. In this repository one such walk retired about 4 billion instructions. The same call led to a state pass that read every event its session had ever recorded. Follow one Read from the agent to the row you see, then the stop after it to a verdict.

1. The agent runs [deep-hook](../crates/deep-hook) before the call. It holds the call against `rules.json` by itself, so a block works while the hub is down, then sends the event to the hub's socket. [pi](../packages/pi) and [paseo](../packages/paseo) send the same requests from inside their agent's process.
2. The [hub's main thread](../packages/hub/src/server.ts) reads the line and passes it to a [parser thread](../packages/hub/src/parser.ts). There [adapters](../packages/adapters) name the agent's fields, [evidence](../packages/evidence) scrubs secrets, and [contracts](../packages/contracts) checks, canonicalizes and hashes the event. The same thread reads [your rules](../packages/hub/src/rules.ts) for the file the call names.
3. The main thread replies. Most calls get their answer in that one write. A start or a prompt waits for its context, and a gated call, a permission prompt, a plug-in's `tool.before` and a stop wait for the core thread. A rule in a reply counts as told [once the hook took that reply](../docs/adr/0118-a-rule-counts-as-told-once-its-hook-took-the-reply.md).
4. The [core thread](../packages/hub/src/core.ts) appends the event to the [record](../packages/record), and one commit writes the log and its projections. A [state pass](../packages/hub/src/session-state.ts) starts 200 ms after a change, reads each session the change touched and writes the rows the app and `deep status` show.
5. When the agent stops, [stop-judging](../packages/hub/src/stop-judging.ts) asks [gate](../packages/gate) whether the reply makes a claim. The [gate runner](../packages/hub/src/gate-runner.ts) picks its checks from the [kind table](../packages/hub/src/kinds.ts), takes [leases](../packages/leases) and starts each check through the [supervisor](../packages/supervisor), which scans the machine every 100 ms for the processes a live run owns. [Verdicts](../packages/verdicts) turns the results into one of five verdicts.
6. Later the hub folds the turn into time, tokens and spend with [readings](../packages/readings), and [archive](../packages/archive) copies the transcript into evidence.

## Where the CPU goes

Instructions retired are the main measure. CPU milliseconds are user plus system time. Everything ran on macOS arm64 with Node 26.14.0, at loads from 40 to 290 on 18 cores. The base is main at `85c1b8d843`; nothing measured here has changed up to `6e22670760`.

### The whole hub

Each pair ran both hubs at the same time on copies of one synthetic home, each sent the same calls.

| Record and repository | Main, a hook | Change, a hook | Main CPU ms/s | Change CPU ms/s |
| --- | ---: | ---: | ---: | ---: |
| 5,000 calls, longest session 2,850 events | 49.3 M | 17.3 M | 72.0 | 45.1 |
| 1,000 calls, longest session 621 events | 24.6 M | 16.6 M | 52.7 | 45.2 |
| 50,969 files in the repository | 1,053 M | 47.3 M | 87.0 | 10.0 |

The first two rows sent about eight hooks a second from four sessions; the repository of 50,969 files got fewer than one. Eight earlier pairs, run before the last corrections to the rule reads, gave main 52.9, 53.0, 49.8, 23.5, 23.8, 1,164, 856 and 1,052 M a hook, and the change 17.9, 18.1, 16.1, 15.2, 15.0, 53.0, 58.3 and 58.4 M in the same order. So one version differs from itself by up to 12% between pairs. In the large repository that is up to 36% for main and 24% for the change. With no calls, main retires 2.5 M instructions a second and the change 2.6 M.

In the 1,000-call pair main spent 0.6 ms of CPU a hook on the main thread, 1.0 on the parser and 4.2 on the core. The change spent 0.6, 0.5 and 3.8. In the large repository the slowest of 22 replies to a hook took 1,481 ms on main and 47 ms with the change.

### Rule files

The parser walked the whole repository at a call that named a path and after every other hook, at most once in three seconds. The core walked it again at a start or a prompt. Now a call reads the root and the folders above its paths, a call in another folder within the three seconds reads only what that folder adds, and nothing is read after other hooks. A start or a prompt reads the root and the folders above any file with a rule the hub holds, meaning a rule an agent took out that still applies until you agree. The rules page and `deep doctor` still read the whole repository.

| Read with a cold cache | Main | Change |
| --- | ---: | ---: |
| This repository, at a call | 4,092 M | 10.9 M |
| This repository, after any other hook | 4,136 M | none |
| This repository, at a start or a prompt | 3,723 M | 3.4 M |
| This repository, 24 calls in three seconds, each in a new folder | 4,154 M | 72.0 M |
| 14 path-scoped rule files, a path they name | 94.2 M | 20.7 M |
| 100 path-scoped rule files, a path under a nested `AGENTS.md` | 257.1 M | 204.9 M |
| 24 calls in three seconds, each in a folder with a `CLAUDE.md` of its own | 410.4 M | 261.6 M |

The last row's repository had 14 path-scoped rule files, 24 nested ones and a memory index of 190 lines. With an index of 600 lines the same calls cost 442 M on main and 359 M now.

Replies moved with the reads. A hook gives the hub 20 ms from its own start to acknowledge a call, then goes on without it. The times below are medians to the hub's acknowledgement of a call that names a path, 150 ms after another hook, on a hub that had already answered 300 hooks. Each pair of numbers is two runs of 36 to 54 calls, at loads from 40 to 90.

| That call's acknowledgement | Main | Change |
| --- | ---: | ---: |
| This repository | 1,216 and 1,856 ms | 4.8 and 4.0 ms |
| A repository of 23 files, 14 of them in `.claude/rules` | 3.6 and 1.9 ms | 5.1 and 5.0 ms |

On main the call in this repository waited for the walk that the other hook had started. In the small repository main had read the files by then, and the change reads them during the call.

On 720 random repositories the two versions gave the same rules, in the same order, for 13,920 calls and the same start text for 2,880 starts, except for 3 answers that show the first difference listed below. Over half of those calls shared a three-second window with another, and held rules were both gone from their files and still in them. Six wrong readers were planted and all six were caught. One looked a single folder up, one skipped files whose rules cover the whole repository, and one forgot the second folder of a window.

### The few events a state pass needs

A session's state depends on a few kinds of event: its stops, readings, names, promises, retries and end. Every pass walked the session's whole history to find them. One partial index, `events_session_facts`, now holds those kinds alone.

| One pass over one session | Main | Change |
| --- | ---: | ---: |
| 558 events | 0.57 ms | 0.24 ms |
| 2,794 events | 2.27 ms | 0.35 ms |

Appending 20,000 events costs the same as before: 13.87 G instructions against 13.83 G. A record of 561,750 events took 373 ms of CPU to index once and grew by 0.7 MB. The first start after the upgrade also rebuilds the projections once, as any change to the record's code does.

### The hook's own process

One guard's reading of a path was thrown away and the next guard read it again, 45 guards a call. The matcher also tried all 256 byte values for each plain letter of a rule. A call now remembers what it read from disk, and a plain letter is compared directly.

| Work | Main | Change |
| --- | ---: | ---: |
| Matching one call, mean of 4,500 real calls | 36.3 M | 15.8 M |
| The whole process, mean of 1,200 real shell commands | 52.4 M | 39.4 M |
| A command of 1,500 lines | refused unchecked at 515 ms | checked in 104 to 147 ms |

The finished build took 3,000 other calls from 67.5 to 24.4 M. In all, the answers matched for 12,000 of 12,000 calls. For whole processes they matched in 1,599 of 1,600: main refused one 44-word command because its check took over 500 ms, and the change finished that check in time. A bare native program costs 16.2 M of a trivial hook's 28.7 M.

### The supervisor's scan

While a sandboxed run is live, one helper starts every 100 ms to find the processes that belong to it. For every process on the machine, main asked macOS about the window server and then about each run by name. The helper now asks first whether the process is in any sandbox. That question is cheaper, and over half of a Mac's processes are in none.

| One scan | Main | Change |
| --- | ---: | ---: |
| One run | 81.3 M | 51.7 M |
| Three runs | 126.9 M | 76.8 M |
| One leased command | 40.8 M | 35.3 M |

The two helpers gave the same answer in 240 of 240 comparisons. A planted helper that never asked about the window server was caught.

### The status line

Claude Code runs the hook to refresh its status line, and each refresh reads the account from `~/.claude.json`. Main built the whole file as a tree to find one field. The hook now walks the document it has already read.

| Size of the file | Main, a refresh | Change, a refresh |
| --- | ---: | ---: |
| 2 KB | 22.1 M | 21.4 M |
| 100 KB | 29.7 M | 23.4 M |
| 321 KB | 46.7 M | 27.6 M |
| 500 KB | 60.2 M | 31.5 M |

Both versions passed the hub the same account, or none, for 602 generated files. In 440 of them the account's field was named more than once.

### Tried and taken back

- Keeping half of the check for which agents reach the hub between its runs made it slower, 81 to 255 ms of CPU over a run.
- The new index first used an `IN` list, and appends cost 3.8% more. SQLite builds that list again at every insert. The same kinds joined with `OR` cost nothing measurable.
- A compile cache would save 5 M of the 1,380 M instructions that `deep --version` retires.

That last number is mostly Node. Homebrew's Node 26.14.0 links 93 Homebrew libraries, and an empty C program linked to the same ones retires 975 M against 12 M alone. A Node 24.24.0 that links almost none starts in 280 M, against 1,370 M here. Every `deep` command, test worker and script on this Mac pays the difference. The hook and the MCP server that `deep setup` installs are native and don't.

## What differs

- A rule whose reply didn't reach the session is told at its next call or prompt. That happens when the hook gave up on a busy hub, or when DeepBuild denied the call. Main counted the rule as told once the reply was worked out, and the session never heard it. With the hub slowed to a background process, 4 of 148 sessions on main still had no rule after 12 more calls. With the change none of 140 did.
- A rule you type in a Claude Code prompt is saved. Claude Code writes who typed a prompt 65 to 916 ms after the prompt's hooks have returned, and main looked for it while it answered the hook. So main lost most typed rules even when it answered in time, and every one from a prompt it learned of only from the spool, where deep-hook leaves what a busy or absent hub didn't take. With the real hook at loads around 400 to 520, main saved 20 of 75 typed rules and the change saved 53 of 53, each once. The rule is now saved [when its prompt is recorded](../docs/adr/0119-a-typed-rule-is-saved-when-its-prompt-is-recorded.md). A `rejected:` line, which notes what you ruled out, is saved there too.
- When a held reply can't be written to Claude Code's hook, the notices, notes and answers in it go out again later. Main did this only for Codex.
- When a repository has no rule file left, the rules the hub holds for it stay in force, as the design says. Main dropped them.
- In a repository with over 50,000 entries, a nested rule file past the old walk's limit is now found.
- Each agent's facts about where it loads rules are read once, when the hub starts. Main read them every three seconds.
- A stop reads your rules only when its words could break one about form. That read still walks the repository.
- The first call of a three-second window reads the rule files itself. Main had often read them ahead of it.

## The 38 workspaces

All 130 npm production edges occur in source, and no import lacks its declaration. In the emitted JavaScript 89 are static, 14 are only dynamic and 27 disappear with the types. The graph has no cycle. The CPU column is the first import of the public root in a fresh Node process, the median of three, in milliseconds with every dependency included. A dash marks a package without a public root. Names omit `@deepbuild/`.

| Package | Called by | Its part | CPU ms |
| --- | --- | --- | ---: |
| [contracts](../packages/contracts) | 16 packages | The shapes of every event and interface | 19.9 |
| [record](../packages/record) | 16 packages | The log and what is folded from it | 44.9 |
| [conformance](../packages/conformance) | 14 packages | Kits that hold adapters, check kinds and slots to their contracts | 55.7 |
| [evidence](../packages/evidence) | 10 packages | Bytes by hash, and the secret scrub | 17.0 |
| [adapters](../packages/adapters) | 9 packages | What each agent's hooks and transcripts mean | 20.4 |
| [asks](../packages/asks) | 9 packages | A question for you and what may answer it | 69.4 |
| [supervisor](../packages/supervisor) | 9 packages | Every process DeepBuild starts, in its sandbox | 16.2 |
| [gate](../packages/gate) | checks-command, checks-journey, config-eval, github, hub | Which stops make a claim, and what must be true before a check runs | 40.4 |
| [verdicts](../packages/verdicts) | checks-journey, checks-numbers, checks-review, gate, hub | Runs into a verdict | 27.7 |
| [budget](../packages/budget) | buying, hub, resolver-decisions, runner | Money reserved before a paid run | 60.2 |
| [leases](../packages/leases) | extension-host, gate, hub, supervisor | One table for ports, paths, screens and slots | 29.4 |
| [runner](../packages/runner) | checks-review, extension-host, hub, reading | DeepBuild's own jobs on your agent | 70.5 |
| [briefs](../packages/briefs) | checks-exposure, hub | Your words as one brief | 3.1 |
| [checks-command](../packages/checks-command) | checks-journey, hub | A shell command and its test report | 66.6 |
| [env-local](../packages/env-local) | checks-journey, hub | The repository's own stack, up and down | 23.3 |
| [github](../packages/github) | archive, hub | Pushes, pull requests and CI logs | 49.9 |
| [otlp](../packages/otlp) | cli, hub | An agent's own telemetry, when it sends any | 26.1 |
| [reading](../packages/reading) | cli, hub | Handles, slices and exact quotes | 70.9 |
| [wiki](../packages/wiki) | hub, reading | Claims with their sources, as pages | 56.3 |
| [archive](../packages/archive) | hub | Transcripts and CI logs into evidence | 62.2 |
| [checks-host](../packages/checks-host) | hub | A setting or a service on a machine | 13.4 |
| [checks-numbers](../packages/checks-numbers) | hub | The query behind a number, run again | 16.5 |
| [checks-review](../packages/checks-review) | hub | A second model on the diff | 26.4 |
| [checks-work](../packages/checks-work) | hub | A service, data, a document or a message | 16.4 |
| [config-eval](../packages/config-eval) | hub | Old tasks replayed against a new instruction | 97.9 |
| [extension-host](../packages/extension-host) | hub | Installed plug-ins and what they may do | 110.6 |
| [readings](../packages/readings) | hub | Time, tokens and spend | 14.6 |
| [resolver-decisions](../packages/resolver-decisions) | hub | A saved decision as an answer | 49.6 |
| [workspaces](../packages/workspaces) | hub | Work that isn't code | 26.0 |
| [hub](../packages/hub) | cli | The threads above, and what joins the rest | 14.1 |
| [cli](../packages/cli) | you and your scripts | `deep`, which reaches 30 workspaces | — |
| [pi](../packages/pi) | pi | The hooks and tools inside pi | — |
| [paseo](../packages/paseo) | paseo's daemon | The hooks and tools inside paseo | — |
| [routing-replay](../packages/routing-replay) | its tests and the [replay suite](../tests/acceptance/1980) | Recorded CI failures through asks | 72.0 |
| [buying](../packages/buying) | its [suite](../tests/acceptance/69) | A purchase within a budget | 55.3 |
| [checks-exposure](../packages/checks-exposure) | its [suite](../tests/acceptance/1528) | What public work shows to a stranger | 33.6 |
| [checks-journey](../packages/checks-journey) | its suite and a [benchmark](../benchmarks/journeys.mjs) | A browser journey on a stack | 113.2 |
| [proof](../packages/proof) | its [suite](../tests/acceptance/685) | A Lean or Kani proof | 17.5 |

Four packages have no caller in the product yet. Exposure, journey and proof have no route in the hub's kind table, so no claim reaches them. #1528 and #37 track the first two, and #1982 tracks proof and buying, which are libraries so far.

### Public subpaths

| Entry | CPU ms | Entry | CPU ms |
| --- | ---: | --- | ---: |
| `adapters/unchecked` | 6.9 | `hub/mcp` | 13.8 |
| `asks/duration` | 2.0 | `hub/mcp-exec` | 11.2 |
| `asks/windows` | 13.9 | `hub/nearest` | 2.6 |
| `conformance/findings` | 9.7 | `hub/paths` | 3.4 |
| `contracts/json` | 2.4 | `hub/test-adapters` | 10.5 |
| `contracts/runtime` | 13.3 | `reading/lookup` | 52.0 |
| `evidence/scrubbing` | 7.4 | `reading/slices` | 55.1 |
| `hub/hub` | 30.9 | `record/ids` | 2.0 |
| `hub/lease` | 53.1 | `record/meta` | 10.8 |
| | | `record/read-since` | 2.5 |

## Across process boundaries

### The Rust crates

The workspace holds 83 crates with 341 edges between them, not counting test-only ones. Two more folders sit outside it: deep-fonts, which deep-text and the app read fonts through, and deep-typeset, the typeset job's own tool. The five consumers below reach 62 of the 83. Names omit `deep-`.

| Reached by | Crates |
| --- | --- |
| app, replica, show, gpu-layer and player | canvas, canvas-cells, canvas-drawn, canvas-effects, canvas-export, canvas-geo, canvas-graph, canvas-input, canvas-labels, canvas-loop, canvas-marks, canvas-media, canvas-motion, canvas-physics, canvas-popup, canvas-record, canvas-sandbox, canvas-scene3d, canvas-seams, canvas-sheet, canvas-vector, catalog, codecs, cpu-time, effects-render, effects-source, gpu, hdr, images, logic, marks-raster, marks-vello, math-layout, module-catalog, net, physics-rapier, physics-vbd, pixels, play, policy, relay, sandbox-wasmtime, scene3d-render, shell, shell-macros, text |
| all but the player | app, local-socket, panel-runtime, supervisor, threads |
| show and gpu-layer | canvas-test-modules, groups-render, marks-render |
| show | show, dieline-reader, lottie-reader, pptx-reader |
| gpu-layer | gpu-layer, oracle |
| replica and show | replica |
| player | player |

The hub starts deep-show for [canvas calls](../packages/hub/src/canvas.ts) and the replica for [panels](../packages/hub/src/panels.ts). The supervisor is both the native helper of its package and, on Linux, the app's way to the keyring. The other 21 crates have their own entry points.

| Crates | How they connect |
| --- | --- |
| hook, contracts | The agent runs the hook, which reads JSON through deep-contracts |
| evidence | The native helper of the package with the same name |
| journey-cdp, js-list | [checks-journey](../packages/checks-journey/src/run.ts) and [checks-command](../packages/checks-command/src/listing.ts) start them |
| bake, game-check, lottie, player-sound, shading-job, synth-job, tangents, train, urdf | Built to WebAssembly by a [script](../scripts) each, for jobs and the web player |
| net-host | The server you run for a multiplayer piece |
| graph, input, motion, text-lines, text-render | Programs the acceptance tests drive |
| snapshot-bytes | Rapier's own snapshot tests |

### The 27 plug-ins

| Folder | Plug-ins |
| --- | --- |
| [channels](../packages/channels) | chat, email, paseo, text |
| [sources](../packages/sources) | gmail, linear |
| [checks](../packages/checks) | catalog, circuit, game-project, lipsync, playtest |
| [jobs](../packages/jobs) | asset-tools, bake, bakes, encode, engine, face-track, foley, game, import, meshgen, score, soundgen, speech, train, typeset, unwrap; 52 job kinds in all |

A plug-in reaches the hub only through the [extension host](../packages/extension-host), which loads it in the hub when it came with DeepBuild's signed release and in the sandbox otherwise.

## What is left

- The scan starts one process every 100 ms. Serving it from the helper that already stays open would save that start, and two tests count the starts, so it needs your approval first.
- Loading macOS's Security framework on first use would save 11 M of each helper start.
- One `ps -A` costs about 45 ms of CPU with 1,364 processes running. The hub runs it for each background command, for some checks of who is calling, and for a health reading.
- Each process that imports evidence spends about 6 ms compiling 221 secret patterns.
- Rebuilding the learned layer over 10,000 events takes 30.9 G instructions.
- When another of your hooks holds a prompt for more than three seconds, its transcript entry comes too late. A rule typed in that prompt isn't saved, and the session's record says so. The rule is also lost when the hub is stopped or killed after it answered a prompt and before it read that entry.
