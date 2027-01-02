use std::collections::{BTreeMap, VecDeque};
use std::sync::Arc;

use deep_canvas_media::mix::{Layout, Planted, Player, Samples, Source};
use deep_canvas_media::{plan, FLICKS};
use serde_json::{json, Value};

pub const KEPT_SECONDS: i64 = 8;

pub const HEAD: usize = 32;

pub fn held(file: &[u8]) -> Result<Vec<u8>, String> {
    let sound = deep_codecs::sound::held(file).map_err(|refusal| refusal["refused"].to_string())?;
    let flags = u32::from(sound.float) | u32::from(sound.big) << 1 | u32::from(sound.unsigned) << 2;
    let (first, end) = match sound.loop_region {
        Some((first, end)) => (first as f64, end as f64),
        None => (-1.0, 0.0),
    };
    let mut blob = Vec::with_capacity(HEAD + sound.bytes.len());
    for word in [sound.rate, sound.channels, u32::from(sound.bits), flags] {
        blob.extend(word.to_le_bytes());
    }
    blob.extend(first.to_le_bytes());
    blob.extend(end.to_le_bytes());
    blob.extend(sound.bytes);
    Ok(blob)
}

#[derive(Default)]
pub struct Kernel {
    sources: BTreeMap<String, Arc<Source>>,
    player: Option<Player>,
    voices: Value,
    rate: i64,
    at: i64,
    kept: VecDeque<(i64, Vec<f32>)>,
    out: Vec<f32>,
}

impl Kernel {
    pub fn source(&mut self, name: &str, mut blob: Vec<u8>) -> Option<()> {
        let word = |at: usize| Some(u32::from_le_bytes(blob.get(at..at + 4)?.try_into().ok()?));
        let frame = |at: usize| Some(f64::from_le_bytes(blob.get(at..at + 8)?.try_into().ok()?));
        let (rate, channels, bits, flags) = (word(0)?, word(4)?, word(8)?, word(12)?);
        let looped = (frame(16)?, frame(24)?);
        let rate = i64::from(rate.max(1));
        let flicks = |frame: f64| (frame as i128 * i128::from(FLICKS) / i128::from(rate)) as i64;
        blob.drain(..HEAD);
        let source = Source {
            rate,
            channels: channels.max(1) as usize,
            samples: Samples::Held {
                bytes: blob,
                layout: Layout {
                    bits: bits as u16,
                    float: flags & 1 != 0,
                    big: flags & 2 != 0,
                    unsigned: flags & 4 != 0,
                },
            },
            loop_region: (looped.0 >= 0.0).then(|| (flicks(looped.0), flicks(looped.1))),
        };
        self.sources.insert(name.to_string(), Arc::new(source));
        Some(())
    }

    pub fn samples(&self, name: &str, from: usize, frames: usize) -> Vec<f32> {
        let Some(source) = self.sources.get(name) else {
            return Vec::new();
        };
        let end = ((from + frames) * source.channels).min(source.samples.count());
        ((from * source.channels).min(end)..end)
            .map(|i| source.samples.at(i))
            .collect()
    }

    pub fn plan(&mut self, text: &[u8]) -> Result<(), String> {
        let mut plan: Value =
            serde_json::from_slice(text).map_err(|e| format!("the mix plan isn't JSON: {e}"))?;
        let mix = plan::read(&plan, &|name| self.sources.get(name).cloned())?;
        self.rate = mix.rate;
        let mut player = Player::new(Arc::new(mix), Planted::default());
        player.seek(0);
        self.player = Some(player);
        self.voices = plan["voices"].take();
        self.at = 0;
        self.kept.clear();
        Ok(())
    }

    pub fn seek(&mut self, sample: i64) {
        if sample == self.at {
            return;
        }
        if let Some(p) = self.player.as_mut() {
            p.seek(sample);
        }
        self.at = sample;
        self.kept.push_back((sample, Vec::new()));
    }

    pub fn render(&mut self, frames: usize) -> &[f32] {
        self.out.clear();
        self.out.resize(2 * frames, 0.0);
        let Some(player) = self.player.as_mut() else {
            return &self.out;
        };
        player.read(&mut self.out);
        if self.kept.is_empty() {
            self.kept.push_back((self.at, Vec::new()));
        }
        if let Some((_, span)) = self.kept.back_mut() {
            span.extend(&self.out);
        }
        self.at += frames as i64;
        let mut over = self
            .kept
            .iter()
            .map(|(_, span)| span.len() / 2)
            .sum::<usize>();
        over = over.saturating_sub((KEPT_SECONDS * self.rate) as usize);
        while let Some((from, span)) = self.kept.front_mut().filter(|_| over > 0) {
            let cut = over.min(span.len() / 2);
            span.drain(..2 * cut);
            *from += cut as i64;
            over -= cut;
            if span.is_empty() && self.kept.len() > 1 {
                self.kept.pop_front();
            }
        }
        &self.out
    }

