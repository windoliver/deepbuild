//! The playable page (#169; canvas primitives: Export: playable page): a live piece's discrete
//! states and the edges between them, listed here, rendered by deep-show through the export,
//! and written as a folder a browser plays with no network and no code from the document.

pub mod list;
pub mod share;
pub mod write;

pub use deep_canvas_motion::present::class_of;
