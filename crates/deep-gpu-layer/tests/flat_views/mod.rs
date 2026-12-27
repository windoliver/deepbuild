use std::path::Path;

use serde_json::{json, Value};

use crate::meshes::*;
use crate::pictures::*;

#[test]
fn a_long_bar_throws_its_whole_shadow_in_a_flat_view() {
    let dir = folder("flat-and-long");
    let sizes = [[8.0, 0.4, 0.4], [20.0, 20.0, 0.2]];
    let [bar, wall] = sizes.map(|size| written(&dir, slab(size)));
    let as_a_box = block(sizes[1], [0.0, 0.0, -1.0], 0.0);
    let mut as_a_mesh = mesh(&wall);
    as_a_mesh["at"] = as_a_box["at"].clone();
    let camera = flat_camera([0.0, 0.0, 20.0], [0.0; 3], 12.0);
    let scenes = [as_a_mesh, as_a_box].map(|behind| Scene {
        assets: files(&dir, &[&bar, &wall]),
        ..scene(camera.clone(), sun(), &Value::Null, &[mesh(&bar), behind])
    });
    expect_whole_shadows(dir, vec![("a bar before a wall", scenes)]);
}

#[test]
fn a_flat_view_shows_the_whole_shadow_on_a_floor_that_lies_below_the_ground() {
    let dir = folder("below-the-ground");
    let wide = written(&dir, slab([40.0, 0.2, 40.0]));
    let standing_at = |height: f64| {
        let mut floor = mesh(&wide);
        floor["at"]["pos"] = json!([0, height - 0.1, 0]);
        floor["cast_shadow"] = json!(false);
        let block = block([1.0, 2.0, 1.0], [0.0, height + 1.0, 0.0], 0.0);
        let camera = flat_camera([0.0, height + 12.0, 12.0], [0.0, height, 0.0], 12.0);
        let low_sun = sun_from([-35, 40, 0]);
        Scene {
            assets: files(&dir, &[&wide]),
            ..scene(camera, low_sun, &Value::Null, &[floor, block])
        }
    };
    let [on_it, below] = [0.0, -3.0].map(standing_at);
    let told_how_far = with_shadow_maps(below.clone(), &json!({"shadow_far": 20}));
    let shadows = vec![
        ("a block 3 m below", [below, on_it.clone()]),
        ("the same under a sun told how far", [told_how_far, on_it]),
    ];
    expect_whole_shadows(dir, shadows);
}

#[test]
fn a_floor_far_wider_than_a_flat_view_leaves_the_shadows_on_it_sharp() {
    let dir = folder("wide-floor");
    let wide = written(&dir, slab([400.0, 0.2, 400.0]));
    let mut floor = mesh(&wide);
    floor["at"]["pos"] = json!([0, -0.1, 0]);
    let [near, middle, far] = [[-3.0, -2.0], [0.0, 0.0], [2.5, 1.5]]
        .map(|[x, z]| block([0.1, 1.0, 0.1], [x, 0.5, z], 0.0));
    let camera = flat_camera([14.0; 3], [0.0; 3], 6.0);
    let casting = Scene {
        assets: files(&dir, &[&wide]),
        ..scene(camera, sun(), &Value::Null, &[floor, near, middle, far])
    };
    let mut alone = casting.clone();
    alone.doc["items"]["solid0"]["cast_shadow"] = json!(false);
    let frames = drawn(&dir, &[casting, alone]);
    let _ = std::fs::remove_dir_all(&dir);
    let [beside_a_wide_caster, alone] = [0, 1].map(|k: usize| frames[k].taken());
    let of_the_posts = alone.iter().filter(|light| **light > 0.1).count();
    let other = pixels_apart(&beside_a_wide_caster, &alone, 0.1);
    assert!(
        of_the_posts > 100 && other < 5,
        "{other} of the {of_the_posts} pixels in the posts' shadows differ once the floor casts one too"
    );
}

fn tower_on_a_wide_floor(dir: &Path) -> Scene {
    let sizes = [[400.0, 0.2, 400.0], [1.0, 6.0, 1.0]];
    let names = sizes.map(|size| written(dir, slab(size)));
    let [mut floor, mut tower] = names.each_ref().map(|name| mesh(name));
    floor["at"]["pos"] = json!([0, -0.1, 0]);
    tower["at"]["pos"] = json!([1, 3, -1]);
    let camera = flat_camera([14.0; 3], [0.0; 3], 12.0);
    Scene {
        assets: files(dir, &names.each_ref()),
        ..scene(camera, sun(), &Value::Null, &[floor, tower])
    }
}

