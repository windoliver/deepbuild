//! Issue #391: R1's 2D marks on the CPU, for the line (canvas primitives: Marks, data and
//! diagrams). A frame's draw list per writer layer, path tessellation by content key and zoom
//! bucket, and the content keys of shaped text and writer layers. GPUI draws the list in
//! deep-marks-render; nothing here touches the GPU.
//!
//! Issue #392: bound values with their as-of time, stale once older than `stale_after`; status
//! marks only through status bindings; and look@1 with the clean pipeline look and the status
//! guard ([`look`]).
//!
//! Issue #373: R2's 2D marks: every mark type in a mark set, stars, arcs, frames and groups,
//! gradients on fills and strokes ([`paint`]), soft masks and each item's adjust, with the module's
//! own check ([`check`]).

#[cfg(test)]
use deep_fonts as _;
pub mod animated;
pub mod animator;
pub mod annotate;
pub mod arrays;
pub mod atlas;
pub mod atlas_index;
pub mod axes3d;
mod board;
pub mod boil;
pub mod build;
pub mod check;
pub mod code;
pub mod color_transform;
pub mod copy;
pub mod data;
pub mod diff;
pub mod dirty;
pub mod drawn;
pub mod ends;
pub mod entries;
pub mod fields;
pub mod find;
pub mod finish;
pub mod follow;
pub mod function;
pub mod functions;
pub mod fx;
pub mod in_place;
// Issue #269: a 2D image drawn from a logic grid.
pub mod grid_image;
mod grid_rules;
pub mod hand;
pub mod implicit;
mod inert;
pub mod key;
pub mod layout;
pub mod light;
pub mod lines;
pub mod look;
pub mod modules;
pub mod nine_patch;
pub mod noise_fill;
pub mod outline;
pub mod outline_sources;
pub mod paint;
pub mod path;
pub mod pathops;
pub mod pixel;
mod place;
mod placed_items;
pub mod places;
pub mod plural;
pub mod print;
pub mod relations;
pub mod runs;
pub mod scene;
// Issue #1498: where a text's graphemes are drawn, for a text selection.
pub mod select;
pub mod shadow;
pub mod sources;
pub mod story;
pub mod terrain;
pub mod ticks;
pub mod trim_twin;
pub mod turn;
pub mod vector_field;
pub mod warp;
