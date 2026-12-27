use super::*;

pub(crate) fn laid_out<'a>(
    doc: &Map<String, Value>,
    items: &'a Map<String, Value>,
) -> Result<Cow<'a, Map<String, Value>>, Refused> {
    laid_out_by(doc, items, None)
}

pub(crate) fn followed(item: &Value) -> Option<&str> {
    let trail = item.pointer("/params/trail/of").and_then(Value::as_str);
    let follows = item["kind"] == "path@1" && !crate::relations::holds_relation(item);
    trail.filter(|_| follows)?.split('#').next()
}

pub(super) fn laid_out_by<'a>(
    doc: &Map<String, Value>,
    items: &'a Map<String, Value>,
    layout: Option<(&mut Kept, &Dirty)>,
) -> Result<Cow<'a, Map<String, Value>>, Refused> {
    let lays_out = |id: &str| {
        items.get(id).is_some_and(|i| {
            i.get("kind").and_then(Value::as_str) == Some("frame@1")
                && i.get("params")
                    .and_then(|p| p.get("layout"))
                    .is_some_and(|l| l.as_str() != Some("none"))
        })
    };
    if !items.keys().any(|id| lays_out(id)) {
        return Ok(Cow::Borrowed(items));
    }
    let bound = doc.get("bound_values");
    let refused = |r: crate::layout::Refusal| Refused::new(r.code, format!("items/{}", r.item));
    let fresh;
    let boxes = match layout {
        Some((kept, dirty)) => LAYOUT_SHAPER
            .with(|s| kept.solve(items, bound, dirty, &mut s.borrow_mut()))
            .map_err(refused)?,
        None => {
            fresh = LAYOUT_SHAPER
                .with(|s| crate::layout::solve_items(items, bound, &mut s.borrow_mut()))
                .map_err(refused)?;
            &fresh
        }
    };
    let mut out = items.clone();
    let mut moved: BTreeMap<String, [f64; 2]> = BTreeMap::new();
    for (id, &[x, y, w, h]) in boxes {
        let parent = parent_of(items, id);
        let Some(item) = out.get_mut(id).and_then(Value::as_object_mut) else {
            continue;
        };
        if !lays_out(id) && !parent.is_some_and(lays_out) {
            continue;
        }
        let at = item.entry("at").or_insert_with(|| json!({}));
        let pos = at.get("pos");
        let was = [0, 1].map(|i| num(pos.and_then(|p| p.get(i))).unwrap_or(0.0));
        let z = num(pos.and_then(|p| p.get(2))).unwrap_or(0.0);
        at["pos"] = json!([x, y, z]);
        moved.insert(id.clone(), [x - was[0], y - was[1]]);
        if item.get("kind").and_then(Value::as_str) != Some("text@1") {
            let params = item.entry("params").or_insert_with(|| json!({}));
            params["box"] = json!([0.0, 0.0, w, h]);
        }
    }
    for (id, item) in out.iter_mut() {
        if moved.contains_key(id) {
            continue;
        }
        let mut up = followed(item).or_else(|| parent_of(items, id));
        let by = loop {
            match up {
                None => break None,
                Some(p) if moved.contains_key(p) => break moved.get(p).copied(),
                Some(p) => up = parent_of(items, p),
            }
        };
        let (Some([dx, dy]), Some(item)) = (by, item.as_object_mut()) else {
            continue;
        };
        let at = item.entry("at").or_insert_with(|| json!({}));
        let pos = at.get("pos");
        let p = [0, 1, 2].map(|i| num(pos.and_then(|p| p.get(i))).unwrap_or(0.0));
        at["pos"] = json!([p[0] + dx, p[1] + dy, p[2]]);
    }
    Ok(Cow::Owned(out))
}
