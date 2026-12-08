use std::collections::BTreeMap;

use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::fx::{baked, Named};
use deep_canvas_effects::interp::{self, Env, Image};
use serde_json::{Map, Value};

pub const SIDE: u32 = 16;
pub const IMAGE_SEED: u64 = 0x3799_5049_0000_0001;

pub struct Draws(u64);

impl Draws {
    pub fn new(seed: u64) -> Draws {
        Draws(seed)
    }

    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }

    pub fn unit(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
    }
}

pub fn premultiplied_image() -> Image {
    let mut draws = Draws::new(IMAGE_SEED);
    let mut img = Image::new(SIDE, SIDE);
    for px in img.px.iter_mut() {
        let alpha = match draws.next_u64() % 8 {
            0 => 0.0,
            1 => 1.0,
            _ => f64::from(draws.unit() as f32),
        };
        let mut color = [0.0; 3];
        for c in color.iter_mut() {
            *c = f64::from((alpha * draws.unit()) as f32).min(alpha);
        }
        *px = [color[0], color[1], color[2], alpha];
    }
    img
}

pub fn run_operator(
    n: &Named,
    params: &Map<String, Value>,
    frame_seed: u32,
    src: &Image,
) -> Result<Image, String> {
    let checked = read_and_check(&baked(&n.graph, params))
        .map_err(|e| format!("refused at check: {e:?}"))?;
    let by_name: BTreeMap<String, Value> =
        params.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
    let env = Env {
        t: 0.0,
        seed: frame_seed,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: interp::inputs(&checked, &by_name, &BTreeMap::new()),
        textures: BTreeMap::from([("src".to_string(), src)]),
        normals: [[0.0; 3]; 3],
    };
    interp::pass(&checked, &env, [SIDE, SIDE])
}

pub fn finite_mask(img: &Image) -> Vec<bool> {
    img.px
        .iter()
        .map(|p| p.iter().all(|v| v.is_finite()))
        .collect()
}

pub fn mask_from_hex(hex: &str) -> Vec<bool> {
    hex.chars()
        .flat_map(|ch| {
            let nibble = ch.to_digit(16).expect("a hex digit");
            (0..4).map(move |i| nibble >> i & 1 == 1)
        })
        .collect()
}

pub fn bits_hash_where(img: &Image, mask: &[bool]) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut eat = |bytes: &[u8]| {
        for b in bytes {
            h ^= u64::from(*b);
            h = h.wrapping_mul(0x0000_0100_0000_01B3);
        }
    };
    for (i, (px, keep)) in img.px.iter().zip(mask).enumerate() {
        if *keep {
            eat(&(i as u32).to_le_bytes());
            for v in px {
                eat(&v.to_bits().to_le_bytes());
            }
        }
    }
    format!("{h:016x}")
}
