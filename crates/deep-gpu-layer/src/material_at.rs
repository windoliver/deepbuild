use deep_canvas_effects::interp::Point;
use deep_canvas_effects::surface::{self, Tile};
use serde_json::{json, Value};

fn nums<const N: usize>(v: &Value, fallback: [f64; N]) -> Result<[f64; N], String> {
    match v {
        Value::Null => Ok(fallback),
        Value::Array(a) if a.len() == N && a.iter().all(Value::is_number) => {
            Ok(std::array::from_fn(|i| a[i].as_f64().unwrap_or(0.0)))
        }
        _ => Err(format!("{v} isn't {N} numbers")),
    }
}

fn point(v: &Value) -> Result<(Point, [f64; 3]), String> {
    let normal = nums(&v["normal"], [0.0, 0.0, 1.0])?;
    Ok((
        Point {
            position: nums(&v["position"], [0.0; 3])?,
            normal,
            uv0: nums(&v["uv0"], [0.0; 2])?,
            tangent: nums(&v["tangent"], [1.0, 0.0, 0.0, 1.0])?,
        },
        nums(&v["face"], normal)?,
    ))
}

fn answer(call: &Value) -> Result<Value, String> {
    let material = call["material"]
        .as_str()
        .ok_or("material names no material@1 item")?;
    let points = call["points"]
        .as_array()
        .ok_or("points is no list")?
        .iter()
        .map(point)
        .collect::<Result<Vec<_>, _>>()?;
    let tile = Tile {
        size: match &call["period"] {
            Value::Null => None,
            p => Some(nums(p, [0.0; 2])?),
        },
        clamps: false,
    };
    let t = call["t"].as_f64().unwrap_or(0.0);
    let found = surface::material_at(&call["document"], material, t, tile, &points)?;
    Ok(json!({
        "surfaces": found.iter().map(|s| json!({
            "base_color": s.base_color,
            "alpha": s.alpha,
            "metallic": s.metallic,
            "roughness": s.roughness,
            "normal": s.normal,
            "emission": s.emission,
        })).collect::<Vec<_>>()
    }))
}

pub fn call(call: &Value) -> Value {
    answer(call).unwrap_or_else(|why| json!({ "refused": why }))
}
