use naga::TypeInner;
use serde_json::Value;

use super::text;

fn literal(v: &Value, t: &TypeInner) -> Option<String> {
    let num = |x: &Value| x.as_f64().map(|f| format!("{:?}", f as f32));
    match t {
        TypeInner::Scalar(s) => match s.kind {
            naga::ScalarKind::Float => num(v).map(|n| format!("f32({n})")),
            naga::ScalarKind::Uint => v.as_u64().map(|n| format!("{n}u")),
            naga::ScalarKind::Sint => v.as_i64().map(|n| format!("i32({n})")),
            naga::ScalarKind::Bool => v.as_bool().map(|b| b.to_string()),
            _ => None,
        },
        TypeInner::Vector { size, .. } => {
            let parts: Option<Vec<String>> = v.as_array()?.iter().map(num).collect();
            let parts = parts?;
            (parts.len() == *size as usize)
                .then(|| format!("vec{}<f32>({})", *size as u8, parts.join(", ")))
        }
        _ => None,
    }
}

pub fn module(op: &Value, src: &str, size: [u32; 2], t: f32) -> Result<String, String> {
    let body = format!(
        "{}{}",
        text::reserved(src),
        super::prelude(op, src, super::Dialect::Wgsl)
    );
    let m = naga::front::wgsl::parse_str(&body).map_err(|e| e.emit_to_string(&body))?;
    let members = m
        .types
        .iter()
        .find_map(|(_, ty)| match (&ty.name, &ty.inner) {
            (Some(n), TypeInner::Struct { members, .. }) if n == "In" => Some(members.clone()),
            _ => None,
        })
        .unwrap_or_default();
    let mut fill = String::new();
    for mb in &members {
        let name = mb.name.clone().unwrap_or_default();
        let ty = &m.types[mb.ty].inner;
        let input = &op["inputs"][&name];
        let value = match name.as_str() {
            "screen_uv" | "uv0" => {
                Some(format!("pos.xy / vec2<f32>({}.0, {}.0)", size[0], size[1]))
            }
            "pixel" if matches!(ty, TypeInner::Vector { scalar, .. } if scalar.kind == naga::ScalarKind::Uint) => {
                Some("vec2<u32>(pos.xy)".to_string())
            }
            "pixel" => Some("floor(pos.xy)".to_string()),
            "unused" | "seed" | "element" => Some("0u".to_string()),
            _ if input["from"]["time"] == "t" || input["from"] == "t" => {
                Some(format!("f32({t:?})"))
            }
            _ if input["from"] == "screen_size" || input["from"]["view"] == "screen_size" => {
                Some(format!("vec2<f32>({}.0, {}.0)", size[0], size[1]))
            }
            _ => input.get("default").and_then(|d| literal(d, ty)),
        };
        match value {
            Some(v) => fill.push_str(&format!("  i.{name} = {v};\n")),
            None => return Err(format!("the as-written harness has no value for In.{name}")),
        }
    }
    Ok(format!(
        "{body}\n@vertex\nfn vs_as_written(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4<f32> {{\n  let p = vec2<f32>(f32((vi << 1u) & 2u), f32(vi & 2u));\n  return vec4<f32>(p * 2.0 - 1.0, 0.0, 1.0);\n}}\n@fragment\nfn fs_as_written(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {{\n  var i: In;\n{fill}  return p_ss(i).color;\n}}\n"
    ))
}
