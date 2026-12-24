# 0153: a view's GPU memory count leaves its pipelines out

Decision in `crates/deep-gpu-layer/src/liveview.rs` and `live.rs`, from #6323.

- **A view whose memory is reported makes its first scene's pipelines before it measures.** The count is the growth of the device's allocated size while the view opens. Metal packs compiled shaders into shared blocks, and the packing depends on which thread finishes first, so the same view grew by up to 2.7 MB more or less from one start to the next. The view now prepares its first scene twice. The first time makes the pipelines, and what it built is dropped. The second time finds every pipeline made, so only buffers and textures grow.
- **The design's count never listed pipelines.** It lists targets, storage buffers and textures. The device keeps a pipeline for its own life, so a view that closes gives none of that memory back, and a count that held it was above what closing the view frees.
- **A pipeline is not counted at a size of its own.** Metal reports one, but two pipelines with the same code share it, so the sizes add up to more than the device holds.
- **Only a run that reports memory prepares twice.** Budgets, envelopes and canonical pictures read no count, so they open a view as before.
