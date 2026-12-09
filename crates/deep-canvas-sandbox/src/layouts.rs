//! The first-party data layouts (canvas primitives: Logic: data layouts; #415): `nav.graph@1`,
//! `nav.graph@2`, `nav.graph@3` (#271), `static.shapes@1` (#272), `table.layout@1`, `fn.table@1`,
//! `pages@1` and `streams@1` (#223, whose bytes the core reads), entries of the core's
//! `data.layout@1` that this module fills. Each has its documented bytes, a validator under the
//! one subset (as WebAssembly text; the engine assembles it), malformed twins it must refuse,
//! fixtures it must admit, and a reading of an offset as the field it lies in, so a refusal names
//! the field. A validator treats its asset as untrusted: every field that sizes or indexes another
//! is checked against the bytes and counts it points into before anything is read through it.
//!
//! What each validator returned on its twins and fixtures is `layouts/judged.json`, the
//! reference's answers, which the seal's kit reads and the engine's tests rerun.

use deep_canvas::streams::{self, MAX_POINTS, MAX_STREAMS, MAX_TEXT, MAX_VARS};
use serde_json::{json, Value};

/// A pack layout's cap (Pack: `layouts`); `pages@1` has its own, past it.
pub const PACK_MAX_BYTES: u64 = 64 * 1024 * 1024;
/// The bytes a validator's memory holds past its asset.
pub const SCRATCH: u64 = 4 * 1024 * 1024;
/// A world page, and pages@1's cap of 4,096 of them after its 12-byte header.
pub const PAGE: u64 = 65_536;
pub const PAGES_CAP: u64 = 4_096;
pub const PAGES_MAX_BYTES: u64 = 12 + PAGES_CAP * (4 + PAGE);
/// A nav.graph polygon's vertex cap, and nav.graph@2's tag cap.
pub const NAV_VERTEX_CAP: u32 = 32;
pub const NAV_TAG_CAP: u32 = 32;

/// The judged twins and fixtures, by layout: `{name: {program, twins: [{asset, valid, offset}],
/// fixtures: [{asset, valid, offset}]}}`.
pub const JUDGED: &str = include_str!("../layouts/judged.json");

/// Planted wrong validators, reachable only through a startup argument (#415's suite).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Planted {
    /// pages@1 under a pack layout's 64 MiB cap instead of its own.
    pub pages_pack_cap: bool,
    /// nav.graph's validators without the check of the link count against the bytes after the
    /// nodes, reading as many links as the header says.
    pub trusts_link_count: bool,
}

/// One first-party layout.
pub struct Layout {
    pub name: &'static str,
    pub max_bytes: u64,
    pub doc: &'static str,
    /// The validator, as WebAssembly text, with any planted fault.
    pub program: fn(Planted) -> String,
    pub twins: fn() -> Vec<Vec<u8>>,
    pub fixtures: fn() -> Vec<Vec<u8>>,
    /// The field an offset of an asset lies in, named by the doc's fields with record indexes.
    pub field: fn(&[u8], u64) -> String,
}

impl Layout {
    /// Its cap under a planted fault.
    pub fn cap(&self, p: Planted) -> u64 {
        if p.pages_pack_cap && self.name == "pages@1" {
            PACK_MAX_BYTES
        } else {
            self.max_bytes
        }
    }

    /// Its `data.layout@1` entry: the validator by its sha256, the cap, the twins and fixtures
    /// by sha256, the doc, and what the reference's validator returned on each.
    pub fn entry(&self) -> Value {
        let judged: Value = serde_json::from_str(JUDGED).expect("layouts/judged.json is JSON");
        let j = &judged[self.name];
        let shas = |b: Vec<Vec<u8>>| {
            b.iter()
                .map(|b| crate::rewrite::hash(b))
                .collect::<Vec<_>>()
        };
        json!({
            "validator": j["program"].clone(),
            "max_bytes": self.max_bytes,
            "twins": shas((self.twins)()),
            "fixtures": shas((self.fixtures)()),
            "doc": self.doc,
            "judged": j["twins"].clone(),
            "admitted": j["fixtures"].clone(),
        })
    }
}

pub fn first_party() -> Vec<Layout> {
    vec![
        Layout {
            name: "fn.table@1",
            max_bytes: 16 + 16 * 4_096,
            doc: FN_TABLE_DOC,
            program: |_| fn_table(),
            twins: || vec![fn_table_bytes(&[0.0, 2.0, 1.0], &[0.0, 0.5, 1.0])],
            fixtures: || vec![fn_table_bytes(&[0.0, 1.0, 2.0], &[0.0, 0.5, 1.0])],
            field: fn_table_field,
        },
        Layout {
            name: "nav.graph@1",
            max_bytes: PACK_MAX_BYTES,
            doc: NAV1_DOC,
            program: |p| nav_graph(1, p.trusts_link_count),
            twins: || nav_twins(1),
            fixtures: || vec![nav_level(1)],
            field: |b, o| nav_field(b, o, 1),
        },
        Layout {
            name: "nav.graph@2",
            max_bytes: PACK_MAX_BYTES,
            doc: NAV2_DOC,
            program: |p| nav_graph(2, p.trusts_link_count),
            twins: || nav_twins(2),
            fixtures: || vec![nav_level(2)],
            field: |b, o| nav_field(b, o, 2),
        },
        Layout {
            name: "nav.graph@3",
            max_bytes: PACK_MAX_BYTES,
            doc: NAV3_DOC,
            program: |p| nav_graph(3, p.trusts_link_count),
            twins: || nav_twins(3),
            fixtures: || vec![nav_level(3)],
            field: |b, o| nav_field(b, o, 3),
        },
        Layout {
            name: "nav.graph@4",
            max_bytes: PACK_MAX_BYTES,
            doc: NAV4_DOC,
            program: |p| nav_graph(4, p.trusts_link_count),
            twins: || nav_twins(4),
            fixtures: || vec![nav_level(4)],
            field: |b, o| nav_field(b, o, 4),
        },
        Layout {
            name: "static.shapes@1",
            max_bytes: PACK_MAX_BYTES,
            doc: SHAPES_DOC,
            program: |_| static_shapes(),
            twins: shapes_twins,
            fixtures: || vec![shapes_bytes(&SHAPES_FIXTURE)],
            field: shapes_field,
        },
        Layout {
            name: "static.shapes@2",
            max_bytes: PACK_MAX_BYTES,
            doc: SHAPES2_DOC,
            program: |_| static_shapes2(),
            twins: shapes2_twins,
            fixtures: || vec![shapes2_bytes(&shapes2_fixture())],
            field: shapes2_field,
        },
        Layout {
            name: "pages@1",
            max_bytes: PAGES_MAX_BYTES,
            doc: PAGES_DOC,
            program: |_| pages(),
            twins: || vec![pages_bytes(&[0, 5, 5])],
            fixtures: || vec![pages_bytes(&[0, 5, 7])],
            field: pages_field,
        },
        Layout {
            name: "table.layout@1",
            max_bytes: PACK_MAX_BYTES,
            doc: TABLE_DOC,
            program: |_| table_layout(),
            twins: || vec![catalog(true)],
            fixtures: || vec![catalog(false)],
            field: table_field,
        },
        Layout {
            name: "bt.tree@1",
            max_bytes: 16 + 32 * 256,
            doc: BT_TREE_DOC,
            program: |_| bt_tree(),
            twins: bt_tree_twins,
            fixtures: || vec![bt_tree_bytes(&bt_tree_fixture())],
            field: bt_tree_field,
        },
        Layout {
            name: streams::LAYOUT,
            // The core's maxima allow 32 + 2 × 4,096 + 16 × 76 + 4,096 × (4 + 65,536 × 16) bytes,
            // past a validator's 32-bit memory; a stream table is capped as a pack layout is.
            max_bytes: PACK_MAX_BYTES,
            doc: streams::DOC,
            program: |_| streams_validator(),
            twins: streams_twins,
            fixtures: || vec![streams::encode(&streams_fixture())],
            field: streams_field,
        },
    ]
}

/// The first-party layout `name`.
pub fn named(name: &str) -> Option<Layout> {
    first_party().into_iter().find(|l| l.name == name)
}

// ---- the validators' shared text

