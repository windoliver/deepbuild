//! Issue #467: the terrain recipe `tiles.terrain@1` (canvas primitives: Mark set: atlas tiles;
//! Mark set: hex grid). It expands at check into one `marks@1` image set on the atlas: each cell
//! takes a tile whose labels match what its neighbors give it, and among equal candidates the one
//! a hash of the seed and the cell's own key picks, so adding a cell never reseeds another. An
//! edge, side or corner with no neighbor expects the cell's own terrain.
//!
//! #536: on a hex grid the rules are `edges_6`. Edge i of a cell of terrain T expects its
//! neighbor's terrain N where N comes before T in `precedence`, and T otherwise; square rules are
//! refused, naming the rule, and a cell no tile matches is refused, naming the cell and the six
//! labels it wanted. The cells are fixed at check, so cells that read a logic array are refused.

use std::collections::HashMap;
use std::time::Instant;

use deep_canvas::document::Issue;

use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::atlas::Grid;
use crate::scene::{num, Refused};

/// The recipe's kind.
pub const KIND: &str = "tiles.terrain@1";

/// Why a recipe can't expand: its code and path, and for the check's issue what was found and a
/// message naming it.
#[derive(Clone, Debug, PartialEq)]
pub struct Refusal {
    pub code: &'static str,
    pub path: String,
    pub actual: Box<Value>,
    pub message: String,
}

impl From<Refusal> for Refused {
    fn from(r: Refusal) -> Refused {
        Refused {
            code: r.code,
            path: r.path,
        }
    }
}

fn bad(path: String) -> Refusal {
    Refusal {
        code: "bad_doc",
        path,
        actual: Box::new(Value::Null),
        message: "the terrain recipe can't expand as its params say".into(),
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Plant {
    #[default]
    None,
    HexReadsSquareSides,
    LabelsCounterclockwise,
    NoPrecedence,
    AnyTile,
    EveryCorner,
    KeepsUnreachableTile,
}

impl Plant {
    pub fn named(name: Option<&str>) -> Option<Plant> {
        Some(match name? {
            "terrain_reads_square_sides" => Plant::HexReadsSquareSides,
            "terrain_labels_counterclockwise" => Plant::LabelsCounterclockwise,
            "terrain_square_no_precedence" => Plant::NoPrecedence,
            "terrain_square_any_tile" => Plant::AnyTile,
            "terrain_square_every_corner" => Plant::EveryCorner,
            "terrain_square_keeps_unreachable_tile" => Plant::KeepsUnreachableTile,
            _ => return None,
        })
    }
}

const SQUARE_RULES: [&str; 3] = ["corners_and_sides", "corners", "sides"];

const SIDES: [[i64; 2]; 4] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const CORNERS: [[i64; 2]; 4] = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
const CORNERS_AND_SIDES: [[i64; 2]; 8] = [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
];

fn square_neighbors(rules: &str) -> Option<&'static [[i64; 2]]> {
    match rules {
        "sides" => Some(&SIDES),
        "corners" => Some(&CORNERS),
        "corners_and_sides" => Some(&CORNERS_AND_SIDES),
        _ => None,
    }
}

fn read_counterclockwise(rules: &str) -> &'static [usize] {
    match rules {
        "sides" => &[1, 0, 3, 2],
        "corners" => &[0, 3, 2, 1],
        _ => &[2, 1, 0, 7, 6, 5, 4, 3],
    }
}

fn pick(seed: &str, cx: i64, cy: i64, n: usize) -> usize {
    if n == 1 {
        return 0;
    }
    let digest = Sha256::new()
        .chain_update(seed)
        .chain_update(format!("{cx},{cy}"))
        .finalize();
    let mut word = [0u8; 8];
    word.copy_from_slice(&digest[..8]);
    (u64::from_le_bytes(word) % n as u64) as usize
}

struct Cells<'a> {
    list: Vec<((i64, i64), &'a str)>,
    origin: (i64, i64),
    width: i64,
    dense: Vec<u32>,
    sparse: HashMap<(i64, i64), u32>,
}

