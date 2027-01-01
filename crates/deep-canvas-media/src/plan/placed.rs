use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::{json, Map, Value};

use super::{bits, float, named, valued};
use crate::air::{Air, Lowpass, Send};
use crate::emitter::{Cone, Distance, Doppler, Model, Zone};
use crate::mix::{Emit, Spatial};
use crate::place_keys::{Ear, Keys, Path, Placing};

const MODELS: [(Model, &str); 3] = [
    (Model::Inverse, "inverse"),
    (Model::Linear, "linear"),
    (Model::Exponential, "exponential"),
];

fn shared<T: PartialEq + ?Sized>(seen: &mut Vec<Arc<T>>, one: &Arc<T>) -> usize {
    if let Some(at) = seen.iter().position(|s| s == one) {
        return at;
    }
    seen.push(one.clone());
    seen.len() - 1
}

fn triple_out(p: [f64; 3]) -> Value {
    json!(p.map(bits))
}

fn triple_in(v: &Value) -> Option<[f64; 3]> {
    Some([float(&v[0])?, float(&v[1])?, float(&v[2])?])
}

fn keys_out(keys: &[(i64, f64, bool)]) -> Value {
    keys.iter()
        .map(|(t, x, linear)| json!([t, bits(*x), linear]))
        .collect()
}

fn keys_in(v: &Value) -> Option<Keys> {
    v.as_array()?
        .iter()
        .map(|k| Some((k[0].as_i64()?, float(&k[1])?, k[2].as_bool()?)))
        .collect()
}

fn path_out(path: &Path) -> Value {
    path.iter().map(|axis| keys_out(axis)).collect()
}

fn path_in(v: &Value) -> Option<Path> {
    Some([keys_in(&v[0])?, keys_in(&v[1])?, keys_in(&v[2])?])
}

fn ear_out(ear: &Ear) -> Value {
    match ear {
        Ear::Camera { at, right } => json!({"at": triple_out(*at), "right": triple_out(*right)}),
        Ear::Item { path, yaw, offset } => {
            json!({"path": path_out(path), "yaw": keys_out(yaw), "offset": bits(*offset)})
        }
    }
}

fn ear_in(v: &Value) -> Option<Ear> {
    Some(if v["path"].is_null() {
        Ear::Camera {
            at: triple_in(&v["at"])?,
            right: triple_in(&v["right"])?,
        }
    } else {
        Ear::Item {
            path: path_in(&v["path"])?,
            yaw: keys_in(&v["yaw"])?,
            offset: float(&v["offset"])?,
        }
    })
}

fn air_out(air: &Air) -> Value {
    json!({
        "lowpass": air.lowpass.map(|l| json!({"near": bits(l.near), "far": bits(l.far),
            "from": bits(l.from), "to": bits(l.to)})),
        "send": air.send.map(|s| json!({"bus": s.bus, "near": bits(s.near), "far": bits(s.far),
            "from": bits(s.from), "to": bits(s.to)})),
    })
}

fn air_in(v: &Value) -> Option<Air> {
    let lowpass = match &v["lowpass"] {
        Value::Null => None,
        l => Some(Lowpass {
            near: float(&l["near"])?,
            far: float(&l["far"])?,
            from: float(&l["from"])?,
            to: float(&l["to"])?,
        }),
    };
    let send = match &v["send"] {
        Value::Null => None,
        s => Some(Send {
            bus: s["bus"].as_u64()? as usize,
            near: float(&s["near"])?,
            far: float(&s["far"])?,
            from: float(&s["from"])?,
            to: float(&s["to"])?,
        }),
    };
    Some(Air { lowpass, send })
}

pub(super) fn emit_out(e: &Emit, placing: &Placing, ears: &mut Vec<Arc<Ear>>) -> Value {
    let (d, c) = (&e.distance, &e.cone);
    json!({
        "id": e.id,
        "distance": {"model": named(&MODELS, d.model), "ref": bits(d.reference),
            "max": bits(d.max), "rolloff": bits(d.rolloff)},
        "cone": {"inner": bits(c.inner), "outer": bits(c.outer), "outer_gain": bits(c.outer_gain)},
        "air": e.air.as_ref().map(air_out),
        "path": path_out(&placing.path),
        "yaw": placing.yaw.as_ref().map(|yaw| keys_out(yaw)),
        "ear": shared(ears, &placing.ear),
    })
}

