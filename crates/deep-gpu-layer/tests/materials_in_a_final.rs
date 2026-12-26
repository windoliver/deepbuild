#![cfg(target_os = "macos")]

use std::f64::consts::PI;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{json, Value};

const SIDE: usize = 64;

struct Drawn {
    red: Vec<f64>,
    receipt: Value,
}

impl Drawn {
    fn mean(&self) -> f64 {
        self.red.iter().sum::<f64>() / self.red.len() as f64
    }

    fn brightest(&self) -> f64 {
        self.red.iter().copied().fold(0.0, f64::max)
    }
}

fn seen_from(distance: f64, view_width: f64, things: &Value) -> Value {
    let mut items = json!({
        "cam": {"kind": "camera@1", "params": {"projection": "orthographic", "position": [0, 0, distance], "target": [0, 0, 0],
                                               "view_width": view_width, "near": 0.05, "far": 100}},
        "sky": {"kind": "sky@1", "params": {"top": [0, 0, 0, 1], "low": [0, 0, 0, 1], "ambient_top": [0, 0, 0], "ambient_low": [0, 0, 0]}},
        "sun": {"kind": "light.sun@1", "params": {"illuminance": PI, "color": [1, 1, 1], "shadow": true, "angle": 0},
                "at": {"rot": [0, 0, 0]}},
    });
    let held = items.as_object_mut().expect("items");
    held.extend(things.as_object().expect("things").clone());
    for (k, (id, item)) in held.iter_mut().enumerate() {
        item["id"] = json!(id);
        item["name"] = json!(id);
        item["layer"] = json!("main");
        item["order"] = json!(format!("a{k:04}"));
    }
    json!({
        "format": 1, "id": "materials-in-a-final", "profile": "scene", "title": "One material in the sun",
        "description": "A #2773 and #6284 fixture: a part lit by one sun, seen straight on.",
        "size": [SIDE, SIDE], "camera": "cam", "seed": 2773, "transport": {"span": "1s"},
        "requires": {"modules": {"scene3d": "^1"}},
        "layers": {"main": {"writer": "agent:a", "title": "Main", "order": "a0"}},
        "items": items,
    })
}

fn folder(test: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("deep-6284-{test}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).expect("the test's folder");
    dir
}

fn answered(dir: &Path, calls: &[Value]) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_deep-gpu"))
        .arg("run")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("deep-gpu runs");
    let line = json!({"out": dir, "calls": calls});
    writeln!(child.stdin.take().expect("stdin"), "{line}").expect("the scenario is written");
    let out = child.wait_with_output().expect("deep-gpu exits");
    let text = String::from_utf8_lossy(&out.stdout);
    serde_json::from_str(text.lines().last().expect("an answer"))
        .unwrap_or_else(|e| panic!("the answer is JSON ({e}): {text}"))
}

fn floats<const N: usize>(dir: &Path, name: &Value) -> Vec<[f64; N]> {
    let name = (name.as_str()).unwrap_or_else(|| panic!("a file's name, not {name}"));
    let bytes = std::fs::read(dir.join(format!("{name}.f32"))).expect("the numbers");
    let all: Vec<f64> = (bytes.as_chunks::<4>().0.iter())
        .map(|b| f64::from(f32::from_le_bytes(*b)))
        .collect();
    all.as_chunks::<N>().0.to_vec()
}

fn drawn<const N: usize>(test: &str, calls: [(&Value, bool, u32); N]) -> [Drawn; N] {
    let dir = folder(test);
    let mut asked = Vec::new();
    for (k, (doc, traced, samples)) in calls.into_iter().enumerate() {
        let path = dir.join(format!("doc-{k}.json"));
        std::fs::write(&path, doc.to_string()).expect("the document is written");
        let look = deep_canvas_effects::particles::neutral_look(doc);
        let mut call = json!({"call": "view3d", "class": "export", "doc": path, "look": look, "size": [SIDE, SIDE], "fps": 30,
                              "from": 0, "frames": 1, "capture": "every", "targets": ["linear"], "receipt": true});
        if traced {
            call["export"] = json!({"frames": "path_traced", "path": {"samples": samples, "denoise": "none"},
                                    "match": {"iou": 0, "exposure": 100}});
        }
        asked.push(call);
    }
    let answer = answered(&dir, &asked);
    let frames = std::array::from_fn(|k| {
        let reply = &answer["replies"][k];
        let linear = &reply["frames"][0]["linear"];
        assert!(linear.is_string(), "the linear frame of call {k}: {answer}");
        Drawn {
            red: floats::<4>(&dir, linear).iter().map(|px| px[0]).collect(),
            receipt: reply["receipt"].clone(),
        }
    });
    std::fs::remove_dir_all(&dir).expect("the test's folder is removed");
    frames
}

fn writes(output: &str, value: &Value, ty: &str) -> Value {
    json!({"kind": "gpu.material@1", "params": {
        "kind": "material", "origin": "composed", "about": "One output, the same everywhere.",
        "steps": {"same": {"op": "const@1", "args": {"value": value, "type": ty}}},
        "outputs": {output: "same"}, "cost": {"ns_per_px": 50},
    }})
}

fn ball(skin: &Value) -> Value {
    json!({
        "skin": {"kind": "material@1", "params": skin},
        "ball": {"kind": "ball@1", "params": {"radius": 1, "segments": 128}, "at": {"pos": [0, 0, 0]}, "material": "skin"},
    })
}

