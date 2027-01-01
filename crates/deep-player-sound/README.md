# deep-player-sound

## What it is for

A web player's sound (#294; canvas primitives: Export: web player: compressed sound): the decode worker's own FLAC and Opus decoders and the media module's own mix, built to WebAssembly by `node scripts/player-sound-wasm.mjs` as `crates/deep-player/web/sound.wasm`, a file the export puts in the bundle of a piece with sound. The build also writes `built.json`, the digest of every file of ours it linked, which `node scripts/player-sound.mjs` compares with the checkout (#6620). The player's page runs one copy on its one thread to decode each sound file before `ready`, and its audio worklet runs another to mix, each in memory of its own.

## Where new code goes

- `src/lib.rs`: `held`, a sound file as the player holds it (deep-codecs' `sound::held`, its shape in the first 32 bytes); `Kernel`, the sources by the SHA-256 the document names them by, the mix read from the export's plan (deep-canvas-media's `plan`), the mix rendered a block at a time and the last 8 s of it kept by clock sample; and the WebAssembly calls.

## What it may import

`deep-canvas-media` and `deep-codecs` by crate name, and `serde_json`. Nothing else of DeepBuild's: it runs in a page and in a worklet, and reaches neither the canvas core nor the app.

## Deviations

- `src/lib.rs`: the WebAssembly calls hand memory across the C ABI with `unsafe`, as deep-synth-job's do; the code they call stays in the media module under the canvas lint and in deep-codecs.
