//! The web player (issue #172; canvas primitives: Export: web player): the canvas core built for
//! wasm32 on one thread. It seals the canvas modules it carries, loads a bundle's document, plays
//! it on its recorded input track as the app does, and answers `probe()`.

#[cfg(feature = "full")]
pub mod net;
pub mod pads;
pub mod play;
pub mod seal;

#[cfg(any(target_arch = "wasm32", test, feature = "full"))]
#[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
mod draw;
#[cfg(target_arch = "wasm32")]
mod gpu;
#[cfg(target_arch = "wasm32")]
mod page;
#[cfg(all(feature = "game2d", any(target_arch = "wasm32", test)))]
#[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
mod shell;
#[cfg(all(feature = "full", not(target_arch = "wasm32")))]
pub mod still;
#[cfg(feature = "full")]
mod worn;
