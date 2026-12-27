use super::{planted3, previous_pose, Planted, Planted3};

type Switch = fn(&Planted3) -> bool;

const SWITCHES: &[(&str, Switch)] = &[
    ("shafts_ignore_shadow", |p| p.shafts.ignores_shadow),
    ("shafts_offset_from_frames_drawn", |p| {
        p.shafts.offset_from_frames_drawn
    }),
    ("probe_key_influence_only", |p| p.captures.influence_only),
    ("probe_key_omits_lights", |p| p.captures.omits_lights),
    ("probe_capture_ignores_far", |p| p.captures.ignores_far),
    ("probe_parallax_none", |p| p.captures.parallax_none),
    ("cull_ignores_offset_max", |p| p.cull_ignores_offset_max),
    ("ids_without_offset", |p| p.ids_without_offset),
    ("texture_per_frame", |p| p.texture_per_frame),
    ("sampler_per_frame", |p| p.sampler_per_frame),
    ("view_per_frame", |p| p.view_per_frame),
    ("mask_cutoff_fixed", |p| p.cutout_spread == 1),
    ("mask_spread_by_level", |p| p.cutout_spread == 2),
    ("mask_hash_by_pixel", |p| p.cutout_spread == 3),
    ("preskin_per_pass", |p| p.skins.per_pass),
    ("preskin_previous_palette", |p| p.skins.previous_palette),
    ("preskin_tangent_xyz_only", |p| p.skins.tangent_xyz_only),
    ("strands_skin_roots_in_vertex_stage", |p| p.skins.skin_roots),
    ("strands_drawn_16_times", |p| p.skins.drawn_16),
    ("subsurface_spread_64_times", |p| p.spread_64),
    ("palette_uploads_every_item", |p| p.skins.uploads_every_item),
    ("vertex_steps_per_pass", |p| p.skins.steps_per_pass),
    ("normal_invalid_written", |p| p.skins.invalid_written),
    ("lid_unscaled_space", |p| p.skins.unscaled),
    ("lid_object_space_after_skin", |p| p.skins.after_skin),
    ("lid_normals_unturned", |p| p.skins.unturned),
    ("disc_posed_position", |p| p.skins.posed_bind),
];

#[test]
fn a_planted_fault_of_a_3d_view_turns_on_its_own_switch_and_no_other() {
    let mut wrong = Vec::new();
    for &(name, _) in SWITCHES {
        let planted = planted3(Some(Planted::Named(name)));
        let on = SWITCHES.iter().filter(|(_, on)| on(&planted));
        let on: Vec<&str> = on.map(|(name, _)| *name).collect();
        if on != [name] {
            wrong.push((name, on));
        }
    }
    assert!(
        wrong.is_empty(),
        "each name and what it turned on: {wrong:?}"
    );
    for name in [
        "strands_previous_pose",
        "strand_roots_previous_time",
        "strands_previous_preskin",
    ] {
        assert!(previous_pose(Some(Planted::Named(name))), "{name}");
    }
}
