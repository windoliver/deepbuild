use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

pub const SIZE: [usize; 2] = [240, 180];
pub const LARGER: usize = 4;
pub const SHARE_OF_FULL_LIGHT: f64 = 0.01;
pub const FRAMES_OF_A_FILM: usize = 6;

#[derive(Clone)]
pub struct Scene {
    pub doc: Value,
    pub size: [usize; 2],
    pub assets: Value,
}

pub struct Lit {
    pub shadowed: Vec<f64>,
    pub bare: Vec<f64>,
    pub level: u64,
    pub light_level: u64,
    pub bands: usize,
}

impl Lit {
    pub fn full(&self) -> f64 {
        self.bare.iter().copied().fold(0.0, f64::max)
    }

    pub fn largest_change(&self) -> f64 {
        let changes = (self.shadowed.iter().zip(&self.bare)).map(|(a, b)| (a - b).abs());
        changes.fold(0.0, f64::max) / self.full()
    }

    pub fn pixels_changed(&self) -> usize {
        (self.shadowed.iter().zip(&self.bare))
            .filter(|(a, b)| (*a - *b).abs() > SHARE_OF_FULL_LIGHT * self.full())
            .count()
    }

    pub fn taken(&self) -> Vec<f64> {
        (self.shadowed.iter().zip(&self.bare))
            .map(|(a, b)| (b - a) / self.full())
            .collect()
    }

    pub fn pixels_in_shadow(&self) -> usize {
        (self.shadowed.iter().zip(&self.bare))
            .filter(|(a, b)| **b > 0.05 * self.full() && **a < 0.5 * **b)
            .count()
    }

    pub fn averaged_down(self) -> Lit {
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
            ..self
        }
    }
}

pub fn folder(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-1391-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

pub fn camera(position: [f64; 3], fov: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "perspective", "position": position, "target": [0, 0, 0], "fov": fov, "near": 0.05, "far": 200}})
}

pub fn sun() -> Value {
    json!({"kind": "light.sun@1", "params": {"illuminance": 3}, "at": {"rot": [-60, 25, 0]}})
}

pub fn sun_from(turned: [i32; 3]) -> Value {
    let mut sun = sun();
    sun["at"]["rot"] = json!(turned);
    sun
}

pub fn point(position: [f64; 3]) -> Value {
    json!({"kind": "light.point@1", "params": {"power": 2400, "range": 50}, "at": {"pos": position}})
}

pub fn spot() -> Value {
    json!({"kind": "light.spot@1", "params": {"power": 2400, "range": 50, "inner": 20, "outer": 40}, "at": {"pos": [1.2, 4.2, 2.2], "rot": [-60, 25, 0]}})
}

pub fn one_shadowed_lamp() -> Value {
    json!({"shadowed": {"spots": 1, "points": 1}})
}

pub fn ball(segments: usize) -> Value {
    json!({"kind": "ball@1", "params": {"radius": 1, "segments": segments}, "at": {"pos": [0, 0, 0]}, "material": "clay"})
}

pub fn block(size: [f64; 3], position: [f64; 3], turned: f64) -> Value {
    json!({"kind": "mark.box@1", "params": {"size": size}, "at": {"pos": position, "rot": [0, turned, 0]}, "material": "clay"})
}

pub fn leveled(dir: &Path, mesh: &str) -> String {
    let file = dir.join(format!("{mesh}.gltf"));
    let call = json!({"call": "simplify", "asset": file, "node": 0, "levels": "auto"});
    let answer = answers(dir, &[call]).remove(0);
    (answer["sha256"].as_str())
        .unwrap_or_else(|| panic!("a leveled mesh, not {answer}"))
        .to_string()
}

pub fn mesh(name: &str) -> Value {
    json!({"kind": "mesh.asset@1", "params": {"sha256": name, "node": 0}, "at": {"pos": [0, 0, 0]}, "material": "clay"})
}

pub fn mesh_scene(dir: &Path, name: &str, distance: f64, scale: usize) -> Scene {
    let above = camera([0.0, 0.0, distance], 20.0);
    Scene {
        size: SIZE.map(|side| side * scale),
        assets: json!({name: dir.join(format!("{name}.gltf"))}),
        ..scene(above, sun(), &Value::Null, &[mesh(name)])
    }
}

