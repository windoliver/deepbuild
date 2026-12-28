//! The effects module's render side (issue #380): see the crate manifest.

pub mod blur;
pub mod chrome;
pub mod closed;
pub mod cloud;
pub mod compile;
pub mod docops;
pub mod drawn;
pub mod emission;
pub mod frame;
pub mod glow;
mod handoff;
pub mod lamps;
pub mod light_fn;
pub mod look_ops;
pub mod mips;
pub mod particles;
pub mod planted;
pub mod reference;
pub mod runner;
pub mod samples;
pub mod scene;
mod slot;
pub mod strokes;
mod uniformity;
mod uniforms;
pub mod velocity;
pub use deep_gpu::structural;
