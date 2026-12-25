use super::At;
use super::*;
use crate::flow3d::{self, Params, Section};

pub(super) fn draw(
    items: &Items<'_>,
    (map, program, look, _, t): At<'_>,
    id: &str,
    item: &Value,
    bounds: &mut Vec<Vec3>,
    layer: &mut Layer3,
) -> Result<(), Refused> {
    let path = format!("items/{id}/params");
    let null = Value::Null;
    let params = item.get("params").unwrap_or(&null);
    let p = Params::read(params).map_err(|field| Refused {
        code: "out_of_range",
        path: format!("{path}/{field}"),
    })?;
    let end = |handle: &str, field: &str| {
        anchor_point(items, handle).ok_or_else(|| Refused {
            code: "ref_unresolved",
            path: format!("{path}/{field}"),
        })
    };
    let (start, finish) = (end(&p.from, "from")?, end(&p.to, "to")?);
    let via = match &p.via {
        None => Vec::new(),
        Some(curve) => {
            let model = world(items, curve);
            let sampled = items
                .get(curve)
                .and_then(|c| crate::curve::sample(c.get("params").unwrap_or(&null)).ok())
                .ok_or_else(|| Refused {
                    code: "ref_unresolved",
                    path: format!("{path}/via"),
                })?;
            sampled.points.iter().map(|q| apply(&model, *q)).collect()
        }
    };
    let value = flow3d::value_at(program, id, t).unwrap_or(p.value);
    let dash = p.dash.map(|(len, speed)| {
        let moved = flow3d::travel(map, program, id, (p.value, speed), t, look.reduced_motion);
        (len, moved)
    });
    let material = light::material(item, |m| items.get(m), look, id)?;
    let color = match &material {
        Some(m) if params.pointer("/paint/fill").is_none() => {
            [m.base[0], m.base[1], m.base[2]].map(encode8)
        }
        _ => paint_or_muted(look, params, &path)?,
    };
    let base = color.map(|c| f64::from(c) / 255.0);
    let lit = look
        .role("accent")
        .map_or([1.0; 3], |c| c.map(|x| f64::from(x) / 255.0));
    let section = Section {
        width: value * p.scale,
        round: p.round,
        dash,
        colors: [base, lit],
    };
    let mesh =
        flow3d::mesh(&flow3d::course(start, finish, &via), &section).map_err(|field| Refused {
            code: "out_of_range",
            path: format!("{path}/{field}"),
        })?;
    let mut h = deep_canvas::schedule::Hasher::new("scene3d.mesh");
    h.bytes(&deep_canvas::schedule::Canonical::canonical_bytes(&mesh));
    let key = h.finish().0;
    let hash = u64::from_le_bytes([
        key[0], key[1], key[2], key[3], key[4], key[5], key[6], key[7],
    ]);
    let mut material = material;
    if !p.round {
        if let Some(m) = material.as_mut() {
            m.double_sided = true;
        }
    }
    let shape = Shape::Built(hash);
    let empty = Map::new();
    let own = map
        .get("items")
        .and_then(Value::as_object)
        .unwrap_or(&empty);
    let surface = surface(items, look, id, item)?;
    if surface.alpha <= 0.0 {
        return Ok(());
    }
    let solid = Solid {
        maps: light::maps(item, |m| items.get(m), own, &material)?,
        id: id.to_string(),
        shape,
        model: [
            [1.0, 0.0, 0.0, 0.0],
            [0.0, 1.0, 0.0, 0.0],
            [0.0, 0.0, 1.0, 0.0],
        ],
        color,
        stroke: inked(stroke(look, params, shape, &path)?, &material, shape, &path)?,
        lod: None,
        mesh: Some(Arc::new(mesh)),
        mask: None,
        cast_only: false,
        receiver_sets: 0,
        caster_sets: 0,
        inset: Default::default(),
        cast_shadow: casts(item, &material),
        receive_shadow: shadows(item, "receive_shadow"),
        material: material.map(std::sync::Arc::new),
        sort_bias: num(item.get("sort_bias")).unwrap_or(0.0),
        alpha: surface.alpha,
        emission: surface.emission,
        op: solid_op(items, map, program, t, id, item)?,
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
    Ok(())
}