impl<'a> Cells<'a> {
    fn new(mut list: Vec<((i64, i64), &'a str)>) -> Cells<'a> {
        list.reverse();
        list.sort_by_key(|&(key, _)| key);
        list.dedup_by_key(|&mut (key, _)| key);
        let xs = list.iter().map(|&((x, _), _)| x);
        let ys = list.iter().map(|&((_, y), _)| y);
        let (x0, x1) = (xs.clone().min().unwrap_or(0), xs.max().unwrap_or(0));
        let (y0, y1) = (ys.clone().min().unwrap_or(0), ys.max().unwrap_or(0));
        let (width, height) = (
            x1.saturating_sub(x0).saturating_add(3),
            y1.saturating_sub(y0).saturating_add(3),
        );
        let mut cells = Cells {
            list,
            origin: (x0.saturating_sub(1), y0.saturating_sub(1)),
            width,
            dense: Vec::new(),
            sparse: HashMap::new(),
        };
        let area = width.saturating_mul(height);
        if area <= 4 * cells.list.len() as i64 + 4096 {
            cells.dense = vec![u32::MAX; area as usize];
            for (i, &((x, y), _)) in cells.list.iter().enumerate() {
                let at = cells.slot(x, y);
                cells.dense[at] = i as u32;
            }
        } else {
            cells.sparse = cells
                .list
                .iter()
                .enumerate()
                .map(|(i, &(key, _))| (key, i as u32))
                .collect();
        }
        cells
    }

    fn slot(&self, x: i64, y: i64) -> usize {
        ((y - self.origin.1) * self.width + x - self.origin.0) as usize
    }

    fn at(&self, x: i64, y: i64) -> Option<usize> {
        let i = if self.dense.is_empty() {
            *self.sparse.get(&(x, y))?
        } else {
            let (dx, dy) = (x - self.origin.0, y - self.origin.1);
            if dx < 0 || dy < 0 || dx >= self.width {
                return None;
            }
            *self.dense.get(self.slot(x, y))?
        };
        (i != u32::MAX).then_some(i as usize)
    }

    fn terrain(&self, x: i64, y: i64) -> Option<&'a str> {
        self.at(x, y).map(|i| self.list[i].1)
    }
}

struct Tile<'a> {
    tile: u64,
    terrain: &'a str,
    labels: Option<Vec<&'a str>>,
}

