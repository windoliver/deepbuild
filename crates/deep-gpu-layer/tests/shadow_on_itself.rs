#![cfg(target_os = "macos")]

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

const SIZE: [usize; 2] = [240, 180];
const LARGER: usize = 4;
const SHARE_OF_FULL_LIGHT: f64 = 0.01;
const SHARE_A_BALLS_FACETS_MAY_MOVE: f64 = 0.04;
const FAR_CAMERAS: [f64; 5] = [11.0, 14.0, 18.0, 25.0, 34.0];
const NEAR_CAMERA: f64 = 4.5;
const SHADOW_MARCHED_ON_THE_ROCKS_FORMULA_FROM_THE_NEAR_CAMERA: f64 = 12.4;

#[derive(Clone)]
struct Scene {
    doc: Value,
    size: [usize; 2],
    assets: Value,
}

struct Lit {
    shadowed: Vec<f64>,
    bare: Vec<f64>,
    level: u64,
}

impl Lit {
    fn full(&self) -> f64 {
        self.bare.iter().copied().fold(0.0, f64::max)
    }

    fn largest_change(&self) -> f64 {
        let changes = (self.shadowed.iter().zip(&self.bare)).map(|(a, b)| (a - b).abs());
        changes.fold(0.0, f64::max) / self.full()
    }

    fn taken(&self) -> Vec<f64> {
        (self.shadowed.iter().zip(&self.bare))
            .map(|(a, b)| (b - a) / self.full())
            .collect()
    }

    fn pixels_in_shadow(&self) -> usize {
        (self.shadowed.iter().zip(&self.bare))
            .filter(|(a, b)| **b > 0.05 * self.full() && **a < 0.5 * **b)
            .count()
    }

    fn averaged_down(self) -> Lit {
        let down = |large: Vec<f64>| {
            let mut small = vec![0.0; SIZE[0] * SIZE[1]];
            for (k, light) in large.into_iter().enumerate() {
                let [x, y] = [k % (SIZE[0] * LARGER), k / (SIZE[0] * LARGER)];
                small[y / LARGER * SIZE[0] + x / LARGER] += light / (LARGER * LARGER) as f64;
            }
            small
        };
        Lit {
            shadowed: down(self.shadowed),
            bare: down(self.bare),
            level: self.level,
        }
    }
}

fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-1391-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn camera(position: [f64; 3], fov: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position, "target": [0, 0, 0], "fov": fov, "near": 0.05, "far": 200}})
}

fn sun() -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 3}, "at": {"rot": [-60, 25, 0]}})
}

fn point(position: [f64; 3]) -> Value {
    json!({"kind": "light.point@1", "params": {"power": 2400, "range": 50}, "at": {"pos": position}})
}

fn spot() -> Value {
    json!({"kind": "light.spot@1", "params": {"power": 2400, "range": 50, "inner": 20, "outer": 40}, "at": {"pos": [1.2, 4.2, 2.2], "rot": [-60, 25, 0]}})
}

fn ball(segments: usize) -> Value {
    json!({"kind": "ball@1", "params": {"radius": 1, "segments": segments}, "at": {"pos": [0, 0, 0]}, "material": "clay"})
}

fn block(size: [f64; 3], position: [f64; 3], turned: f64) -> Value {
    json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": position, "rot": [0, turned, 0]}, "material": "clay"})
}

