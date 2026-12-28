use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_with, Labels, Refused, Scene};
use serde_json::{json, Value};

const FLICKS: i64 = 705_600_000;
const SHA: &str = "5510a5510a5510a5510a5510a5510a5510a5510a5510a5510a5510a5510a5510";
const TOL: f64 = 0.00001;
const QUARTER: i64 = FLICKS / 4;
const HALF: i64 = FLICKS / 2;

type Centres = Vec<[f64; 3]>;
type Drawn = ([[f64; 4]; 3], Vec<[f64; 3]>, Vec<u32>);

fn glb(doc: &Value, bin: &[u8]) -> Vec<u8> {
    let mut text = serde_json::to_vec(doc).expect("the document writes");
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut bin = bin.to_vec();
    while !bin.len().is_multiple_of(4) {
        bin.push(0);
    }
    let mut out = b"glTF".to_vec();
    out.extend(2u32.to_le_bytes());
    out.extend(((12 + 8 + text.len() + 8 + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4E4F_534Au32.to_le_bytes());
    out.extend(text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004E_4942u32.to_le_bytes());
    out.extend(bin);
    out
}

fn chunks(file: &[u8]) -> Option<(Value, Vec<u8>)> {
    if file.get(..4)? != b"glTF" {
        return None;
    }
    let word = |at: usize| -> Option<usize> {
        Some(u32::from_le_bytes(file.get(at..at + 4)?.try_into().ok()?) as usize)
    };
    let mut at = 12;
    let (mut json, mut bin) = (None, Vec::new());
    while at + 8 <= file.len() {
        let (len, kind) = (word(at)?, word(at + 4)?);
        let body = file.get(at + 8..at + 8 + len)?;
        match kind {
            0x4E4F_534A => json = serde_json::from_slice(body).ok(),
            0x004E_4942 => bin = body.to_vec(),
            _ => {}
        }
        at += 8 + len;
    }
    Some((json?, bin))
}

fn sequence_file(frames: &[&[(&str, f32)]]) -> Vec<u8> {
    let mut bin: Vec<u8> = [0u32, 1, 2].iter().flat_map(|i| i.to_le_bytes()).collect();
    let mut views = vec![json!({"buffer": 0, "byteOffset": 0, "byteLength": 12})];
    let mut accessors =
        vec![json!({"bufferView": 0, "componentType": 5125, "count": 3, "type": "SCALAR"})];
    let (mut nodes, mut meshes, mut roots) = (Vec::new(), Vec::new(), Vec::new());
    for (f, parts) in frames.iter().enumerate() {
        let mut children = Vec::new();
        for &(name, x) in parts.iter() {
            let points: [[f32; 3]; 3] = [[x - 0.5, 0.0, 0.0], [x + 0.5, 0.0, 0.0], [x, 1.0, 0.0]];
            views.push(json!({"buffer": 0, "byteOffset": bin.len(), "byteLength": 36}));
            bin.extend(points.iter().flatten().flat_map(|v| v.to_le_bytes()));
            accessors.push(json!({"bufferView": views.len() - 1, "componentType": 5126,
                "count": 3, "type": "VEC3", "min": [x - 0.5, 0.0, 0.0], "max": [x + 0.5, 1.0, 0.0]}));
            meshes.push(json!({"primitives": [{"attributes": {"POSITION": accessors.len() - 1}, "indices": 0}]}));
            nodes.push(json!({"name": name, "mesh": meshes.len() - 1}));
            children.push(nodes.len() - 1);
        }
        nodes.push(json!({"name": format!("frame {f}"), "children": children}));
        roots.push(nodes.len() - 1);
    }
    let doc = json!({
        "asset": {"version": "2.0"},
        "extras": {"sequence": {"frame_rate": 2, "start": 0, "frames": frames.len()}},
        "scene": 0, "scenes": [{"nodes": roots}], "nodes": nodes, "meshes": meshes,
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": bin.len()}],
    });
    glb(&doc, &bin)
}

fn frame_root(doc: &Value, frame: usize) -> Option<usize> {
    let scene = doc["scene"].as_u64().unwrap_or(0) as usize;
    doc["scenes"][scene]["nodes"][frame]
        .as_u64()
        .map(|r| r as usize)
}

fn child_paths(doc: &Value, frame: usize) -> Vec<(String, u64)> {
    let Some(root) = frame_root(doc, frame) else {
        return Vec::new();
    };
    doc["nodes"][root]["children"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_u64)
        .map(|c| {
            let name = doc["nodes"][c as usize]["name"].as_str().unwrap_or("");
            (name.to_string(), c)
        })
        .collect()
}

fn names(file: &[u8], frame: usize) -> Vec<String> {
    let (doc, _) = chunks(file).expect("a GLB written here reads back");
    child_paths(&doc, frame).into_iter().map(|c| c.0).collect()
}

fn edited(file: &[u8], edit: impl Fn(&mut Value)) -> Vec<u8> {
    let (mut doc, bin) = chunks(file).expect("a GLB reads back");
    edit(&mut doc);
    glb(&doc, &bin)
}

fn second_children_reversed(file: &[u8]) -> Vec<u8> {
    edited(file, |doc| {
        let root = frame_root(doc, 1).expect("a second frame");
        if let Some(children) = doc["nodes"][root]["children"].as_array_mut() {
            children.reverse();
        }
    })
}

fn second_first_child_renamed(file: &[u8], to: &str) -> Vec<u8> {
    edited(file, |doc| {
        let first = child_paths(doc, 1)[0].1 as usize;
        doc["nodes"][first]["name"] = json!(to);
    })
}

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8"}})).expect("the look reads")
}

fn document() -> Value {
    json!({"size": [64, 64], "camera": "cam", "items": {
        "cam": {"kind": "camera@1", "params": {"projection": "perspective",
            "position": [5, 2, 30], "target": [5, 0, 0], "fov": 40}},
        "pair": {"kind": "mesh.sequence@1", "params": {"asset": SHA, "interpolate": "linear",
            "paint": {"fill": {"role": "accent"}}}},
    }})
}

fn placed(m: &[[f64; 4]; 3], p: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|r| m[r][0] * p[0] + m[r][1] * p[1] + m[r][2] * p[2] + m[r][3])
}

