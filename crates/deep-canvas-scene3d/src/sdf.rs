use serde_json::json;
use sha2::{Digest, Sha256};

use crate::geom::V3;
use crate::scene::{Scene, Solid};

const PAD_CELLS: f64 = 2.0;
const THINNEST: f64 = 8.0;
const MOST_CELLS: u32 = 64;

#[derive(Clone, Debug, PartialEq)]
pub struct Field {
    pub n: u32,
    pub values: Vec<f32>,
}

impl Field {
    pub fn read(bytes: &[u8]) -> Result<Field, String> {
        let count = bytes.len() / 4;
        let n = (1..=MOST_CELLS).find(|n| (n * n * n) as usize == count);
        match n {
            Some(n) if n >= THINNEST as u32 && bytes.len().is_multiple_of(4) => Ok(Field {
                n,
                values: (bytes.as_chunks::<4>().0.iter())
                    .map(|b| f32::from_le_bytes(*b))
                    .collect(),
            }),
            _ => Err(format!(
                "{} bytes are no cube of 8 to {MOST_CELLS} f32 distances a side",
                bytes.len()
            )),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Placed {
    pub item: String,
    pub mesh: String,
    pub glb: Vec<u8>,
    pub lo: V3,
    pub hi: V3,
}

pub fn bounds(lo: V3, hi: V3, n: u32) -> (V3, V3) {
    let extent: V3 = std::array::from_fn(|k| hi[k] - lo[k]);
    let most = extent.iter().fold(f64::NEG_INFINITY, |a, &b| a.max(b));
    let cells = f64::from(n);
    let cell = extent.map(|e| e.max(most / THINNEST) / (cells - 2.0 * PAD_CELLS));
    let centre: V3 = std::array::from_fn(|k| (lo[k] + hi[k]) / 2.0);
    (
        std::array::from_fn(|k| centre[k] - cell[k] * cells / 2.0),
        std::array::from_fn(|k| centre[k] + cell[k] * cells / 2.0),
    )
}

pub fn holds_still(s: &Solid) -> bool {
    s.skin.is_none()
        && s.strands.is_none()
        && s.dent.is_none()
        && s.sway.is_none()
        && !s.cast_only
        && s.alpha >= 1.0
}

pub fn placed(scene: &Scene) -> Vec<Placed> {
    (scene.traced_solids())
        .filter(|s| holds_still(s))
        .filter_map(place)
        .collect()
}

pub fn rigid(s: &Solid) -> Option<(V3, [V3; 3], V3)> {
    let column = |k: usize| [s.model[0][k], s.model[1][k], s.model[2][k]];
    let size: V3 = std::array::from_fn(|k| crate::geom::length(column(k)));
    if size.iter().any(|v| v.is_nan() || *v <= 0.0) {
        return None;
    }
    let turn: [V3; 3] = std::array::from_fn(|k| column(k).map(|v| v / size[k]));
    Some((size, turn, [s.model[0][3], s.model[1][3], s.model[2][3]]))
}

pub fn place(s: &Solid) -> Option<Placed> {
    let (size, ..) = rigid(s)?;
    let positions: Vec<f32> = (crate::shade::local(s).iter())
        .flatten()
        .flat_map(|p| std::array::from_fn::<f32, 3, _>(|k| (p[k] * size[k]) as f32))
        .collect();
    if positions.is_empty() {
        return None;
    }
    let mut lo = [f64::INFINITY; 3];
    let mut hi = [f64::NEG_INFINITY; 3];
    for p in positions.chunks(3) {
        for k in 0..3 {
            lo[k] = lo[k].min(f64::from(p[k]));
            hi[k] = hi[k].max(f64::from(p[k]));
        }
    }
    let glb = glb(&positions, lo, hi);
    Some(Placed {
        item: s.id.clone(),
        mesh: crate::bake::hex(&Sha256::digest(&glb)),
        glb,
        lo,
        hi,
    })
}

fn glb(positions: &[f32], lo: V3, hi: V3) -> Vec<u8> {
    let count = positions.len() / 3;
    let mut bin: Vec<u8> = positions.iter().flat_map(|v| v.to_le_bytes()).collect();
    let at = bin.len();
    bin.extend((0..count as u32).flat_map(u32::to_le_bytes));
    let doc = json!({
        "asset": {"version": "2.0", "generator": "deep-canvas-scene3d sdf inputs"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "mode": 4}]}],
        "buffers": [{"byteLength": bin.len()}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": at},
            {"buffer": 0, "byteOffset": at, "byteLength": bin.len() - at},
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3", "min": lo, "max": hi},
            {"bufferView": 1, "componentType": 5125, "count": count, "type": "SCALAR"},
        ],
    });
    let mut text = doc.to_string().into_bytes();
    while !text.len().is_multiple_of(4) {
        text.push(b' ');
    }
    let mut out = Vec::with_capacity(28 + text.len() + bin.len());
    out.extend(0x4654_6c67u32.to_le_bytes());
    out.extend(2u32.to_le_bytes());
    out.extend(((28 + text.len() + bin.len()) as u32).to_le_bytes());
    out.extend((text.len() as u32).to_le_bytes());
    out.extend(0x4e4f_534au32.to_le_bytes());
    out.extend(text);
    out.extend((bin.len() as u32).to_le_bytes());
    out.extend(0x004e_4942u32.to_le_bytes());
    out.extend(bin);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_two_metre_box_bounds_hold_it_with_two_cells_to_spare_on_every_side() {
        let (lo, hi) = bounds([-1.0; 3], [1.0; 3], 32);
        let cell = (hi[0] - lo[0]) / 32.0;
        assert!(
            (lo[0] + 1.0 + 2.0 * cell).abs() < 1e-12 && (hi[2] - 1.0 - 2.0 * cell).abs() < 1e-12
        );
    }

    #[test]
    fn a_field_reads_only_as_a_cube_of_eight_to_sixty_four_cells_a_side() {
        assert_eq!(Field::read(&vec![0; 4 * 512]).map(|f| f.n), Ok(8));
        assert!(Field::read(&vec![0; 4 * 343]).is_err());
        assert!(Field::read(&vec![0; 4 * 512 + 2]).is_err());
    }
}