#[test]
fn a_towers_shadow_keeps_its_edges_while_a_flat_view_pans_over_a_wide_floor() {
    let dir = folder("pan");
    let still = tower_on_a_wide_floor(&dir);
    let pans = [0, 20, 40, 60, 80];
    let panned = pans.map(|pixels| {
        let across = 12.0 * f64::from(pixels) / SIZE[0] as f64 * 0.5f64.sqrt();
        let from = [14.0 + across, 14.0, 14.0 - across];
        let camera = flat_camera(from, [across, 0.0, -across], 12.0);
        with_item(still.clone(), "cam", &camera)
    });
    let taken: Vec<Vec<f64>> = drawn(&dir, &panned).iter().map(Lit::taken).collect();
    let _ = std::fs::remove_dir_all(&dir);
    let changed = [1, 2, 3, 4].map(|k| {
        let behind = pans[k] as usize;
        (0..taken[k].len())
            .filter(|px| px % SIZE[0] + behind < SIZE[0])
            .filter(|px| (taken[k][*px] - taken[0][px + behind]).abs() > 0.05)
            .count()
    });
    let of_the_tower = taken[0].iter().filter(|light| **light > 0.5).count();
    assert!(
        of_the_tower > 500 && changed.iter().all(|px| *px < 10),
        "of the {of_the_tower} pixels in the tower's shadow, those that change while the view pans: {changed:?}"
    );
}

#[test]
fn a_backdrop_that_takes_no_shadow_leaves_a_towers_shadow_in_a_flat_view_sharp() {
    let dir = folder("backdrop");
    let alone = tower_on_a_wide_floor(&dir);
    let mut before_a_backdrop = alone.clone();
    let around_it_all = written(&dir, slab([1000.0; 3]));
    let mut backdrop = mesh(&around_it_all);
    backdrop["cast_shadow"] = json!(false);
    backdrop["receive_shadow"] = json!(false);
    add(&mut before_a_backdrop, "backdrop", backdrop);
    before_a_backdrop.assets[&around_it_all] = json!(dir.join(format!("{around_it_all}.gltf")));
    let frames = drawn(&dir, &[alone, before_a_backdrop]);
    let _ = std::fs::remove_dir_all(&dir);
    let [alone, before_a_backdrop] = [0, 1].map(|k: usize| frames[k].taken());
    let of_the_tower = alone.iter().filter(|light| **light > 0.5).count();
    let changed = pixels_apart(&alone, &before_a_backdrop, 0.05);
    assert!(
        of_the_tower > 500 && changed < 10,
        "{changed} of the {of_the_tower} pixels in the tower's shadow change before a backdrop"
    );
}

#[test]
fn a_ball_in_a_flat_view_takes_no_stripes_from_a_map_that_is_long_one_way() {
    let dir = folder("long-map");
    let up_the_map = [-2.9, 4.0, -6.3];
    let [above, below] =
        [1.0, -1.0].map(|way| block([0.2; 3], up_the_map.map(|side| side * way), 0.0));
    let solids = [ball(48), above, below];
    let camera = flat_camera([0.0, 0.0, 20.0], [0.0; 3], 3.0);
    let seen = scene(camera, sun(), &Value::Null, &solids);
    let striped = drawn(&dir, &[seen])[0].pixels_changed();
    let _ = std::fs::remove_dir_all(&dir);
    assert!(
        striped == 0,
        "{striped} pixels of a ball are darkened by the ball itself"
    );
}

#[test]
fn low_steps_keep_their_shadows_in_a_flat_view_of_a_ground_hundreds_of_metres_thick() {
    let dir = folder("thick-ground");
    let steps = [
        block([0.8, 0.03, 0.5], [0.2, 0.015, 0.8], 0.0),
        block([0.8, 0.06, 0.5], [0.2, 0.03, -0.4], 0.0),
        block([0.15, 1.0, 0.15], [-1.2, 0.5, 0.0], 0.0),
    ];
    let on_a_ground = |thick: f64| {
        let (mut points, faces) = slab([6000.0, thick, 6000.0]);
        points.iter_mut().for_each(|p| p[1] -= thick / 2.0);
        let ground = written(&dir, (points, faces));
        let solids = [&[mesh(&ground)][..], &steps[..]].concat();
        let camera = flat_camera([10.0, 14.0, 10.0], [0.0; 3], 4.0);
        Scene {
            assets: files(&dir, &[&ground]),
            ..scene(camera, sun_from([-20, 50, 0]), &Value::Null, &solids)
        }
    };
    let frames = drawn(&dir, &[900.0, 0.2].map(on_a_ground));
    let _ = std::fs::remove_dir_all(&dir);
    let [thick, thin] = [0, 1].map(|k: usize| frames[k].taken());
    let of_the_steps = thin.iter().filter(|light| **light > 0.1).count();
    let changed = pixels_apart(&thick, &thin, 0.1);
    assert!(
        of_the_steps > 500 && changed < 10,
        "{changed} of the {of_the_steps} pixels in the steps' shadows differ once the ground is 900 m thick"
    );
}

