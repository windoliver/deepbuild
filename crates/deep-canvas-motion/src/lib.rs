//! Issue #391: the line's slice of the motion module and the frame clock's `valid_until` (canvas
//! primitives: One clock, pure evaluation; Frame clock and scheduler). Every frame is the document
//! evaluated at a flick: how the playhead got there never changes it.
//!
//! Issue #417 adds the look's time feel for a change of state, the input track, the transition
//! follow and a stage's glide, in `input`.
//!
//! The math is f64 through deep-canvas's ops module on pinned libm, as the canvas lint requires.

#[cfg(test)]
use deep_fonts as _;
mod anchored;
pub mod arrange;
pub mod array;
pub mod assembly;
pub mod asset_plays;
mod blend;
pub mod blend2;
mod canonical;
mod channel_values;
pub mod clock;
pub mod constraint;
mod cue;
pub mod cues;
pub mod curve;
pub mod doc;
pub mod emits;
pub mod eval;
pub mod follow;
pub mod held;
mod hover;
pub mod input;
pub mod insert;
mod kept;
pub mod kit;
mod lag;
pub mod lengths;
pub mod looks;
pub mod me;
pub mod modifier;
pub mod module;
pub mod morph;
pub mod motif;
pub mod motion_readings;
mod moving;
pub mod occurrence;
mod other_times;
mod pace;
mod param_at;
pub mod present;
pub mod program;
pub mod quat;
pub mod relations;
pub mod remap;
pub mod rows;
pub mod schedule;
pub mod score;
pub mod shots;
pub mod shutter;
pub mod spring;
pub mod states;
mod still;
pub mod tempo;
pub mod trail;
pub mod travel;
pub mod view;
pub mod wire;