/// The module around a validator body: its memory (the runner sizes it to the asset plus 4 MiB),
/// `in_at` 0 and `$ok`, whether the f32 at an offset is finite.
fn module(locals: &str, body: &str) -> String {
    format!(
        r#"(module
  (memory (export "memory") 64 64)
  (global (export "in_at") i32 (i32.const 0))
  (func $ok (param $at i32) (result i32)
    (i32.ne (i32.and (i32.load (local.get $at)) (i32.const 0x7f800000)) (i32.const 0x7f800000)))
  (func $ok64 (param $at i32) (result i32)
    (i64.ne (i64.and (i64.load (local.get $at)) (i64.const 0x7ff0000000000000)) (i64.const 0x7ff0000000000000)))
  (func (export "validate") (param $n i64) (result i64)
    (local $len i32) {locals}
    (if (i64.gt_u (local.get $n) (i64.const 0x7fffffff)) (then (return (i64.const 0))))
    (local.set $len (i32.wrap_i64 (local.get $n)))
{body}
    (i64.const -1)))
"#
    )
}

/// Refuses at `at` (an i32 expression).
fn bad(at: &str) -> String {
    format!("(return (i64.extend_i32_u {at}))")
}

/// Refuses at `at` unless `n` bytes from it lie inside the asset.
fn need(at: &str, n: &str) -> String {
    format!(
        "(if (i32.gt_u (i32.add {at} {n}) (local.get $len)) (then {}))",
        bad(at)
    )
}

/// A fixed field at `at`: present, and `test` (reading `(local.get $v)`) holds, else refused there.
fn fixed(at: u32, n: u32, read: &str, test: &str) -> String {
    let a = format!("(i32.const {at})");
    format!(
        "    {}\n    (local.set $v ({read} {a}))\n    (if (i32.eqz {test}) (then {}))\n",
        need(&a, &format!("(i32.const {n})")),
        bad(&a)
    )
}

const P: &str = "(local.get $p)";

fn at_p(plus: u32) -> String {
    format!("(i32.add (local.get $p) (i32.const {plus}))")
}

// ---- nav.graph@1 and nav.graph@2

const NAV1_DOC: &str = "A navigation graph, little-endian. Header (72 bytes): magic `NAVG` at 0; version u32 = 1 at 4; form u32 at 8 (0 grid, 1 mesh); capsule.radius, capsule.height, climb, slope (deg) and cell, 5 f32 at 12, finite; source, the sha256 of the world's static shapes, 32 bytes at 32; node_count u32 at 64, its smallest nodes fitting the bytes after the header; link_count u32 at 68, exactly that many links after the nodes. Nodes in order: floor f32 (finite), then in the grid form cell_x i32 and cell_y i32, in the mesh form vertex_count u32 (1 to 32) and that many vertices of 3 finite f32. Links sorted by (a, b), strictly: a u32, b u32 (each below node_count), cost f32, rise f32 (finite): 16 bytes. Fields are named header.<name>, nodes[i].floor, nodes[i].vertex_count, nodes[i].polygon[j], nodes[i].cell_x, links[i].a, links[i].b, links[i].cost, links[i].rise.";

const NAV2_DOC: &str = "nav.graph@1's bytes with version 2 and tags and typed links. After link_count, header.tag_count u32 at 72 (at most 32) and that many tag names of 32 bytes, tags[i], UTF-8 padded with zeros. Each node ends with nodes[i].tags u32, one bit per tag, no bit at or past tag_count. Each link ends with links[i].kind u8 (0 walk, 1 jump, 2 drop, 3 wall), links[i].face u8 (on a wall link 0 to 5: +x, -x, +y, -y, +z, -z on the box's own axes; else 0), links[i].reserved u16 = 0 and links[i].shape u32 (a wall link's box ID; else 0): 24 bytes a link. A node's smallest size grows by 4 bytes.";

const NAV3_DOC: &str = "nav.graph@2's bytes with version 3 and gap links. links[i].kind u8 also takes 4 (gap). A gap link's links[i].presses u8, the fewest jumps that reach, 1 or more, takes the first byte of nav.graph@2's reserved field (link offset 18) and is 0 on every other link; links[i].reserved u8 at 19 = 0.";

const NAV4_DOC: &str = "nav.graph@3's bytes with version 4 and ride links. links[i].kind u8 also takes 5 (ride), a one-way link across a kinematic platform that a piece's logic opens; a ride link's links[i].shape u32 names its platform by the ride's place in the navigate job's links.ride, as a wall link's names its box, and is 0 on every link but a wall or ride link.";

fn nav_graph(version: u32, trusts: bool) -> String {
    let v2 = version >= 2;
    let (extra, link) = if v2 { (4, 24) } else { (0, 16) };
    let finite = |at: u32| {
        format!("    {}\n    (if (i32.eqz (call $ok (i32.const {at}))) (then (return (i64.const {at}))))\n", need(&format!("(i32.const {at})"), "(i32.const 4)"))
    };
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x4756414e))",
    );
    b += &fixed(
        4,
        4,
        "i32.load",
        &format!("(i32.eq (local.get $v) (i32.const {version}))"),
    );
    b += &fixed(8, 4, "i32.load", "(i32.le_u (local.get $v) (i32.const 1))");
    b += "    (local.set $form (local.get $v))\n";
    for at in [12, 16, 20, 24, 28] {
        b += &finite(at);
    }
    b += &format!("    {}\n", need("(i32.const 32)", "(i32.const 32)"));
    b += &fixed(64, 4, "i32.load", "(i32.const 1)");
    b += "    (local.set $nc (local.get $v))\n";
    b += &fixed(68, 4, "i32.load", "(i32.const 1)");
    b += "    (local.set $lc (local.get $v))\n";
    if v2 {
        b += &fixed(
            72,
            4,
            "i32.load",
            &format!("(i32.le_u (local.get $v) (i32.const {NAV_TAG_CAP}))"),
        );
        b += "    (local.set $tc (local.get $v))\n";
        b += "    (local.set $hdr (i32.add (i32.const 76) (i32.mul (local.get $tc) (i32.const 32))))\n";
        // The first tag name not wholly inside the asset.
        b += "    (if (i32.gt_u (local.get $hdr) (local.get $len)) (then (return (i64.extend_i32_u (i32.add (i32.const 76) (i32.mul (i32.div_u (i32.sub (local.get $len) (i32.const 76)) (i32.const 32)) (i32.const 32)))))))\n";
    } else {
        b += "    (local.set $hdr (i32.const 72))\n";
    }
    // node_count: its smallest nodes fit the bytes after the header.
    b += &format!(
        "    (local.set $min (i32.add (select (i32.const 20) (i32.const 12) (local.get $form)) (i32.const {extra})))
    (if (i64.gt_u (i64.mul (i64.extend_i32_u (local.get $nc)) (i64.extend_i32_u (local.get $min))) (i64.extend_i32_u (i32.sub (local.get $len) (local.get $hdr))))
      (then (return (i64.const 64))))
    (local.set $p (local.get $hdr))
"
    );
    let tags = if v2 {
        format!(
            "        {}
        (if (i64.ne (i64.shr_u (i64.extend_i32_u (i32.load {P})) (i64.extend_i32_u (local.get $tc))) (i64.const 0)) (then {}))
        (local.set $p {})\n",
            need(P, "(i32.const 4)"),
            bad(P),
            at_p(4)
        )
    } else {
        String::new()
    };
    b += &format!(
        "    (block $nodes_done (loop $nodes
        (br_if $nodes_done (i32.ge_u (local.get $i) (local.get $nc)))
        {need4}
        (if (i32.eqz (call $ok {P})) (then {badp}))
        (local.set $p {p4})
        (if (local.get $form)
          (then
            {need4}
            (local.set $vc (i32.load {P}))
            (if (i32.or (i32.eqz (local.get $vc)) (i32.gt_u (local.get $vc) (i32.const {NAV_VERTEX_CAP}))) (then {badp}))
            (local.set $p {p4})
            {needv}
            (local.set $k (i32.const 0))
            (block $verts_done (loop $verts
              (br_if $verts_done (i32.ge_u (local.get $k) (i32.mul (local.get $vc) (i32.const 3))))
              (if (i32.eqz (call $ok {P})) (then {badp}))
              (local.set $p {p4})
              (local.set $k (i32.add (local.get $k) (i32.const 1)))
              (br $verts))))
          (else
            {need8}
            (local.set $p {p8})))
{tags}        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $nodes)))
",
        need4 = need(P, "(i32.const 4)"),
        need8 = need(P, "(i32.const 8)"),
        needv = need(P, "(i32.mul (local.get $vc) (i32.const 12))"),
        badp = bad(P),
        p4 = at_p(4),
        p8 = at_p(8),
    );
    if !trusts {
        // link_count: exactly that many links after the nodes.
        b += &format!(
            "    (if (i64.ne (i64.mul (i64.extend_i32_u (local.get $lc)) (i64.const {link})) (i64.extend_i32_u (i32.sub (local.get $len) (local.get $p))))
      (then (return (i64.const 68))))\n"
        );
    }
    let reserved = if version >= 3 {
        format!(
            "        (if (i32.load8_u offset=19 {P}) (then {r}))
        (local.set $v (i32.load8_u offset=18 {P}))
        (if (select (i32.eqz (local.get $v)) (i32.ne (local.get $v) (i32.const 0)) (i32.eq (local.get $kind) (i32.const 4))) (then {p}))\n",
            r = bad(&at_p(19)),
            p = bad(&at_p(18)),
        )
    } else {
        format!(
            "        (if (i32.load16_u offset=18 {P}) (then {}))\n",
            bad(&at_p(18))
        )
    };
    let typed = if v2 {
        format!(
            "        (local.set $kind (i32.load8_u offset=16 {P}))
        (if (i32.gt_u (local.get $kind) (i32.const {last})) (then {k}))
        (local.set $v (i32.load8_u offset=17 {P}))
        (if (select (i32.gt_u (local.get $v) (i32.const 5)) (i32.ne (local.get $v) (i32.const 0)) (i32.eq (local.get $kind) (i32.const 3))) (then {f}))
{reserved}        (if (i32.and (i32.and (i32.ne (local.get $kind) (i32.const 3)) (i32.ne (local.get $kind) (i32.const {named}))) (i32.ne (i32.load offset=20 {P}) (i32.const 0))) (then {s}))\n",
            last = match version {
                4 => 5,
                3 => 4,
                _ => 3,
            },
            named = if version == 4 { 5 } else { 3 },
            k = bad(&at_p(16)),
            f = bad(&at_p(17)),
            s = bad(&at_p(20)),
        )
    } else {
        String::new()
    };
    b += &format!(
        "    (local.set $i (i32.const 0))
    (block $links_done (loop $links
        (br_if $links_done (i32.ge_u (local.get $i) (local.get $lc)))
        (local.set $a (i32.load {P}))
        (if (i32.ge_u (local.get $a) (local.get $nc)) (then {badp}))
        (local.set $v (i32.load offset=4 {P}))
        (if (i32.ge_u (local.get $v) (local.get $nc)) (then {b4}))
        (if (i32.eqz (call $ok {p8})) (then {b8}))
        (if (i32.eqz (call $ok {p12})) (then {b12}))
        (local.set $key (i64.or (i64.shl (i64.extend_i32_u (local.get $a)) (i64.const 32)) (i64.extend_i32_u (local.get $v))))
        (if (i32.and (i32.ne (local.get $i) (i32.const 0)) (i64.le_u (local.get $key) (local.get $prev))) (then {badp}))
        (local.set $prev (local.get $key))
{typed}        (local.set $p {pl})
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $links)))
",
        badp = bad(P),
        b4 = bad(&at_p(4)),
        b8 = bad(&at_p(8)),
        b12 = bad(&at_p(12)),
        p8 = at_p(8),
        p12 = at_p(12),
        pl = at_p(link),
    );
    module(
        "(local $v i32) (local $hdr i32) (local $form i32) (local $nc i32) (local $lc i32) (local $tc i32) (local $min i32) (local $p i32) (local $i i32) (local $k i32) (local $vc i32) (local $a i32) (local $kind i32) (local $key i64) (local $prev i64)",
        &b,
    )
}

