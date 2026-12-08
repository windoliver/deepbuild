use std::sync::{Arc, Mutex};

use deep_canvas_media::emitter::{Cone, Distance};
use deep_canvas_media::mix::{Bus, Emit, Gain, Mix, Place, Planted, Player, Source, Strip, BLOCK};
use sha2::{Digest, Sha256};

const RATE: i64 = 48_000;
const TEN_MINUTES: i64 = 600 * RATE;

type Reads = Arc<Mutex<Option<(i64, i64)>>>;

fn noise_second() -> Arc<Source> {
    let mut state = 0x2139_0001u32;
    let samples: Vec<f32> = (0..2 * RATE as usize)
        .map(|_| {
            state = state.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (f64::from(state >> 8) / f64::from(1u32 << 24) * 0.8 - 0.4) as f32
        })
        .collect();
    Arc::new(Source { rate: RATE, channels: 2, samples: samples.into(), loop_region: None })
}

fn player_of_one_strip_and_a_bare_master(reads: Reads) -> Player {
    let source = noise_second();
    let span = source.duration() * 660;
    let place = move |t: i64| {
        let mut seen = reads.lock().unwrap();
        *seen = Some(match *seen {
            Some((lo, hi)) => (lo.min(t), hi.max(t)),
            None => (t, t),
        });
        Place { source: [0.0, 0.0, -1.0], forward: [0.0, 0.0, 1.0], listener: [0.0; 3], right: [1.0, 0.0, 0.0] }
    };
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
        looped: true,
        span,
        bus: 0,
        disabled: Vec::new(),
        emitter: Some(Emit {
            id: "bed".into(),
            distance: Distance::default(),
            cone: Cone::default(),
            place: Arc::new(place),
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
    Player::new(Arc::new(Mix::new(RATE, vec![strip], vec![master]).unwrap()), Planted::default())
}

fn hash_of_one_second(player: &mut Player) -> String {
    let mut out = vec![0f32; 2 * RATE as usize];
    player.read(&mut out);
    let mut h = Sha256::new();
    for x in &out {
        h.update(x.to_le_bytes());
    }
    format!("{:x}", h.finalize())
}

fn hash_playing_from_zero_to_ten_minutes() -> String {
    let mut player = player_of_one_strip_and_a_bare_master(Arc::new(Mutex::new(None)));
    player.seek(0);
    let mut skipped = vec![0f32; 2 * RATE as usize];
    for _ in 0..600 {
        player.read(&mut skipped);
    }
    hash_of_one_second(&mut player)
}

#[test]
fn a_seek_to_ten_minutes_in_a_mix_with_no_processors_renders_one_block_and_sounds_as_playing_from_zero() {
    let reads: Reads = Arc::new(Mutex::new(None));
    let mut player = player_of_one_strip_and_a_bare_master(reads.clone());
    let step = player.mix.step();
    player.seek(TEN_MINUTES);
    let (lo, hi) = reads.lock().unwrap().expect("the seek renders the block it lands on");
    let blocks = (hi - lo) / (BLOCK * step);
    assert_eq!(blocks, 1, "the seek to 10 minutes rendered {blocks} blocks");
    let sought = hash_of_one_second(&mut player);
    assert_eq!(sought, hash_playing_from_zero_to_ten_minutes(), "the samples after the seek differ from playing from 0");
}
