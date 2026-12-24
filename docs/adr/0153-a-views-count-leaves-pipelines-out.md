# 0153: a view's GPU memory count leaves its pipelines out and follows the size it draws at

Decision in `crates/deep-gpu-layer/src/liveview.rs` and `live.rs`, from #6323.

- **The count measures a copy of the view's renderer, made when the memory is reported.** The count was the growth of the device's allocated size while the view opened, which held two things it shouldn't. Metal packs compiled shaders into shared blocks, and the packing depends on which thread finishes first, so the same view grew by up to 2.7 MB more or less from one start to the next. And a view opens at full size, so one that then draws below full scale kept counting full-size targets it had let go of: 916 MB where the device held 483 MB. By the time of a report the view has made every pipeline and holds its targets at the size it draws, so a copy that prepares the same scene grows only by its buffers and textures, at that size. The copy is dropped at once.
- **It measures again when the size of the view's targets or of its shadow maps changes**, as when a rung lowers its scale, and at no other time.
- **The design's count never listed pipelines.** It lists targets, storage buffers and textures. The device keeps a pipeline for its own life, so a view that closes gives none of that memory back, and a count that held it was above what closing the view frees.
- **A pipeline is not counted at a size of its own.** Metal reports one, but two pipelines with the same code share it, so the sizes add up to more than the device holds.
- **Only a run that reports memory makes the copy.** Every view opens and draws as it did before.
