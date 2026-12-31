use deep_canvas_scene3d::scene::{Camera, Depth, Scene, Solid};
use deep_canvas_scene3d::volume::Kind;

use super::surfaces::{around_points, holds, Asked, Bounds, Point, Side, Surfaces};
use super::surfaces::{ENDLESS, EVERYWHERE};
use super::{
    around_the_unit_cubes, clip_over, dot, light_frame, margin, stepped, with_a_margin, Cascade,
};
use crate::cull;

const DEPTH_WHOSE_BIAS_IS_A_TEXEL: f64 = 4.5;
const STEPS_ACROSS_A_MAP: f64 = 16.0;
const TEXELS_SPARED_ON_EACH_SIDE: f64 = 10.0;
const VIEWS_OF_LIT_AIR_AROUND_SURFACES: f64 = 0.5;

fn solids(scene: &Scene) -> impl Iterator<Item = &Solid> {
    scene.layers.iter().flat_map(|layer| &layer.solids)
}

pub(crate) fn maps_at_most(scene: &Scene, surfaces: &mut Surfaces) -> u32 {
    let leaves = |s: &Solid| s.cast_shadow && surfaces.leaves_its_unit_cube(s);
    1 + u32::from(solids(scene).any(leaves))
}

pub(crate) fn maps(
    scene: &Scene,
    toward: Point,
    size: u32,
    surfaces: &mut Surfaces,
) -> Vec<Cascade> {
    let Some(fitted) = around_the_unit_cubes(scene, toward, 0.0) else {
        return Vec::new();
    };
    let light = light_frame(toward);
    let between = |between: [Side; 4]| Asked {
        between,
        ends: ENDLESS,
        along: light,
        seen_from: None,
    };
    let near = with_a_margin(fitted);
    let everywhere = between(EVERYWHERE);
    let leaves_it = |s: &Solid| {
        let out = s.cast_shadow && surfaces.leaves_its_unit_cube(s);
        out && !holds(near, surfaces.box_of(s, &everywhere))
    };
    if !solids(scene).any(leaves_it) {
        return vec![map_over(light, near)];
    }
    let may_reach_out = solids(scene)
        .filter(|s| s.cast_shadow || s.receive_shadow)
        .filter(|s| s.mesh.is_some() || s.op.is_some());
    let near = deepened(
        near,
        surfaces.part_of(may_reach_out, &between(sides(light, near))),
    );
    let [left, right, low, high, far_end, near_end] =
        cull::planes(&cull::column_major(&scene.camera.clip(Depth::Reversed)));
    let [x, y, z, _] = far_end;
    let shown = Asked {
        ends: [near_end, far_end],
        seen_from: Some([x, y, z]),
        ..between([left, right, low, high])
    };
    let receivers = solids(scene).filter(|s| s.receive_shadow);
    let seen = match shows_light_in_the_air(scene) {
        true => {
            let view = &scene.camera;
            let along = [view.right, view.up, view.forward];
            let surfaces_seen = surfaces.part_of(receivers, &Asked { along, ..shown });
            the_air_around(surfaces_seen, view, light)
        }
        false => surfaces.part_of(receivers, &shown),
    };
    let shading = surfaces.part_of(
        solids(scene).filter(|s| s.cast_shadow),
        &between(sides(light, with_a_margin(seen))),
    );
    if holds(near, shading) {
        return vec![map_over(light, near)];
    }
    let widest_penumbra = (scene.shadowing.soft)
        .filter(|soft| soft.pcss)
        .map_or(0.0, |soft| soft.max_penumbra / f64::from(size));
    let spare = widest_penumbra + TEXELS_SPARED_ON_EACH_SIDE / f64::from(size);
    let wide = in_whole_texels(shading, spare);
    let grows_over = widest_penumbra * longer_side(wide) / growth_of_a_penumbra(scene);
    let wide = no_deeper_than_needed(wide, seen, grows_over);
    vec![map_over(light, near), map_over(light, wide)]
}

