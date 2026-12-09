use super::{at_p, bad, fixed, module, need, P, SHAPE_FLOATS};

pub(super) const SHAPES2_DOC: &str = "static.shapes@1's bytes with version 2 and shapes built from meshes (#927): magic `SHPS` at 0, version u32 = 2 at 4, source 32 bytes at 8, shape_count u32 at 40, then that many shapes from 44, each 116 bytes and its points and triangles, and nothing after the last. A shape: shapes[i].id 32 bytes of UTF-8 padded with zeros, not empty, strictly increasing byte by byte; shapes[i].kind u32 at +32 (0 box, 1 sphere, 2 capsule, 3 cylinder, 4 mesh, 5 convex); shapes[i].pos 3 f32 at +36; shapes[i].rot 4 f32 at +48; shapes[i].sizes 3 f32 at +64 (zeros for a mesh or a convex); shapes[i].source, the sha256 of the content it was built from, 32 bytes at +76 (zeros without one); shapes[i].vertex_count u32 at +108 (0 but for a mesh or a convex); shapes[i].triangle_count u32 at +112 (0 but for a mesh); then shapes[i].vertices[j], vertex_count points of 3 f32 from +116, and shapes[i].triangles[j], triangle_count triangles of 3 u32, each below vertex_count; every float finite.";
const SHAPE2_FIXED: u32 = 116;

pub(super) fn static_shapes2() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x53504853))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 2))");
    b += &format!("    {}\n", need("(i32.const 8)", "(i32.const 32)"));
    b += &fixed(40, 4, "i32.load", "(i32.const 1)");
    let floats: String = (0..SHAPE_FLOATS)
        .map(|k| {
            let at = at_p(36 + 4 * k);
            format!("      (if (i32.eqz (call $ok {at})) (then {}))\n", bad(&at))
        })
        .collect();
    b += &format!(
        "    (local.set $c (local.get $v))
    (local.set $p (i32.const 44))
    (block $done (loop $shape
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      {need}
      (if (i32.eqz (i32.load8_u {P})) (then {badp}))
      (if (local.get $i)
        (then
          (local.set $k (i32.const 0))
          (local.set $before (i32.const 0))
          (block $compared (loop $byte
            (br_if $compared (i32.ge_u (local.get $k) (i32.const 32)))
            (local.set $x (i32.load8_u (i32.add (local.get $q) (local.get $k))))
            (local.set $y (i32.load8_u (i32.add (local.get $p) (local.get $k))))
            (if (i32.ne (local.get $x) (local.get $y)) (then (local.set $before (i32.lt_u (local.get $x) (local.get $y))) (br $compared)))
            (local.set $k (i32.add (local.get $k) (i32.const 1)))
            (br $byte)))
          (if (i32.eqz (local.get $before)) (then {badp}))))
      (local.set $kind (i32.load {kind}))
      (if (i32.gt_u (local.get $kind) (i32.const 5)) (then {badkind}))
{floats}      (local.set $nv (i32.load {vc}))
      (local.set $nt (i32.load {tc}))
      (if (i32.and (i32.lt_u (local.get $kind) (i32.const 4)) (i32.ne (local.get $nv) (i32.const 0))) (then {badvc}))
      (if (i32.and (i32.ne (local.get $kind) (i32.const 4)) (i32.ne (local.get $nt) (i32.const 0))) (then {badtc}))
      (if (i64.gt_u (i64.add (i64.extend_i32_u {after}) (i64.mul (i64.add (i64.extend_i32_u (local.get $nv)) (i64.extend_i32_u (local.get $nt))) (i64.const 12))) (i64.extend_i32_u (local.get $len)))
        (then {badvc}))
      (local.set $t {after})
      (local.set $end (i32.add (local.get $t) (i32.mul (local.get $nv) (i32.const 12))))
      (block $points (loop $point
        (br_if $points (i32.ge_u (local.get $t) (local.get $end)))
        (if (i32.eqz (call $ok (local.get $t))) (then (return (i64.extend_i32_u (local.get $t)))))
        (local.set $t (i32.add (local.get $t) (i32.const 4)))
        (br $point)))
      (local.set $end (i32.add (local.get $t) (i32.mul (local.get $nt) (i32.const 12))))
      (block $indices (loop $index
        (br_if $indices (i32.ge_u (local.get $t) (local.get $end)))
        (if (i32.ge_u (i32.load (local.get $t)) (local.get $nv)) (then (return (i64.extend_i32_u (local.get $t)))))
        (local.set $t (i32.add (local.get $t) (i32.const 4)))
        (br $index)))
      (local.set $q (local.get $p))
      (local.set $p (local.get $t))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $shape)))
    (if (i32.ne (local.get $p) (local.get $len)) (then {badp}))
",
        need = need(P, &format!("(i32.const {SHAPE2_FIXED})")),
        badp = bad(P),
        kind = at_p(32),
        badkind = bad(&at_p(32)),
        vc = at_p(108),
        tc = at_p(112),
        badvc = bad(&at_p(108)),
        badtc = bad(&at_p(112)),
        after = at_p(SHAPE2_FIXED),
    );
    module(
        "(local $v i32) (local $c i32) (local $p i32) (local $q i32) (local $i i32) (local $k i32) (local $x i32) (local $y i32) (local $before i32) (local $kind i32) (local $nv i32) (local $nt i32) (local $t i32) (local $end i32)",
        &b,
    )
}

