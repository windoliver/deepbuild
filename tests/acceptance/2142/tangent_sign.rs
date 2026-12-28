use std::collections::BTreeMap;

use deep_canvas_scene3d::geom::Mesh;
use deep_canvas_scene3d::scene::Shape;
use deep_scene3d_render::{geometry, vertices};

const FLOATS: usize = 15;
const POSITION: usize = 0;
const NORMAL: usize = 3;
const UV0: usize = 7;
const TANGENT: usize = 11;

type V3 = [f64; 3];

#[derive(Default)]
struct Signs {
    along: usize,
    against: usize,
}

fn read<const N: usize>(v: &[f32], vertex: u32, at: usize) -> [f64; N] {
    let o = vertex as usize * FLOATS + at;
    std::array::from_fn(|k| f64::from(v[o + k]))
}

fn sub(a: V3, b: V3) -> V3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross(a: V3, b: V3) -> V3 {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot(a: V3, b: V3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn length(a: V3) -> f64 {
    dot(a, a).sqrt()
}

fn part_of_unit_mesh(shape: &str, normal: V3) -> String {
    match shape {
        "cylinder" if normal[1] > 0.5 => "cylinder top cap".into(),
        "cylinder" if normal[1] < -0.5 => "cylinder bottom cap".into(),
        "cylinder" => "cylinder side".into(),
        "box" => format!("box face {:?}", normal.map(|c| c.round() as i32)),
        other => other.into(),
    }
}

fn count_bitangent_signs(
    name: &str,
    v: &[f32],
    indices: &[u32],
    signs: &mut BTreeMap<String, Signs>,
) {
    for tri in indices.as_chunks::<3>().0 {
        let p: [V3; 3] = std::array::from_fn(|k| read::<3>(v, tri[k], POSITION));
        let uv: [[f64; 2]; 3] = std::array::from_fn(|k| read::<2>(v, tri[k], UV0));
        let (e1, e2) = (sub(p[1], p[0]), sub(p[2], p[0]));
        let (du1, dv1) = (uv[1][0] - uv[0][0], uv[1][1] - uv[0][1]);
        let (du2, dv2) = (uv[2][0] - uv[0][0], uv[2][1] - uv[0][1]);
        let det = du1 * dv2 - du2 * dv1;
        if det.abs() < 1e-12 {
            continue;
        }
        let dp_dv: V3 = std::array::from_fn(|k| (e2[k] * du1 - e1[k] * du2) / det);
        for &corner in tri {
            let n = read::<3>(v, corner, NORMAL);
            let t = read::<4>(v, corner, TANGENT);
            let b = cross(n, [t[0], t[1], t[2]]).map(|c| c * t[3]);
            let scale = length(b) * length(dp_dv);
            if scale < 1e-12 {
                continue;
            }
            let cosine = dot(b, dp_dv) / scale;
            if cosine.abs() < 1e-3 {
                continue;
            }
            let entry = signs
                .entry(if name == "generated" {
                    name.to_string()
                } else {
                    part_of_unit_mesh(name, n)
                })
                .or_default();
            if cosine > 0.0 {
                entry.along += 1;
            } else {
                entry.against += 1;
            }
        }
    }
}

fn mesh_with_generated_tangents() -> Mesh {
    let mut m = Mesh::default();
    let mut uv0 = Vec::new();
    for mirrored in [false, true] {
        let x0 = if mirrored { 3.0 } else { 0.0 };
        let base = m.positions.len() as u32;
        for row in 0..=2u32 {
            for col in 0..=2u32 {
                let (x, y) = (f64::from(col) / 2.0, f64::from(row) / 2.0);
                m.vertex([x0 + x, y, 0.1 * x * y], [0.0, 0.0, 1.0]);
                let u = if mirrored { 1.0 - x } else { x };
                uv0.push([u, 1.0 - y]);
            }
        }
        for row in 0..2u32 {
            for col in 0..2u32 {
                let a = base + row * 3 + col;
                m.tri(a, a + 1, a + 4, 0);
                m.tri(a, a + 4, a + 3, 0);
            }
        }
    }
    m.uv0 = uv0;
    m
}

#[test]
fn ac3_every_mesh_gives_the_bitangent_one_sign_against_dp_dv() {
    let mut signs: BTreeMap<String, Signs> = BTreeMap::new();
    for (name, shape) in [
        ("box", Shape::Box),
        ("cylinder", Shape::Cylinder),
        ("sphere", Shape::Sphere),
    ] {
        let (v, i) = geometry(shape);
        assert_eq!(v.len() % FLOATS, 0, "{name}: {} floats", v.len());
        count_bitangent_signs(name, &v, &i, &mut signs);
    }
    let generated = mesh_with_generated_tangents();
    assert!(generated.tangents.is_empty(), "the mesh carries no tangents");
    let v = vertices(&generated);
    count_bitangent_signs("generated", &v, &generated.indices, &mut signs);
    for part in [
        "cylinder side",
        "cylinder top cap",
        "cylinder bottom cap",
        "sphere",
        "generated",
    ] {
        assert!(
            signs.get(part).is_some_and(|s| s.along + s.against > 0),
            "no triangle of the {part} was read"
        );
    }
    let report = signs
        .iter()
        .map(|(part, s)| format!("{part}: {} along +dP/dv, {} against", s.along, s.against))
        .collect::<Vec<_>>()
        .join("; ");
    let all_along = signs.values().all(|s| s.against == 0);
    let all_against = signs.values().all(|s| s.along == 0);
    assert!(
        all_along || all_against,
        "dot(cross(n, t) * w, dP/dv) takes both signs: {report}"
    );
}
