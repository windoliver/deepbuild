//! The GPU layer (issue #377): see the crate manifest.

pub mod alloc;
pub mod blake3;
pub mod cache;
pub mod compile;
pub mod counted;
pub mod degradations;
pub mod device;
pub mod encode;
pub mod footprint;
pub mod frame_budget;
pub mod frame_checks;
pub mod guard;
pub mod layout;
pub mod memory;
pub mod meter;
pub mod nv12;
pub mod over_class;
pub mod pixel_hash;
pub mod render;
pub mod ring;
pub mod seam;
pub mod spans;
pub mod structural;
pub mod surface;
pub mod upload;
pub mod view;