#[test]
fn a_yard_in_the_shade_of_a_wall_shows_no_line_of_light_under_a_wide_sun() {
    let dir = folder("yard-in-the-shade");
    let sizes = [[80.0, 0.4, 80.0], [1.0, 40.0, 80.0]];
    let names = sizes.map(|size| written(&dir, slab(size)));
    let [mut floor, mut wall] = names.each_ref().map(|name| mesh(name));
    floor["at"]["pos"] = json!([0, -0.2, 0]);
    wall["at"]["pos"] = json!([-12, 20, 0]);
    let cars = [-8.0, -4.0, 0.0, 4.0, 8.0].map(|z| block([1.0, 1.0, 2.0], [0.0, 0.5, z], 0.0));
    let mut wide_sun = sun_from([-45, -90, 0]);
    wide_sun["params"]["angle"] = json!(2);
    let solids = [&[floor, wall][..], &cars[..]].concat();
    let soft = json!({"soft": {"method": "pcss"}});
    let camera = flat_camera([14.0, 14.0, 10.0], [0.0; 3], 20.0);
    let seen = Scene {
        assets: files(&dir, &names.each_ref()),
        ..scene(camera, wide_sun, &soft, &solids)
    };
    let yard = drawn(&dir, &[seen]).remove(0);
    let _ = std::fs::remove_dir_all(&dir);
    let shaded = yard.pixels_in_shadow();
    let some = 0.02 * yard.full();
    let lit = yard.shadowed.iter().filter(|light| **light > some).count();
    assert!(
        shaded > 30_000 && lit == 0,
        "{lit} pixels are lit in a yard of which {shaded} pixels lie in a wall's shade"
    );
}

#[test]
fn a_penumbra_reaches_into_a_flat_view_from_a_wall_beside_it() {
    let dir = folder("beside-the-picture");
    let sizes = [[60.0, 0.002, 60.0], [1.0, 6.0, 40.0], [0.4, 3.0, 0.4]];
    let names = sizes.map(|size| written(&dir, slab(size)));
    let [mut floor, mut wall, mut post] = names.each_ref().map(|name| mesh(name));
    floor["cast_shadow"] = json!(false);
    wall["at"]["pos"] = json!([-8, 3, 0]);
    post["at"]["pos"] = json!([1, 1.5, 0]);
    let mut wide_sun = sun_from([-60, -90, 0]);
    wide_sun["params"]["angle"] = json!(4);
    let soft = json!({"soft": {"method": "pcss"}});
    let camera = flat_camera([0.0, 30.0, 0.01], [0.0; 3], 8.0);
    let seen = Scene {
        assets: files(&dir, &names.each_ref()),
        ..scene(camera, wide_sun, &soft, &[floor, wall, post])
    };
    let taken = drawn(&dir, &[seen])[0].taken();
    let _ = std::fs::remove_dir_all(&dir);
    let far_from_the_post = SIZE[1] / 4;
    let at_the_edge = taken.iter().step_by(SIZE[0]).take(far_from_the_post);
    let share = at_the_edge.sum::<f64>() / far_from_the_post as f64;
    assert!(
        share > 0.15,
        "a wall whose penumbra ends inside the picture takes {share:.2} of the light at the picture's edge"
    );
}

fn joined(solids: &[(Faces, [f64; 3])]) -> Faces {
    let mut whole: Faces = (Vec::new(), Vec::new());
    for ((points, faces), at) in solids {
        let before = whole.0.len();
        let moved = points.iter().map(|p| [0, 1, 2].map(|k| p[k] + at[k]));
        whole.0.extend(moved);
        let faces = faces.iter().map(|face| face.map(|corner| corner + before));
        whole.1.extend(faces);
    }
    whole
}

