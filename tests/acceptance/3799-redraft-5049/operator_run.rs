use std::collections::BTreeMap;

use deep_canvas_effects::check::read_and_check;
use deep_canvas_effects::fx;
use deep_canvas_effects::interp::{self, Env, Image};
use serde_json::{Map, Value};

pub const SIDE: u32 = 16;
pub const IMAGE_SEED: u64 = 0x3799_5049_0000_0016;

pub struct Seeded(u64);

impl Seeded {
    pub fn new(seed: u64) -> Seeded {
        Seeded(seed)
    }

    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    pub fn unit(&mut self) -> f64 {
        (self.next_u64() >> 11) as f64 / (1u64 << 53) as f64
    }
}

pub fn fnv1a(bytes: impl IntoIterator<Item = u8>) -> u64 {
    bytes.into_iter().fold(0xcbf2_9ce4_8422_2325, |h, b| {
        (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
    })
}

pub fn seeded_premultiplied_image() -> Image {
    let mut rng = Seeded::new(IMAGE_SEED);
    let mut img = Image::new(SIDE, SIDE);
    for px in img.px.iter_mut() {
        let alpha = rng.unit();
        *px = [
            alpha * rng.unit(),
            alpha * rng.unit(),
            alpha * rng.unit(),
            alpha,
        ];
    }
    img
}

pub fn run_operator(
    graph: &Value,
    params: &Map<String, Value>,
    seed: u32,
    src: &Image,
) -> Result<Image, String> {
    let baked = fx::baked(graph, params);
    let checked = read_and_check(&baked).map_err(|e| format!("refused at check: {e:?}"))?;
    let by_path: BTreeMap<String, Value> =
        params.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
    let env = Env {
        t: 0.0,
        seed,
        clip: [0.0; 16],
        inverse_clip: [0.0; 16],
        eye: [0.0; 4],
        inputs: interp::inputs(&checked, &by_path, &BTreeMap::new()),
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

pub fn mask_hex(mask: &[bool]) -> String {
    mask.chunks(4)
        .map(|c| {
            let nibble = c
                .iter()
                .enumerate()
                .fold(0u32, |n, (i, &on)| n | (u32::from(on) << (3 - i)));
            char::from_digit(nibble, 16).expect("a nibble")
        })
        .collect()
}

pub fn mask_from_hex(hex: &str) -> Vec<bool> {
    hex.chars()
        .flat_map(|c| {
            let nibble = c.to_digit(16).expect("a hex digit");
            (0..4).map(move |i| nibble & (1 << (3 - i)) != 0)
        })
        .collect()
}

pub fn hash_of_pixels_where(img: &Image, mask: &[bool]) -> String {
    let bytes = img
        .px
        .iter()
        .zip(mask)
        .filter(|(_, &on)| on)
        .flat_map(|(p, _)| p.iter().flat_map(|v| v.to_bits().to_le_bytes()));
    format!("{:016x}", fnv1a(bytes))
}
