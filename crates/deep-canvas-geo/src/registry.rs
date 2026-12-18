use deep_canvas::grammar::Seeded;
use deep_canvas::ops;
use deep_canvas::registry::lists::RegistryDef;
use serde_json::{json, Value};

use crate::projection::{wrapped, Domain, Projection};

pub const PROJECTION: &str = "geo.projection@1";
pub const SINCE: &str = "R6";
pub const WITHIN_DEG: f64 = 1e-9;

const POINTS: usize = 10_000;
const SEED: u64 = 898;
const CENTER: [f64; 2] = [105.0, 35.0];
const PARALLELS: [f64; 2] = [25.0, 47.0];

pub fn entries() -> Vec<(&'static str, Value)> {
    let cos_center = "cos(rad(lat0))";
    let albers_rho = "sqrt(k - 2 * n * sin(rad(lat))) / n";
    let lambert_rho = "f * exp(-n * asinh(tan(rad(lat))))";
    let conic = |rho: &str| {
        json!({"x": format!("{rho} * sin(n * rad(dlon))"),
               "y": format!("r0 - {rho} * cos(n * rad(dlon))")})
    };
    let conic_dlon = "deg(atan2(sign(n) * x, sign(n) * (r0 - y)) / n)";
    let depth = "sqrt(max(0, (1 - hypot(x, y)) * (1 + hypot(x, y))))";
    vec![
        (
            "equirectangular",
            json!({
                "name": "equirectangular",
                "constants": {"c": cos_center},
                "forward": {"x": "c * rad(dlon)", "y": "rad(lat - lat0)"},
                "inverse": {"dlon": "deg(x / c)", "lat": "lat0 + deg(y)"},
                "domain": {"lat": [-90, 90]},
            }),
        ),
        (
            "mercator",
            json!({
                "name": "mercator",
                "constants": {"c": cos_center, "psi0": "asinh(tan(rad(lat0)))"},
                "forward": {"x": "c * rad(dlon)", "y": "c * (asinh(tan(rad(lat))) - psi0)"},
                "inverse": {"dlon": "deg(x / c)", "lat": "deg(atan(sinh(y / c + psi0)))"},
                "domain": {"lat": [-85.0511, 85.0511]},
            }),
        ),
        (
            "albers",
            json!({
                "name": "albers",
                "constants": {
                    "n": "(sin(rad(p1)) + sin(rad(p2))) / 2",
                    "k": "cos(rad(p1)) * cos(rad(p1)) + 2 * n * sin(rad(p1))",
                    "r0": "sqrt(k - 2 * n * sin(rad(lat0))) / n",
                },
                "forward": conic(albers_rho),
                "inverse": {
                    "dlon": conic_dlon,
                    "lat": "deg(asin((k - n * n * (x * x + (r0 - y) * (r0 - y))) / (2 * n)))",
                },
                "domain": {"lat": [-90, 90]},
            }),
        ),
        (
            "lambert_conic",
            json!({
                "name": "lambert_conic",
                "constants": {
                    "psi1": "asinh(tan(rad(p1)))",
                    "n": "p1 == p2 ? sin(rad(p1)) : log(cos(rad(p1)) / cos(rad(p2))) / (asinh(tan(rad(p2))) - psi1)",
                    "f": "cos(rad(p1)) * exp(n * psi1) / n",
                    "r0": "f * exp(-n * asinh(tan(rad(lat0))))",
                },
                "forward": conic(lambert_rho),
                "inverse": {
                    "dlon": conic_dlon,
                    "lat": "deg(atan(sinh(log(abs(f) / hypot(x, r0 - y)) / n)))",
                },
                "domain": {"lat": ["n > 0 ? -89.9999 : -90", "n > 0 ? 90 : 89.9999"]},
            }),
        ),
        (
            "orthographic",
            json!({
                "name": "orthographic",
                "constants": {"c0": cos_center, "s0": "sin(rad(lat0))"},
                "forward": {
                    "x": "cos(rad(lat)) * sin(rad(dlon))",
                    "y": "c0 * sin(rad(lat)) - s0 * cos(rad(lat)) * cos(rad(dlon))",
                },
                "inverse": {
                    "dlon": format!("deg(atan2(x, {depth} * c0 - y * s0))"),
                    "lat": format!("deg(atan2({depth} * s0 + y * c0, hypot(x, {depth} * c0 - y * s0)))"),
                },
                "domain": {"cap": 90},
            }),
        ),
    ]
}

