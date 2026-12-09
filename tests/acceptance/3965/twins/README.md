# Planted wrong programs for #3965 (criterion 4)

Criterion 4 names two wrong evaluators. Each twin is a full copy of
`crates/deep-canvas-motion/src/doc/channel_of/layer_of.rs` as this change writes it, with one planted fault,
laid over the change. `../twins.json` names each under the criterion whose tests it must fail.

| Criterion | Twin | The planted fault | Fails |
|---|---|---|---|
| `#3965.df75e4f9` (criterion 2) | `muted-epsilon` | A muted layer is evaluated at influence 1e-9 instead of being left out | `mute-solo` › removing the muted third layer gives byte-identical bone transforms |
| `#3965.218aa7e5` (criterion 1) | `mask-skipped` | The layer's mask is read but never applied, so the wave's leg keys reach the leg bones | `seek-play` › both tests (the legs leave the walk; the stack leaves the reference) |
| `#3965.82e756cc` (criterion 4) | `muted-epsilon` | as above | `planted` › a muted replace layer … changes no bone byte |
| `#3965.82e756cc` (criterion 4) | `mask-skipped` | as above | `planted` › an additive layer masked to spine/arms … leaves the leg bones … byte for byte |