pub(super) fn emit_in(v: &Value, ears: &[Arc<Ear>]) -> Option<(Emit, Arc<Placing>)> {
    let (d, c) = (&v["distance"], &v["cone"]);
    let placing = Arc::new(Placing {
        path: path_in(&v["path"])?,
        yaw: match &v["yaw"] {
            Value::Null => None,
            yaw => Some(keys_in(yaw)?),
        },
        ear: ears.get(v["ear"].as_u64()? as usize)?.clone(),
    });
    let emit = Emit {
        id: v["id"].as_str()?.to_string(),
        distance: Distance {
            model: valued(&MODELS, &d["model"])?,
            reference: float(&d["ref"])?,
            max: float(&d["max"])?,
            rolloff: float(&d["rolloff"])?,
        },
        cone: Cone {
            inner: float(&c["inner"])?,
            outer: float(&c["outer"])?,
            outer_gain: float(&c["outer_gain"])?,
        },
        place: placing.place(),
        air: match &v["air"] {
            Value::Null => None,
            air => Some(air_in(air)?),
        },
    };
    Some((emit, placing))
}

pub(super) fn ears_out(ears: &[Arc<Ear>]) -> Value {
    ears.iter().map(|ear| ear_out(ear)).collect()
}

pub(super) fn ears_in(v: &Value) -> Option<Vec<Arc<Ear>>> {
    let ears = v.as_array().into_iter().flatten();
    ears.map(|ear| ear_in(ear).map(Arc::new)).collect()
}

fn zone_out(z: &Zone) -> Value {
    json!({"min": triple_out(z.min), "max": triple_out(z.max), "bus": z.bus,
        "gain": bits(z.gain), "fade": bits(z.fade)})
}

fn zone_in(v: &Value) -> Option<Zone> {
    Some(Zone {
        min: triple_in(&v["min"])?,
        max: triple_in(&v["max"])?,
        bus: v["bus"].as_u64()? as usize,
        gain: float(&v["gain"])?,
        fade: float(&v["fade"])?,
    })
}

pub(super) fn spatial_out(spatial: &BTreeMap<String, Spatial>) -> Value {
    let mut lists: Vec<Arc<[Zone]>> = Vec::new();
    let strips: Map<String, Value> = (spatial.iter())
        .map(|(strip, s)| {
            let doppler = (s.doppler).map(|d| json!({"c": bits(d.c), "scale": bits(d.scale)}));
            let zones = shared(&mut lists, &s.zones);
            (strip.clone(), json!({"doppler": doppler, "zones": zones}))
        })
        .collect();
    let zones: Vec<Vec<Value>> = (lists.iter())
        .map(|list| list.iter().map(zone_out).collect())
        .collect();
    json!({"zones": zones, "strips": strips})
}