fn u32_at(b: &[u8], at: u64) -> Option<u32> {
    let at = usize::try_from(at).ok()?;
    b.get(at..at.checked_add(4)?)
        .map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]))
}

fn nav_field(b: &[u8], off: u64, version: u32) -> String {
    let v2 = version >= 2;
    let mut fixed = vec![
        (0, 4, "magic"),
        (4, 4, "version"),
        (8, 4, "form"),
        (12, 4, "capsule.radius"),
        (16, 4, "capsule.height"),
        (20, 4, "climb"),
        (24, 4, "slope"),
        (28, 4, "cell"),
        (32, 32, "source"),
        (64, 4, "node_count"),
        (68, 4, "link_count"),
    ];
    if v2 {
        fixed.push((72, 4, "tag_count"));
    }
    for (at, n, name) in &fixed {
        if off < at + n {
            return format!("header.{name}");
        }
    }
    let mut p = 72u64;
    if v2 {
        let tc = u64::from(u32_at(b, 72).unwrap_or(0).min(NAV_TAG_CAP));
        if off < 76 + 32 * tc {
            return format!("tags[{}]", (off - 76) / 32);
        }
        p = 76 + 32 * tc;
    }
    let mesh = u32_at(b, 8) == Some(1);
    let nc = u64::from(u32_at(b, 64).unwrap_or(0));
    let mut i = 0;
    while i < nc && p <= off {
        if off < p + 4 {
            return format!("nodes[{i}].floor");
        }
        p += 4;
        if mesh {
            if off < p + 4 {
                return format!("nodes[{i}].vertex_count");
            }
            let vc = u64::from(u32_at(b, p).unwrap_or(0));
            p += 4;
            if vc == 0 || vc > u64::from(NAV_VERTEX_CAP) || off < p + 12 * vc {
                return format!("nodes[{i}].polygon[{}]", (off - p) / 12);
            }
            p += 12 * vc;
        } else {
            for c in ["cell_x", "cell_y"] {
                if off < p + 4 {
                    return format!("nodes[{i}].{c}");
                }
                p += 4;
            }
        }
        if v2 {
            if off < p + 4 {
                return format!("nodes[{i}].tags");
            }
            p += 4;
        }
        i += 1;
    }
    if off < p {
        return format!("nodes[{i}]");
    }
    let size = if v2 { 24 } else { 16 };
    let (k, r) = ((off - p) / size, (off - p) % size);
    let part = match r {
        0..=3 => "a",
        4..=7 => "b",
        8..=11 => "cost",
        12..=15 => "rise",
        16 => "kind",
        17 => "face",
        18 if version >= 3 => "presses",
        18 | 19 => "reserved",
        _ => "shape",
    };
    format!("links[{k}].{part}")
}

/// The fixture level of #415's suite: five mesh polygons and six sorted links, with three tags
/// and typed links in nav.graph@2, and a gap link of 2 presses more in nav.graph@3.
pub fn nav_level(version: u32) -> Vec<u8> {
    let v2 = version >= 2;
    let mut w = Vec::new();
    let u32s = |w: &mut Vec<u8>, v: u32| w.extend(v.to_le_bytes());
    let f32s = |w: &mut Vec<u8>, v: f32| w.extend(v.to_le_bytes());
    w.extend(b"NAVG");
    u32s(&mut w, version);
    u32s(&mut w, 1);
    for v in [0.3, 1.8, 0.4, 45.0, 0.1] {
        f32s(&mut w, v);
    }
    w.extend(crate::rewrite::hash(b"a fixture level").as_bytes()[..32].iter());
    let nodes: [(f32, u32, &[[f32; 3]]); 3] = [
        (
            0.0,
            0b01,
            &[
                [0.0, 0.0, 0.0],
                [2.0, 0.0, 0.0],
                [2.0, 0.0, 2.0],
                [0.0, 0.0, 2.0],
            ],
        ),
        (
            0.5,
            0b00,
            &[[2.0, 0.5, 0.0], [4.0, 0.5, 0.0], [4.0, 0.5, 2.0]],
        ),
        (
            2.0,
            0b10,
            &[
                [4.0, 2.0, 0.0],
                [6.0, 2.0, 0.0],
                [6.0, 2.0, 2.0],
                [4.0, 2.0, 2.0],
            ],
        ),
    ];
    let links: &[(u32, u32, f32, f32, u8, u8, u32)] = &[
        (0, 1, 2.0, 0.5, 0, 0, 0),
        (1, 0, 2.0, -0.5, 0, 0, 0),
        (1, 2, 2.0, 1.5, 3, 4, 9),
        (2, 0, 6.0, -2.0, 4, 0, 0),
        (2, 1, 2.0, -1.5, 5, 0, 1),
    ];
    let links = &links[..nav_links(version)];
    u32s(&mut w, nodes.len() as u32);
    u32s(&mut w, links.len() as u32);
    if v2 {
        u32s(&mut w, 2);
        for t in ["near_drop", "inside"] {
            let mut name = [0u8; 32];
            name[..t.len()].copy_from_slice(t.as_bytes());
            w.extend(name);
        }
    }
    for (floor, tags, poly) in nodes {
        f32s(&mut w, floor);
        u32s(&mut w, poly.len() as u32);
        for v in poly {
            for c in v {
                f32s(&mut w, *c);
            }
        }
        if v2 {
            u32s(&mut w, tags);
        }
    }
    for &(a, b, cost, rise, kind, face, shape) in links {
        u32s(&mut w, a);
        u32s(&mut w, b);
        f32s(&mut w, cost);
        f32s(&mut w, rise);
        if v2 {
            w.extend([kind, face, if kind == 4 { 2 } else { 0 }, 0]);
            u32s(&mut w, shape);
        }
    }
    w
}