    pub fn blocks(&self, from: i64, to: i64) -> Option<Value> {
        let player = self.player.as_ref()?;
        let spans = [(from, to)];
        let (mut voiced, mut voices) = (Vec::new(), Vec::new());
        for v in self.voices.as_array().into_iter().flatten() {
            let strip = v["strip"].as_str().unwrap_or_default();
            voiced.push(strip.to_string());
            if let Some(blocks) = player.voice_rows(strip, &spans) {
                let (spawn, occurrence) = (&v["spawn"], &v["occurrence"]);
                voices.push(json!({"spawn": spawn, "occurrence": occurrence, "blocks": blocks}));
            }
        }
        Some(json!({"emitters": player.emitter_rows(&voiced, &spans), "voices": voices}))
    }

    pub fn kept(&self, from: i64, frames: usize) -> Option<Vec<f32>> {
        let mut found = vec![None; frames];
        for (first, span) in &self.kept {
            let at = (*first).max(from);
            let end = (first + (span.len() / 2) as i64).min(from + frames as i64);
            for frame in at..end {
                let i = 2 * (frame - first) as usize;
                found[(frame - from) as usize] = Some([span[i], span[i + 1]]);
            }
        }
        found
            .into_iter()
            .collect::<Option<Vec<[f32; 2]>>>()
            .map(|f| f.concat())
    }
}

#[cfg(target_arch = "wasm32")]
mod wasm {
    use std::cell::RefCell;

    use super::Kernel;

    thread_local! {
        static KERNEL: RefCell<Kernel> = RefCell::new(Kernel::default());
    }