fn bumpy_rock() -> (Vec<[f64; 3]>, Vec<[usize; 3]>) {
    let t = (1.0 + 5f64.sqrt()) / 2.0;
    let unit = |v: [f64; 3]| {
        let length = v.iter().map(|c| c * c).sum::<f64>().sqrt();
        v.map(|c| c / length)
    };
    let mut points: Vec<[f64; 3]> = [[-1.0, t], [1.0, t], [-1.0, -t], [1.0, -t]]
        .into_iter()
        .flat_map(|[a, b]| [[a, b, 0.0], [0.0, a, b], [b, 0.0, a]])
        .map(unit)
        .collect();
    let near = |a: usize, b: usize| (0..3).map(|c| points[a][c] * points[b][c]).sum::<f64>() > 0.4;
    let mut faces = Vec::new();
    for a in 0..12 {
        for b in a + 1..12 {
            for c in b + 1..12 {
                if near(a, b) && near(b, c) && near(a, c) {
                    faces.push([a, b, c]);
                }
            }
        }
    }
    for _ in 0..4 {
        let mut between = std::collections::BTreeMap::new();
        let mut middle = |a: usize, b: usize| {
            *between.entry([a.min(b), a.max(b)]).or_insert_with(|| {
                points.push(unit([0, 1, 2].map(|c| points[a][c] + points[b][c])));
                points.len() - 1
            })
        };
        faces = (faces.iter())
            .flat_map(|&[a, b, c]| {
                let [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
                [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]
            })
            .collect();
    }
    for p in &mut points {
        let radius = 1.0 + 0.08 * p.iter().map(|c| (5.0 * c).sin()).product::<f64>();
        *p = p.map(|c| c * radius);
    }
    for face in &mut faces {
        let [a, b, c] = face.map(|k| points[k]);
        let [u, v] = [b, c].map(|q| [0, 1, 2].map(|k| q[k] - a[k]));
        let out = a[0] * (u[1] * v[2] - u[2] * v[1])
            + a[1] * (u[2] * v[0] - u[0] * v[2])
            + a[2] * (u[0] * v[1] - u[1] * v[0]);
        if out < 0.0 {
            face.swap(1, 2);
        }
    }
    (points, faces)
}

fn pipe(sides: usize) -> (Vec<[f64; 3]>, Vec<[usize; 3]>) {
    let rings = 25;
    let corner = |ring: usize, side: usize| {
        let turned = std::f64::consts::TAU * side as f64 / sides as f64;
        [
            ring as f64 / 6.0 - 2.0,
            0.1 * turned.cos(),
            0.1 * turned.sin(),
        ]
    };
    let points = (0..rings)
        .flat_map(|ring| (0..sides).map(move |side| corner(ring, side)))
        .collect();
    let faces = (0..(rings - 1) * sides)
        .flat_map(|a| {
            let b = a - a % sides + (a + 1) % sides;
            [[a, b, b + sides], [a, b + sides, a + sides]]
        })
        .collect();
    (points, faces)
}

fn written(dir: &Path, (points, faces): (Vec<[f64; 3]>, Vec<[usize; 3]>)) -> String {
    let places: Vec<u8> = (points.iter().flatten())
        .flat_map(|c| (*c as f32).to_le_bytes())
        .collect();
    let corners: Vec<u8> = (faces.iter().flatten())
        .flat_map(|k| (*k as u32).to_le_bytes())
        .collect();
    let bound = |pick: fn(f32, f32) -> f32| {
        [0, 1, 2].map(|c| points.iter().map(|p| p[c] as f32).reduce(pick))
    };
    let bytes = [&places[..], &corners[..]].concat();
    let gltf = json!({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "mode": 4}]}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": points.len(), "type": "VEC3", "min": bound(f32::min), "max": bound(f32::max)},
            {"bufferView": 1, "componentType": 5125, "count": 3 * faces.len(), "type": "SCALAR"},
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": places.len()},
            {"buffer": 0, "byteOffset": places.len(), "byteLength": corners.len()},
        ],
        "buffers": [{"byteLength": bytes.len(), "uri": format!("data:application/octet-stream;base64,{}", deep_canvas::base64::encode(&bytes))}],
    })
    .to_string();
    let name: String = (Sha256::digest(gltf.as_bytes()).iter())
        .map(|b| format!("{b:02x}"))
        .collect();
    std::fs::write(dir.join(format!("{name}.gltf")), gltf).expect("the mesh is written");
    name
}

fn leveled(dir: &Path, mesh: &str) -> String {
    let file = dir.join(format!("{mesh}.gltf"));
    let call = json!({"call": "simplify", "asset": file, "node": 0, "levels": "auto"});
    let answer = answers(dir, &[call]).remove(0);
    (answer["sha256"].as_str())
        .unwrap_or_else(|| panic!("a leveled mesh, not {answer}"))
        .to_string()
}

fn mesh(name: &str) -> Value {
    json!({"kind": "mesh.asset@1", "params": {"sha256": name, "node": 0}, "at": {"pos": [0, 0, 0]}, "material": "clay"})
}

fn mesh_scene(dir: &Path, name: &str, distance: f64, scale: usize) -> Scene {
    let above = camera([0.0, 0.0, distance], 20.0);
    Scene {
        size: SIZE.map(|side| side * scale),
        assets: json!({name: dir.join(format!("{name}.gltf"))}),
        ..scene(above, sun(), &Value::Null, &[mesh(name)])
    }
}