/// The level with each malformed field nav.graph's validators must refuse: a link past the node
/// count, a link count past the bytes, a non-finite floor, a polygon of 0 vertices (and in
/// nav.graph@2 a tag bit past the tags and a wall face past 5, and in nav.graph@3 a kind past gap).
fn nav_links(version: u32) -> usize {
    match version {
        4 => 5,
        3 => 4,
        _ => 3,
    }
}

fn nav_twins(version: u32) -> Vec<Vec<u8>> {
    let level = nav_level(version);
    let hdr = if version >= 2 { 76 + 64 } else { 72 };
    let count = nav_links(version);
    let links_at = level.len() - count * if version >= 2 { 24 } else { 16 };
    let set = |at: usize, v: u32| {
        let mut b = level.clone();
        b[at..at + 4].copy_from_slice(&v.to_le_bytes());
        b
    };
    let mut out = vec![
        set(links_at + 4, 3),
        set(68, count as u32 + 1),
        set(hdr, f32::NAN.to_bits()),
        set(hdr + 4, 0),
    ];
    if version >= 2 {
        out.push(set(hdr + 4 + 4 + 48, 0b100));
        let mut b = level.clone();
        b[links_at + 2 * 24 + 17] = 6;
        out.push(b);
    }
    if version == 3 {
        let mut b = level.clone();
        b[links_at + 3 * 24 + 16] = 5;
        out.push(b);
    }
    if version == 4 {
        let mut b = level.clone();
        b[links_at + 4 * 24 + 16] = 6;
        out.push(b);
        out.push(set(links_at + 3 * 24 + 20, 1));
    }
    out
}

const SHAPES_DOC: &str = "A world's static shapes (Asset job: navigate, with `shapes`), little-endian: magic `SHPS` at 0, version u32 = 1 at 4, source, the graph's sha256 of the world's static shapes, 32 bytes at 8, shape_count u32 at 40, exactly that many shapes of 76 bytes from 44. A shape: shapes[i].id, the static body's ID (`<body>/<n>` for a body's n-th of several shapes), 32 bytes of UTF-8 padded with zeros, not empty, strictly increasing byte by byte; shapes[i].kind u32 at +32 (0 box, 1 sphere, 2 capsule, 3 cylinder); shapes[i].pos 3 f32 at +36; shapes[i].rot, a quaternion x, y, z, w, 4 f32 at +48; shapes[i].sizes 3 f32 at +64 (a box's half extents; a sphere's radius, 0, 0; a capsule's or cylinder's half height, radius, 0); every float finite.";
const SHAPE_BYTES: u32 = 76;
const SHAPE_FLOATS: u32 = 10;

fn static_shapes() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x53504853))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &format!("    {}\n", need("(i32.const 8)", "(i32.const 32)"));
    b += &fixed(40, 4, "i32.load", "(i32.const 1)");
    let floats: String = (0..SHAPE_FLOATS)
        .map(|k| {
            let at = at_p(36 + 4 * k);
            format!("      (if (i32.eqz (call $ok {at})) (then {}))\n", bad(&at))
        })
        .collect();
    b += &format!(
        "    (if (i64.ne (i64.add (i64.const 44) (i64.mul (i64.extend_i32_u (local.get $v)) (i64.const {SHAPE_BYTES}))) (i64.extend_i32_u (local.get $len)))
      (then (return (i64.const 40))))
    (local.set $c (local.get $v))
    (local.set $p (i32.const 44))
    (block $done (loop $shape
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      (if (i32.eqz (i32.load8_u {P})) (then {badp}))
      (if (local.get $i)
        (then
          (local.set $k (i32.const 0))
          (local.set $before (i32.const 0))
          (block $compared (loop $byte
            (br_if $compared (i32.ge_u (local.get $k) (i32.const 32)))
            (local.set $x (i32.load8_u (i32.sub (i32.add (local.get $p) (local.get $k)) (i32.const {SHAPE_BYTES}))))
            (local.set $y (i32.load8_u (i32.add (local.get $p) (local.get $k))))
            (if (i32.ne (local.get $x) (local.get $y)) (then (local.set $before (i32.lt_u (local.get $x) (local.get $y))) (br $compared)))
            (local.set $k (i32.add (local.get $k) (i32.const 1)))
            (br $byte)))
          (if (i32.eqz (local.get $before)) (then {badp}))))
      (if (i32.gt_u (i32.load {kind}) (i32.const 3)) (then {badkind}))
{floats}      (local.set $p {next})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $shape)))
",
        badp = bad(P),
        kind = at_p(32),
        badkind = bad(&at_p(32)),
        next = at_p(SHAPE_BYTES),
    );
    module(
        "(local $v i32) (local $c i32) (local $p i32) (local $i i32) (local $k i32) (local $x i32) (local $y i32) (local $before i32)",
        &b,
    )
}

fn shapes_field(_: &[u8], off: u64) -> String {
    match off {
        0..=3 => "header.magic".into(),
        4..=7 => "header.version".into(),
        8..=39 => "header.source".into(),
        40..=43 => "header.shape_count".into(),
        _ => {
            let (i, r) = (
                (off - 44) / u64::from(SHAPE_BYTES),
                (off - 44) % u64::from(SHAPE_BYTES),
            );
            let field = match r {
                0..=31 => "id".to_string(),
                32..=35 => "kind".to_string(),
                36..=47 => format!("pos[{}]", (r - 36) / 4),
                48..=63 => format!("rot[{}]", (r - 48) / 4),
                _ => format!("sizes[{}]", (r - 64) / 4),
            };
            format!("shapes[{i}].{field}")
        }
    }
}

