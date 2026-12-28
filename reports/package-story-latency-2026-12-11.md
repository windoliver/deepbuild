# How long it takes to find a message

A search for `retry` can match every message in an archive. The palette needs 50 matching messages. On the 40,000-message workload below, the first two transcripts supply them all. Previously the reader opened 200.

## Where the wait came from

[Lookup](../packages/reading/src/lookup.ts) orders sessions by recent activity, then asks for batches of 200. For every batch, [record](../packages/record/src/archive.ts) used to fetch all archived session IDs, read the matching transcripts in ID order and sort the messages back into the requested order. Only then could lookup discard tool results and partial words and keep its first 50 messages.

The record now takes the requested IDs in order through one bound JSON array. The first occurrence of a repeated ID wins. Lookup supplies its word and tool rules and the number of messages still needed. The record checks each candidate against the transcript and stops at that many accepted messages. For example, `retrying` cannot fill a place for `retry`. Paths, claims and decisions still get their own searches.

Only the record controls when the next evidence file opens. Filtering in a caller after the promise resolves cannot avoid that read. The caller still owns eligibility. Searches with no limit still return every matching message. No new index, cache, gate or decision is involved.

## Paired comparison

With both builds reading the same 40,000 messages, the median time to find a common word fell **51%**, from 26.72 to 13.17 ms. All 60 paired replies matched in full.

| Query | Before, ms | After, ms | Reduction | Faster pairs |
| --- | ---: | ---: | ---: | ---: |
| Every message contains `retry` | 26.72 | 13.17 | 50.7% | 20/20 |
| One message contains `backoff` | 4.23 | 3.20 | 24.3% | 18/20 |
| No message contains `absent` | 4.71 | 2.96 | 37.1% | 19/20 |

A temporary driver opened a separate read-only connection for each version against the same seeded ledger. It imported the built record and lookup from main and the changed versions in one process. Each query ran once to warm each reader, then in 20 pairs with alternating order, comparing the complete replies and ordered handles after each pair. Times are medians for each version. The one-minute load was 49.

## Separate runs

Run `scripts/lease node benchmarks/lookup-latency.mjs` with the [same workload](../benchmarks/lookup-latency.mjs) on each built tree. Each process writes 1,000 sessions of 40 messages through the evidence store and record, builds the index and measures only the awaited lookup. The store is already open. The separate read-only connection starts with an empty transcript cache. The first query on each is `retry`, then `backoff` in session 7, then `absent`. Each has one initial call followed by 11 more calls. Each call checks all ordered handles. The full SHA-256 digests of serialized replies matched across versions and connections.

| Connection | Query | First before → after, ms | Warm median before → after, ms | SHA-256 prefix |
| --- | --- | ---: | ---: | --- |
| Store | retry | 124.04 → 61.87 | 57.73 → 26.81 | `b5f2e376eb42` |
| Store | backoff | 11.45 → 12.97 | 10.72 → 6.68 | `c43687969a2f` |
| Store | absent | 4.64 → 8.14 | 5.01 → 3.03 | `b750d8f76083` |
| Reader | retry | 1,687.41 → 100.97 | 45.50 → 23.55 | `b5f2e376eb42` |
| Reader | backoff | 33.70 → 7.17 | 6.11 → 6.02 | `c43687969a2f` |
| Reader | absent | 20.21 → 3.60 | 5.22 → 3.19 | `b750d8f76083` |

These are wall times on macOS arm64, Node 26.14.0. The one-minute load was 198–199 before and 96 after. Two first calls on the store got slower. The single first-call readings include scheduling delays. Neither run times a whole keypress, socket round trip or render. The result carries no release budget verdict.

## What still costs time

The index can still return candidates across the archive before the first transcript opens. In a separate in-memory SQLite experiment on the same distribution at load 82, returning 40,000 candidate pairs took a median 12.06 ms. Restricting to a batch took 12.99 ms, and asking for distinct sessions took 11.63 ms. Probing precomputed ID ranges per session took 7.21 ms for the common term but 3.25 ms for the rare term against 0.012 ms for one query. That experiment excluded range construction and transcript reads. The implementation retains the single index query per batch.

[The fold digest](../packages/record/build-fold.mjs) includes the record source. It changed in this build. On first opening an existing nonempty ledger with a different digest, [the writer](../packages/record/src/index.ts) rebuilds projections. The measurements exclude that one-time upgrade cost.

## From an agent to a search result

