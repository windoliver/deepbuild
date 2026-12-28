use deep_canvas::grammar::FLICKS_PER_SECOND;
use deep_canvas::ops::atan2;
use deep_canvas::registry::{Raised, Report};
use deep_canvas_scene3d::geom::{cross, dot, length, scale, sub, unit, V3};
use deep_canvas_scene3d::rest::turn_onto;
use deep_canvas_scene3d::scene::Scene;
use deep_canvas_scene3d::shore::triangles;
use deep_canvas_scene3d::skinning::tracks;
use serde_json::{json, Value};

use crate::occluded::{solids_of, tri_dist};
use crate::scene::{self, blocked};

pub const KIND: &str = "wheel.roll";
const WITHIN: f64 = 0.02;
const TOUCHES: f64 = 0.01;
const STILL: f64 = 0.001;
const PER_FRAME: i64 = 8;

struct Placed {
    hub: V3,
    axle: V3,
    mark: V3,
}

struct Read {
    id: String,
    radius: f64,
    frames: usize,
    failing: usize,
    first: Option<(i64, f64, f64, f64)>,
}

fn undrawn(id: &str) -> Value {
    blocked("not_drawn", KIND, &[id.to_string()], &format!("items/{id}"))
}

fn placed(scene: &Scene, id: &str) -> Result<Placed, Value> {
    let model = (solids_of(scene, id).next())
        .ok_or_else(|| undrawn(id))?
        .model;
    let column = |k: usize| [0, 1, 2].map(|r: usize| model[r][k]);
    Ok(Placed {
        hub: column(3),
        axle: unit(column(0)),
        mark: unit(column(1)),
    })
}

fn radius_of(scene: &Scene, id: &str, at: &Placed) -> f64 {
    (solids_of(scene, id).flat_map(triangles).flatten())
        .map(|p| sub(p, at.hub))
        .map(|d| length(sub(d, scale(at.axle, dot(d, at.axle)))))
        .fold(0.0, f64::max)
}

fn ground(support: Option<&[[V3; 3]]>, hub: V3) -> (f64, V3) {
    let Some(drawn) = support else {
        return (hub[1].abs(), [0.0, 1.0, 0.0]);
    };
    (drawn.iter())
        .map(|t| {
            let up = unit(cross(sub(t[1], t[0]), sub(t[2], t[0])));
            let over = dot(up, sub(hub, t[0]));
            (tri_dist(hub, t), scale(up, 1.0f64.copysign(over)))
        })
        .filter(|(_, up)| *up != [0.0; 3])
        .min_by(|a, b| a.0.total_cmp(&b.0))
        .unwrap_or((f64::INFINITY, [0.0, 1.0, 0.0]))
}

fn spin(now: &Placed, next: &Placed) -> f64 {
    let mark = turn_onto(now.axle, next.axle).map(|row| dot(row, now.mark));
    atan2(dot(next.axle, cross(mark, next.mark)), dot(mark, next.mark))
}

fn wheels_of(input: &Value) -> Result<Vec<Read>, Value> {
    let ids: Option<Vec<&str>> = (input["wheels"].as_array())
        .and_then(|l| l.iter().map(Value::as_str).collect::<Option<Vec<_>>>());
    let ids = (ids.filter(|l| !l.is_empty()))
        .ok_or_else(|| blocked("out_of_range", KIND, &[], "wheels"))?;
    let read = |id: &str| Read {
        id: id.to_string(),
        radius: 0.0,
        frames: 0,
        failing: 0,
        first: None,
    };
    Ok(ids.into_iter().map(read).collect())
}