/// The `marks@1` set an instance `id` of the recipe expands into, as `<id>.tiles`.
/// `plant` is the wrong program `check`'s `planted` field names, else `Plant::None`.
pub fn expand(id: &str, item: &Value, plant: Plant) -> Result<(String, Value), Refusal> {
    let path = format!("items/{id}/params");
    let params = item
        .get("params")
        .and_then(Value::as_object)
        .ok_or_else(|| bad(path.clone()))?;
    let grid = params
        .get("grid")
        .and_then(Value::as_object)
        .ok_or_else(|| bad(format!("{path}/grid")))?;
    let on_hex = grid.get("shape").and_then(Value::as_str) == Some("hex");
    let hex = match on_hex {
        true => Some(Grid::read(params, &path).map_err(|r| Refusal {
            code: r.code,
            ..bad(r.path)
        })?),
        false => None,
    };
    let rules = params
        .get("rules")
        .and_then(Value::as_str)
        .unwrap_or(if on_hex {
            "edges_6"
        } else {
            "corners_and_sides"
        });
    if on_hex && rules != "edges_6" {
        return Err(Refusal {
            code: "bad_doc",
            path: format!("{path}/rules"),
            actual: Box::new(json!(rules)),
            message: if SQUARE_RULES.contains(&rules) {
                format!("{rules} is a square grid's rule; a hex grid takes edges_6")
            } else {
                format!("{rules} isn't a rule a hex grid takes; it takes edges_6")
            },
        });
    }
    if !on_hex && !SQUARE_RULES.contains(&rules) {
        return Err(Refusal {
            code: "bad_doc",
            path: format!("{path}/rules"),
            actual: Box::new(json!(rules)),
            message: format!(
                "{rules} isn't a rule a square grid takes; it takes corners_and_sides, corners or sides"
            ),
        });
    }
    let precedence: Vec<&str> = match params.get("precedence") {
        None => Vec::new(),
        Some(Value::Array(l)) if l.iter().all(Value::is_string) => {
            l.iter().filter_map(Value::as_str).collect()
        }
        Some(_) => return Err(bad(format!("{path}/precedence"))),
    };
    let seed = match params.get("seed") {
        None | Some(Value::Null) => return Err(bad(format!("{path}/seed"))),
        Some(seed) => format!("{seed}:"),
    };
    let mut tiles = Vec::new();
    for (i, t) in params
        .get("tiles")
        .and_then(Value::as_array)
        .ok_or_else(|| bad(format!("{path}/tiles")))?
        .iter()
        .enumerate()
    {
        let at = format!("{path}/tiles/{i}");
        let tile = t
            .get("tile")
            .and_then(Value::as_u64)
            .ok_or_else(|| bad(format!("{at}/tile")))?;
        let terrain = t.get("terrain").and_then(Value::as_str).unwrap_or("");
        let labels = match t.get("edges").or_else(|| t.get("labels")) {
            None => None,
            Some(Value::Array(l)) => Some(l.iter().filter_map(Value::as_str).collect()),
            Some(_) => return Err(bad(format!("{at}/labels"))),
        };
        tiles.push(Tile {
            tile,
            terrain,
            labels,
        });
    }
    if tiles.is_empty() {
        return Err(bad(format!("{path}/tiles")));
    }
    let cells_at = format!("{path}/cells");
    let Some(list) = params.get("cells").and_then(Value::as_array) else {
        return Err(Refusal {
            message: "the terrain recipe's cells are a list of [cx, cy, terrain] fixed at check; \
                      they can't read a logic array or anything else that changes at run time"
                .into(),
            ..bad(cells_at)
        });
    };
    let mut cells = Vec::with_capacity(list.len());
    for (i, c) in list.iter().enumerate() {
        let at = format!("{cells_at}/{i}");
        let l = c
            .as_array()
            .filter(|l| l.len() == 3)
            .ok_or_else(|| bad(at.clone()))?;
        let (Some(cx), Some(cy), Some(terrain)) = (
            num(l.first()).map(|v| v as i64),
            num(l.get(1)).map(|v| v as i64),
            l.get(2).and_then(Value::as_str),
        ) else {
            return Err(bad(at));
        };
        cells.push(((cx, cy), terrain));
    }
    let cells = Cells::new(cells);
    let picked = match hex {
        Some(grid) => hex_tiles(&grid, &cells, &tiles, &precedence, &seed, &cells_at, plant)?,
        None => Square::new(&path, rules, &precedence, &tiles, plant)?
            .tiles(&cells, &seed, &cells_at)?,
    };
    let mut set = Map::new();
    set.insert("mark".into(), json!("image"));
    for key in ["atlas", "grid"] {
        if let Some(v) = params.get(key) {
            set.insert(key.into(), v.clone());
        }
    }
    set.insert("n".into(), json!(picked.len()));
    let xs: Vec<i64> = cells.list.iter().map(|&((cx, _), _)| cx).collect();
    let ys: Vec<i64> = cells.list.iter().map(|&((_, cy), _)| cy).collect();
    set.insert(
        "columns".into(),
        json!({"cx": xs, "cy": ys, "tile": picked}),
    );
    let mut derived = json!({"kind": "marks@1", "params": set});
    for key in ["layer", "order", "parent", "at"] {
        if let Some(v) = item.get(key) {
            derived[key] = v.clone();
        }
    }
    Ok((format!("{id}.tiles"), derived))
}

fn unresolved(cells_at: &str, cx: i64, cy: i64, own: &str, want: &[&str], what: &str) -> Refusal {
    Refusal {
        code: "ref_unresolved",
        path: cells_at.to_string(),
        actual: Box::new(json!({"cell": [cx, cy], "terrain": own, "labels": want})),
        message: format!(
            "no tile matches cell ({cx}, {cy}): it wants terrain {own} with {what} [{}]",
            want.join(", ")
        ),
    }
}

fn hex_tiles(
    grid: &Grid,
    cells: &Cells,
    tiles: &[Tile],
    precedence: &[&str],
    seed: &str,
    cells_at: &str,
    plant: Plant,
) -> Result<Vec<u64>, Refusal> {
    let rank = |t: &str| precedence.iter().position(|p| *p == t);
    let mut picked = Vec::with_capacity(cells.list.len());
    for &((cx, cy), own) in &cells.list {
        let around: Vec<[i64; 2]> = match grid.neighbours([cx, cy]) {
            Some(_) if plant == Plant::HexReadsSquareSides => {
                let [r, u, l, d] = [[cx + 1, cy], [cx, cy - 1], [cx - 1, cy], [cx, cy + 1]];
                vec![r, u, u, l, d, d]
            }
            Some(six) => six.to_vec(),
            None => Vec::new(),
        };
        let want: Vec<&str> = around
            .iter()
            .map(|&[nx, ny]| match cells.terrain(nx, ny) {
                Some(n) => match (rank(n), rank(own)) {
                    (Some(a), Some(b)) if a < b => n,
                    _ => own,
                },
                None => own,
            })
            .collect();
        let candidates: Vec<u64> = tiles
            .iter()
            .filter(|t| {
                t.terrain == own && t.labels.as_deref().unwrap_or_default() == want.as_slice()
            })
            .map(|t| t.tile)
            .collect();
        if candidates.is_empty() {
            return Err(unresolved(cells_at, cx, cy, own, &want, "edges"));
        }
        picked.push(candidates[pick(seed, cx, cy, candidates.len())]);
    }
    Ok(picked)
}