fn shows_light_in_the_air(scene: &Scene) -> bool {
    let shafts = (scene.sky.as_ref()).is_some_and(|sky| sky.shafts.is_some());
    let smoke =
        (scene.media.items.iter()).any(|v| matches!(v.kind, Kind::Smoke(_) | Kind::Sparse(..)));
    shafts || smoke || scene.fog_grid().is_some()
}

fn the_air_around(surfaces_seen: Bounds, view: &Camera, light: [Point; 3]) -> Bounds {
    let [w, h] = view.size;
    let more = VIEWS_OF_LIT_AIR_AROUND_SURFACES * w.max(h) / view.scale;
    let [nearest, farthest] = surfaces_seen.map(|end| end[2] - dot(view.forward, view.eye));
    let ends = match nearest <= farthest {
        true => [nearest - more, farthest + more].map(|depth| depth.max(view.near).min(view.far)),
        false => [view.near, view.far],
    };
    let corners = [[0.0, 0.0], [w, 0.0], [0.0, h], [w, h]];
    let places = ends
        .into_iter()
        .flat_map(|depth| corners.map(|[x, y]| view.unproject(x, y, depth)));
    around_points(places.map(|place| light.map(|way| dot(way, place))))
}

fn map_over(light: [Point; 3], held: Bounds) -> Cascade {
    let [across, down, deep] = [0, 1, 2].map(|k| held[1][k] - held[0][k]);
    Cascade {
        near: 0.0,
        far: f64::MAX,
        center: [0.0; 3],
        radius: across.max(down) / 2.0,
        clip: clip_over(light, held),
        depth: deep,
    }
}

fn in_whole_texels([lo, hi]: Bounds, spare: f64) -> Bounds {
    let spared = 2.0 * spare + STEPS_ACROSS_A_MAP.recip();
    let side = stepped(longer_side([lo, hi]).max(1e-3) / (1.0 - spared));
    let step = side / STEPS_ACROSS_A_MAP;
    let [x, y] = [0, 1].map(|k| ((lo[k] - spare * side) / step).floor() * step);
    [[x, y, lo[2]], [x + side, y + side, hi[2]]]
}

fn growth_of_a_penumbra(scene: &Scene) -> f64 {
    let sun = (scene.sun.as_ref()).and_then(|sun| scene.lights.iter().find(|l| l.id == sun.id));
    let angle = sun.map_or(0.0, |l| l.angle);
    (angle.to_radians() / 2.0).tan().max(1e-9)
}

fn no_deeper_than_needed([mut lo, mut hi]: Bounds, seen: Bounds, grows_over: f64) -> Bounds {
    let side = longer_side([lo, hi]);
    let step = side / STEPS_ACROSS_A_MAP;
    let deepest = DEPTH_WHOSE_BIAS_IS_A_TEXEL * side;
    let before = |at: f64| ((at / step).floor() - 1.0) * step;
    let [first_seen, last_seen] = seen.map(|end| end[2]);
    hi[2] = -before(-hi[2].min(last_seen));
    let early_enough = before(first_seen - grows_over.min(deepest));
    lo[2] = before(lo[2]).max(early_enough.min(hi[2] - deepest));
    [lo, hi]
}

fn deepened([mut lo, mut hi]: Bounds, parts: Bounds) -> Bounds {
    let room = margin([lo, hi]);
    let deepest = DEPTH_WHOSE_BIAS_IS_A_TEXEL * longer_side([lo, hi]);
    let left = (deepest - (hi[2] - lo[2])).max(0.0);
    let before = (lo[2] - parts[0][2] + room).clamp(0.0, left);
    let after = (parts[1][2] + room - hi[2]).clamp(0.0, left);
    let before = before.min((left - after).max(left / 2.0));
    lo[2] -= before;
    hi[2] += after.min(left - before);
    [lo, hi]
}

fn longer_side([lo, hi]: Bounds) -> f64 {
    (hi[0] - lo[0]).max(hi[1] - lo[1])
}

fn sides(light: [Point; 3], [lo, hi]: Bounds) -> [Side; 4] {
    let [[a, b, c], [d, e, f], _] = light;
    [
        [a, b, c, -lo[0]],
        [-a, -b, -c, hi[0]],
        [d, e, f, -lo[1]],
        [-d, -e, -f, hi[1]],
    ]
}