fn with(mut things: Value, id: &str, item: Value) -> Value {
    things[id] = item;
    things
}

fn under_a_bent_coat(degrees: f64, base: u32, coat_roughness: f64) -> Value {
    let skin = json!({"base_color": [base, base, base, 1], "roughness": 1, "coat": 1,
                      "coat_roughness": coat_roughness, "op": "bend"});
    let (x, z) = degrees.to_radians().sin_cos();
    with(
        ball(&skin),
        "bend",
        writes("coat_normal", &json!([x, 0, z]), "vec3"),
    )
}

#[test]
fn light_that_reflects_inside_a_colored_block_is_not_counted_a_second_time_on_the_floor_below() {
    let floor = 0.8;
    let doc = seen_from(
        0.5,
        1.0,
        &json!({
            "white": {"kind": "material@1", "params": {"base_color": [floor, floor, floor, 1], "roughness": 1, "specular_level": 0}},
            "glass": {"kind": "material@1", "params": {"base_color": [1, 0.6, 0.3, 1], "transmission": 1, "roughness": 0, "ior": 1.5,
                                                       "shadow": "colored"}},
            "floor": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "white"},
            "block": {"kind": "mark.box@1", "params": {"size": [1, 1, 0.5]}, "at": {"pos": [0, 0, 1]}, "material": "glass"},
        }),
    );
    let [mut traced] = drawn("block", [(&doc, true, 64)]);
    traced.red.sort_by(f64::total_cmp);
    let (middle, brightest) = (traced.red[traced.red.len() / 2], traced.brightest());
    assert!(
        (middle / floor - 1.0).abs() < 0.05,
        "the block lets all red light through to the floor: its middle pixel reads {middle}, not {floor}"
    );
    assert!(
        brightest < 1.25 * middle,
        "the brightest pixel of the floor reads {brightest}, {:.1} times the middle one's {middle}",
        brightest / middle
    );
}

#[test]
fn an_operator_stretches_a_highlight_in_a_final_as_the_materials_own_field_does() {
    let metal = |strength: f64, rotation: u32| {
        json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.4,
               "anisotropy": {"strength": strength, "rotation": rotation}})
    };
    let faint = metal(0.2, 0);
    let mut driven = faint.clone();
    driven["op"] = json!("brush");
    let brush = writes("anisotropy", &json!([0.9, 30]), "vec2");
    let own = seen_from(4.0, 2.2, &ball(&metal(0.9, 30)));
    let driven = seen_from(4.0, 2.2, &with(ball(&driven), "brush", brush));
    let faint = seen_from(4.0, 2.2, &ball(&faint));
    let calls = [(&own, true, 16), (&driven, true, 16), (&faint, true, 16)];
    let [own, driven, faint] = drawn("stretch", calls);
    let apart = |other: &Drawn| {
        let off = (driven.red.iter().zip(&other.red)).map(|(a, b)| (a - b).abs());
        off.fold(0.0, f64::max) / own.brightest()
    };
    let (from_own, from_faint) = (apart(&own), apart(&faint));
    assert!(
        from_own < 0.02 && from_faint > 0.1,
        "the operator's highlight is {from_own:.3} of the brightest pixel off the material's own, and {from_faint:.3} off the one it replaces"
    );
}

