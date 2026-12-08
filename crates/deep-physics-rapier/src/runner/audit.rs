//! #524: physics.audit at its defaults (Check input: the loop kinds; `physics.audit` gains
//! `faults`, `energy`, `penetration` and `soft`), so a lab document is held to settling cleanly:
//! no fault row of the kinds it names; energy that never grows by more than `energy.max_gain` of
//! the run's own energy a second, outside the steps an input starts; no contact deeper than
//! `penetration.max`; no soft body's edge past `soft.max_stretch` times its rest length; and no
//! more than `soft.through.max` soft-body parts through what they met (#3258), which no contact
//! depth shows. Each failure names its step, the IDs and a fix. A world's energy is each dynamic
//! body's and each free particle's kinetic energy plus its height's above the lowest it reached in
//! the run, so a still world has none and a swinging one its swing's.

use super::*;
use deep_canvas_physics::backend::{Backend, State};
use deep_canvas_physics::limits;
use deep_canvas_physics::occurrence::{id_order, Payload};
use deep_canvas_physics::through::Through;
use rapier3d::prelude::ColliderHandle;

mod work;
mod written;

const SETTLED: f64 = 1e-6;

/// The default fault kinds.
const FAULTS: [&str; 4] = ["nan", "capacity", "speed_cap", "penetration"];

/// One step's readings: each subject's energy (its kinetic plus its potential, `-m g·p`), the
/// deepest contact with its pair, and the most stretched soft edge with its two particles.
struct Reading {
    energy: Vec<(String, f64, f64, f64)>,
    deepest: Option<(f64, String, String)>,
    parting: Vec<f64>,
    stretch: Option<(f64, String, String)>,
}

impl Rapier {
    fn reading(&self, w: &World, state: &State, written: &[(String, String)]) -> Reading {
        let g = self.world.gravity;
        let dt = self.world.integration_parameters.dt;
        let [gx, gy, gz] = [g.x, g.y, g.z].map(f64::from);
        let weight = (gx * gx + gy * gy + gz * gz).sqrt()
            * f64::from(self.world.integration_parameters.allowed_linear_error());
        let mut energy = Vec::new();
        for r in self.parts() {
            for (id, h) in &r.bodies {
                let rb = &r.world.bodies[*h];
                if rb.is_dynamic() {
                    let ke = f64::from(rb.kinetic_energy());
                    energy.push((
                        id.clone(),
                        ke,
                        f64::from(rb.gravitational_potential_energy(dt, g)),
                        f64::from(rb.mass()) * weight,
                    ));
                }
            }
        }
        energy.sort_by(|a, b| id_order(&a.0).cmp(&id_order(&b.0)));
        let gravity = [f64::from(g.x), f64::from(g.y), f64::from(g.z)];
        let dot = |a: [f64; 3], b: [f64; 3]| a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        let mut stretch: Option<(f64, String, String)> = None;
        for s in &state.soft {
            let Some(soft) = w.soft.get(&s.id) else {
                continue;
            };
            for (i, m) in soft.masses.iter().enumerate() {
                if soft
                    .pins
                    .iter()
                    .any(|p| p.particle as usize == i && p.body.is_none())
                {
                    continue;
                }
                let (p, v) = (s.positions[i], s.velocities[i]);
                let name = format!("{}#{}", s.id, soft.addresses[i]);
                energy.push((name, 0.5 * m * dot(v, v), -m * dot(gravity, p), m * weight));
            }
            for [a, b] in &soft.edges {
                let (a, b) = (*a as usize, *b as usize);
                let length = |p: [f64; 3], q: [f64; 3]| {
                    let d = [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
                    dot(d, d).sqrt()
                };
                let rest = length(soft.positions[a], soft.positions[b]);
                let ratio = length(s.positions[a], s.positions[b]) / rest;
                if rest > 0.0 && stretch.as_ref().is_none_or(|x| ratio > x.0) {
                    let name = |i: usize| format!("{}#{}", s.id, soft.addresses[i]);
                    stretch = Some((ratio, name(a), name(b)));
                }
            }
        }
        let mut deepest: Option<(f64, String, String)> = None;
        let mut parting = vec![0.0f64; written.len()];
        for r in self.parts() {
            let name = |c: ColliderHandle| {
                r.uses
                    .get(&c)
                    .map(|u| u.body.clone())
                    .or_else(|| r.soft.owner(&r.world, c).cloned())
                    .unwrap_or_default()
            };
            for pair in r.world.narrow_phase.contact_pairs() {
                let at = if written.is_empty() {
                    None
                } else {
                    let (a, b) = (name(pair.collider1), name(pair.collider2));
                    written
                        .iter()
                        .position(|(x, y)| (*x == a && *y == b) || (*x == b && *y == a))
                };
                for m in pair.manifolds() {
                    for pt in &m.points {
                        let depth = f64::from(-pt.dist);
                        if let Some(i) = at {
                            parting[i] = parting[i].max(depth);
                        } else if depth > 0.0 && deepest.as_ref().is_none_or(|d| depth > d.0) {
                            deepest = Some((depth, name(pair.collider1), name(pair.collider2)));
                        }
                    }
                }
            }
        }
        Reading {
            energy,
            deepest,
            parting,
            stretch,
        }
    }

    /// #3258: `state` without the bodies nothing meets, those an input or their document turned off.
    fn met<'a>(&self, state: &'a mut State) -> &'a State {
        if let Some(l) = &self.lanes {
            state.bodies.retain(|s| l.enabled(&s.id));
            return state;
        }
        let mut on = self
            .bodies
            .iter()
            .map(|(_, h)| self.world.bodies[*h].is_enabled());
        state.bodies.retain(|_| on.next().unwrap_or(true));
        state
    }
}

