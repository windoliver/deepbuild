use super::*;

pub const PLANTED: [&str; 3] = [
    "wrapper_keeps_rotation_as_written",
    "wrapper_sets_pose_outright",
    "reader_normalizes_rotation",
];

pub fn planted(name: &str, run: &mut Run) -> bool {
    run.twin = match name {
        "wrapper_keeps_rotation_as_written" => Twin::FollowKeepsRotation,
        "wrapper_sets_pose_outright" => Twin::FollowSetsOutright,
        "reader_normalizes_rotation" => Twin::FollowNormalizes,
        _ => return false,
    };
    true
}
