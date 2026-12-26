use std::ops::Range;
use std::path::Path;

use deep_canvas::timecode;
use deep_codecs::hdr_video::{self, Color, Planes, PAPER_WHITE_NITS};
use deep_codecs::{Caps, ENCODE_TOOL};
use serde_json::{json, Value};

use super::feed::Part;
use super::fidelity::{failed, issue, next_frame, stream};
use super::frames::{transfer, Run, Sink};
use super::tools::{self, Tool};
use super::{hex, Job, Shard};
use crate::hub::Hub;

const PROBE_SIZE: [u16; 2] = [512, 64];
const PROBE_PATCHES: usize = 32;
const PROBE_WITHIN: f64 = 2.0;

pub(super) fn is_wide(job: &Job) -> bool {
    job.color != "bt709" || job.bit_depth != 8
}

fn unsupported(field: &str, why: String) -> Value {
    json!({"outcome": "refused", "code": "export.color_unsupported", "field": field, "why": why})
}

pub(super) fn mastering(job: &Job) -> Option<(f64, f64)> {
    let given = |key: &str, default: f64| match job.mastering.get(key) {
        None => Some(default),
        Some(v) => v.as_f64(),
    };
    let (max, min) = (given("max_nits", 1000.0)?, given("min_nits", 0.001)?);
    let shaped = job.mastering.is_null() || job.mastering.is_object();
    (shaped && min > 0.0 && max > min).then_some((max, min))
}

pub(super) fn refused(job: &Job, doc: &Value, tool: Option<&Tool>) -> Option<Value> {
    let Some(color) = Color::named(&job.color) else {
        return Some(unsupported(
            "video.color",
            format!(
                "no export color {}: bt709, display_p3, bt2020_pq or bt2020_hlg",
                job.color
            ),
        ));
    };
    if !matches!(job.bit_depth, 8 | 10) {
        return Some(unsupported(
            "video.bit_depth",
            format!("bit_depth is 8 or 10, not {}", job.bit_depth),
        ));
    }
    if job.codec != "hevc" {
        return Some(unsupported(
            "video.codec",
            format!(
                "color {} at {} bits is written as HEVC; {} writes BT.709 at 8 bits",
                job.color, job.bit_depth, job.codec
            ),
        ));
    }
    if color.hdr() && job.bit_depth != 10 {
        return Some(unsupported(
            "video.bit_depth",
            format!("{} is written at 10 bits, never through 8", job.color),
        ));
    }
    if mastering(job).is_none() {
        return Some(unsupported(
            "video.mastering",
            "mastering takes max_nits above min_nits, both above 0".into(),
        ));
    }
    if !matches!(tool.map(|t| &t.run), Some(tools::Run::Own(_))) {
        return Some(unsupported(
            "tool",
            format!(
                "color {} is written by the build's own encode tool only",
                job.color
            ),
        ));
    }
    if !deep_canvas_scene3d::scene::has_3d(doc) {
        return Some(
            json!({"outcome": "refused", "code": "not_3d", "why": format!("a {} export draws a 3D scene's frames, and this document has none", job.color)}),
        );
    }
    None
}

fn floats(bytes: &[u8]) -> Vec<f32> {
    bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|w| f32::from_le_bytes(*w))
        .collect()
}

fn psnr(a: &[u16], b: &[u16], peak: f64) -> f64 {
    let n = a.len().max(1) as f64;
    let mse = a
        .iter()
        .zip(b)
        .map(|(x, y)| (f64::from(*x) - f64::from(*y)).powi(2))
        .sum::<f64>()
        / n;
    match mse == 0.0 {
        true => f64::INFINITY,
        false => 10.0 * (peak * peak / mse).log10(),
    }
}

fn samples(buf: &[u8], depth: u32) -> Vec<u16> {
    match depth > 8 {
        true => buf
            .as_chunks::<2>()
            .0
            .iter()
            .map(|b| u16::from_le_bytes(*b))
            .collect(),
        false => buf.iter().map(|b| u16::from(*b)).collect(),
    }
}

