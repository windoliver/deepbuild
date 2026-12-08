use std::collections::BTreeMap;

use wavefront_obj::obj::{parse, Object, ObjSet, Primitive};

const DATA: &str = env!("OBJ_DIR");

#[derive(Clone, Copy)]
struct ReferenceSpace {
    tangent: [f32; 3],
    is_orientation_preserving: bool,
}

struct Reference<'o> {
    object: &'o Object,
    result: BTreeMap<(usize, usize), ReferenceSpace>,
}

fn shapes(object: &Object) -> impl Iterator<Item = &wavefront_obj::obj::Shape> {
    object.geometry.iter().flat_map(|g| g.shapes.iter())
}

fn corner_indices(object: &Object, face: usize) -> Vec<wavefront_obj::obj::VTNIndex> {
    match shapes(object).nth(face).unwrap().primitive {
        Primitive::Point(a) => vec![a],
        Primitive::Line(a, b) => vec![a, b],
        Primitive::Triangle(a, b, c) => vec![a, b, c],
    }
}

fn position_of(object: &Object, face: usize, vert: usize) -> [f32; 3] {
    let v = object.vertices[corner_indices(object, face)[vert].0];
    [v.x as f32, v.y as f32, v.z as f32]
}

fn normal_of(object: &Object, face: usize, vert: usize) -> [f32; 3] {
    let n = object.normals[corner_indices(object, face)[vert].2.unwrap()];
    [n.x as f32, n.y as f32, n.z as f32]
}

fn tex_coord_of(object: &Object, face: usize, vert: usize) -> [f32; 2] {
    let t = object.tex_vertices[corner_indices(object, face)[vert].1.unwrap()];
    [t.u as f32, t.v as f32]
}

impl mikktspace_sys::MikkTSpaceInterface for Reference<'_> {
    fn get_num_faces(&self) -> usize {
        shapes(self.object).count()
    }
    fn get_num_vertices_of_face(&self, face: usize) -> usize {
        corner_indices(self.object, face).len()
    }
    fn get_position(&self, face: usize, vert: usize) -> [f32; 3] {
        position_of(self.object, face, vert)
    }
    fn get_normal(&self, face: usize, vert: usize) -> [f32; 3] {
        normal_of(self.object, face, vert)
    }
    fn get_tex_coord(&self, face: usize, vert: usize) -> [f32; 2] {
        tex_coord_of(self.object, face, vert)
    }
    fn set_tspace(
        &mut self,
        tangent: [f32; 3],
        _bi_tangent: [f32; 3],
        _mag_s: f32,
        _mag_t: f32,
        is_orientation_preserving: bool,
        face: usize,
        vert: usize,
    ) {
        self.result.insert((face, vert), ReferenceSpace { tangent, is_orientation_preserving });
    }
}

#[derive(Default)]
struct Tally {
    objects: usize,
    non_triangle_shapes: usize,
    corners: usize,
    exact: usize,
    xyz_exact: usize,
    w_exact: usize,
    missing_in_reference: usize,
    max_abs: f32,
    flag_mismatches: usize,
    reference_failed: usize,
    ours_failed: usize,
    worst: Vec<(f32, usize, usize, [f32; 4], [f32; 4])>,
}