fn measured(lowered: &Value, input: &Value) -> Result<Vec<Read>, Value> {
    let mut wheels = wheels_of(input)?;
    let refused = || blocked("out_of_range", KIND, &[], "support");
    let named = |v: &'_ Value| v.as_str().map(str::to_string).ok_or_else(refused);
    let support = input.get("support").map(named).transpose()?;
    let support = support.as_deref();
    let doc = scene::camera_free(lowered);
    let (n, d) = tracks::rate(&doc);
    let ahead = FLICKS_PER_SECOND * d / n / PER_FRAME;
    let seconds = ahead as f64 / FLICKS_PER_SECOND as f64;
    for t in tracks::span_frames(&doc) {
        let now = scene::evaluate(&doc, input, t, KIND)?;
        let next = scene::evaluate(&doc, input, t + ahead, KIND)?;
        let floor: Option<Vec<[V3; 3]>> =
            support.map(|id| solids_of(&now, id).flat_map(triangles).collect());
        if let Some(id) = support.filter(|_| floor.as_ref().is_some_and(Vec::is_empty)) {
            return Err(undrawn(id));
        }
        for w in &mut wheels {
            let (at, then) = (placed(&now, &w.id)?, placed(&next, &w.id)?);
            w.radius = radius_of(&now, &w.id, &at);
            let (off, up) = ground(floor.as_deref(), at.hub);
            if off > w.radius + TOUCHES {
                continue;
            }
            let moved = scale(sub(then.hub, at.hub), 1.0 / seconds);
            let over = sub(moved, scale(up, dot(moved, up)));
            let way = 1.0f64.copysign(dot(over, cross(at.axle, up)));
            let (speed, turned) = (length(over), way * spin(&at, &then) / seconds);
            w.frames += 1;
            if (turned * w.radius - speed).abs() > (WITHIN * speed).max(STILL) {
                w.failing += 1;
                w.first.get_or_insert((t, turned, w.radius, speed));
            }
        }
    }
    match wheels.iter().all(|w| w.frames == 0) {
        true => {
            let ids: Vec<String> = wheels.into_iter().map(|w| w.id).collect();
            Err(blocked("no_subject", KIND, &ids, "wheels"))
        }
        false => Ok(wheels),
    }
}