pub type StaticShape = (&'static str, u32, [f32; 3], [f32; 4], [f32; 3]);

const SHAPES_FIXTURE: [StaticShape; 2] = [
    (
        "crate",
        0,
        [2.0, 0.5, 2.0],
        [0.0, 0.6, 0.0, 0.8],
        [0.5, 0.5, 0.5],
    ),
    (
        "floor",
        0,
        [0.0, -0.5, 0.0],
        [0.0, 0.0, 0.0, 1.0],
        [6.0, 0.5, 6.0],
    ),
];

pub fn shapes_bytes(shapes: &[StaticShape]) -> Vec<u8> {
    let mut w = b"SHPS".to_vec();
    w.extend(1u32.to_le_bytes());
    w.extend([0u8; 32]);
    w.extend((shapes.len() as u32).to_le_bytes());
    for (id, kind, pos, rot, sizes) in shapes {
        let mut name = [0u8; 32];
        name[..id.len()].copy_from_slice(id.as_bytes());
        w.extend(name);
        w.extend(kind.to_le_bytes());
        for v in pos.iter().chain(rot).chain(sizes) {
            w.extend(v.to_le_bytes());
        }
    }
    w
}

fn shapes_twins() -> Vec<Vec<u8>> {
    let good = shapes_bytes(&SHAPES_FIXTURE);
    let mut past = good.clone();
    past[40..44].copy_from_slice(&3u32.to_le_bytes());
    let mut kind = good.clone();
    kind[44 + 32..44 + 36].copy_from_slice(&4u32.to_le_bytes());
    let [a, b] = SHAPES_FIXTURE;
    vec![past, kind, shapes_bytes(&[b, a])]
}

const SHAPES2_DOC: &str = "static.shapes@1's bytes with version 2 and shapes built from meshes (#927): magic `SHPS` at 0, version u32 = 2 at 4, source 32 bytes at 8, shape_count u32 at 40, then that many shapes from 44, each 116 bytes and its points and triangles, and nothing after the last. A shape: shapes[i].id 32 bytes of UTF-8 padded with zeros, not empty, strictly increasing byte by byte; shapes[i].kind u32 at +32 (0 box, 1 sphere, 2 capsule, 3 cylinder, 4 mesh, 5 convex); shapes[i].pos 3 f32 at +36; shapes[i].rot 4 f32 at +48; shapes[i].sizes 3 f32 at +64 (zeros for a mesh or a convex); shapes[i].source, the sha256 of the content it was built from, 32 bytes at +76 (zeros without one); shapes[i].vertex_count u32 at +108 (0 but for a mesh or a convex); shapes[i].triangle_count u32 at +112 (0 but for a mesh); then shapes[i].vertices[j], vertex_count points of 3 f32 from +116, and shapes[i].triangles[j], triangle_count triangles of 3 u32, each below vertex_count; every float finite.";
const SHAPE2_FIXED: u32 = 116;

fn static_shapes2() -> String {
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

fn shapes2_field(b: &[u8], off: u64) -> String {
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

fn shapes2_fixture() -> Vec<BuiltShape> {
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

fn shapes2_twins() -> Vec<Vec<u8>> {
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

// ---- pages@1

const PAGES_DOC: &str = "A world's pages, little-endian: magic `PAGS` at 0, version u32 = 1 at 4, page_count u32 at 8 (at most 4,096; exactly that many pages follow), then per page pages[i].number u32 and its 65,536 bytes, pages[i].data: page i's number at 12 + 65,540 i. Numbers strictly increase, in page order. Its own cap is a header and 4,096 pages, 268,451,852 bytes, past a pack layout's 64 MiB.";

fn pages() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x53474150))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &fixed(
        8,
        4,
        "i32.load",
        &format!("(i32.le_u (local.get $v) (i32.const {PAGES_CAP}))"),
    );
    b += &format!(
        "    (if (i64.ne (i64.mul (i64.extend_i32_u (local.get $v)) (i64.const {})) (i64.extend_i32_u (i32.sub (local.get $len) (i32.const 12))))
      (then (return (i64.const 8))))
    (local.set $c (local.get $v))
    (local.set $p (i32.const 12))
    (block $done (loop $page
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      (local.set $v (i32.load {P}))
      (if (i32.and (i32.ne (local.get $i) (i32.const 0)) (i32.le_u (local.get $v) (local.get $prev))) (then {}))
      (local.set $prev (local.get $v))
      (local.set $p {})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $page)))
",
        4 + PAGE,
        bad(P),
        at_p(4 + PAGE as u32),
    );
    module(
        "(local $v i32) (local $c i32) (local $p i32) (local $i i32) (local $prev i32)",
        &b,
    )
}

fn pages_field(_: &[u8], off: u64) -> String {
    match off {
        0..=3 => "header.magic".into(),
        4..=7 => "header.version".into(),
        8..=11 => "header.page_count".into(),
        _ => {
            let (i, r) = ((off - 12) / (4 + PAGE), (off - 12) % (4 + PAGE));
            format!("pages[{i}].{}", if r < 4 { "number" } else { "data" })
        }
    }
}

/// A pages@1 asset whose pages carry `numbers`, each page zero after its number.
pub fn pages_bytes(numbers: &[u32]) -> Vec<u8> {
    let mut w = b"PAGS".to_vec();
    w.extend(1u32.to_le_bytes());
    w.extend((numbers.len() as u32).to_le_bytes());
    for n in numbers {
        w.extend(n.to_le_bytes());
        w.resize(w.len() + PAGE as usize, 0);
    }
    w
}

// ---- fn.table@1

const FN_TABLE_DOC: &str = "A function table (Driver: tables), little-endian: magic `FTAB` at 0, version u32 = 1 at 4, mode u32 at 8 (0 linear, 1 monotone), count u32 at 12 (2 to 4,096; exactly that many points follow), then x[i] f64 from 16, strictly increasing, then y[i] f64; every value finite.";

fn fn_table() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x42415446))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &fixed(8, 4, "i32.load", "(i32.le_u (local.get $v) (i32.const 1))");
    b += &fixed(12, 4, "i32.load", "(i32.and (i32.ge_u (local.get $v) (i32.const 2)) (i32.le_u (local.get $v) (i32.const 4096)))");
    b += &format!(
        "    (if (i64.ne (i64.add (i64.const 16) (i64.mul (i64.extend_i32_u (local.get $v)) (i64.const 16))) (i64.extend_i32_u (local.get $len)))
      (then (return (i64.const 12))))
    (local.set $c (local.get $v))
    (local.set $p (i32.const 16))
    (block $done (loop $x
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      (if (i32.eqz (call $ok64 {P})) (then {b}))
      (local.set $x (f64.load {P}))
      (if (i32.and (i32.ne (local.get $i) (i32.const 0)) (i32.eqz (f64.gt (local.get $x) (local.get $prev)))) (then {b}))
      (local.set $prev (local.get $x))
      (local.set $p {p8})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $x)))
    (local.set $i (i32.const 0))
    (block $ydone (loop $y
      (br_if $ydone (i32.ge_u (local.get $i) (local.get $c)))
      (if (i32.eqz (call $ok64 {P})) (then {b}))
      (local.set $p {p8})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $y)))
",
        b = bad(P),
        p8 = at_p(8),
    );
    module("(local $v i32) (local $c i32) (local $p i32) (local $i i32) (local $x f64) (local $prev f64)", &b)
}

fn fn_table_field(b: &[u8], off: u64) -> String {
    match off {
        0..=3 => "header.magic".into(),
        4..=7 => "header.version".into(),
        8..=11 => "header.mode".into(),
        12..=15 => "header.count".into(),
        _ => {
            let c = u64::from(u32_at(b, 12).unwrap_or(0));
            let i = (off - 16) / 8;
            if i < c {
                format!("x[{i}]")
            } else {
                format!("y[{}]", i - c)
            }
        }
    }
}

/// A fn.table@1 asset, mode linear.
pub fn fn_table_bytes(x: &[f64], y: &[f64]) -> Vec<u8> {
    let mut w = b"FTAB".to_vec();
    for v in [1u32, 0, x.len() as u32] {
        w.extend(v.to_le_bytes());
    }
    for v in x.iter().chain(y) {
        w.extend(v.to_le_bytes());
    }
    w
}

const BT_TREE_DOC: &str = "A decision tree (bt@1), little-endian. Header (16 bytes): magic `BTR1` at 0, version u32 = 1 at 4, count u32 at 8 (1 to 256; exactly that many nodes follow), u32 0 at 12. Then 32 bytes a node, node 0 the root, laid out breadth first, each node's children contiguous and following the children of the nodes before it: nodes[i].kind u32 at 0 (0 selector, 1 sequence, 2 parallel, 3 guard, 4 cooldown, 5 wait, 6 leaf), nodes[i].first u32 at 4 (its first child's index), nodes[i].count u32 at 8 (a guard and a cooldown 1, a wait and a leaf 0), nodes[i].arg u32 at 12 (a guard's board flag, a leaf's ID, a parallel's successes needed), nodes[i].seconds f64 at 16 (finite), nodes[i].flags u32 at 24 (bit 0 needs: seen; no other bit) and nodes[i].reserved u32 = 0 at 28. Depth at most 16, the root at depth 1.";

