//! Issue #308: the input module, `input@1` (technical design: Control and input track; canvas
//! primitives: Control, Control: kinds as a registry, Input track, Tour). Controls and the input
//! track's handling: the drag grammar and the keys every pack inherits, seek versus edit, the
//! tour, the parameter tool, and `control@1` with its kit and its thirteen kinds. #539: picks
//! on rows and their roving focus (`rows`). #540: the point control (`point`). #542: the text
//! field (`text`) and the scroll control's steps (`scroll`). #903: the tour's pointer (`tour`).

#[cfg(test)]
use deep_fonts as _;
pub mod actions;
pub mod classes;
pub mod device;
pub mod keys;
pub mod kit;
pub mod local;
pub mod look;
pub mod module;
pub mod pads;
pub mod point;
pub mod rows;
pub mod scroll;
pub mod session;
pub mod text;
pub mod tour;
pub mod track;
pub mod ui;