#[test]
fn a_block_far_above_or_far_below_a_yard_throws_its_whole_shadow_in_a_flat_view() {
    let dir = folder("far-from-the-yard");
    let turned: [i32; 3] = [-50, 30, 0];
    let [down, around, _] = turned.map(|degrees| f64::from(degrees).to_radians());
    let to_the_sun = [
        down.cos() * around.sin(),
        -down.sin(),
        down.cos() * around.cos(),
    ];
    let yard = block([1.0; 3], [0.0, 0.5, 0.0], 0.0);
    let shadows = [("far above", 300.0), ("far below", -300.0)].map(|(name, up)| {
        let [x, y, z] = to_the_sun.map(|side| side * up / to_the_sun[1]);
        let terrace = [
            ([8.0, 0.2, 8.0], [x, y - 0.1, z]),
            ([1.0, 2.0, 1.0], [x, y + 1.05, z]),
        ];
        let as_one_mesh = written(&dir, joined(&terrace.map(|(size, at)| (slab(size), at))));
        let as_boxes = terrace.map(|(size, at)| block(size, at, 0.0));
        let camera = flat_camera([x + 6.0, y + 14.0, z + 9.0], [x, y, z], 8.0);
        let seen = [vec![mesh(&as_one_mesh)], as_boxes.to_vec()].map(|terrace| Scene {
            assets: files(&dir, &[&as_one_mesh]),
            ..scene(
                camera.clone(),
                sun_from(turned),
                &Value::Null,
                &[&[yard.clone()][..], &terrace[..]].concat(),
            )
        });
        (name, seen)
    });
    expect_whole_shadows(dir, shadows.into());
}

fn ground_with_hills_around_it() -> Faces {
    let place = |k: usize| 600.0 * (k as f64 / 60.0 - 0.5);
    let points = (0..61 * 61).map(|k| {
        let [x, z] = [k % 61, k / 61].map(place);
        [x, (0.6 * (x.hypot(z) - 120.0)).clamp(0.0, 90.0), z]
    });
    let faces = (0..60 * 60).flat_map(|k| {
        let [a, b] = [0, 61].map(|row| k / 60 * 61 + k % 60 + row);
        [[a, b, a + 1], [a + 1, b, b + 1]]
    });
    (points.collect(), faces.collect())
}

