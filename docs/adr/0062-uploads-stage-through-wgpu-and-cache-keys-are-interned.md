# 0062: uploads stage through wgpu, and cache keys are interned

Decisions in `crates/deep-gpu/src/upload.rs` and `crates/deep-gpu/src/cache.rs`, from #4427.

- **`Uploads::flush` writes through `Queue::write_buffer_with`, not a persistent `wgpu::util::StagingBelt`.** `upload.rs`, `flush`. Each write copies its bytes once, straight into wgpu's staging memory, and zero-fills the padded tail in place, so it makes no heap allocation and no second copy. A belt needs a device and a command encoder at `flush`, and `flush` has only the counted queue. It would also have to submit a command buffer of its own, and it would keep up to the per-frame budget times the frames in flight of staging memory allocated even when nothing uploads, which is 192 MB at the worker's 64 MB budget.
- **A newer upload cuts what it covers out of the pending uploads to the same buffer.** `upload.rs`, `queue_range`. Superseded bytes are never written, and the parts of an older upload that the new one doesn't cover still go up.
- **A content key is interned once, as a number, when its result is made.** `cache.rs`, `read`. The per-revision index holds those numbers, so `retire` visits only the revision's own entries and clones no string. Retired results come back sorted by key, as the old ordered scan returned them, because the release fences in `deep-gpu-layer`'s `live.rs` follow that order.
