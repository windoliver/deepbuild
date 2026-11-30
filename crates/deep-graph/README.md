# deep-graph

## What it is for

The graph module's proof binary, `deep-graph layout`: JSON lines in, one JSON line out per input line, in order, exit 0, as the #394, #399, #1417 and #1826 acceptance READMEs define them; a line that can't be read or lacks a required field answers `{"ok":false,"code":"bad_input"}`. It reads each line's graph, layout and memory with `deep-canvas-graph`, lays them out there (`layout.algo` `tree`, `treemap` with `layout.box` and the answer's `boxes`, and `grid` are #1826's), and prints the answer: with `replaced` and the layout's own wall time `ms` on a line that lays new nodes into the kept picture (#399), with `ms` on a fresh layout's answer under `timed: true`, the time its cost is fitted to (#1417), the kept `memory` on a refusal, and the same bytes in every process for a line that changes nothing (#394). The suites' wrong programs are reachable only here, by a line's `planted`: `from_scratch` (#399), a from-scratch layout with the same seed, the memory ignored; `rank_by_id` (#1826), the layout's places handed out in ID order; `even_treemap` (#1826), every leaf's `size` read as 1.

## Where new code goes

- Line handling for `layout` goes in `src/main.rs`. Anything a check reads, the layout and its memory, goes in `deep-canvas-graph`.

## What it may import

`deep-canvas-graph` through its public entry, and `serde_json`. It reads the clock only for `ms`, which is why it is not a `deep-canvas*` crate: the canvas lint keeps clocks out of checked code.

## Deviations

None.
