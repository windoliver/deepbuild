//! The scene3d canvas module's R2 subset (issue #378): see the crate manifest.

#[cfg(test)]
use deep_fonts as _;
pub mod arrays;
pub mod atmosphere;
pub mod attrs;
pub mod bake;
pub mod bars;
pub mod bevel;
pub mod bind;
pub mod build;
pub mod builders;
pub mod building;
pub mod chunks;
pub mod cloud;
pub mod clusters;
pub mod contributed;
pub mod cover;
pub mod curve;
pub mod cut;
pub mod cycle;
pub mod data_roles;
pub mod dent;
pub mod descriptions;
pub mod deviation;
pub mod disclosure;
pub mod distribute;
pub mod dof;
pub mod dress;
pub mod emission;
pub mod emitters;
pub mod faces;
pub mod field;
pub mod fixtures;
pub mod flare;
pub mod flow;
pub mod flow3d;
pub mod folds;
pub mod follow;
pub mod frames;
/// The look's finish in f64, which the look module owns (#418).
pub use deep_canvas_marks::finish;
pub mod geom;
pub mod gltf;
pub mod gpu;
pub mod hdr;
pub mod held;
pub mod hidden;
pub mod history;
pub mod hit;
pub mod horizon;
pub mod hull;
pub mod icons;
pub mod ies;
pub mod image;
pub mod inset;
pub mod label;
mod leaves_out;
pub mod lens;
pub mod light;
pub mod light_fn;
pub mod lod;
pub mod logic_mesh;
pub mod look;
pub mod mapped_lens;
pub mod measure;
pub mod measures;
pub mod medium;
pub mod memo;
pub mod mirror;
pub mod modifiers;
pub mod module;
pub mod overlay;
pub mod pairs;
mod params;
pub mod passes;
pub mod pattern;
mod placing;
mod png;
pub mod pointer;
pub mod points;
pub mod poly;
pub mod probe;
pub mod profiles;
pub mod reading;
mod recess;
mod refresh;
pub mod rest;
pub mod road;
pub mod rounding;
pub mod samples;
pub mod scene;
pub mod sets;
pub mod shade;
pub mod shapes;
pub mod shore;
pub mod skin;
pub mod skinning;
pub mod sky;
pub mod sloped;
pub mod slots;
pub mod spans;
pub mod spatial;
pub mod spec;
pub mod stack;
mod still;
pub mod strands;
pub mod strokes;
pub mod surface;
mod sway_shear;
pub mod sweep;
pub mod terrain;
pub mod tiles;
pub mod tints;
pub mod tracks;
pub mod trail;
pub mod tree;
mod unaimed;
pub mod uv;
pub mod vars;
pub mod vector;
pub mod views;
pub mod volume;
pub mod water;

