# 0042: A Spawn's grid lines, its ends, and a voice's air

Status: accepted (#293). The design states the fields and what they mean (canvas primitives: Logic: occurrences: offsets in a step; Spawn: tempo grid and air). This page holds what it leaves open, each decision beside the file and the symbol it governs.

## An offset in a step

- **A row's flick is added once, where the list is read.** `crates/deep-logic/src/world.rs`, `Record::occurrences`. A step's rows are kept as the program wrote them, `offset` beside `a` and `b`, and the list gives each row `t`, its step's time plus its offset. Every reader takes `t`, so none adds the offset itself.
- **The first late row traps, in the order the program wrote the kind's rows.** `world.rs`, `emitted`, `Unfit`. A kind's count is checked before its rows' offsets, and a later kind after both. The trap names the kind as `occurrence` and the row's offset as `row_offset`, since a trap's own `offset` is its place in the program's code.
- **A kind with `offset` can't declare a field named `offset`.** `crates/deep-logic/src/piece/emits.rs`, `emits_of`. The list holds a row's fields beside its own columns, and `offset` is one of them for such a kind.
- **`Emit` and `emits_of` moved for size.** `crates/deep-logic/src/piece/emits.rs`. `piece.rs` sat two lines under the 1,500-line ceiling. What their comments said is the design's (Logic: occurrences).
- **A Spawn folds its list in flick order.** `crates/deep-show/src/spawn.rs`, `Hub::voices`. Rows of one step can lie out of flick order, so the rows a Spawn keeps are sorted by flick, ties in the list's order, before the fold. The occurrence index a random draw hashes is a row's place in that order, which is its place in the list wherever the list is already in flick order.

## Lines

- **A line is computed from its number.** `crates/deep-canvas-media/src/grid.rs`, `Grid`. A line's length is held as a ratio of whole numbers, 60 s × the tempo's denominator × the beats a line holds over the tempo's numerator, and line n is the origin plus the floor of n times it. The first line at or after t is the ceiling of (t − origin) over that length; a row before the origin waits for line 0.
- **On the tempo map, a row past the map's last line starts no voice.** `crates/deep-show/src/spawn/quantize.rs`, `Lines::first_at_or_after`. The map ends where its last segment does and nothing extends it. A fade that would run past the map's end has no length, so its voice ends on the line.
- **`origin` and `beats_per_bar` are refused with `tempo: tempo_map`.** `quantize.rs`, `lines`. The map has its own start and meters, and a field that would be ignored is refused instead.
- **Under a time remap the line is taken after the remap.** `spawn.rs`, `Hub::voices`. A row's parent flick waits for the first line at or after it.

- **The count of grid lines is taken where a line is computed.** `crates/deep-show/src/spawn.rs`, `Hub::planned`; `crates/deep-show/src/spawn/twins.rs`, `Planning::report`. `media_mix` answers `spawns.<ID>.grid_lines`, one for each row a quantized Spawn waits a line for, whether or not its voice then starts. The perf lane's task `spawn-quantized` reports the same count as its work, so a change that computes lines while blocks render reports other work than the merge base.

## Ends

- **Every Spawn is folded in one pass.** `crates/deep-canvas-media/src/spawn.rs`, `plan_all`, `Fold`. Rows are taken in order of the flick their voice would start at, then their own flick, their place in their list and their Spawn's ID, each through its own Spawn's cooldown, pick and steal as before. A Spawn that names none in `ends` plans as it did.
- **A contested line is settled before the fold.** `spawn.rs`, `plan_all`. Two rows contest a line when they wait for the same flick and their Spawns end one another, or are one Spawn that ends itself. Rows are read latest first, and a row loses when a later row that still starts contests it; a row that loses never reaches its Spawn's cooldown. So with three Spawns where only the middle one contests the other two, the last and the first both start.
- **A voice ends once.** `spawn.rs`, `plan_all`. A voice already fading from an earlier line keeps that fade, and a voice the new voice stole at that line is cut there by the steal, since `max_voices` is a cap.
- **The fade starts on the line's sample.** `crates/deep-show/src/spawn.rs`, `Hub::voices`. The ending voice's strip runs to the first sample at or after the line plus the fade, with an equal-power fade out of that length, so its gain is whole on the line's sample.
- **`same_position` reads the ended voice that started last.** `spawn.rs`, `plan_all`, `Fold::start`. The position is that voice's own entry plus the time it has played, in playing time, wrapped by the new voice's template. With no voice to end, the new voice enters at its start. A strip that enters inside its source fades in over 5 ms, as any strip does (Strip and track).

## Air

- **The filter runs on the voice before its gain and pan.** `crates/deep-canvas-media/src/mix/aired.rs`, `Player::air_pass`. A stereo source is summed to mono first, as for any emitter. The filter is the eq's low-pass at Q 1/√2, so the cutoff is its −3 dB point.
- **A block ramps the filter's coefficients, not its cutoff.** `aired.rs`, `air_pass`; `crates/deep-canvas-media/src/air.rs`, `between`. The cutoff is read at the block's first sample and at the next block's, and the five coefficients move in a line between the two. A voice that keeps its distance runs one fixed filter.
- **The send is the voice as mixed.** `aired.rs`, `Player::aired`. It taps after the voice's gain and pan, and its level moves in a line in amplitude between the block's two readings.
- **A send into a bus with another latency is rendered again.** `aired.rs`, `aired`. A strip is rendered as late as its bus's inputs arrive. Where the send's bus takes its strips at another delay, the voice is rendered a second time at that delay with a filter state of its own, so the send arrives with the bus's other inputs. A synth voice is rendered once, so its send takes the first pass's samples.
- **The filter's state is kept only while its voice sounds.** `aired.rs`, `air_pass`, `air_sounding`; `crates/deep-canvas-media/src/mix.rs`, `Own`. It is cleared on the block a voice starts in and on the block it ends in, and the mix's own checkpoint holds the states that aren't clear, by strip.
- **Within `air`, `lowpass` left out takes its defaults and `send` left out is none.** `crates/deep-show/src/spawn/quantize.rs`, `air`. A send has no default bus.
- **A scene item's position may be keys.** `crates/deep-show/src/mixdown.rs`, `emitter`. `{keys: [{t, value: [x, y, z], interp}]}`, each axis read as `yaw`'s keys are: linear to the next or held, and held before the first and after the last. A voice a Spawn starts at `a` or `b` follows the keys of the item that shows that body (`crates/deep-show/src/spawn.rs`, `Hub::planned`); its distance for `furthest` is read at its start. A voice at its occurrence's `point` stays there.
- **The two wrong programs that act at a seek are built by the call, not the mixer.** `crates/deep-show/src/mixdown.rs`, `Hub::mix_call`; `crates/deep-show/src/spawn/twins.rs`. `spawn_offsets_from_live_clock` moves the rows and `seek_restores_only_new_voice` silences the ending strips, each in a mix made again at the seek, so the mixer holds neither.
- **A net match's live voices take no send.** `crates/deep-show/src/voiced.rs`, `Media::planned`. That mix is #553's bare master, which holds none of the document's buses, so the send's bus isn't in it.

## Ends in a net match

- **A live voice follows the plan each time a row arrives.** `crates/deep-show/src/voiced.rs`, `Media::ran`. A match's voices start live, from rows as its steps make them (#553), so the fold is run again over the rows so far. A voice already playing whose plan now ends it takes the plan's end and fade, measured from where it really started; one whose plan no longer ends it takes its whole span back.
- **A rollback plans again once.** `voiced.rs`, `Media::back`, `Media::ran`. Where any voice was ended, the first step run after a rollback plans again whether or not it made a row, so a track change the corrected run doesn't make leaves the first track playing.
- **A voice that lost a contested line is dropped as a rolled-back one is.** `voiced.rs`, `Media::ran`, `Media::settle`. A live voice whose row is still in the list but which the plan no longer starts is dropped if it hasn't sounded, and faded over 5 ms if it has. A planned voice with no live one whose start is still ahead is started, so a voice that wins its line back sounds.
