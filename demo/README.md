# Every Joule

> Make a fun interactive 3D pop-up book about energy for kids. Let me guess where the energy goes, drop a book and play with the energy jars.

[Download the complete demo](https://github.com/windoliver/deepbuild/blob/0f6bf4e81d3ffcf3184f91532c5518e45cdb2983/docs/evidence/687/Every-Joule-Classroom.zip?raw=true) · [Watch the 60 fps tour](https://github.com/windoliver/deepbuild/blob/ee11a3ec53dc7f7bd73b3959a0577dcde9efdb46/docs/evidence/687/Energy-Book-Motion.mp4?raw=true) · [Watch live playback](https://github.com/windoliver/deepbuild/blob/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/Every-Joule-Play.mp4?raw=true)

[![An open pop-up book with a bicycle, a mug and eight glass energy jars. Play the 28-second tour.](https://raw.githubusercontent.com/windoliver/deepbuild/195190e057dc668b1f7b471bed9d1becf4c2510a/docs/evidence/687/current-live.png)](https://github.com/windoliver/deepbuild/blob/ee11a3ec53dc7f7bd73b3959a0577dcde9efdb46/docs/evidence/687/Energy-Book-Motion.mp4?raw=true)

## From the prompt to the app

The two sentences in [prompt.txt](prompt.txt) were the entire reader request. In [one session](every-joule/session.json), Codex chose a pop-up book from DeepBuild’s gallery, edited the lesson and inspected five previews. The [saved document](every-joule/piece.json) is the original output. It uses DeepBuild’s built-in items, controls, shots and materials.

Unzip the download. With Node 24.22 or newer, run this command from the folder containing `demo` and open the printed address in Chrome with WebGPU enabled.

```sh
node demo/play.mjs demo/every-joule
```

Press **Play** for the tour. Choose **Explore**, make a prediction, then drag **Drop the book**. Watch the gravitational store empty as motion and heat take over. Tap the objects to explore their stores. Choose **Answer** to compare your prediction with the explanation. Control-C stops the server.

The ZIP includes two silent videos of the same saved document. `demo/Every-Joule-Play.mp4` shows one press of Play in Chrome at the original timing. `demo/Energy-Book-Motion.mp4` is a 28-second offline render from the preceding player. The [video check](https://github.com/windoliver/deepbuild/blob/bdc02bdefac792acdccd41289e9cd527989c0486/docs/evidence/687/pages-tour.json?raw=true) found 1,680 frames at 60 Hz and 538 distinct changes during camera moves. [Live performance](https://github.com/windoliver/deepbuild/issues/5739) is measured separately.

## Two more ways to play

| In the download | How to launch | What to try |
| --- | --- | --- |
| [Illustrated edition](book/piece.json) | Open `demo/Play.command` on a Mac or run `node demo/play.mjs`. | Tap all eight jar rims with a mouse or touchscreen. The original Codex version can miss those taps. |
| [Recorded physics lesson](../packs/examples/lessons/energy-stores) | Run `node demo/play.mjs demo/dist/energy-stores`. | Follow the [15 recorded inputs](../packs/examples/lessons/energy-stores/track.json) in the [#687 lesson](https://github.com/windoliver/deepbuild/issues/687). A 0.8 kg book falls 1.5 m, transferring 11.77 J. [See the lesson frames](https://github.com/windoliver/deepbuild/blob/2cea03c6c08ee583455ba8c518a91377d47bc4c3/docs/evidence/687/lesson-reading.png?raw=true). |

Both illustrated versions use a 1 kg book with 14.7 J. Switching on the bicycle adds 6 J of motion. Switching on the mug adds 120 J of heat. If tapping the book left it on the page, tap it again before dragging the slider back.

The source checkout includes the prompt and editable documents. The [ZIP](https://github.com/windoliver/deepbuild/blob/0f6bf4e81d3ffcf3184f91532c5518e45cdb2983/docs/evidence/687/Every-Joule-Classroom.zip?raw=true) adds the MP4s and prebuilt players, including the recorded physics lesson. For the [earlier from-scratch example](piece.json), run `node demo/play.mjs demo` in a built checkout.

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

The scenario enables DeepBuild’s tools explicitly. The agent names `piece.json` in `deep_show`’s `file`, and the hub reads the complete current file from the session’s folder. The run’s `lessonTools` field lists the tools the run allowed, and each call’s outcome or refusal code with the sizes of its input and reply. A call without a reply stays `unanswered`. Verify the actual results in the hub record. Keep the raw session and OAuth credential private.

## Verify locally

With Chrome installed, run the browser checks after the first export.

```sh
node scripts/throttle.mjs test --wait 58 -- node demo/check-book.mjs
node scripts/throttle.mjs test --wait 58 -- node demo/check.mjs
```

To check the jar rims with mouse and touch, keep the gallery app running and pass the address printed by `node demo/play.mjs` to `node scripts/throttle.mjs test --wait 58 -- node demo/check-jars.mjs <address>`.

The book check currently stops at the first chapter change in the rebuilt Codex app. Playwright’s `selectOption` dispatches a synthetic change and the menu accepts trusted input. In Chrome, focus **Chapter**, press **Home**, then **Arrow Down** to open **Explore**.

Move the old web folder and its sibling receipt aside before re-exporting a changed document or player. Keep any generated apps you want to save.
