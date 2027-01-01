use std::collections::BTreeMap;
use std::sync::Arc;

use serde_json::{json, Value};

use crate::delay::{DelaySpec, PitchSpec};
use crate::duck::Duck;
use crate::dynamics::{CompressorSpec, LimiterSpec, Makeup};
use crate::eq;
use crate::mix::{Bus, BusSend, Curve, Fade, Gain, Mix, Proc, ProcKind, Ramp, Source, Strip};
use crate::reverb;
use crate::shape::{CrushSpec, ModulateSpec, ShaperSpec};
use crate::synth::preset::Curve as ShaperCurve;

mod placed;

fn bits(x: f64) -> Value {
    json!(x.to_bits())
}

fn float(v: &Value) -> Option<f64> {
    v.as_u64().map(f64::from_bits)
}

const BANDS: [(eq::Type, &str); 8] = [
    (eq::Type::Lowpass, "lowpass"),
    (eq::Type::Highpass, "highpass"),
    (eq::Type::Bandpass, "bandpass"),
    (eq::Type::Lowshelf, "lowshelf"),
    (eq::Type::Highshelf, "highshelf"),
    (eq::Type::Peaking, "peaking"),
    (eq::Type::Notch, "notch"),
    (eq::Type::Allpass, "allpass"),
];
const FADES: [(Curve, &str); 3] = [
    (Curve::Linear, "linear"),
    (Curve::EqualPower, "equal_power"),
    (Curve::Exp, "exp"),
];
const SHAPES: [(ShaperCurve, &str); 3] = [
    (ShaperCurve::Tanh, "tanh"),
    (ShaperCurve::SoftClip, "soft_clip"),
    (ShaperCurve::Fold, "fold"),
];