1. [deep-hook](../crates/deep-hook) uses deep-contracts and deep-local-socket to send an event. [The hub](../packages/hub/src/server.ts) receives it. The pi and paseo integrations have their own hosts. They speak to the hub without importing the CLI.
2. [Archive](../packages/archive) captures a transcript. [Evidence](../packages/evidence) owns the bytes. [Record](../packages/record/src/archive.ts) associates a session with the hash of its latest copy. The SQLite trigram index holds candidates. [Adapter readers](../packages/adapters/src/transcripts.ts) recover the messages from evidence. When a newer copy arrives before the index catches up, the new copy wins.
3. [⌘K](../crates/deep-app/src/commands.rs) sends `find.read` on a worker thread. [Hub control](../packages/hub/src/hub-control.ts) calls [lookup](../packages/reading/src/lookup.ts) on the live store. The [replica](../crates/deep-replica/src/drive/hubcopy.rs) calls the same lookup through a [reader](../packages/reading/src/lookups.ts) over a backup. Both combine references, messages, paths, wiki claims and decisions. The app discards late answers to superseded queries.
4. A hit carries a handle for the evidence and an address for the page. The archive can identify a session without hyphens while its hooks use a hyphenated ID. The [lookup rules](../docs/adr/0028-commandk-lookup.md) take the latest activity across both and the display details from the hooks. A pasted reference takes precedence over word hits for that handle.
5. Other callers need different results. [The CLI](../packages/cli/src/main.ts) resolves a pasted reference for `deep open` without searching words. [deep find](../packages/reading/src/slices.ts) needs substrings and continuation cursors. [Agent search](../packages/hub/src/search.ts) starts with the sessions permitted to that agent. Both need results beyond the palette's first 50 messages.

## What connects the packages

The [package map](package-map-2026-12-11.md) gives each direct dependency and caller. At `654f38c25e` I compared both columns against local production dependencies, including optional and target-specific Rust paths. Both graphs have a topological order.

| Inventory | What was checked |
| --- | --- |
| 38 npm workspaces | All 130 local production dependencies appear in source. In emitted JavaScript, 89 have a static import or re-export, 13 appear only dynamically and 28 disappear during compilation. |
| 78 Rust crates | 315 distinct local edges, including paths to the excluded fonts crate and from the independent typeset workspace. The 22 crates without incoming production edges include binaries, WebAssembly jobs and a development helper. |
| 23 installable extensions | All 23 [folder digests](../packages/extension-host/src/digest.ts) matched. The manifests declare 47 jobs, 52 job tools, 94 checks and three sources. [Soundgen](../packages/jobs/soundgen/index.ts) adds sound and music with three checks. Meshgen now includes `drawing.key`. Installation and running the providers are separate operations. |

I parsed the emitted JavaScript with TypeScript and resolved literal imports, re-exports and calls to import or require. The 589 JavaScript files outside test directories and `.test.` filenames under workspace build directories have 1,890 distinct directed links between them and no cycle. No relative link crossed from one workspace into another. Computed specifiers, child processes, socket requests and extension activation are outside this count.

### Where the graphs meet