fn compare_object(object: &Object, tally: &mut Tally) {
    let mut reference = Reference { object, result: BTreeMap::new() };
    let reference_ok = mikktspace_sys::gen_tang_space_default(&mut reference);

    let triangle_faces: Vec<usize> = shapes(object)
        .enumerate()
        .filter(|(_, s)| matches!(s.primitive, Primitive::Triangle(..)))
        .map(|(i, _)| i)
        .collect();
    tally.non_triangle_shapes += shapes(object).count() - triangle_faces.len();

    let mut positions = Vec::with_capacity(triangle_faces.len() * 9);
    let mut normals = Vec::with_capacity(triangle_faces.len() * 9);
    let mut uvs = Vec::with_capacity(triangle_faces.len() * 6);
    for &face in &triangle_faces {
        for vert in 0..3 {
            positions.extend_from_slice(&position_of(object, face, vert));
            normals.extend_from_slice(&normal_of(object, face, vert));
            uvs.extend_from_slice(&tex_coord_of(object, face, vert));
        }
    }
    let ours = deep_tangents::tangents_of(&positions, &normals, &uvs);

    tally.objects += 1;
    if !reference_ok {
        tally.reference_failed += 1;
    }
    if ours.is_none() {
        tally.ours_failed += 1;
    }
    if reference_ok != ours.is_some() {
        tally.flag_mismatches += 1;
    }
    let Some(ours) = ours else { return };

    for (k, &face) in triangle_faces.iter().enumerate() {
        for vert in 0..3 {
            tally.corners += 1;
            let at = (k * 3 + vert) * 4;
            let mine = [ours[at], ours[at + 1], ours[at + 2], ours[at + 3]];
            let Some(r) = reference.result.get(&(face, vert)) else {
                tally.missing_in_reference += 1;
                continue;
            };
            let theirs = [r.tangent[0], r.tangent[1], r.tangent[2], if r.is_orientation_preserving { 1.0 } else { -1.0 }];
            let xyz_equal = (0..3).all(|i| mine[i] == theirs[i]);
            let w_equal = mine[3] == theirs[3];
            let diff = (0..4).map(|i| (mine[i] - theirs[i]).abs()).fold(0.0f32, |a, d| if d.is_nan() { f32::INFINITY } else { a.max(d) });
            if xyz_equal {
                tally.xyz_exact += 1;
            }
            if w_equal {
                tally.w_exact += 1;
            }
            if xyz_equal && w_equal {
                tally.exact += 1;
            } else {
                tally.worst.push((diff, face, vert, mine, theirs));
            }
            tally.max_abs = tally.max_abs.max(diff);
        }
    }
}

fn compare_file(name: &str) {
    let text = std::fs::read_to_string(format!("{DATA}/{name}.obj")).expect("sample data readable");
    let ObjSet { objects, .. } = parse(text).expect("must be able to parse sample data");
    let mut tally = Tally::default();
    for object in &objects {
        compare_object(object, &mut tally);
    }
    let differing = tally.worst.len();
    tally.worst.sort_by(|a, b| b.0.total_cmp(&a.0));
    println!(
        "RESULT {name}: objects={} non_triangle_shapes={} corners={} exact_equal={} xyz_equal={} w_equal={} differing={} missing_in_reference={} max_abs_diff={:e} success_flags_agree={} (reference_failed={} ours_failed={})",
        tally.objects,
        tally.non_triangle_shapes,
        tally.corners,
        tally.exact,
        tally.xyz_exact,
        tally.w_exact,
        differing,
        tally.missing_in_reference,
        tally.max_abs,
        tally.flag_mismatches == 0,
        tally.reference_failed,
        tally.ours_failed,
    );
    for (diff, face, vert, mine, theirs) in tally.worst.iter().take(10) {
        println!("  DIFF {name} face={face} vert={vert} abs={diff:e} ours={mine:?} reference={theirs:?}");
    }
    if let Ok(path) = std::env::var("OURS_ALL_DIFFS") {
        use std::io::Write;
        let mut out = std::fs::OpenOptions::new().create(true).append(true).open(path).unwrap();
        writeln!(out, "# {name}: {differing} differing corners of {}, sorted by abs diff", tally.corners).unwrap();
        for (diff, face, vert, mine, theirs) in &tally.worst {
            writeln!(out, "{name} face={face} vert={vert} abs={diff:e} ours={mine:?} reference={theirs:?}").unwrap();
        }
    }
    assert_eq!(tally.flag_mismatches, 0, "{name}: success flags differ");
    assert_eq!(tally.missing_in_reference, 0, "{name}: corners the reference did not set");
    assert_eq!(tally.exact, tally.corners, "{name}: {differing} corners differ from the reference C MikkTSpace");
}

#[test]
fn cube() {
    compare_file("cube");
}
#[test]
fn crangeract() {
    compare_file("crangeract");
}
#[test]
fn doomcone_smooth() {
    compare_file("doomcone_smooth");
}
#[test]
fn doomcone() {
    compare_file("doomcone");
}
#[test]
fn obliterated() {
    compare_file("obliterated");
}
#[test]
fn rancid_geometry() {
    compare_file("rancid_geometry");
}
#[test]
fn tangeract() {
    compare_file("tangeract");
}
