use deep_canvas_physics::backend::Backend;
use rapier3d::parry::math::{MatExt, Matrix, Vector};
use serde_json::{json, Map, Value};

use super::Run;

fn bits(x: f32) -> String {
    format!("{:08x}", x.to_bits())
}

pub(super) fn decompose(call: &Value) -> Option<Value> {
    let decomposed = |matrix: &Value| {
        let terms = matrix.as_array()?.iter().map(Value::as_f64);
        let terms: Vec<f32> = terms.map(|t| t.map(|t| t as f32)).collect::<Option<_>>()?;
        let [xx, yy, zz, xy, xz, yz] = terms[..] else {
            return None;
        };
        let columns = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]].map(Vector::from_array);
        let eigen = Matrix::from_cols(columns[0], columns[1], columns[2]).symmetric_eigen();
        Some(json!({"moments": eigen.eigenvalues.to_array().map(bits),
                    "frame": eigen.eigenvectors.to_cols_array().map(bits)}))
    };
    let matrices = call.get("matrices")?.as_array()?.iter();
    let decompositions = matrices.map(decomposed).collect::<Option<Vec<_>>>()?;
    Some(json!({"ok": true, "decompositions": decompositions}))
}

impl Run {
    pub(super) fn start(&self, call: &Value) -> Option<Value> {
        let read = call.get("read")?.as_array()?;
        let built = self
            .subject(call)?
            .and_then(|(world, _)| self.build(&world));
        let state = match built {
            Ok((_, backend)) => backend.read(),
            Err(refused) => return Some(refused),
        };
        let rotation = |id: &Value| {
            let body = state
                .bodies
                .iter()
                .find(|b| Some(b.id.as_str()) == id.as_str())?;
            Some((body.id.clone(), json!(body.rot.map(|x| bits(x as f32)))))
        };
        let rot = read.iter().map(rotation).collect::<Option<Map<_, _>>>()?;
        Some(json!({"ok": true, "rot": rot}))
    }
}