fn scene(camera: Value, light: Value, policy: &Value, solids: &[Value]) -> Scene {
    let clay = json!({"kind": "material@1", "params": {"base_color": [0.7, 0.5, 0.35, 1], "roughness": 0.6}});
    let mut items = json!({"cam": camera, "clay": clay, "light": light});
    for (k, solid) in solids.iter().enumerate() {
        items[format!("solid{k}")] = solid.clone();
    }
    for (k, (id, item)) in (items.as_object_mut().expect("items").iter_mut()).enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    let mut doc = json!({
        "format": 1, "id": "shadow-on-itself", "profile": "scene", "title": "A solid and its own shadow",
        "description": "A #1391 fixture.", "size": SIZE, "camera": "cam", "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}}, "budget": {"class": "work_product"},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}}, "items": items,
    });
    if !policy.is_null() {
        doc["light_policy"] = policy.clone();
    }
    Scene {
        doc,
        size: SIZE,
        assets: json!({}),
    }
}

fn answers(dir: &Path, calls: &[Value]) -> Vec<Value> {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    writeln!(
        child.stdin.take().expect("stdin"),
        "{}",
        json!({"out": dir, "calls": calls})
    )
    .expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    let answer: Value = serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"));
    (answer["replies"].as_array().cloned()).unwrap_or_else(|| panic!("replies, not {answer}"))
}

fn lit(dir: &Path, pairs: &[[Scene; 2]], how: &Value) -> Vec<Lit> {
    let calls: Vec<Value> = (pairs.iter().flatten().enumerate())
        .map(|(k, scene)| {
            let file = dir.join(format!("{k}.json"));
            std::fs::write(&file, scene.doc.to_string()).expect("the document is written");
            let mut call = json!({"call": "view3d", "doc": file, "look": deep_canvas_effects::particles::neutral_look(&scene.doc),
                                  "size": scene.size, "fps": 30, "frames": 1, "capture": "every", "targets": ["linear"], "assets": scene.assets});
            let how = how.as_object().expect("the rest of a call").clone();
            call.as_object_mut().expect("a call").extend(how);
            call
        })
        .collect();
    let light = |reply: &Value| -> Vec<f64> {
        let name = (reply["frames"][0]["linear"].as_str())
            .unwrap_or_else(|| panic!("a linear file, not {reply}"));
        let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the linear file");
        (bytes.as_chunks::<16>().0.iter())
            .map(|px| f64::from(f32::from_le_bytes([px[4], px[5], px[6], px[7]])))
            .collect()
    };
    (answers(dir, &calls).as_chunks::<2>().0.iter())
        .map(|[shadowed, bare]| Lit {
            shadowed: light(shadowed),
            bare: light(bare),
            level: shadowed["frames"][0]["lod"][0]["level"]
                .as_u64()
                .unwrap_or(0),
        })
        .collect()
}

fn drawn(dir: &Path, scenes: &[Scene]) -> Vec<Lit> {
    let with_and_without_shadow = |scene: &Scene| {
        [true, false].map(|shadow| {
            let mut scene = scene.clone();
            scene.doc["items"]["light"]["params"]["shadow"] = json!(shadow);
            scene
        })
    };
    let pairs: Vec<[Scene; 2]> = scenes.iter().map(with_and_without_shadow).collect();
    lit(dir, &pairs, &json!({"lod": true}))
}

