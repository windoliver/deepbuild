#![allow(dead_code)]

mod base_reverb;

use std::time::Instant;

use deep_canvas_media::reverb::{Reverb, Spec, State};
use serde_json::{json, Value};

const RATE: i64 = 48_000;
const BLOCK: usize = 1024;
const SPEC: Spec = Spec {
    decay: 3.0,
    size: 0.8,
    damping: 0.3,
    mix: 0.5,
};

fn base_spec() -> base_reverb::Spec {
    base_reverb::Spec {
        decay: SPEC.decay,
        size: SPEC.size,
        damping: SPEC.damping,
        mix: SPEC.mix,
    }
}

fn input(frames: usize, from: usize) -> Vec<f32> {
    let mut seed = 0x9e37_79b9_u32.wrapping_add(from as u32);
    let mut v = Vec::with_capacity(frames * 2);
    for i in 0..frames {
        seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        let noise = (seed >> 8) as f32 / (1u32 << 24) as f32 - 0.5;
        let on = (from + i) % (RATE as usize * 20) < RATE as usize * 8;
        let x = if on { noise * 0.5 } else { 0.0 };
        v.push(x);
        v.push(x * 0.8);
    }
    v
}

fn play_ours(r: &mut Reverb, pcm: &mut [f32]) {
    for block in pcm.chunks_mut(BLOCK * 2) {
        r.process(block);
    }
}

fn play_base(r: &mut base_reverb::Reverb, pcm: &mut [f32]) {
    for block in pcm.chunks_mut(BLOCK * 2) {
        r.process(block);
    }
}

fn bits(pcm: &[f32]) -> Vec<u32> {
    pcm.iter().map(|x| x.to_bits()).collect()
}

fn p50(mut v: Vec<f64>) -> f64 {
    v.sort_by(f64::total_cmp);
    v[v.len() / 2]
}

fn number_arrays(v: &Value, at: &str, out: &mut Vec<String>) {
    match v {
        Value::Array(a) => {
            if a.iter().any(Value::is_number) {
                out.push(format!("{at} (an array of {} numbers)", a.len()));
            }
            for (i, x) in a.iter().enumerate() {
                number_arrays(x, &format!("{at}/{i}"), out);
            }
        }
        Value::Object(o) => {
            for (k, x) in o {
                number_arrays(x, &format!("{at}/{k}"), out);
            }
        }
        _ => {}
    }
}

fn first_difference(a: &[f32], b: &[f32]) -> Option<usize> {
    a.iter().zip(b).position(|(x, y)| x.to_bits() != y.to_bits())
}

fn bench(runs: usize, seconds: usize) -> Value {
    let frames = RATE as usize * seconds;
    let source = input(frames, 0);
    let (mut ours, mut base) = (Vec::new(), Vec::new());
    let mut outputs: Vec<Vec<u32>> = Vec::new();
    let mut base_out = Vec::new();
    for _ in 0..runs {
        let mut pcm = source.clone();
        let mut r = Reverb::new(SPEC, RATE);
        let t = Instant::now();
        play_ours(&mut r, &mut pcm);
        ours.push(t.elapsed().as_secs_f64());
        outputs.push(bits(&pcm));
        let mut pcm_b = source.clone();
        let mut b = base_reverb::Reverb::new(base_spec(), RATE);
        let t = Instant::now();
        play_base(&mut b, &mut pcm_b);
        base.push(t.elapsed().as_secs_f64());
        base_out = pcm_b;
    }
    let deterministic = outputs.windows(2).all(|w| w[0] == w[1]);
    let ours_pcm: Vec<f32> = outputs[0].iter().map(|b| f32::from_bits(*b)).collect();
    let (mut diff, mut power) = (0f64, 0f64);
    for (x, y) in ours_pcm.iter().zip(&base_out) {
        diff += (f64::from(*x) - f64::from(*y)).powi(2);
        power += f64::from(*y).powi(2);
    }
    json!({"seconds_of_audio": seconds, "runs": runs, "ours_s": ours, "base_s": base,
           "ours_p50_s": p50(ours.clone()), "base_p50_s": p50(base.clone()),
           "deterministic": deterministic,
           "relative_rms_difference": (diff / power.max(1e-30)).sqrt(),
           "base_rms": (power / base_out.len() as f64).sqrt()})
}