#[test]
fn a_brushed_metal_sends_back_as_much_of_an_even_sky_in_the_real_time_frame_as_in_a_final() {
    let skin = json!({"base_color": [0.3, 0.3, 0.3, 1], "metallic": 1, "roughness": 0.1,
                      "anisotropy": {"strength": 1, "rotation": 30}});
    let sky = json!({"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
                                                 "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}});
    let mut doc = seen_from(4.0, 1.4, &with(ball(&skin), "sky", sky));
    let items = doc["items"].as_object_mut().expect("items");
    items.remove("sun").expect("the sun");
    let [live, traced] = drawn("even-sky", [(&doc, false, 0), (&doc, true, 64)]).map(|d| d.mean());
    assert!(
        (live / traced - 1.0).abs() < 0.03,
        "a brushed metal ball under an even sky reads {live:.4} in the real-time frame and {traced:.4} in a final"
    );
}

#[test]
fn a_film_on_a_brushed_plate_reflects_as_much_in_the_real_time_frame_as_in_a_final() {
    let sky = json!({"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
                                                 "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}});
    let filmed = |metal: bool, grain: u32| {
        let (base, ior, thickness) = if metal {
            (0.9, 1.3, 400)
        } else {
            (0.0, 1.45, 500)
        };
        let things = json!({
            "sky": sky,
            "skin": {"kind": "material@1", "params": {"base_color": [base, base, base, 1], "metallic": u8::from(metal), "roughness": 0.2,
                "anisotropy": {"strength": 1, "rotation": grain}, "iridescence": {"weight": 1, "ior": ior, "thickness": thickness}}},
            "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "at": {"rot": [0, 70, 0]}, "material": "skin"},
        });
        let mut doc = seen_from(6.0, 0.5, &things);
        let items = doc["items"].as_object_mut().expect("items");
        items.remove("sun").expect("the sun");
        doc
    };
    for (metal, grain) in [(true, 0), (true, 90), (false, 0), (false, 90)] {
        let doc = filmed(metal, grain);
        let read = drawn("brushed-film", [(&doc, false, 0), (&doc, true, 64)]);
        let [live, traced] = read.map(|d| d.mean());
        let base = if metal { "metal" } else { "black plastic" };
        assert!(
            (live - traced).abs() < 0.02,
            "a film on {base} brushed at {grain} degrees reflects {live:.3} of a white sky in the real-time frame and {traced:.3} in a final"
        );
    }
}

#[test]
fn a_brushed_metal_under_an_area_light_reads_in_the_real_time_frame_as_in_a_final() {
    let skin = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.25,
                      "anisotropy": {"strength": 0.85, "rotation": 30}});
    let coated = json!({"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.3, "coat": 1, "coat_roughness": 0.1,
                        "anisotropy": {"strength": 0.85, "rotation": 30}});
    let near = json!({"pos": [1.1, 0.6, 1.4], "rot": [-18, 38, 0]});
    let front = json!({"pos": [0, 0, 4], "rot": [0, 0, 0]});
    let balls = [
        (&skin, "rect", &near),
        (&skin, "disk", &front),
        (&coated, "rect", &front),
    ];
    for (material, shape, at) in balls {
        let light = json!({"kind": "light.area@1", "at": at,
                           "params": {"power": 900, "range": 40, "shape": shape, "size": [1.2, 1.2]}});
        let doc = seen_from(6.0, 2.2, &with(ball(material), "sun", light));
        let read = drawn("area-light", [(&doc, false, 0), (&doc, true, 128)]);
        let [live, traced] = read.map(|d| d.mean());
        assert!(
            (live / traced - 1.0).abs() < 0.05,
            "under a {shape} light at {at} a ball of {material} reads {live:.3} in the real-time frame and {traced:.3} in a final"
        );
    }
}

#[test]
fn a_long_area_light_draws_no_stripes_on_a_smooth_brushed_metal() {
    let things = json!({
        "sun": {"kind": "light.area@1", "at": {"pos": [0, 0, 2.4]},
                "params": {"power": 900, "range": 40, "shape": "rect", "size": [2, 0.4]}},
        "skin": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "metallic": 1, "roughness": 0.08,
                                                  "anisotropy": {"strength": 0.5, "rotation": 90}}},
        "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "material": "skin"},
    });
    let doc = seen_from(6.0, 2.2, &things);
    let [live] = drawn("long-light", [(&doc, false, 0)]);
    let row = &live.red[SIDE * SIDE / 2..][..SIDE];
    let most = |part: &[f64]| part.iter().copied().fold(0.0, f64::max);
    let dip = (0..SIDE).map(|x| most(&row[..=x]).min(most(&row[x..])) - row[x]);
    let deepest = most(&dip.collect::<Vec<_>>()) / most(row);
    assert!(
        deepest < 0.1,
        "a smooth brushed plate under a long light dips by {deepest:.3} of its brightest pixel between two brighter ones: {row:.0?}"
    );
}

#[test]
fn an_operators_coat_normal_and_glass_color_read_in_a_final_as_in_the_real_time_frame() {
    let coat = seen_from(4.0, 2.2, &under_a_bent_coat(20.0, 0, 0.4));
    let mut glass = seen_from(
        1.0,
        1.0,
        &json!({
            "tint": writes("base_color", &json!([0.3, 1, 1]), "vec3"),
            "glow": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "unlit": true}},
            "glass": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": 0, "ior": 1.3, "op": "tint"}},
            "wall": {"kind": "mark.box@1", "params": {"size": [9, 9, 0.1]}, "at": {"pos": [0, 0, -2]}, "material": "glow"},
            "pane": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.01]}, "at": {"pos": [0, 0, 0]}, "material": "glass"},
        }),
    );
    glass["items"]["sun"]["at"]["rot"] = json!([-60, 0, 0]);
    let calls = [
        (&coat, false, 0),
        (&coat, true, 64),
        (&glass, false, 0),
        (&glass, true, 64),
    ];
    let [coat, traced_coat, glass, traced_glass] = drawn("written", calls);
    let off = (coat.red.iter().zip(&traced_coat.red)).map(|(a, b)| (a - b).abs());
    let off = off.sum::<f64>() / coat.red.iter().sum::<f64>();
    assert!(
        off < 0.1,
        "the bent coat's highlight is {off:.3} of its light off the real-time one"
    );
    let share = traced_glass.mean() / glass.mean();
    assert!(
        (share - 1.0).abs() < 0.05,
        "red glass by an operator lets through {:.3} in a final and {:.3} in real time",
        traced_glass.mean(),
        glass.mean()
    );
}

fn sheet(x: &str, y: &str) -> Value {
    json!({"kind": "surface@1", "params": {"fn": {"x": x, "y": y, "z": "0"}, "u": [-2, 2], "v": [-2, 2], "max": [16, 16]},
           "material": "glass"})
}