fn drawn(scene: &Scene) -> Vec<Drawn> {
    scene
        .layers
        .iter()
        .flat_map(|l| &l.solids)
        .filter(|s| s.id == "pair")
        .filter_map(|s| {
            let mesh = s.mesh.as_ref()?;
            Some((s.model, mesh.positions.clone(), mesh.indices.clone()))
        })
        .collect()
}

fn centres(scene: &Scene) -> Centres {
    let mut out = Vec::new();
    for (model, positions, indices) in drawn(scene) {
        for tri in indices.as_chunks::<3>().0 {
            let mut c = [0.0; 3];
            for &i in tri {
                let p = placed(&model, positions[i as usize]);
                c = [0, 1, 2].map(|k| c[k] + p[k]);
            }
            out.push(c.map(|v| v / 3.0));
        }
    }
    out.sort_by(|a, b| a[0].total_cmp(&b[0]));
    out
}

fn evaluated(file: &[u8], t: i64, labels: &mut Labels) -> Result<Scene, Refused> {
    let read = |sha: &str| (sha == SHA).then(|| file.to_vec());
    evaluate_with(&document(), t, &look(), labels, &read)
}

fn seek(file: &[u8], times: &[i64]) -> Vec<(i64, Result<Centres, Refused>)> {
    times
        .iter()
        .map(|&t| {
            let scene = evaluated(file, t, &mut Labels::new());
            (t, scene.map(|s| centres(&s)))
        })
        .collect()
}

fn play(file: &[u8], times: &[i64]) -> Vec<(i64, Result<Centres, Refused>)> {
    let step = FLICKS / 60;
    let mut labels = Labels::new();
    let mut out = Vec::new();
    let mut t = 0;
    while t <= HALF {
        let scene = evaluated(file, t, &mut labels);
        if times.contains(&t) {
            out.push((t, scene.map(|s| centres(&s))));
        }
        t += step;
    }
    out
}

fn at_x(got: &Centres, xs: [f64; 2]) -> bool {
    got.len() == 2
        && got.iter().zip(xs).all(|(c, x)| {
            let d = [c[0] - x, c[1] - 1.0 / 3.0, c[2]];
            d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= TOL * TOL
        })
}