#[test]
fn a_rounded_solid_of_few_facets_throws_no_shadow_on_itself() {
    let above = [1.2, 4.2, 2.2];
    let wide = json!({"method": "pcf"});
    let lights = [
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
    ];
    let scenes = lights.clone().map(|(_, light, policy)| {
        scene(camera([0.0, 0.0, 5.0], 26.0), light, &policy, &[ball(12)])
    });
    let frames = drawn(&folder("ball"), &scenes);
    let stained: Vec<String> = (lights.iter().zip(&frames))
        .map(|((name, ..), lit)| (name, lit.largest_change()))
        .filter(|(_, change)| *change > SHARE_OF_FULL_LIGHT)
        .map(|(name, change)| format!("{name}: {:.1}%", 100.0 * change))
        .collect();
    assert!(
        stained.is_empty(),
        "a ball of 12 segments darkens itself, by this share of the full light, under {}",
        stained.join(", ")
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
    let hatched: Vec<String> = (cases.iter().zip(&frames))
        .map(|((name, ..), lit)| (name, lit.largest_change()))
        .filter(|(_, change)| *change > SHARE_OF_FULL_LIGHT)
        .map(|(name, change)| format!("{name}: {:.1}%", 100.0 * change))
        .collect();
    assert!(
        hatched.is_empty(),
        "a lamp's shadow darkens a face nothing stands before, by this share of the full light: {}",
        hatched.join(", ")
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
    let leveled = leveled(&dir, &rock);
    let scenes: Vec<Scene> = (FAR_CAMERAS.iter())
        .flat_map(|z| {
            [
                mesh_scene(&dir, &leveled, *z, 1),
                mesh_scene(&dir, &rock, *z, LARGER),
            ]
        })
        .collect();
    let mut frames = drawn(&dir, &scenes).into_iter();
    let mut specked = Vec::new();
    for z in FAR_CAMERAS {
        let level = frames.next().expect("the level's frame");
        let finest = frames.next().expect("the finest frame").averaged_down();
        assert!(
            level.level > 1,
            "at {z} m the rock draws its level {}",
            level.level
        );
        let specks = (taken_where_both_are_lit(&level, &finest).iter())
            .filter(|[taken, truly]| taken - truly > 0.05)
            .count();
        if specks > 0 {
            specked.push(format!("{specks} at {z} m"));
        }
    }
    assert!(
        specked.is_empty(),
        "pixels the rock's coarse level darkens and its finest doesn't: {}",
        specked.join(", ")
    );
}

fn with_shadow_maps(mut scene: Scene, maps: &Value) -> Scene {
    let light = scene.doc["items"]["light"]["params"].as_object_mut();
    let light = light.expect("the light's params");
    light.insert("shadow".into(), json!(true));
    light.extend(maps.as_object().expect("the maps' params").clone());
    scene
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
fn a_rock_that_moves_far_off_leaves_the_nearest_shadow_map_as_it_was() {
    let dir = folder("far-off");
    let rock = written(&dir, bumpy_rock());
    let leveled = leveled(&dir, &rock);
    let floor = block([80.0, 0.1, 80.0], [0.0, -2.0, 0.0], 0.0);
    let post = block([0.2, 6.0, 0.2], [-1.0, 0.0, 9.0], 0.0);
    let far_off = mesh_scene(&dir, &leveled, 14.0, 1);
    let above = camera([0.0, 0.0, 14.0], 20.0);
    let solids = [mesh(&leveled), floor, post];
    let shaded = with_shadow_maps(scene(above, sun(), &Value::Null, &solids), &json!({}));
    let mut doc = shaded.doc;
    let key = |t: &str, value: f64| json!({"t": t, "value": value, "interp": "linear"});
    doc["channels"] = json!({"slides": {"target": "items/solid0/at/pos/0", "type": "f32", "keys": {"a": key("0s", 0.0), "b": key("1s", 1.0)}}});
    let file = dir.join("moves.json");
    std::fs::write(&file, doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(&doc);
    let call = json!({"call": "view3d", "doc": file, "look": look, "size": SIZE, "fps": 30, "frames": 3, "capture": "none", "lod": true, "cascades": true, "assets": far_off.assets});
    let reply = answers(&dir, &[call]).remove(0);
    let level = &reply["frames"][2]["lod"][0]["level"];
    assert!(level.as_u64() > Some(1), "the rock draws its level {level}");
    let drawn_again = |frame: usize| {
        let maps = reply["frames"][frame]["cascades"]["maps"].as_array();
        let maps = maps.unwrap_or_else(|| panic!("shadow maps, not {reply}"));
        [&maps[0], &maps[maps.len() - 1]].map(|map| map["drawn"].as_bool())
    };
    assert_eq!(
        [drawn_again(1), drawn_again(2)],
        [[Some(false), Some(true)]; 2],
        "whether the nearest and the farthest shadow map are drawn again while the rock moves"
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
    let how = json!({"class": "export", "lod": true, "export": {"frames": "path_traced", "path": {"samples": 16}, "match": {"iou": 0, "exposure": 100}}});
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
    let traced = json!({"class": "export", "export": {"frames": "path_traced", "path": {"samples": 64}, "match": {"iou": 0, "exposure": 100}}});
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
