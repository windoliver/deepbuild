use std::path::Path;

use deep_canvas::document::frame_rate_of;
use deep_canvas::time as clock;
use deep_canvas_export::page::share::{self, Card, Plant, Written};
use deep_canvas_marks::drawn::{self, View};
use deep_canvas_motion::eval::{self, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::{Guard, Job, Span};
use crate::hub::{EvalTime, Hub, Planted};
use crate::time::context_of;

pub(super) struct Shared {
    pub written: Written,
    pub png: Vec<u8>,
    pub receipt: Value,
}

fn on_screen(b: &[f64; 4], [w, h]: [u16; 2]) -> bool {
    let [x, y, bw, bh] = *b;
    bw > 0.0 && bh > 0.0 && x < f64::from(w) && y < f64::from(h) && x + bw > 0.0 && y + bh > 0.0
}

fn camera_at(shown: &Value, t: i64) -> Option<View> {
    let doc = shown.as_object()?;
    let program = Program::compile(doc).ok()?;
    let mut state = program.state();
    program.evaluate(t, Validity::Full, &mut state);
    drawn::camera_of(doc, &eval::items(doc, &program, &state))
}

fn through(view: Option<&View>, b: [f64; 4], scale: f64) -> [f64; 4] {
    let Some(v) = view else { return b };
    let at = |p: f64, i: usize| ((p / scale - v.target[i]) * v.k + v.center[i]) * scale;
    [at(b[0], 0), at(b[1], 1), b[2] * v.k, b[3] * v.k]
}

impl Hub<'_> {
    pub(super) fn share_card(&self, job: &Job, doc: &Value) -> Result<Option<Card>, Value> {
        share::card(doc, &job.share)
    }

    fn share_at(
        &self,
        job: &Job,
        doc: &Value,
        still: &Value,
        frame: i64,
    ) -> Result<(Span, i64), Value> {
        let marker = match still {
            Value::Object(o) => o["marker"].as_str(),
            Value::String(s) if context_of(doc).markers.contains_key(s.as_str()) => {
                Some(s.as_str())
            }
            _ => None,
        };
        if let Some(m) = marker {
            let at = self.marker_at(job, doc, m)?;
            let k = clock::index(clock::film_time(at, 0, frame), frame);
            return Ok((Span::Marker(m.to_string()), k * frame));
        }
        let at = match still {
            Value::String(s) => EvalTime::Literal(s.clone()),
            v => EvalTime::Flicks(v.as_i64().unwrap_or(0)),
        };
        let t = self.resolve_time(&job.doc, &at).map_err(|code| {
            json!({"outcome": "refused", "code": code, "field": "share.still", "still": still})
        })?;
        Ok((
            Span::Still(EvalTime::Flicks(t)),
            clock::index(t, frame) * frame,
        ))
    }

    pub(super) fn share_built(
        &mut self,
        job: &Job,
        doc: &Value,
        card: Card,
        scratch: &Path,
    ) -> Result<Shared, Value> {
        let (p, q) = job
            .frame_rate
            .or_else(|| doc.get("transport").and_then(frame_rate_of))
            .unwrap_or((60, 1));
        let frame = clock::frame_length(p, q)
            .map_err(|why| json!({"code": "bad_rate", "frame_rate": [p, q], "why": why}))?;
        let (range, t) = self.share_at(job, doc, &card.still, frame)?;
        let track = match job.track.is_empty() {
            true => self.track_json(&job.doc),
            false => job.track.clone(),
        };
        let mut form = crate::played::with_track(doc, &track);
        crate::tour::inline(&mut form);
        if !self.planted(Planted::Export(Guard::ShareEmptyStillAllowed)) {
            let shown = crate::played::at(&form, t).into_owned();
            let (_, _, boxes, size, _) = self.page_ids(&form, &shown, t, Some(card.size))?;
            let view = camera_at(&shown, t);
            let frame = [0, 1].map(|i| shown["size"][i].as_f64().unwrap_or(1.0));
            let scale = (f64::from(size[0]) / frame[0]).min(f64::from(size[1]) / frame[1]);
            let seen = |b: &[f64; 4]| on_screen(&through(view.as_ref(), *b, scale), size);
            if !boxes.iter().any(|(_, b)| seen(b)) {
                let secs = t as f64 / deep_canvas::grammar::FLICKS_PER_SECOND as f64;
                return Err(
                    json!({"outcome": "refused", "code": "share_still_empty", "field": "share.still",
                    "t": t, "at": format!("{secs}s"), "still": card.still,
                    "why": format!("the share still at {secs}s ({t} flicks) shows no item of the document on screen")}),
                );
            }
        }
        let frames = scratch.join(".share.frames");
        let _ = std::fs::remove_dir_all(&frames);
        let one = Job {
            doc: job.doc.clone(),
            range,
            size: Some(card.size),
            frame_rate: job.frame_rate,
            codec: "png_seq".into(),
            out: frames.display().to_string(),
            track: job.track.clone(),
            session: job.session.clone(),
            ..Job::default()
        };
        let reply = self.export_doc(&one, doc.clone());
        let png = std::fs::read_dir(&frames)
            .ok()
            .and_then(|mut d| d.next())
            .and_then(Result::ok)
            .and_then(|f| std::fs::read(f.path()).ok());
        let _ = std::fs::remove_dir_all(&frames);
        if reply["outcome"] != "exported" {
            let mut why = reply;
            why["media"] = json!(share::STILL);
            return Err(why);
        }
        let png = png.ok_or_else(|| json!({"code": "export_unwritable", "media": share::STILL}))?;
        let made = if self.planted(Planted::Export(Guard::ShareReadsAiField)) {
            let declared = doc
                .pointer("/data/ai")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            share::made_by(doc, &|sha| declared.iter().any(|d| d == sha))
        } else {
            let named: Vec<String> = crate::extended::hashes(doc, false)
                .into_iter()
                .map(|(_, _, sha)| sha)
                .collect();
            share::made_by(doc, &|sha| named.iter().any(|n| n == sha))
        };
        let plant = Plant {
            relative_image: self.planted(Planted::Export(Guard::ShareRelativeImage)),
            unescaped: self.planted(Planted::Export(Guard::ShareUnescaped)),
        };
        let written = share::written(&card, &made, plant);
        let warnings: Vec<&str> = card
            .url
            .is_none()
            .then_some("share_no_url")
            .into_iter()
            .collect();
        let receipt = json!({
            "still": super::hex(Sha256::digest(&png)),
            "size": card.size,
            "t": t,
            "tags": written.tags,
            "warnings": warnings,
            "model_made": made.iter().map(|m| json!({"sha256": m.sha256, "tool": m.tool, "version": m.version, "model": m.model})).collect::<Vec<_>>(),
        });
        Ok(Shared {
            written,
            png,
            receipt,
        })
    }
}