pub fn report(lowered: &Value, input: &Value) -> Report {
    let mut out = Report::default();
    let wheels = match measured(lowered, input) {
        Ok(w) => w,
        Err(b) => {
            out.blocked.push(b);
            return out;
        }
    };
    for w in wheels {
        out.results.push(json!({
            "item": w.id, "radius": w.radius, "frames": w.frames, "failing": w.failing,
            "pass": w.failing == 0,
        }));
        let Some((t, turned, radius, speed)) = w.first else {
            continue;
        };
        let actual = json!({"wheel": w.id, "t": t, "spin": turned, "radius": radius,
            "rolls": turned * radius, "ground_speed": speed});
        let raised = Raised {
            actual: Some(actual.clone()),
            code: KIND,
            severity: "error",
            path: format!("items/{}", w.id),
            what: format!(
                "at {:.3} s the wheel {} turns {turned:.3} rad/s, which rolls its {radius:.3} m radius {:.3} m/s forward, while its hub goes {speed:.3} m/s over the ground; a wheel that touches the ground rolls within {}% of its hub's speed",
                t as f64 / FLICKS_PER_SECOND as f64,
                w.id,
                turned * radius,
                WITHIN * 100.0
            ),
            fix_ops: None,
        };
        out.raised.push((w.id, raised, actual));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const RADIUS: f64 = 0.3;

    fn keyed(target: &str, to: f64) -> Value {
        json!({"target": format!("items/wheel/at/{target}"), "type": "f32", "keys": {
            "from": {"t": "0s", "value": 0, "interp": "linear"},
            "to": {"t": "1s", "value": to, "interp": "linear"}}})
    }

    fn shot(rate: f64, lift: f64) -> Value {
        let side = RADIUS * deep_canvas::ops::sqrt(2.0);
        json!({
            "format": 1, "profile": "scene", "size": [640, 360],
            "transport": {"span": "1s", "frame_rate": [10, 1]},
            "channels": {
                "travel": keyed("pos/2", 3.0),
                "spin": keyed("rot/0", rate * (3.0 / RADIUS).to_degrees())
            },
            "items": {"wheel": {"id": "wheel", "kind": "mark.box@1",
                "params": {"size": [0.2, side, side]}, "at": {"pos": [0, RADIUS + lift, 0]}}}
        })
    }

    fn read(doc: &Value) -> Report {
        report(doc, &json!({"kind": KIND, "wheels": ["wheel"]}))
    }

    #[test]
    fn a_wheel_that_turns_at_half_its_hubs_speed_or_backwards_fails_and_one_in_step_passes() {
        let clean = read(&shot(1.0, 0.0));
        assert_eq!((&clean.blocked, clean.raised.len()), (&vec![], 0));
        assert_eq!(clean.results[0]["frames"], 10);
        for (rate, rolls) in [(0.5, 1.5), (-1.0, -3.0)] {
            let out = read(&shot(rate, 0.0));
            assert_eq!(out.raised.len(), 1, "{rate}: {:?}", out.blocked);
            let (id, raised, actual) = &out.raised[0];
            assert_eq!((id.as_str(), raised.code), ("wheel", KIND));
            assert_eq!(
                (&actual["wheel"], &actual["t"]),
                (&json!("wheel"), &json!(0))
            );
            assert!(
                (actual["rolls"].as_f64().unwrap() - rolls).abs() < 1e-6,
                "{actual}"
            );
            assert!(
                (actual["ground_speed"].as_f64().unwrap() - 3.0).abs() < 1e-6,
                "{actual}"
            );
        }
    }

    fn file_of_a_wheel_and_a_body_of(triangles: usize) -> Vec<u8> {
        let side = (RADIUS / deep_canvas::ops::sqrt(2.0)) as f32;
        let corners = [[-0.1, -side, -side], [0.1, -side, side], [0.1, side, side]];
        let bytes: Vec<u8> = corners
            .iter()
            .flatten()
            .flat_map(|v: &f32| v.to_le_bytes())
            .collect();
        let data = deep_canvas::base64::encode(&bytes.repeat(triangles));
        let corners = |count: usize| json!({"bufferView": 0, "componentType": 5126, "count": count, "type": "VEC3"});
        let part =
            |of: usize| json!({"primitives": [{"attributes": {"POSITION": of}, "material": 0}]});
        json!({
            "asset": {"version": "2.0"},
            "buffers": [{"byteLength": 36 * triangles, "uri": format!("data:application/octet-stream;base64,{data}")}],
            "bufferViews": [{"buffer": 0, "byteLength": 36 * triangles}],
            "accessors": [corners(3), corners(3 * triangles)],
            "materials": [{}],
            "meshes": [part(0), part(1)],
            "nodes": [{"name": "wheel", "mesh": 0}, {"name": "body", "mesh": 1}],
            "scenes": [{"nodes": [0, 1]}],
        })
        .to_string()
        .into_bytes()
    }

    fn stored_wheel_beside_a_body_of(triangles: usize) -> (Value, Value) {
        let file = file_of_a_wheel_and_a_body_of(triangles);
        let sha = deep_canvas::canon::sha256_hex(&file);
        let mut doc = shot(1.0, 0.0);
        doc["items"]["wheel"]["kind"] = json!("mesh.asset@1");
        doc["items"]["wheel"]["params"] = json!({"sha256": sha, "node": "wheel"});
        let stored = json!({sha: deep_canvas::base64::encode(&file)});
        let input = json!({"kind": KIND, "wheels": ["wheel"], "assets": stored});
        (doc, input)
    }

    #[test]
    fn a_check_handed_no_file_is_blocked_though_an_earlier_one_read_it() {
        let (doc, mut input) = stored_wheel_beside_a_body_of(1);
        assert_eq!(report(&doc, &input).results[0]["frames"], 10);
        input["assets"] = json!({});
        let out = report(&doc, &input);
        assert_eq!((out.results.len(), out.raised.len()), (0, 0));
        assert_eq!(out.blocked[0]["code"], "asset_missing");
    }

    #[test]
    fn ten_times_the_frames_of_a_stored_wheel_cost_no_more_readings_of_its_file() {
        let (mut doc, input) = stored_wheel_beside_a_body_of(20_000);
        let mut readings = |frames: usize| {
            doc["transport"]["frame_rate"] = json!([frames, 1]);
            let before = crate::scene::counted::READINGS.get();
            let out = report(&doc, &input);
            assert_eq!((&out.blocked, out.raised.len()), (&vec![], 0));
            assert_eq!(out.results[0]["frames"], frames);
            crate::scene::counted::READINGS.get() - before
        };
        let (short, long) = (readings(10), readings(100));
        assert!(
            short > 0 && long < 100,
            "{long} readings for 100 frames, {short} for 10"
        );
    }

    #[test]
    fn a_shot_where_no_wheel_touches_the_ground_is_blocked_not_passed() {
        let out = read(&shot(0.5, 0.02));
        assert_eq!(out.blocked[0]["code"], "no_subject", "{:?}", out.results);
        assert!(out.results.is_empty() && out.raised.is_empty());
    }
}