fn bt_tree() -> String {
    let mut b = String::new();
    b += &fixed(0, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 0x31525442))");
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &fixed(8, 4, "i32.load", "(i32.and (i32.ge_u (local.get $v) (i32.const 1)) (i32.le_u (local.get $v) (i32.const 256)))");
    b += "    (local.set $c (local.get $v))\n";
    b += &fixed(12, 4, "i32.load", "(i32.eqz (local.get $v))");
    b += &format!(
        "    (if (i32.ne (i32.add (i32.const 16) (i32.mul (local.get $c) (i32.const 32))) (local.get $len))
      (then (return (i64.const 8))))
    (local.set $next (i32.const 1))
    (local.set $depth (i32.const 1))
    (local.set $end (i32.const 1))
    (block $done (loop $node
      (br_if $done (i32.ge_u (local.get $i) (local.get $c)))
      (local.set $p (i32.add (i32.const 16) (i32.shl (local.get $i) (i32.const 5))))
      (if (i32.and (i32.ne (local.get $i) (i32.const 0)) (i32.ge_u (local.get $i) (local.get $next))) (then {b}))
      (if (i32.eq (local.get $i) (local.get $end)) (then
        (local.set $depth (i32.add (local.get $depth) (i32.const 1)))
        (local.set $end (local.get $next))
        (if (i32.gt_u (local.get $depth) (i32.const 16)) (then {b}))))
      (local.set $kind (i32.load {P}))
      (if (i32.gt_u (local.get $kind) (i32.const 6)) (then {b}))
      (local.set $k (i32.load {p8}))
      (if (i32.and (i32.or (i32.eq (local.get $kind) (i32.const 3)) (i32.eq (local.get $kind) (i32.const 4))) (i32.ne (local.get $k) (i32.const 1))) (then {b8}))
      (if (i32.and (i32.ge_u (local.get $kind) (i32.const 5)) (i32.ne (local.get $k) (i32.const 0))) (then {b8}))
      (if (i32.ne (local.get $k) (i32.const 0)) (then
        (if (i32.ne (i32.load {p4}) (local.get $next)) (then {b4}))
        (local.set $next (i32.add (local.get $next) (local.get $k)))
        (if (i32.gt_u (local.get $next) (local.get $c)) (then {b8}))))
      (if (i32.eqz (call $ok64 {p16})) (then {b16}))
      (if (i32.gt_u (i32.load {p24}) (i32.const 1)) (then {b24}))
      (if (i32.ne (i32.load {p28}) (i32.const 0)) (then {b28}))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $node)))
",
        b = bad(P),
        p4 = at_p(4),
        b4 = bad(&at_p(4)),
        p8 = at_p(8),
        b8 = bad(&at_p(8)),
        p16 = at_p(16),
        b16 = bad(&at_p(16)),
        p24 = at_p(24),
        b24 = bad(&at_p(24)),
        p28 = at_p(28),
        b28 = bad(&at_p(28)),
    );
    module("(local $v i32) (local $c i32) (local $p i32) (local $i i32) (local $next i32) (local $depth i32) (local $end i32) (local $kind i32) (local $k i32)", &b)
}

fn bt_tree_field(_: &[u8], off: u64) -> String {
    match off {
        0..=3 => "header.magic".into(),
        4..=7 => "header.version".into(),
        8..=11 => "header.count".into(),
        12..=15 => "header.reserved".into(),
        _ => {
            let (i, at) = ((off - 16) / 32, (off - 16) % 32);
            let name = match at {
                0..=3 => "kind",
                4..=7 => "first",
                8..=11 => "count",
                12..=15 => "arg",
                16..=23 => "seconds",
                24..=27 => "flags",
                _ => "reserved",
            };
            format!("nodes[{i}].{name}")
        }
    }
}

type BtNode = (u32, u32, u32, u32, f64, u32);

fn bt_tree_fixture() -> Vec<BtNode> {
    vec![
        (0, 1, 2, 0, 0.0, 0),
        (3, 3, 1, 0, 0.0, 0),
        (1, 4, 3, 0, 0.0, 0),
        (6, 0, 0, 2, 0.0, 1),
        (6, 0, 0, 0, 0.0, 0),
        (5, 0, 0, 0, 0.5, 0),
        (6, 0, 0, 1, 0.0, 0),
    ]
}

fn bt_tree_twins() -> Vec<Vec<u8>> {
    let deep: Vec<BtNode> = (0..17)
        .map(|i| if i < 16 { (3, i + 1, 1, 0, 0.0, 0) } else { (6, 0, 0, 0, 0.0, 0) })
        .collect();
    let mut out_of_order = bt_tree_fixture();
    out_of_order[2].1 = 3;
    vec![bt_tree_bytes(&deep), bt_tree_bytes(&out_of_order)]
}

pub fn bt_tree_bytes(nodes: &[BtNode]) -> Vec<u8> {
    let mut w = b"BTR1".to_vec();
    for v in [1u32, nodes.len() as u32, 0] {
        w.extend(v.to_le_bytes());
    }
    for (kind, first, count, arg, seconds, flags) in nodes {
        for v in [*kind, *first, *count, *arg] {
            w.extend(v.to_le_bytes());
        }
        w.extend(seconds.to_le_bytes());
        w.extend(flags.to_le_bytes());
        w.extend(0u32.to_le_bytes());
    }
    w
}

// ---- table.layout@1

const TABLE_DOC: &str = "A catalog (Asset: tables: catalogs), little-endian. Header: magic `TBLE` at 0, version u32 = 1 at 4, table_count u32 at 8 (at most 256), pool_at u32 at 12 and pool_count u32 at 16, the shared u32 pool of `refs` columns, inside the asset. Then a directory per table: tables[i].name_hash u32, tables[i].row_count u32, tables[i].column_count u32 (at most 256), and per column tables[i].columns[j].name_hash u32, .type u32 (0 i32, 1 f64, 2 bool, 3 ref, 4 refs, 5 copy), .at u32 (its values' offset, after the directory) and .target u32 (for ref and refs the table it names, below table_count; else 0): 16 bytes. Each column's row_count values lie inside the asset: i32 and copy 4 bytes, f64 8 (finite), bool 1 (0 or 1), ref a u32 row of its target (below its row_count, or 0xFFFFFFFF for a missing ID), refs a u32 offset and count inside the pool. Rows are sorted by the u32 hash of their ID.";