pub(super) fn shapes2_field(b: &[u8], off: u64) -> String {
    match off {
        0..=3 => return "header.magic".into(),
        4..=7 => return "header.version".into(),
        8..=39 => return "header.source".into(),
        40..=43 => return "header.shape_count".into(),
        _ => {}
    }
    let u32_at = |at: u64| -> u64 {
        b.get(at as usize..at as usize + 4).map_or(0, |x| {
            u64::from(u32::from_le_bytes([x[0], x[1], x[2], x[3]]))
        })
    };
    let (mut at, mut i) = (44u64, 0u64);
    while i < u32_at(40) {
        let (nv, nt) = (u32_at(at + 108), u32_at(at + 112));
        let end = at + u64::from(SHAPE2_FIXED) + 12 * (nv + nt);
        if off < end {
            let r = off - at;
            let field = match r {
                0..=31 => "id".to_string(),
                32..=35 => "kind".to_string(),
                36..=47 => format!("pos[{}]", (r - 36) / 4),
                48..=63 => format!("rot[{}]", (r - 48) / 4),
                64..=75 => format!("sizes[{}]", (r - 64) / 4),
                76..=107 => "source".to_string(),
                108..=111 => "vertex_count".to_string(),
                112..=115 => "triangle_count".to_string(),
                _ if r - 116 < 12 * nv => {
                    format!("vertices[{}][{}]", (r - 116) / 12, (r - 116) % 12 / 4)
                }
                _ => {
                    let t = r - 116 - 12 * nv;
                    format!("triangles[{}][{}]", t / 12, t % 12 / 4)
                }
            };
            return format!("shapes[{i}].{field}");
        }
        at = end;
        i += 1;
    }
    "trailing".into()
}

pub struct BuiltShape {
    pub id: &'static str,
    pub kind: u32,
    pub pos: [f32; 3],
    pub sizes: [f32; 3],
    pub source: [u8; 32],
    pub vertices: Vec<[f32; 3]>,
    pub triangles: Vec<[u32; 3]>,
}

pub(super) fn shapes2_fixture() -> Vec<BuiltShape> {
    let corners = vec![
        [0.0, 0.0, 0.0],
        [1.0, 0.0, 0.0],
        [0.0, 1.0, 0.0],
        [0.0, 0.0, 1.0],
    ];
    vec![
        BuiltShape {
            id: "crate",
            kind: 0,
            pos: [2.0, 0.5, 2.0],
            sizes: [0.5, 0.5, 0.5],
            source: [0; 32],
            vertices: Vec::new(),
            triangles: Vec::new(),
        },
        BuiltShape {
            id: "floor",
            kind: 4,
            pos: [0.0; 3],
            sizes: [0.0; 3],
            source: [7; 32],
            vertices: corners.clone(),
            triangles: vec![[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]],
        },
        BuiltShape {
            id: "rock",
            kind: 5,
            pos: [0.0; 3],
            sizes: [0.0; 3],
            source: [9; 32],
            vertices: corners,
            triangles: Vec::new(),
        },
    ]
}

pub fn shapes2_bytes(shapes: &[BuiltShape]) -> Vec<u8> {
    let mut w = b"SHPS".to_vec();
    w.extend(2u32.to_le_bytes());
    w.extend([0u8; 32]);
    w.extend((shapes.len() as u32).to_le_bytes());
    for s in shapes {
        let mut name = [0u8; 32];
        name[..s.id.len()].copy_from_slice(s.id.as_bytes());
        w.extend(name);
        w.extend(s.kind.to_le_bytes());
        for v in s.pos.iter().chain(&[0.0, 0.0, 0.0, 1.0]).chain(&s.sizes) {
            w.extend(v.to_le_bytes());
        }
        w.extend(s.source);
        w.extend((s.vertices.len() as u32).to_le_bytes());
        w.extend((s.triangles.len() as u32).to_le_bytes());
        s.vertices
            .iter()
            .flatten()
            .for_each(|v| w.extend(v.to_le_bytes()));
        s.triangles
            .iter()
            .flatten()
            .for_each(|i| w.extend(i.to_le_bytes()));
    }
    w
}

pub(super) fn shapes2_twins() -> Vec<Vec<u8>> {
    let good = shapes2_bytes(&shapes2_fixture());
    let floor = 44 + 116;
    let mut past = good.clone();
    past[floor + 116 + 48..floor + 116 + 52].copy_from_slice(&4u32.to_le_bytes());
    let mut kind = good.clone();
    kind[44 + 32..44 + 36].copy_from_slice(&6u32.to_le_bytes());
    let mut trailing = good.clone();
    trailing.extend([0u8; 4]);
    let mut swapped = shapes2_fixture();
    swapped.swap(0, 1);
    vec![past, kind, trailing, shapes2_bytes(&swapped)]
}