fn named<T: PartialEq + Copy>(table: &[(T, &'static str)], value: T) -> &'static str {
    table
        .iter()
        .find(|(v, _)| *v == value)
        .map_or("", |(_, n)| n)
}

fn valued<T: Copy>(table: &[(T, &'static str)], name: &Value) -> Option<T> {
    let name = name.as_str()?;
    table.iter().find(|(_, n)| *n == name).map(|(v, _)| *v)
}

fn fade_out(f: &Option<Fade>) -> Value {
    f.map_or(
        Value::Null,
        |f| json!({"length": f.length, "curve": named(&FADES, f.curve)}),
    )
}

fn fade_in(v: &Value) -> Option<Option<Fade>> {
    if v.is_null() {
        return Some(None);
    }
    Some(Some(Fade {
        length: v["length"].as_i64()?,
        curve: valued(&FADES, &v["curve"])?,
    }))
}

fn kind_out(k: &ProcKind) -> Value {
    match k {
        ProcKind::Eq(bands) => json!({"bands": bands.iter().map(|b| json!({
            "type": named(&BANDS, b.kind), "freq": bits(b.freq), "q": bits(b.q), "gain": bits(b.gain)})).collect::<Vec<_>>()}),
        ProcKind::Reverb(s) => json!({"decay": bits(s.decay), "size": bits(s.size),
            "damping": bits(s.damping), "mix": bits(s.mix)}),
        ProcKind::Compressor(s, key) => {
            json!({"threshold": bits(s.threshold), "knee": bits(s.knee),
            "ratio": bits(s.ratio), "attack": bits(s.attack), "release": bits(s.release), "key": key,
            "makeup": match s.makeup { Makeup::Db(d) => bits(d), Makeup::Auto => json!("auto") }})
        }
        ProcKind::Limiter(s) => json!({"ceiling": bits(s.ceiling), "lookahead": bits(s.lookahead),
            "release": bits(s.release), "oversample": s.oversample}),
        ProcKind::Delay(s) => {
            json!({"time": bits(s.time), "feedback": bits(s.feedback), "mix": bits(s.mix)})
        }
        ProcKind::Pitch(s) => json!({"semitones": bits(s.semitones), "window": bits(s.window)}),
        ProcKind::Shaper(s) => json!({"curve": named(&SHAPES, s.curve), "drive": bits(s.drive),
            "mix": bits(s.mix), "oversample": s.oversample}),
        ProcKind::Crush(s) => {
            json!({"bits": s.bits, "hold_hz": bits(s.hold_hz), "mix": bits(s.mix)})
        }
        ProcKind::Modulate(s) => json!({"wow_hz": bits(s.wow_hz), "flutter_hz": bits(s.flutter_hz),
            "depth": bits(s.depth), "seed": s.seed}),
    }
}

fn kind_in(name: &str, v: &Value) -> Option<ProcKind> {
    let n = |k: &str| float(&v[k]);
    Some(match name {
        "eq" => ProcKind::Eq(
            v["bands"]
                .as_array()?
                .iter()
                .map(|b| {
                    Some(eq::Band {
                        kind: valued(&BANDS, &b["type"])?,
                        freq: float(&b["freq"])?,
                        q: float(&b["q"])?,
                        gain: float(&b["gain"])?,
                    })
                })
                .collect::<Option<_>>()?,
        ),
        "reverb" => ProcKind::Reverb(reverb::Spec {
            decay: n("decay")?,
            size: n("size")?,
            damping: n("damping")?,
            mix: n("mix")?,
        }),
        "compressor" => ProcKind::Compressor(
            CompressorSpec {
                threshold: n("threshold")?,
                knee: n("knee")?,
                ratio: n("ratio")?,
                attack: n("attack")?,
                release: n("release")?,
                makeup: match &v["makeup"] {
                    Value::String(_) => Makeup::Auto,
                    d => Makeup::Db(float(d)?),
                },
            },
            v["key"].as_u64().map(|k| k as usize),
        ),
        "limiter" => ProcKind::Limiter(LimiterSpec {
            ceiling: n("ceiling")?,
            lookahead: n("lookahead")?,
            release: n("release")?,
            oversample: v["oversample"].as_u64()? as u32,
        }),
        "delay" => ProcKind::Delay(DelaySpec {
            time: n("time")?,
            feedback: n("feedback")?,
            mix: n("mix")?,
        }),
        "pitch" => ProcKind::Pitch(PitchSpec {
            semitones: n("semitones")?,
            window: n("window")?,
        }),
        "shaper" => ProcKind::Shaper(ShaperSpec {
            curve: valued(&SHAPES, &v["curve"])?,
            drive: n("drive")?,
            mix: n("mix")?,
            oversample: v["oversample"].as_u64()? as u32,
        }),
        "crush" => ProcKind::Crush(CrushSpec {
            bits: v["bits"].as_u64()? as u8,
            hold_hz: n("hold_hz")?,
            mix: n("mix")?,
        }),
        "modulate" => ProcKind::Modulate(ModulateSpec {
            wow_hz: n("wow_hz")?,
            flutter_hz: n("flutter_hz")?,
            depth: n("depth")?,
            seed: v["seed"].as_str()?.to_string(),
        }),
        _ => return None,
    })
}

fn strip_out(s: &Strip, name: &dyn Fn(&Arc<Source>) -> Option<String>) -> Result<Value, String> {
    if s.synth.is_some() {
        return Err(s.id.clone());
    }
    Ok(json!({
        "id": s.id, "source": name(&s.source).ok_or_else(|| s.id.clone())?,
        "start": s.start, "in": s.r#in, "out": s.out, "rate": [s.rate.0, s.rate.1],
        "ramp": s.ramp.map(|r| json!({"to": [r.to.0, r.to.1], "over": r.over, "exp": r.exp})),
        "gain": match &s.gain {
            Gain::Db(d) => bits(*d),
            Gain::Keys(k) => k.iter().map(|(t, d, l)| json!([t, bits(*d), l])).collect(),
        },
        "pan": bits(s.pan), "fade_in": fade_out(&s.fade_in), "fade_out": fade_out(&s.fade_out),
        "looped": s.looped, "span": s.span, "bus": s.bus,
        "disabled": s.disabled.iter().map(|(a, b)| json!([a, b])).collect::<Vec<_>>(),
    }))
}

fn pair(v: &Value) -> Option<(i64, i64)> {
    Some((v[0].as_i64()?, v[1].as_i64()?))
}

fn strip_in(v: &Value, source: &dyn Fn(&str) -> Option<Arc<Source>>) -> Option<Strip> {
    Some(Strip {
        id: v["id"].as_str()?.to_string(),
        source: source(v["source"].as_str()?)?,
        start: v["start"].as_i64()?,
        r#in: v["in"].as_i64()?,
        out: v["out"].as_i64()?,
        rate: pair(&v["rate"])?,
        ramp: match &v["ramp"] {
            Value::Null => None,
            r => Some(Ramp {
                to: pair(&r["to"])?,
                over: r["over"].as_i64()?,
                exp: r["exp"].as_bool()?,
            }),
        },
        gain: match &v["gain"] {
            Value::Array(keys) => Gain::Keys(
                keys.iter()
                    .map(|k| Some((k[0].as_i64()?, float(&k[1])?, k[2].as_bool()?)))
                    .collect::<Option<_>>()?,
            ),
            d => Gain::Db(float(d)?),
        },
        pan: float(&v["pan"])?,
        fade_in: fade_in(&v["fade_in"])?,
        fade_out: fade_in(&v["fade_out"])?,
        looped: v["looped"].as_bool()?,
        span: v["span"].as_i64()?,
        bus: v["bus"].as_u64()? as usize,
        disabled: v["disabled"]
            .as_array()?
            .iter()
            .map(pair)
            .collect::<Option<_>>()?,
        emitter: None,
        synth: None,
    })
}

fn bus_out(b: &Bus) -> Value {
    json!({
        "id": b.id, "gain": bits(b.gain_db), "pan": bits(b.pan), "mute": b.mute, "out": b.out,
        "processors": b.processors.iter().map(|p| json!({"id": p.id, "kind": p.kind.name(),
            "every": p.every, "budget": p.budget, "spec": kind_out(&p.kind)})).collect::<Vec<_>>(),
        "sends": b.sends.iter().map(|s| json!({"id": s.id, "to": s.to, "gain": bits(s.gain_db),
            "pre": s.pre})).collect::<Vec<_>>(),
        "duck": b.duck.as_ref().map(|d| {
            let (spans, depth, [attack, hold, release]) = d.parts();
            json!({"spans": spans.iter().map(|(s, e)| json!([s, e])).collect::<Vec<_>>(),
                "depth": bits(depth), "attack": attack, "hold": hold, "release": release})
        }),
    })
}

fn bus_in(v: &Value) -> Option<Bus> {
    Some(Bus {
        id: v["id"].as_str()?.to_string(),
        gain_db: float(&v["gain"])?,
        pan: float(&v["pan"])?,
        mute: v["mute"].as_bool()?,
        processors: (v["processors"].as_array()?.iter())
            .map(|p| {
                Some(Proc {
                    id: p["id"].as_str()?.to_string(),
                    kind: kind_in(p["kind"].as_str()?, &p["spec"])?,
                    every: p["every"].as_i64()?,
                    budget: p["budget"].as_u64().map(|b| b as usize),
                })
            })
            .collect::<Option<_>>()?,
        out: v["out"].as_u64().map(|o| o as usize),
        sends: (v["sends"].as_array()?.iter())
            .map(|s| {
                Some(BusSend {
                    id: s["id"].as_str()?.to_string(),
                    to: s["to"].as_u64()? as usize,
                    gain_db: float(&s["gain"])?,
                    pre: s["pre"].as_bool()?,
                })
            })
            .collect::<Option<_>>()?,
        duck: match &v["duck"] {
            Value::Null => None,
            d => Some(Duck::of_parts(
                d["spans"]
                    .as_array()?
                    .iter()
                    .map(pair)
                    .collect::<Option<_>>()?,
                float(&d["depth"])?,
                [
                    d["attack"].as_i64()?,
                    d["hold"].as_i64()?,
                    d["release"].as_i64()?,
                ],
            )),
        },
    })
}

pub fn write(mix: &Mix, name: &dyn Fn(&Arc<Source>) -> Option<String>) -> Result<Value, String> {
    let (mut strips, mut ears) = (Vec::new(), Vec::new());
    for s in &mix.strips {
        let mut strip = strip_out(s, name)?;
        if let Some(e) = &s.emitter {
            let placing = mix.places.get(&e.id).ok_or_else(|| s.id.clone())?;
            strip["emitter"] = placed::emit_out(e, placing, &mut ears);
        }
        strips.push(strip);
    }
    Ok(json!({"rate": mix.rate, "strips": strips,
        "buses": mix.buses.iter().map(bus_out).collect::<Vec<_>>(),
        "ears": placed::ears_out(&ears), "spatial": placed::spatial_out(&mix.spatial)}))
}

pub fn read(plan: &Value, source: &dyn Fn(&str) -> Option<Arc<Source>>) -> Result<Mix, String> {
    let list = |k: &str| plan[k].as_array().ok_or(format!("the mix plan's {k}"));
    let ears = placed::ears_in(&plan["ears"]).ok_or("the mix plan's ears")?;
    let (mut strips, mut places) = (Vec::new(), BTreeMap::new());
    for s in list("strips")? {
        let unread = || format!("the mix plan's strip {}", s["id"]);
        let mut strip = strip_in(s, source).ok_or_else(unread)?;
        if !s["emitter"].is_null() {
            let (emit, placing) = placed::emit_in(&s["emitter"], &ears).ok_or_else(unread)?;
            places.insert(emit.id.clone(), placing);
            strip.emitter = Some(emit);
        }
        strips.push(strip);
    }
    let buses = (list("buses")?.iter())
        .map(|b| bus_in(b).ok_or(format!("the mix plan's bus {}", b["id"])))
        .collect::<Result<_, _>>()?;
    let rate = plan["rate"].as_i64().ok_or("the mix plan's rate")?;
    let mut mix = Mix::new(rate, strips, buses)?;
    mix.spatial = placed::spatial_in(&plan["spatial"]).ok_or("the mix plan's spatial")?;
    mix.places = places;
    Ok(mix)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mix::{Layout, Planted, Player, Samples};
    use crate::FLICKS;

    fn ints(n: usize) -> Vec<i16> {
        let mut x: u32 = 294;
        (0..2 * n)
            .map(|_| {
                x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                ((x >> 16) as i16) / 4
            })
            .collect()
    }

    fn mix_of(source: Arc<Source>) -> Mix {
        let second = FLICKS;
        let strip = |id: &str, start: i64, bus: usize, looped: bool| Strip {
            id: id.into(),
            source: source.clone(),
            start,
            r#in: second / 10,
            out: second / 2,
            rate: (3, 2),
            ramp: (!looped).then_some(Ramp {
                to: (1, 2),
                over: second / 4,
                exp: true,
            }),
            gain: match looped {
                true => Gain::Keys(vec![
                    (0, f64::NEG_INFINITY, true),
                    (second / 2, -3.0, false),
                ]),
                false => Gain::Db(-6.5),
            },
            pan: if looped { -0.25 } else { 0.4 },
            fade_in: Some(Fade {
                length: second / 50,
                curve: Curve::Exp,
            }),
            fade_out: looped.then_some(Fade {
                length: second / 40,
                curve: Curve::Linear,
            }),
            looped,
            span: if looped { 2 * second } else { second / 2 },
            bus,
            disabled: vec![(second, second + second / 8)],
            emitter: None,
            synth: None,
        };
        let proc = |id: &str, kind: ProcKind| Proc {
            id: id.into(),
            kind,
            every: 1,
            budget: None,
        };
        let band = |kind, freq| eq::Band {
            kind,
            freq,
            q: 0.9,
            gain: 4.0,
        };
        let colors = vec![
            proc(
                "tone",
                ProcKind::Eq(vec![
                    band(eq::Type::Lowshelf, 180.0),
                    band(eq::Type::Peaking, 2400.0),
                ]),
            ),
            proc(
                "room",
                ProcKind::Reverb(reverb::Spec {
                    decay: 0.8,
                    size: 0.4,
                    damping: 0.3,
                    mix: 0.25,
                }),
            ),
            proc(
                "echo",
                ProcKind::Delay(DelaySpec {
                    time: 0.11,
                    feedback: 0.3,
                    mix: 0.2,
                }),
            ),
            proc(
                "up",
                ProcKind::Pitch(PitchSpec {
                    semitones: 3.0,
                    window: 0.05,
                }),
            ),
            proc(
                "drive",
                ProcKind::Shaper(ShaperSpec {
                    curve: ShaperCurve::Fold,
                    drive: 5.0,
                    mix: 0.5,
                    oversample: 2,
                }),
            ),
            proc(
                "grit",
                ProcKind::Crush(CrushSpec {
                    bits: 9,
                    hold_hz: 9000.0,
                    mix: 0.3,
                }),
            ),
            proc(
                "tape",
                ProcKind::Modulate(ModulateSpec {
                    wow_hz: 0.6,
                    flutter_hz: 7.0,
                    depth: 12.0,
                    seed: "plan".into(),
                }),
            ),
        ];
        let squeeze = vec![
            proc(
                "squeeze",
                ProcKind::Compressor(
                    CompressorSpec {
                        makeup: Makeup::Auto,
                        ..CompressorSpec::default()
                    },
                    Some(0),
                ),
            ),
            proc(
                "cap",
                ProcKind::Limiter(LimiterSpec {
                    ceiling: -3.0,
                    ..LimiterSpec::default()
                }),
            ),
        ];
        let bus = |id: &str, out, processors, sends, duck| Bus {
            id: id.into(),
            gain_db: -1.5,
            pan: 0.1,
            mute: false,
            processors,
            out,
            sends,
            duck,
        };
        let send = BusSend {
            id: "colors/sends/0".into(),
            to: 1,
            gain_db: -9.0,
            pre: true,
        };
        let duck = Duck::new(
            &[(second / 2, second)],
            -8.0,
            second / 20,
            second / 10,
            second / 5,
            second / 4,
        );
        let buses = vec![
            bus("colors", Some(2), colors, vec![send], None),
            bus("squeezed", Some(2), squeeze, Vec::new(), Some(duck)),
            bus("master", None, Vec::new(), Vec::new(), None),
        ];
        Mix::new(
            48_000,
            vec![strip("bed", 0, 0, true), strip("hit", second / 3, 1, false)],
            buses,
        )
        .unwrap()
    }

    fn played(mix: Mix) -> Vec<f32> {
        let mut player = Player::new(Arc::new(mix), Planted::default());
        player.seek(0);
        let mut out = vec![0f32; 2 * 96_000];
        player.read(&mut out);
        out
    }

    #[test]
    fn a_mix_read_back_from_its_plan_over_held_integers_plays_the_same_samples() {
        let ints = ints(24_000);
        let floats: Vec<f32> = ints.iter().map(|s| f32::from(*s) / 32_768.0).collect();
        let source = |samples: Samples| {
            Arc::new(Source {
                rate: 44_100,
                channels: 2,
                samples,
                loop_region: Some((FLICKS / 5, 2 * FLICKS / 5)),
            })
        };
        let original = mix_of(source(floats.into()));
        let plan = write(&original, &|_| Some("stem".into())).unwrap();
        let plan: Value = serde_json::from_str(&plan.to_string()).unwrap();
        let held = source(Samples::Held {
            bytes: ints.iter().flat_map(|s| s.to_le_bytes()).collect(),
            layout: Layout {
                bits: 16,
                float: false,
                big: false,
                unsigned: false,
            },
        });
        let back = read(&plan, &|name| (name == "stem").then(|| held.clone())).unwrap();
        let (want, got) = (played(original), played(back));
        assert!(want.iter().any(|s| *s != 0.0), "the mix plays sound");
        let first = want
            .iter()
            .zip(&got)
            .position(|(a, b)| a.to_bits() != b.to_bits());
        assert_eq!(first, None, "the first sample that differs");
    }
}
