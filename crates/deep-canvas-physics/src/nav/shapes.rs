use deep_canvas::canon::{hex, sha256_hex};
use serde_json::{json, Value};

fn refused(path: &str, what: String) -> Value {
    json!({"ok": false, "code": "bad_reach", "path": path, "what": what})
}

pub fn level_named(
    asset: &[u8],
    logic: &str,
    piece: Option<&Value>,
    now: &str,
) -> Result<Option<Value>, Value> {
    let version = asset
        .get(4..8)
        .map(|v| u32::from_le_bytes([v[0], v[1], v[2], v[3]]));
    if asset.len() < 44 || &asset[..4] != b"SHPS" || version != Some(1) {
        return Err(refused(
            "level.asset",
            "level.asset is no static.shapes@1 asset's bytes".to_string(),
        ));
    }
    let source = hex(&asset[8..40]);
    if source != now {
        let what = format!("the level asset is stale: its source is {source}, and the world's static shapes hash to {now} now; bake it again");
        return Err(
            json!({"ok": false, "code": "nav.stale", "path": "level.asset", "asset_source": source, "source": now, "what": what}),
        );
    }
    let sha = sha256_hex(asset);
    let item = piece
        .and_then(|p| p.get("items"))
        .and_then(|items| items.get(logic))
        .ok_or_else(|| {
            refused(
                "level.logic",
                format!("level.logic names {logic}, which is no logic item of the call's piece"),
            )
        })?;
    let names: Vec<&str> = item
        .pointer("/params/assets")
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    if names.contains(&sha.as_str()) {
        return Ok(None);
    }
    let what = format!(
        "the logic item {logic} names [{}] among its assets, not the level asset {sha}, so the level its logic collides against isn't the world nav.reach reads",
        names.join(", ")
    );
    Ok(Some(
        json!({"code": "nav.level", "logic": logic, "asset": sha, "names": names, "what": what}),
    ))
}
