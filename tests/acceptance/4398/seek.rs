use std::sync::Arc;

use deep_canvas_media::mix::{Bus, Gain, Mix, Planted, Player, Proc, ProcKind, Source, Strip};
use deep_canvas_media::shape::ShaperSpec;
use deep_canvas_media::synth::preset::Curve;

const RATE: i64 = 48_000;
const SECONDS: usize = 4;

fn noise_source() -> Arc<Source> {
    let mut state = 0x9E37_79B9u32;
    let samples: Vec<f32> = (0..2 * RATE as usize * SECONDS)
        .map(|_| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (f64::from(state >> 8) / f64::from(1u32 << 24) * 1.6 - 0.8) as f32
        })
        .collect();
    Arc::new(Source { rate: RATE, channels: 2, samples: samples.into(), loop_region: None })
}

fn player_through_shaper(oversample: u32) -> Player {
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
        processors: vec![Proc {
            id: "sat".into(),
            kind: ProcKind::Shaper(ShaperSpec { curve: Curve::Tanh, drive: 18.0, mix: 1.0, oversample }),
            every: 1,
            budget: None,
        }],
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

fn seek_equals_play(oversample: u32) {
    let frames = 3 * RATE as usize;
    let from = 1 * RATE as usize + 20_123;
    let mut player = player_through_shaper(oversample);
    player.seek(0);
    let mut played = vec![0f32; 2 * frames];
    player.read(&mut played);
    player.seek(from as i64);
    let mut sought = vec![0f32; 2 * (frames - from)];
    player.read(&mut sought);
    let straight: Vec<u32> = played[2 * from..].iter().map(|x| x.to_bits()).collect();
    let after_seek: Vec<u32> = sought.iter().map(|x| x.to_bits()).collect();
    let first = straight.iter().zip(&after_seek).position(|(a, b)| a != b);
    assert_eq!(first, None, "oversample {oversample}: first differing sample after the seek");
    assert!(played.iter().any(|x| x.abs() > 0.1));
}

#[test]
fn seeking_mid_stream_through_a_two_times_shaper_is_bit_identical_to_playing_from_zero() {
    seek_equals_play(2);
}

#[test]
fn seeking_mid_stream_through_a_four_times_shaper_is_bit_identical_to_playing_from_zero() {
    seek_equals_play(4);
}

#[test]
fn a_fresh_player_seeking_mid_stream_matches_another_playing_from_zero_through_a_four_times_shaper() {
    let frames = 3 * RATE as usize;
    let from = RATE as usize + 20_123;
    let mut playing = player_through_shaper(4);
    playing.seek(0);
    let mut played = vec![0f32; 2 * frames];
    playing.read(&mut played);
    let mut seeking = player_through_shaper(4);
    seeking.seek(from as i64);
    let mut sought = vec![0f32; 2 * (frames - from)];
    seeking.read(&mut sought);
    let same = played[2 * from..].iter().zip(&sought).all(|(a, b)| a.to_bits() == b.to_bits());
    assert!(same);
}