fn table_layout() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x454c4254))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &fixed(
        8,
        4,
        "i32.load",
        "(i32.le_u (local.get $v) (i32.const 256))",
    );
    b += "    (local.set $tc (local.get $v))\n";
    b += &fixed(12, 4, "i32.load", "(i32.const 1)");
    b += "    (local.set $pool (local.get $v))\n";
    b += &fixed(16, 4, "i32.load", "(i32.const 1)");
    b += "    (if (i64.gt_u (i64.add (i64.extend_i32_u (local.get $pool)) (i64.mul (i64.extend_i32_u (local.get $v)) (i64.const 4))) (i64.extend_i32_u (local.get $len))) (then (return (i64.const 12))))\n";
    b += "    (local.set $pc (local.get $v))\n";
    // The directory: each table's header and its columns' entries, inside the asset.
    b += &format!(
        "    (local.set $p (i32.const 20))
    (block $dir_done (loop $dir
      (br_if $dir_done (i32.ge_u (local.get $i) (local.get $tc)))
      {need12}
      (local.set $cc (i32.load offset=8 {P}))
      (if (i32.gt_u (local.get $cc) (i32.const 256)) (then {b8}))
      (local.set $p {p12})
      {needc}
      (local.set $j (i32.const 0))
      (block $cols_done (loop $cols
        (br_if $cols_done (i32.ge_u (local.get $j) (local.get $cc)))
        (if (i32.gt_u (i32.load offset=4 {P}) (i32.const 5)) (then {b4}))
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (local.set $p {p16})
        (br $cols)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $dir)))
    (local.set $end (local.get $p))
    (if (i32.and (i32.ne (local.get $pc) (i32.const 0)) (i32.lt_u (local.get $pool) (local.get $end))) (then (return (i64.const 12))))
",
        need12 = need(P, "(i32.const 12)"),
        needc = need(P, "(i32.mul (local.get $cc) (i32.const 16))"),
        b8 = bad(&at_p(8)),
        b4 = bad(&at_p(4)),
        p12 = at_p(12),
        p16 = at_p(16),
    );
    // Each column's values: inside the asset, after the directory, and each value in range.
    b += &format!(
        "    (local.set $p (i32.const 20))
    (local.set $i (i32.const 0))
    (block $t_done (loop $t
      (br_if $t_done (i32.ge_u (local.get $i) (local.get $tc)))
      (local.set $rows (i32.load offset=4 {P}))
      (local.set $cc (i32.load offset=8 {P}))
      (local.set $p {p12})
      (local.set $j (i32.const 0))
      (block $c_done (loop $c
        (br_if $c_done (i32.ge_u (local.get $j) (local.get $cc)))
        (local.set $ty (i32.load offset=4 {P}))
        (local.set $at (i32.load offset=8 {P}))
        (local.set $w (select (i32.const 8) (select (i32.const 1) (i32.const 4) (i32.eq (local.get $ty) (i32.const 2))) (i32.or (i32.eq (local.get $ty) (i32.const 1)) (i32.eq (local.get $ty) (i32.const 4)))))
        (if (i32.or (i32.lt_u (local.get $at) (local.get $end))
              (i64.gt_u (i64.add (i64.extend_i32_u (local.get $at)) (i64.mul (i64.extend_i32_u (local.get $rows)) (i64.extend_i32_u (local.get $w)))) (i64.extend_i32_u (local.get $len))))
          (then {b8}))
        (if (i32.or (i32.eq (local.get $ty) (i32.const 3)) (i32.eq (local.get $ty) (i32.const 4)))
          (then
            (if (i32.ge_u (i32.load offset=12 {P}) (local.get $tc)) (then {b12}))
            (local.set $target (call $rows_of (i32.load offset=12 {P})))))
        (local.set $r (i32.const 0))
        (block $v_done (loop $vals
          (br_if $v_done (i32.ge_u (local.get $r) (local.get $rows)))
          (local.set $q (i32.add (local.get $at) (i32.mul (local.get $r) (local.get $w))))
          (if (i32.eq (local.get $ty) (i32.const 1)) (then (if (i32.eqz (call $ok64 (local.get $q))) (then {bq}))))
          (if (i32.eq (local.get $ty) (i32.const 2)) (then (if (i32.gt_u (i32.load8_u (local.get $q)) (i32.const 1)) (then {bq}))))
          (if (i32.eq (local.get $ty) (i32.const 3))
            (then (if (i32.and (i32.ge_u (i32.load (local.get $q)) (local.get $target)) (i32.ne (i32.load (local.get $q)) (i32.const -1))) (then {bq}))))
          (if (i32.eq (local.get $ty) (i32.const 4))
            (then (if (i64.gt_u (i64.add (i64.load32_u (local.get $q)) (i64.load32_u offset=4 (local.get $q))) (i64.extend_i32_u (local.get $pc))) (then {bq}))))
          (local.set $r (i32.add (local.get $r) (i32.const 1)))
          (br $vals)))
        (local.set $p {p16})
        (local.set $j (i32.add (local.get $j) (i32.const 1)))
        (br $c)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $t)))
",
        p12 = at_p(12),
        p16 = at_p(16),
        b8 = bad(&at_p(8)),
        b12 = bad(&at_p(12)),
        bq = bad("(local.get $q)"),
    );
    let text = module(
        "(local $v i32) (local $tc i32) (local $pool i32) (local $pc i32) (local $p i32) (local $i i32) (local $j i32) (local $cc i32) (local $end i32) (local $rows i32) (local $ty i32) (local $at i32) (local $w i32) (local $target i32) (local $r i32) (local $q i32)",
        &b,
    );
    // The row count of table `t`, walking a directory the first pass found inside the asset.
    text.replacen(
        "  (func (export \"validate\")",
        "  (func $rows_of (param $t i32) (result i32) (local $p i32) (local $i i32)
    (local.set $p (i32.const 20))
    (block $done (loop $walk
      (br_if $done (i32.ge_u (local.get $i) (local.get $t)))
      (local.set $p (i32.add (local.get $p) (i32.add (i32.const 12) (i32.mul (i32.load offset=8 (local.get $p)) (i32.const 16)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $walk)))
    (i32.load offset=4 (local.get $p)))
  (func (export \"validate\")",
        1,
    )
}

fn table_field(b: &[u8], off: u64) -> String {
    let header = ["magic", "version", "table_count", "pool_at", "pool_count"];
    if off < 20 {
        return format!("header.{}", header[(off / 4) as usize]);
    }
    let tc = u64::from(u32_at(b, 8).unwrap_or(0).min(256));
    let mut p = 20u64;
    let mut cols = Vec::new();
    for i in 0..tc {
        if off < p + 12 {
            return format!(
                "tables[{i}].{}",
                ["name_hash", "row_count", "column_count"][((off - p) / 4) as usize]
            );
        }
        let rows = u64::from(u32_at(b, p + 4).unwrap_or(0));
        let cc = u64::from(u32_at(b, p + 8).unwrap_or(0).min(256));
        p += 12;
        for j in 0..cc {
            if off < p + 16 {
                return format!(
                    "tables[{i}].columns[{j}].{}",
                    ["name_hash", "type", "at", "target"][((off - p) / 4) as usize]
                );
            }
            let ty = u32_at(b, p + 4).unwrap_or(0);
            let at = u64::from(u32_at(b, p + 8).unwrap_or(0));
            let w = match ty {
                1 | 4 => 8,
                2 => 1,
                _ => 4,
            };
            cols.push((i, j, at, rows, w));
            p += 16;
        }
    }
    for (i, j, at, rows, w) in cols {
        if off >= at && off < at + rows * w {
            return format!("tables[{i}].columns[{j}].values[{}]", (off - at) / w);
        }
    }
    let pool = u64::from(u32_at(b, 12).unwrap_or(0));
    if off >= pool {
        return format!("pool[{}]", (off - pool) / 4);
    }
    "directory".into()
}

/// A two-table catalog: items with an i32, an f64, a bool and a ref into creatures, and
/// creatures with a refs column into the pool. Its twin's ref names row 2 of a 2-row table.
pub fn catalog(bad_ref: bool) -> Vec<u8> {
    let u32s = |w: &mut Vec<u8>, v: u32| w.extend(v.to_le_bytes());
    // Directory: 20 + (12 + 4×16) + (12 + 16) = 124 bytes; then the values.
    let items_at = 124u32;
    let (i32_at, f64_at, bool_at, ref_at) = (items_at, items_at + 8, items_at + 24, items_at + 26);
    let refs_at = ref_at + 8;
    let pool_at = refs_at + 16;
    let mut w = b"TBLE".to_vec();
    for v in [1, 2, pool_at, 3] {
        u32s(&mut w, v);
    }
    for v in [0x1111_1111, 2, 4] {
        u32s(&mut w, v);
    }
    for (ty, at, target) in [
        (0, i32_at, 0),
        (1, f64_at, 0),
        (2, bool_at, 0),
        (3, ref_at, 1),
    ] {
        for v in [0xA000_0000 + ty, ty, at, target] {
            u32s(&mut w, v);
        }
    }
    for v in [0x2222_2222, 2, 1, 0xB000_0000, 4, refs_at, 0] {
        u32s(&mut w, v);
    }
    for v in [7i32, 9] {
        w.extend(v.to_le_bytes());
    }
    for v in [1.5f64, 2.5] {
        w.extend(v.to_le_bytes());
    }
    w.extend([1u8, 0]);
    for v in [1, if bad_ref { 2 } else { 0 }] {
        u32s(&mut w, v);
    }
    for v in [0, 2, 2, 1] {
        u32s(&mut w, v);
    }
    for v in [0, 1, 0] {
        u32s(&mut w, v);
    }
    w
}

// ---- streams@1

/// The validator of the core's `streams@1`: it refuses at the offset `deep_canvas::streams::decode`
/// gives, a text's start for text that isn't UTF-8.
fn streams_validator() -> String {
    let mut b = String::new();
    b += &fixed(
        0,
        4,
        "i32.load",
        "(i32.eq (local.get $v) (i32.const 0x4d525453))",
    );
    b += &fixed(4, 4, "i32.load", "(i32.eq (local.get $v) (i32.const 1))");
    b += &fixed(
        8,
        8,
        "i32.load",
        "(i32.and (call $ok64 (i32.const 8)) (f64.gt (f64.load (i32.const 8)) (f64.const 0)))",
    );
    for (at, lo, hi, local) in [
        (16, 1, MAX_TEXT, "$nx"),
        (20, 1, MAX_TEXT, "$ny"),
        (24, 0, MAX_VARS, "$nv"),
        (28, 0, MAX_STREAMS, "$ns"),
    ] {
        b += &fixed(
            at,
            4,
            "i32.load",
            &format!("(i32.and (i32.ge_u (local.get $v) (i32.const {lo})) (i32.le_u (local.get $v) (i32.const {hi})))"),
        );
        b += &format!("    (local.set {local} (local.get $v))\n");
    }
    let text = |n: &str| {
        format!(
            "    {}\n    (if (i32.eqz (call $utf8 {P} {n})) (then {}))\n    (local.set $p (i32.add {P} {n}))\n",
            need(P, n),
            bad(P)
        )
    };
    b += "    (local.set $p (i32.const 32))\n";
    b += &text("(local.get $nx)");
    b += &text("(local.get $ny)");
    b += &format!(
        "    (block $vars_done (loop $vars
      (br_if $vars_done (i32.ge_u (local.get $i) (local.get $nv)))
      {need4}
      (local.set $c (i32.load {P}))
      (if (i32.or (i32.eqz (local.get $c)) (i32.gt_u (local.get $c) (i32.const 64))) (then {badp}))
      (local.set $p {p4})
{name}      {need8}
      (if (i32.eqz (call $ok64 {P})) (then {badp}))
      (local.set $p {p8})
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $vars)))
    (local.set $i (i32.const 0))
    (block $streams_done (loop $streams
      (br_if $streams_done (i32.ge_u (local.get $i) (local.get $ns)))
      {need4}
      (local.set $c (i32.load {P}))
      (if (i32.gt_u (local.get $c) (i32.const {MAX_POINTS})) (then {badp}))
      (local.set $p {p4})
      (local.set $k (i32.mul (local.get $c) (i32.const 2)))
      (block $points_done (loop $points
        (br_if $points_done (i32.eqz (local.get $k)))
        {need8}
        (if (i32.eqz (call $ok64 {P})) (then {badp}))
        (local.set $p {p8})
        (local.set $k (i32.sub (local.get $k) (i32.const 1)))
        (br $points)))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br $streams)))
    (if (i32.ne {P} (local.get $len)) (then {badp}))
",
        need4 = need(P, "(i32.const 4)"),
        need8 = need(P, "(i32.const 8)"),
        badp = bad(P),
        p4 = at_p(4),
        p8 = at_p(8),
        name = text("(local.get $c)"),
    );
    let text = module(
        "(local $v i32) (local $nx i32) (local $ny i32) (local $nv i32) (local $ns i32) (local $p i32) (local $i i32) (local $c i32) (local $k i32)",
        &b,
    );
    // Whether the `n` bytes at `p` are UTF-8 as Rust reads it: no overlong form, surrogate or code
    // point past U+10FFFF, and no sequence cut off at the end.
    text.replacen(
        "  (func (export \"validate\")",
        "  (func $utf8 (param $p i32) (param $n i32) (result i32) (local $end i32) (local $b i32) (local $c i32) (local $lo i32) (local $hi i32)
    (local.set $end (i32.add (local.get $p) (local.get $n)))
    (block $done (loop $walk
      (br_if $done (i32.ge_u (local.get $p) (local.get $end)))
      (local.set $b (i32.load8_u (local.get $p)))
      (local.set $p (i32.add (local.get $p) (i32.const 1)))
      (br_if $walk (i32.lt_u (local.get $b) (i32.const 0x80)))
      (if (i32.or (i32.lt_u (local.get $b) (i32.const 0xc2)) (i32.gt_u (local.get $b) (i32.const 0xf4))) (then (return (i32.const 0))))
      (local.set $c (select (i32.const 1) (select (i32.const 2) (i32.const 3) (i32.lt_u (local.get $b) (i32.const 0xf0))) (i32.lt_u (local.get $b) (i32.const 0xe0))))
      (local.set $lo (select (i32.const 0xa0) (select (i32.const 0x90) (i32.const 0x80) (i32.eq (local.get $b) (i32.const 0xf0))) (i32.eq (local.get $b) (i32.const 0xe0))))
      (local.set $hi (select (i32.const 0x9f) (select (i32.const 0x8f) (i32.const 0xbf) (i32.eq (local.get $b) (i32.const 0xf4))) (i32.eq (local.get $b) (i32.const 0xed))))
      (if (i32.gt_u (i32.add (local.get $p) (local.get $c)) (local.get $end)) (then (return (i32.const 0))))
      (block $cont_done (loop $cont
        (br_if $cont_done (i32.eqz (local.get $c)))
        (local.set $b (i32.load8_u (local.get $p)))
        (if (i32.or (i32.lt_u (local.get $b) (local.get $lo)) (i32.gt_u (local.get $b) (local.get $hi))) (then (return (i32.const 0))))
        (local.set $lo (i32.const 0x80))
        (local.set $hi (i32.const 0xbf))
        (local.set $p (i32.add (local.get $p) (i32.const 1)))
        (local.set $c (i32.sub (local.get $c) (i32.const 1)))
        (br $cont)))
      (br $walk)))
    (i32.const 1))
  (func (export \"validate\")",
        1,
    )
}

fn streams_field(b: &[u8], off: u64) -> String {
    let header = [
        (4, "magic"),
        (8, "version"),
        (16, "step"),
        (20, "fn_x_len"),
        (24, "fn_y_len"),
        (28, "var_count"),
        (32, "stream_count"),
    ];
    if let Some((_, name)) = header.iter().find(|(end, _)| off < *end) {
        return format!("header.{name}");
    }
    let n = |at: u64, cap: u32| u64::from(u32_at(b, at).unwrap_or(0).min(cap));
    let mut p = 32;
    for (name, len) in [("fn_x", n(16, MAX_TEXT)), ("fn_y", n(20, MAX_TEXT))] {
        if off < p + len {
            return name.into();
        }
        p += len;
    }
    for i in 0..n(24, MAX_VARS) {
        let len = n(p, 64);
        for (part, size) in [("name_len", 4), ("name", len), ("value", 8)] {
            if off < p + size {
                return format!("var[{i}].{part}");
            }
            p += size;
        }
    }
    for i in 0..n(28, MAX_STREAMS) {
        if off < p + 4 {
            return format!("stream[{i}].count");
        }
        let c = n(p, MAX_POINTS);
        p += 4;
        if off < p + 16 * c {
            return format!("stream[{i}].point[{}]", (off - p) / 16);
        }
        p += 16 * c;
    }
    "trailing".into()
}

/// The fixture table: the field (−y, x) as `k` = 1 scales it, two streams of three Euler steps.
fn streams_fixture() -> streams::Table {
    let h = 0.05;
    let stream = |mut p: [f64; 2]| {
        let mut s = Vec::new();
        for _ in 0..3 {
            s.push(p);
            p = [p[0] - h * p[1], p[1] + h * p[0]];
        }
        s
    };
    streams::Table {
        fn_x: "-k * y".into(),
        fn_y: "k * x".into(),
        vars: vec![("k".into(), 1.0)],
        step: h,
        streams: vec![stream([1.0, 0.0]), stream([0.5, 0.0])],
    }
}

/// The fixture with each malformed field streams@1's validator must refuse: a NaN step, an
/// infinite var value, a stream count past the bytes, a trailing byte, and an overlong lead byte
/// inside the y formula (refused at the formula's start).
fn streams_twins() -> Vec<Vec<u8>> {
    let t = streams_fixture();
    let good = streams::encode(&t);
    let set = |at: usize, v: &[u8]| {
        let mut b = good.clone();
        b[at..at + v.len()].copy_from_slice(v);
        b
    };
    let fn_y = 32 + t.fn_x.len();
    let var = fn_y + t.fn_y.len() + 4 + t.vars[0].0.len();
    let mut trailing = good.clone();
    trailing.push(0);
    vec![
        set(8, &f64::NAN.to_le_bytes()),
        set(var, &f64::INFINITY.to_le_bytes()),
        set(28, &3u32.to_le_bytes()),
        trailing,
        set(fn_y + 2, &[0xc0]),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// streams@1's validator refuses where the core's decoder does: the answers `judged.json`
    /// records for it (which the engine's test reruns) are `streams::decode`'s on every twin and
    /// fixture, so the two can't drift.
    #[test]
    fn streams_validator_answers_as_the_core_decoder_does() {
        let judged: Value = serde_json::from_str(JUDGED).unwrap();
        let j = &judged[streams::LAYOUT];
        let fixtures = vec![streams::encode(&streams_fixture())];
        for (kind, assets) in [("twins", streams_twins()), ("fixtures", fixtures)] {
            let recorded = j[kind].as_array().unwrap();
            assert_eq!(recorded.len(), assets.len(), "{kind}");
            for (a, r) in assets.iter().zip(recorded) {
                assert_eq!(r["asset"], crate::rewrite::hash(a), "{kind} in order");
                let decoded = streams::decode(a);
                let want =
                    json!({"asset": r["asset"], "valid": decoded.is_ok(), "offset": decoded.err()});
                assert_eq!(*r, want, "{kind}");
            }
        }
    }
}