pub fn entry(name: &str) -> Option<Value> {
    entries()
        .into_iter()
        .find(|(n, _)| *n == name)
        .map(|(_, v)| v)
}

pub fn described(name: &str) -> &'static str {
    match name {
        "equirectangular" => {
            "longitude and latitude as x and y, true to scale along the center's parallel"
        }
        "mercator" => {
            "conformal cylinder, so every angle holds; clipped at 85.0511° north and south"
        }
        "albers" => {
            "equal-area cone on two standard parallels, for a country wider than it is tall"
        }
        "lambert_conic" => {
            "conformal cone on two standard parallels, for mid-latitude regions and air routes"
        }
        "orthographic" => "the globe seen from far away over the center; its far side is hidden",
        _ => "",
    }
}

fn unit(draws: &mut Seeded) -> f64 {
    (draws.next_u64() >> 11) as f64 / (1_u64 << 53) as f64
}

fn seeded(domain: Domain, center: [f64; 2], draws: &mut Seeded) -> [f64; 2] {
    match domain {
        Domain::Lat([lo, hi]) => [
            wrapped(center[0] + 360.0 * unit(draws) - 180.0),
            lo + (hi - lo) * unit(draws),
        ],
        Domain::Cap(deg) => {
            let up = 1.0 - (1.0 - ops::cos(ops::rad(deg))) * unit(draws);
            let (far, turn) = (ops::acos(up), ops::TAU * unit(draws));
            let (s, c) = (ops::sin(ops::rad(center[1])), ops::cos(ops::rad(center[1])));
            let (north, east) = (
                ops::sin(far) * ops::cos(turn),
                ops::sin(far) * ops::sin(turn),
            );
            [
                wrapped(center[0] + ops::deg(ops::atan2(east, up * c - north * s))),
                ops::deg(ops::asin((up * s + north * c).clamp(-1.0, 1.0))),
            ]
        }
    }
}

fn round_trips(entry: &Value) -> Result<(), String> {
    let name = entry["name"].as_str().unwrap_or("the entry");
    let p = Projection::of_entry(entry, CENTER, PARALLELS, 1.0)
        .map_err(|why| format!("`{name}` doesn't project: {why}"))?;
    let mut draws = Seeded::new(SEED);
    let (mut worst, mut at) = (0.0, [0.0; 2]);
    for _ in 0..POINTS {
        let [lon, lat] = seeded(p.domain, CENTER, &mut draws);
        let back = p.forward(lon, lat).and_then(|xy| p.inverse(xy));
        let off = match back {
            Some([lon2, lat2]) => wrapped(lon2 - lon).abs().max((lat2 - lat).abs()),
            None => f64::INFINITY,
        };
        if off > worst {
            (worst, at) = (off, [lon, lat]);
        }
    }
    if worst <= WITHIN_DEG {
        return Ok(());
    }
    Err(format!(
        "`{name}` returns {:.6}, {:.6} off by {worst:.3e}°, past {WITHIN_DEG:e}°, over {POINTS} seeded points",
        at[0], at[1]
    ))
}

