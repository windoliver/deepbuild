use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};

use crate::bake;
use crate::piece::{refusal, Item};
use crate::world::Record;

const FIELDS: [&str; 6] = ["grid", "rules", "precedence", "seed", "terrains", "tiles"];
const MOST_TERRAINS: usize = 255;
const HEADER_WORDS: usize = 10;

#[derive(Debug)]
pub struct Table {
    pub recipe: Map<String, Value>,
    pub cols: usize,
    pub rows: usize,
    pub terrains: Vec<String>,
    pub bytes: Vec<u8>,
}

fn rule_of(shape: &str, rules: &str) -> Option<(u32, usize)> {
    match (shape, rules) {
        ("square", "sides") => Some((0, 4)),
        ("square", "corners") => Some((1, 4)),
        ("square", "corners_and_sides") => Some((2, 8)),
        ("hex", "edges_6") => Some((3, 6)),
        _ => None,
    }
}

pub fn word(seed: &Value, cx: usize, cy: usize) -> u64 {
    let digest = Sha256::digest(format!("{}:{cx},{cy}", seed).as_bytes());
    u64::from_le_bytes(digest[..8].try_into().expect("8 bytes"))
}

pub fn build(v: &Value) -> Result<Table, Vec<Value>> {
    let no = |what: String| vec![refusal("tiles", what, json!({"field": "tiles"}))];
    let decl = v
        .as_object()
        .ok_or_else(|| no("tiles is {grid, rules, precedence?, seed, terrains, tiles}".into()))?;
    if let Some(k) = decl.keys().find(|k| !FIELDS.contains(&k.as_str())) {
        return Err(no(format!("tiles has no field {k}")));
    }
    let grid = decl
        .get("grid")
        .and_then(Value::as_object)
        .ok_or_else(|| no("tiles.grid is {shape, size: [cols, rows], hex?}".into()))?;
    let shape = grid
        .get("shape")
        .and_then(Value::as_str)
        .unwrap_or("square");
    let size: Vec<usize> = grid
        .get("size")
        .and_then(Value::as_array)
        .map(|s| {
            s.iter()
                .filter_map(Value::as_u64)
                .map(|n| n as usize)
                .collect()
        })
        .unwrap_or_default();
    let [cols, rows] = size[..] else {
        return Err(no(
            "tiles.grid.size is [cols, rows], two whole numbers".into()
        ));
    };
    if cols == 0 || rows == 0 || cols.checked_mul(rows).is_none_or(|n| n > i32::MAX as usize) {
        return Err(no(format!(
            "tiles.grid.size [{cols}, {rows}] holds no cell, or more than an i32 counts"
        )));
    }
    let hex = grid.get("hex");
    let word_of = |name: &str, words: [&str; 2]| match hex.and_then(|h| h.get(name)) {
        None | Some(Value::Null) => Ok(false),
        Some(Value::String(w)) if w == words[0] => Ok(false),
        Some(Value::String(w)) if w == words[1] => Ok(true),
        Some(_) => Err(no(format!(
            "tiles.grid.hex.{name} is {} or {}",
            words[0], words[1]
        ))),
    };
    let flat = word_of("orient", ["pointy", "flat"])?;
    let odd = !word_of("offset", ["odd", "even"])?;
    let rules = decl
        .get("rules")
        .and_then(Value::as_str)
        .unwrap_or(match shape {
            "hex" => "edges_6",
            _ => "corners_and_sides",
        });
    let (rule, labels) = rule_of(shape, rules).ok_or_else(|| {
        no(format!("a {shape} grid doesn't take the rules {rules}: a square grid takes sides, corners or corners_and_sides, a hex grid edges_6"))
    })?;
    let seed = decl
        .get("seed")
        .filter(|s| !s.is_null())
        .ok_or_else(|| no("tiles.seed draws among equal tiles".into()))?;
    let terrains: Vec<String> = decl
        .get("terrains")
        .and_then(Value::as_array)
        .map(|t| {
            t.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let unique = terrains
        .iter()
        .enumerate()
        .all(|(i, t)| !terrains[..i].contains(t));
    if terrains.is_empty() || terrains.len() > MOST_TERRAINS || !unique {
        return Err(no(format!(
            "tiles.terrains names 1 to {MOST_TERRAINS} terrains, each once"
        )));
    }
    let precedence: Vec<&str> = match decl.get("precedence") {
        None => Vec::new(),
        Some(Value::Array(l)) if l.iter().all(Value::is_string) => {
            l.iter().filter_map(Value::as_str).collect()
        }
        Some(_) => return Err(no("tiles.precedence is a list of terrains".into())),
    };
    let index = |name: &str| terrains.iter().position(|t| t == name);
    let mut tiles = Vec::new();
    for (i, t) in decl
        .get("tiles")
        .and_then(Value::as_array)
        .filter(|l| !l.is_empty())
        .ok_or_else(|| {
            no("tiles.tiles lists the tiles, each {tile, terrain, labels | edges}".into())
        })?
        .iter()
        .enumerate()
    {
        let tile = t
            .get("tile")
            .and_then(Value::as_u64)
            .filter(|n| *n <= i32::MAX as u64)
            .ok_or_else(|| {
                no(format!(
                    "tiles.tiles[{i}].tile is an atlas cell, a whole number an i32 holds"
                ))
            })?;
        let terrain = t.get("terrain").and_then(Value::as_str).and_then(index);
        let named: Option<Vec<usize>> = match t.get("edges").or_else(|| t.get("labels")) {
            None if shape != "hex" => terrain.map(|own| vec![own; labels]),
            listed => listed
                .and_then(Value::as_array)
                .filter(|l| l.len() == labels)
                .and_then(|l| l.iter().map(|x| x.as_str().and_then(index)).collect()),
        };
        tiles.push((tile as u32, terrain, named));
    }
    let n_terrains = terrains.len();
    let mut entries: Vec<Vec<(u64, u32)>> = vec![Vec::new(); n_terrains];
    for (tile, terrain, named) in &tiles {
        let (Some(t), Some(l)) = (terrain, named) else {
            continue;
        };
        let key = l
            .iter()
            .enumerate()
            .fold(0u64, |k, (j, x)| k | ((*x as u64) << (8 * j)));
        entries[*t].push((key, *tile));
    }
    for e in &mut entries {
        e.sort_by_key(|(key, _)| *key);
    }
    let words = |n: usize| (4 * n) as u32;
    let off_rank = words(HEADER_WORDS);
    let off_index = off_rank + words(n_terrains);
    let off_entries = off_index + words(2 * n_terrains);
    let n_entries: usize = entries.iter().map(Vec::len).sum();
    let off_words = off_entries + words(3 * n_entries);
    let mut out: Vec<u32> = vec![
        cols as u32,
        rows as u32,
        rule,
        u32::from(flat) | (u32::from(odd) << 1),
        n_terrains as u32,
        off_rank,
        off_index,
        off_entries,
        off_words,
        labels as u32,
    ];
    out.extend(terrains.iter().map(|t| {
        precedence
            .iter()
            .position(|p| p == t)
            .map_or(u32::MAX, |r| r as u32)
    }));
    let mut at = 0u32;
    for e in &entries {
        out.extend([at, at + e.len() as u32]);
        at += e.len() as u32;
    }
    for e in &entries {
        for (key, tile) in e {
            out.extend([*key as u32, (*key >> 32) as u32, *tile]);
        }
    }
    for i in 0..cols * rows {
        let w = word(seed, i % cols, i / cols);
        out.extend([w as u32, (w >> 32) as u32]);
    }
    let mut recipe = decl.clone();
    recipe.remove("terrains");
    recipe.insert("rules".into(), json!(rules));
    let mut g = grid.clone();
    g.insert("cell".into(), json!([1, 1]));
    recipe.insert("grid".into(), Value::Object(g));
    Ok(Table {
        recipe,
        cols,
        rows,
        terrains,
        bytes: out.iter().flat_map(|w| w.to_le_bytes()).collect(),
    })
}

fn i32s(b: &[u8], offset: usize, n: usize) -> Vec<i64> {
    b[offset..offset + 4 * n]
        .as_chunks::<4>()
        .0
        .iter()
        .map(|c| i64::from(i32::from_le_bytes(*c)))
        .collect()
}

fn expanded(t: &Table, terrain: &[i64]) -> Result<Vec<(i64, i64)>, (usize, String)> {
    let mut cells = Vec::with_capacity(terrain.len());
    for (i, v) in terrain.iter().enumerate() {
        let Some(name) = usize::try_from(*v).ok().and_then(|v| t.terrains.get(v)) else {
            return Err((
                i,
                format!("its terrain value {v} names none of tiles.terrains"),
            ));
        };
        cells.push(json!([i % t.cols, i / t.cols, name]));
    }
    let mut params = t.recipe.clone();
    params.insert("cells".into(), Value::Array(cells));
    let item = json!({"params": params});
    let (_, set) =
        deep_canvas_marks::terrain::expand("tiles", &item, deep_canvas_marks::terrain::Plant::None)
            .map_err(|r| {
                let cell = r
                    .actual
                    .pointer("/cell")
                    .and_then(Value::as_array)
                    .and_then(|c| {
                        Some(c.first()?.as_u64()? as usize + t.cols * c.get(1)?.as_u64()? as usize)
                    });
                (cell.unwrap_or(0), r.message)
            })?;
    let columns = &set["params"]["columns"];
    let column = |name: &str| columns[name].as_array().cloned().unwrap_or_default();
    let (xs, ys, tiles, flips) = (column("cx"), column("cy"), column("tile"), column("flip"));
    let mut out = vec![(-1, 0); terrain.len()];
    for (j, tile) in tiles.iter().enumerate() {
        let (Some(x), Some(y)) = (xs[j].as_u64(), ys[j].as_u64()) else {
            continue;
        };
        let flip = flips.get(j).and_then(Value::as_i64).unwrap_or(0);
        out[y as usize * t.cols + x as usize] = (tile.as_i64().unwrap_or(-1), flip);
    }
    Ok(out)
}

pub fn agree(item: &Item, t: &Table, rec: &Record, steps: i64) -> Result<Value, String> {
    let n = t.cols * t.rows;
    let region = |name: &str| {
        item.write(name)
            .filter(|e| e.ty == "i32" && e.size as usize >= 4 * n)
            .map(|e| e.offset as usize)
    };
    let (Some(terrain), Some(tile), Some(flip)) =
        (region("terrain"), region("tile"), region("flip"))
    else {
        return Err(format!(
            "an item with tiles writes terrain, tile and flip, each i32 × {n}"
        ));
    };
    let every = item.every.max(1);
    let checkpoints: Vec<i64> = (1..=steps / every).map(|j| j * every).collect();
    if checkpoints.is_empty() {
        return Ok(json!({"verdict": "BLOCKED", "checkpoints": [], "fails": [],
            "why": format!("tiles.agree reads each checkpoint after step 0; a run of {steps} steps at checkpoint.every {every} takes none")}));
    }
    let mut player = bake::Player::new(rec, item);
    let mut fails = Vec::new();
    for &c in &checkpoints {
        let Some(b) = player.at(c - 1) else {
            return Ok(
                json!({"verdict": "BLOCKED", "checkpoints": checkpoints, "fails": fails,
                "why": format!("the run left no arrays at step {}, so checkpoint {c} can't be read", c - 1)}),
            );
        };
        let (ts, tl, fl) = (i32s(b, terrain, n), i32s(b, tile, n), i32s(b, flip, n));
        let at = |i: usize| json!([i % t.cols, i / t.cols]);
        let library = |i: usize| json!({"tile": tl[i], "flip": fl[i]});
        match expanded(t, &ts) {
            Ok(want) => {
                let differs: Vec<usize> = (0..n).filter(|i| (tl[*i], fl[*i]) != want[*i]).collect();
                if let Some(&i) = differs.first() {
                    fails.push(json!({"checkpoint": c, "step": c - 1, "cell": at(i), "count": differs.len(),
                        "library": library(i), "recipe": {"tile": want[i].0, "flip": want[i].1}}));
                }
            }
            Err((i, why)) => fails.push(json!({"checkpoint": c, "step": c - 1, "cell": at(i), "count": 1,
                "library": library(i), "recipe": null, "why": format!("the recipe refuses cell ({}, {}): {why}", i % t.cols, i / t.cols)})),
        }
    }
    Ok(
        json!({"verdict": if fails.is_empty() { "PASS" } else { "FAIL" }, "checkpoints": checkpoints, "fails": fails}),
    )
}
