# Make an interactive book in DeepBuild

> Make a fun interactive 3D pop-up book about energy for kids. Let me guess where the energy goes, drop a book and play with the energy jars.

The [example request](prompt.txt) is all the reader has to write. The authoring agent gets the gallery, editable examples, guides and previews from DeepBuild. It can start with a whole scene, change individual items and inspect a frame without writing a renderer.

## Play the Codex result

[Watch real-time playback](https://github.com/windoliver/deepbuild/blob/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/Every-Joule-Play.mp4?raw=true) or [view twelve frames](https://github.com/windoliver/deepbuild/blob/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/recorded-play.png?raw=true). Chrome recorded one press of Play on the rebuilt WebGPU canvas. This silent MP4 keeps the original timing of the canvas stream.

[Download the Codex app](https://github.com/windoliver/deepbuild/blob/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/Energy-Book-Shared.zip?raw=true), [watch the 28-second offline tour](https://github.com/windoliver/deepbuild/blob/ee11a3ec53dc7f7bd73b3959a0577dcde9efdb46/docs/evidence/687/Energy-Book-Motion.mp4?raw=true) or [review the frames](https://github.com/windoliver/deepbuild/blob/bdc02bdefac792acdccd41289e9cd527989c0486/docs/evidence/687/pages-tour.png?raw=true). The silent MP4 from the preceding player shows the 28-second app tour captured one frame at a time at 60 fps. The [decoded video check](https://github.com/windoliver/deepbuild/blob/bdc02bdefac792acdccd41289e9cd527989c0486/docs/evidence/687/pages-tour.json?raw=true) found consecutive timestamps for all 1,680 frames and a new picture in each of 538 comparisons during camera moves. The preceding live player delivered 17.82 changed pictures per second across five camera moves in [headless Chrome](https://github.com/windoliver/deepbuild/blob/299aa58da52998052395ee82bed95561faf5ce94/docs/evidence/687/outlines-live.json?raw=true). Unzip the app and open its `demo/Play.command` on a Mac with Node 24.22 or newer. On other platforms, run `node demo/play.mjs` in the extracted folder and open the printed address in Chrome with WebGPU.

In one live session, Codex 0.160.0 chose the illustrated gallery book, revised the introduction, prediction and explanation, and viewed five previews. This download contains the exact saved document re-exported with the rebuilt 3D player and chapters in timeline order. The [session summary and browser readings](https://github.com/windoliver/deepbuild/blob/2978211fb1fedd9f835d2e8c88ae8e050a3b20a8/docs/evidence/687/codex-session.json?raw=true) include the document hash, tool calls, 51 slider positions and nine tap targets.

## Play the illustrated edition

[Download the illustrated edition](https://github.com/windoliver/deepbuild/blob/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/Every-Joule-Live.zip?raw=true). The shallower shelf exposes the lower jar rims. Mouse and touch both reach all eight jars at either slider limit. The Codex download preserves the earlier controls, which miss jar taps.

Open `demo/Play.command` on a Mac or run this from the project root with Node 24.22 or newer.

```sh
node demo/play.mjs
```

Open the local address in Chrome with WebGPU enabled. Press **Play** for the tour or choose **Explore** from the chapter menu. Make a prediction and drag **Drop the book**. Tap the objects to explore their stores. Choose **Answer** to compare your prediction with the explanation.

Tapping the book holds it in the fallen position. To rewind, tap the fallen book again and move **Drop the book** to the left. The slider alone cannot release the switch.

The book uses the illustrated *Every Joule* artwork from the earlier film. The camera moves, text, materials, jars and interactions are native DeepBuild document items. A 1 kg book raised 1.5 m stores 14.7 J in this model. With the other objects off, the three readings follow the falling book. Switching on the bicycle adds 6 J of motion. Switching on the mug adds 120 J of heat.

The [physics acceptance lesson](../packs/examples/lessons/energy-stores) measures a separate 0.8 kg drop. [Watch the earlier 50.7-second lesson](https://github.com/windoliver/deepbuild/blob/76f6555dc359460f222e41a4d803df8d6943cddc/docs/evidence/687/Every-Joule-Pop-Up.mp4?raw=true), [see the latest captions and close-ups](https://github.com/windoliver/deepbuild/blob/2cea03c6c08ee583455ba8c518a91377d47bc4c3/docs/evidence/687/lesson-reading.png?raw=true) or [inspect the recording](https://github.com/windoliver/deepbuild/blob/76f6555dc359460f222e41a4d803df8d6943cddc/docs/evidence/687/unfolding-checks.json?raw=true). The shelf turns with the right page as the book opens. The edit holds stills between native 60 fps motion clips so the captions stay on screen for reading.

For the [previous from-scratch document](piece.json), run `node demo/play.mjs demo`. Playback of a built web export is local. Control-C stops the server.

## Start a new app

Set up the [checkout](../README.md#run-the-checkout) with the pinned Rust toolchain. For a fresh clone, fetch the player objects before building.

```sh
git fetch origin refs/player/figure refs/player/game2d refs/player/full
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked --bin deep-hook --bin deep-show --bin deep-evidence --bin deep-js-list
```

### With Codex

Sign in to Codex with ChatGPT. This command runs the version used for the illustrated demo without replacing a global Codex installation.

```sh
scripts/lease npm exec --package=@openai/codex@0.160.0 -- node demo/create.mjs --codex "$(cat demo/prompt.txt)"
```

If your installed Codex is [covered by the adapter](../adapters/codex.facts.json), you can run `scripts/lease node demo/create.mjs --codex "Make an interactive pop-up book about energy for kids."` directly. The launcher checks the version before using your plan. It runs a read-only, ephemeral session with a 15-minute limit and records token usage. The DeepBuild hooks apply only to that invocation.

### With Claude Code

```sh
scripts/lease node demo/create.mjs "$(cat demo/prompt.txt)"
```

Run `claude auth status` in the same terminal first. If signed out, use `claude auth login`. The authoring command starts the installed CLI with your existing account and gives DeepBuild a private hub. This follows the local account model in [Orca](https://github.com/stablyai/orca/blob/main/docs/site/content/docs/agents/claude-code.mdx) and [T3 Code](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-claude.md). Keep `HOME` unchanged. For a separate Claude profile, set `CLAUDE_CONFIG_DIR` for both login and authoring. Check [credential precedence](https://code.claude.com/docs/en/authentication#authentication-precedence) if an exported key or token overrides your account. The CLI usage estimate limit is $9. Actual billing depends on the account.

The [scripted lesson check for #687](../tests/acceptance/687/README.md#run-them) runs in a clean home with `DEEP_HARNESS_LIVE=1` and a separate `CLAUDE_CODE_OAUTH_TOKEN`. Use [Claude’s setup-token command](https://code.claude.com/docs/en/authentication#generate-a-long-lived-token) for that test only. Complete the browser handoff while the requesting process is still open. If Claude displays a confirmation code, enter it only at its local prompt. Keep credentials out of chat, shell history and evidence. The [live test results](../docs/evidence/687/claude-session.json) cover the shipped lesson and the never-presented control.

### Open the result

Replace the last argument of either command with your own request. Both launchers give the agent the same gallery, guides, document editor, previews and query tools through a private DeepBuild hub. The illustrated example starts with existing artwork. The earlier three-jar example was built from scratch.

Each successful run saves its own prompt, document, session summary, web files and verified receipt under `demo/dist/app-*`. Pass the printed folder to `node demo/play.mjs` to open it. The host keeps the last revision of the first presented document. Separate documents made to test an interaction stay separate.

## How an agent opens an example

1. Call `deep_kinds` with `{"op":"gallery"}`. Pick an example that fits the brief. For the book, call the same tool with `{"op":"read","guide":"lesson"}`.
2. Call `deep_show` with `doc` set to null and `document` set to the JSON text `{"example":"<hash>"}` using the returned hash. DeepBuild checks the stored bytes, resolves the installed look and presents a regular editable copy. The same shortcut works for other gallery documents.
3. Keep the doc ID and use ordinary patches. A new document returns `presented`. An edit returns `applied` and a new revision number. Preview it with `doc`, `rev`, `t` and `include: ["pixels"]`, leaving out the document and patch. Ask for pixels at `2.38s`, `12.2s` and `22.5s` to inspect the open book, fall and answer. A large example can also be read in pages with `deep_kinds` using the next byte offset it returns.

When a single printed underside belongs to an unrotated slab on a closed Z hinge, the demo turns the slab around Y for export. Explicit rotations take precedence. The export receipt lists these adjustments under `oriented`.

## Verify the scripted lesson

The separate `energy-lesson` scenario starts from the 0.8 kg acceptance document. It tests presentation and checks on a recorded revision. The prompt-to-app example above starts with a reader’s request.

Build the helpers listed above before starting a paid session. Without `deep-evidence`, the hub can accept a presentation and claim but refuse to start the checks. The hub uses the newest local `deep-show` build. For large lessons, build the optimized core last so the presentation can finish within the Claude MCP call deadline.

```sh
scripts/lease cargo build --release --locked --bin deep-show --no-default-features --features full
```

The scenario enables DeepBuild’s tools explicitly. When the agent submits `@piece.json` as the document to `deep_show`, a session hook sends the complete current file. The run’s `lessonTools` field lists enabled tools, calls, reply outcomes and sizes. A call without a reply stays `unanswered`. Verify the actual results in the hub record. Keep the raw session and OAuth credential private.

## Verify locally

With Chrome installed, run the browser checks after the first export.

```sh
node scripts/throttle.mjs test --wait 58 -- node demo/check-book.mjs
node scripts/throttle.mjs test --wait 58 -- node demo/check.mjs
```

To check the jar rims with mouse and touch, keep the gallery app running and pass the address printed by `node demo/play.mjs` to `node scripts/throttle.mjs test --wait 58 -- node demo/check-jars.mjs <address>`.

The book check currently stops at the first chapter change in the rebuilt Codex app. Playwright’s `selectOption` dispatches a synthetic change and the menu accepts trusted input. In Chrome, focus **Chapter**, press **Home**, then **Arrow Down** to open **Explore**.

Move the old web folder and its sibling receipt aside before re-exporting a changed document or player. Keep any generated apps you want to save.