pub fn registry() -> RegistryDef {
    let text = json!({"type": "string"});
    let pair = |a: &str, b: &str| json!({"type": "object", "properties": {a: text, b: text}, "required": [a, b], "additionalProperties": false});
    let mut off = entry("equirectangular").unwrap_or_default();
    off["name"] = json!("inverse_off");
    off["inverse"]["lat"] = json!("lat0 + deg(y) + 0.000001");
    RegistryDef::new(
        PROJECTION,
        json!({"type": "object", "required": ["name", "forward", "inverse", "domain"], "additionalProperties": false,
            "properties": {"name": text, "constants": {"type": "object"}, "forward": pair("x", "y"),
                "inverse": pair("dlon", "lat"), "domain": {"type": "object"}}}),
        &["module", "first_party_pack"],
        SINCE,
    )
    .rule(
        "round_trips",
        "a projection whose inverse misses a seeded point of its domain by more than 1e-9°, as the planted inverse_off does",
        round_trips,
    )
    .planted("inverse_off", off)
}

#[cfg(test)]
mod tests {
    use super::*;

    const R: f64 = deep_canvas::sphere::RADIUS_KM;

    fn projection(name: &str, center: [f64; 2]) -> Projection {
        Projection::named(name, center, PARALLELS, 1.0)
            .unwrap()
            .unwrap()
    }

    #[test]
    fn every_entry_passes_the_kit_and_the_planted_one_fails_naming_itself() {
        let def = registry();
        for (name, value) in entries() {
            let kit = def.run_kit(name, &value);
            assert!(kit.pass(), "{name}: {:?}", kit.rules);
        }
        let off = &def.planted[0];
        let kit = def.run_kit(&off.name, &off.value);
        assert_eq!(kit.failed(), ["round_trips"]);
        assert!(kit.rules[0].why.contains("inverse_off"));
    }

    #[test]
    fn mercator_holds_its_closed_form_and_its_clip() {
        let p = projection("mercator", [0.0, 0.0]);
        let [x, y] = p.forward(90.0, 60.0).unwrap();
        assert!((-y / R - 1.316_957_9).abs() < 1e-7);
        assert!((x - R * ops::PI / 2.0).abs() < 1e-6);
        assert!(p.forward(0.0, 85.06).is_none());
    }

    #[test]
    fn albers_keeps_the_area_of_a_cell() {
        let p = projection("albers", [105.0, 36.0]);
        let mut ring = Vec::new();
        for k in 0..1000 {
            ring.push([110.0 + f64::from(k) / 1000.0, 30.0]);
        }
        ring.push([111.0, 30.0]);
        for k in 0..=1000 {
            ring.push([111.0 - f64::from(k) / 1000.0, 31.0]);
        }
        let at: Vec<[f64; 2]> = ring
            .iter()
            .map(|q| p.forward(q[0], q[1]).unwrap())
            .collect();
        let area: f64 = (0..at.len())
            .map(|i| {
                let (a, b) = (at[i], at[(i + 1) % at.len()]);
                (a[0] * b[1] - b[0] * a[1]) / 2.0
            })
            .sum();
        assert!((area.abs() / 10_653.35 - 1.0).abs() < 1e-6, "{area}");
    }

    #[test]
    fn lamberts_two_scale_factors_agree() {
        let p = projection("lambert_conic", [105.0, 36.0]);
        for [lon, lat] in [[90.0, 20.0], [105.0, 36.0], [120.0, 47.0], [75.0, 55.0]] {
            let d = 1e-4;
            let step = |a: [f64; 2], b: [f64; 2], along: f64| {
                let (a, b) = (
                    p.forward(a[0], a[1]).unwrap(),
                    p.forward(b[0], b[1]).unwrap(),
                );
                ops::hypot(b[0] - a[0], b[1] - a[1]) / (R * ops::rad(2.0 * d) * along)
            };
            let h = step([lon, lat - d], [lon, lat + d], 1.0);
            let k = step([lon - d, lat], [lon + d, lat], ops::cos(ops::rad(lat)));
            assert!((h - k).abs() < 1e-9, "{lon} {lat}: {h} {k}");
        }
    }

    #[test]
    fn orthographic_hides_its_far_side_and_inverts_nothing_outside_its_disc() {
        let p = projection("orthographic", [0.0, 0.0]);
        assert!(p.forward(89.0, 0.0).is_some());
        assert!(p.forward(91.0, 0.0).is_none());
        assert!(p.inverse([R * 1.01, 0.0]).is_none());
    }
}
