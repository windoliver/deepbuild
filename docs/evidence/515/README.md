# Evidence for #515: a tile map imported and shown

Recorded on the Mac (Apple M5 Max, 18 cores, a 1736 × 1133 screen at 2×) on 2026-12-02, at a one-minute load of 33 to 46.
`shoot.json` holds the counts, the job's receipt and the replies these pictures came from.

## Files

| File | What it is |
|---|---|
| `app-imported-map.png` | the real app's window (`crates/deep-app`), 1920 × 1282: a Claude Code stand-in's session page with the imported map in its canvas |
| `flips-compared.png` | the map as `deep-show run` exports it at t 0, three ways side by side, an 8× crop around ground (13, 5) under each, and a strip under them all |
| `shoot.json` | per picture: pixels differing from an independent decode, the replies; the app run's job receipt, outputs and `deep_show` reply |
| `shoot.test.mjs`, `windows.swift` | what took them |

## The scene

- **The app.**
  - A hub runs in a temporary home with `packages/jobs/import` installed, and a Claude Code stand-in is in a session of its own.
  - The stand-in calls `deep_job {op: run, kind: import, tool: tilemap-import@1.0.0}` on `packages/jobs/import/fixtures/flips.tmx` and its two tile sets. The job is done, a cache miss.
  - The stand-in then calls `deep_show` with the job's fragment, read from the hub's store by hash. The reply: presented at revision 1, no issue, one batch on the atlas holding `ground` and `top`, 1,440 instances.
  - `deep open session/<id>` brings the session's page up, and `screencapture` reads the window by its ID.
  - One line of the page, the session's temporary home path, is greyed out before writing.
- **The comparison.**
  - The same fragment, with its atlas stored, goes through `deep-show run`: a `deep show` call, then a `png_seq` export of the still at t 0.
  - Left: this branch's `deep-show`.
  - Middle: main's (`953aa7388`, the last main merged).
  - Right: this branch's `deep-show` on the fragment of the planted importer that drops flip bits (`DEEP_515_PLANT=drops_flip_bits`).
  - Each is compared with `flips.tmx` decoded on its own: its CSV cells, its tile sets' PNGs and the Tiled flip bits (horizontal, vertical, then the diagonal swap), written in the script and sharing no code with the importer.

## What was checked

- **This branch:** 0 of 307,200 pixels differ from the independent decode.
- **Main's `deep-show`, same fragment:** 0 differ, and its frame hash is the same, `58ee58c6…`. The renderer change is only the unstored-atlas refusal, so a stored atlas draws the same.
- **The planted importer:** 29,088 pixels differ. In the crop, cells past ground (13, 5) show each tile's black edge on its top and left only, where this branch's show it on the side its flip and turn put it.
- **The window:** the canvas holds the same map, named by the session, `Claude Code: import the dungeon map`.

## The taste call

Recorded on the owner's delegation (AGENTS.md, Proof): the pictures look right. The app shows the imported map on the
session's page, and the crop shows the flips that the planted importer loses.
