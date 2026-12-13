use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use deep_canvas::ops;
use deep_canvas_media::emitter::{Cone, Distance};
use deep_canvas_media::mix::{Bus, Emit, Gain, Mix, Place, Planted, Player, Source, Strip};
use deep_canvas_media::FLICKS;
use sha2::{Digest, Sha256};

const RATE: i64 = 48_000;
const TEN_MINUTES: i64 = 600 * RATE;
const ONE_SECOND: usize = RATE as usize;

fn looped_tone_source() -> Arc<Source> {
    let samples: Vec<f32> = (0..RATE)
        .flat_map(|i| {
            let v = (0.1 * ops::sin(ops::TAU * 997.0 * i as f64 / RATE as f64)) as f32;
            [v, v]
        })
        .collect();
    Arc::new(Source {
        rate: RATE,
        channels: 2,
        samples: samples.into(),
        loop_region: None,
    })
}

fn mix_of_one_strip_silent_until_ten_minutes(place_reads: Arc<AtomicUsize>) -> Arc<Mix> {
    let source = looped_tone_source();
    let out = source.duration();
    let strip = Strip {
        id: "tone".into(),
        source,
        start: 0,
        r#in: 0,
        out,
        rate: (1, 1),
        ramp: None,
        gain: Gain::Db(0.0),
        pan: 0.0,
        fade_in: None,
        fade_out: None,
        looped: true,
        span: 660 * FLICKS,
        bus: 0,
        disabled: vec![(0, 600 * FLICKS)],
        emitter: Some(Emit {
            id: "tone".into(),
            distance: Distance::default(),
            cone: Cone::default(),
            place: Arc::new(move |_| {
                place_reads.fetch_add(1, Ordering::SeqCst);
                Place {
                    source: [0.0, 0.0, -1.0],
                    forward: [0.0, 0.0, 1.0],
                    listener: [0.0, 0.0, 0.0],
                    right: [1.0, 0.0, 0.0],
                }
            }),
            air: None,
        }),
        synth: None,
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
    Arc::new(Mix::new(RATE, vec![strip], vec![master]).unwrap())
}

fn hash_of(samples: &[f32]) -> String {
    let mut h = Sha256::new();
    for x in samples {
        h.update(x.to_le_bytes());
    }
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

fn hash_of_next_second(player: &mut Player) -> String {
    let mut out = vec![0f32; 2 * ONE_SECOND];
    player.read(&mut out);
    hash_of(&out)
}

#[test]
fn a_seek_to_ten_minutes_in_a_mix_without_processors_renders_only_the_block_it_lands_on() {
    let place_reads = Arc::new(AtomicUsize::new(0));
    let mut player = Player::new(
        mix_of_one_strip_silent_until_ten_minutes(place_reads.clone()),
        Planted::default(),
    );
    place_reads.store(0, Ordering::SeqCst);
    player.seek(TEN_MINUTES);
    let blocks = place_reads.load(Ordering::SeqCst) / 2;
    assert_eq!(blocks, 1, "the seek to 10 minutes rendered {blocks} blocks");
}

#[test]
fn a_seek_to_ten_minutes_sounds_the_same_as_playing_from_zero() {
    let mut played = Player::new(
        mix_of_one_strip_silent_until_ten_minutes(Arc::new(AtomicUsize::new(0))),
        Planted::default(),
    );
    played.seek(0);
    let mut skipped = vec![0f32; 2 * ONE_SECOND];
    for _ in 0..600 {
        played.read(&mut skipped);
    }
    let from_zero = hash_of_next_second(&mut played);

    let mut sought = Player::new(
        mix_of_one_strip_silent_until_ten_minutes(Arc::new(AtomicUsize::new(0))),
        Planted::default(),
    );
    sought.seek(TEN_MINUTES);
    let after_seek = hash_of_next_second(&mut sought);

    assert_ne!(
        from_zero,
        hash_of(&vec![0f32; 2 * ONE_SECOND]),
        "the second after 10 minutes is silent"
    );
    assert_eq!(after_seek, from_zero);
}
