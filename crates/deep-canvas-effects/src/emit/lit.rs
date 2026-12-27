use serde_json::Value;

use crate::graph::{Sc, Ty};

pub(super) fn lit(v: &Value, t: &Ty) -> String {
    let num = |x: &Value, sc: Sc| -> String {
        match sc {
            Sc::F32 => {
                let f = x.as_f64().unwrap_or(0.0) as f32;
                let s = format!("{f:?}");
                if s.contains('e') && !s.contains('.') {
                    s.replacen('e', ".0e", 1)
                } else {
                    s
                }
            }
            Sc::U32 => format!("{}u", x.as_u64().unwrap_or(0) as u32),
            Sc::I32 => format!("{}i", x.as_i64().unwrap_or(0) as i32),
            Sc::Bool => format!("{}", x.as_bool().unwrap_or(false)),
        }
    };
    match (t, v) {
        (Ty::V(sc, 1), v) => num(v, *sc),
        (Ty::V(sc, n), Value::Array(a)) => format!(
            "vec{n}<{}>({})",
            sc.wgsl(),
            a.iter().map(|x| num(x, *sc)).collect::<Vec<_>>().join(", ")
        ),
        (Ty::V(sc, n), v) => format!("vec{n}<{}>({})", sc.wgsl(), num(v, *sc)),
        (Ty::Int, v) => num(v, Sc::I32),
        (Ty::Arr(sc, l, _), Value::Array(a)) => {
            let elem = Ty::V(*sc, *l);
            format!(
                "{}({})",
                t.wgsl(),
                a.iter()
                    .map(|x| lit(x, &elem))
                    .collect::<Vec<_>>()
                    .join(", ")
            )
        }
        (Ty::Mat(n), Value::Array(a)) => format!(
            "mat{n}x{n}<f32>({})",
            a.iter()
                .map(|x| num(x, Sc::F32))
                .collect::<Vec<_>>()
                .join(", ")
        ),
        _ => "0".into(),
    }
}
