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
    eye(&item["params"], id, size)
}

fn eye(params: &Value, id: &str, size: [u32; 2]) -> Option<Vec3> {
    let seen = camera(
        params.as_object()?,
        size.map(f64::from),
        (&[], &[], &[]),
        id,
    )
    .ok()?;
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
    let size = doc.as_object().and_then(size).unwrap_or([1, 1]);
    filmed_from(doc, program, id, t, size)
        .or_else(|| items_at(doc, program, t, |items| stands(items, id, size)))
        .unwrap_or_default()
}

fn filmed_from(doc: &Value, program: &Program, id: &str, t: i64, size: [u32; 2]) -> Option<Vec3> {
    let camera = &doc["items"][id];
    if program.shots.is_none() || camera["kind"] != "camera@1" {
        return None;
    }
    let mut state = program.state();
    program.evaluate(t, eval::Validity::Full, &mut state);
    let (shown, pose) = shots::shown_at(doc, (t, false), program, &state)?;
    if shown != id {
        return None;
    }
    let mut film = serde_json::json!({"items": {id: camera}});
    shots::pose_camera(&mut film, id, &pose)?;
    let seen = eval::written_with(film.as_object()?, program, &state, |_| true);
    eye(&seen[id]["params"], id, size)
}