struct Square<'a> {
    rules: &'a str,
    offsets: &'static [[i64; 2]],
    names: Vec<&'a str>,
    ids: HashMap<&'a str, u16>,
    rank: Vec<Option<usize>>,
    choices: HashMap<(u16, [u16; 8]), Vec<u64>>,
    listed: Vec<(u16, u64)>,
    plant: Plant,
}

impl<'a> Square<'a> {
    fn new(
        path: &str,
        rules: &'a str,
        precedence: &[&'a str],
        tiles: &[Tile<'a>],
        plant: Plant,
    ) -> Result<Square<'a>, Refusal> {
        let offsets = square_neighbors(rules).unwrap_or(&CORNERS_AND_SIDES);
        let mut square = Square {
            rules,
            offsets,
            names: Vec::new(),
            ids: HashMap::new(),
            rank: Vec::new(),
            choices: HashMap::new(),
            listed: Vec::new(),
            plant,
        };
        for (r, &name) in precedence.iter().enumerate() {
            let id = square.id(name);
            if square.rank[id as usize].is_none() {
                square.rank[id as usize] = Some(r);
            }
        }
        let n = offsets.len();
        for (i, t) in tiles.iter().enumerate() {
            let at = format!("{path}/tiles/{i}/labels");
            let own = square.id(t.terrain);
            let mut labels = [own; 8];
            if let Some(listed) = &t.labels {
                if listed.len() != n {
                    return Err(Refusal {
                        code: "bad_doc",
                        path: at,
                        actual: Box::new(json!({"tile": t.tile, "count": listed.len()})),
                        message: format!(
                            "tile {} lists {} labels, and {rules} takes {n}",
                            t.tile,
                            listed.len()
                        ),
                    });
                }
                let read: Vec<usize> = match plant {
                    Plant::LabelsCounterclockwise => read_counterclockwise(rules).to_vec(),
                    _ => (0..n).collect(),
                };
                for (k, &from) in read.iter().enumerate() {
                    labels[k] = square.id(listed[from]);
                }
                if plant != Plant::KeepsUnreachableTile {
                    if let Some(k) = square.never_wanted(own, &labels[..n]) {
                        let other = square.names[labels[k] as usize];
                        return Err(Refusal {
                            code: "bad_doc",
                            path: at,
                            actual: Box::new(json!({"tile": t.tile, "terrain": other, "label": k})),
                            message: format!(
                                "no cell could take tile {}: its label {k} is {other}, which \
                                 a {} cell never wants there under precedence [{}]",
                                t.tile,
                                t.terrain,
                                precedence.join(", ")
                            ),
                        });
                    }
                }
            }
            square
                .choices
                .entry((own, labels))
                .or_default()
                .push(t.tile);
            square.listed.push((own, t.tile));
        }
        Ok(square)
    }

    fn id(&mut self, name: &'a str) -> u16 {
        if let Some(&id) = self.ids.get(name) {
            return id;
        }
        let id = self.names.len() as u16;
        self.names.push(name);
        self.ids.insert(name, id);
        self.rank.push(None);
        id
    }

    fn before(&self, n: u16, own: u16) -> bool {
        self.plant == Plant::NoPrecedence
            || matches!(
                (self.rank[n as usize], self.rank[own as usize]),
                (Some(a), Some(b)) if a < b
            )
    }

    fn corners_read_sides(&self) -> bool {
        self.rules == "corners_and_sides" && self.plant != Plant::EveryCorner
    }

    fn never_wanted(&self, own: u16, labels: &[u16]) -> Option<usize> {
        let other = |k: usize| labels[k] != own;
        (0..labels.len()).find(|&k| {
            other(k)
                && (!self.before(labels[k], own)
                    || (self.corners_read_sides()
                        && k % 2 == 1
                        && (other(k - 1) || other((k + 1) % 8))))
        })
    }

    fn tiles(&self, cells: &Cells, seed: &str, cells_at: &str) -> Result<Vec<u64>, Refusal> {
        let terrain: Vec<u16> = cells
            .list
            .iter()
            .map(|(_, name)| self.ids.get(*name).copied().unwrap_or(u16::MAX))
            .collect();
        let n = self.offsets.len();
        let mut picked = Vec::with_capacity(cells.list.len());
        for (i, &((cx, cy), name)) in cells.list.iter().enumerate() {
            let own = terrain[i];
            let mut want = [own; 8];
            for (k, [dx, dy]) in self.offsets.iter().enumerate() {
                if let Some(j) = cells.at(cx + dx, cy + dy) {
                    let t = terrain[j];
                    if t != own && t != u16::MAX && own != u16::MAX && self.before(t, own) {
                        want[k] = t;
                    }
                }
            }
            if self.corners_read_sides() {
                for k in [1, 3, 5, 7] {
                    if want[k - 1] != own || want[(k + 1) % 8] != own {
                        want[k] = own;
                    }
                }
            }
            let any;
            let candidates = match self.choices.get(&(own, want)) {
                Some(c) => c.as_slice(),
                None if self.plant == Plant::AnyTile => {
                    any = self
                        .listed
                        .iter()
                        .filter(|(t, _)| *t == own)
                        .map(|&(_, tile)| tile)
                        .collect::<Vec<u64>>();
                    any.as_slice()
                }
                None => &[],
            };
            if candidates.is_empty() {
                let labels: Vec<&str> = want[..n]
                    .iter()
                    .map(|&t| self.names.get(t as usize).copied().unwrap_or(name))
                    .collect();
                return Err(unresolved(cells_at, cx, cy, name, &labels, "labels"));
            }
            picked.push(candidates[pick(seed, cx, cy, candidates.len())]);
        }
        Ok(picked)
    }
}

pub fn expand_all(doc: &Map<String, Value>, plant: Plant) -> (Vec<Value>, Vec<Issue>, Value) {
    let (mut expansions, mut issues, mut expand_ms) = (Vec::new(), Vec::new(), Map::new());
    let items = doc.get("items").and_then(Value::as_object);
    for (id, item) in items.into_iter().flatten() {
        if item.get("kind").and_then(Value::as_str) != Some(KIND) {
            continue;
        }
        let start = Instant::now();
        let expanded = expand(id, item, plant);
        expand_ms.insert(id.clone(), json!(start.elapsed().as_secs_f64() * 1000.0));
        match expanded {
            Ok((name, set)) => expansions.push(json!({"instance": id, "derived": {name: set}})),
            Err(r) => issues.push(Issue::error(r.code, id, r.path, *r.actual, &r.message)),
        }
    }
    (expansions, issues, Value::Object(expand_ms))
}

/// The set [`expand`] gives, as a frame draws it (#1653): its columns as f64 data.
pub fn drawn(id: &str, item: &Value) -> Result<(String, Value), Refused> {
    let (name, mut set) = expand(id, item, Plant::None).map_err(Refused::from)?;
    if let Some(Value::Object(columns)) = set.pointer_mut("/params/columns") {
        for column in columns.values_mut() {
            let values: Vec<f64> = column
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_f64)
                .collect();
            let bytes: Vec<u8> = values.iter().flat_map(|v| v.to_le_bytes()).collect();
            *column = json!({"dtype": "f64", "len": values.len(), "data": deep_canvas::base64::encode(&bytes)});
        }
    }
    Ok((name, set))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn floor(cells: &[[i64; 2]]) -> Value {
        let cells: Vec<Value> = cells.iter().map(|[x, y]| json!([x, y, "grass"])).collect();
        json!({"kind": KIND, "params": {
            "grid": {"shape": "hex", "cell": [32, 28]}, "rules": "edges_6", "seed": 7,
            "tiles": (0..4).map(|t| json!({"tile": t, "terrain": "grass", "edges": vec!["grass"; 6]})).collect::<Vec<_>>(),
            "cells": cells,
        }})
    }

    #[test]
    fn a_cell_keeps_its_tile_when_another_is_added() {
        let tile_of = |v: &Value, x: i64, y: i64| {
            let c = &v["params"]["columns"];
            let i = (0..c["cx"].as_array().unwrap().len())
                .find(|i| c["cx"][i] == x && c["cy"][i] == y)
                .unwrap();
            c["tile"][i].clone()
        };
        let (_, before) = expand("floor", &floor(&[[0, 0], [1, 0], [0, 1]]), Plant::None).unwrap();
        let (_, after) = expand(
            "floor",
            &floor(&[[5, 5], [0, 0], [1, 0], [0, 1]]),
            Plant::None,
        )
        .unwrap();
        for [x, y] in [[0, 0], [1, 0], [0, 1]] {
            assert_eq!(tile_of(&before, x, y), tile_of(&after, x, y));
        }
    }
}
