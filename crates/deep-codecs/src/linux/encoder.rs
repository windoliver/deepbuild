use std::fs::File;
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::path::PathBuf;

use openh264::encoder::{
    BitRate, Encoder, EncoderConfig, FrameRate, FrameType, IntraFramePeriod, QpRange,
    RateControlMode, VuiConfig,
};
use openh264::formats::YUVSlices;
use openh264::{OpenH264API, Timestamp};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::export::{error, hash_file, pair, text};
use crate::{mov, Job, Planted};

pub const VERSION: &str = "2.7.0";
const FROM: &str = "https://ciscobinary.openh264.org";

type Blob = Option<(&'static str, u64, &'static str)>;

#[cfg(target_arch = "x86_64")]
const BLOB: Blob = Some((
    "libopenh264-2.7.0-linux64.8.so.bz2",
    628_667,
    "44ad0dd2c5af2bac84d26f89f2eb4e268708b8739323d15d33837f7221ce4980",
));
#[cfg(target_arch = "aarch64")]
const BLOB: Blob = Some((
    "libopenh264-2.7.0-linux-arm64.8.so.bz2",
    629_040,
    "74c7a1d02003d80daf2b4bc7bbb02f73e5548debd4c158b495e1f83d80ebd136",
));
#[cfg(not(any(target_arch = "x86_64", target_arch = "aarch64")))]
const BLOB: Blob = None;

pub struct Download {
    pub url: String,
    pub bytes: u64,
    pub sha256: &'static str,
    pub to: PathBuf,
}

pub fn download() -> Option<Download> {
    let (file, bytes, sha256) = BLOB?;
    let home = PathBuf::from(std::env::var_os("HOME")?);
    Some(Download {
        url: format!("{FROM}/{file}"),
        bytes,
        sha256,
        to: home.join(".deepbuild").join("openh264").join(file),
    })
}

impl Download {
    fn packed(&self) -> Result<Vec<u8>, String> {
        let at = self.to.display();
        let packed = std::fs::read(&self.to).map_err(|e| format!("no OpenH264 at {at}: {e}"))?;
        match format!("{:x}", Sha256::digest(&packed)) == self.sha256 {
            true => Ok(packed),
            false => Err(format!(
                "the OpenH264 at {at} isn't the one its download names"
            )),
        }
    }

    pub fn fetched(&self) -> bool {
        self.packed().is_ok()
    }

    fn api(&self) -> Result<OpenH264API, String> {
        let mut library = Vec::new();
        let packed = self.packed()?;
        (bzip2::read::BzDecoder::new(&packed[..]).read_to_end(&mut library))
            .map_err(|e| format!("OpenH264 didn't unpack: {e}"))?;
        let id = std::process::id();
        let path = std::env::temp_dir().join(format!("deepbuild-openh264-{id}.so"));
        std::fs::write(&path, &library).map_err(|e| format!("OpenH264 didn't unpack: {e}"))?;
        let api = OpenH264API::from_blob_path(&path);
        let _ = std::fs::remove_file(&path);
        api.map_err(|e| format!("OpenH264 didn't load: {e}"))
    }
}

fn qp(tier: &str, grain: bool) -> Result<u8, Value> {
    let tiers = [("draft", 26, 22), ("standard", 21, 17), ("master", 16, 12)];
    match tiers.iter().find(|t| t.0 == tier) {
        Some((_, plain, grained)) => Ok(if grain { *grained } else { *plain }),
        None => Err(error(format!("no export quality {tier}"))),
    }
}

pub(crate) struct Part {
    size: [u32; 2],
    timescale: u32,
    ticks: u32,
    first: u64,
    qp: u8,
    out: String,
    tmp: PathBuf,
    file: BufWriter<File>,
    encoder: Encoder,
    sets: [Option<Vec<u8>>; 2],
    sizes: Vec<u32>,
    keys: Vec<bool>,
    chroma: [Vec<u8>; 2],
    done: bool,
}

impl Part {
    pub(crate) fn open(job: &Job, planted: &Planted, first: u64) -> Result<Part, Value> {
        if text(job, "codec")? != "h264" {
            return Err(error("OpenH264 encodes h264 only"));
        }
        let (size, [p, q]) = (pair(job, "size")?, pair(job, "rate")?);
        if size.iter().any(|n| n % 2 == 1) {
            return Err(error("OpenH264 encodes even sizes only"));
        }
        let grain = job.v.get("grain").and_then(Value::as_bool) == Some(true);
        let qp = qp(job.s("quality").unwrap_or("standard"), grain)?;
        let (timescale, ticks) = mov::planted_timescale(p, q, planted);
        let interval = job.v.get("keyframe_interval").and_then(Value::as_u64);
        let config = EncoderConfig::new()
            .skip_frames(false)
            .scene_change_detect(false)
            .rate_control_mode(RateControlMode::Quality)
            .qp(QpRange::new(qp, qp))
            .bitrate(BitRate::from_bps(size[0] * size[1] * 16))
            .max_frame_rate(FrameRate::from_hz(p as f32 / q as f32))
            .intra_frame_period(IntraFramePeriod::from_num_frames(
                interval.unwrap_or(0) as u32
            ))
            .vui(VuiConfig::bt709());
        let api = download()
            .ok_or_else(|| error("no OpenH264 for this processor"))?
            .api()
            .map_err(error)?;
        let encoder = Encoder::with_api_config(api, config).map_err(error)?;
        let out = text(job, "out")?.to_string();
        let tmp = PathBuf::from(format!("{out}.part"));
        let mut file = BufWriter::with_capacity(1 << 20, File::create(&tmp).map_err(error)?);
        let mdat = [0, 0, 0, 1, b'm', b'd', b'a', b't', 0, 0, 0, 0, 0, 0, 0, 0];
        let written =
            (file.write_all(&mov::ftyp(mov::Brand::Mp4))).and_then(|()| file.write_all(&mdat));
        let part = Part {
            size,
            timescale,
            ticks,
            first,
            qp,
            out,
            tmp,
            file,
            encoder,
            sets: [None, None],
            sizes: Vec::new(),
            keys: Vec::new(),
            chroma: [Vec::new(), Vec::new()],
            done: false,
        };
        written.map_err(error)?;
        Ok(part)
    }