fn seconds(t: i64) -> f64 {
    t as f64 / FLICKS as f64
}

fn left_right(right_at_half: f32) -> Vec<u8> {
    let frames: [&[(&str, f32)]; 2] = [
        &[("/left", 0.0), ("/right", 10.0)],
        &[("/left", 0.0), ("/right", right_at_half)],
    ];
    sequence_file(&frames)
}

fn reversal_checked(plain: &[u8], reversed: &[u8], tag: &str) {
    let first = names(reversed, 0);
    let mut second = names(reversed, 1);
    assert_eq!(
        first,
        ["/left", "/right"],
        "{tag}: the modified file's frame at 0 s lists /left then /right"
    );
    assert_eq!(
        names(plain, 1),
        ["/left", "/right"],
        "{tag}: the unmodified file's frame at 0.5 s lists /left then /right"
    );
    second.reverse();
    assert_eq!(
        second, first,
        "{tag}: only the frame at 0.5 s has its child order reversed"
    );
    let (_, plain_bin) = chunks(plain).expect("the plain file reads");
    let (_, reversed_bin) = chunks(reversed).expect("the reversed file reads");
    assert_eq!(
        plain_bin, reversed_bin,
        "{tag}: the reversal leaves every vertex as it was"
    );
}

#[test]
fn ac1_identical_stationary_triangles_stay_put_when_the_second_frame_lists_its_children_reversed(
) {
    let plain = left_right(10.0);
    let reversed = second_children_reversed(&plain);
    reversal_checked(&plain, &reversed, "#5510.a38dd193");
    let times = [0, QUARTER, HALF];
    for (how, got) in [
        ("seek", seek(&reversed, &[HALF, 0, QUARTER])),
        ("play", play(&reversed, &times)),
    ] {
        assert_eq!(
            got.len(),
            3,
            "#5510.a38dd193: {how} reached 0, 0.25 and 0.5 s"
        );
        for (t, centres) in got {
            let s = seconds(t);
            match centres {
                Ok(c) => assert!(
                    at_x(&c, [0.0, 10.0]),
                    "#5510.a38dd193: on {how} at {s} s the triangles' centres are {c:?}, not at x = 0 m and 10 m within {TOL} m"
                ),
                Err(r) => panic!(
                    "#5510.a38dd193: on {how} at {s} s the reversed file is refused ({} at {})",
                    r.code, r.path
                ),
            }
        }
    }
}

#[test]
fn ac2_with_the_reversal_kept_a_right_triangle_moving_to_12_m_is_at_11_m_at_a_quarter_second() {
    let plain = left_right(12.0);
    let reversed = second_children_reversed(&plain);
    reversal_checked(&plain, &reversed, "#5510.bdcdf6da");
    for (how, got) in [
        ("seek", seek(&reversed, &[QUARTER])),
        ("play", play(&reversed, &[QUARTER])),
    ] {
        assert_eq!(got.len(), 1, "#5510.bdcdf6da: {how} reached 0.25 s");
        for (t, centres) in got {
            let s = seconds(t);
            match centres {
                Ok(c) => assert!(
                    at_x(&c, [0.0, 11.0]),
                    "#5510.bdcdf6da: on {how} at {s} s the triangles' centres are {c:?}, not at x = 0 m and 11 m within {TOL} m"
                ),
                Err(r) => panic!(
                    "#5510.bdcdf6da: on {how} at {s} s the reversed file is refused ({} at {})",
                    r.code, r.path
                ),
            }
        }
    }
}

