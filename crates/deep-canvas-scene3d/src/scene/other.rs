use super::*;
use deep_canvas_motion::shots;

const NAMED_AT: [&str; 3] = ["/emit/anchor", "/anchor", "/arc/to"];

impl Other {
    pub(super) fn placed(items: &Items<'_>, id: &str, kind: &str, params: &Value) -> Self {
        Other {
            id: id.to_string(),
            kind: kind.to_string(),
            params: params.clone(),
            pos: origin(&world(items, id)),
        }
    }

    fn anchors(&self) -> impl Iterator<Item = &str> {
        NAMED_AT
            .into_iter()
            .filter_map(move |at| self.params.pointer(at)?.as_str()?.split('#').next())
    }
}

pub(super) fn anchors(
    items: &Items<'_>,
    others: &[Other],
    size: [u32; 2],
) -> BTreeMap<String, Vec3> {
    others
        .iter()
        .flat_map(Other::anchors)
        .filter_map(|id| Some((id.to_string(), stands(items, id, size)?)))
        .collect()
}

fn stands(items: &Items<'_>, id: &str, size: [u32; 2]) -> Option<Vec3> {
    let item = items.get(id)?;
    if item["kind"] != "camera@1" {
        return Some(origin(&world(items, id)));
    }
    let params = item["params"].as_object()?;
    let seen = camera(params, size.map(f64::from), (&[], &[]), id).ok()?;
    Some(seen.eye)
}

pub(super) fn size(doc: &Map<String, Value>) -> Option<[u32; 2]> {
    let [w, h] = doc.get("size")?.as_array()?.as_slice() else {
        return None;
    };
    let side = |v| Some(num(Some(v)).filter(|x| *x >= 1.0)?.round() as u32);
    Some([side(w)?, side(h)?])
}

pub(crate) fn origin_at(doc: &Value, program: &Program, id: &str, t: i64) -> Vec3 {
    if let Some(eye) = shown_from(doc, program, id, t) {
        return eye;
    }
    let size = doc.as_object().and_then(size).unwrap_or([1, 1]);
    items_at(doc, program, t, |items| stands(items, id, size)).unwrap_or_default()
}

fn shown_from(doc: &Value, program: &Program, id: &str, t: i64) -> Option<Vec3> {
    if program.shots.is_none() || doc["items"][id]["kind"] != "camera@1" {
        return None;
    }
    let mut state = program.state();
    program.evaluate(t, eval::Validity::Full, &mut state);
    let (shown, pose) = shots::shown_at(doc, t, program, &state)?;
    (shown == id && !pose.flat).then_some(pose.position)
}
