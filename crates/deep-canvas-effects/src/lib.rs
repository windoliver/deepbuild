//! The effects canvas module (issue #380; canvas primitives: GPU operators, as data): see the
//! crate manifest.
//!
//! An operator is read from its JSON ([`graph`]), checked against the core's op table
//! ([`table`], [`check`]) and, once it passes, written as WGSL by the core ([`emit`]); the same
//! graph runs on the CPU in f64 ([`interp`]). The shipped library ([`shipped`]) is built from the
//! same steps, fx@1's named operators ([`fx`]) are a pack's, and [`module`] registers it through
//! the registry and seal.

#[cfg(test)]
use deep_fonts as _;
pub mod audit;
pub mod check;
pub mod chrome_fx;
pub mod dirt;
pub mod effect;
pub mod emit;
pub mod fusion;
pub mod fx;
pub mod graph;
pub mod interp;
pub mod light_function;
pub mod lit;
pub mod look_finish;
pub mod module;
pub mod paint;
pub mod particles;
pub mod shipped;
pub mod source;
pub mod surface;
pub mod table;
pub mod transition;
pub mod values;