fn checkpoint(iters: usize, planted: bool) -> Value {
    let (before, after) = (RATE as usize * 10, RATE as usize * 5);
    let mut r = Reverb::new(SPEC, RATE);
    let mut pcm = input(before, 0);
    play_ours(&mut r, &mut pcm);
    let mut b = base_reverb::Reverb::new(base_spec(), RATE);
    let mut pcm_b = input(before, 0);
    play_base(&mut b, &mut pcm_b);

    let mut straight = Reverb::new(SPEC, RATE);
    straight.state = r.state.clone();
    let mut rest = input(after, before);
    play_ours(&mut straight, &mut rest);

    let saved = match planted {
        true => r.state.without_tail().to_bytes(),
        false => r.state.to_bytes(),
    };
    let mut failures = Vec::new();
    let mut restored_bytes = Reverb::new(SPEC, RATE);
    match State::from_bytes(&saved) {
        Some(s) => restored_bytes.state = s,
        None => failures.push("State::from_bytes refused the bytes State::to_bytes wrote".to_string()),
    }
    if restored_bytes.state.to_bytes() != r.state.to_bytes() {
        failures.push("the state restored from its bytes writes other bytes than the state it was saved from: its delay lines did not come back bit for bit".to_string());
    }
    let mut again = input(after, before);
    play_ours(&mut restored_bytes, &mut again);
    if let Some(i) = first_difference(&rest, &again) {
        failures.push(format!(
            "playing on from the binary checkpoint differs from playing straight through from sample {i} (frame {}, {:.6} s after the checkpoint): {} against {}",
            i / 2,
            (i / 2) as f64 / RATE as f64,
            again[i],
            rest[i]
        ));
    }
    let as_json = r.state.to_json();
    let mut arrays = Vec::new();
    number_arrays(&as_json, "", &mut arrays);
    if !arrays.is_empty() {
        failures.push(format!(
            "State::to_json still holds JSON number arrays: {}",
            arrays.iter().take(4).cloned().collect::<Vec<_>>().join(", ")
        ));
    }
    let mut from_json = Reverb::new(SPEC, RATE);
    match State::from_json(&as_json) {
        Some(s) => from_json.state = s,
        None => failures.push("State::from_json refused what State::to_json wrote".to_string()),
    }
    let mut via_json = input(after, before);
    play_ours(&mut from_json, &mut via_json);
    if let Some(i) = first_difference(&rest, &via_json) {
        failures.push(format!(
            "playing on from the JSON-carried checkpoint differs from playing straight through from sample {i}"
        ));
    }

    let (mut ser, mut de, mut base_ser, mut base_de) = (vec![], vec![], vec![], vec![]);
    let mut binary_len = 0;
    let mut json_len = 0;
    for _ in 0..iters {
        let t = Instant::now();
        let bytes = std::hint::black_box(r.state.to_bytes());
        ser.push(t.elapsed().as_secs_f64());
        let t = Instant::now();
        std::hint::black_box(State::from_bytes(&bytes));
        de.push(t.elapsed().as_secs_f64());
        binary_len = bytes.len();
        let t = Instant::now();
        let text = std::hint::black_box(serde_json::to_vec(&b.state.to_json()).unwrap());
        base_ser.push(t.elapsed().as_secs_f64());
        let t = Instant::now();
        let parsed: Value = serde_json::from_slice(&text).unwrap();
        std::hint::black_box(base_reverb::State::from_json(&parsed));
        base_de.push(t.elapsed().as_secs_f64());
        json_len = text.len();
    }
    json!({"planted": planted, "failures": failures,
           "binary_bytes": binary_len, "base_json_bytes": json_len,
           "serialize_p50_s": p50(ser), "deserialize_p50_s": p50(de),
           "base_serialize_p50_s": p50(base_ser), "base_deserialize_p50_s": p50(base_de)})
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let n = |i: usize, or: usize| args.get(i).and_then(|s| s.parse().ok()).unwrap_or(or);
    let out = match args.first().map(String::as_str) {
        Some("bench") => bench(n(1, 5), n(2, 600)),
        Some("checkpoint") => checkpoint(n(1, 21), false),
        Some("checkpoint-planted") => checkpoint(n(1, 3), true),
        other => panic!("no command {other:?}"),
    };
    println!("{out}");
}
