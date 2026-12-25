use std::collections::BTreeSet;

use deep_canvas::budget::Class;
use deep_canvas::heights::Heights;
use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

use crate::scene::Layer3;

pub const LIVE_CELLS: u32 = 64;
const FLAT: f64 = 1e-3;

#[derive(Clone, Debug, PartialEq)]
pub struct Ground {
    pub heights: Heights,
    pub key: String,
    pub cap: u32,
    pub top: f64,
}

pub fn ground<'a>(
    layers: &[Layer3],
    get: &impl Fn(&str) -> Option<&'a Value>,
    doc: &Map<String, Value>,
    parts: &BTreeSet<String>,
) -> Option<Ground> {
    let solids = || layers.iter().flat_map(|l| &l.solids);
    let corners: Vec<[f64; 3]> = solids()
        .filter(|s| parts.contains(&s.id))
        .flat_map(crate::scene::corners_of)
        .collect();
    let span = |k: usize| {
        corners
            .iter()
            .fold([f64::INFINITY, f64::NEG_INFINITY], |[lo, hi], c| {
                [lo.min(c[k]), hi.max(c[k])]
            })
    };
    let ([x0, x1], [low, top], [z0, z1]) = (span(0), span(1), span(2));
    if (top - low).partial_cmp(&FLAT) != Some(std::cmp::Ordering::Greater) {
        return None;
    }
    let export = doc
        .get("budget")
        .and_then(|b| b.get("class"))
        .and_then(Value::as_str)
        .and_then(Class::parse)
        == Some(Class::Export);
    solids().find_map(|s| {
        let item =
            get(&s.id).filter(|i| i.get("kind").and_then(Value::as_str) == Some("plate@1"))?;
        let params = item.get("params")?;
        crate::terrain::of_params(params)?;
        let centre = [s.model[0][3], s.model[1][3], s.model[2][3]];
        let met = crate::terrain::of_item(get, &s.id, params, None).ok()?;
        let heights = met.heights(centre);
        let [lo, hi] = heights.aabb();
        if x1 < lo[0] || x0 > hi[0] || z1 < lo[2] || z0 > hi[2] {
            return None;
        }
        let mut hash = Sha256::new();
        hash.update(crate::road::meets::keyed(get, &s.id, params));
        centre.iter().for_each(|v| hash.update(v.to_le_bytes()));
        let cap = if export {
            (heights.cols + heights.rows) as u32
        } else {
            LIVE_CELLS
        };
        Some(Ground {
            key: format!("{:x}", hash.finalize()),
            cap,
            top,
            heights,
        })
    })
}