pub fn scene(camera: Value, light: Value, policy: &Value, solids: &[Value]) -> Scene {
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

pub fn answers(dir: &Path, calls: &[Value]) -> Vec<Value> {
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

pub fn lit(dir: &Path, pairs: &[[Scene; 2]], how: &Value) -> Vec<Lit> {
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
    let drawn = |reply: &Value, what: &str| reply["frames"][0]["lod"][0][what].clone();
    let level = |reply: &Value, which: &str| drawn(reply, which).as_u64().unwrap_or(0);
    (answers(dir, &calls).as_chunks::<2>().0.iter())
        .map(|[shadowed, bare]| Lit {
            shadowed: light(shadowed),
            bare: light(bare),
            level: level(shadowed, "level"),
            light_level: level(shadowed, "shadow_level"),
            bands: drawn(shadowed, "bands").as_array().map_or(0, Vec::len),
        })
        .collect()
}

pub fn drawn(dir: &Path, scenes: &[Scene]) -> Vec<Lit> {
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

pub fn flat_camera(position: [f64; 3], target: [f64; 3], width: f64) -> Value {
    json!({"kind": "camera@1", "params": {"projection": "orthographic", "position": position, "target": target, "view_width": width, "near": 0.05, "far": 200}})
}

pub fn flat_view(scene: Scene, width: f64) -> Scene {
    with_item(
        scene,
        "cam",
        &flat_camera([0.0, 0.0, 20.0], [0.0; 3], width),
    )
}

pub fn with_item(mut scene: Scene, id: &str, item: &Value) -> Scene {
    let old = scene.doc["items"][id].as_object_mut();
    let new = item.as_object().expect("an item").clone();
    old.expect("the item it takes the place of").extend(new);
    scene
}

pub fn with_shadow_maps(mut scene: Scene, maps: &Value) -> Scene {
    let light = scene.doc["items"]["light"]["params"].as_object_mut();
    let light = light.expect("the light's params");
    light.insert("shadow".into(), json!(true));
    light.extend(maps.as_object().expect("the maps' params").clone());
    scene
}

pub fn add(scene: &mut Scene, id: &str, mut item: Value) {
    let mut names = json!({"id": id, "name": id, "layer": "main", "order": "b0"});
    (item.as_object_mut().expect("an item")).append(names.as_object_mut().expect("its names"));
    scene.doc["items"][id] = item;
}

pub fn moving(mut scene: Scene, target: &str, [from, to]: [f64; 2]) -> Scene {
    let key = |t: &str, value: f64| json!({"t": t, "value": value, "interp": "linear"});
    scene.doc["channels"] = json!({"moves": {"target": target, "type": "f32", "keys": {"a": key("0s", from), "b": key("1s", to)}}});
    scene
}

pub fn turned_and_lit_from(mut scene: Scene, turned: [i32; 3], sun: [i32; 3]) -> Scene {
    scene.doc["items"]["solid0"]["at"]["rot"] = json!(turned);
    scene.doc["items"]["light"]["at"]["rot"] = json!(sun);
    with_shadow_maps(scene, &json!({}))
}

pub fn traced_with(samples: u32) -> Value {
    json!({"class": "export", "export": {"frames": "path_traced", "path": {"samples": samples}, "match": {"iou": 0, "exposure": 100}}})
}

pub fn film_and_each_frame_alone(dir: &Path, scene: &Scene) -> [Vec<Value>; 2] {
    let file = dir.join("film.json");
    std::fs::write(&file, scene.doc.to_string()).expect("the document is written");
    let look = deep_canvas_effects::particles::neutral_look(&scene.doc);
    let call = |from: usize, frames: usize| {
        json!({"call": "view3d", "doc": file, "look": look, "size": scene.size, "fps": FRAMES_OF_A_FILM, "from": from, "frames": frames,
               "capture": "every", "targets": ["final"], "lod": true, "assets": scene.assets})
    };
    let alone = (0..FRAMES_OF_A_FILM).map(|k| call(k, 1));
    let calls: Vec<Value> = std::iter::once(call(0, FRAMES_OF_A_FILM))
        .chain(alone)
        .collect();
    let mut films = answers(dir, &calls).into_iter().map(|reply| {
        (reply["frames"].as_array().cloned()).unwrap_or_else(|| panic!("frames, not {reply}"))
    });
    [films.next().expect("the film"), films.flatten().collect()]
}

pub fn picture(frame: &Value) -> &str {
    (frame["final"].as_str()).unwrap_or_else(|| panic!("a picture, not {frame}"))
}

pub fn frames_unlike_the_same_frame_alone([film, alone]: &[Vec<Value>; 2]) -> Vec<usize> {
    (0..FRAMES_OF_A_FILM)
        .filter(|k| picture(&film[*k]) != picture(&alone[*k]))
        .collect()
}

pub fn pixels_apart(one: &[f64], other: &[f64], by: f64) -> usize {
    (one.iter().zip(other))
        .filter(|(a, b)| (*a - *b).abs() > by)
        .count()
}

pub fn expect_whole_shadows(dir: PathBuf, shadows: Vec<(&str, [Scene; 2])>) {
    let (names, scenes): (Vec<&str>, Vec<[Scene; 2]>) = shadows.into_iter().unzip();
    let frames = drawn(&dir, &scenes.concat());
    let _ = std::fs::remove_dir_all(&dir);
    let light_it_takes = |frame: &Lit| frame.taken().iter().sum::<f64>();
    let cut_short: Vec<String> = (names.iter().zip(frames.as_chunks::<2>().0))
        .map(|(name, pair)| (name, pair.each_ref().map(light_it_takes)))
        .filter(|(_, [shadow, whole])| *whole < 50.0 || *shadow < 0.95 * whole)
        .map(|(name, [shadow, whole])| format!("{name}: {shadow:.0} of {whole:.0}"))
        .collect();
    assert!(
        cut_short.is_empty(),
        "pixels of light a shadow takes, of those the whole shadow takes, by {}",
        cut_short.join(", ")
    );
}