| Work | How control passes between packages |
| --- | --- |
| Check a claim | [The hub](../packages/hub/src/hub-runtime.ts) supplies providers to the gate. The [kind table](../packages/hub/src/kinds.ts) routes checks. Command checks use deep-js-list. A supervisor manages jobs, leases bound resource use, budget accounts for charges and verdicts interpret recorded outcomes. |
| Ask once | Asks and resolver-decisions use the record. Channels deliver questions and answers. Gmail and Linear supply work items. The [extension host](../packages/extension-host) loads the installed packages. |
| Produce an asset | Import, asset-tools, meshgen, unwrap, bake and engine prepare assets. Speech, face-track, soundgen, score, foley, bakes and typeset supply material for the timeline. Encode produces the file. Catalog, lipsync and playtest check content. Some job tools run [Rust built to WebAssembly](package-story-cpu-2026-12-11.md#the-77-rust-packages). |
| Display or export | [Canvas](../packages/hub/src/canvas.ts) runs deep-show. Its transitive manifest dependencies span 55 crates including itself. The GPU proof host spans 50, including the [frame oracle](../crates/deep-oracle), and the web player 42. They share modules, so these counts overlap. [Follow one frame](package-story-gpu-2026-12-11.md) through the renderers and encoder. |

The CLI can reach 31 workspaces through declared dependencies. Of the other seven, pi and paseo are external entry points, [routing-replay](../tests/acceptance/1980) exercises historical decisions, and [buying](../tests/acceptance/69), [checks-exposure](../tests/acceptance/1528), [checks-journey](../benchmarks/journeys.mjs) and [proof](../tests/acceptance/685) have independent callers. Giving these libraries a default route would change what the product does.

The core still reaches GitHub through github-source, OTLP through doctor-tasks, checks-command through shared-runs and checks-review through rules. The last two imports are dynamic. [Issue #5493](https://github.com/windoliver/deepbuild/issues/5493) tracks that separation.

## What starts with each command

At `1442390868`, a loader trace of the built CLI with an empty temporary home found three workspace files for help. Resolving an unknown reference loaded 43 files across cli, hub, reading, record, contracts and evidence. Searching with no record loaded 60, adding adapters and wiki. Status and inbox loaded 99 and 97 files on the path where the hub was unavailable. These traces describe startup and error handling. The search measurements above use populated records.

The table gives median elapsed milliseconds for the first import in five new Node 26.14.0 processes per public entry on macOS arm64. A synchronous Node loader hook counted distinct workspaces under `packages/`, including the named package. Timing starts immediately before dynamic import, after process startup and hook registration. One-minute load readings ranged from 136 to 159. Shared imports count in each row. The CLI and the two host integrations have no public root. The [package directory](package-map-2026-12-11.md#npm-workspaces) lists the direct callers, and the [CPU audit](package-story-cpu-2026-12-11.md#the-38-workspaces) describes each role.

| Public entry | Workspaces loaded | Median ms |
| --- | ---: | ---: |
| [adapters](../packages/adapters/package.json) | 2 | 28.8 |
| [adapters/unchecked](../packages/adapters/package.json) | 1 | 5.3 |
| [archive](../packages/archive/package.json) | 8 | 97.3 |
| [asks](../packages/asks/package.json) | 5 | 65.8 |
| [asks/duration](../packages/asks/package.json) | 1 | 1.4 |
| [briefs](../packages/briefs/package.json) | 1 | 2.7 |
| [budget](../packages/budget/package.json) | 4 | 55.8 |
| [buying](../packages/buying/package.json) | 4 | 53.9 |
| [checks-command](../packages/checks-command/package.json) | 8 | 84.9 |
| [checks-exposure](../packages/checks-exposure/package.json) | 2 | 34.0 |
| [checks-host](../packages/checks-host/package.json) | 2 | 12.9 |
| [checks-journey](../packages/checks-journey/package.json) | 10 | 125.9 |
| [checks-numbers](../packages/checks-numbers/package.json) | 2 | 13.2 |
| [checks-review](../packages/checks-review/package.json) | 4 | 24.2 |
| [checks-work](../packages/checks-work/package.json) | 2 | 12.7 |
| [config-eval](../packages/config-eval/package.json) | 8 | 94.5 |
| [conformance](../packages/conformance/package.json) | 3 | 55.6 |
| [conformance/findings](../packages/conformance/package.json) | 1 | 8.5 |
| [contracts](../packages/contracts/package.json) | 1 | 21.1 |
| [contracts/json](../packages/contracts/package.json) | 1 | 2.1 |
| [contracts/runtime](../packages/contracts/package.json) | 1 | 13.7 |
| [env-local](../packages/env-local/package.json) | 5 | 54.7 |
| [evidence](../packages/evidence/package.json) | 1 | 12.5 |
| [evidence/scrubbing](../packages/evidence/package.json) | 1 | 5.0 |
| [extension-host](../packages/extension-host/package.json) | 7 | 118.3 |
| [gate](../packages/gate/package.json) | 6 | 80.1 |
| [github](../packages/github/package.json) | 7 | 73.8 |
| [hub](../packages/hub/package.json) | 1 | 13.5 |
| [hub/hub](../packages/hub/package.json) | 2 | 21.4 |
| [hub/lease](../packages/hub/package.json) | 8 | 82.0 |
| [hub/mcp](../packages/hub/package.json) | 2 | 16.8 |
| [hub/mcp-exec](../packages/hub/package.json) | 2 | 13.1 |
| [hub/nearest](../packages/hub/package.json) | 1 | 2.3 |
| [hub/paths](../packages/hub/package.json) | 1 | 6.9 |
| [leases](../packages/leases/package.json) | 4 | 42.8 |
| [otlp](../packages/otlp/package.json) | 3 | 43.3 |
| [proof](../packages/proof/package.json) | 2 | 22.9 |
| [reading](../packages/reading/package.json) | 6 | 54.6 |
| [reading/lookup](../packages/reading/package.json) | 4 | 44.0 |
| [reading/slices](../packages/reading/package.json) | 5 | 42.7 |
| [readings](../packages/readings/package.json) | 1 | 10.9 |
| [record](../packages/record/package.json) | 3 | 38.7 |
| [record/ids](../packages/record/package.json) | 1 | 4.7 |
| [record/meta](../packages/record/package.json) | 1 | 9.1 |
| [resolver-decisions](../packages/resolver-decisions/package.json) | 5 | 45.5 |
| [routing-replay](../packages/routing-replay/package.json) | 6 | 66.0 |
| [runner](../packages/runner/package.json) | 6 | 58.1 |
| [supervisor](../packages/supervisor/package.json) | 4 | 43.7 |
| [verdicts](../packages/verdicts/package.json) | 4 | 46.1 |
| [wiki](../packages/wiki/package.json) | 4 | 44.0 |
| [workspaces](../packages/workspaces/package.json) | 2 | 20.4 |
