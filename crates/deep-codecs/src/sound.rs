use serde_json::{json, Value};

use crate::audio::{self, Codec};
use crate::{flac, refused, wav, Caps};

pub struct Sound {
    pub codec: String,
    pub rate: u32,
    pub channels: u32,
    pub bits: u16,
    pub float: bool,
    pub big: bool,
    pub unsigned: bool,
    pub bytes: Vec<u8>,
    pub loop_region: Option<(u64, u64)>,
}

impl Sound {
    pub fn frames(&self) -> u64 {
        let width = usize::from(self.bits).div_ceil(8) * self.channels.max(1) as usize;
        (self.bytes.len() / width) as u64
    }

    pub fn about(&self) -> Value {
        json!({"codec": self.codec, "sample_rate": self.rate, "channels": self.channels,
            "frames": self.frames(), "bits": self.bits, "float": self.float,
            "decoded_bytes": self.bytes.len(),
            "loop": self.loop_region.map(|(first, end)| json!([first, end]))})
    }
}

fn not_carried(codec: &str) -> Value {
    refused("sound_format", json!({"codec": codec}))
}

fn undecodable(why: String) -> Value {
    refused("undecodable", json!({"why": why}))
}

pub fn held(data: &[u8]) -> Result<Sound, Value> {
    if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WAVE") {
        let w = wav::parse(data).ok_or_else(|| match wav::tag(data) {
            Some(t) if t != 1 && t != 3 => not_carried(&wav::tag_name(t)),
            _ => undecodable("a WAVE file without fmt and data".into()),
        })?;
        return Ok(Sound {
            codec: w.codec(),
            rate: w.rate,
            channels: u32::from(w.channels),
            bits: w.bits,
            float: w.float,
            big: false,
            unsigned: w.bits == 8,
            bytes: w.held(data).to_vec(),
            loop_region: None,
        });
    }
    if data.starts_with(b"fLaC") {
        let w = flac::whole(data).map_err(undecodable)?;
        let width = (w.info.bits as usize).div_ceil(8);
        return Ok(Sound {
            codec: "flac".into(),
            rate: w.info.rate,
            channels: w.info.channels,
            bits: w.info.bits as u16,
            float: false,
            big: false,
            unsigned: false,
            bytes: (w.ints.iter())
                .flat_map(|s| s.to_le_bytes().into_iter().take(width))
                .collect(),
            loop_region: w.loop_region,
        });
    }
    let pcm_file = data.starts_with(b"FORM");
    let t = audio::read(data)
        .ok_or_else(|| not_carried("none"))?
        .map_err(|r| not_carried(r["refused"]["codec"].as_str().unwrap_or("none")))?;
    match t.codec.clone() {
        Ok(Codec::Pcm(p)) if pcm_file => Ok(Sound {
            codec: Codec::Pcm(p).name(),
            rate: t.rate,
            channels: t.channels,
            bits: p.bits,
            float: p.float,
            big: p.big,
            unsigned: p.unsigned,
            bytes: t.packets.concat(),
            loop_region: None,
        }),
        Ok(Codec::Opus) => {
            let (samples, rate, channels) = audio::opus_trimmed(&t).map_err(undecodable)?;
            Ok(Sound {
                codec: "opus".into(),
                rate,
                channels,
                bits: 32,
                float: true,
                big: false,
                unsigned: false,
                bytes: samples.iter().flat_map(|s| s.to_le_bytes()).collect(),
                loop_region: None,
            })
        }
        Ok(codec) => Err(not_carried(&codec.name())),
        Err(name) => Err(not_carried(&name)),
    }
}

pub fn job(data: &[u8], caps: &Caps) -> Value {
    match held(data) {
        Ok(s) if s.frames() > caps.max_duration.saturating_mul(u64::from(s.rate)) => refused(
            "over_cap",
            json!({"cap": "max_duration", "limit": caps.max_duration}),
        ),
        Ok(s) => json!({"sound": s.about()}),
        Err(r) => r,
    }
}