    pub(crate) fn format(&self) -> (&'static str, usize) {
        let luma = self.size[0] as usize * self.size[1] as usize;
        ("nv12", luma * 3 / 2)
    }

    pub(crate) fn push(&mut self, k: u64, frame: &[u8], key: bool) -> Result<(), Value> {
        let [w, h] = self.size.map(|n| n as usize);
        let (y, uv) = frame.split_at(w * h);
        let [u, v] = &mut self.chroma;
        u.clear();
        v.clear();
        for pair in uv.as_chunks::<2>().0 {
            u.push(pair[0]);
            v.push(pair[1]);
        }
        if key && !self.sizes.is_empty() {
            self.encoder.force_intra_frame();
        }
        let ms = (k - self.first) * 1000 * u64::from(self.ticks) / u64::from(self.timescale);
        let yuv = YUVSlices::new((y, u, v), (w, h), (w, w / 2, w / 2));
        let coded = (self.encoder.encode_at(&yuv, Timestamp::from_millis(ms))).map_err(error)?;
        let kind = coded.frame_type();
        if !matches!(kind, FrameType::IDR | FrameType::I | FrameType::P) {
            return Err(error(format!("OpenH264 gave no picture for frame {k}")));
        }
        let mut sample = Vec::new();
        for layer in (0..coded.num_layers()).filter_map(|i| coded.layer(i)) {
            for unit in (0..layer.nal_count()).filter_map(|i| layer.nal_unit(i)) {
                let unit = (unit.strip_prefix(&[0, 0, 0, 1]))
                    .or(unit.strip_prefix(&[0, 0, 1]))
                    .unwrap_or(unit);
                let set = match unit.first().map(|b| b & 0x1f) {
                    Some(1 | 5) => {
                        sample.extend((unit.len() as u32).to_be_bytes().iter().chain(unit));
                        continue;
                    }
                    Some(7) => &mut self.sets[0],
                    Some(8) => &mut self.sets[1],
                    _ => continue,
                };
                if set.get_or_insert_with(|| unit.to_vec()) != unit {
                    return Err(error("OpenH264 changed its parameter sets mid-part"));
                }
            }
        }
        self.file.write_all(&sample).map_err(error)?;
        self.sizes.push(sample.len() as u32);
        self.keys.push(kind == FrameType::IDR);
        Ok(())
    }

    pub(crate) fn finish(mut self) -> Result<Value, Value> {
        let [Some(sps), Some(pps)] = &self.sets else {
            return Err(error("OpenH264 gave no parameter sets"));
        };
        let config = [
            &[1, sps[1], sps[2], sps[3], 0xff, 0xe1][..],
            &(sps.len() as u16).to_be_bytes(),
            sps,
            &[1],
            &(pps.len() as u16).to_be_bytes(),
            pps,
        ]
        .concat();
        let layout = mov::Layout {
            fourcc: *b"avc1",
            config: Some(&config),
            size: self.size,
            timescale: self.timescale,
            ticks: self.ticks,
            sizes: self.sizes.clone(),
            keys: Some(self.keys.clone()),
            colr: mov::BT709,
            light: Default::default(),
            shift: 0,
            held: None,
        };
        let at = mov::ftyp(mov::Brand::Mp4).len() as u64;
        let payload: u64 = self.sizes.iter().map(|n| u64::from(*n)).sum();
        let tail = mov::moov(mov::Brand::Mp4, &layout, None, None, at + 16);
        let file = &mut self.file;
        (file.write_all(&tail))
            .and_then(|()| file.seek(SeekFrom::Start(at + 8)))
            .and_then(|_| file.write_all(&(payload + 16).to_be_bytes()))
            .and_then(|()| file.flush())
            .map_err(error)?;
        let keys: Vec<u64> = (self.keys.iter().enumerate())
            .filter(|(_, key)| **key)
            .map(|(i, _)| self.first + i as u64)
            .collect();
        std::fs::rename(&self.tmp, &self.out).map_err(error)?;
        self.done = true;
        let sha = hash_file(std::path::Path::new(&self.out)).map_err(error)?;
        Ok(
            json!({"encoder": {"name": "OpenH264", "version": VERSION, "hardware": false,
            "quality_floor": self.qp}, "frames": self.sizes.len(), "keys": keys, "sha256": sha}),
        )
    }
}

impl Drop for Part {
    fn drop(&mut self) {
        if !self.done {
            let _ = std::fs::remove_file(&self.tmp);
        }
    }
}
