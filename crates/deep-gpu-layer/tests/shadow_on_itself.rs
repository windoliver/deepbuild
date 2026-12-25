#![cfg(target_os = "macos")]

use std::path::Path;

use serde_json::{json, Value};

mod flat_views;
mod meshes;
mod pictures;
use meshes::*;
use pictures::*;

const SHARE_A_BALLS_FACETS_MAY_MOVE: f64 = 0.04;
const FAR_CAMERAS: [f64; 5] = [11.0, 14.0, 18.0, 25.0, 34.0];
const FLAT_VIEWS: [f64; 3] = [8.0, 12.0, 18.0];
const NEAR_CAMERA: f64 = 4.5;
const FEW_PIXELS_ALONG_AN_EDGE: usize = 30;
const TWO_STEPS_OF_255: f64 = 0.02;
const SHADOW_MARCHED_ON_THE_ROCKS_FORMULA_FROM_THE_NEAR_CAMERA: f64 = 12.4;

#[test]
fn a_rounded_solid_of_few_facets_throws_no_shadow_on_itself() {
    let wide = json!({"method": "pcf"});
    let lights = |above: [f64; 3]| {
        [
            ("a sun", sun(), Value::Null),
            ("a sun's wide filter", sun(), json!({"soft": wide})),
            (
                "a lamp with its own map",
                point(above),
                json!({"shadowed": {"points": 1}}),
            ),
            (
                "a lamp in the shared map",
                point(above),
                json!({"shadowed": {"local": "auto"}}),
            ),
            (
                "a lamp's wide filter",
                point(above),
                json!({"shadowed": {"local": "auto"}, "soft": wide}),
            ),
            ("a spot", spot(), json!({"shadowed": {"spots": 1}})),
        ]
    };
    let beside = [1.2, 4.2, 2.2];
    let balls = [(8, [2.0, 6.0, 3.0]), (9, beside), (12, beside)];
    let mut wide_sun = sun_from([-35, 50, 0]);
    wide_sun["params"]["angle"] = json!(6);
    let on_steep_faces = [
        ("a high sun", sun_from([-75, 10, 0]), Value::Null),
        (
            "a soft sun",
            sun_from([-45, -20, 0]),
            json!({"soft": {"method": "pcss"}}),
        ),
        (
            "a sun six degrees wide",
            wide_sun,
            json!({"soft": {"method": "pcss", "max_penumbra": 64}}),
        ),
    ];
    let (names, scenes): (Vec<String>, Vec<Scene>) = (balls.into_iter())
        .flat_map(|(segments, above)| lights(above).map(|light| (segments, light)))
        .chain(on_steep_faces.map(|light| (7, light)))
        .map(|(segments, (name, light, policy))| {
            let before = camera([0.0, 0.0, 5.0], 26.0);
            let seen = scene(before, light, &policy, &[ball(segments)]);
            (format!("one of {segments} segments under {name}"), seen)
        })
        .unzip();
    let frames = drawn(&folder("ball"), &scenes);
    let stained = darkened_by_more_than(TWO_STEPS_OF_255, &names, &frames);
    assert!(
        stained.is_empty(),
        "balls darken themselves, by this share of the full light: {stained}"
    );
}

fn darkened_by_more_than(share: f64, names: &[String], frames: &[Lit]) -> String {
    let darkened: Vec<String> = (names.iter().zip(frames))
        .map(|(name, lit)| (name, lit.largest_change()))
        .filter(|(_, change)| *change > share)
        .map(|(name, change)| format!("{name}: {:.1}%", 100.0 * change))
        .collect();
    darkened.join(", ")
}

