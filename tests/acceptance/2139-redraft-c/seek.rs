use deep_canvas::ops::{sin, TAU};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use deep_canvas_media::emitter::{Cone, Distance};
use deep_canvas_media::mix::{Bus, Emit, Gain, Mix, Place, Planted, Player, Source, Strip};
use deep_canvas_media::FLICKS;
use sha2::{Digest, Sha256};

const RATE: i64 = 48_000;
const TEN_MINUTES: i64 = 10 * 60 * RATE;
const ONE_SECOND_OF_FRAMES: usize = RATE as usize;

fn a_second_of_two_tones() -> Arc<Source> {
    let samples: Vec<f32> = (0..RATE)
        .flat_map(|i| {
            let x = i as f64 / RATE as f64;
            [
                (0.5 * sin(TAU * 997.0 * x)) as f32,
                (0.4 * sin(TAU * 331.0 * x)) as f32,
            ]
        })
        .collect();
    Arc::new(Source {
        rate: RATE,
        channels: 2,
        samples: samples.into(),
        loop_region: None,
    })
}

fn mix_of_one_looped_strip_and_a_master_bus_with_no_processor(
    place_reads: &Arc<AtomicUsize>,
) -> Arc<Mix> {
    let source = a_second_of_two_tones();
    let reads = place_reads.clone();
    let strip = Strip {
        id: "tone".into(),
        out: source.duration(),
        source,
        start: 0,
        r#in: 0,
        rate: (1, 1),
        ramp: None,
        gain: Gain::Db(0.0),
        pan: 0.0,
        fade_in: None,
        fade_out: None,
        looped: true,
        span: 11 * 60 * FLICKS,
        bus: 0,
        disabled: Vec::new(),
        emitter: Some(Emit {
            id: "tone".into(),
            distance: Distance::default(),
            cone: Cone::default(),
            place: Arc::new(move |_t: i64| {
                reads.fetch_add(1, Ordering::SeqCst);
                Place {
                    source: [0.0, 0.0, -2.0],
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
    Arc::new(Mix::new(RATE, vec![strip], vec![master]).expect("the mix builds"))
}

fn sha256_of_the_next_second_read(player: &mut Player) -> String {
    let mut out = vec![0f32; 2 * ONE_SECOND_OF_FRAMES];
    player.read(&mut out);
    let mut hash = Sha256::new();
    for x in &out {
        hash.update(x.to_le_bytes());
    }
    hash.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

fn read_and_discard_ten_minutes(player: &mut Player) {
    let mut out = vec![0f32; 2 * ONE_SECOND_OF_FRAMES];
    for _ in 0..TEN_MINUTES / RATE {
        player.read(&mut out);
    }
}

#[test]
fn a_seek_to_ten_minutes_in_a_mix_with_no_processors_renders_at_most_the_two_blocks_the_end_limiters_lookahead_spans() {
    let place_reads = Arc::new(AtomicUsize::new(0));
    let mut player = Player::new(
        mix_of_one_looped_strip_and_a_master_bus_with_no_processor(&place_reads),
        Planted::default(),
    );
    place_reads.store(0, Ordering::SeqCst);
    player.seek(TEN_MINUTES);
    let reads = place_reads.load(Ordering::SeqCst);
    let blocks = reads / 2;
    assert!(
        (1..=2).contains(&blocks),
        "the seek to 10 minutes rendered {blocks} blocks of 128 samples (the strip's emitter was read {reads} times, at each block's start and end); the issue expects one block, and the ruling accepts two because the master's end limiter looks 240 samples ahead"
    );
}

#[test]
fn a_seek_to_ten_minutes_in_a_mix_with_no_processors_hears_the_samples_a_play_from_zero_hears_by_hash() {
    let place_reads = Arc::new(AtomicUsize::new(0));
    let mix = mix_of_one_looped_strip_and_a_master_bus_with_no_processor(&place_reads);
    let mut played = Player::new(mix.clone(), Planted::default());
    played.seek(0);
    read_and_discard_ten_minutes(&mut played);
    let from_zero = sha256_of_the_next_second_read(&mut played);
    let mut sought = Player::new(mix, Planted::default());
    sought.seek(TEN_MINUTES);
    let from_seek = sha256_of_the_next_second_read(&mut sought);
    assert_eq!(
        from_seek, from_zero,
        "the second heard after a seek to 10 minutes differs from the same second played from 0"
    );
}
