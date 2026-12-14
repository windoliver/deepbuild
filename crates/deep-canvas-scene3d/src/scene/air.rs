use serde_json::{Map, Value};

use super::{refused, Refused, Sun};
use crate::light;
use crate::memo::Memo;
use crate::sky::Sky;

pub(super) fn key_sun(suns: &[Sun], lights: &[light::Light], planted: Option<&str>) -> Option<Sun> {
    let key = light::key_sun(lights)
        .filter(|_| planted != Some(light::BINDS_FIRST_SUN))
        .map(|i| &lights[i].id);
    suns.iter()
        .find(|s| Some(&s.id) == key)
        .or(suns.first())
        .cloned()
}

pub(super) fn settle(
    sky: Option<&mut Sky>,
    sun: Option<&mut Sun>,
    lights: &mut [light::Light],
    eye_y: f64,
    doc: (&Map<String, Value>, &Memo),
) -> Result<(), Refused> {
    let Some(sky) = sky else {
        return Ok(());
    };
    let mut sun = sun;
    air(sky, sun.as_deref_mut(), lights, eye_y, doc);
    shafts_lit(sky, sun.as_deref(), lights)
}

fn shafts_lit(
    sky: &crate::sky::Sky,
    sun: Option<&Sun>,
    lights: &[light::Light],
) -> Result<(), Refused> {
    let Some(s) = sky.shafts.as_ref() else {
        return Ok(());
    };
    let path = format!("items/{}/params", sky.id);
    if sky.fog_density <= 0.0 && sky.fog_height.is_none_or(|(_, d)| d <= 0.0) {
        return refused("out_of_range", format!("{path}/fog_density"));
    }
    let named: Vec<&str> = match &s.lights {
        None => sun.map(|k| k.id.as_str()).into_iter().collect(),
        Some(ids) => ids.iter().map(String::as_str).collect(),
    };
    for (i, id) in named.into_iter().enumerate() {
        let Some(l) = lights.iter().find(|l| l.id == id) else {
            return refused("ref_unresolved", format!("{path}/shafts/lights/{i}"));
        };
        if !l.shadow {
            return refused("out_of_range", format!("items/{id}/params/shadow"));
        }
    }
    Ok(())
}

fn air(
    sky: &mut crate::sky::Sky,
    mut sun: Option<&mut Sun>,
    lights: &mut [light::Light],
    eye_y: f64,
    (map, memo): (&Map<String, Value>, &Memo),
) {
    let written = |id: &str| {
        let prefix = format!("items/{id}/");
        ["channels", "drivers"].iter().any(|section| {
            map.get(*section)
                .and_then(Value::as_object)
                .into_iter()
                .flatten()
                .any(|(_, c)| {
                    c.get("target")
                        .and_then(Value::as_str)
                        .is_some_and(|t| t.starts_with(&prefix))
                })
        })
    };
    if sky.atmosphere.is_some() && sky.environment.is_none() {
        sky.environment = Some(crate::sky::Environment {
            from: crate::sky::Source::Sky,
            intensity: 1.0,
            rotation: 0.0,
            size: 128,
            mix: None,
            sun_from: None,
            moving: false,
        });
    }
    let named = sky.sun.clone().or(sun.as_ref().map(|s| s.id.clone()));
    let key = named.as_deref().and_then(|id| {
        lights
            .iter_mut()
            .find(|l| l.id == id && l.kind == light::LightKind::Sun)
    });
    let moving =
        written(&sky.id) || (sky.atmosphere.is_some() && named.as_deref().is_some_and(written));
    if let Some(e) = sky.environment.as_mut() {
        e.moving = moving;
    }
    match (&sky.atmosphere, sky.environment.as_ref(), key) {
        (Some(a), _, Some(l)) => {
            let toward = l.dir.map(|v| -v);
            let height = eye_y.max(0.0);
            let tint = a.sun_tint(toward, height);
            sky.air_sun = Some(crate::sky::AirSun {
                id: l.id.clone(),
                toward,
                light: l.color.map(|c| c * l.intensity),
                tint,
                angle: l.angle,
                height,
            });
            l.color = [0, 1, 2].map(|k| l.color[k] * tint[k]);
        }
        (None, Some(e), Some(l)) => {
            let (Some(from), crate::sky::Source::Asset(sha, Some(bytes))) = (e.sun_from, &e.from)
            else {
                return;
            };
            let at = (sha.clone(), [from.threshold, e.rotation].map(f64::to_bits));
            let mut seen = memo.suns.lock().unwrap_or_else(|e| e.into_inner());
            let found = seen
                .entry(at)
                .or_insert_with(|| {
                    crate::hdr::decode(bytes).and_then(|(size, rgb)| {
                        crate::hdr::sun(size, &rgb, from.threshold, e.rotation)
                    })
                })
                .map(|(toward, e_rgb)| (toward, e_rgb.map(|v| v * e.intensity)));
            if let Some((toward, e_rgb)) = found {
                let lux = crate::hdr::luminance(e_rgb);
                l.dir = toward.map(|v| -v);
                l.color = e_rgb.map(|v| v / lux);
                l.intensity = lux;
                l.angle = from.angle;
                if let Some(s) = sun.as_mut().filter(|s| s.id == l.id) {
                    s.toward = toward;
                    s.illuminance = lux;
                }
            }
        }
        _ => {}
    }
}