pub(super) fn spatial_in(v: &Value) -> Option<BTreeMap<String, Spatial>> {
    let lists: Vec<Arc<[Zone]>> = (v["zones"].as_array().into_iter().flatten())
        .map(|list| list.as_array()?.iter().map(zone_in).collect())
        .collect::<Option<_>>()?;
    (v["strips"].as_object().into_iter().flatten())
        .map(|(strip, s)| {
            let doppler = match &s["doppler"] {
                Value::Null => None,
                d => Some(Doppler {
                    c: float(&d["c"])?,
                    scale: float(&d["scale"])?,
                }),
            };
            let zones = lists.get(s["zones"].as_u64()? as usize)?.clone();
            Some((strip.clone(), Spatial { doppler, zones }))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mix::{Bus, Gain, Mix, Planted, Player, Source, Strip};
    use crate::FLICKS;

    fn bus(id: &str, out: Option<usize>) -> Bus {
        Bus {
            id: id.into(),
            gain_db: 0.0,
            pan: 0.0,
            mute: false,
            processors: Vec::new(),
            out,
            sends: Vec::new(),
            duck: None,
        }
    }

    fn passing_kart_heard_by_a_turning_hero(source: &Arc<Source>) -> Mix {
        let moving = |from: f64, to: f64| vec![(0, from, true), (FLICKS, to, false)];
        let still = |at: f64| vec![(0, at, false)];
        let placing = Arc::new(Placing {
            path: [moving(-30.0, 30.0), still(0.1), still(-5.0)],
            yaw: Some(moving(10.0, 200.0)),
            ear: Arc::new(Ear::Item {
                path: [still(0.0), still(0.3), moving(0.0, 2.0)],
                yaw: moving(180.0, 90.0),
                offset: 1.6,
            }),
        });
        let strip = Strip {
            id: "engine".into(),
            source: source.clone(),
            start: 0,
            r#in: 0,
            out: 2 * FLICKS,
            rate: (1, 1),
            ramp: None,
            gain: Gain::Db(-3.0),
            pan: 0.0,
            fade_in: None,
            fade_out: None,
            looped: false,
            span: FLICKS,
            bus: 1,
            disabled: Vec::new(),
            emitter: Some(Emit {
                id: "kart".into(),
                distance: Distance {
                    model: Model::Exponential,
                    reference: 2.0,
                    max: 90.0,
                    rolloff: 0.7,
                },
                cone: Cone {
                    inner: 60.0,
                    outer: 200.0,
                    outer_gain: 0.2,
                },
                place: placing.place(),
                air: Some(Air {
                    lowpass: Some(Lowpass::default()),
                    send: Some(Send::to(0)),
                }),
            }),
            synth: None,
        };
        let buses = vec![bus("cave", Some(1)), bus("master", None)];
        let mut mix = Mix::new(48_000, vec![strip], buses).unwrap();
        mix.places.insert("kart".into(), placing);
        let cave = Zone {
            min: [-10.0, -1.0, -8.0],
            max: [10.0, 4.0, 1.0],
            bus: 0,
            gain: 0.5,
            fade: 1.5,
        };
        let spatial = Spatial {
            doppler: Some(Doppler {
                c: 343.0,
                scale: 0.9,
            }),
            zones: Arc::new([cave]),
        };
        mix.spatial.insert("engine".into(), spatial);
        mix
    }

    fn rows_and_samples(mix: Mix) -> (Value, Vec<u32>) {
        let mut player = Player::new(Arc::new(mix), Planted::default());
        player.seek(0);
        let mut out = vec![0f32; 2 * 48_000];
        player.read(&mut out);
        let rows = player.rows(0, &[(0, FLICKS)]);
        (rows, out.iter().map(|s| s.to_bits()).collect())
    }

    #[test]
    fn a_placed_strip_read_back_from_its_plan_gives_the_same_rows_and_samples() {
        let hum: Vec<f32> = (0..96_000)
            .map(|i| (i % 97) as f32 / 194.0 - 0.25)
            .collect();
        let source = Arc::new(Source {
            rate: 48_000,
            channels: 1,
            samples: hum.into(),
            loop_region: None,
        });
        let original = passing_kart_heard_by_a_turning_hero(&source);
        let plan = crate::plan::write(&original, &|_| Some("hum".into())).unwrap();
        let plan: Value = serde_json::from_str(&plan.to_string()).unwrap();
        let back = crate::plan::read(&plan, &|_| Some(source.clone())).unwrap();
        let (want, heard) = rows_and_samples(original);
        let (got, played) = rows_and_samples(back);
        let rows = want.as_array().unwrap();
        assert_eq!(rows.len(), 375, "one row a block of the second");
        for key in ["pitch", "gain", "pan", "sends"] {
            assert!(
                rows.iter().any(|r| r[key] != rows[0][key]),
                "{key} changes as the kart passes"
            );
        }
        assert!(heard.iter().any(|s| *s != 0), "the kart is heard");
        assert_eq!(got, want);
        let first = heard.iter().zip(&played).position(|(a, b)| a != b);
        assert_eq!(first, None, "the first sample that differs");
    }
}