fn filters_of_a_sun() -> [(&'static str, Value); 3] {
    [
        ("the plain filter", Value::Null),
        ("a soft sun", json!({"soft": {"method": "pcss"}})),
        ("a sun's wide filter", json!({"soft": {"method": "pcf"}})),
    ]
}

#[test]
fn a_box_and_a_column_whose_sides_share_their_corners_throw_no_shadow_on_themselves() {
    let dir = folder("edges");
    let solids = [
        ("a box", box_sharing_corners([0.6, 0.4, 0.5], 1)),
        ("a column", hexagonal_column(4)),
    ];
    let (names, scenes): (Vec<String>, Vec<Scene>) = (solids.into_iter())
        .flat_map(|(name, solid)| {
            let file = written(&dir, solid);
            filters_of_a_sun().map(|(filter, policy)| {
                let mut turned = mesh(&file);
                turned["at"]["rot"] = json!([20, 35, 0]);
                let before = camera([0.0, 0.0, 6.0], 20.0);
                let mut seen = scene(before, sun_from([-35, 20, 0]), &policy, &[turned]);
                seen.assets = files(&dir, &[&file]);
                (format!("{name} under {filter}"), seen)
            })
        })
        .unzip();
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let stained = darkened_by_more_than(TWO_STEPS_OF_255, &names, &frames);
    assert!(
        stained.is_empty(),
        "every side in view faces the sun, and is darkened by this share of the full light: {stained}"
    );
}

#[test]
fn a_lamps_wide_filter_leaves_a_flat_face_it_grazes_as_it_was() {
    let low = || point([3.5, 0.9, 1.2]);
    let from_above = || camera([0.0, 3.0, 6.0], 30.0);
    let own = json!({"shadowed": {"points": 1}, "soft": {"method": "pcf"}});
    let shared = json!({"shadowed": {"local": "auto"}, "soft": {"method": "pcf"}});
    let floor = block([6.0, 0.1, 6.0], [0.0, -0.05, 0.0], 0.0);
    let cube = block([1.0; 3], [0.0; 3], 30.0);
    let cases = [
        ("a floor from a lamp's own map", &own, &floor),
        ("a cube from a lamp's own map", &own, &cube),
        ("a floor from the shared map", &shared, &floor),
        ("a cube from the shared map", &shared, &cube),
    ];
    let scenes = cases
        .map(|(_, policy, solid)| scene(from_above(), low(), policy, std::slice::from_ref(solid)));
    let frames = drawn(&folder("flat"), &scenes);
    let names = cases.map(|(name, ..)| name.to_string());
    let hatched = darkened_by_more_than(SHARE_OF_FULL_LIGHT, &names, &frames);
    assert!(
        hatched.is_empty(),
        "a lamp's shadow darkens a face nothing stands before, by this share of the full light: {hatched}"
    );
}

#[test]
fn another_solids_shadow_lands_on_few_facets_as_it_does_on_many() {
    let before = [0.17, 0.65, 1.09];
    let scenes = [12, 256].map(|segments| {
        let caster = block([0.28; 3], before, 0.0);
        let solids = [ball(segments), caster];
        scene(camera([0.0, 0.0, 5.0], 26.0), sun(), &Value::Null, &solids)
    });
    let frames = drawn(&folder("caster"), &scenes);
    let [few, many] = [0, 1].map(|k| frames[k].pixels_in_shadow());
    assert!(
        many > 1000 && few.abs_diff(many) * 10 < many,
        "a cube darkens {few} pixels of a ball of 12 segments, and {many} of one of 256"
    );
}

#[test]
fn strips_of_few_pieces_throw_the_thin_shadows_on_each_other_that_smooth_ones_throw() {
    let dir = folder("strips");
    let strips = [4, 64].map(|pieces| strips_bent_over_a_ball(&dir, pieces));
    let filters = filters_of_a_sun();
    let scenes = filters.each_ref().map(|(_, policy)| {
        strips.each_ref().map(|name| {
            let solids = [ball(128), mesh(name)];
            let low_sun = sun_from([-20, 80, 0]);
            let mut scene = scene(camera([0.0, 3.0, 4.0], 26.0), low_sun, policy, &solids);
            scene.assets = files(&dir, &[name]);
            scene
        })
    });
    let frames = drawn(&dir, scenes.as_flattened());
    let _ = std::fs::remove_dir_all(&dir);
    let taken: Vec<f64> = (frames.iter())
        .map(|frame| frame.taken().iter().sum())
        .collect();
    let lost: Vec<String> = (filters.iter().zip(taken.as_chunks::<2>().0))
        .filter(|(_, [few, many])| *many < 200.0 || few / many < 0.95)
        .map(|((name, _), [few, many])| format!("under {name}: {few:.0} of {many:.0}"))
        .collect();
    assert!(
        lost.is_empty(),
        "the light that strips of 4 pieces take from each other, of what strips of 64 take, in pixels of full light: {}",
        lost.join(", ")
    );
}

#[test]
fn a_ground_in_tiles_is_lit_where_two_of_its_levels_meet_and_where_the_sun_grazes_it() {
    let dir = folder("ground");
    let waves = |height: &str| {
        let ground =
            json!({"height": height, "size": [64, 64], "spacing": 0.5, "tile": 8, "lod_levels": 4});
        json!({"kind": "plate@1", "params": {"terrain": ground}, "material": "clay"})
    };
    let short = waves("0.5 * sin(position.x * 0.3) * cos(position.z * 0.25)");
    let long = waves("0.5 * sin(position.x * 0.15) * cos(position.z * 0.12)");
    let wide = json!({"soft": {"method": "pcf"}});
    let from_above = camera([0.0, 7.0, 40.0], 50.0);
    let scenes = [
        scene(from_above.clone(), sun(), &Value::Null, &[short]),
        scene(from_above, sun_from([-35, 30, 0]), &wide, &[long]),
    ];
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let dark = [frames[0].pixels_changed(), frames[1].pixels_changed()];
    assert!(
        dark.iter().all(|pixels| *pixels < FEW_PIXELS_ALONG_AN_EDGE),
        "{dark:?} pixels of a sunlit ground are dark: under a high sun, and in the wide filter of a low one"
    );
}

#[test]
fn a_thin_roof_keeps_the_sun_off_a_pipe_under_it() {
    let dir = folder("roof");
    let pipe = written(&dir, pipe(16));
    let under = json!({"kind": "camera@1", "params": {"projection": "perspective", "position": [0.3, -0.64, 4], "target": [0, -0.3, 0], "fov": 40, "near": 0.05, "far": 200}});
    let scenes = [0.02, 0.5].map(|thick: f64| {
        let roof = block([5.0, thick, 4.0], [0.0, 0.13 + thick / 2.0, 0.0], 0.0);
        let low_sun = json!({"kind": "light.sun@1", "params": {"illuminance": 3}, "at": {"rot": [-55, 40, 0]}});
        Scene {
            assets: json!({&pipe: dir.join(format!("{pipe}.gltf"))}),
            size: SIZE.map(|side| side * LARGER),
            ..scene(under.clone(), low_sun, &Value::Null, &[mesh(&pipe), roof])
        }
    });
    let frames = drawn(&dir, &scenes);
    let [thin, thick] = [0, 1].map(|k| &frames[k]);
    let let_through = (thin.shadowed.iter().zip(&thick.shadowed))
        .filter(|(a, b)| **a - **b > SHARE_OF_FULL_LIGHT * thick.full())
        .count();
    assert_eq!(
        let_through, 0,
        "pixels the sun lights through a roof 2 cm thick and not through one of 50 cm"
    );
}

fn taken_where_both_are_lit(level: &Lit, finest: &Lit) -> Vec<[f64; 2]> {
    let both_lit = (level.bare.iter().zip(&finest.bare))
        .map(|(a, b)| *a > 0.02 * level.full() && *b > 0.02 * finest.full());
    (level.taken().into_iter().zip(finest.taken()))
        .zip(both_lit)
        .filter_map(|((taken, truly), lit)| lit.then_some([taken, truly]))
        .collect()
}

#[test]
fn a_leveled_rock_shows_no_speck_where_its_own_shadow_starts() {
    let dir = folder("rock");
    let rock = written(&dir, bumpy_rock());
    let counted_otherwise = written(&dir, bumpy_rock_counted_from(1.0));
    let [one, other] = [&rock, &counted_otherwise].map(|rock| leveled(&dir, rock));
    let levels_and_finest = |seen: &dyn Fn(Scene) -> Scene, distance: f64| {
        [(&one, 1), (&other, 1), (&rock, LARGER)]
            .map(|(name, scale)| seen(mesh_scene(&dir, name, distance, scale)))
    };
    let from_a_distance = FAR_CAMERAS.map(|z| {
        let what = format!("at {z} m");
        (what, levels_and_finest(&|scene| scene, z))
    });
    let in_a_flat_view = FLAT_VIEWS.map(|width| {
        let what = format!("in a flat view {width} m wide");
        let seen = |scene| flat_view(scene, width);
        (what, levels_and_finest(&seen, NEAR_CAMERA))
    });
    let (places, scenes): (Vec<String>, Vec<[Scene; 3]>) =
        from_a_distance.into_iter().chain(in_a_flat_view).unzip();
    let mut frames = drawn(&dir, &scenes.concat()).into_iter();
    let _ = std::fs::remove_dir_all(&dir);
    let mut specked = Vec::new();
    for place in places {
        let levels = [(); 2].map(|()| frames.next().expect("a level's frame"));
        let finest = frames.next().expect("the finest frame").averaged_down();
        for level in levels {
            assert!(
                level.level > 1,
                "{place} the rock draws its level {}",
                level.level
            );
            let specks = (taken_where_both_are_lit(&level, &finest).iter())
                .filter(|[taken, truly]| taken - truly > 0.05)
                .count();
            if specks > 0 {
                specked.push(format!("{specks} {place}"));
            }
        }
    }
    assert!(
        specked.is_empty(),
        "pixels the rock's coarse level darkens and its finest doesn't: {}",
        specked.join(", ")
    );
}

#[test]
fn a_rock_half_way_to_its_proxy_takes_no_speck_from_the_proxys_shadow() {
    let dir = folder("proxy");
    let without_levels = written(&dir, bumpy_rock());
    let with_levels = leveled(&dir, &without_levels);
    let scenes = [with_levels, without_levels].map(|rock| {
        let mut whole = mesh_scene(&dir, &rock, 7.0, 1);
        whole.doc["budget"]["lod_px"] = json!(0.001);
        let mut half_way = whole.clone();
        half_way.doc["items"]["solid0"]["lod"] = json!({"bands": [{"below_px": 180, "show": "proxy", "params": {"ratio": 0.5}}], "margin": 0.3});
        [half_way, whole]
    });
    let frames = drawn(&dir, scenes.as_flattened());
    let _ = std::fs::remove_dir_all(&dir);
    let pairs = frames.as_chunks::<2>().0;
    let bands: Vec<usize> = pairs.iter().map(|[half_way, _]| half_way.bands).collect();
    assert_eq!(bands, [2, 2], "bands drawn half way");
    let specks = pairs.iter().map(|[half_way, whole]| {
        (taken_where_both_are_lit(half_way, whole).iter())
            .filter(|[taken, truly]| taken - truly > 0.05)
            .count()
    });
    let specks: Vec<usize> = specks.collect();
    assert!(
        specks.iter().all(|pixels| *pixels < 5),
        "pixels only the blend's shadow darkens, on a rock that brings its levels and on one whose proxy the renderer makes: {specks:?}"
    );
}

#[test]
fn a_coarser_level_whose_normals_have_no_length_casts_its_shadow() {
    let dir = folder("normals");
    let rock = with_normals_of_no_length(&dir, &written(&dir, bumpy_rock()));
    let one_far_map = json!({"cascades": 1, "shadow_far": 150});
    let scenes = [leveled(&dir, &rock), rock].map(|name| {
        let above = camera([0.0, 4.0, 14.0], 20.0);
        let mut unlit = with_shadow_maps(on_a_wide_floor(&dir, &name, above), &one_far_map);
        let paint = json!({"kind": "material@1", "params": {"base_color": [0.7, 0.5, 0.35, 1], "unlit": true}});
        add(&mut unlit, "unlit", paint);
        unlit.doc["items"]["solid0"]["material"] = json!("unlit");
        unlit
    });
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let [level, finest] = &frames[..] else {
        panic!("two frames, not {}", frames.len())
    };
    assert!(
        level.level < level.light_level,
        "the light draws level {} of a rock drawn at {}",
        level.light_level,
        level.level
    );
    let [kept, whole] = [level, finest].map(|frame| frame.pixels_in_shadow() as f64);
    assert!(
        whole > 500.0 && (kept / whole - 1.0).abs() < 0.05,
        "the coarser level shades {kept} pixels, the finest {whole}"
    );
}

fn cutout_over_a_floor(dir: &Path, light: Value) -> Scene {
    let ramp = picture_whose_alpha_rises_across_it(dir);
    let mut panel = block([1.5, 0.05, 1.5], [0.0, 1.5, 0.0], 0.0);
    panel["material"] = json!("leaf");
    panel["adjust"] = json!({"opacity": 1});
    let floor = block([12.0, 0.1, 12.0], [0.0, 0.0, 0.0], 0.0);
    let from_above = camera([0.0, 6.0, 6.0], 40.0);
    let shaded = scene(from_above, light, &one_shadowed_lamp(), &[panel, floor]);
    let mut scene = with_shadow_maps(shaded, &json!({}));
    let leaf = json!({"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "alpha_mode": "mask", "alpha_cutoff": 0.5, "maps": {"base_color": ramp}}});
    add(&mut scene, "leaf", leaf);
    scene.assets = json!({&ramp: dir.join(format!("{ramp}.png"))});
    scene
}

fn step(op: &str, args: Value) -> Value {
    json!({"op": op, "args": args})
}

fn of_leaf(mut panel: Scene, leaf: Value) -> Scene {
    panel.doc["items"]["leaf"]["params"] = leaf;
    panel
}

fn of_mesh(mut panel: Scene, dir: &Path, mesh: &str, node: Value) -> Scene {
    panel.doc["items"]["solid0"]["kind"] = json!("mesh.asset@1");
    panel.doc["items"]["solid0"]["params"] = json!({"sha256": mesh, "node": node});
    panel.assets[mesh] = json!(dir.join(format!("{mesh}.gltf")));
    panel
}

fn under_an_effect(mut panel: Scene, steps: &Value, outputs: &Value) -> Scene {
    let effect = json!({"about": "A test's own effect.", "origin": "composed", "inputs": {}, "steps": steps, "outputs": outputs, "cost": {"ns_per_px": 50}});
    add(
        &mut panel,
        "effect",
        json!({"kind": "gpu.material@1", "params": effect}),
    );
    panel.doc["items"]["leaf"]["params"]["op"] = json!("effect");
    panel.doc["requires"]["modules"]["effects"] = json!("^1");
    panel
}

fn cut_in_half_by_an_effect(panel: Scene) -> Scene {
    let steps = json!({
        "place": step("position@1", json!({"space": "world"})),
        "across": step("split@1", json!({"x": "place", "pick": "x"})),
        "right": step("ge@1", json!({"a": "across", "b": 0})),
        "cut": step("discard_if@1", json!({"cond": "right"})),
    });
    under_an_effect(panel, &steps, &json!({"roughness": 1}))
}

fn moved_by_an_effect(panel: Scene, right: f64) -> Scene {
    let offset = json!({"vertex_offset": [right, 0, 0]});
    let mut moved = under_an_effect(panel, &json!({}), &offset);
    moved.doc["items"]["effect"]["params"]["offset_max"] = json!(right);
    moved
}

fn standing_at(mut panel: Scene, across: f64, wide: f64) -> Scene {
    let solid = &mut panel.doc["items"]["solid0"];
    solid["at"]["pos"][0] = json!(across);
    solid["params"]["size"][0] = json!(wide);
    panel
}

fn on_a_wide_floor(dir: &Path, leveled: &str, camera: Value) -> Scene {
    let floor = block([60.0, 0.1, 60.0], [0.0, -3.0, 0.0], 0.0);
    let solids = [mesh(leveled), floor];
    Scene {
        doc: scene(camera, sun(), &Value::Null, &solids).doc,
        ..mesh_scene(dir, leveled, 7.0, 1)
    }
}

#[test]
fn a_half_transparent_rock_is_drawn_once_when_its_light_picks_a_coarser_level() {
    let dir = folder("faded");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let level_with_it = camera([0.0, 0.0, 7.0], 20.0);
    let one_far_map = json!({"cascades": 1, "shadow_far": 150});
    let mut faded = with_shadow_maps(on_a_wide_floor(&dir, &leveled, level_with_it), &one_far_map);
    faded.doc["items"]["solid0"]["adjust"] = json!({"opacity": 0.5});
    for solid in ["solid0", "solid1"] {
        faded.doc["items"][solid]["receive_shadow"] = json!(false);
    }
    let change = drawn(&dir, &[faded]).remove(0).largest_change();
    assert!(
        change < SHARE_OF_FULL_LIGHT,
        "a rock no shadow lands on changes by {:.1}% of the full light when it casts one",
        100.0 * change
    );
}

#[test]
fn a_rock_that_moves_leaves_the_shadow_map_it_is_not_in_as_it_was() {
    let dir = folder("moves");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let near = on_a_wide_floor(&dir, &leveled, camera([0.0, 0.0, 7.0], 20.0));
    let slides = moving(
        with_shadow_maps(near, &json!({"shadow_far": 150})),
        "items/solid0/at/pos/0",
        [0.0, 1.0],
    );
    let file = dir.join("moves.json");
    std::fs::write(&file, slides.doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(&slides.doc);
    let call = json!({"call": "view3d", "doc": file, "look": look, "size": SIZE, "fps": 30, "frames": 3, "capture": "none", "lod": true, "cascades": true, "assets": slides.assets});
    let reply = answers(&dir, &[call]).remove(0);
    let _ = std::fs::remove_dir_all(&dir);
    let [level, light_level] =
        ["level", "shadow_level"].map(|which| reply["frames"][2]["lod"][0][which].as_u64());
    assert!(
        level < light_level,
        "the light draws level {light_level:?} of a rock drawn at {level:?}"
    );
    for frame in 1..3 {
        let maps = reply["frames"][frame]["cascades"]["maps"].as_array();
        let drawn_again: Vec<bool> = (maps.unwrap_or_else(|| panic!("shadow maps, not {reply}")))
            .iter()
            .map(|map| map["drawn"] == true)
            .collect();
        assert_eq!(
            drawn_again,
            [true, false, true],
            "whether frame {frame} draws each shadow map again: the rock is in the first and the last"
        );
    }
}

#[test]
fn a_rock_the_camera_leaves_behind_throws_the_shadow_it_throws_in_each_frame_alone() {
    let dir = folder("left-behind");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let one_far_map = json!({"cascades": 1, "shadow_far": 60});
    let near = on_a_wide_floor(&dir, &leveled, camera([0.0, 0.0, 11.0], 20.0));
    let mut scene = with_shadow_maps(near, &one_far_map);
    let mut lamp = spot();
    lamp["params"]["shadow"] = json!(true);
    add(&mut scene, "lamp", lamp);
    scene.doc["light_policy"] = one_shadowed_lamp();
    let leaves = moving(scene, "items/cam/params/position/2", [11.0, 22.0]);
    let frames = film_and_each_frame_alone(&dir, &leaves);
    let levels = |frame: &Value| {
        ["level", "shadow_level"].map(|which| frame["lod"][0][which].as_u64().expect("a level"))
    };
    let [first, last] = [&frames[0][0], &frames[0][FRAMES_OF_A_FILM - 1]].map(levels);
    assert!(
        first[0] < first[1] && last == [first[1]; 2],
        "the camera's level catches up with the light's: {first:?}, then {last:?}"
    );
    assert_eq!(
        frames_unlike_the_same_frame_alone(&frames),
        Vec::<usize>::new(),
        "the frames of the film that differ from the same frame drawn alone"
    );
}

#[test]
fn a_rail_behind_the_camera_throws_its_whole_shadow_into_the_picture() {
    let dir = folder("rail");
    let rail = written(&dir, pipe(24));
    let scenes = [leveled(&dir, &rail), rail].map(|name| {
        let above_the_floor = camera([0.0, -0.9, 5.5], 50.0);
        let on_a_floor = on_a_wide_floor(&dir, &name, above_the_floor);
        let mut behind = with_shadow_maps(on_a_floor, &json!({"cascades": 1}));
        let items = &mut behind.doc["items"];
        items["cam"]["params"]["target"] = json!([0, -2.9, -2.5]);
        items["light"]["at"]["rot"] = json!([-14, 12, 0]);
        items["solid0"]["at"]["pos"] = json!([0, -1.4, 8]);
        behind
    });
    let [level, finest] = [0, 1].map({
        let frames = drawn(&dir, &scenes);
        move |k: usize| frames[k].pixels_in_shadow() as f64
    });
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        finest > 1000.0 && (level / finest - 1.0).abs() < 0.02,
        "the rail's levels shade {level} pixels of the floor, its finest mesh {finest}"
    );
}

#[test]
fn a_cutouts_shadow_follows_its_edge_while_the_edge_moves() {
    let dir = folder("moving-edge");
    for light in [sun(), spot()] {
        for (target, values) in [
            ("items/leaf/params/alpha_cutoff", [0.25, 0.75]),
            ("items/solid0/adjust/opacity", [0.99, 0.6]),
        ] {
            let kind = light["kind"].clone();
            let moves = moving(cutout_over_a_floor(&dir, light.clone()), target, values);
            let frames = film_and_each_frame_alone(&dir, &moves);
            let [first, last] = [0, FRAMES_OF_A_FILM - 1].map(|k| picture(&frames[1][k]));
            assert_ne!(first, last, "the edge moves with {target} under {kind}");
            assert_eq!(
                frames_unlike_the_same_frame_alone(&frames),
                Vec::<usize>::new(),
                "the frames that differ from the same frame drawn alone, with {target} under {kind}"
            );
        }
    }
}

#[test]
fn a_cutout_that_starts_to_fade_keeps_its_picture_and_the_holes_in_its_shadow() {
    let dir = folder("fading-cutout");
    let by_its_picture = [sun(), spot()].map(|light| cutout_over_a_floor(&dir, light));
    let plain = json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1});
    let by_an_effect = (by_its_picture.clone())
        .map(|cutout| cut_in_half_by_an_effect(of_leaf(cutout, plain.clone())));
    let cutouts: Vec<[Scene; 2]> = [by_its_picture, by_an_effect]
        .into_iter()
        .flatten()
        .map(|whole| {
            let mut faded = whole.clone();
            faded.doc["items"]["solid0"]["adjust"] = json!({"opacity": 0.999});
            [faded, whole]
        })
        .collect();
    let changed: Vec<usize> = (lit(&dir, &cutouts, &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        changed.iter().all(|pixels| *pixels < FEW_PIXELS_ALONG_AN_EDGE),
        "at opacity 0.999 a cutout whose picture, then an effect, cuts its holes, under the sun and under a lamp, changes this many pixels: {changed:?}"
    );
}

#[test]
fn a_cutout_that_has_faded_away_throws_no_shadow() {
    let dir = folder("faded-away");
    let by_its_picture = [sun(), spot()].map(|light| cutout_over_a_floor(&dir, light));
    let by_an_effect = (by_its_picture.clone())
        .map(|cutout| under_an_effect(cutout, &json!({}), &json!({"alpha": 0.9})));
    let mut faded = [by_its_picture, by_an_effect].concat();
    for cutout in &mut faded {
        cutout.doc["items"]["solid0"]["adjust"] = json!({"opacity": 0.4});
    }
    let left: Vec<usize> = (drawn(&dir, &faded).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        left, [0; 4],
        "pixels that a cutout's shadow darkens once its item's opacity has cut all of it away, by its picture and by an effect, under the sun and under a lamp"
    );
}

#[test]
fn an_effect_that_leaves_a_cutouts_alpha_alone_leaves_the_holes_in_its_shadow() {
    let dir = folder("holes-under-an-effect");
    let pairs = [sun(), spot()].map(|light| {
        let mut cutout = cutout_over_a_floor(&dir, light);
        cutout.doc["items"]["leaf"]["params"]["roughness"] = json!(1);
        let same_roughness = json!({"roughness": 1});
        [
            under_an_effect(cutout.clone(), &json!({}), &same_roughness),
            cutout,
        ]
    });
    let changed: Vec<usize> = (lit(&dir, &pairs, &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        changed.iter().all(|pixels| *pixels < FEW_PIXELS_ALONG_AN_EDGE),
        "pixels that change where a cutout's effect sets the roughness it has, under the sun and under a lamp: {changed:?}"
    );
}

#[test]
fn an_effect_that_thins_a_see_through_part_cuts_no_hole_in_its_shadow() {
    let dir = folder("see-through-under-an-effect");
    let panes = |light: Value| {
        let blended = |alpha: f64| json!({"base_color": [0.8, 0.8, 0.8, alpha], "roughness": 1, "alpha_mode": "blend", "shadow": "cast"});
        let glass = json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "transmission": 0.6, "shadow": "cast"});
        let pane = cutout_over_a_floor(&dir, light);
        let of = |leaf: Value| of_leaf(pane.clone(), leaf);
        let thinned = |leaf: Value| under_an_effect(of(leaf), &json!({}), &json!({"alpha": 0.4}));
        [
            [thinned(blended(1.0)), of(blended(0.4))],
            [thinned(glass.clone()), of(glass)],
        ]
    };
    let pairs = [sun(), spot()].map(panes);
    let changed: Vec<usize> = (lit(&dir, pairs.as_flattened(), &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        changed.iter().all(|pixels| *pixels < FEW_PIXELS_ALONG_AN_EDGE),
        "pixels that change where an effect gives a pane the alpha 0.4 its color could, then a glass pane an alpha glass doesn't read, under the sun and under a lamp: {changed:?}"
    );
}

#[test]
fn an_effect_that_cuts_or_moves_a_see_through_part_cuts_and_moves_its_shadow() {
    let dir = folder("see-through-cut-and-moved");
    let blended =
        json!({"base_color": [0.9, 0.2, 0.2, 0.7], "roughness": 1, "alpha_mode": "blend"});
    let glass = json!({"base_color": [0.9, 0.2, 0.2, 1], "roughness": 1, "transmission": 0.9});
    let writing_an_alpha = |mut panel: Scene| {
        panel.doc["items"]["effect"]["params"]["outputs"]["alpha"] = json!(0.3);
        panel
    };
    let mut pairs = Vec::new();
    for (leaf, reads_an_alpha) in [(blended, true), (glass, false)] {
        for (light, shadow) in [(sun(), "cast"), (spot(), "cast"), (sun(), "colored")] {
            let mut leaf = leaf.clone();
            leaf["shadow"] = json!(shadow);
            let mut panel = of_leaf(cutout_over_a_floor(&dir, light), leaf);
            if shadow == "colored" {
                panel = with_shadow_maps(panel, &json!({"colored": true}));
            }
            let half = standing_at(panel.clone(), -0.375, 0.75);
            let beside = standing_at(panel.clone(), 0.6, 1.5);
            let cut = cut_in_half_by_an_effect(panel.clone());
            let moved = moved_by_an_effect(panel, 0.6);
            if !reads_an_alpha {
                let [cut, moved] = [&cut, &moved].map(|panel| writing_an_alpha(panel.clone()));
                pairs.extend([[cut, half.clone()], [moved, beside.clone()]]);
            }
            pairs.extend([[cut, half], [moved, beside]]);
        }
    }
    let changed: Vec<usize> = (lit(&dir, &pairs, &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        changed.iter().all(|pixels| *pixels < FEW_PIXELS_ALONG_AN_EDGE),
        "pixels unlike a panel that is half as wide, then unlike one that stands beside, where an effect cuts and moves a panel that blends, then one of glass (first while it also writes an alpha), each under the sun, under a lamp and with a colored shadow: {changed:?}"
    );
}

#[test]
fn a_glass_cutouts_shadow_is_cut_where_its_picture_is() {
    let dir = folder("glass-cutout");
    let glass = json!({"base_color": [0.9, 0.2, 0.2, 1], "roughness": 1, "transmission": 0.9});
    let panel = laid_from_left_to_right(&dir, 1.5);
    let mut pairs = Vec::new();
    for (light, shadow) in [(sun(), "cast"), (spot(), "cast"), (sun(), "colored")] {
        let cutout = cutout_over_a_floor(&dir, light);
        let maps = cutout.doc["items"]["leaf"]["params"]["maps"].clone();
        let of = |more: Value| {
            let mut leaf = glass.clone();
            leaf["shadow"] = json!(shadow);
            let params = leaf.as_object_mut().expect("the material's params");
            params.extend(more.as_object().expect("the rest of them").clone());
            let panel = of_leaf(cutout.clone(), leaf);
            match shadow {
                "colored" => with_shadow_maps(panel, &json!({"colored": true})),
                _ => panel,
            }
        };
        let whole = of(json!({}));
        let by_its_picture = of(json!({"alpha_mode": "mask", "alpha_cutoff": 0.5, "maps": maps}));
        let steps = json!({
            "place": step("position@1", json!({"space": "world"})),
            "across": step("split@1", json!({"x": "place", "pick": "x"})),
            "left": step("lt@1", json!({"a": "across", "b": 0})),
            "kept": step("select@1", json!({"cond": "left", "t": 1, "f": 0})),
        });
        let by_an_effect = under_an_effect(
            of(json!({"alpha_mode": "mask", "alpha_cutoff": 0.5})),
            &steps,
            &json!({"alpha": "kept"}),
        );
        let by_its_picture = of_mesh(by_its_picture, &dir, &panel, json!(0));
        let [left, right] = [-0.375, 0.375].map(|at| standing_at(whole.clone(), at, 0.75));
        let uncut = [whole, right.clone()];
        pairs.extend([[by_its_picture, right], [by_an_effect, left], uncut]);
    }
    let changed: Vec<usize> = (lit(&dir, &pairs, &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    let cut = |[by_picture, by_effect, uncut]: &[usize; 3]| 10 * by_picture.max(by_effect) < *uncut;
    assert!(
        changed.as_chunks().0.iter().all(cut),
        "pixels unlike a glass panel of half the width, where its picture, then an effect, then nothing cuts the other half away, under the sun, under a lamp and with a colored shadow: {changed:?}"
    );
}

#[test]
fn a_skinned_glass_parts_colored_shadow_is_cut_where_the_part_is() {
    let dir = folder("skinned");
    let panel = written(&dir, slab([1.5, 0.05, 1.5]));
    let panel = on_a_bone_to_the_right(&dir, &panel, 0.6);
    let glass = json!({"base_color": [0.9, 0.2, 0.2, 1], "roughness": 1, "transmission": 0.9, "shadow": "colored"});
    let whole = of_leaf(cutout_over_a_floor(&dir, sun()), glass);
    let whole = with_shadow_maps(whole, &json!({"colored": true}));
    let half = standing_at(whole.clone(), 0.225, 0.75);
    let steps = json!({
        "across": step("split@1", json!({"x": "bound", "pick": "x"})),
        "right": step("ge@1", json!({"a": "across", "b": 0})),
        "cut": step("discard_if@1", json!({"cond": "right"})),
    });
    let mut cut = under_an_effect(whole, &steps, &json!({"roughness": 1}));
    let effect = &mut cut.doc["items"]["effect"]["params"];
    effect["vertex_space"] = json!("bind");
    effect["inputs"] = json!({"bound": {"type": "vec3", "from": {"bind": "position"}}});
    let cut = of_mesh(cut, &dir, &panel, json!({"scene": 0}));
    let changed = lit(&dir, &[[cut, half]], &json!({}))
        .remove(0)
        .pixels_changed();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        changed < FEW_PIXELS_ALONG_AN_EDGE,
        "a glass panel on a bone, half of it cut away by an effect, differs in {changed} pixels from a panel of half the width standing there"
    );
}

#[test]
fn an_opaque_part_that_starts_to_fade_keeps_the_shadow_its_effect_gives_it() {
    let dir = folder("fading-under-an-effect");
    let plain = json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1});
    for light in [sun(), spot()] {
        let kind = light["kind"].clone();
        let part = of_leaf(cutout_over_a_floor(&dir, light), plain.clone());
        let thinned = under_an_effect(part, &json!({}), &json!({"alpha": 0.3}));
        let fades = moving(thinned, "items/solid0/adjust/opacity", [1.0, 0.5]);
        let frames = film_and_each_frame_alone(&dir, &fades);
        let [first, last] = [0, FRAMES_OF_A_FILM - 1].map(|k| picture(&frames[1][k]));
        assert_ne!(first, last, "the part fades under {kind}");
        assert_eq!(
            frames_unlike_the_same_frame_alone(&frames),
            Vec::<usize>::new(),
            "the frames that differ from the same frame drawn alone under {kind}"
        );
    }
}

fn summed_in_a_loop(term: &str, mut body: Value) -> Value {
    body["sum"] = step("add@1", json!({"a": "sum", "b": term}));
    let from_nothing = json!({"sum": {"type": "f32", "init": 0}});
    step(
        "repeat@1",
        json!({"count": 1, "index": "trip", "accumulate": from_nothing, "body": body}),
    )
}

#[test]
fn a_shadow_follows_an_array_its_effect_reads() {
    let dir = folder("array");
    let sixtieth = 11_760_000;
    let set =
        |at: usize, value: f64| json!({"step": at, "changed": [[0, 1]], "values": [[0, [value]]]});
    let thins = json!({"type": "f64", "count": 1, "every": sixtieth, "linear": false, "steps": [set(0, 0.9), set(25, 0.1)]});
    let read = |index: &str| step("read@1", json!({"buf": "left", "i": index}));
    let once =
        json!({"first": step("const@1", json!({"value": 0, "type": "u32"})), "now": read("first")});
    let looped = json!({"all": summed_in_a_loop("now", json!({"now": read("trip")}))});
    for light in [sun(), spot()] {
        for (steps, alpha) in [(&once, "now"), (&looped, "all.sum")] {
            let kind = light["kind"].clone();
            let cutout = cutout_over_a_floor(&dir, light.clone());
            let mut read = under_an_effect(cutout, steps, &json!({"alpha": alpha}));
            read.doc["items"]["effect"]["params"]["inputs"] = json!({"left": {"type": "f32", "from": {"array": {"source": "game.left", "as": "f32", "count": 1}}, "default": 0}});
            read.doc["arrays"] = json!({"game.left": thins});
            let frames = film_and_each_frame_alone(&dir, &read);
            let [first, last] = [0, FRAMES_OF_A_FILM - 1].map(|k| picture(&frames[1][k]));
            assert_ne!(first, last, "the array thins the part under {kind}");
            assert_eq!(
                frames_unlike_the_same_frame_alone(&frames),
                Vec::<usize>::new(),
                "the frames that differ from the same frame drawn alone under {kind}, where the effect's alpha is {alpha}"
            );
        }
    }
}

fn gone_near_the_camera(how_far: &str, measured: Value) -> Value {
    let kept_small = |x: &str| step("clamp@1", json!({"x": x, "lo": -1000, "hi": 1000}));
    let mut steps = json!({
        "eye_at": step("camera@1", json!({"of": "position"})),
        "eye": kept_small("eye_at"),
        "place_at": step("position@1", json!({"space": "world"})),
        "place": kept_small("place_at"),
        "near": step("lt@1", json!({"a": how_far, "b": 9})),
        "gone": step("discard_if@1", json!({"cond": "near"})),
    });
    let own = steps.as_object_mut().expect("the steps");
    own.extend(measured.as_object().expect("how it measures").clone());
    steps
}

#[test]
fn a_lamps_shadow_follows_a_hole_that_follows_the_camera() {
    let dir = folder("camera-hole");
    let away = step("distance@1", json!({"a": "place", "b": "eye"}));
    let once = gone_near_the_camera("away", json!({"away": away}));
    let summed = summed_in_a_loop("away", json!({"away": away}));
    let looped = gone_near_the_camera("all.sum", json!({"all": summed}));
    for light in [spot(), point([1.2, 4.2, 2.2])] {
        for steps in [&once, &looped] {
            let opaque = json!({"base_color": [0.9, 0.9, 0.9, 1], "roughness": 1});
            let panel = of_leaf(cutout_over_a_floor(&dir, light.clone()), opaque);
            let holed = under_an_effect(panel, steps, &json!({"roughness": 1}));
            let moved = moving(holed, "items/cam/params/position/2", [6.0, 11.0]);
            let frames = film_and_each_frame_alone(&dir, &moved);
            assert_eq!(
                frames_unlike_the_same_frame_alone(&frames),
                Vec::<usize>::new(),
                "the frames that differ from the same frame drawn alone under {}, by {steps}",
                light["kind"]
            );
        }
    }
}

#[test]
fn a_hole_an_effect_cuts_inside_a_loop_is_in_its_shadow() {
    let dir = folder("hole-in-a-loop");
    let pairs = [sun(), spot()].map(|light| {
        let opaque = json!({"base_color": [0.9, 0.9, 0.9, 1], "roughness": 1});
        let panel = of_leaf(cutout_over_a_floor(&dir, light), opaque);
        let outside = cut_in_half_by_an_effect(panel);
        let mut inside = outside.clone();
        let steps = &mut inside.doc["items"]["effect"]["params"]["steps"];
        let cut = steps["cut"].take();
        steps["cut"] = summed_in_a_loop("across", json!({"gone": cut}));
        [inside, outside]
    });
    let changed: Vec<usize> = (lit(&dir, &pairs, &json!({})).iter())
        .map(Lit::pixels_changed)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    assert_eq!(
        changed,
        [0, 0],
        "pixels unlike the same hole cut outside a loop, under the sun and under a lamp"
    );
}

#[test]
fn a_net_close_to_a_wall_throws_its_shadow_at_every_level_the_wall_is_drawn_at() {
    let dir = folder("close-to-it");
    let rows: Vec<f64> = (0..=80).map(|k| f64::from(k) / 20.0 - 2.0).collect();
    let ribbons: Vec<Vec<f64>> = (0..40)
        .map(|k| f64::from(k) / 10.0 - 1.95)
        .map(|y| vec![y - 0.015, y + 0.015])
        .collect();
    let wall = written(&dir, over_a_wall(&[rows], uneven));
    let net = written(&dir, over_a_wall(&ribbons, |x, y| uneven(x, y) + 0.02));
    let coarse = leveled(&dir, &wall);
    let of = |name: &str, bands: Value, larger: usize| {
        let mut wall = mesh_scene(&dir, name, 24.0, larger);
        wall.doc["items"]["light"]["at"]["rot"] = json!([-30, 20, 0]);
        wall.doc["items"]["clay"]["params"]["double_sided"] = json!(true);
        wall.doc["items"]["solid0"]["lod"] = json!({"bands": bands, "margin": 0.2});
        wall.assets[&net] = json!(dir.join(format!("{net}.gltf")));
        add(&mut wall, "net", mesh(&net));
        with_shadow_maps(wall, &json!({"cascades": 4, "shadow_far": 60}))
    };
    let begun = json!([{"below_px": 95.2, "show": "proxy", "params": {"ratio": 0.002}}]);
    let scenes = [
        of(&coarse, json!([]), 1),
        of(&coarse, begun, 1),
        of(&wall, json!([]), 1),
        of(&wall, json!([]), LARGER),
    ];
    let mut frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let larger = frames.pop().expect("the larger picture").averaged_down();
    let drawn_as: Vec<(bool, usize)> = (frames.iter())
        .map(|frame| (frame.level > 1, frame.bands))
        .collect();
    assert_eq!(
        drawn_as,
        [(true, 1), (true, 2), (false, 1)],
        "whether a coarse level is drawn, and in how many bands"
    );
    let light_taken = |frame: &Lit| -> f64 { frame.taken().iter().sum() };
    let (taken, truly): (Vec<f64>, f64) = (
        frames.iter().map(light_taken).collect(),
        light_taken(&larger),
    );
    assert!(
        truly > 500.0 && (taken.iter()).all(|part| (0.85..1.25).contains(&(part / truly))),
        "the light a net's shadow takes from a coarse level, from that level's blend with a proxy as it begins and from the finest wall, in pixels of full light: {taken:?}, and {truly:.1} in a larger picture"
    );
}

#[test]
fn grooves_are_as_dark_in_a_small_picture_as_in_a_large_one() {
    let dir = folder("grooves");
    let wall = written(&dir, six_grooves());
    let larger = 8;
    let scenes = [1, larger].map(|scale| {
        let mut seen = mesh_scene(&dir, &wall, 6.0, 1);
        seen.size = [64, 48].map(|side| side * scale);
        seen.doc["items"]["cam"]["params"] = camera([1.0, 1.0, 6.0], 40.0)["params"].clone();
        seen.doc["items"]["light"]["at"]["rot"] = json!([54.5, 30.6, 0]);
        seen
    });
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let [small, large] = [0, 1].map(|k| frames[k].taken().iter().sum::<f64>());
    let truly = large / (larger * larger) as f64;
    assert!(
        truly > 100.0 && (0.9..1.1).contains(&(small / truly)),
        "the light the grooves' shadow takes from a picture of 64 by 48, in pixels of full light: {small:.1}, and {truly:.1} by a picture {larger} times as large"
    );
}

#[test]
fn a_flat_side_turned_from_the_sun_is_dark_however_its_corners_lean() {
    let dir = folder("shared-corners");
    let half = [0.6, 0.4, 0.5];
    let smooth_and_flat = |solid: Faces| {
        let flat = written(&dir, every_face_apart(&solid));
        [written(&dir, solid), flat]
    };
    let [one_a_side, four_a_side] =
        [1, 2].map(|across| smooth_and_flat(box_sharing_corners(half, across)));
    let column = smooth_and_flat(hexagonal_column(4));
    let beveled = with_bevels_of_another_material(&dir, half, 0.02);
    let views = [
        (&one_a_side, [-20, 40, 0], [-20, -100, 0], 150),
        (&one_a_side, [30, 70, 0], [-60, 200, 0], 150),
        (&one_a_side, [10, 25, 0], [-50, 30, 0], 150),
        (&four_a_side, [62, -35, 0], [-8, 65, 0], 500),
        (&column, [0, -30, 0], [0, 94, 0], 500),
        (&beveled, [0, 0, 0], [0, 94, 0], 500),
    ];
    let mut pairs = views.map(|(solid, turned, sun, _)| {
        solid
            .each_ref()
            .map(|name| turned_and_lit_from(mesh_scene(&dir, name, 6.0, 1), turned, sun))
    });
    let in_its_files_materials = pairs[5][0].doc["items"]["solid0"].as_object_mut();
    (in_its_files_materials.expect("the solid")).remove("material");
    let lit_where_it_should_be_dark = |frame: &Lit| {
        (frame.shadowed.iter().zip(&frame.bare))
            .filter(|(smooth, flat)| {
                **flat < SHARE_OF_FULL_LIGHT * frame.full() && **smooth > 0.05 * frame.full()
            })
            .count()
    };
    let lit = [json!({}), traced_with(32)].map(|how| {
        let frames = lit(&dir, &pairs, &how);
        (frames.iter().map(lit_where_it_should_be_dark)).collect::<Vec<usize>>()
    });
    let _ = std::fs::remove_dir_all(&dir);
    let few = |frames: &Vec<usize>| (frames.iter().zip(views)).all(|(px, (.., few))| *px < few);
    assert!(
        lit.iter().all(few),
        "pixels of the sides turned from the sun that are lit where the same solid with a normal a face is dark, live and in a final: {lit:?}"
    );
}

#[test]
fn a_shadow_goes_on_past_the_farthest_caster_on_a_floor_that_casts_none() {
    let mut from_above = camera([0.0, 6.0, 8.0], 40.0);
    from_above["params"]["target"] = json!([0, 0, -2]);
    let low_sun = sun_from([-18, 20, 0]);
    let mut floor = block([80.0, 0.1, 80.0], [0.0, -0.05, 0.0], 0.0);
    floor["cast_shadow"] = json!(false);
    let mut round = ball(48);
    round["at"]["pos"] = json!([0, 1.2, 1]);
    let glass = json!({"kind": "material@1", "params": {"base_color": [0.9, 0.3, 0.2, 1], "roughness": 0.1, "transmission": 1, "shadow": "colored"}});
    let policies = [
        ("an even filter", Value::Null, false),
        ("a wide filter", json!({"soft": {"method": "pcf"}}), false),
        ("a soft edge", json!({"soft": {"method": "pcss"}}), false),
        ("a tinted shadow", Value::Null, true),
    ];
    let shadows = policies.map(|(name, policy, tinted)| {
        let solids = [round.clone(), floor.clone()];
        let mut ends_by_itself = scene(from_above.clone(), low_sun.clone(), &policy, &solids);
        if tinted {
            add(&mut ends_by_itself, "glass", glass.clone());
            ends_by_itself.doc["items"]["solid0"]["material"] = json!("glass");
        }
        let ends_by_itself = with_shadow_maps(ends_by_itself, &json!({"colored": tinted}));
        (name, beside_one_told_how_far(ends_by_itself))
    });
    expect_whole_shadows(folder("past-the-casters"), shadows.into());
}

#[test]
fn a_shadow_on_the_farthest_wall_is_as_dark_as_one_nearer_the_camera() {
    let mut inside = camera([0.0, 1.4, 5.0], 40.0);
    inside["params"]["target"] = json!([0, 1.1, 0]);
    let low_sun = sun_from([-22, -35, 0]);
    let before_a_wall = [
        block([0.8, 1.0, 0.4], [0.0, 1.0, 0.0], 0.0),
        block([8.0, 4.5, 0.2], [0.0, 1.75, -1.1], 0.0),
    ];
    let room = scene(inside, low_sun, &Value::Null, &before_a_wall);
    let shadow = ("a box before a wall", beside_one_told_how_far(room));
    expect_whole_shadows(folder("on-the-farthest-wall"), vec![shadow]);
}

#[test]
fn a_large_array_throws_its_shadows_where_nothing_else_casts() {
    let mut camera = camera([0.0, 8.0, 14.0], 40.0);
    camera["params"]["target"] = json!([0, 0, -6]);
    let mut floor = block([80.0, 0.1, 80.0], [0.0, -0.05, 0.0], 0.0);
    floor["cast_shadow"] = json!(false);
    let mut post = block([0.5, 1.0, 0.5], [0.0; 3], 0.0);
    post["visible"] = json!(false);
    let (across, back) = (|k: i32| f64::from(k % 20), |k: i32| f64::from(k / 20));
    let places: Vec<[f64; 3]> = (0..300)
        .map(|k| [across(k) * 1.5 - 14.25, 0.5, 5.0 - back(k) * 1.5])
        .collect();
    let ids: Vec<usize> = (0..places.len()).collect();
    let array =
        json!({"of": ["solid1"], "ids": ids, "proto": vec![0; places.len()], "pos": places});
    let mut posts = scene(camera, sun(), &Value::Null, &[floor, post]);
    let array = json!({"kind": "instance@1", "params": array});
    add(&mut posts, "posts", array);
    let shadows = vec![("300 posts", beside_one_told_how_far(posts))];
    expect_whole_shadows(folder("a-large-array"), shadows);
}

fn three_hundred_birds_high_above(ground: &Scene, in_an_array: usize) -> Scene {
    let mut seen = ground.clone();
    let mut bird = block([0.25, 0.1, 0.25], [0.0; 3], 0.0);
    bird["visible"] = json!(false);
    add(&mut seen, "bird", bird);
    let places: Vec<[f64; 3]> = (0..300)
        .map(|k| {
            [
                f64::from(k % 20) * 0.4 - 3.8,
                80.0,
                f64::from(k / 20) * 0.4 + 11.3,
            ]
        })
        .collect();
    for (k, places) in places.chunks(in_an_array).enumerate() {
        let ids: Vec<usize> = (0..places.len()).collect();
        let array =
            json!({"of": ["bird"], "ids": ids, "proto": vec![0; places.len()], "pos": places});
        let array = json!({"kind": "instance@1", "params": array});
        add(&mut seen, &format!("birds{k}"), array);
    }
    seen
}

#[test]
fn birds_high_above_the_ground_throw_their_shadows_however_many_are_in_one_array() {
    let dir = folder("birds");
    let name = written(&dir, slab([60.0, 0.2, 60.0]));
    let from_above = [0.0, 14.0, 10.0];
    let views = [
        camera(from_above, 40.0),
        flat_camera(from_above, [0.0; 3], 12.0),
    ];
    let scenes = views.map(|camera| {
        let ground = Scene {
            assets: files(&dir, &[&name]),
            ..scene(camera, sun_from([-80, 0, 0]), &Value::Null, &[mesh(&name)])
        };
        [300, 150].map(|in_an_array| three_hundred_birds_high_above(&ground, in_an_array))
    });
    let frames = drawn(&dir, scenes.as_flattened());
    let _ = std::fs::remove_dir_all(&dir);
    let taken: Vec<Vec<f64>> = frames.iter().map(Lit::taken).collect();
    let views = ["with perspective", "without"];
    for (view, taken) in views.iter().zip(taken.as_chunks::<2>().0) {
        let [in_one, in_two] = taken;
        let shaded = in_two.iter().filter(|taken| **taken > 0.1).count();
        let lost = pixels_apart(in_one, in_two, 0.1);
        assert!(
            shaded > 5_000 && lost < 20,
            "{view}, one array of 300 birds loses {lost} of the {shaded} pixels two of 150 shade"
        );
    }
}

fn held_by_a_bone_and_standing_there(dir: &Path) -> [Scene; 2] {
    let panel = written(dir, slab([1.5, 0.05, 1.5]));
    let floor = written(dir, slab([30.0, 0.1, 30.0]));
    let held = on_a_bone_to_the_right(dir, &panel, 6.0);
    [(held, json!({"scene": 0}), 0), (panel, json!(0), 6)].map(|(name, node, across)| {
        let [mut panel, mut ground] = [&name, &floor].map(|name| mesh(name));
        panel["params"]["node"] = node;
        panel["at"]["pos"] = json!([across, 1.5, 0]);
        ground["cast_shadow"] = json!(false);
        let mut from_above = camera([6.0, 6.0, 6.0], 40.0);
        from_above["params"]["target"] = json!([6, 0, 0]);
        Scene {
            assets: files(dir, &[&name, &floor]),
            ..scene(from_above, sun(), &one_shadowed_lamp(), &[panel, ground])
        }
    })
}

fn under_each_light_in_each_view(scenes: &[Scene; 2]) -> Vec<(&'static str, [Scene; 2])> {
    let [mut bulb, mut lamp] = [point([6.0, 4.0, 0.5]), spot()];
    lamp["at"] = json!({"pos": [6, 4, 0], "rot": [-90, 0, 0]});
    bulb["params"]["range"] = json!(5);
    lamp["params"]["range"] = json!(5);
    let lights = [("a sun", sun()), ("a bulb", bulb), ("a lamp", lamp)];
    let shadows = lights.into_iter().flat_map(|(name, light)| {
        let lit = scenes
            .clone()
            .map(|scene| with_item(scene, "light", &light));
        let camera = flat_camera([6.0, 12.0, 12.0], [6.0, 0.0, 0.0], 8.0);
        let flat = lit.clone().map(|scene| with_item(scene, "cam", &camera));
        [(name, lit), (name, flat)]
    });
    shadows.collect()
}

#[test]
fn a_solid_its_bone_carries_off_throws_its_shadow_where_it_is() {
    let dir = folder("carried-off");
    let scenes = held_by_a_bone_and_standing_there(&dir);
    expect_whole_shadows(dir, under_each_light_in_each_view(&scenes));
}

#[test]
fn a_solid_an_effect_carries_off_throws_its_shadow_where_it_is() {
    let dir = folder("moved-off");
    let [_, mut there] = held_by_a_bone_and_standing_there(&dir);
    there.doc["items"]["solid0"]["material"] = json!("leaf");
    add(
        &mut there,
        "leaf",
        json!({"kind": "material@1", "params": {"roughness": 1}}),
    );
    let mut away = there.clone();
    away.doc["items"]["solid0"]["at"]["pos"][0] = json!(0);
    let scenes = [moved_by_an_effect(away, 6.0), there];
    expect_whole_shadows(dir, under_each_light_in_each_view(&scenes));
}

#[test]
fn a_solid_its_bone_carries_off_takes_its_shadow_along_in_a_film() {
    let dir = folder("carried-along");
    let [mut held, _] = held_by_a_bone_and_standing_there(&dir);
    held.doc["items"]["solid1"]["cast_shadow"] = json!(true);
    let held = with_shadow_maps(held, &json!({}));
    let slides = moving(held, "items/solid0/at/pos/2", [0.0, 1.0]);
    let frames = film_and_each_frame_alone(&dir, &slides);
    let _ = std::fs::remove_dir_all(&dir);
    assert_ne!(
        picture(&frames[1][0]),
        picture(&frames[1][FRAMES_OF_A_FILM - 1])
    );
    assert_eq!(
        frames_unlike_the_same_frame_alone(&frames),
        Vec::<usize>::new(),
        "the frames of the film that differ from the same frame drawn alone"
    );
}

fn beside_one_told_how_far(ends_by_itself: Scene) -> [Scene; 2] {
    let told_how_far = with_shadow_maps(ends_by_itself.clone(), &json!({"shadow_far": 60}));
    [ends_by_itself, told_how_far]
}

#[test]
fn a_coarse_level_of_a_beveled_coin_is_as_dark_on_its_far_side_as_the_finest_mesh() {
    let dir = folder("beveled");
    let coin = written(&dir, coin_with_a_bevel());
    let coarse = leveled(&dir, &coin);
    let pair = [&coarse, &coin].map(|name| {
        let coin = mesh_scene(&dir, name, 5.0, 1);
        turned_and_lit_from(coin, [50, 20, 0], [-35, 150, 0])
    });
    let frame = lit(&dir, &[pair], &json!({"lod": true})).remove(0);
    let _ = std::fs::remove_dir_all(&dir);
    assert!(frame.level > 0, "the coin draws its finest mesh");
    let too_light = (frame.shadowed.iter().zip(&frame.bare))
        .filter(|(level, finest)| *level - *finest > 0.05 * frame.full())
        .count();
    assert!(
        too_light < 3000,
        "{too_light} pixels of the coin's level {} are lighter than its finest mesh",
        frame.level
    );
}

#[test]
fn a_shadow_on_a_see_through_ball_stays_as_it_was_when_glass_comes_beside_it() {
    let mut ball = ball(24);
    ball["params"]["radius"] = json!(0.8);
    let cube = block([0.28; 3], [0.19, 1.08, 1.15], 0.0);
    let wall = block([6.0, 6.0, 0.1], [0.0, 0.0, -1.5], 0.0);
    let before = camera([0.0, 0.0, 5.0], 26.0);
    let solids = [ball, cube, wall];
    let mut alone = with_shadow_maps(scene(before, sun(), &Value::Null, &solids), &json!({}));
    add(
        &mut alone,
        "thin",
        json!({"kind": "material@1", "params": {"base_color": [0.7, 0.5, 0.35, 0.9], "roughness": 0.6, "alpha_mode": "blend"}}),
    );
    alone.doc["items"]["solid0"]["material"] = json!("thin");
    let mut beside = alone.clone();
    add(
        &mut beside,
        "clear",
        json!({"kind": "material@1", "params": {"roughness": 0.1, "transmission": 1}}),
    );
    add(
        &mut beside,
        "glass",
        json!({"kind": "ball@1", "params": {"radius": 0.15, "segments": 24}, "at": {"pos": [1.35, -0.7, 0]}, "material": "clear"}),
    );
    let dir = folder("beside-glass");
    let mut unshadowed = alone.clone();
    unshadowed.doc["items"]["light"]["params"]["shadow"] = json!(false);
    let pairs = [[alone.clone(), beside], [alone, unshadowed]];
    let frames = lit(&dir, &pairs, &json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    let inside_the_ball = |k: &usize| {
        let [x, y] = [k % SIZE[0], k / SIZE[0]].map(|c| c as f64 + 0.5);
        (x - SIZE[0] as f64 / 2.0).hypot(y - SIZE[1] as f64 / 2.0) < 52.0
    };
    let [moved, shaded] = [0, 1].map(|k| {
        let taken = frames[k].taken();
        (0..taken.len())
            .filter(inside_the_ball)
            .filter(|k| taken[*k].abs() > SHARE_OF_FULL_LIGHT)
            .count()
    });
    assert!(
        shaded > 500 && moved < FEW_PIXELS_ALONG_AN_EDGE,
        "a glass ball beside a see-through one changes {moved} of its pixels, {shaded} of them under a cube's shadow"
    );
}

#[test]
fn a_colored_shadow_follows_a_tint_that_reads_the_time() {
    let dir = folder("moving-tint");
    let solid = |color: [f64; 3]| step("const@1", json!({"value": color, "type": "vec3"}));
    let steps = json!({
        "now": step("t@1", json!({})),
        "warm": solid([1.0, 0.1, 0.1]),
        "cold": solid([0.1, 0.1, 1.0]),
        "tint": step("mix@1", json!({"a": "warm", "b": "cold", "t": "now"})),
    });
    let glass = json!({"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "transmission": 0.8, "shadow": "colored"});
    let pane = of_leaf(cutout_over_a_floor(&dir, sun()), glass);
    let tinted = under_an_effect(pane, &steps, &json!({"shadow_filter": "tint"}));
    let colored = with_shadow_maps(tinted, &json!({"colored": true}));
    let frames = film_and_each_frame_alone(&dir, &colored);
    let [first, last] = [0, FRAMES_OF_A_FILM - 1].map(|k| picture(&frames[1][k]));
    assert_ne!(first, last, "the tint moves");
    assert_eq!(
        frames_unlike_the_same_frame_alone(&frames),
        Vec::<usize>::new(),
        "the frames whose shadow has another tint than the same frame drawn alone"
    );
}

#[test]
fn a_final_of_a_leveled_solid_is_the_same_whatever_shadow_maps_its_sun_asks_for() {
    let dir = folder("traced-level");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let above = camera([0.0, 3.0, 7.0], 26.0);
    let traced = on_a_wide_floor(&dir, &leveled, above);
    let pair = [json!({"cascades": 1, "shadow_far": 150}), json!({})]
        .map(|maps| with_shadow_maps(traced.clone(), &maps));
    let mut how = traced_with(16);
    how["lod"] = json!(true);
    let frame = lit(&dir, &[pair], &how).remove(0);
    assert!(frame.level > 0, "the rock draws its finest mesh");
    let apart = (frame.shadowed.iter().zip(&frame.bare)).filter(|(a, b)| a != b);
    assert_eq!(
        apart.count(),
        0,
        "pixels of a final that the size of its sun's shadow maps moves"
    );
}

#[test]
fn a_rocks_hollows_keep_the_shadow_they_throw() {
    let dir = folder("hollows");
    let rock = written(&dir, bumpy_rock());
    let near = mesh_scene(&dir, &rock, NEAR_CAMERA, LARGER);
    let lit = drawn(&dir, &[near]).remove(0).averaged_down();
    let taken: f64 = lit.taken().into_iter().filter(|t| *t > 0.0).sum();
    let truly = SHADOW_MARCHED_ON_THE_ROCKS_FORMULA_FROM_THE_NEAR_CAMERA;
    assert!(
        (0.6 * truly..1.2 * truly).contains(&taken),
        "the rock's own shadow takes {taken:.1} pixels of full light, and its formula says {truly}"
    );
}

#[test]
fn a_leveled_rock_keeps_the_shadow_in_its_hollows() {
    let dir = folder("leveled-hollows");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let level = mesh_scene(&dir, &leveled, NEAR_CAMERA, 1);
    let finest = mesh_scene(&dir, &rock, NEAR_CAMERA, LARGER);
    let mut frames = drawn(&dir, &[level, finest]).into_iter();
    let level = frames.next().expect("the level's frame");
    let finest = frames.next().expect("the finest frame").averaged_down();
    assert!(level.level > 0, "the rock draws its finest mesh");
    let taken = taken_where_both_are_lit(&level, &finest);
    let truly: f64 = taken.iter().map(|[_, truly]| truly.max(0.0)).sum();
    let kept: f64 = (taken.iter())
        .map(|[taken, truly]| taken.min(*truly).max(0.0))
        .sum();
    assert!(
        kept > 0.5 * truly,
        "the rock's level {} keeps {kept:.1} of the {truly:.1} pixels of light its finest mesh's hollows lose",
        level.level
    );
}

#[test]
fn a_final_turns_a_ball_of_few_facets_dark_where_a_round_one_turns() {
    let traced = traced_with(64);
    let before = camera([0.0, 0.0, 5.0], 26.0);
    let cube = block([0.28; 3], [0.17, 0.65, 1.09], 0.0);
    let ceiling = block([3.0, 0.1, 3.0], [2.0, 1.65, 0.6], 0.0);
    let set_in_the_ceiling = json!({"kind": "light.area@1", "params": {"power": 2400, "range": 50, "size": [1, 1]}, "at": {"pos": [2, 1.6, 0.6], "rot": [-90, 0, 0]}});
    let pairs = [16, 32, 256].map(|segments| {
        let ball = ball(segments);
        [
            scene(
                before.clone(),
                sun(),
                &Value::Null,
                &[ball.clone(), cube.clone()],
            ),
            scene(before.clone(), sun(), &Value::Null, &[ball]),
        ]
    });
    let under_a_lamp = [16, 32, 256].map(|segments| {
        let solids = [ball(segments), ceiling.clone()];
        let under = scene(
            before.clone(),
            set_in_the_ceiling.clone(),
            &Value::Null,
            &solids,
        );
        [under.clone(), under]
    });
    let frames = lit(&folder("final"), &[pairs, under_a_lamp].concat(), &traced);
    let outline = 13f64.to_radians().tan().recip() * 0.2f64.asin().tan() * SIZE[1] as f64 / 2.0;
    let on_every_ball = |k: usize| {
        let [x, y] = [k % SIZE[0], k / SIZE[0]].map(|c| c as f64 + 0.5);
        (x - SIZE[0] as f64 / 2.0).hypot(y - SIZE[1] as f64 / 2.0) < 0.95 * outline
    };
    for (light, balls) in ["a sun", "a lamp set in a ceiling"]
        .iter()
        .zip(frames.as_chunks::<3>().0)
    {
        let round = &balls[2];
        for (segments, ball) in [16, 32].into_iter().zip(balls) {
            let too_dark = (ball.bare.iter().zip(&round.bare).enumerate())
                .filter(|(k, _)| on_every_ball(*k))
                .map(|(_, (light, round))| (round - light) / balls[2].full())
                .fold(0.0, f64::max);
            assert!(
                too_dark < SHARE_A_BALLS_FACETS_MAY_MOVE,
                "under {light} a final draws a ball of {segments} segments {:.1}% of the full light darker than a round one",
                100.0 * too_dark
            );
        }
    }
    for (segments, ball) in [16, 32].into_iter().zip(&frames) {
        let [few, many] = [ball, &frames[2]].map(Lit::pixels_in_shadow);
        assert!(
            many > 1000 && few.abs_diff(many) * 10 < many,
            "a cube darkens {few} pixels of a ball of {segments} segments, and {many} of a round one"
        );
    }
}