fn tags_of(colr: &Value) -> Value {
    json!({"primaries": colr["primaries"], "transfer": colr["transfer"], "matrix": colr["matrix"]})
}

fn tag_mismatch(color: Color, colr: &Value) -> Option<Value> {
    let [p, t, m] = color.tags();
    let expected = json!({"primaries": p, "transfer": t, "matrix": m});
    let actual = tags_of(colr);
    let limited = colr["full_range"] == json!(false);
    (actual != expected || !limited).then(|| {
        json!({"outcome": "failed", "code": "export.color_tag_mismatch", "expected": expected, "actual": actual,
            "issues": [{"check": "export.color", "code": "export.color_tag_mismatch", "severity": "error", "frame": null,
                "expected": expected, "actual": actual, "range": if limited { "tv" } else { "pc" },
                "what": format!("the delivery's colr reads {actual} in {} range: {} is nclx {p}-{t}-{m} in tv range", if limited { "tv" } else { "pc" }, color.name())}]})
    })
}

pub(super) struct Ctx<'a> {
    pub job: &'a Job,
    pub doc: &'a Value,
    pub shards: &'a [Shard],
    pub frames: Range<i64>,
    pub rate: (u32, u32),
    pub out: &'a Path,
    pub temp: &'a Path,
    pub audio: &'a Path,
    pub hz: u32,
    pub tc: &'a timecode::Timecode,
    pub tc_start: u64,
    pub scratch: &'a Path,
}

struct Drawn {
    hashes: Vec<String>,
    max_cll: f64,
    max_fall: f64,
}

