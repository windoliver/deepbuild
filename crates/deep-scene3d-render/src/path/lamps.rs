use bytemuck::{Pod, Zeroable};
use deep_canvas_scene3d::light::{Light, LightKind};
use deep_canvas_scene3d::scene::Scene;

use super::catch::catch_strength;
use super::{v4, CASTS, EVERY_SUN_FROM_THE_FIRST, SETS};
use crate::tree::{build, Entry, Node, FAR, LEAF};

deep_gpu::paired! { path_light: "path.wgsl", PLight;
#[repr(C)]
#[derive(Clone, Copy, Default, Pod, Zeroable)]
pub(super) struct PLight {
    pos: [f32; 4],
    dir: [f32; 4],
    color: [f32; 4],
    right: [f32; 4],
    up: [f32; 4],
    info: [u32; 4],
    pick: [f32; 4],
}
}

pub(super) struct Lamps {
    pub(super) rows: Vec<PLight>,
    pub(super) nodes: Vec<Node>,
    pub(super) suns: usize,
    pub(super) tree_share: f32,
    pub(super) sky_share: f32,
    pub(super) shaped: bool,
}

pub(super) fn lum(c: [f64; 3]) -> f64 {
    0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

pub(super) fn scale_of(m: &[[f64; 4]; 3]) -> f64 {
    let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
        - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
        + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    det.abs().cbrt().max(1e-9)
}

fn caster_mask(bit: u32) -> u32 {
    if bit == 0 {
        return CASTS;
    }
    let k = bit.trailing_zeros();
    if k < SETS {
        1 << (k + 1)
    } else {
        CASTS
    }
}

fn bounds(scene: &Scene) -> f64 {
    let solids = || {
        let all = scene.layers.iter().flat_map(|l| &l.solids);
        all.filter(|s| catch_strength(s).is_none())
    };
    let n = solids().count().max(1) as f64;
    let mut c = [0.0; 3];
    for s in solids() {
        for (k, c) in c.iter_mut().enumerate() {
            *c += s.model[k][3] / n;
        }
    }
    solids()
        .map(|s| {
            let d: f64 = (0..3).map(|k| (s.model[k][3] - c[k]).powi(2)).sum();
            d.sqrt() + scale_of(&s.model) * 2.0
        })
        .fold(1.0, f64::max)
}

pub(super) fn lamps(scene: &Scene, sky_power: f64, planted: u64) -> Lamps {
    let radius = bounds(scene);
    let area = std::f64::consts::PI * radius * radius;
    let mut rows = Vec::new();
    let mut power = Vec::new();
    let mut entries = Vec::new();
    let mut extents = Vec::new();
    let mut lights: Vec<&Light> = scene.lights.iter().collect();
    lights.sort_by(|a, b| {
        let local = |l: &Light| l.kind != LightKind::Sun;
        local(a).cmp(&local(b)).then(a.id.cmp(&b.id))
    });
    for l in lights {
        let scale = l.distribution.map_or(1.0, |t| t.scale);
        let e = l.color.map(|c| c * l.intensity * scale);
        let range = if l.range.is_finite() { l.range } else { 0.0 };
        let info = [
            l.receiver_bit,
            caster_mask(l.caster_bit),
            crate::local::table_layers(l) as u32,
            l.emission.map_or(0, |page| page + 1),
        ];
        let (row, p) = match l.kind {
            LightKind::Sun => {
                let first =
                    (scene.sun.as_ref()).filter(|_| planted & EVERY_SUN_FROM_THE_FIRST != 0);
                (
                    PLight {
                        pos: [0.0; 4],
                        dir: v4(first.map_or(l.dir.map(|x| -x), |s| s.toward), 0.0),
                        color: v4(e, (l.angle.to_radians() * 0.5).tan()),
                        info,
                        ..PLight::default()
                    },
                    lum(e) * area,
                )
            }
            LightKind::Area => {
                let a = l.area.unwrap_or(deep_canvas_scene3d::light::Area {
                    right: l.axes[0],
                    up: l.axes[1],
                    disk: false,
                });
                (
                    PLight {
                        pos: v4(l.pos, if a.disk { 4.0 } else { 3.0 }),
                        dir: v4(l.dir, range),
                        color: v4(e, 0.0),
                        right: v4(a.right, 0.0),
                        up: v4(a.up, 0.0),
                        info,
                        pick: [0.0; 4],
                    },
                    lum(e) * 4.0 * std::f64::consts::PI,
                )
            }
            kind => {
                let spot = kind == LightKind::Spot;
                let share = if spot { (1.0 - l.cone[0]) * 0.5 } else { 1.0 };
                (
                    PLight {
                        pos: v4(l.pos, if spot { 2.0 } else { 1.0 }),
                        dir: v4(l.dir, range),
                        color: v4(e, l.radius),
                        right: v4(l.axes[0], l.cone[0]),
                        up: v4(l.axes[1], l.cone[1]),
                        info,
                        pick: [0.0; 4],
                    },
                    lum(e) * 4.0 * std::f64::consts::PI * share.max(1e-3),
                )
            }
        };
        if l.kind != LightKind::Sun {
            let area = l.kind == LightKind::Area;
            entries.push(Entry {
                at: l.pos,
                reach: if area || range <= 0.0 { FAR } else { range },
                power: lum(e) * if area { 4.0 } else { 1.0 },
            });
            extents.push(match area {
                true => {
                    let [r, u] = [row.right, row.up].map(|v| v[0].hypot(v[1]).hypot(v[2]));
                    r.hypot(u)
                }
                false => l.radius as f32,
            });
        }
        rows.push(row);
        power.push(p.max(1e-9));
    }
    let lights: f64 = power.iter().sum();
    let sky = sky_power * area * std::f64::consts::PI;
    let total = lights + sky;
    let sky_share = if rows.is_empty() {
        if sky > 0.0 {
            1.0
        } else {
            0.0
        }
    } else if total > 0.0 {
        (sky / total).clamp(0.0, 0.9)
    } else {
        0.0
    };
    let suns = rows.len() - entries.len();
    let mut acc = sky_share;
    for (row, p) in rows.iter_mut().zip(&power).take(suns) {
        let share = (1.0 - sky_share) * p / lights;
        acc += share;
        row.pick = [share as f32, acc as f32, 0.0, 0.0];
    }
    if let (Some(last), true) = (rows.last_mut(), entries.is_empty()) {
        last.pick[1] = 1.0;
    }
    Lamps {
        nodes: tree(&entries, &extents, suns as u32),
        suns,
        tree_share: match entries.is_empty() {
            true => 0.0,
            false => (1.0 - acc) as f32,
        },
        sky_share: sky_share as f32,
        shaped: rows.iter().any(|row| row.info[2..] != [0; 2]),
        rows,
    }
}

fn tree(entries: &[Entry], extents: &[f32], suns: u32) -> Vec<Node> {
    let mut nodes = build(entries, false);
    for at in (0..nodes.len()).rev() {
        let [left, right, lamp, _] = nodes[at].kids;
        let extent = match left {
            LEAF => {
                nodes[at].kids[2] = lamp + suns;
                extents[lamp as usize]
            }
            _ => [left, right]
                .map(|k| f32::from_bits(nodes[k as usize].kids[3]))
                .into_iter()
                .fold(0.0, f32::max),
        };
        nodes[at].kids[3] = extent.to_bits();
    }
    nodes
}
