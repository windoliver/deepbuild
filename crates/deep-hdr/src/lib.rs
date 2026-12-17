mod bc6h;
mod cube;
mod gainmap;
mod ktx2;
mod openexr;
mod radiance;
mod store;

use std::collections::BTreeSet;

use serde_json::{json, Value};

pub use cube::{cube, FACES};
pub use ktx2::Transcoded;
pub use store::Stored;

pub const DECODED_CAP: u64 = 64 << 20;
pub const READS_SRGB_CURVE: &str = "hdr_reads_srgb_curve";
pub const STORES_8_BYTES: &str = "hdr_stores_8_bytes";
pub const CLAMPS_TO_ONE: &str = "hdr_clamps_to_one";
pub const DWAA_SIZES_FROM_COUNT: &str = "dwaa_sizes_from_count";
pub const GAINMAP_IGNORES_GAMMA: &str = "gainmap_ignores_gamma";
pub const EXR_DROPS_WINDOW_OFFSET: &str = "exr_drops_window_offset";
pub const EXR_DATA_WINDOW_AS_IMAGE: &str = "exr_data_window_as_image";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Radiance,
    OpenExr,
    GainMapJpeg,
    Ktx2,
    Cube,
}

impl Kind {
    pub fn name(self) -> &'static str {
        match self {
            Kind::Radiance => "radiance",
            Kind::OpenExr => "openexr",
            Kind::GainMapJpeg => "gainmap_jpeg",
            Kind::Ktx2 => "ktx2",
            Kind::Cube => "cube",
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct Planted(BTreeSet<String>);

impl Planted {
    pub fn from_names<'a>(names: impl IntoIterator<Item = &'a str>) -> Planted {
        Planted(names.into_iter().map(str::to_string).collect())
    }

    pub fn is(&self, name: &str) -> bool {
        self.0.contains(name)
    }
}

#[derive(Clone, Debug)]
pub struct Limits {
    pub cap: u64,
    pub planted: Planted,
    pub exact: bool,
}

impl Default for Limits {
    fn default() -> Self {
        Limits {
            cap: DECODED_CAP,
            planted: Planted::default(),
            exact: false,
        }
    }
}

impl Limits {
    pub fn exact() -> Limits {
        Limits {
            exact: true,
            ..Limits::default()
        }
    }
}

#[derive(Clone, Debug)]
pub struct Image {
    pub size: [u32; 2],
    pub rgb: Vec<[f32; 3]>,
    pub kind: Kind,
    pub hdr: bool,
    pub dropped: Vec<Value>,
    pub warnings: Vec<Value>,
}

impl Image {
    pub fn texels(&self) -> u64 {
        u64::from(self.size[0]) * u64::from(self.size[1])
    }

    pub fn stored_bytes(&self, planted: &Planted) -> u64 {
        self.texels() * store::bytes_per_texel(planted)
    }

    pub fn max_luminance(&self) -> f64 {
        self.rgb
            .iter()
            .map(|p| luminance(p.map(f64::from)))
            .fold(0.0, f64::max)
    }

    pub fn mean_luminance(&self) -> f64 {
        let [w, h] = self.size;
        let mut sum = 0.0;
        let mut weight = 0.0;
        for y in 0..h {
            let theta = (f64::from(y) + 0.5) / f64::from(h) * std::f64::consts::PI;
            let s = deep_canvas::ops::sin(theta);
            for x in 0..w {
                sum += luminance(self.rgb[(y * w + x) as usize].map(f64::from)) * s;
                weight += s;
            }
        }
        if weight > 0.0 {
            sum / weight
        } else {
            0.0
        }
    }
}

pub fn luminance(p: [f64; 3]) -> f64 {
    0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]
}

pub fn refused(code: &str, extra: Value) -> Value {
    let mut r = json!({"code": code});
    if let (Value::Object(r), Value::Object(e)) = (&mut r, extra) {
        r.extend(e);
    }
    json!({"refused": r})
}

pub fn sniff(bytes: &[u8]) -> Option<Kind> {
    if bytes.starts_with(b"#?") {
        return Some(Kind::Radiance);
    }
    if bytes.starts_with(&[0x76, 0x2f, 0x31, 0x01]) {
        return Some(Kind::OpenExr);
    }
    if bytes.starts_with(&ktx2::MAGIC) && ktx2::is_hdr(bytes) {
        return Some(Kind::Ktx2);
    }
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) && gainmap::is_gainmap(bytes) {
        return Some(Kind::GainMapJpeg);
    }
    None
}

pub fn over_cap(size: [u32; 2], bytes_per_texel: f64, limits: &Limits) -> Option<Value> {
    let bytes = (u64::from(size[0]) * u64::from(size[1])) as f64 * bytes_per_texel;
    (bytes > limits.cap as f64).then(|| {
        refused(
            "over_cap",
            json!({"cap": "max_decoded_bytes", "limit": limits.cap, "bytes": bytes.round() as u64,
                "size": size}),
        )
    })
}

pub fn decode(bytes: &[u8], limits: &Limits) -> Result<Image, Value> {
    let mut image = match sniff(bytes) {
        Some(Kind::Radiance) => radiance::decode(bytes, limits)?,
        Some(Kind::OpenExr) => openexr::decode(bytes, limits)?,
        Some(Kind::GainMapJpeg) => gainmap::decode(bytes, limits)?,
        Some(Kind::Ktx2) => ktx2::decode(bytes, limits)?,
        Some(Kind::Cube) | None => {
            return Err(refused(
                "unreadable",
                json!({"why": "not an HDR format the probe reads"}),
            ))
        }
    };
    if limits.planted.is(CLAMPS_TO_ONE) {
        for p in &mut image.rgb {
            *p = p.map(|v| v.min(1.0));
        }
    }
    finite(&image)?;
    if let Some(r) = over_cap(
        image.size,
        store::bytes_per_texel(&limits.planted) as f64,
        limits,
    ) {
        return Err(r);
    }
    Ok(image)
}

fn finite(image: &Image) -> Result<(), Value> {
    let w = image.size[0].max(1);
    for (i, p) in image.rgb.iter().enumerate() {
        for (c, v) in p.iter().enumerate() {
            let what = if v.is_nan() {
                "nan"
            } else if v.is_infinite() {
                "infinite"
            } else {
                continue;
            };
            let i = i as u32;
            return Err(refused(
                "pixel_invalid",
                json!({"what": what, "x": i % w, "y": i / w, "channel": (["R", "G", "B"][c])}),
            ));
        }
    }
    Ok(())
}

pub fn srgb_to_linear(v: f64) -> f64 {
    deep_canvas::color::srgb_decode(v)
}

pub fn transcode_environment(bytes: &[u8], bc: bool, limits: &Limits) -> Result<Transcoded, Value> {
    match sniff(bytes) {
        Some(Kind::Ktx2) => ktx2::transcode(bytes, bc, limits),
        _ => Err(refused(
            "unreadable",
            json!({"why": "an environment transcodes from an HDR KTX2", "reads": "ktx2"}),
        )),
    }
}
