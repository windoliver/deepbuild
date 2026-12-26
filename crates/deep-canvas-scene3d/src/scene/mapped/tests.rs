use deep_canvas::color::srgb_decode;
use deep_canvas_geo::cells;

use super::{apply, evaluate, json, ops, Labels, Look3, Scene, Value, Vec3, RADIUS_KM};

const GLOBE_M: f64 = 10.0;

fn drawn(at: &[[f64; 2]], transform: Value, encode: Value, camera: Value) -> Scene {
    let mut encode = encode;
    for axis in ["x", "y"] {
        encode[axis] = json!({"lon": "lon", "lat": "lat", "scale": "geo"});
    }
    let keys: Vec<String> = (0..at.len()).map(|i| format!("r{i}")).collect();
    let column = |c: usize| {
        let bytes: Vec<u8> = at.iter().flat_map(|p| p[c].to_le_bytes()).collect();
        json!({"dtype": "f64", "len": at.len(), "data": deep_canvas::base64::encode(&bytes)})
    };
    let mark = if transform.get("cluster").is_some() {
        "point"
    } else {
        "area"
    };
    let item = |kind: &str, params: Value| json!({"kind": kind, "layer": "main", "name": kind, "order": "a0", "params": params});
    let mut items = json!({
        "cam": item("camera@1", camera),
        "map": item("projection@1", json!({
            "kind": "equirectangular", "center": [0, 0], "scale": 1,
            "placement": {"sphere": {"radius": GLOBE_M}},
        })),
        "ramp": item("scale@1", json!({
            "type": "linear", "domain": [0, 4], "range": ["low", "high"],
        })),
        "set": item("marks@1", json!({
            "n": at.len(), "key": "key", "mark": mark, "transforms": [transform],
            "columns": {
                "key": {"dtype": "str", "len": at.len(), "data": keys},
                "lon": column(0), "lat": column(1),
            },
            "encode": encode, "paint": {"fill": {"role": "low"}},
        })),
    });
    for (id, item) in items.as_object_mut().into_iter().flatten() {
        item["id"] = json!(id);
    }
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [800, 600],
        "camera": "cam", "requires": {"modules": {"geo": "^1"}},
        "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": items,
    });
    let look = json!({"roles": {"low": "#203040", "high": "#f0e060", "ground": "#ffffff"}});
    let look = Look3::read(&look).expect("the look reads");
    evaluate(&doc, 0, &look, &mut Labels::new()).expect("the scene evaluates")
}

fn eye(position: Vec3, target: Vec3) -> Value {
    json!({"projection": "perspective", "position": position, "target": target, "fov": 40})
}

fn on_globe([lon, lat]: [f64; 2]) -> Vec3 {
    deep_canvas_geo::line::unit_vector([lon, lat]).map(|v| v * GLOBE_M)
}

fn less(a: Vec3, b: Vec3) -> Vec3 {
    [0, 1, 2].map(|i| a[i] - b[i])
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [0, 1, 2].map(|i| {
        let (j, k) = ((i + 1) % 3, (i + 2) % 3);
        a[j] * b[k] - a[k] * b[j]
    })
}

#[test]
fn a_globe_wears_each_h3_bin_whole_and_facing_out() {
    let at = [
        [0.0, 0.0],
        [100.0, 40.0],
        [179.99, -20.0],
        [30.0, 90.0],
        [-60.0, -89.9],
    ];
    let two = cells::resolution(2).expect("a resolution");
    let bins = json!({"bin.hex": {"grid": {"h3": {"resolution": 2}}, "value": "count"}});
    let role = json!({"role": {"column": "value", "scale": "ramp"}});
    let scene = drawn(&at, bins, role, eye([0.0, 0.0, 30.0], [0.0; 3]));
    let solids: Vec<_> = scene.layers.iter().flat_map(|l| &l.solids).collect();
    assert_eq!(solids.len(), at.len());
    for p in at {
        let cell = cells::cell_at(p, two).expect("a cell");
        let name = format!("set#{}", cells::written(cell));
        let solid = solids.iter().find(|s| s.id == name).expect("its bin");
        let under = |light: f64| {
            let own = solid.color.map(|c| srgb_decode(f64::from(c) / 255.0));
            [0, 1, 2].map(|i| own[i] * light + solid.emission[i])
        };
        assert_eq!(under(0.0), under(1.0), "{name} changes with the light");
        assert!(under(0.0).iter().all(|c| *c > 0.0), "{name} is black");
        let mesh = solid.mesh.as_ref().expect("a mesh");
        let mut area = 0.0;
        for t in mesh.indices.chunks(3) {
            let [a, b, c] = [0, 1, 2].map(|k| {
                let p = mesh.positions[t[k] as usize];
                apply(&solid.model, p)
            });
            area += 0.5 * dot(cross(less(b, a), less(c, a)), a) / GLOBE_M;
        }
        let ring = cells::ring(cell).expect("a ring");
        let whole = cells::area_km2(&ring) * ops::powi(GLOBE_M / RADIUS_KM, 2);
        assert!(
            (area / whole - 1.0).abs() < 0.01,
            "{name} shows {area} of {whole}"
        );
    }
}

#[test]
fn a_cluster_dot_stands_clear_of_the_globe_and_over_its_place() {
    let mut at = Vec::new();
    for lat in (-80..=80).step_by(20) {
        for lon in (-180..180).step_by(20) {
            at.push([f64::from(lon), f64::from(lat)]);
        }
    }
    let one = json!({"cluster": {"radius": 1}});
    let views = [
        eye([0.0, 0.0, 40.0], [0.0; 3]),
        eye([3.0, 9.0, 12.0], [0.0; 3]),
        eye([0.0, 4.0, 25.0], [6.0, 0.0, 0.0]),
        json!({"projection": "orthographic", "position": [0, 5, 40], "target": [0, 0, 0], "view_width": 40}),
    ];
    for view in views {
        let scene = drawn(&at, one.clone(), json!({"size": 60}), view);
        let camera = &scene.camera;
        let points: Vec<_> = scene.layers.iter().flat_map(|l| &l.points).collect();
        assert!(points.len() > 20, "{}", points.len());
        for point in points {
            let row: usize = point.id["set#r".len()..].parse().expect("a row");
            let place = camera.project(on_globe(at[row])).expect("in front");
            let [x, y, depth] = camera.project(point.pos).expect("in front");
            assert!(
                ops::hypot(x - place[0], y - place[1]) < 1e-6,
                "{}",
                point.id
            );
            for step in 0..64 {
                let turn = f64::from(step) * ops::PI / 32.0;
                for out in [0.25, 0.5, 1.0] {
                    let r = out * point.size / 2.0;
                    let (px, py) = (x + r * ops::cos(turn), y + r * ops::sin(turn));
                    let near = camera.unproject(px, py, depth);
                    let ahead = less(camera.unproject(px, py, depth + 1.0), near);
                    let (a, b) = (dot(ahead, ahead), dot(near, ahead));
                    let held = b * b - a * (dot(near, near) - GLOBE_M * GLOBE_M);
                    let hidden = held > 0.0 && (-b - ops::sqrt(held)) / a < 0.0;
                    assert!(!hidden, "{} is sunk at {px}, {py}", point.id);
                }
            }
        }
    }
}
