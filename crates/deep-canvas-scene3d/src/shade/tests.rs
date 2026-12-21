use serde_json::json;

use super::*;

fn sun(toward: V3) -> Light {
    let dir = scale(unit(toward), -1.0);
    crate::light::light(
        "sun",
        "light.sun@1",
        &json!({}),
        [0.0; 3],
        dir,
        [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
        1.0,
    )
    .expect("a sun")
}

fn lamp(kind: &str, at: V3, params: serde_json::Value) -> Light {
    crate::light::light(
        "lamp",
        kind,
        &params,
        at,
        [0.0, -1.0, 0.0],
        [[1.0, 0.0, 0.0], [0.0, 0.0, 1.0]],
        1.0,
    )
    .expect("a light")
}

fn block(id: &str, from: V3, to: V3) -> Caster {
    let size = sub(to, from);
    let centre = scale(add(from, to), 0.5);
    let model = [
        [size[0], 0.0, 0.0, centre[0]],
        [0.0, size[1], 0.0, centre[1]],
        [0.0, 0.0, size[2], centre[2]],
    ];
    Caster {
        id: id.into(),
        triangles: unit_box()
            .into_iter()
            .map(|t| t.map(|p| moved(&model, p)))
            .collect(),
    }
}

fn card(at: f64) -> Caster {
    let c = |x: f64, z: f64| [x, at, z];
    Caster {
        id: "card".into(),
        triangles: vec![
            [c(-0.5, -0.5), c(0.5, -0.5), c(0.5, 0.5)],
            [c(-0.5, -0.5), c(0.5, 0.5), c(-0.5, 0.5)],
        ],
    }
}

const FLOOR: Plane = Plane {
    point: [0.0; 3],
    normal: [0.0, 1.0, 0.0],
};

fn spans(f: &Footprint) -> [f64; 4] {
    let all = f.outlines.iter().flatten();
    let (mut x, mut z) = ([f64::MAX, f64::MIN], [f64::MAX, f64::MIN]);
    for p in all {
        x = [x[0].min(p[0]), x[1].max(p[0])];
        z = [z[0].min(p[2]), z[1].max(p[2])];
    }
    [x[0], x[1], z[0], z[1]]
}

fn near(a: [f64; 4], b: [f64; 4]) -> bool {
    a.iter().zip(b).all(|(x, y)| (x - y).abs() <= 1e-9)
}

#[test]
fn a_cube_under_a_45_degree_sun_shades_the_rectangle_from_1_to_3() {
    let cube = block("cube", [0.0, 1.0, 0.0], [1.0, 2.0, 1.0]);
    let f = footprint(&sun([-1.0, 1.0, 0.0]), &cube, &FLOOR, Planted::default()).expect("answered");
    assert_eq!(f.outlines.len(), 1, "{f:?}");
    assert_eq!(f.outlines[0].len(), 4, "{f:?}");
    assert!(near(spans(&f), [1.0, 3.0, 0.0, 1.0]), "{f:?}");
    assert!((f.area - 2.0).abs() <= 1e-9, "{f:?}");
    assert!(f.outlines[0].iter().all(|p| p[1] == 0.0));
}

#[test]
fn a_cube_under_a_60_degree_sun_shades_from_0_577_to_2_155() {
    let cube = block("cube", [0.0, 1.0, 0.0], [1.0, 2.0, 1.0]);
    let up = ops::sin(ops::PI / 3.0);
    let across = ops::cos(ops::PI / 3.0);
    let f =
        footprint(&sun([-across, up, 0.0]), &cube, &FLOOR, Planted::default()).expect("answered");
    let cot = across / up;
    assert!(near(spans(&f), [cot, 1.0 + 2.0 * cot, 0.0, 1.0]), "{f:?}");
    assert!((f.area - (1.0 + cot)).abs() <= 1e-9, "{f:?}");
    assert!((spans(&f)[0] - 0.577).abs() < 1e-3 && (spans(&f)[1] - 2.155).abs() < 1e-3);
}

#[test]
fn projecting_straight_down_shades_the_cubes_own_floor_square() {
    let cube = block("cube", [0.0, 1.0, 0.0], [1.0, 2.0, 1.0]);
    let planted = Planted {
        straight_down: true,
        ..Planted::default()
    };
    let f = footprint(&sun([-1.0, 1.0, 0.0]), &cube, &FLOOR, planted).expect("answered");
    assert!(near(spans(&f), [0.0, 1.0, 0.0, 1.0]), "{f:?}");
}

#[test]
fn a_card_under_a_point_light_doubles_its_side() {
    let light = lamp("light.point@1", [0.0, 4.0, 0.0], json!({"range": 100}));
    let f = footprint(&light, &card(2.0), &FLOOR, Planted::default()).expect("answered");
    assert!(near(spans(&f), [-1.0, 1.0, -1.0, 1.0]), "{f:?}");
    assert!((f.area - 4.0).abs() <= 1e-9, "{f:?}");
    let planted = Planted {
        point_as_sun: true,
        ..Planted::default()
    };
    let f = footprint(&light, &card(2.0), &FLOOR, planted).expect("answered");
    assert!((f.area - 1.0).abs() <= 1e-9, "{f:?}");
}

#[test]
fn a_caster_across_a_point_lights_level_is_refused() {
    let light = lamp("light.point@1", [0.0, 4.0, 0.0], json!({"range": 100}));
    let tall = block("tall", [2.0, 0.0, 0.0], [3.0, 5.0, 1.0]);
    assert_eq!(
        footprint(&light, &tall, &FLOOR, Planted::default()),
        Err(Refusal::CrossesLight)
    );
}

#[test]
fn an_area_light_and_a_caster_past_1024_triangles_are_refused() {
    let area = lamp("light.area@1", [0.0, 4.0, 0.0], json!({}));
    let cube = block("cube", [0.0, 1.0, 0.0], [1.0, 2.0, 1.0]);
    assert_eq!(
        footprint(&area, &cube, &FLOOR, Planted::default()),
        Err(Refusal::AreaLight)
    );
    assert_eq!(
        lit(
            &area,
            [0.0; 3],
            std::slice::from_ref(&cube),
            Planted::default()
        ),
        Err(Refusal::AreaLight)
    );
    let big = Caster {
        id: "big".into(),
        triangles: vec![cube.triangles[0]; 1025],
    };
    let s = sun([-1.0, 1.0, 0.0]);
    assert_eq!(
        footprint(&s, &big, &FLOOR, Planted::default()),
        Err(Refusal::TooLarge(1025))
    );
}

#[test]
fn a_point_in_the_cubes_shadow_is_dark_and_names_it() {
    let s = sun([-1.0, 1.0, 0.0]);
    let casters = [block("cube", [0.0, 1.0, 0.0], [1.0, 2.0, 1.0])];
    let ask = |p: V3| lit(&s, p, &casters, Planted::default()).expect("answered");
    assert_eq!(ask([2.0, 0.0, 0.5]), Lit::By(0));
    assert_eq!(ask([3.2, 0.0, 0.5]), Lit::Lit);
    assert_eq!(ask([0.5, 0.0, 0.5]), Lit::Lit);
    assert_eq!(ask([2.983, 0.0, 0.5]), Lit::By(0));
    assert_eq!(ask([3.017, 0.0, 0.5]), Lit::Lit);
    let own = Planted {
        own_floor_square: true,
        ..Planted::default()
    };
    assert_eq!(lit(&s, [1.5, 0.0, 0.5], &casters, own), Ok(Lit::Lit));
    assert_eq!(lit(&s, [0.5, 0.0, 0.5], &casters, own), Ok(Lit::By(0)));
}

#[test]
fn a_point_light_reaches_only_its_range_and_a_spot_its_cone() {
    let point = lamp("light.point@1", [0.0, 4.0, 0.0], json!({"range": 5}));
    assert_eq!(
        lit(&point, [0.0, 0.0, 0.0], &[], Planted::default()),
        Ok(Lit::Lit)
    );
    assert_eq!(
        lit(&point, [10.0, 0.0, 0.0], &[], Planted::default()),
        Ok(Lit::Unreached)
    );
    let spot = lamp(
        "light.spot@1",
        [0.0, 4.0, 0.0],
        json!({"range": 100, "outer": 30}),
    );
    assert_eq!(
        lit(&spot, [1.0, 0.0, 0.0], &[], Planted::default()),
        Ok(Lit::Lit)
    );
    assert_eq!(
        lit(&spot, [4.0, 0.0, 0.0], &[], Planted::default()),
        Ok(Lit::Unreached)
    );
    let casters = [card(2.0)];
    assert_eq!(
        lit(&point, [0.9, 0.0, 0.0], &casters, Planted::default()),
        Ok(Lit::By(0))
    );
    assert_eq!(
        lit(&point, [1.1, 0.0, 0.0], &casters, Planted::default()),
        Ok(Lit::Lit)
    );
}

#[test]
fn a_box_with_a_hole_through_it_keeps_the_hole_in_its_shadow() {
    let mut frame = block("frame", [0.0, 1.0, 0.0], [3.0, 1.2, 1.0]);
    frame
        .triangles
        .extend(block("b", [0.0, 1.0, 2.0], [3.0, 1.2, 3.0]).triangles);
    frame
        .triangles
        .extend(block("c", [0.0, 1.0, 1.0], [1.0, 1.2, 2.0]).triangles);
    frame
        .triangles
        .extend(block("d", [2.0, 1.0, 1.0], [3.0, 1.2, 2.0]).triangles);
    let f = footprint(&sun([0.0, 1.0, 0.0]), &frame, &FLOOR, Planted::default()).expect("answered");
    assert_eq!(f.outlines.len(), 2, "{f:?}");
    assert!((f.area - 8.0).abs() <= 1e-9, "{f:?}");
}

#[test]
fn a_document_painted_by_role_answers_which_item_shades_a_point() {
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64], "camera": "cam",
        "layers": {"main": {"writer": "a", "title": "Main", "order": "a0"}},
        "collections": {"blocks": {"members": ["cube"]}},
        "items": {
            "cam": {"id": "cam", "name": "C", "kind": "camera@1", "layer": "main", "order": "a0",
                "params": {"projection": "perspective", "position": [0, 4, 8], "target": [0, 0, 0], "fov": 40}},
            "cube": {"id": "cube", "name": "B", "kind": "mark.box@1", "layer": "main", "order": "a1", "at": {"pos": [0.5, 0.5, 0.5]},
                "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "brand"}}}},
            "sun": {"id": "sun", "name": "S", "kind": "light.sun@1", "layer": "main", "order": "a2", "at": {"rot": [0, -90, -45]},
                "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": true, "casters": "blocks"}},
        },
    });
    let mut labels = crate::scene::Labels::new();
    let scene = crate::scene::evaluate(&doc, 0, &colorless(&doc), &mut labels).expect("a scene");
    let handles = Handles::of(&doc);
    let light = scene.lights.first().expect("the sun");
    let away = scale(light.dir, -1.0);
    let feet = [
        0.5 - 2.0 * away[0],
        0.5 - 2.0 * away[1],
        0.5 - 2.0 * away[2],
    ];
    let ask = |p: V3| {
        let mut r = [0u8; REQUEST];
        r[4..8].copy_from_slice(&handles.item("sun").to_le_bytes());
        for (i, x) in p.iter().enumerate() {
            r[16 + 8 * i..24 + 8 * i].copy_from_slice(&x.to_le_bytes());
        }
        let a = answer(&scene, &handles, &r, Planted::default()).expect("an answer");
        let word = |at: usize| u32::from_le_bytes([a[at], a[at + 1], a[at + 2], a[at + 3]]);
        (word(0), word(4))
    };
    assert_eq!(ask(feet), (0, handles.item("cube")));
    assert_eq!(ask([feet[0], feet[1] + 9.0, feet[2] + 9.0]), (1, NONE));
}
