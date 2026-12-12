use serde_json::{json, Map, Value};

use crate::hub::{Call, EvalTime, Hub};

#[derive(Debug)]
pub struct Projected {
    pub doc: String,
    pub t: EvalTime,
    pub points: Vec<[f64; 3]>,
}

pub(crate) fn call(name: &str, c: &Map<String, Value>) -> Option<Call> {
    match name {
        "projected" => parse(c).map(|p| Call::Projected(Box::new(p))),
        _ => super::parse(c).map(|g| Call::Geometry(Box::new(g))),
    }
}

fn parse(c: &Map<String, Value>) -> Option<Projected> {
    let point = |p: &Value| match p.as_array()?.as_slice() {
        [x, y, z] => Some([x.as_f64()?, y.as_f64()?, z.as_f64()?]),
        _ => None,
    };
    Some(Projected {
        doc: c.get("doc")?.as_str()?.to_string(),
        t: crate::time::eval_time(c.get("t"))?,
        points: c
            .get("points")?
            .as_array()?
            .iter()
            .map(point)
            .collect::<Option<_>>()?,
    })
}

impl Hub<'_> {
    pub(crate) fn geometry_reply(&mut self, call: &Call) -> Value {
        match call {
            Call::Geometry(g) => self.geometry(g),
            Call::Projected(p) => self.projected(p),
            _ => Value::Null,
        }
    }

    fn projected(&mut self, p: &Projected) -> Value {
        let t = match self.resolve_time(&p.doc, &p.t) {
            Ok(t) => t,
            Err(code) => return json!({"code": code}),
        };
        let Some(doc) = self
            .sessions
            .get(&p.doc)
            .and_then(|s| s.document().cloned())
        else {
            return json!({"code": "no_revision"});
        };
        let expanded = self.expanded3d(&doc).unwrap_or(doc);
        let form = crate::geometry::popup::lowered(&expanded, t).unwrap_or(expanded);
        let Some(camera) = form
            .get("camera")
            .and_then(Value::as_str)
            .filter(|c| form.pointer(&format!("/items/{c}")).is_some())
            .map(str::to_string)
        else {
            return json!({"code": "ref_unresolved", "path": "camera"});
        };
        let planted = self.scenario.module_planted.clone();
        let sealed = &self.startup.sealed;
        let scene = match crate::scene3d::scene_at(
            &form,
            t,
            &self.look.light,
            sealed,
            planted.as_deref(),
        ) {
            Ok(scene) => scene,
            Err(u) => return json!({"code": u.code, "path": u.path}),
        };
        let points: Vec<Value> = p
            .points
            .iter()
            .map(|w| {
                scene
                    .camera
                    .project(*w)
                    .map_or(Value::Null, |[x, y, _]| json!([x, y]))
            })
            .collect();
        json!({"camera": camera, "size": scene.camera.size, "points": points})
    }
}