fn before_a_wall(glass: &Value, sky: u32, part: Value) -> Value {
    let glow = |light: f64| json!({"kind": "material@1", "params": {"base_color": [light, light, light, 1], "unlit": true}});
    let mut doc = seen_from(
        1.0,
        0.1,
        &json!({
            "sky": {"kind": "sky@1", "params": {"top": [sky, sky, sky, 1], "low": [sky, sky, sky, 1],
                                                 "ambient_top": [sky, sky, sky], "ambient_low": [sky, sky, sky]}},
            "glow": glow(0.3),
            "glass": {"kind": "material@1", "params": glass},
            "wall": {"kind": "mark.box@1", "params": {"size": [99, 99, 0.1]}, "at": {"pos": [0, 0, -4]}, "material": "glow"},
            "part": part,
        }),
    );
    let items = doc["items"].as_object_mut().expect("items");
    items.remove("sun").expect("the sun");
    doc
}

#[test]
fn a_sheet_of_glass_lets_through_and_reflects_what_a_thin_closed_pane_does_from_either_side() {
    let pane = json!({"kind": "mark.box@1", "params": {"size": [4, 4, 0.01]}, "material": "glass"});
    for roughness in [0.0, 0.5] {
        let glass = json!({"base_color": [0.5, 1, 1, 1], "transmission": 1, "roughness": roughness, "ior": 1.5});
        let [pane, front, back] = [pane.clone(), sheet("u", "v"), sheet("v", "u")]
            .map(|part| before_a_wall(&glass, 1, part));
        let calls = [(&pane, true, 64), (&front, true, 64), (&back, true, 64)];
        let [pane, front, back] = drawn("sheet", calls).map(|d| d.mean());
        assert!(
            (front / pane - 1.0).abs() < 0.03 && (back / pane - 1.0).abs() < 0.03,
            "at roughness {roughness} a sheet of glass reads {front:.4} from its front and {back:.4} from its back, and a thin pane {pane:.4}"
        );
    }
}

#[test]
fn a_wall_shows_at_its_full_light_through_frosted_glass_that_bends_none() {
    let pane = json!({"kind": "mark.box@1", "params": {"size": [4, 4, 0.01]}, "material": "glass"});
    let behind = |roughness: f64, part: &Value| {
        let glass = json!({"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": roughness, "ior": 1});
        before_a_wall(&glass, 0, part.clone())
    };
    let [satin, frosted, chalky] = [0.1, 0.3, 1.0].map(|roughness| behind(roughness, &pane));
    let sheet = behind(0.3, &sheet("u", "v"));
    let calls = [&satin, &frosted, &chalky, &sheet].map(|doc| (doc, true, 64));
    let seen = drawn("bends-none", calls).map(|d| d.mean());
    assert!(
        seen.iter().all(|light| (light / 0.3 - 1.0).abs() < 0.01),
        "a wall of 0.3 reads {seen:.4?} through panes of roughness 0.1, 0.3 and 1 and a sheet of 0.3"
    );
}

#[test]
fn a_solid_of_two_glasses_bends_and_absorbs_light_as_a_solid_of_one_does() {
    let glass = |ior: f64| {
        json!({"base_color": [0.5, 1, 1, 1], "transmission": 1, "roughness": 0, "ior": ior,
               "absorption": {"thickness": 0.4, "attenuation": {"color": [0.5, 1, 1], "distance": 0.4}}})
    };
    let mut slab = json!({"kind": "slab@1", "params": {"size": [2, 2, 0.4]}, "material": "glass"});
    let whole = before_a_wall(&glass(1.5), 0, slab.clone());
    slab["materials"] = json!({"top": "lid"});
    let mut split = before_a_wall(&glass(1.5), 0, slab);
    split["items"]["lid"] = split["items"]["glass"].clone();
    split["items"]["lid"]["id"] = json!("lid");
    split["items"]["lid"]["params"] = glass(1.4);
    let calls = [(&whole, true, 64), (&split, true, 64)];
    let [whole, split] = drawn("split", calls).map(|d| d.mean());
    assert!(
        (split / whole - 1.0).abs() < 0.02,
        "a slab reads {split:.4} with a lid of another glass and {whole:.4} without"
    );
}

fn in_the_light(id: &str, light: &Value, view_width: f64, things: &Value) -> Value {
    let mut doc = seen_from(0.5, view_width, &with(things.clone(), id, light.clone()));
    if id == "sky" {
        let items = doc["items"].as_object_mut().expect("items");
        items.remove("sun").expect("the sun");
    }
    doc
}

fn pane(shadow: &str, roughness: f64, z: f64) -> Value {
    json!({
        "glass": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": roughness, "shadow": shadow}},
        "pane": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.02]}, "at": {"pos": [0, 0, z]}, "material": "glass"},
    })
}

fn chalk() -> Value {
    json!({"kind": "material@1", "params": {"base_color": [0.5, 0.5, 0.5, 1], "roughness": 1, "specular_level": 0}})
}

