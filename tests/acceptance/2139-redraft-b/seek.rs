use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use deep_canvas_media::emitter::{Cone, Distance};
use deep_canvas_media::mix::{Bus, Emit, Gain, Mix, Place, Planted, Player, Source, Strip};
use deep_canvas_media::FLICKS;
use sha2::{Digest, Sha256};

const RATE: i64 = 48_000;
const TEN_MINUTES: i64 = 10 * 60 * RATE;

fn one_second_of_stereo_noise() -> Arc<Source> {
    let mut x: u32 = 0x2139_b00b;
    let samples: Vec<f32> = (0..2 * RATE)
        .map(|_| {
            x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            ((x >> 8) as f32 / (1u32 << 24) as f32 - 0.5) * 0.2
        })
        .collect();
    Arc::new(Source {
        rate: RATE,
        channels: 2,
        samples: samples.into(),
        loop_region: None,
    })
}

fn mix_of_one_looped_strip_and_a_bare_master(placed: Arc<AtomicUsize>) -> Arc<Mix> {
    let source = one_second_of_stereo_noise();
    let strip = Strip {
        id: "loop".into(),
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
            id: "loop".into(),
            distance: Distance::default(),
            cone: Cone::default(),
            place: Arc::new(move |_| {
                placed.fetch_add(1, Ordering::SeqCst);
                Place {
                    source: [1.0, 0.0, -2.0],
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

fn blocks_rendered_by_seek(player: &mut Player, placed: &AtomicUsize, sample: i64) -> usize {
    let before = placed.load(Ordering::SeqCst);
    player.seek(sample);
    (placed.load(Ordering::SeqCst) - before) / 2
}

fn hash_of_next_second(player: &mut Player) -> String {
    let mut out = vec![0f32; 2 * RATE as usize];
    player.read(&mut out);
    let bytes: Vec<u8> = out.iter().flat_map(|x| x.to_le_bytes()).collect();
    Sha256::digest(&bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn play_through(player: &mut Player, samples: i64) {
    let mut chunk = vec![0f32; 2 * RATE as usize];
    let mut left = samples;
    while left > 0 {
        let n = left.min(RATE) as usize;
        player.read(&mut chunk[..2 * n]);
        left -= n as i64;
    }
}

#[test]
fn a_seek_to_ten_minutes_in_a_mix_with_no_processors_renders_one_block() {
    let placed = Arc::new(AtomicUsize::new(0));
    let mut player = Player::new(
        mix_of_one_looped_strip_and_a_bare_master(placed.clone()),
        Planted::default(),
    );
    let blocks = blocks_rendered_by_seek(&mut player, &placed, TEN_MINUTES);
    assert_eq!(blocks, 1, "the seek to 10 minutes rendered {blocks} blocks");
}

#[test]
fn a_seek_to_ten_minutes_plays_the_samples_playing_from_zero_plays_by_hash() {
    let placed = Arc::new(AtomicUsize::new(0));
    let mut sought = Player::new(
        mix_of_one_looped_strip_and_a_bare_master(placed.clone()),
        Planted::default(),
    );
    sought.seek(TEN_MINUTES);
    let mut played = Player::new(
        mix_of_one_looped_strip_and_a_bare_master(placed),
        Planted::default(),
    );
    played.seek(0);
    play_through(&mut played, TEN_MINUTES);
    assert_eq!(
        hash_of_next_second(&mut sought),
        hash_of_next_second(&mut played)
    );
}