#[test]
fn ac3_a_second_frame_holding_one_path_twice_is_refused_naming_the_frame_and_the_path() {
    let plain = left_right(10.0);
    let doubled = second_first_child_renamed(&plain, "/right");
    assert_eq!(
        names(&doubled, 1),
        ["/right", "/right"],
        "#5510.c73f62b2: the modified file's frame at 0.5 s holds /right twice"
    );
    assert_eq!(
        names(&doubled, 0),
        ["/left", "/right"],
        "#5510.c73f62b2: the modified file's frame at 0 s is unchanged"
    );
    let names_it = |r: &Refused| r.path.contains("frames/1") && r.path.contains("right");
    let times = [0, QUARTER, HALF];
    for (how, got) in [
        ("seek", seek(&doubled, &[HALF, 0, QUARTER])),
        ("play", play(&doubled, &times)),
    ] {
        assert_eq!(
            got.len(),
            3,
            "#5510.c73f62b2: {how} reached 0, 0.25 and 0.5 s"
        );
        for (t, centres) in got {
            let s = seconds(t);
            match centres {
                Err(r) => assert!(
                    names_it(&r),
                    "#5510.c73f62b2: on {how} at {s} s the refusal ({} at {}) names neither frames/1 nor right",
                    r.code,
                    r.path
                ),
                Ok(c) if t == 0 => assert!(
                    at_x(&c, [0.0, 10.0]),
                    "#5510.c73f62b2: on {how} at 0 s the frame shown, {c:?}, is not the unmixed frame at 0 s"
                ),
                Ok(c) => panic!(
                    "#5510.c73f62b2: on {how} at {s} s the ambiguous file is presented, centres {c:?}, instead of refused"
                ),
            }
        }
    }
}

fn decoded(doc: &Value, bin: &[u8], node: u64) -> Option<Vec<[f64; 3]>> {
    if doc["buffers"][0].get("uri").is_some() {
        return None;
    }
    let mesh = doc["nodes"][node as usize]["mesh"].as_u64()? as usize;
    let mut out = Vec::new();
    for prim in doc["meshes"][mesh]["primitives"].as_array()? {
        let a = &doc["accessors"][prim["attributes"]["POSITION"].as_u64()? as usize];
        let plain = a["componentType"].as_u64() == Some(5126)
            && a["type"].as_str() == Some("VEC3")
            && a.get("sparse").is_none()
            && prim["mode"].as_u64().unwrap_or(4) == 4;
        if !plain {
            return None;
        }
        let view = &doc["bufferViews"][a["bufferView"].as_u64()? as usize];
        if view["buffer"].as_u64().unwrap_or(0) != 0 {
            return None;
        }
        let stride = view["byteStride"].as_u64().unwrap_or(12) as usize;
        let start = view["byteOffset"].as_u64().unwrap_or(0) as usize
            + a["byteOffset"].as_u64().unwrap_or(0) as usize;
        for i in 0..a["count"].as_u64()? as usize {
            let at = start + i * stride;
            let f = |k: usize| -> Option<f64> {
                let bytes = bin.get(at + 4 * k..at + 4 * k + 4)?;
                Some(f64::from(f32::from_le_bytes(bytes.try_into().ok()?)))
            };
            out.push([f(0)?, f(1)?, f(2)?]);
        }
    }
    Some(out)
}

fn vertices(scene: &Scene) -> Vec<[f64; 3]> {
    let mut out: Vec<[f64; 3]> = drawn(scene)
        .into_iter()
        .flat_map(|(model, positions, _)| {
            positions
                .into_iter()
                .map(move |p| placed(&model, p))
                .collect::<Vec<_>>()
        })
        .collect();
    out.sort_by(|a, b| {
        a[0].total_cmp(&b[0])
            .then(a[1].total_cmp(&b[1]))
            .then(a[2].total_cmp(&b[2]))
    });
    out
}

fn same_points(got: &[[f64; 3]], want: &[[f64; 3]]) -> bool {
    got.len() == want.len()
        && got.iter().zip(want).all(|(g, w)| {
            let d = [g[0] - w[0], g[1] - w[1], g[2] - w[2]];
            d[0] * d[0] + d[1] * d[1] + d[2] * d[2] <= TOL * TOL
        })
}