#[test]
fn light_reaches_a_floor_once_through_glass_that_casts_a_colored_shadow_or_none() {
    let lights = [
        (
            "sun",
            json!({"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 5}, "at": {"rot": [0, 20, 0]}}),
        ),
        (
            "sun",
            json!({"kind": "light.area@1", "params": {"power": 3000, "size": [1, 1]}, "at": {"pos": [0, 0, 3]}}),
        ),
        (
            "sky",
            json!({"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
                                               "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}}),
        ),
    ];
    let above = [json!({}), pane("auto", 0.0, 1.0), pane("colored", 0.0, 1.0)];
    let docs: [Value; 9] = std::array::from_fn(|k| {
        let mut things = above[k % 3].clone();
        things["chalk"] = chalk();
        things["floor"] = json!({"kind": "mark.box@1", "params": {"size": [9, 9, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "chalk"});
        let (id, light) = &lights[k / 3];
        in_the_light(id, light, 0.1, &things)
    });
    let calls: [_; 9] = std::array::from_fn(|k| (&docs[k], true, 64));
    let read = drawn("floor", calls).map(|d| d.mean());
    for ((_, light), floors) in lights.iter().zip(read.chunks(3)) {
        assert!(
            floors.iter().all(|f| (f / floors[0] - 1.0).abs() < 0.15),
            "in {light} the floor reads {floors:.3?}: bare, under clear glass and under glass that casts in color"
        );
    }
}

#[test]
fn flakes_keep_their_share_of_the_light_that_passes_glass_whose_shadow_is_colored() {
    let docs = [0.0, 0.5, 1.0].map(|weight| {
        let mut things = pane("colored", 0.0, 1.0);
        things["glass"]["params"]["flakes"] = json!({"weight": weight, "color": [0, 0, 0]});
        things["chalk"] = chalk();
        things["floor"] = json!({"kind": "mark.box@1", "params": {"size": [9, 9, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "chalk"});
        seen_from(0.5, 0.1, &things)
    });
    for traced in [false, true] {
        let calls: [_; 3] = std::array::from_fn(|k| (&docs[k], traced, 64));
        let [bare, half, whole] = drawn("flaked-glass", calls).map(|d| d.mean());
        assert!(
            (half / bare - 0.5).abs() < 0.05 && whole / bare < 0.05,
            "traced {traced}: a floor under clear glass reads {bare:.3}, {half:.3} once flakes cover half of the glass and {whole:.3} once they cover it all"
        );
    }
}

#[test]
fn a_lamp_shines_as_brightly_through_glass_that_casts_a_colored_shadow_or_none() {
    let lamp = json!({"kind": "light.area@1", "params": {"power": 3000, "size": [1, 1]}, "at": {"pos": [0, 0, -2], "rot": [0, 180, 0]}});
    let through =
        |shadow, roughness| in_the_light("sun", &lamp, 0.1, &pane(shadow, roughness, 0.0));
    for roughness in [0.0, 0.5] {
        let docs = ["auto", "colored"].map(|shadow| through(shadow, roughness));
        let read = drawn("lamp", [(&docs[0], true, 256), (&docs[1], true, 256)]);
        let [clear, colored] = read.map(|d| d.mean());
        assert!(
            (clear / colored - 1.0).abs() < 0.05,
            "a lamp behind glass of roughness {roughness} reads {clear:.1} where the glass casts nothing and {colored:.1} where it casts in color"
        );
    }
}

#[test]
fn a_ball_inside_glass_takes_the_light_that_bends_into_it_whatever_shadow_the_glass_casts() {
    let sun = json!({"kind": "light.sun@1", "params": {"illuminance": PI, "angle": 5}, "at": {"rot": [0, 60, 0]}});
    let round = |radius: f64, material: &str| json!({"kind": "ball@1", "params": {"radius": radius, "segments": 64}, "at": {"pos": [0, 0, -1]}, "material": material});
    let docs = ["cast", "auto", "colored"].map(|shadow| {
        let mut things = pane(shadow, 0.0, 0.0);
        things["pane"] = round(0.5, "glass");
        things["lens"] = round(0.35, "glass");
        things["chalk"] = chalk();
        things["seed"] = round(0.2, "chalk");
        in_the_light("sun", &sun, 0.1, &things)
    });
    let calls = [
        (&docs[0], true, 64),
        (&docs[1], true, 64),
        (&docs[2], true, 64),
    ];
    let [cast, clear, colored] = drawn("inside", calls).map(|d| d.mean());
    assert!(
        (clear / cast - 1.0).abs() < 0.1 && (colored / cast - 1.0).abs() < 0.1,
        "a ball inside glass reads {cast:.3} where the glass casts its whole shadow, {clear:.3} where it casts none and {colored:.3} where it casts in color"
    );
}

#[test]
fn glass_takes_up_the_light_its_thickness_asks_for_at_any_scale() {
    let glass = |thickness: f64| {
        json!({"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": 0,
               "absorption": {"thickness": thickness, "attenuation": {"color": [0.5, 1, 1], "distance": 0.4}}})
    };
    let ball = json!({"kind": "ball@1", "params": {"radius": 0.2, "segments": 96}, "at": {"scale": [2, 2, 2]}, "material": "glass"});
    let ball = before_a_wall(&glass(0.4), 0, ball);
    let sheet = before_a_wall(&glass(0.4), 0, sheet("v", "u"));
    let calls = [
        (&ball, false, 0),
        (&ball, true, 64),
        (&sheet, false, 0),
        (&sheet, true, 64),
    ];
    let [ball, traced_ball, sheet, traced_sheet] = drawn("absorbs", calls).map(|d| d.mean());
    assert!(
        (traced_ball / ball - 1.0).abs() < 0.05 && (traced_sheet / sheet - 1.0).abs() < 0.05,
        "a ball at twice its size reads {traced_ball:.4} in a final and {ball:.4} in real time, and a sheet {traced_sheet:.4} and {sheet:.4}"
    );
}

#[test]
fn a_bent_coat_loses_no_light_and_does_not_shine_where_it_faces_away() {
    let sky = json!({"kind": "sky@1", "params": {"top": [1, 1, 1, 1], "low": [1, 1, 1, 1],
                                                 "ambient_top": [1, 1, 1], "ambient_low": [1, 1, 1]}});
    let mut white = seen_from(4.0, 2.2, &with(under_a_bent_coat(20.0, 1, 0.2), "sky", sky));
    let items = white["items"].as_object_mut().expect("items");
    items.remove("sun").expect("the sun");
    items["skin"]["params"]["specular_level"] = json!(0);
    let mut black = seen_from(4.0, 2.2, &under_a_bent_coat(35.0, 0, 0.4));
    black["items"]["sun"]["at"]["rot"] = json!([0, -130, 0]);
    let calls = [(&white, true, 64), (&black, false, 0), (&black, true, 64)];
    let [white, black, traced_black] = drawn("bent", calls);
    assert!(
        (white.mean() - 1.0).abs() < 0.005,
        "a white ball under a bent coat sends back {:.4} of an even sky's light",
        white.mean()
    );
    let (glint, real) = (traced_black.brightest(), black.brightest());
    assert!(
        glint > 0.5 * real && glint < 2.0 * real,
        "a sun low behind a bent coat glints at {glint:.2} in a final and {real:.2} in real time"
    );
}

#[test]
fn a_glow_leaves_through_the_coat_an_operator_lays_and_bends_by_the_coats_own_normal() {
    let (x, z) = 80f64.to_radians().sin_cos();
    let mut doc = seen_from(
        1.0,
        1.0,
        &json!({
            "lacquer": {"kind": "gpu.material@1", "params": {
                "kind": "material", "origin": "composed", "about": "A glow of 1 under a full coat that leans 80 degrees off the view.",
                "steps": {"full": {"op": "const@1", "args": {"value": 1, "type": "f32"}},
                          "lit": {"op": "const@1", "args": {"value": [1, 1, 1], "type": "vec3"}},
                          "leaning": {"op": "const@1", "args": {"value": [x, 0, z], "type": "vec3"}}},
                "outputs": {"coat": "full", "coat_normal": "leaning", "emission": "lit"}, "cost": {"ns_per_px": 50},
            }},
            "glow": {"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "coat": 0.5, "op": "lacquer"}},
            "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.01]}, "at": {"pos": [0, 0, 0]}, "material": "glow"},
        }),
    );
    (doc["items"].as_object_mut().expect("items").remove("sun")).expect("the sun");
    let [real, traced] = drawn("glow", [(&doc, false, 0), (&doc, true, 16)]);
    for (way, light) in [
        ("the real-time frame", real.mean()),
        ("a final", traced.mean()),
    ] {
        assert!(
            (light / 0.590 - 1.0).abs() < 0.01,
            "a glow of 1 under a coat that leans 80 degrees leaves as {light:.3} in {way}, not 0.590"
        );
    }
}

#[test]
fn a_pattern_far_smaller_than_a_pixel_draws_flat_at_its_average_in_a_final() {
    let wall = |view_width: f64| {
        let side = 1.2 * view_width;
        seen_from(
            4.0,
            view_width,
            &json!({
                "stone": {"kind": "material@1", "params": {"base_color": [0.8, 0.8, 0.8, 1], "roughness": 1, "specular_level": 0, "pattern": "stone_courses"}},
                "wall": {"kind": "mark.box@1", "params": {"size": [side, side, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "stone"},
            }),
        )
    };
    let [near, far] = drawn("far", [(&wall(6.4), true, 16), (&wall(256.0), true, 16)]);
    let grain = |d: &Drawn| {
        let mean = d.mean();
        let squares = d.red.iter().map(|v| (v / mean - 1.0).powi(2)).sum::<f64>();
        (squares / d.red.len() as f64).sqrt()
    };
    assert!(
        grain(&near) > 0.05,
        "the stones up close vary by {:.4}",
        grain(&near)
    );
    let tone = far.mean() / near.mean();
    assert!(
        grain(&far) < 0.005 && (tone - 1.0).abs() < 0.05,
        "the stones at 4 m a pixel vary by {:.4} and are {tone:.3} times as bright as up close",
        grain(&far)
    );
}

#[test]
fn a_pattern_keeps_its_detail_behind_a_haze_that_scatters_light_straight_on() {
    let stones = json!({
        "stones": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "unlit": true, "pattern": "stone_courses"}},
        "wall": {"kind": "mark.box@1", "params": {"size": [99, 99, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "stones"},
    });
    let haze = json!({"kind": "volume@1", "at": {"pos": [0, 0, 2.25]}, "params": {
        "kind": "fog", "shape": "box", "size": [9, 9, 0.5], "edge": 0, "density": 1,
        "medium": {"sigma_a": [0, 0, 0], "sigma_s": [4, 4, 4], "phase": "hg", "g": 0.999}}});
    let bare = seen_from(4.0, 2.0, &stones);
    let hazy = seen_from(4.0, 2.0, &with(stones, "haze", haze));
    let [bare, hazy] = drawn("haze", [(&bare, true, 256), (&hazy, true, 256)]).map(|d| {
        let mean = d.mean();
        let squares = d.red.iter().map(|r| (r / mean - 1.0).powi(2)).sum::<f64>();
        (squares / d.red.len() as f64).sqrt()
    });
    assert!(
        hazy > bare * 0.8,
        "the stones vary by {hazy:.4} of their mean behind a haze and by {bare:.4} without it"
    );
}

#[test]
fn a_glossy_slab_mirrors_a_pattern_as_sharply_over_rough_metal_as_over_black() {
    let mirrored = |under: Value| {
        let slabs = json!([under, {"kind": "dielectric", "ior": 4, "roughness": 0.05}]);
        let things = json!({
            "skin": {"kind": "material.slabs@1", "params": {"slabs": slabs}},
            "stones": {"kind": "material@1", "params": {"base_color": [1, 1, 1, 1], "unlit": true, "pattern": "stone_courses"}},
            "plate": {"kind": "mark.box@1", "params": {"size": [4, 4, 0.1]}, "at": {"pos": [0, 0, -0.05]}, "material": "skin"},
            "wall": {"kind": "mark.box@1", "params": {"size": [99, 99, 0.1]}, "at": {"pos": [0, 0, 4]}, "material": "stones"},
        });
        seen_from(1.0, 1.0, &things)
    };
    let over_black = mirrored(json!({"kind": "base", "color": [0, 0, 0]}));
    let over_metal =
        mirrored(json!({"kind": "conductor", "color": [0.9, 0.9, 0.9], "roughness": 0.5}));
    let frames = drawn("slab", [(&over_black, true, 64), (&over_metal, true, 64)]);
    let [black, metal] = frames.map(|d| {
        let mean = d.mean();
        (d.red.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / d.red.len() as f64).sqrt()
    });
    assert!(
        metal > black * 0.8,
        "the mirrored stones vary by {metal:.4} over rough metal and by {black:.4} over black"
    );
}

#[test]
fn only_the_real_time_frame_lists_the_brushed_glass_it_refracts_through_a_round_lobe() {
    let skin = json!({"base_color": [0.5, 0.5, 0.5, 1], "transmission": 1, "roughness": 0.3,
                      "anisotropy": {"strength": 0.8, "rotation": 0}});
    let doc = seen_from(4.0, 2.2, &ball(&skin));
    let [live, traced] = drawn("listed", [(&doc, false, 1), (&doc, true, 1)]);
    assert_eq!(
        live.receipt["warnings"],
        json!([{"item": "ball", "what": "anisotropic_transmission"}])
    );
    assert_eq!(traced.receipt["warnings"], Value::Null);
    assert_eq!(traced.receipt["final"]["drawn_without"], Value::Null);
}

fn long_axis(red: &[f64]) -> (f64, f64) {
    let at = |k: usize| [(k % SIDE) as f64, -((k / SIDE) as f64)];
    let total: f64 = red.iter().sum();
    let mean = |f: &dyn Fn([f64; 2]) -> f64| {
        (red.iter().enumerate())
            .map(|(k, v)| v * f(at(k)))
            .sum::<f64>()
            / total
    };
    let (cx, cy) = (mean(&|p| p[0]), mean(&|p| p[1]));
    let xx = mean(&|p| (p[0] - cx).powi(2));
    let yy = mean(&|p| (p[1] - cy).powi(2));
    let xy = mean(&|p| (p[0] - cx) * (p[1] - cy));
    let (middle, half) = ((xx + yy) / 2.0, ((xx - yy) / 2.0).hypot(xy));
    let angle = 0.5 * (2.0 * xy).atan2(xx - yy).to_degrees();
    (angle, ((middle + half) / (middle - half)).sqrt())
}

#[test]
fn a_glow_seen_through_glass_brushed_at_a_slant_spreads_along_the_brushing() {
    let planar = json!({"planar": {"axis": "z"}});
    let slab = json!({"kind": "slab@1", "params": {"size": [1, 1, 0.002], "uv0": planar}, "at": {"pos": [0, -0.5, 0]}, "material": "glass"});
    let turned = json!({"kind": "slab@1", "params": {"size": [1, 1, 0.002], "uv0": planar}, "at": {"pos": [0, -0.5, 0], "rot": [0, 180, 0]}, "material": "glass"});
    let seen_through = |part: &Value| {
        let glass = json!({"base_color": [1, 1, 1, 1], "transmission": 1, "roughness": 0.3, "ior": 1.5,
                           "anisotropy": {"strength": 0.5, "rotation": 45}});
        let mut doc = seen_from(
            2.0,
            1.0,
            &json!({
                "glass": {"kind": "material@1", "params": glass},
                "glow": {"kind": "material@1", "params": {"base_color": [0, 0, 0, 1], "specular_level": 0, "emission": [1, 1, 1]}},
                "disk": {"kind": "mark.cylinder@1", "params": {"size": [0.1, 0.002, 0.1]}, "at": {"pos": [0, 0, -2], "rot": [90, 0, 0]}, "material": "glow"},
                "pane": part,
            }),
        );
        doc["items"].as_object_mut().expect("items").remove("sun");
        doc
    };
    let [slab, turned, front, back] = [
        slab,
        turned,
        sheet("u / 4", "v / 4"),
        sheet("-u / 4", "v / 4"),
    ]
    .map(|p| seen_through(&p));
    let calls = [&slab, &turned, &front, &back].map(|doc| (doc, true, 1024));
    let read = drawn("slant", calls).map(|d| long_axis(&d.red));
    let slants = [-45.0, 45.0, -45.0, 45.0];
    for ((pane, slant), (angle, ratio)) in ([
        "a slab",
        "a slab from behind",
        "a sheet",
        "a sheet from behind",
    ]
    .iter())
    .zip(slants)
    .zip(read)
    {
        assert!(
            (angle - slant).abs() < 3.0 && ratio > 1.6,
            "through {pane} brushed along {slant} degrees the glow is {ratio:.2} times as long as wide, at {angle:.1} degrees"
        );
    }
}

#[test]
fn a_brushed_sheet_of_metal_shows_one_line_of_brushing_from_either_side() {
    let metal = json!({"base_color": [1, 1, 1, 1], "metallic": 1, "roughness": 0.25,
                       "anisotropy": {"strength": 0.5, "rotation": 45}});
    let [front, back] = ["u / 4", "-u / 4"].map(|x| {
        let glass = json!({"kind": "material@1", "params": metal});
        let mut doc = seen_from(
            1.2,
            1.0,
            &json!({"glass": glass, "sheet": sheet(x, "v / 4")}),
        );
        doc["items"]["cam"]["params"] =
            json!({"position": [0, 0, 1.2], "target": [0, 0, 0], "fov": 45});
        doc
    });
    let calls = [
        (&front, false, 1),
        (&back, false, 1),
        (&front, true, 256),
        (&back, true, 256),
    ];
    let read = drawn("either side", calls).map(|d| long_axis(&d.red).0);
    for (frame, front, back) in [
        ("the real-time frame", read[0], read[1]),
        ("a final", read[2], read[3]),
    ] {
        assert!(
            (front + 45.0).abs() < 3.0 && (back - 45.0).abs() < 3.0,
            "in {frame} the brushing lies at {front:.1} degrees from the front and {back:.1} from behind"
        );
    }
}

#[test]
fn brushed_glass_sends_light_where_its_density_says() {
    const RINGS: usize = 512;
    const SECTORS: usize = 512;
    let dir = folder("density");
    let sphere: Vec<[f64; 3]> = (0..RINGS * SECTORS)
        .map(|k| {
            let down = PI * ((k / SECTORS) as f64 + 0.5) / RINGS as f64;
            let turn = 2.0 * PI * ((k % SECTORS) as f64 + 0.5) / SECTORS as f64;
            [down.sin() * turn.cos(), down.sin() * turn.sin(), down.cos()]
        })
        .collect();
    let bytes: Vec<u8> = (sphere.iter().flatten())
        .flat_map(|x| (*x as f32).to_le_bytes())
        .collect();
    let directions = dir.join("directions.f32");
    std::fs::write(&directions, bytes).expect("the directions are written");
    let views = [0.0, 45.0, 70.0];
    let calls: Vec<Value> = (views.iter())
        .flat_map(|view| {
            let lobe = json!({"call": "final_lobe", "lobe": "transmission", "roughness": 0.3, "view": view,
                              "anisotropy": {"strength": 0.8, "rotation": 30}});
            let mut draw = lobe.clone();
            draw["mode"] = json!("draw");
            draw["count"] = json!(1 << 18);
            let mut eval = lobe;
            eval["mode"] = json!("eval");
            eval["directions"] = json!(directions);
            [draw, eval]
        })
        .collect();
    let answer = answered(&dir, &calls);
    let (sin, cos) = 30f64.to_radians().sin_cos();
    let spread = |d: &[f64]| [d[0] * cos + d[1] * sin, d[1] * cos - d[0] * sin].map(|x| x * x);
    for (k, view) in views.iter().enumerate() {
        let draws = floats::<5>(&dir, &answer["replies"][2 * k]["samples"]);
        let values = floats::<2>(&dir, &answer["replies"][2 * k + 1]["values"]);
        let mut drawn = [0.0; 2];
        for d in &draws {
            let s = spread(d);
            drawn = [0, 1].map(|i| drawn[i] + s[i] / draws.len() as f64);
        }
        let mut whole = 0.0;
        let mut stated = [0.0; 2];
        for (d, v) in sphere.iter().zip(&values) {
            let s = spread(d);
            let share = v[0] * d[0].hypot(d[1]) * 2.0 * PI * PI / sphere.len() as f64;
            whole += share;
            stated = [0, 1].map(|i| stated[i] + s[i] * share);
        }
        assert!(
            (whole - 1.0).abs() < 0.02,
            "seen at {view} degrees the density adds up to {whole:.4}"
        );
        for (way, d, s) in [
            ("along", drawn[0], stated[0]),
            ("across", drawn[1], stated[1]),
        ] {
            assert!(
                (d / s - 1.0).abs() < 0.03,
                "seen at {view} degrees the light spreads {d:.4} {way} the brushing and its density says {s:.4}"
            );
        }
        assert!(
            *view > 0.0 || drawn[0] > 3.0 * drawn[1],
            "seen straight on the light spreads {:.4} along the brushing and {:.4} across it",
            drawn[0],
            drawn[1]
        );
    }
    std::fs::remove_dir_all(&dir).expect("the test's folder is removed");
}