    #[no_mangle]
    pub extern "C" fn deep_sound_alloc(len: usize) -> *mut u8 {
        let mut v = Vec::<u8>::with_capacity(len);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_sound_free(ptr: *mut u8, len: usize) {
        drop(Vec::from_raw_parts(ptr, 0, len));
    }

    fn give(bytes: Vec<u8>, failed: bool) -> u64 {
        let mut b = bytes.into_boxed_slice();
        let (p, n) = (b.as_mut_ptr(), b.len());
        std::mem::forget(b);
        ((p as u64) << 32) | n as u64 | if failed { 1 << 31 } else { 0 }
    }

    fn floats(samples: Vec<f32>) -> Vec<u8> {
        samples.iter().flat_map(|s| s.to_le_bytes()).collect()
    }

    unsafe fn taken(ptr: *mut u8, len: usize) -> Vec<u8> {
        Vec::from_raw_parts(ptr, len, len)
    }

    unsafe fn name_of(ptr: *mut u8, len: usize) -> String {
        String::from_utf8_lossy(&taken(ptr, len)).into_owned()
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_sound_held(file: *mut u8, len: usize) -> u64 {
        match super::held(&taken(file, len)) {
            Ok(blob) => give(blob, false),
            Err(why) => give(why.into_bytes(), true),
        }
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_sound_source(
        name: *mut u8,
        name_len: usize,
        blob: *mut u8,
        blob_len: usize,
    ) -> u32 {
        let name = name_of(name, name_len);
        let blob = taken(blob, blob_len);
        u32::from(
            KERNEL
                .with(|k| k.borrow_mut().source(&name, blob))
                .is_some(),
        )
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_sound_samples(
        name: *mut u8,
        name_len: usize,
        from: u32,
        frames: u32,
    ) -> u64 {
        let name = name_of(name, name_len);
        let samples = KERNEL.with(|k| k.borrow().samples(&name, from as usize, frames as usize));
        give(floats(samples), false)
    }

    #[no_mangle]
    pub unsafe extern "C" fn deep_sound_plan(ptr: *mut u8, len: usize) -> u64 {
        match KERNEL.with(|k| k.borrow_mut().plan(&taken(ptr, len))) {
            Ok(()) => give(Vec::new(), false),
            Err(why) => give(why.into_bytes(), true),
        }
    }

    #[no_mangle]
    pub extern "C" fn deep_sound_seek(sample: f64) {
        KERNEL.with(|k| k.borrow_mut().seek(sample as i64));
    }

    #[no_mangle]
    pub extern "C" fn deep_sound_render(frames: u32) -> *const f32 {
        KERNEL.with(|k| k.borrow_mut().render(frames as usize).as_ptr())
    }

    #[no_mangle]
    pub extern "C" fn deep_sound_blocks(from: f64, to: f64) -> u64 {
        match KERNEL.with(|k| k.borrow().blocks(from as i64, to as i64)) {
            Some(rows) => give(rows.to_string().into_bytes(), false),
            None => give(Vec::new(), true),
        }
    }

    #[no_mangle]
    pub extern "C" fn deep_sound_kept(from: f64, frames: u32) -> u64 {
        match KERNEL.with(|k| k.borrow().kept(from as i64, frames as usize)) {
            Some(samples) => give(floats(samples), false),
            None => give(Vec::new(), true),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn kernel() -> Kernel {
        let mut k = Kernel::default();
        let mut x: u32 = 294;
        let bytes: Vec<u8> = (0..2 * 48_000)
            .flat_map(|_| {
                x = x.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
                (((x >> 16) as i16) / 3).to_le_bytes()
            })
            .collect();
        let mut blob: Vec<u8> = [48_000u32, 2, 16, 0]
            .iter()
            .flat_map(|w| w.to_le_bytes())
            .collect();
        blob.extend((-1f64).to_le_bytes());
        blob.extend(0f64.to_le_bytes());
        blob.extend(bytes);
        k.source("stem", blob).unwrap();
        let zero = 0f64.to_bits();
        let strip = json!({"id": "bed", "source": "stem", "start": 0, "in": 0, "out": FLICKS, "rate": [1, 1],
            "ramp": null, "gain": (-6f64).to_bits(), "pan": zero, "fade_in": null, "fade_out": null,
            "looped": true, "span": 4 * FLICKS, "bus": 0, "disabled": []});
        let master = json!({"id": "master", "gain": zero, "pan": zero, "mute": false, "out": null,
            "processors": [], "sends": [], "duck": null});
        let plan = json!({"rate": 48_000, "strips": [strip], "buses": [master]});
        k.plan(plan.to_string().as_bytes()).unwrap();
        k
    }

    #[test]
    fn a_span_sought_into_and_paused_in_is_kept_as_the_span_played_from_the_start() {
        let mut played = kernel();
        for _ in 0..750 {
            played.render(128);
        }
        let whole = played.kept(48_000, 24_000).unwrap();
        assert!(whole.iter().any(|s| *s != 0.0), "the mix plays sound");
        let mut sought = kernel();
        sought.seek(48_000);
        assert_eq!(sought.kept(48_000, 24_000), None, "a span not yet mixed");
        for _ in 0..100 {
            sought.render(128);
        }
        sought.seek(48_000 + 12_000);
        for _ in 0..100 {
            sought.render(128);
        }
        let part = sought.kept(48_000, 24_000).unwrap();
        let first = whole
            .iter()
            .zip(&part)
            .position(|(a, b)| a.to_bits() != b.to_bits());
        assert_eq!(first, None, "the first sample that differs");
        assert_eq!(
            sought.kept(47_999, 480),
            None,
            "a span that starts before the seek"
        );
        assert_eq!(sought.kept(0, 480), None, "a span before the seek");
        assert_eq!(played.samples("stem", 10, 2).len(), 4);
    }

    #[test]
    fn a_plans_emitters_and_voices_answer_their_block_rows_each_under_its_own_name() {
        let mut k = kernel();
        let bits = f64::to_bits;
        let still = |at: f64| json!([[0, bits(at), false]]);
        let strip = |id: &str, heard_as: &str, metres: f64| {
            json!({"id": id, "source": "stem", "start": 0, "in": 0, "out": FLICKS, "rate": [1, 1],
                "ramp": null, "gain": bits(0.0), "pan": bits(0.0), "fade_in": null, "fade_out": null,
                "looped": false, "span": FLICKS, "bus": 0, "disabled": [],
                "emitter": {"id": heard_as, "air": null, "ear": 0, "yaw": null,
                    "path": [still(metres), still(0.0), still(0.0)],
                    "distance": {"model": "inverse", "ref": bits(1.0), "max": bits(10_000.0), "rolloff": bits(1.0)},
                    "cone": {"inner": bits(360.0), "outer": bits(360.0), "outer_gain": bits(0.0)}}})
        };
        let master = json!({"id": "master", "gain": bits(0.0), "pan": bits(0.0), "mute": false,
            "out": null, "processors": [], "sends": [], "duck": null});
        let ear = json!({"at": [bits(0.0), bits(0.0), bits(0.0)], "right": [bits(1.0), bits(0.0), bits(0.0)]});
        let plan = json!({"rate": 48_000, "buses": [master], "ears": [ear],
            "strips": [strip("engine", "kart", 2.0), strip("horn.0", "horn.0", -4.0)],
            "voices": [{"strip": "horn.0", "spawn": "horn", "occurrence": 3}]});
        k.plan(plan.to_string().as_bytes()).unwrap();
        let block = 128 * FLICKS / 48_000;
        let got = k.blocks(block, 3 * block).unwrap();
        let read = |rows: &Value| -> Vec<(i64, f64, f64)> {
            (rows.as_array().unwrap().iter())
                .map(|r| {
                    let n = |key: &str| r[key].as_f64().unwrap();
                    (r["t"].as_i64().unwrap(), n("gain"), n("pan").round())
                })
                .collect()
        };
        assert_eq!(
            read(&got["emitters"]["kart"]),
            [(block, 0.5, 1.0), (2 * block, 0.5, 1.0)]
        );
        assert_eq!(got["emitters"].as_object().unwrap().len(), 1);
        let voices = got["voices"].as_array().unwrap();
        assert_eq!(voices.len(), 1);
        assert_eq!(
            (&voices[0]["spawn"], &voices[0]["occurrence"]),
            (&json!("horn"), &json!(3))
        );
        assert_eq!(
            read(&voices[0]["blocks"]),
            [(block, 0.25, -1.0), (2 * block, 0.25, -1.0)]
        );
        assert_eq!(Kernel::default().blocks(0, block), None, "no plan is held");
    }
}
