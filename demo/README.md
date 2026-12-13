# From one request to a playable book

> Make a fun interactive 3D pop-up book about energy for kids. Let me guess where the energy goes, drop a book and play with the energy jars.

[The request](prompt.txt) and [the document](piece.json) came from one Claude Code session. The agent used the DeepBuild catalog, presented drafts and checked a scratch copy. No second user prompt, example file, custom drawing code or remote assets were supplied. The saved document is the last revision of the first presentation with the session ID and editing layers removed.

## Play

On a [configured checkout](../README.md#run-the-checkout), run this from the project root.

If this clone has no player files yet, fetch the project’s three player refs before the first build.

```sh
git fetch origin refs/player/figure refs/player/game2d refs/player/full
```

Start the local server.

```sh
node demo/play.mjs
```

Open the printed local address in Chrome with WebGPU enabled. On macOS you can also open `demo/Play.command`. Press **Play**, lift a flap, then tap the little green book or move the slider. Tap each jar lid. Stop the server with Control-C. Playback is local and needs no agent account.

The saved example uses a 3D figure, a hinged cover, printed insets, controls and drivers. Its three readings share an illustrative 10 J. The separate [eight-store lesson](../packs/examples/lessons/energy-stores) uses measured physics and has its own acceptance tests.

## Make another app

Build the workspace and the DeepBuild tools. Use Node 24.22 or newer, the checkout’s Rust toolchain and a signed-in Claude Code CLI that supports restricted mode and MCP. The recorded session used Claude Code 2.1.308.

```sh
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked --bin deep-hook --bin deep-show
scripts/lease node demo/create.mjs "$(cat demo/prompt.txt)"
```

Replace the last argument with your own request. This starts a real headless Claude Code session and uses your account. The CLI budget is set to $14 of reported usage. Plan allowances and billing depend on your account. Results vary.

The command starts a private local hub and gives the agent access to DeepBuild’s catalog, presentation, inspection and status tools. It exports the first document’s latest revision, verifies the web receipt and prints a new folder under `demo/dist/app-*`. Pass that folder to `node demo/play.mjs` to open it. Each run has its own prompt, document, tool summary, hashes and web files. The checked-in example stays intact.

When a Z hinge starts closed at a half turn, the outside of an unrotated board reads upside down. For a slab with just one text inset on its underside and no children, the demo sets the slab’s public Y rotation to 180° for export. An explicit rotation overrides this convention. The receipt lists adjusted boards under `oriented`. The saved document keeps the author’s original values.

The example’s local export is under `demo/dist/web`. Move the web folder and `demo/dist/receipt.json` aside before re-exporting a changed document or player. Keep any generated apps you want to save.

## Check the saved example

With Google Chrome installed, run the browser check after the first export.

```sh
node scripts/throttle.mjs test --wait 58 -- node demo/check.mjs
```
