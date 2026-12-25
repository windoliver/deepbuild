use std::f64::consts::PI;
use std::path::Path;

use image::codecs::png::PngEncoder;
use image::ImageEncoder;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

pub type Faces = (Vec<[f64; 3]>, Vec<[usize; 3]>);

pub fn bumpy_rock() -> Faces {
    bumpy_rock_counted_from(-1.0)
}

pub fn bumpy_rock_counted_from(first: f64) -> Faces {
    let t = (1.0 + 5f64.sqrt()) / 2.0;
    let unit = |v: [f64; 3]| {
        let length = v.iter().map(|c| c * c).sum::<f64>().sqrt();
        v.map(|c| c / length)
    };
    let mut points: Vec<[f64; 3]> = [[first, t], [-first, t], [first, -t], [-first, -t]]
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

pub fn pipe(sides: usize) -> Faces {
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
    joined_around(points, sides)
}

fn joined_around(points: Vec<[f64; 3]>, sides: usize) -> Faces {
    let faces = (0..points.len() - sides).flat_map(|k| {
        let next = k / sides * sides + (k + 1) % sides;
        [[k, next, next + sides], [k, next + sides, k + sides]]
    });
    let faces = faces.collect();
    (points, faces)
}

pub fn hexagonal_column(cells: usize) -> Faces {
    let corner = |k: usize| (PI / 3.0 * k as f64).sin_cos();
    let sides = 6 * cells;
    let points = (0..(cells + 1) * sides).map(|k| {
        let (along, up) = (k % sides, k / sides);
        let [from, to] = [0, 1].map(|next| corner(along / cells + next));
        let part = (along % cells) as f64 / cells as f64;
        let across = |from: f64, to: f64| 0.6 * (from + part * (to - from));
        let up = 0.8 * up as f64 / cells as f64 - 0.4;
        [across(from.0, to.0), up, across(from.1, to.1)]
    });
    joined_around(points.collect(), sides)
}

pub fn every_face_apart((points, faces): &Faces) -> Faces {
    let points: Vec<[f64; 3]> = faces.iter().flatten().map(|k| points[*k]).collect();
    let faces = (0..points.len()).step_by(3).map(|k| [k, k + 1, k + 2]);
    let faces = faces.collect();
    (points, faces)
}

pub fn over_a_wall(rows: &[Vec<f64>], height: impl Fn(f64, f64) -> f64) -> Faces {
    let across = 80;
    let (mut points, mut faces) = (Vec::new(), Vec::new());
    for row in rows {
        for corner in 0..(row.len() - 1) * (across + 1) {
            if corner % (across + 1) < across {
                let [a, b] = [points.len() + corner, points.len() + corner + across + 1];
                faces.extend([[a, a + 1, b + 1], [a, b + 1, b]]);
            }
        }
        for (y, k) in row.iter().flat_map(|y| (0..=across).map(move |k| (*y, k))) {
            let x = k as f64 / 20.0 - 2.0;
            points.push([x, y, height(x, y)]);
        }
    }
    (points, faces)
}

pub fn uneven(x: f64, y: f64) -> f64 {
    let wide = 0.06 * (3.0 * x + 1.0).sin() * (2.3 * y).sin();
    let narrow = 0.02 * (9.0 * x).sin() * (8.0 * y + 2.0).sin();
    wide + narrow
}

pub fn six_grooves() -> Faces {
    let rows = (0..19).map(|k| 0.45 * (k / 3) as f64 + [0.0, 0.05, 0.25][k % 3] - 1.35);
    over_a_wall(&[rows.collect()], |_, y| {
        let up = (y + 1.35).rem_euclid(0.45);
        if (0.2..0.3).contains(&up) {
            -0.15
        } else {
            0.0
        }
    })
}

pub fn coin_with_a_bevel() -> Faces {
    let [wide, half, bevel, sides] = [0.8, 0.06, 0.02, 48.0];
    let along_the_bevel = (0..=4).map(|k| (f64::from(k) * PI / 8.0).sin_cos());
    let lower: Vec<[f64; 2]> = [[0.001, half], [wide / 2.0, half]]
        .into_iter()
        .chain(along_the_bevel.map(|(s, c)| [wide - bevel * (1.0 - s), half - bevel * (1.0 - c)]))
        .collect();
    let rings = (lower.iter().map(|[r, y]| [*r, -y])).chain(lower.iter().rev().copied());
    let around = |[r, y]: [f64; 2]| {
        (0..sides as usize).map(move |k| {
            let (s, c) = (2.0 * PI * k as f64 / sides).sin_cos();
            [r * s, y, r * c]
        })
    };
    joined_around(rings.flat_map(around).collect(), sides as usize)
}

pub fn box_sharing_corners(half: [f64; 3], across: usize) -> Faces {
    let mut points: Vec<[f64; 3]> = Vec::new();
    let mut at = |place: [f64; 3]| {
        points.iter().position(|p| *p == place).unwrap_or_else(|| {
            points.push(place);
            points.len() - 1
        })
    };
    let mut faces = Vec::new();
    for side in 0..6 {
        let axes = [0, 1, 2].map(|k| (side / 2 + k) % 3);
        for cell in 0..across * across {
            let mut quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(|[x, y]| {
                let steps = [side % 2 * across, cell % across + x, cell / across + y];
                let mut place = [0.0; 3];
                for (axis, step) in axes.into_iter().zip(steps) {
                    place[axis] = half[axis] * (2.0 * step as f64 / across as f64 - 1.0);
                }
                at(place)
            });
            if side % 2 == 0 {
                quad.reverse();
            }
            let [a, b, c, d] = quad;
            faces.extend([[a, b, c], [a, c, d]]);
        }
    }
    (points, faces)
}

fn kept(dir: &Path, bytes: &[u8], kind: &str) -> String {
    let name: String = (Sha256::digest(bytes).iter())
        .map(|b| format!("{b:02x}"))
        .collect();
    std::fs::write(dir.join(format!("{name}.{kind}")), bytes).expect("the asset is written");
    name
}

pub fn written(dir: &Path, (points, faces): Faces) -> String {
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
    kept(dir, gltf.as_bytes(), "gltf")
}

fn read(dir: &Path, mesh: &str) -> Value {
    let file = std::fs::read(dir.join(format!("{mesh}.gltf"))).expect("the mesh");
    serde_json::from_slice(&file).expect("a glTF file")
}

fn with_attribute(
    gltf: &mut Value,
    name: &str,
    [component, kind]: [Value; 2],
    of_a_point: &dyn Fn(usize) -> Vec<u8>,
) {
    let count = gltf["accessors"][0]["count"].as_u64().expect("its points");
    let bytes: Vec<u8> = (0..count as usize).flat_map(of_a_point).collect();
    let uri = format!(
        "data:application/octet-stream;base64,{}",
        deep_canvas::base64::encode(&bytes)
    );
    let [accessor, view, buffer] = ["accessors", "bufferViews", "buffers"]
        .map(|list| gltf[list].as_array().map_or(0, Vec::len));
    gltf["meshes"][0]["primitives"][0]["attributes"][name] = json!(accessor);
    for (list, added) in [
        (
            "accessors",
            json!({"bufferView": view, "componentType": component, "count": count, "type": kind}),
        ),
        (
            "bufferViews",
            json!({"buffer": buffer, "byteOffset": 0, "byteLength": bytes.len()}),
        ),
        ("buffers", json!({"byteLength": bytes.len(), "uri": uri})),
    ] {
        (gltf[list].as_array_mut().expect("a list")).push(added);
    }
}

pub fn with_normals_of_no_length(dir: &Path, mesh: &str) -> String {
    let mut gltf = read(dir, mesh);
    with_attribute(&mut gltf, "NORMAL", [json!(5126), json!("VEC3")], &|_| {
        vec![0; 12]
    });
    kept(dir, gltf.to_string().as_bytes(), "gltf")
}

pub fn strips_bent_over_a_ball(dir: &Path, pieces: usize) -> String {
    let (strips, rungs) = (30, pieces + 1);
    let rung = |k: usize| {
        let around = 2.0 * PI * (k / rungs) as f64 / strips as f64;
        let above = (65.0 - 45.0 * (k % rungs) as f64 / pieces as f64).to_radians();
        let ((right, front), (up, out)) = (around.sin_cos(), above.sin_cos());
        ([out * right, up, out * front], [front, 0.0, -right])
    };
    let points = (0..2 * strips * rungs).map(|k| {
        let (normal, across) = rung(k / 2);
        let side = [-0.125, 0.125][k % 2];
        [0, 1, 2].map(|c| 1.03 * normal[c] + side * across[c])
    });
    let faces = (0..strips * rungs)
        .filter(|k| k % rungs < pieces)
        .flat_map(|k| [[0, 2, 3], [0, 3, 1]].map(|face| face.map(|corner| 2 * k + corner)));
    let mut gltf = read(dir, &written(dir, (points.collect(), faces.collect())));
    with_attribute(&mut gltf, "NORMAL", [json!(5126), json!("VEC3")], &|k| {
        let (normal, _) = rung(k / 2);
        normal.map(|c| (c as f32).to_le_bytes()).concat()
    });
    kept(dir, gltf.to_string().as_bytes(), "gltf")
}

pub fn with_bevels_of_another_material(dir: &Path, half: [f64; 3], bevel: f64) -> [String; 2] {
    let way = |corner: usize, axis: usize| 2.0 * ((corner >> axis) & 1) as f64 - 1.0;
    let points = (0..24).map(|k| {
        let inset = |axis: usize| bevel * f64::from(u8::from(axis != k % 3));
        [0, 1, 2].map(|axis| way(k / 3, axis) * (half[axis] - inset(axis)))
    });
    let points: Vec<[f64; 3]> = points.collect();
    let outward = |quad: [usize; 4]| {
        let [a, b, c, d] = quad;
        let [p, q, r] = [a, b, c].map(|k| points[k]);
        let [u, v] = [q, r].map(|end| [0, 1, 2].map(|k| end[k] - p[k]));
        let out = (0..3)
            .map(|k| p[k] * (u[(k + 1) % 3] * v[(k + 2) % 3] - u[(k + 2) % 3] * v[(k + 1) % 3]));
        match out.sum::<f64>() > 0.0 {
            true => [[a, b, c], [a, c, d]],
            false => [[a, c, b], [a, d, c]],
        }
    };
    let on = |axis: usize, bits: [usize; 3]| {
        3 * (0..3).map(|k| bits[k] << ((axis + k) % 3)).sum::<usize>()
    };
    let around = [[0, 0], [1, 0], [1, 1], [0, 1]];
    let sides = (0..6).flat_map(|k| outward(around.map(|[x, y]| on(k / 2, [k % 2, x, y]) + k / 2)));
    let edges = (0..12).flat_map(|k| {
        let (axis, [x, y]) = (k / 4, around[k % 4]);
        let ends = [0, 1].map(|end| on(axis, [end, x, y]));
        let [beside, above] = [1, 2].map(|next| (axis + next) % 3);
        outward([
            ends[0] + beside,
            ends[1] + beside,
            ends[1] + above,
            ends[0] + above,
        ])
    });
    let faces: Vec<[usize; 3]> = sides.chain(edges).collect();
    let solid = (points.clone(), faces);
    let flat = written(dir, every_face_apart(&solid));
    let mut gltf = read(dir, &written(dir, solid));
    with_attribute(&mut gltf, "NORMAL", [json!(5126), json!("VEC3")], &|k| {
        let leaning = |axis: usize| if axis == k % 3 { 0.962 } else { 0.1924 };
        let normal = [0, 1, 2].map(|axis| (way(k / 3, axis) * leaning(axis)) as f32);
        normal.map(f32::to_le_bytes).concat()
    });
    let [of_the_sides, of_the_edges] = [36, 72];
    let mut edges = gltf["accessors"][1].clone();
    edges["byteOffset"] = json!(4 * of_the_sides);
    edges["count"] = json!(of_the_edges);
    gltf["accessors"][1]["count"] = json!(of_the_sides);
    let mut trim = gltf["meshes"][0]["primitives"][0].clone();
    trim["indices"] = json!(gltf["accessors"].as_array().map_or(0, Vec::len));
    trim["material"] = json!(1);
    gltf["meshes"][0]["primitives"][0]["material"] = json!(0);
    let clay = json!({"pbrMetallicRoughness": {"baseColorFactor": [0.7, 0.5, 0.35, 1], "metallicFactor": 0, "roughnessFactor": 0.6}});
    gltf["materials"] = json!([clay, clay]);
    (gltf["accessors"].as_array_mut().expect("a list")).push(edges);
    let primitives = gltf["meshes"][0]["primitives"].as_array_mut();
    primitives.expect("a list").push(trim);
    [kept(dir, gltf.to_string().as_bytes(), "gltf"), flat]
}

pub fn on_a_bone_to_the_right(dir: &Path, mesh: &str, right: f64) -> String {
    let mut gltf = read(dir, mesh);
    let whole = [1f32, 0.0, 0.0, 0.0].map(f32::to_le_bytes);
    with_attribute(&mut gltf, "JOINTS_0", [json!(5121), json!("VEC4")], &|_| {
        vec![0; 4]
    });
    with_attribute(
        &mut gltf,
        "WEIGHTS_0",
        [json!(5126), json!("VEC4")],
        &|_| whole.as_flattened().to_vec(),
    );
    gltf["nodes"] = json!([{"mesh": 0, "skin": 0}, {"name": "bone", "translation": [right, 0, 0]}]);
    gltf["scenes"][0]["nodes"] = json!([0, 1]);
    gltf["skins"] = json!([{"joints": [1]}]);
    kept(dir, gltf.to_string().as_bytes(), "gltf")
}

pub fn slab(size: [f64; 3]) -> Faces {
    let mut points = Vec::new();
    for (axis, side) in [0, 1, 2]
        .into_iter()
        .flat_map(|axis| [(axis, -0.5), (axis, 0.5)])
    {
        for [a, b] in [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] {
            let mut p = [side; 3];
            p[(axis + 1) % 3] = a;
            p[(axis + 2) % 3] = 2.0 * side * b;
            points.push([0, 1, 2].map(|k| p[k] * size[k]));
        }
    }
    let faces = (0..points.len())
        .step_by(4)
        .flat_map(|k| [[k, k + 1, k + 2], [k, k + 2, k + 3]])
        .collect();
    (points, faces)
}

pub fn laid_from_left_to_right(dir: &Path, wide: f64) -> String {
    let panel = slab([wide, 0.05, wide]);
    let across = (panel.0.iter()).map(|p| [(p[0] / wide + 0.5) as f32, 0.5].map(f32::to_le_bytes));
    let across: Vec<Vec<u8>> = across.map(|place| place.concat()).collect();
    let mut gltf = read(dir, &written(dir, panel));
    let two_floats = [json!(5126), json!("VEC2")];
    with_attribute(&mut gltf, "TEXCOORD_0", two_floats, &|k| across[k].clone());
    kept(dir, gltf.to_string().as_bytes(), "gltf")
}

pub fn picture_whose_alpha_rises_across_it(dir: &Path) -> String {
    let side = 64;
    let pixels: Vec<u8> = (0..side * side)
        .flat_map(|k| [255, 255, 255, (k % side * 4) as u8])
        .collect();
    let mut bytes = Vec::new();
    PngEncoder::new(&mut bytes)
        .write_image(&pixels, side, side, image::ExtendedColorType::Rgba8)
        .expect("the picture");
    kept(dir, &bytes, "png")
}

pub fn files(dir: &Path, names: &[&String]) -> Value {
    let file = |name: &&String| (name.to_string(), json!(dir.join(format!("{name}.gltf"))));
    names.iter().map(file).collect()
}
