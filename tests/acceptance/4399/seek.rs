use std::sync::Arc;

use deep_canvas_media::delay::DelaySpec;
use deep_canvas_media::eq::{Band, Type};
use deep_canvas_media::mix::{Bus, Gain, Mix, Planted, Player, Proc, ProcKind, Source, Strip};
use deep_canvas_media::reverb::Spec;

const RATE: i64 = 48_000;

fn noise_source() -> Arc<Source> {
    let mut state = 0x9E37_79B9u32;
    let samples: Vec<f32> = (0..2 * RATE as usize)
        .map(|_| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (f64::from(state >> 8) / f64::from(1u32 << 24) * 1.6 - 0.8) as f32
        })
        .collect();
    Arc::new(Source { rate: RATE, channels: 2, samples: samples.into(), loop_region: None })
}

fn proc(id: &str, kind: ProcKind) -> Proc {
    Proc { id: id.into(), kind, every: 1, budget: None }
}

fn player_through_reverb_delay_and_eq() -> Player {
    let source = noise_source();
    let span = source.duration();
    let strip = Strip {
        id: "bed".into(),
        source,
        start: 0,
        r#in: 0,
        out: span,
        rate: (1, 1),
        ramp: None,
        gain: Gain::Db(0.0),
        pan: 0.0,
        fade_in: None,
        fade_out: None,
        looped: false,
        span,
        bus: 0,
        disabled: Vec::new(),
        emitter: None,
        synth: None,
    };
    let chain = Bus {
        id: "chain".into(),
        gain_db: 0.0,
        pan: 0.0,
        mute: false,
        processors: vec![
            proc("room", ProcKind::Reverb(Spec { decay: 0.2, size: 1.0, damping: 0.5, mix: 0.5 })),
            proc("echo", ProcKind::Delay(DelaySpec { time: 0.05, feedback: 0.5, mix: 0.5 })),
            proc(
                "tone",
                ProcKind::Eq(vec![
                    Band { kind: Type::Peaking, freq: 1_000.0, q: 1.0, gain: 6.0 },
                    Band { kind: Type::Lowpass, freq: 2_000.0, q: 0.707, gain: 0.0 },
                ]),
            ),
        ],
        out: Some(1),
        sends: Vec::new(),
        duck: None,
    };
    let master = Bus {
        id: "master".into(),
        gain_db: 0.0,
        pan: 0.0,
        mute: false,
        processors: Vec::new(),
        out: None,
        sends: Vec::new(),
        duck: None,
    };
    Player::new(Arc::new(Mix::new(RATE, vec![strip], vec![chain, master]).unwrap()), Planted::default())
}

fn seek_equals_play(from: usize) {
    let frames = 5 * RATE as usize;
    let mut player = player_through_reverb_delay_and_eq();
    player.seek(0);
    let mut played = vec![0f32; 2 * frames];
    player.read(&mut played);
    player.seek(from as i64);
    let mut sought = vec![0f32; 2 * (frames - from)];
    player.read(&mut sought);
    let straight: Vec<u32> = played[2 * from..].iter().map(|x| x.to_bits()).collect();
    let after_seek: Vec<u32> = sought.iter().map(|x| x.to_bits()).collect();
    let first = straight.iter().zip(&after_seek).position(|(a, b)| a != b);
    assert_eq!(first, None, "from {from}: first differing sample after the seek");
    assert!(played.iter().any(|x| x.abs() > 0.1));
    let after_source = &played[2 * RATE as usize..2 * (RATE as usize + RATE as usize / 10)];
    assert!(after_source.iter().any(|x| x.abs() > 1e-3), "the tail is silent, so the seek proves nothing");
}

#[test]
fn seeking_inside_the_noise_through_reverb_delay_and_eq_is_bit_identical_to_playing_from_zero() {
    seek_equals_play(RATE as usize / 2 + 12_345);
}

#[test]
fn seeking_into_the_tail_through_reverb_delay_and_eq_is_bit_identical_to_playing_from_zero() {
    seek_equals_play(RATE as usize + 20_123);
}

#[test]
fn a_fresh_player_seeking_into_the_tail_matches_another_playing_from_zero_through_reverb_delay_and_eq() {
    let frames = 5 * RATE as usize;
    let from = RATE as usize + 7_777;
    let mut playing = player_through_reverb_delay_and_eq();
    playing.seek(0);
    let mut played = vec![0f32; 2 * frames];
    playing.read(&mut played);
    let mut seeking = player_through_reverb_delay_and_eq();
    seeking.seek(from as i64);
    let mut sought = vec![0f32; 2 * (frames - from)];
    seeking.read(&mut sought);
    let same = played[2 * from..].iter().zip(&sought).all(|(a, b)| a.to_bits() == b.to_bits());
    assert!(same);
}