#[test]
fn ac1_a_real_conversion_with_its_second_child_list_reversed_plays_as_its_decoded_endpoints() {
    let at = match std::env::var("DEEP_5510_CONVERTED_GLB") {
        Ok(v) if !v.is_empty() => v,
        _ => panic!(
            "BLOCKED: #5510.a38dd193: no real converted two-part mesh.sequence@1 .glb is named by DEEP_5510_CONVERTED_GLB, so the real-conversion comparison did not run; this is not a pass"
        ),
    };
    let file = std::fs::read(&at).unwrap_or_else(|e| {
        panic!("BLOCKED: #5510.a38dd193: {at} can't be read ({e}); this is not a pass")
    });
    let Some((doc, bin)) = chunks(&file) else {
        panic!("BLOCKED: #5510.a38dd193: {at} is not a GLB this test reads; this is not a pass")
    };
    let rate = doc
        .pointer("/extras/sequence/frame_rate")
        .and_then(Value::as_f64);
    let start = doc.pointer("/extras/sequence/start").and_then(Value::as_f64);
    let (Some(rate), Some(start)) = (rate.filter(|r| *r > 0.0), start) else {
        panic!(
            "BLOCKED: #5510.a38dd193: {at} has no extras.sequence frame_rate and start; this is not a pass"
        )
    };
    let first = child_paths(&doc, 0);
    let second = child_paths(&doc, 1);
    eprintln!("#5510.a38dd193: {at}: child paths at frame 0 {first:?}, at frame 1 {second:?}");
    let mut sorted: Vec<&String> = first.iter().map(|c| &c.0).collect();
    sorted.sort();
    let mut sorted_second: Vec<&String> = second.iter().map(|c| &c.0).collect();
    sorted_second.sort();
    let unique = sorted.windows(2).all(|w| w[0] != w[1]);
    if first.len() < 2 || !unique || sorted.iter().any(|p| p.is_empty()) || sorted != sorted_second
    {
        panic!(
            "BLOCKED: #5510.a38dd193: {at} is not a two-part conversion with the same unique paths in its first two frames; this is not a pass"
        );
    }
    let ends: Vec<Vec<(String, Vec<[f64; 3]>)>> = [&first, &second]
        .iter()
        .map(|children| {
            children
                .iter()
                .map(|(path, node)| {
                    let points = decoded(&doc, &bin, *node).unwrap_or_else(|| {
                        panic!("BLOCKED: #5510.a38dd193: {at}: {path}'s positions are not plain f32 VEC3 triangles in the GLB's buffer, which this test decodes; this is not a pass")
                    });
                    (path.clone(), points)
                })
                .collect()
        })
        .collect();
    let t0 = (start * FLICKS as f64).round() as i64;
    let t1 = ((start + 1.0 / rate) * FLICKS as f64).round() as i64;
    let mid = t0 + (t1 - t0) / 2;
    let frac = (mid - t0) as f64 / FLICKS as f64 * rate;
    let mut mixed = Vec::new();
    for (path, a) in &ends[0] {
        let b = &ends[1].iter().find(|e| &e.0 == path).expect("paired above").1;
        if a.len() != b.len() {
            panic!("BLOCKED: #5510.a38dd193: {at}: {path} changes vertex count between its first two frames, so the two frames don't mix; this is not a pass");
        }
        mixed.extend(
            a.iter()
                .zip(b)
                .map(|(p, q)| [0, 1, 2].map(|k| p[k] + (q[k] - p[k]) * frac)),
        );
    }
    let flat = |k: usize| -> Vec<[f64; 3]> {
        ends[k]
            .iter()
            .flat_map(|e| e.1.iter().copied())
            .collect()
    };
    let mut wants = [flat(0), mixed, flat(1)];
    for w in wants.iter_mut() {
        w.sort_by(|a, b| {
            a[0].total_cmp(&b[0])
                .then(a[1].total_cmp(&b[1]))
                .then(a[2].total_cmp(&b[2]))
        });
    }
    let reversed = second_children_reversed(&file);
    for (which, bytes) in [
        ("as converted", &file),
        ("with frame 1's children reversed (modified copy)", &reversed),
    ] {
        for (t, want) in [t0, mid, t1].into_iter().zip(&wants) {
            let read = |sha: &str| (sha == SHA).then(|| bytes.clone());
            let scene = evaluate_with(&document(), t, &look(), &mut Labels::new(), &read)
                .unwrap_or_else(|r| {
                    panic!(
                        "#5510.a38dd193: {at} {which} is refused at {} s ({} at {})",
                        seconds(t),
                        r.code,
                        r.path
                    )
                });
            let got = vertices(&scene);
            assert!(
                same_points(&got, want),
                "#5510.a38dd193: {at} {which} at {} s draws {} vertices that are not the {} decoded from its parts by path within {TOL} m",
                seconds(t),
                got.len(),
                want.len()
            );
        }
    }
}
