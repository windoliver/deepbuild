const TARGETS: [&str; 14] = [
    "ao",
    "linear",
    "ids",
    "pre_tone",
    "pre_curve",
    "backdrop",
    "depth",
    "reflection",
    "foam",
    "normal",
    "reflection_hit",
    "coc",
    "checks",
    "velocity",
];

pub(super) fn wanted(args: &crate::view3d_args::Args, app: &crate::App) -> bool {
    TARGETS.iter().any(|t| args.targets.contains(*t))
        || !app.relation_reads.is_empty()
        || args.finite
        || args.noise.is_some()
}
