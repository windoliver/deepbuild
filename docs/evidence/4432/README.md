# #4432: incremental graph layout and zoom-bucket label reuse

These pictures and the video were made on Dec 7, 2026 on macOS arm64 (one-minute load about 24–32 on 18 cores).

## The renderer draws exactly as before

`renderer-before-after.png` puts #399's own documents through `deep-canvas-render raster` and `labels`, built twice: once at the merge base `dcf0a0ecb`, once at this branch. The six documents are crowd, fade, grid, route, graph40 and cards. Each is rasterised at zoom 1, 1.5 and 2, and its labels are placed along a 10-stop zoom path (1, 1.2, 1.5, 1.5, 1.5, 2, 2.9, 2, 1.5, 1). That gives 24 outputs, and all 24 are byte-identical (`renderer-rows.json` holds each sha256). The crowd document is drawn with its status binding in `needs_you`.

Remake it with:
- `dump-docs.mts` writes the documents.
- `compare.mjs <docs> <out> before=<base deep-canvas-render> after=<branch deep-canvas-render>` renders and compares them.
- `sheet.mjs <out> <png>` draws the sheet.

## The video: edits and pans, drawn from the engine's own output

No app surface edits a graph node by node yet, so `incremental.mp4` draws `deep-canvas-graph`'s real replies:
- `Incremental::memory()` and `routes()` after each edit;
- `labels::BucketCache::view()` for each pan frame.

`driver.rs` makes them. It's the `main.rs` of a scratch binary crate that depends on `deep-canvas-graph` (by path) and `serde_json`. Run it into `driver.json`, then draw the frames with `render-video.mjs driver.json <frames>` and encode them with ffmpeg from `<frames>/concat.txt`.

The graph has 12 ranks of 24 nodes and 528 edges, laid out and routed once in 0.49 ms. Then come six edits (`edits.txt`):

| Edit | Visited | Untouched nodes moved | Edges rerouted | Time |
| --- | --- | --- | --- | --- |
| new1 joins rank 4 | 25 of 289 | 24 (the rank it joins) | 97 of 529 | 0.031 ms |
| edge g1 | 0 | 0 | 1 | 0.001 ms |
| new2 joins rank 7 | 25 of 290 | 24 | 98 of 532 | 0.012 ms |
| edge g2 | 0 | 0 | 1 | 0.009 ms |
| new3 joins rank 9 | 25 of 291 | 24 | 97 of 534 | 0.017 ms |
| new4 joins rank 0 | 25 of 292 | 24 | 49 of 535 | 0.015 ms |

A node edit moves only the rank it joins, re-settled exactly as `keep()` settles it; `tests/incremental.rs` checks that parity. On this small graph one rank is 8.3% of the nodes. On the 10,000-node acceptance graph one rank is 250 nodes, 2.5%, under the issue's 5% line; that is the AC2 reading.

The pan is 90 frames at a fixed zoom of 1.5 (bucket 1) across the graph, with 21 to 31 labels in view. The first frame fills buckets 0 and 1 (2 occupancy chains, 0.133 ms). The other 89 run 0 chains, with a median of 4.0 µs and a slowest of 19.5 µs. A fresh cache evaluated every frame again, and all 90 frames matched it.

`edit-01.png` and `pan-031.png` are single frames from the video.
