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
