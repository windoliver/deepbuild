use serde_json::{Map, Value};

use deep_canvas_motion::program::Program;

use super::{refused, Layer3, Refused};

pub(super) fn probes(
    map: &Map<String, Value>,
    wanted: Vec<crate::probe::Wanted>,
    (lights, layers): (&[crate::light::Light], &[Layer3]),
    sky: Option<&crate::sky::Sky>,
    t: i64,
) -> Result<Vec<crate::probe::Probe>, Refused> {
    use crate::probe::ProbeKind;
    let Some(first) = wanted.first() else {
        return Ok(Vec::new());
    };
    let doc = Value::Object(map.clone());
    if crate::probe::refuses_probes(&doc) {
        return refused("out_of_range", format!("items/{}/kind", first.id));
    }
    for kind in [ProbeKind::Reflection, ProbeKind::Irradiance] {
        if wanted.iter().filter(|w| w.kind == kind).count() > crate::probe::cap(&doc, kind) {
            return refused("out_of_range", format!("budget/probes/{}", kind.name()));
        }
    }
    let mut wanted = wanted;
    for w in &mut wanted {
        let Some((name, members)) = w.reflection.as_mut().and_then(|r| r.include.as_mut()) else {
            continue;
        };
        let Some(list) = map
            .get("collections")
            .and_then(|c| c.get(name.as_str()))
            .and_then(|c| c.get("members"))
            .and_then(Value::as_array)
        else {
            return refused(
                "ref_unresolved",
                format!("items/{}/params/reflection/include", w.id),
            );
        };
        members.extend(list.iter().filter_map(Value::as_str).map(str::to_string));
    }
    let around = crate::probe::Surroundings::of(layers, sky.map(|s| s.ambient));
    let mut out = Vec::with_capacity(wanted.len());
    for mut w in wanted {
        if let Some(g) = w.irradiance.as_mut() {
            if let Some(name) = g.include.as_ref().and_then(|c| c.first()).cloned() {
                let Some(m) = map
                    .get("collections")
                    .and_then(|c| c.get(&name))
                    .and_then(|c| c.get("members"))
                    .and_then(Value::as_array)
                else {
                    return refused(
                        "ref_unresolved",
                        format!("items/{}/params/irradiance/include", w.id),
                    );
                };
                g.include = Some(
                    m.iter()
                        .filter_map(Value::as_str)
                        .map(String::from)
                        .collect(),
                );
            }
        }
        let mut p = crate::probe::capture(w, lights, &around);
        p.blend = crate::probe::bracket(&p.times, p.mix, t);
        out.push(p);
    }
    Ok(out)
}

pub(super) fn timeline(program: &Program) -> deep_canvas::grammar::TimeContext {
    deep_canvas::grammar::TimeContext {
        frame_rate: program.motion.frame_rate,
        markers: (program.motion.markers.iter())
            .map(|m| (m.id.clone(), (m.start, m.end)))
            .collect(),
    }
}
