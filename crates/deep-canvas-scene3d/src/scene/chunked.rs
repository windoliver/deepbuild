use super::*;
use crate::logic_mesh::{self, Bake, Held, Spec, ROLES};

mod ribbon;

pub(super) type At<'a> = (
    &'a Map<String, Value>,
    &'a Program,
    &'a Look3,
    Outlines<'a>,
    i64,
);

pub(super) fn encode8(v: f64) -> u8 {
    (deep_canvas::color::srgb_encode(v.clamp(0.0, 1.0)) * 255.0).round() as u8
}

pub(super) fn draw(
    items: &Items<'_>,
    (map, program, look, outlines, t): At<'_>,
    id: &str,
    item: &Value,
    bounds: &mut Vec<Vec3>,
    layer: &mut Layer3,
) -> Result<(), Refused> {
    if item.get("kind").and_then(Value::as_str) == Some(crate::flow3d::KIND) {
        let at = (map, program, look, outlines, t);
        return ribbon::draw(items, at, id, item, bounds, layer);
    }
    let path = format!("items/{id}/params");
    if logic_mesh::Skin::read(id, item).is_some() {
        return Ok(());
    }
    let Some(spec) = Spec::read(item) else {
        return refused("out_of_range", path);
    };
    let memo = outlines.memo;
    let found = |form: &str| {
        let kept = memo.and_then(|m| m.borrow().logic_bakes.get(form).cloned());
        kept.or_else(|| Bake::read(map.get("arrays")?.get(form)?).map(Arc::new))
    };
    let bakes = logic_mesh::bakes(&spec, found).map_err(|r| Refused {
        code: "ref_unresolved",
        path: format!("{path}/{}", ROLES[r].name),
    })?;
    let how = (outlines.planted, outlines.clock_ms);
    let pieces = match memo {
        Some(m) => {
            let mut m = m.borrow_mut();
            let held = m.logic.entry(id.to_string()).or_default();
            held.frame(id, &spec, &bakes, t, how)
        }
        None => Held::default().frame(id, &spec, &bakes, t, how),
    };
    let model = world(items, id);
    let empty = Map::new();
    let doc_items = map
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let null = Value::Null;
    let params = item.get("params").unwrap_or(&null);
    for piece in pieces {
        let mut holder = item.clone();
        if let Some(fields) = holder.as_object_mut() {
            match &piece.material {
                Some(m) => fields.insert("material".into(), Value::String(m.clone())),
                None => fields.remove("material"),
            };
        }
        let material = light::material(&holder, |m| items.get(m), look, id)?;
        let maps = light::maps(&holder, |m| items.get(m), doc_items, &material)?;
        let surface = surface(items, look, id, &holder)?;
        if surface.alpha <= 0.0 {
            continue;
        }
        let shape = Shape::Built(piece.shape);
        let solid = Solid {
            maps,
            id: format!("{id}#{}", piece.chunk),
            shape,
            model,
            color: match (surface.color, &material) {
                (Some(c), _) => c,
                (None, Some(m)) if params.pointer("/paint/fill").is_none() => {
                    [m.base[0], m.base[1], m.base[2]].map(encode8)
                }
                (None, _) => paint_or_muted(look, params, &path)?,
            },
            stroke: inked(stroke(look, params, shape, &path)?, &material, shape, &path)?,
            lod: None,
            mesh: Some(piece.mesh),
            mask: None,
            cast_only: false,
            receiver_sets: 0,
            caster_sets: 0,
            inset: Default::default(),
            cast_shadow: casts(&holder, &material),
            receive_shadow: shadows(item, "receive_shadow"),
            material: material.map(std::sync::Arc::new),
            sort_bias: num(item.get("sort_bias")).unwrap_or(0.0),
            alpha: surface.alpha,
            emission: surface.emission,
            op: solid_op(items, map, program, t, id, &holder)?,
            cut: false,
            per_pixel: false,
            adjust: None,
            batch: 0,
            row: 0,
            sway: None,
            skin: None,
            strands: None,
            dent: None,
        };
        bounds.extend(corners_of(&solid));
        layer.solids.push(solid);
    }
    Ok(())
}

pub(super) fn cull(layers: &mut [Layer3], camera: &Camera) {
    let camera = &camera.flat();
    let [w, h] = camera.size;
    let chunk = |s: &Solid| s.mesh.as_ref().is_some_and(|m| m.chunk.is_some());
    for solid in layers.iter_mut().flat_map(|l| &mut l.solids) {
        if !chunk(solid) {
            continue;
        }
        let corners = corners_of(solid);
        let seen: Vec<[f64; 3]> = corners.iter().filter_map(|p| camera.project(*p)).collect();
        let off = |side: usize, p: &[f64; 3]| match side {
            0 => p[0] < 0.0,
            1 => p[0] > w,
            2 => p[1] < 0.0,
            _ => p[1] > h,
        };
        let beside = (0..4).any(|side| seen.iter().all(|p| off(side, p)));
        solid.cast_only = seen.is_empty() || (seen.len() == corners.len() && beside);
    }
    for layer in layers {
        layer
            .solids
            .retain(|s| !(chunk(s) && s.cast_only && !s.cast_shadow));
    }
}
