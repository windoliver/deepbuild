# 0036: Sound in the web player

Status: accepted (#294). The design states the rules these serve under Export: web player: compressed sound, Decode worker and Determinism; the suite's surface is in `tests/acceptance/294/README.md`. The decisions below are the ones written nowhere else.

## The Opus decoder

- **Opus decodes through `opuscule`, where #503 took `opus-rs`.** `crates/deep-codecs/src/audio.rs`, `opus`. `opus-rs` holds code written for one processor: fused multiply-adds and its own sums on arm64, other ones on x86, plain loops on wasm32. So the decode worker on arm64 and a wasm32 build gave different samples for one file: on three 4 s fixtures at 128, 32 and 16 kbit/s, 158,471 of 385,920, 232,436 of 385,920 and 81,685 of 192,960 samples differed, by −138.5 dBFS at most. `opuscule` is a port of the reference decoder's float form with no such code, built without std so its math is libm's, and the two builds agreed on every sample of all three. Against the reference decode of the 128 kbit/s fixture it sits at −105.6 dBFS, where `opus-rs` sat at −136.5 and #503's bound is −90.
- **Carrying `opus-rs` with its own kernels switched off was the other way, and it is past the carried-patch budgets.** About 250 conditions in 10 files would change, where a file may gain 40 lines (`vendor/README.md`).
- **The planted other build rounds each Opus sample to 16 bits.** `crates/deep-codecs/src/lib.rs`, `decode`, `opus_other_arithmetic`; `crates/deep-show/src/export/web_sound.rs`, `COARSE_HELD`. One crate can't be linked in two builds, so the wrong program keeps the decoder and gives what the reference's integer output gives, which differs from the float within the first packet.

## One decode at export

- **The worker's `decode` with `held: true` is the export's one decode.** `crates/deep-codecs/src/sound.rs`, `held` and `job`. It decodes the file whole and answers what the player will hold of it, writing nothing: the codec, the shape, the frames, the bytes held and a FLAC file's loop points. The player's module calls the same `held`, so the receipt's `decoded_bytes` is the player's memory by construction.
- **Only four forms are held.** WAV and AIFF PCM as their own bytes, FLAC as integers at its depth, packed to whole bytes, and Opus in Ogg or WebM as 4-byte floats. Any other sound is `sound_format`, naming its codec; a file that is no sound, such as a video, is refused as a strip was before.
- **A FLAC stream that ends before the frames its header counts is refused.** `crates/deep-codecs/src/flac.rs`, `whole`. Cut at a frame's edge it used to decode as a shorter file.
- **The mix is planned over silent sources.** `web_sound.rs`, `Sound::silent` and `web_mix`. The app's own `mix_of` resolves the piece on its recorded track; it needs each source's length and loop, never its samples, so the export gives it sources of that shape and puts back what the session held. A strip that aligns to an onset reads samples, so a piece with one is decoded again for the plan.
- **The plan carries f64 as bits.** `crates/deep-canvas-media/src/plan.rs`, `bits`. A gain of −∞ dB has no JSON number, and a number read back by another parser may differ in its last bit.
- **A placed sound is carried as its keys, not as a table of places (#928).** `crates/deep-canvas-media/src/place_keys.rs`, `plan/placed.rs`. The mix reads a place at each block's edge less its bus's latency, and doppler one block earlier, so a table would need a row for each of those times and bus, about 36 kB a second a voice. The app makes every place from an item's keys, so the plan carries those and the player runs the same function. An Emitter and a spawned voice of one ID leave no place under it, so the export refuses that strip rather than play one on the other's path.
- **The spawned voices' rows are named by the plan.** `web_sound.rs`, `web_mix`. A voice is a strip like any other in the mix; the plan's `voices` says which strips they are and the occurrence each plays, so `probe()` answers them as `media_mix` does.

## One module, two copies

- **The decoders and the mix are a module apart from the player's sets.** `crates/deep-player-sound`; `scripts/player-sound-wasm.mjs` writes `crates/deep-player/web/sound.wasm`. Each set's compressed size is a ceiling that only moves down (0006), so the bytes go where only a piece with sound pays for them, and the three sets are as they were.
- **The lint lane compares the module with the crates it links, and builds nothing (#6620).** `scripts/built-record.mjs`, shared with the train job's tool (0104); `scripts/player-sound-wasm.mjs` writes `crates/deep-player-sound/built.json`, and `scripts/player-sound.mjs` reads it against the checkout. Without it the module stayed on the shaper from before #4398 for a month, so a web export mixed a shaper the app no longer had.
- **The page's copy decodes and the worklet's copy mixes.** `crates/deep-player/web/element.js`, `#openSound`, `#heldSound`, `#decodeSounds`; `worklet.js`. A decoded file leaves the page's copy as one block, its shape in its first 32 bytes, and is handed to the worklet, not copied, so the page keeps none of it.
- **The worklet's script is fetched and hashed like any file, then added by its path.** `#openSound`. A browser gives a worklet module no integrity attribute, and the page's policy allows scripts only from the bundle's own host.

## The clock and the count

- **A play names the clock sample and the sound's own time it starts at.** `#hear`; `worklet.js`, `process`. The worklet mixes the sample due at each block's time, so a message that comes late skips ahead and never shifts the sound.
- **An underrun is a block asked for while the piece plays and the worklet lacks its plan.** `worklet.js`, `process`. With every file decoded before `ready` it can't happen; the planted players that decode at the first play or mix in the frame loop count one for each such block.
- **The worklet keeps the last 8 s it mixed, by clock sample.** `crates/deep-player-sound/src/lib.rs`, `KEPT_SECONDS`. `probe()` reads a span of it; a seek elsewhere starts it again, and a pause doesn't.