#[test]
fn a_flat_views_map_coarsens_in_small_steps_while_the_view_zooms_out() {
    let dir = folder("zoom");
    let names =
        [ground_with_hills_around_it(), slab([40.0, 4.0, 0.4])].map(|faces| written(&dir, faces));
    let [ground, mut wall] = names.each_ref().map(|name| mesh(name));
    wall["at"]["pos"] = json!([0, 2, 0]);
    let camera = flat_camera([21.6, 50.5, 28.0], [12.0, 0.0, -3.0], 8.0);
    let still = scene(
        camera,
        sun_from([-44, 16, 0]),
        &Value::Null,
        &[ground, wall],
    );
    let zoom = moving(
        with_shadow_maps(still, &json!({})),
        "items/cam/params/view_width",
        [8.0, 24.0],
    );
    let file = dir.join("zoom.json");
    std::fs::write(&file, zoom.doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(&zoom.doc);
    let film = json!({"call": "view3d", "doc": file, "look": look, "size": SIZE, "fps": 24, "frames": 24, "capture": "every",
                      "targets": ["final"], "cascades": true, "assets": files(&dir, &names.each_ref())});
    let reply = answers(&dir, &[film]).remove(0);
    let _ = std::fs::remove_dir_all(&dir);
    let frames = reply["frames"].as_array().expect("the film's frames");
    let texels: Vec<f64> = (frames.iter())
        .map(|frame| {
            let maps = frame["cascades"]["maps"].as_array().expect("its maps");
            maps[maps.len() - 1]["texel_m"].as_f64().expect("a texel")
        })
        .collect();
    let largest_step = (texels.windows(2).map(|pair| pair[1] / pair[0])).fold(0.0, f64::max);
    assert!(
        texels.len() == 24 && largest_step < 1.2,
        "a texel of the map grows {largest_step:.2} times in one frame of a zoom: {texels:.4?}"
    );
}

fn fog_cells() -> Value {
    json!({"froxels": {"cells": [160, 90], "slices": 64, "range": 100}})
}

fn light_shafts() -> Value {
    json!({"shafts": {"lights": ["light"]}})
}

fn in_misty_air(mut seen: Scene, lit_by: &Value) -> Scene {
    let dark = json!([0.02, 0.03, 0.05]);
    let mut air = json!({"top": [0.02, 0.03, 0.05, 1], "low": [0.02, 0.03, 0.05, 1], "ambient_top": dark, "ambient_low": dark,
                         "fog": [0.6, 0.7, 0.8, 1], "fog_density": 0.02});
    (air.as_object_mut().expect("the air")).extend(lit_by.as_object().expect("its light").clone());
    add(&mut seen, "sky", json!({"kind": "sky@1", "params": air}));
    seen
}

fn an_awning_in_misty_air(dir: &Path, awning: Value, name: &String, middle: f64) -> Scene {
    let above_the_picture = block([4.0, 0.5, 4.0], [-9.0, 8.0, 0.0], 0.0);
    let table = block([8.0, 0.5, 4.0], [10.0, 1.0, 0.0], 0.0);
    let camera = flat_camera([0.0, middle, 40.0], [0.0, middle, 0.0], 48.0);
    let solids = [above_the_picture, table, awning];
    Scene {
        assets: files(dir, &[name]),
        ..scene(camera, sun_from([-81, 50, 0]), &Value::Null, &solids)
    }
}

fn shade_in_misty_air(name: &str, lit_by: &Value, middle: f64) -> [Lit; 2] {
    let dir = folder(name);
    let mesh_of_it = written(&dir, slab([16.0, 0.3, 5.0]));
    let as_a_box = block([16.0, 0.3, 5.0], [11.0, 6.0, 0.0], 0.0);
    let mut as_a_mesh = mesh(&mesh_of_it);
    as_a_mesh["at"] = as_a_box["at"].clone();
    let with_and_without_its_shadow = [as_a_mesh, as_a_box].map(|awning| {
        [true, false].map(|casts| {
            let mut awning = awning.clone();
            awning["cast_shadow"] = json!(casts);
            let seen = an_awning_in_misty_air(&dir, awning, &mesh_of_it, middle);
            with_shadow_maps(in_misty_air(seen, lit_by), &json!({}))
        })
    });
    let frames = lit(&dir, &with_and_without_its_shadow, &json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    frames.try_into().ok().expect("two pictures")
}

#[test]
fn an_awning_throws_its_whole_shade_into_the_fog_of_a_flat_view_that_shows_it_or_only_air() {
    for (view, middle) in [("the awning", -11.0), ("only air", -18.5)] {
        let [of_a_mesh, of_a_box] =
            shade_in_misty_air("shade-in-fog", &fog_cells(), middle).map(|lit| lit.taken());
        let shade = of_a_box.iter().filter(|light| **light > 0.02).count();
        let changed = pixels_apart(&of_a_mesh, &of_a_box, 0.02);
        assert!(
            shade > 6_000 && changed < 100,
            "in a view of {view}, {changed} of the {shade} pixels in its shade differ once it is a mesh"
        );
    }
}

#[test]
fn shade_from_above_the_picture_falls_through_the_air_far_behind_all_it_shows() {
    let dir = folder("far-air");
    let size = [16.0, 0.3, 5.0];
    let name = written(&dir, slab(size));
    let as_a_box = block(size, [4.0, -95.0, 0.0], 0.0);
    let mut as_a_mesh = mesh(&name);
    as_a_mesh["at"] = as_a_box["at"].clone();
    let far =
        json!({"froxels": {"cells": [160, 90], "slices": 64, "range": 160}, "fog_density": 0.01});
    let pairs = [as_a_mesh, as_a_box].map(|awning| {
        [true, false].map(|casts| {
            let mut above_the_picture = block([12.0, 3.0, 12.0], [0.0, -45.0, 0.0], 0.0);
            above_the_picture["cast_shadow"] = json!(casts);
            let camera = flat_camera([0.0, -100.0, 40.0], [0.0, -100.0, 0.0], 48.0);
            let from_behind = sun_from([-45, 0, 0]);
            let solids = [above_the_picture, awning.clone()];
            let seen = Scene {
                assets: files(&dir, &[&name]),
                ..scene(camera, from_behind, &Value::Null, &solids)
            };
            with_shadow_maps(in_misty_air(seen, &far), &json!({}))
        })
    });
    let frames = lit(&dir, &pairs, &json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    let [beside_a_mesh, beside_a_box] = [&frames[0], &frames[1]].map(Lit::taken);
    let shade = beside_a_box.iter().filter(|light| **light > 0.01).count();
    let changed = pixels_apart(&beside_a_mesh, &beside_a_box, 0.01);
    assert!(
        shade > 6_000 && changed < 100,
        "{changed} of the {shade} pixels in the shade of what stands above differ once the awning in view is a mesh"
    );
}

#[test]
fn light_shafts_fill_the_open_air_of_a_flat_view_and_leave_an_awnings_whole_shade() {
    let [of_a_mesh, of_a_box] = shade_in_misty_air("open-air", &light_shafts(), -11.0);
    let without_light = (of_a_mesh.shadowed.iter().chain(&of_a_box.shadowed))
        .filter(|light| light.is_nan() || **light <= 0.0)
        .count();
    assert_eq!(without_light, 0, "pixels of open air hold no light");
    let [of_a_mesh, of_a_box] = [of_a_mesh, of_a_box].map(|lit| lit.taken());
    let shade = of_a_box.iter().filter(|light| **light > 0.002).count();
    let changed = pixels_apart(&of_a_mesh, &of_a_box, 0.002);
    assert!(
        shade > 6_000 && changed < 200,
        "{changed} of the {shade} pixels an awning darkens in the air differ once it is a mesh"
    );
}

#[test]
fn a_fence_on_a_wide_ground_keeps_its_fine_shadow_where_the_air_shows_light() {
    let dir = folder("misty-yard");
    let posts = (-6..=6).map(|k| (slab([0.09, 1.3, 0.09]), [f64::from(k), 0.65, 0.0]));
    let rails = [0.45, 1.05].map(|y| (slab([12.4, 0.08, 0.04]), [0.0, y, 0.07]));
    let fence = joined(&posts.chain(rails).collect::<Vec<_>>());
    let names = [ground_with_hills_around_it(), fence].map(|faces| written(&dir, faces));
    let yard = |lit_by: &Value, [ground_casts, fence_casts]: [bool; 2]| {
        let [mut ground, mut fence] = names.each_ref().map(|name| mesh(name));
        ground["cast_shadow"] = json!(ground_casts);
        fence["cast_shadow"] = json!(fence_casts);
        let camera = flat_camera([6.0, 14.0, 13.0], [0.0; 3], 9.0);
        let light = sun_from([-40, 45, 0]);
        let seen = Scene {
            assets: files(&dir, &names.each_ref()),
            ..scene(camera, light, &Value::Null, &[ground, fence])
        };
        with_shadow_maps(in_misty_air(seen, lit_by), &json!({}))
    };
    let pairs = [fog_cells(), light_shafts()].map(|lit_by| {
        [true, false].map(|ground_casts| {
            [true, false].map(|fence_casts| yard(&lit_by, [ground_casts, fence_casts]))
        })
    });
    let frames = lit(&dir, &pairs.concat(), &json!({}));
    let _ = std::fs::remove_dir_all(&dir);
    for (air, frames) in ["fog", "light shafts"]
        .iter()
        .zip(frames.as_chunks::<2>().0)
    {
        let [on_a_wide_caster, alone] = frames.each_ref().map(Lit::taken);
        let shade = alone.iter().filter(|light| **light > 0.25).count();
        let other = pixels_apart(&on_a_wide_caster, &alone, 0.25);
        assert!(
            shade > 1_000 && other < shade / 10,
            "in {air}, {other} of the {shade} pixels in a fence's shadow differ once the ground casts one too"
        );
    }
}

#[test]
fn a_mountain_far_away_shades_half_a_yard_and_leaves_its_kerbs_their_shadows() {
    let dir = folder("mountain");
    let yard = [
        ([40.0, 0.2, 40.0], [0.0, -0.1, 0.0]),
        ([1.5, 0.1, 0.3], [1.6, 0.05, 0.6]),
        ([1.5, 0.2, 0.3], [1.8, 0.1, -0.8]),
        ([0.15, 0.6, 0.15], [3.0, 0.3, 0.0]),
    ];
    let camera = flat_camera([6.0, 20.0, 12.0], [0.0; 3], 8.0);
    let scenes = [40.0, 4000.0].map(|away| {
        let high = 0.55 * away;
        let mountain = (
            [2.0 * away, high, 0.2 * away],
            [-away, 0.5 * high, 1.1 * away],
        );
        let solids = [&yard[..], &[mountain]].concat();
        let as_one_mesh = joined(
            &solids
                .iter()
                .map(|(size, at)| (slab(*size), *at))
                .collect::<Vec<_>>(),
        );
        let land = written(&dir, as_one_mesh);
        Scene {
            assets: files(&dir, &[&land]),
            ..scene(
                camera.clone(),
                sun_from([-20, 0, 0]),
                &Value::Null,
                &[mesh(&land)],
            )
        }
    });
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    let [near, far] = [0, 1].map(|k: usize| frames[k].taken());
    let shaded = near.iter().filter(|light| **light > 0.1).count();
    let changed = pixels_apart(&near, &far, 0.1);
    assert!(
        shaded > 20_000 && changed < 50,
        "{changed} of the {shaded} pixels in the shade differ once the mountain stands 4 km away"
    );
}

#[test]
fn posts_on_a_high_roof_and_in_the_street_below_it_keep_their_shadows_in_a_flat_view() {
    let dir = folder("roof-and-street");
    let post = [0.6, 4.0, 0.6];
    let town = joined(&[
        (slab([60.0, 0.2, 60.0]), [0.0, -0.1, 0.0]),
        (slab([6.0, 300.0, 9.0]), [-3.0, 150.0, 0.0]),
        (slab(post), [-2.5, 302.0, 0.5]),
        (slab(post), [3.0, 2.0, 0.5]),
    ]);
    let name = written(&dir, town);
    let mut from_above = flat_camera([0.0, 340.0, 0.01], [0.0; 3], 12.0);
    from_above["params"]["far"] = json!(1000);
    let sun = sun_from([-83, 50, 0]);
    let seen = Scene {
        assets: files(&dir, &[&name]),
        ..scene(from_above, sun, &Value::Null, &[mesh(&name)])
    };
    let taken = drawn(&dir, &[seen])[0].taken();
    let _ = std::fs::remove_dir_all(&dir);
    let shaded = |on_the_left: bool| {
        (taken.iter().enumerate())
            .filter(|(px, light)| (px % SIZE[0] < SIZE[0] / 2) == on_the_left && **light > 0.3)
            .count()
    };
    let [on_the_roof, in_the_street] = [true, false].map(shaded);
    assert!(
        in_the_street > 50 && on_the_roof.abs_diff(in_the_street) < 10,
        "a post's shadow covers {on_the_roof} pixels on the roof and {in_the_street} in the street"
    );
}

fn dark_and_half_dark_at_the_far_and_sunny_end(name: &str, policy: &Value) -> [[usize; 2]; 2] {
    let dir = folder(name);
    let sizes = [[60.0, 0.2, 60.0], [30.0, 220.0, 1.0]];
    let names = sizes.map(|size| written(&dir, slab(size)));
    let [mut ground, mut wall_behind_the_camera] = names.each_ref().map(|name| mesh(name));
    ground["at"]["pos"] = json!([0, -0.1, 0]);
    wall_behind_the_camera["at"]["pos"] = json!([15, 109, 300]);
    let solids = [ground, wall_behind_the_camera];
    let camera = flat_camera([0.0, 7.0, 40.0], [0.0; 3], 8.0);
    let seen = Scene {
        assets: files(&dir, &names.each_ref()),
        ..scene(camera, sun_from([-20, 0, 0]), policy, &solids)
    };
    let taken = drawn(&dir, &[seen])[0].taken();
    let _ = std::fs::remove_dir_all(&dir);
    let all_the_sun = taken.iter().copied().fold(0.0, f64::max);
    [5..35, 145..175].map(|rows| {
        let there = &taken[rows.start * SIZE[0]..rows.end * SIZE[0]];
        [0.9..1.1, 0.1..0.9].map(|share| {
            let takes = |taken: &&f64| share.contains(&(*taken / all_the_sun));
            there.iter().filter(takes).count()
        })
    })
}

#[test]
fn a_wall_far_behind_the_camera_throws_a_sharp_shadow_into_a_flat_view() {
    let ends = dark_and_half_dark_at_the_far_and_sunny_end("behind-the-camera", &Value::Null);
    let sharp = |[dark, half_dark]: &[usize; 2]| *dark > 3_300 && *half_dark < 30;
    assert!(
        ends.iter().all(sharp),
        "in 30 rows at each end of the wall's shadow, pixels in the dark and half dark: {ends:?}"
    );
}

#[test]
fn a_far_walls_shadow_has_as_soft_an_edge_at_the_sunny_end_of_a_flat_view_as_at_the_other() {
    let soft = json!({"soft": {"method": "pcss"}});
    let ends = dark_and_half_dark_at_the_far_and_sunny_end("soft-all-along", &soft);
    let [far_end, sunny_end] = ends.map(|[_, half_dark]| half_dark);
    assert!(
        far_end > 60 && sunny_end.abs_diff(far_end) * 10 < far_end,
        "{sunny_end} pixels are half dark at the sunny end of the edge, {far_end} at the other"
    );
}

#[test]
fn a_soft_shadows_edge_is_whole_where_a_flat_views_second_map_ends() {
    let dir = folder("soft-to-the-rim");
    let sizes = [[600.0, 0.4, 600.0], [120.0, 6.0, 0.3]];
    let names = sizes.map(|size| written(&dir, slab(size)));
    let soft = json!({"soft": {"method": "pcss", "max_penumbra": 64}});
    let heights = [12.12, 12.48];
    let scenes = heights.map(|height| {
        let [mut floor, mut hanging_wall] = names.each_ref().map(|name| mesh(name));
        floor["at"]["pos"] = json!([0, -0.2, 0]);
        floor["cast_shadow"] = json!(false);
        hanging_wall["at"]["pos"] = json!([0, height + 3.0, 0]);
        let edge = -height / 35f64.to_radians().tan();
        let camera = flat_camera([0.0, 55.92, edge + 21.74], [0.0, 0.0, edge], 4.0);
        let solids = [floor, hanging_wall];
        Scene {
            assets: files(&dir, &names.each_ref()),
            ..scene(camera, sun_from([-35, 0, 0]), &soft, &solids)
        }
    });
    let frames = drawn(&dir, &scenes);
    let _ = std::fs::remove_dir_all(&dir);
    for (height, frame) in heights.iter().zip(&frames) {
        let taken = frame.taken();
        let rows: Vec<f64> = (taken.chunks(SIZE[0]))
            .map(|row| row.iter().sum::<f64>() / SIZE[0] as f64)
            .collect();
        let in_the_dark = rows.iter().copied().fold(0.0, f64::max);
        let steps = rows.windows(2).map(|pair| (pair[1] - pair[0]).abs());
        let largest = steps.fold(0.0, f64::max) / in_the_dark;
        assert!(
            in_the_dark > 0.3 && largest < 0.1,
            "from a wall {height} m up, the soft edge jumps by {largest:.3} of the light in one row"
        );
    }
}

#[test]
fn a_towers_shadow_falls_on_the_cut_face_of_a_block_in_a_flat_view() {
    let dir = folder("cut-face");
    let sizes = [[20.0, 24.0, 20.0], [1.0, 30.0, 20.0]];
    let names = sizes.map(|size| written(&dir, slab(size)));
    let [cut_open, mut tower] = names.each_ref().map(|name| mesh(name));
    tower["at"]["pos"] = json!([14, 15, 10]);
    let planes = json!([{"normal": [0, 1, 0], "offset": 1}]);
    let cut = json!({"class": "document", "planes": planes, "applies_to": ["solid0"], "cap": {"role": "sand"}, "cap_light": "lit"});
    let from_outside_and_inside_the_block = [20.0, 5.0].map(|height| {
        let camera = flat_camera([0.0, height, 0.01], [0.0; 3], 8.0);
        let solids = [cut_open.clone(), tower.clone()];
        let light = sun_from([-45, 90, 0]);
        let mut seen = Scene {
            assets: files(&dir, &names.each_ref()),
            ..scene(camera, light, &Value::Null, &solids)
        };
        let cut = json!({"kind": "cutaway@1", "params": cut});
        add(&mut seen, "cut", cut);
        seen
    });
    let shaded: Vec<usize> = (drawn(&dir, &from_outside_and_inside_the_block).iter())
        .map(Lit::pixels_in_shadow)
        .collect();
    let _ = std::fs::remove_dir_all(&dir);
    let half = SIZE[0] * SIZE[1] / 2;
    assert!(
        shaded.iter().all(|shaded| shaded.abs_diff(half) < half / 50),
        "from outside and inside a block, a tower shades {shaded:?} pixels of its cut face, not {half}"
    );
}

#[test]
fn a_view_counts_the_second_shadow_map_that_a_revised_document_brings() {
    let dir = folder("counted-maps");
    let bar = written(&dir, slab([8.0, 0.4, 0.4]));
    let camera = flat_camera([14.0; 3], [0.0; 3], 12.0);
    let floor = block([20.0, 0.2, 20.0], [0.0, -1.0, 0.0], 0.0);
    let one_map = scene(camera, sun(), &Value::Null, &[floor]);
    let one_map = with_shadow_maps(one_map, &json!({}));
    let mut two_maps = one_map.clone();
    add(&mut two_maps, "bar", mesh(&bar));
    let [with_one, with_two] = [("one", &one_map), ("two", &two_maps)].map(|(name, scene)| {
        let mut sent = scene.doc.clone();
        let doc = sent.as_object_mut().expect("a document");
        doc.remove("id");
        doc.remove("layers");
        for item in doc["items"].as_object_mut().expect("items").values_mut() {
            item.as_object_mut().expect("an item").remove("layer");
        }
        let file = dir.join(format!("{name}.json"));
        std::fs::write(&file, sent.to_string()).expect("the document is written");
        file
    });
    let call = json!({
        "call": "live", "look": deep_canvas_effects::particles::neutral_look(&two_maps.doc),
        "fps": 30, "frames": 60, "report": ["memory"], "assets": files(&dir, &[&bar]),
        "sessions": [{"session": "view", "writer": "agent:a", "doc": with_one}],
        "events": [{"frame": 12, "revise": {"session": "view", "doc": with_two}}],
    });
    let reply = answers(&dir, &[call]).remove(0);
    let _ = std::fs::remove_dir_all(&dir);
    let counted = |frame: usize| {
        (reply["frames"][frame]["writers"][0]["count_bytes"].as_u64())
            .unwrap_or_else(|| panic!("a count at frame {frame}, not {reply}"))
    };
    let [before, after] = [counted(10), counted(59)];
    let a_map = 2048 * 2048 * 2;
    assert!(
        after >= before + a_map,
        "the view counts {before} bytes with one shadow map and {after} with two, of {a_map} bytes each"
    );
}