impl Run {
    /// physics.audit over `world` (with `scene`) for `steps` steps, its expectations at their
    /// defaults unless `expect` sets them.
    pub(super) fn audit(&self, call: &Value) -> Option<Value> {
        let (world, scene) = match self.subject(call)? {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let steps = call.get("steps")?.as_u64()?;
        let expect = call.get("settings").cloned().unwrap_or_else(|| json!({}));
        let faults: Vec<String> = match expect.get("faults").and_then(Value::as_array) {
            Some(f) => f
                .iter()
                .filter_map(|x| x.as_str().map(String::from))
                .collect(),
            None => FAULTS.iter().map(|f| f.to_string()).collect(),
        };
        let limit = |k: &str, d: f64| expect.pointer(k).and_then(Value::as_f64).unwrap_or(d);
        let (max_gain, max_depth, max_stretch) = (
            limit("/energy/max_gain", 0.01),
            limit("/penetration/max", 0.01),
            limit("/soft/max_stretch", 1.1),
        );
        let max_through = expect.pointer("/soft/through/max").and_then(Value::as_u64);
        let max_through = max_through.unwrap_or(0);
        let (w, mut b) = match self.build(&world).and_then(dims::solid("physics.audit")) {
            Ok(x) => x,
            Err(e) => return Some(e),
        };
        let track = match self.track(&w, call) {
            Ok(t) => t,
            Err(e) => return Some(e),
        };
        let expects = super::expect::Expect::of(&expect, w.step_rate);
        let mut failures = Vec::new();
        let starts = limits::past(&w, &b.joints());
        for p in &starts {
            failures.push(json!({"rule": "limit", "id": p.joint, "step": 0, "measured": p.coordinate, "limit": p.limit,
                "what": p.what(), "fix": p.fix()}));
        }
        let mut coming: Vec<&str> = starts.iter().map(|p| p.joint.as_str()).collect();
        let mut settling = Vec::new();
        let mut written: Vec<(String, String)> = Vec::new();
        let mut parts: Vec<Option<f64>> = Vec::new();
        let mut held: Vec<usize> = Vec::new();
        let second = w.step_rate.round().max(1.0) as usize;
        for o in b.written(&w, max_depth, None) {
            failures.push(json!({"rule": "penetration", "id": o.a, "ids": [o.a, o.b], "step": 0, "measured": o.depth, "limit": max_depth,
                "what": o.what(0, max_depth), "fix": o.fix()}));
            written.push((o.a, o.b));
            parts.push(Some(o.depth));
        }
        let mut work = work::Work::new(&w, &b.joints());
        let mut through = Through::new(&w, max_depth, self.through);
        let mut state = b.read();
        let mut readings: Vec<Reading> = vec![b.reading(&w, &state, &written)];
        if let Some(t) = &mut through {
            t.step(0, b.met(&mut state));
        }
        let (mut depth, mut stretched) = (0.0f64, 0.0f64);
        let motors = motor::Motors::of(&w, self.falls);
        for k in 1..=steps {
            let targets = scene
                .as_ref()
                .map_or_else(Targets::default, |s| s.targets(k));
            let inputs = track.by_step.get(&(k - 1)).map_or(&[][..], Vec::as_slice);
            for i in inputs.iter().filter(|i| i.kind == "activate") {
                for o in b.written(&w, max_depth, Some(&i.target)) {
                    let pair = (o.a.clone(), o.b.clone());
                    if written.contains(&pair) {
                        continue;
                    }
                    failures.push(json!({"rule": "penetration", "id": o.a, "ids": [o.a, o.b], "step": k, "measured": o.depth, "limit": max_depth,
                        "what": o.what(k, max_depth), "fix": o.fix()}));
                    written.push(pair);
                    parts.push(Some(o.depth));
                }
            }
            if parts.iter().any(Option::is_some) {
                settling.push(k - 1);
            }
            if let Err(r) = motor::step(&mut b, &w, motors, inputs, &targets) {
                return Some(json!({"ok": false, "issues": [issue(&r)]}));
            }
            if !coming.is_empty() {
                settling.push(k - 1);
                let joints = b.joints();
                let at = |id: &str| joints.iter().find(|s| s.id == id)?.coordinate;
                coming.retain(|id| {
                    at(id)
                        .and_then(|c| limits::outside(&w.joints[*id], c))
                        .is_some()
                });
            }
            for row in b.occurrences() {
                if let (Payload::Tear { edges }, Some(t)) = (&row.payload, &mut through) {
                    t.tear(&row.a, edges);
                }
                if let Payload::Fault { kind } = row.payload {
                    if faults.iter().any(|f| f == kind) {
                        failures.push(json!({"rule": "faults", "id": row.a, "step": k, "measured": Value::Null, "limit": Value::Null, "fault": kind,
                            "what": format!("{} wrote fault {kind} at step {k}", row.a),
                            "fix": "Find what made the state non-finite or overflowed the capacity; lower a speed, stiffen a spring the step resolves, or raise the capacity"}));
                    }
                }
            }
            work.step(&w, &b.joints());
            let mut state = b.read();
            expects.step(k, &w, &state, &mut failures);
            let r = b.reading(&w, &state, &written);
            held.resize(parts.len(), 0);
            for ((p, d), n) in parts.iter_mut().zip(&r.parting).zip(&mut held) {
                let Some(last) = *p else { continue };
                *n = if (*d - last).abs() <= SETTLED {
                    *n + 1
                } else {
                    0
                };
                *p = if *n > second { None } else { Some(*d) };
            }
            if let Some(t) = &mut through {
                t.step(k, b.met(&mut state));
            }
            if let Some((d, a, c)) = &r.deepest {
                depth = depth.max(*d);
                let solver = |f: &Value| {
                    f["rule"] == "penetration"
                        && !written.iter().any(|(x, y)| f["ids"] == json!([x, y]))
                };
                if *d > max_depth && !failures.iter().any(solver) {
                    failures.push(json!({"rule": "penetration", "id": a, "ids": [a, c], "step": k, "measured": d, "limit": max_depth,
                        "what": format!("{a} and {c} overlap {d:.4} m at step {k}, past penetration.max {max_depth} m"),
                        "fix": "Raise the solver's contact_hz or the world's substeps, thicken the thinner shape, or slow what hits it"}));
                }
            }
            if let Some((x, a, c)) = &r.stretch {
                stretched = stretched.max(*x);
                if *x > max_stretch && !failures.iter().any(|f| f["rule"] == "soft") {
                    let body = a.split('#').next().unwrap_or_default();
                    failures.push(json!({"rule": "soft", "id": body, "edge": [a, c], "step": k, "measured": x, "limit": max_stretch,
                        "what": format!("the edge from {a} to {c} is {x:.4} times its rest length at step {k}, past soft.max_stretch {max_stretch}"),
                        "fix": "Raise the soft body's stretch hz, lighten its particles, or pin it at more points"}));
                }
            }
            readings.push(r);
        }
        // Each subject's energy above the least potential it had in the run.
        let mut subject: std::collections::HashMap<&str, usize> = std::collections::HashMap::new();
        let mut low: Vec<f64> = Vec::new();
        let at: Vec<Vec<usize>> = readings
            .iter()
            .map(|r| {
                r.energy
                    .iter()
                    .map(|(id, _, pe, _)| {
                        let i = *subject.entry(id.as_str()).or_insert_with(|| {
                            low.push(*pe);
                            low.len() - 1
                        });
                        low[i] = low[i].min(*pe);
                        i
                    })
                    .collect()
            })
            .collect();
        let mut peak: Vec<(f64, f64)> = vec![(0.0, 0.0); low.len()];
        for (r, at) in readings.iter().zip(&at) {
            for ((_, ke, pe, still), &i) in r.energy.iter().zip(at) {
                peak[i] = (peak[i].0.max(ke + pe - low[i]), *still);
            }
        }
        let total = |(r, at): (&Reading, &Vec<usize>)| -> f64 {
            r.energy
                .iter()
                .zip(at)
                .filter(|e| peak[*e.1].0 > peak[*e.1].1)
                .map(|((_, ke, pe, _), &i)| ke + pe - low[i])
                .sum()
        };
        let energy: Vec<f64> = readings.iter().zip(&at).map(total).collect();
        let scale = energy.iter().copied().fold(0.0, f64::max);
        let inputs: Vec<u64> = track.by_step.keys().copied().chain(settling).collect();
        let mut gain = 0.0f64;
        if scale > 1e-12 {
            for k in 0..energy.len().saturating_sub(second) {
                let window = k as u64..(k + second) as u64;
                if inputs.iter().any(|s| window.contains(s)) {
                    continue;
                }
                if let Some((joint, done)) = work.most(k, k + second) {
                    let g = done / scale;
                    gain = gain.max(g);
                    if g > max_gain && !failures.iter().any(|f| f["rule"] == "energy") {
                        failures.push(work::failure(&w, joint, k + second, g, max_gain));
                    }
                }
                let g = (energy[k + second] - energy[k]) / scale;
                gain = gain.max(g);
                if g > max_gain && !failures.iter().any(|f| f["rule"] == "energy") {
                    let grew = |r: &Reading, id: &str| {
                        r.energy
                            .iter()
                            .find(|e| e.0 == id)
                            .map_or(0.0, |e| e.1 + e.2)
                    };
                    let most = readings[k + second]
                        .energy
                        .iter()
                        .map(|e| e.0.as_str())
                        .max_by(|a, b| {
                            let d =
                                |id: &str| grew(&readings[k + second], id) - grew(&readings[k], id);
                            d(a).total_cmp(&d(b))
                        });
                    failures.push(json!({"rule": "energy", "id": most, "step": k + second,
                        "measured": g, "limit": max_gain,
                        "what": format!("the world's energy grew {:.2}% of its own in the second to step {}, past energy.max_gain {max_gain}", g * 100.0, k + second),
                        "fix": "Find what adds energy without an input: a motor, a spring stiffer than the step resolves, or a contact that pushes apart; damp it or raise the substeps"}));
                }
            }
        }
        let (passed, own) = through.as_ref().map_or((0, 0), Through::counts);
        failures.extend(through.and_then(|t| t.failure(max_through)));
        failures.sort_by_key(|f| f["step"].as_u64());
        Some(
            json!({"ok": true, "kind": "physics.audit", "verdict": if failures.is_empty() { "PASS" } else { "FAIL" },
            "failures": failures,
            "readings": {"energy_gain": gain, "penetration": depth, "max_stretch": stretched, "through": passed, "self_through": own},
            "settings": {"faults": faults, "energy": {"max_gain": max_gain}, "penetration": {"max": max_depth},
                       "soft": {"max_stretch": max_stretch, "through": {"max": max_through}}, "expected": expects.settings(w.step_rate)}}),
        )
    }
}