impl Hub<'_> {
    fn wide_planes(
        &mut self,
        doc: &Value,
        (k, t): (i64, i64),
        size: [u16; 2],
        color: Color,
        depth: u32,
    ) -> Result<(Planes, (f64, f64)), Value> {
        let (layers, _) = self
            .layers3d(doc, t, size)
            .map_err(|u| json!({"code": u.code, "path": u.path, "t": t, "frame": k}))?;
        self.unfailed(k)?;
        if layers.size != size.map(u32::from) {
            return Err(
                json!({"code": "export_size", "size": size, "drawn": layers.size,
                "why": "the scene's frames drew at another size than the export's"}),
            );
        }
        let px = size.map(usize::from);
        Ok(match color.hdr() {
            true => {
                let rgba = floats(&layers.color);
                (
                    Planes::of_linear(&rgba, px, color),
                    hdr_video::light_of_frame(&rgba),
                )
            }
            false => (
                Planes::of_toned(&layers.toned, px, color, depth),
                (0.0, 0.0),
            ),
        })
    }

    fn wide_frames(
        &mut self,
        c: &Ctx,
        sink: &mut Sink,
        run: &Run,
        size: [u16; 2],
        color: Color,
    ) -> Result<Drawn, Value> {
        let depth = c.job.bit_depth as u32;
        let mut drawn = Drawn {
            hashes: Vec::new(),
            max_cll: 0.0,
            max_fall: 0.0,
        };
        self.media.handed = Some(Vec::new());
        for shard in c.shards {
            for k in shard.frames.clone() {
                let (planes, (max, mean)) =
                    self.wide_planes(c.doc, (k, k * shard.frame), size, color, depth)?;
                let bytes = planes.semi_planar(depth);
                let hash = hex(blake3::hash(&bytes).as_bytes());
                drawn.hashes.push(hash.clone());
                drawn.max_cll = drawn.max_cll.max(max);
                drawn.max_fall = drawn.max_fall.max(mean);
                let key = k == shard.frames.start || run.chapters.contains(&k);
                self.sink_push(sink, &shard.frames, k, &bytes, size, key, run)?;
                let row = json!({"frame": k, "blake3": hash});
                self.media.handed.get_or_insert_with(Vec::new).push(row);
            }
            self.sink_end_shard(sink)?;
        }
        Ok(drawn)
    }

    fn wide_join(&mut self, c: &Ctx, sink: Sink, clli: Value) -> Result<Value, Value> {
        let Sink::Parts {
            tool,
            done,
            encoder,
            ..
        } = sink
        else {
            return Err(json!({"code": "no_writer", "target": "video"}));
        };
        let sound = c.audio.exists().then(|| {
            json!({"path": c.audio, "sample_rate": c.hz, "channels": 2, "codec": c.job.audio_codec})
        });
        let ask = json!({"op": "export.join", "parts": done, "out": c.temp, "audio": sound, "clli": clli,
            "timecode": {"start_frame": c.tc_start, "drop_frame": c.tc.drop > 0, "rate": c.tc.nominal}});
        let (reply, pid) = self.media_job(ENCODE_TOOL, ask);
        if reply.get("frames").is_none() {
            return Err(json!({"code": "writer_failed", "target": "video", "reply": reply}));
        }
        let (name, version) = tool.name_version();
        Ok(
            json!({"name": name, "version": version, "hardware": encoder["hardware"],
            "quality_floor": encoder["quality_floor"], "process": {"pid": pid, "role": ENCODE_TOOL},
            "library": {"name": encoder["name"], "version": encoder["version"]}, "audio": reply["audio"]}),
        )
    }

    fn wide_probe(&mut self, c: &Ctx, color: Color) -> Result<Value, Value> {
        let depth = c.job.bit_depth as u32;
        let [w, h] = PROBE_SIZE.map(usize::from);
        let peak = match color {
            Color::Bt2020Pq => mastering(c.job).map_or(1000.0, |m| m.0),
            Color::Bt2020Hlg => hdr_video::HLG_PEAK_NITS,
            _ => PAPER_WHITE_NITS,
        };
        let patch = |x: usize| (x * PROBE_PATCHES / w) as f64 / (PROBE_PATCHES - 1) as f64;
        let planes = match color.hdr() {
            true => {
                let rgba: Vec<f32> = (0..w * h)
                    .flat_map(|i| {
                        let v = (peak * patch(i % w) / PAPER_WHITE_NITS) as f32;
                        [v, v, v, 1.0]
                    })
                    .collect();
                Planes::of_linear(&rgba, [w, h], color)
            }
            false => {
                let rgba: Vec<u8> = (0..w * h)
                    .flat_map(|i| {
                        let v = (255.0 * patch(i % w)).round() as u8;
                        [v, v, v, 255]
                    })
                    .collect();
                Planes::of_toned(&rgba, [w, h], color, depth)
            }
        };
        let path = c.scratch.join("probe.mp4");
        let ask = transfer(
            json!({"op": "export.part", "codec": c.job.codec, "rate": [c.rate.0, c.rate.1], "size": PROBE_SIZE,
                "quality": "master", "keyframe_interval": c.job.keyframe_interval}),
            c.job,
        );
        let stale = self.media.encoder_stale.clone();
        let mut part = Part::open(
            self.encode_tool()?,
            ask,
            path.clone(),
            0,
            1,
            false,
            stale,
            None,
        )?;
        part.push(self.encode_tool()?, 0, &planes.semi_planar(depth), true)?;
        part.finish(self.encode_tool()?)?;
        let mut worker = self.fresh_decoder(&Caps::default())?;
        let head = stream(&mut worker, &path, "luma", None)?;
        let mut buf = Vec::new();
        next_frame(&mut worker, &mut buf).map_err(|e| {
            failed(
                "export.color",
                vec![issue(
                    "export.color",
                    None,
                    format!("the probe doesn't decode: {e}"),
                )],
            )
        })?;
        let _ = worker.hear();
        if let Some(mismatch) = tag_mismatch(color, &head["video"]["colr"]) {
            return Err(mismatch);
        }
        let decoded = samples(&buf, depth);
        let max = match decoded.len() == w * h {
            false => f64::INFINITY,
            true => (0..PROBE_PATCHES)
                .map(|k| {
                    let (x0, x1) = (k * w / PROBE_PATCHES + 4, (k + 1) * w / PROBE_PATCHES - 4);
                    let rows = h / 4..3 * h / 4;
                    let at = |y: usize, x: usize| y * w + x;
                    let n = ((x1 - x0) * rows.len()) as f64;
                    let mean = |p: &[u16]| {
                        rows.clone()
                            .flat_map(|y| (x0..x1).map(move |x| at(y, x)))
                            .map(|i| f64::from(p[i]))
                            .sum::<f64>()
                            / n
                    };
                    (mean(&decoded) - mean(&planes.y)).abs()
                })
                .fold(0.0, f64::max),
        };
        if max > PROBE_WITHIN {
            return Err(failed(
                "export.color",
                vec![issue(
                    "export.color",
                    None,
                    format!("the probe's {PROBE_PATCHES} patches decode up to {max:.2} code values from what was encoded, more than {PROBE_WITHIN}"),
                )],
            ));
        }
        Ok(
            json!({"tags": {"nclx": color.tags(), "range": "tv"}, "max_error": max, "patches": PROBE_PATCHES,
            "depth": depth}),
        )
    }

    fn wide_read(
        &mut self,
        c: &Ctx,
        color: Color,
        size: [u16; 2],
        drawn: &Drawn,
    ) -> Result<Value, Value> {
        let depth = c.job.bit_depth as u32;
        let bytes = std::fs::metadata(c.temp).map(|m| m.len()).unwrap_or(0);
        let caps = Caps {
            max_bytes: bytes.max(Caps::default().max_bytes),
            ..Caps::default()
        };
        let mut worker = self.fresh_decoder(&caps)?;
        let head = stream(&mut worker, c.temp, "luma", None)?;
        let mut sound = vec![0u8; head["audio"]["bytes"].as_u64().unwrap_or(0) as usize];
        if !sound.is_empty() && !worker.take(&mut sound) {
            return Err(json!({"outcome": "failed", "code": "delivery_unread",
                "what": "the decode worker ended in the sound"}));
        }
        let v = &head["video"];
        if let Some(mismatch) = tag_mismatch(color, &v["colr"]) {
            return Err(mismatch);
        }
        let mut issues = Vec::new();
        if v["depth"].as_u64() != Some(u64::from(depth)) {
            issues.push(issue(
                "export.color",
                None,
                format!("the delivery is coded at {} bits, not {depth}", v["depth"]),
            ));
        }
        if color == Color::Bt2020Pq {
            let (max, min) = mastering(c.job).unwrap_or((1000.0, 0.001));
            let m = &v["light"]["mastering"];
            let near = |got: &Value, want: f64| {
                got.as_f64()
                    .is_some_and(|g| (g - want).abs() <= want * 1e-3 + 1e-4)
            };
            if !near(&m["max_nits"], max) || !near(&m["min_nits"], min) {
                issues.push(issue(
                    "export.color",
                    None,
                    format!("the delivery's mdcv reads {m}, not {max} to {min} cd/m²"),
                ));
            }
            let content = &v["light"]["content"];
            let cll = content["max_cll"].as_f64();
            if cll.is_none_or(|n| (n - drawn.max_cll.round().min(65_535.0)).abs() > 0.5) {
                issues.push(issue(
                    "export.color",
                    None,
                    format!(
                        "the delivery's clli reads {content}, not MaxCLL {:.0}",
                        drawn.max_cll
                    ),
                ));
            }
        }
        let floor = super::rules::quality_floor(&c.job.quality).unwrap_or(40.0);
        let peak = f64::from((1u32 << depth) - 1);
        let mut buf = Vec::new();
        let (mut worst, mut read) = (f64::INFINITY, 0usize);
        for k in c.frames.clone() {
            match next_frame(&mut worker, &mut buf) {
                Ok(_) => {}
                Err(e) => {
                    issues.push(issue(
                        "export.fidelity",
                        Some(k),
                        format!("frame {k} doesn't decode: {e}"),
                    ));
                    break;
                }
            }
            read += 1;
            let frame = c.shards.first().map_or(1, |s| s.frame);
            let (planes, _) = self.wide_planes(c.doc, (k, k * frame), size, color, depth)?;
            let got = samples(&buf, depth);
            let p = psnr(&got, &planes.y, peak);
            worst = worst.min(p);
            if got.len() != planes.y.len() || p < floor {
                issues.push(issue(
                    "export.fidelity",
                    Some(k),
                    format!(
                        "frame {k} decodes at {p:.2} dB of luma PSNR, under the {floor} dB floor"
                    ),
                ));
            }
        }
        let _ = worker.hear();
        let want = (c.frames.end - c.frames.start) as usize;
        if read != want || v["frames"].as_u64() != Some(want as u64) {
            issues.push(issue(
                "export.fidelity",
                None,
                format!(
                    "the delivery holds {} frames and {read} decode, not the receipt's {want}",
                    v["frames"]
                ),
            ));
        }
        if !issues.is_empty() {
            return Err(failed("export.delivery", issues));
        }
        Ok(
            json!({"check": "export.fidelity", "reader": "decode worker", "frames": read, "psnr_y": worst,
            "floor": floor, "depth": depth, "light": v["light"], "tags": tags_of(&v["colr"])}),
        )
    }

    pub(super) fn export_wide(
        &mut self,
        c: Ctx,
        mut sink: Sink,
        run: &Run,
    ) -> Result<Value, Value> {
        let color = Color::named(&c.job.color)
            .ok_or_else(|| json!({"code": "export.color_unsupported"}))?;
        let size = c
            .job
            .size
            .or_else(|| super::doc_size(c.doc))
            .unwrap_or([1, 1]);
        let drawn = self.wide_frames(&c, &mut sink, run, size, color)?;
        let clli = (color == Color::Bt2020Pq).then(|| json!([drawn.max_cll, drawn.max_fall]));
        let encoder = self.wide_join(&c, sink, clli.clone().unwrap_or(Value::Null))?;
        let probe = self.wide_probe(&c, color)?;
        let fidelity = self.wide_read(&c, color, size, &drawn)?;
        if let Err(e) = std::fs::rename(c.temp, c.out) {
            let _ = std::fs::remove_file(c.temp);
            return Err(json!({"code": "export_unwritable", "why": e.to_string()}));
        }
        let count = c.frames.end - c.frames.start;
        let frame = c.shards.first().map_or(0, |s| s.frame);
        let mut receipt = json!({
            "target": "video",
            "size": size,
            "frame_rate": [c.rate.0, c.rate.1],
            "frames": count,
            "duration": count * frame,
            "frame_hashes": drawn.hashes,
            "timecode": {"start": self.label(c.tc, c.tc_start), "last": self.label(c.tc, c.tc_start + count.max(1) as u64 - 1), "drop_frame": c.job.drop_frame},
            "encoder": encoder,
            "handoff": "copy",
            "purpose": "delivery",
            "shards": c.shards.len(),
            "color": color.name(),
            "bit_depth": c.job.bit_depth,
            "color_probe": probe,
            "fidelity": fidelity,
        });
        if color == Color::Bt2020Pq {
            let (max, min) = mastering(c.job).unwrap_or((1000.0, 0.001));
            receipt["mastering"] = json!({"max_nits": max, "min_nits": min});
            receipt["content_light"] =
                json!({"max_cll": drawn.max_cll.round(), "max_fall": drawn.max_fall.round()});
        }
        Ok(receipt)
    }
}