/// The wrong programs #420's, #441's and #440's criteria plant in scene3d's and the building
/// module's operators, each reachable only through a proof surface's `planted`.
pub const PLANTED: [&str; 112] = [
    road::PLANTED[0],
    road::PLANTED[1],
    road::PLANTED[2],
    road::PLANTED[3],
    road::PLANTED[4],
    road::PLANTED[5],
    road::PLANTED[6],
    logic_mesh::REGISTERS_COLLIDER,
    build::KEEPS_MESH_BY_POSITIONS,
    build::SWEEP_KEYED_BY_CURVE_ID,
    logic_mesh::PLANTED[0],
    logic_mesh::PLANTED[1],
    logic_mesh::PLANTED[2],
    logic_mesh::PLANTED[3],
    "bevel_always_round",
    "bevel_ignores_parts",
    "bevel_ignores_clamp",
    "subdivide_always_catmull_clark",
    "subdivide_crease_fraction_sharp",
    "subdivide_ignores_crease_angle",
    "subdivide_ignores_boundary",
    "subdivide_ignores_uv",
    "subdivide_drops_point_attribute",
    "normals_area_only",
    "normals_ignore_keep_sharp",
    "normals_split_at_30",
    "uv0_normalized_per_part",
    "hull_part_reads_whole_item",
    "hull_no_cap",
    "torus_genus_0",
    "vertex_count_off_by_one",
    "cap_left_open",
    "ball_scaled",
    "flat_as_smooth",
    "slab_size_as_shading",
    "keeps_disabled_refs",
    "seam_twist_left",
    "sweep_frenet",
    "corner_square",
    "u_by_span",
    "quads_keep_diagonals",
    "cage_reads_subdivided",
    "hull_keeps_face_points",
    "hull_fan_input_order",
    "subdivide_first_corner",
    "bevel_drops_wear",
    "bevel_faces_unparted",
    // #443: an outline reader that ignores the fill rule, and an extrude that sets each glyph at
    // its own advance.
    "outline_ignores_fill_rule",
    "extrude_own_advance",
    // #2013: a scatter whose sampler stops after 10 points.
    distribute::STOPS_AFTER_10,
    // #2014: a terrain builder that splits each cell along its other diagonal, and a size cap read
    // in metres.
    terrain::OTHER_DIAGONAL,
    terrain::CAP_IN_METRES,
    // #3036: a plate whose tracks lower about each place alone, read no height, or reach its
    // physics shape.
    tracks::AT_SAMPLES_ONLY,
    tracks::GROUND_POSITION,
    tracks::FEEDS_PHYSICS,
    // #224: grid lines counted from the range's start, a mesher numbering vertices by thread,
    // an octree dropping cells by their corners' signs or stopping mid-level, and a build that
    // keeps its first mesh.
    surface::PLANTS[0],
    surface::PLANTS[1],
    surface::PLANTS[2],
    surface::PLANTS[3],
    surface::PLANTS[4],
    // #1636: a tree whose children keep their parent's radius, and one framed by curvature.
    "tree_child_keeps_parent_radius",
    "tree_curvature_frames",
    // #1781: a mesh that keeps its attributes as f32; a subdivide that keeps a corner attribute
    // by point, gives an edge's point one end's value, averages whole numbers, or builds without
    // an edge attribute; and a store that ignores `on`, or leaves a non-finite element as it was.
    attrs::KEPT_AS_F32,
    "subdivide_corners_per_point",
    "subdivide_edge_copies_end",
    "subdivide_averages_whole",
    "subdivide_drops_edge_attrs",
    "store_ignores_on",
    "store_nonfinite_keeps_earlier",
    // #552: a `seen` column and a fog overlay that read player 1's bits on every copy.
    slots::SEEN_PLAYER_ONE,
    tints::PLAYER_ONE,
    // #290: a hidden view that ignores a `seen` column, and one whose opacity ignores `match.me`.
    hidden::IGNORES_SEEN,
    hidden::IGNORES_ME,
    // #1928: the offsets and dissolves its criteria plant.
    faces::PLANTED[0],
    faces::PLANTED[1],
    faces::PLANTED[2],
    faces::PLANTED[3],
    faces::PLANTED[4],
    faces::PLANTED[5],
    faces::PLANTED[6],
    faces::PLANTED[7],
    faces::PLANTED[8],
    // #1929: a box deform over the item's own bounds, by trilinear cells, without its last point
    // or clamping outside vertices; a mesh deform by inverse distance, binding every frame, keyed
    // without its control mesh or extrapolating outside vertices.
    bind::PLANTS[0],
    bind::PLANTS[1],
    bind::PLANTS[2],
    bind::PLANTS[3],
    bind::PLANTS[4],
    bind::PLANTS[5],
    bind::PLANTS[6],
    bind::PLANTS[7],
    // #1217: the measure tool that ignores `shown_at`, and the one that writes an input entry.
    measure::PLANTED[0],
    measure::PLANTED[1],
    measure::PLANTED[2],
    measure::PLANTED[3],
    measure::PLANTED[4],
    // #1219: a bay frame that spaces its columns evenly, a folded roof built straight, an eave
    // whose rise falls back before the corner, and a bracket set built a step short.
    building::timber::PLANTED[0],
    building::timber::PLANTED[1],
    building::timber::PLANTED[2],
    building::timber::PLANTED[3],
    building::rules::PLANTED[0],
    building::rules::PLANTED[1],
    building::plan::PLANTED[0],
    building::plan::PLANTED[1],
    building::plan::PLANTED[2],
    bevel::params::PLANTS[0],
    bevel::params::PLANTS[1],
    bevel::params::PLANTS[2],
    bevel::params::PLANTS[3],
    bevel::params::PLANTS[4],
    bevel::params::PLANTS[5],
    bevel::params::PLANTS[6],
    bevel::params::PLANTS[7],
];
