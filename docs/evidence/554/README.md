# #554 evidence: the readings line in the Join prompt

On screen, #554 changes one thing: a match that names `readings_from` says so in its Join prompt. Everything else in the issue (ports, readings, bridges, page maps) works through match replies, and the blind suite tests it there, not with pictures.

The piece is the blind suite's sail race (`tests/acceptance/554/fixtures.ts` `windPiece()`). It reads `reading:wind`, declares `sources.wind`, and sets `net@1` `readings_from: 2`. Here it is presented at the reference window (1,512 × 982 points, drawn at 2×) by `deep-show screen`, the path #552 used.

- `app-join-before.png`: the merge base `c228d141b`, run from its own checkout. The window stays empty because the app refuses the piece at check:
  - `unknown_field` `sources`;
  - `unknown_field` `items/match/params/readings_from`;
  - `logic_refused` `items/sail/params`.

  The app has no Join prompt to draw.
- `app-join-after.png`: the branch. The piece is presented, and the Join prompt ends with "Readings in this piece come from player 2's copy." The scope reply's `join.readings` holds the same line.
- `web-join-after.png`: the same piece exported for the web by the branch's app, with the web player rebuilt in this change on `a927ca9f6` (module set digest `aa4fbf92…`, full wasm sha256 `b9f7141f…`). After the next main merge the sets were built again; the full wasm is now `04051907…`, with main's renderer changes and the same digest. The page is served from 127.0.0.1 and shown in a browser pane at 800 × 600. The player's own Join prompt carries the readings line.
