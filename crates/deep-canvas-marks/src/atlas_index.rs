use deep_canvas::document::Issue;
use serde_json::{json, Map, Value};

use crate::data::{column_of, Column};

pub fn indexed(doc: &mut Map<String, Value>, read: impl Fn(&str) -> Option<Vec<u8>>) -> Vec<Issue> {
    let Some(Value::Object(items)) = doc.get_mut("items") else {
        return Vec::new();
    };
    let mut found = Vec::new();
    for (id, item) in items.iter_mut() {
        if item.get("kind").and_then(Value::as_str) != Some("marks@1") {
            continue;
        }
        let Some(params) = item.get_mut("params").and_then(Value::as_object_mut) else {
            continue;
        };
        match resolved(id, params, &read) {
            Ok(Some(tile)) => {
                if let Some(Value::Object(columns)) = params.get_mut("columns") {
                    columns.insert("tile".into(), tile);
                }
            }
            Ok(None) => {}
            Err(issue) => found.push(*issue),
        }
    }
    found
}

struct Index {
    hash: String,
    names: Map<String, Value>,
    retired: Map<String, Value>,
}

fn index_of(
    id: &str,
    atlas: &Map<String, Value>,
    read: &impl Fn(&str) -> Option<Vec<u8>>,
) -> Result<Option<Index>, Box<Issue>> {
    let Some(named) = atlas.get("index") else {
        return Ok(None);
    };
    let path = format!("items/{id}/params/atlas/index");
    let hash = named.as_str().unwrap_or_default().to_ascii_lowercase();
    let Some(bytes) = deep_canvas::stored::is_name(&hash)
        .then(|| read(&hash))
        .flatten()
    else {
        let what = format!("the atlas index {named} isn't in the store");
        return Err(Box::new(Issue::error(
            "asset_missing",
            id,
            path,
            json!(named),
            &what,
        )));
    };
    let Ok(Value::Object(mut index)) = serde_json::from_slice::<Value>(&bytes) else {
        let what = format!("the atlas index {hash} isn't an atlas.pack index");
        return Err(Box::new(Issue::error(
            "bad_asset",
            id,
            path,
            json!(hash),
            &what,
        )));
    };
    let asset = atlas.get("asset").and_then(Value::as_str).unwrap_or("");
    let packed = index.get("atlas").and_then(Value::as_str).unwrap_or("");
    if !packed.eq_ignore_ascii_case(asset) {
        let what = format!("the index {hash} was packed with the atlas {packed}, not this set's atlas.asset {asset}");
        let actual = json!({"asset": asset, "index": packed});
        return Err(Box::new(Issue::error(
            "atlas.index_mismatch",
            id,
            path,
            actual,
            &what,
        )));
    }
    let retired = match index.remove("retired") {
        Some(Value::Object(r)) => r,
        _ => Map::new(),
    };
    index.retain(|_, v| v.is_u64());
    Ok(Some(Index {
        hash,
        names: index,
        retired,
    }))
}

fn resolved(
    id: &str,
    params: &Map<String, Value>,
    read: &impl Fn(&str) -> Option<Vec<u8>>,
) -> Result<Option<Value>, Box<Issue>> {
    let Some(atlas) = params.get("atlas").and_then(Value::as_object) else {
        return Ok(None);
    };
    let Some(index) = index_of(id, atlas, read)? else {
        return Ok(None);
    };
    let Some(tile) = params.get("columns").and_then(|c| c.get("tile")) else {
        return Ok(None);
    };
    let n = params.get("n").and_then(Value::as_u64).unwrap_or(0) as usize;
    let path = format!("items/{id}/params/columns/tile");
    match column_of(tile, n, &path) {
        Ok(Column::Texts(names)) => {
            let mut bytes = Vec::with_capacity(2 * n);
            for (row, name) in names.iter().enumerate() {
                let Some(k) = index.names.get(name).and_then(Value::as_u64) else {
                    let what = format!(
                        "row {row}'s tile {name} is no name the index {} holds",
                        index.hash
                    );
                    let actual = json!({"row": row, "name": name});
                    return Err(Box::new(Issue::error(
                        "ref_unresolved",
                        id,
                        format!("{path}/{row}"),
                        actual,
                        &what,
                    )));
                };
                bytes.extend((k as u16).to_le_bytes());
            }
            let data = deep_canvas::base64::encode(&bytes);
            Ok(Some(json!({"dtype": "u16", "len": n, "data": data})))
        }
        Ok(Column::Numbers(numbers)) => {
            for (row, tile) in numbers.iter().enumerate() {
                let gone = index
                    .retired
                    .iter()
                    .find(|(_, k)| k.as_f64() == Some(*tile));
                if let Some((name, _)) = gone {
                    let what = format!("row {row}'s tile {tile} is the number {name} held, retired from the index {}", index.hash);
                    let actual = json!({"row": row, "tile": tile, "name": name});
                    return Err(Box::new(Issue::error(
                        "atlas.retired_tile",
                        id,
                        format!("{path}/{row}"),
                        actual,
                        &what,
                    )));
                }
            }
            Ok(None)
        }
        _ => Ok(None),
    }
}
