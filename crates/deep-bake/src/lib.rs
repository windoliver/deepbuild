use deep_canvas_effects::interp::Point;
use deep_canvas_effects::surface::{self, Tile};
use serde_json::Value;

const IN: usize = 15;
pub const OUT: usize = 14;

pub fn evaluate(call: &Value) -> Result<Vec<f64>, String> {
    let material = call["material"]
        .as_str()
        .ok_or("material names no material@1 item")?;
    let flat: Vec<f64> = call["points"]
        .as_array()
        .ok_or("points is no list")?
        .iter()
        .map(|v| {
            v.as_f64()
                .ok_or("a point holds a value that isn't a number")
        })
        .collect::<Result<_, _>>()?;
    if !flat.len().is_multiple_of(IN) {
        return Err(format!("points holds {IN} numbers a point"));
    }
    let points: Vec<(Point, [f64; 3])> = flat
        .chunks(IN)
        .map(|c| {
            (
                Point {
                    position: [c[0], c[1], c[2]],
                    normal: [c[3], c[4], c[5]],
                    uv0: [c[6], c[7]],
                    tangent: [c[8], c[9], c[10], c[11]],
                },
                [c[12], c[13], c[14]],
            )
        })
        .collect();
    let size = match &call["period"] {
        Value::Array(p) if p.len() == 2 => {
            Some([p[0].as_f64().unwrap_or(0.0), p[1].as_f64().unwrap_or(0.0)])
        }
        _ => None,
    };
    let tile = Tile {
        size,
        clamps: call["clamps"].as_bool().unwrap_or(false),
    };
    let t = call["t"].as_f64().unwrap_or(0.0);
    let found = surface::material_at(&call["document"], material, t, tile, &points)?;
    Ok(found
        .iter()
        .flat_map(|s| {
            [
                s.base_color[0],
                s.base_color[1],
                s.base_color[2],
                s.alpha,
                s.metallic,
                s.roughness,
                s.normal[0],
                s.normal[1],
                s.normal[2],
                s.emission[0],
                s.emission[1],
                s.emission[2],
                0.0,
                0.0,
            ]
        })
        .collect())
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    #[no_mangle]
    pub extern "C" fn deep_bake_alloc(len: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(len);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_bake_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }

    fn give(mut out: Vec<u8>) -> u64 {
        out.shrink_to_fit();
        let mut b = out.into_boxed_slice();
        let (p, n) = (b.as_mut_ptr(), b.len());
        std::mem::forget(b);
        ((p as u64) << 32) | n as u64
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_bake_evaluate(ptr: *mut u8, len: usize) -> u64 {
        let bytes = Vec::from_raw_parts(ptr, len, len);
        let answer = serde_json::from_slice::<serde_json::Value>(&bytes)
            .map_err(|e| format!("the call isn't JSON: {e}"))
            .and_then(|call| crate::evaluate(&call));
        give(match answer {
            Ok(values) => {
                let mut out = vec![0u8];
                out.extend(values.iter().flat_map(|v| v.to_le_bytes()));
                out
            }
            Err(why) => {
                let mut out = vec![1u8];
                out.extend(why.into_bytes());
                out
            }
        })
    }
}
