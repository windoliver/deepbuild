//! #1938: the frames a pixel check reads (canvas primitives: Check input: loop kinds), drawn as
//! render-back draws the revision: a 3D one on this machine's GPU, a 2D one by the CPU raster.
//! Pixels hold on the machine that drew them, so each draw carries the run's environment
//! fingerprint, which a verdict read on another machine compares (`against`); one drawn on a
//! software adapter decides nothing and reads INCONCLUSIVE; with no GPU, or a revision that
//! won't draw, the check is BLOCKED, never passed.

use std::collections::BTreeMap;

use deep_canvas::registry::Frame;
use serde_json::{json, Value};

use crate::hub::{Claim, Hub, Planted};

/// What a pixel check reads on one deliverable.
pub(crate) enum Drawn {
    /// The frames, and the fingerprint of the environment that drew them.
    Frames(Vec<Frame>, String),
    /// Unrun: the row is BLOCKED.
    Blocked(Value),
    /// Pixels that hold on no machine a check can name: the row is INCONCLUSIVE.
    Elsewhere(Value),
    Refused(Value),
}

/// The times a check input's `at_times` names, in flicks, else the start.
pub(crate) fn times(input: &Value) -> Vec<i64> {
    let named: Vec<i64> = input["at_times"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|t| {
            t.as_str()
                .and_then(crate::hub::flicks)
                .or_else(|| t.as_i64())
        })
        .collect();
    if named.is_empty() {
        vec![0]
    } else {
        named
    }
}

/// Linear RGB of straight sRGB-encoded RGBA, alpha 1.
fn linear(rgba: &[u8]) -> Vec<f32> {
    let lut: Vec<f32> = (0..256)
        .map(|c| deep_canvas::color::srgb_decode(f64::from(c) / 255.0) as f32)
        .collect();
    rgba.as_chunks::<4>()
        .0
        .iter()
        .flat_map(|p| {
            [
                lut[p[0] as usize],
                lut[p[1] as usize],
                lut[p[2] as usize],
                1.0,
            ]
        })
        .collect()
}

/// An object-ID target's bytes as each px's pick.
fn ids_of(bytes: &[u8]) -> Vec<u32> {
    bytes
        .as_chunks::<4>()
        .0
        .iter()
        .map(|b| u32::from_le_bytes(*b))
        .collect()
}

impl Hub<'_> {
    /// #1939: the light of `doc`'s kept subject in the 3D frame just drawn of it at `t`, read by
    /// render.exposure's own measure on the reduction its check runs (#2513): `{clipped,
    /// crushed, key_ev}`, readings that pass or fail nothing; `None` where it keeps no subject,
    /// or the frame shows none of it.
    pub(crate) fn light3d(&mut self, doc: &Value, t: i64, size: Option<[u16; 2]>) -> Option<Value> {
        let size = size.unwrap_or_else(|| {
            crate::snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)))
        });
        let own = self.sides3d(doc, t).ok()?.own;
        let doc = own.as_ref().unwrap_or(doc);
        let posed = self.posed3d(doc, (t, t), size).0;
        let doc = posed.as_ref().unwrap_or(doc);
        let look = self.look3(doc).ok()?.look;
        let exposure = deep_play::scene::exposed(doc, look).exposure;
        let whole = self.scenario.planted == Some(Planted::LightFromWholeFrame);
        let short = self.planted(Planted::ReductionLeavesOutLastRows);
        let gpu = self.gpu3()?;
        // Nothing is reduced for a frame that draws none of the subject.
        let picks = deep_canvas_loop::exposure::kept_drawn(doc, &gpu.picks())?;
        let q = deep_canvas_loop::exposure::query((!whole).then_some(picks), exposure);
        let r = deep_canvas_loop::exposure::reading(gpu.light(&q, short)?)?;
        Some(json!({"clipped": r.clipped, "crushed": r.crushed, "key_ev": r.key_ev}))
    }

    /// For each requirement whose check kind reads pixels, each deliverable's frames:
    /// requirement ID → document → what was drawn.
    pub(crate) fn pixel_runs(&mut self, c: &Claim) -> BTreeMap<String, BTreeMap<String, Drawn>> {
        let mut out = BTreeMap::new();
        for r in &c.requirements {
            let kind = r.check["kind"].as_str().unwrap_or_default();
            let draws = self
                .startup
                .sealed
                .check_kind(kind)
                .and_then(|(_, check)| check.frames.map(|(d, _)| d));
            let reads_view = self.startup.sealed.module_of_check(kind).as_deref() == Some("loop");
            if draws.is_none() && !reads_view {
                continue;
            }
            let ts = times(&r.check);
            let mut by_doc = BTreeMap::new();
            for d in &c.deliverables {
                let Some(document) = self.current_of(d).map(|cur| cur.doc.clone()) else {
                    continue;
                };
                let draws = match draws {
                    Some(n) => n,
                    None if !crate::scene3d::finite::ledgered(&document).is_empty() => 1,
                    None => continue,
                };
                by_doc.insert(d.clone(), self.frames_for(kind, &document, &ts, draws));
            }
            if !by_doc.is_empty() {
                out.insert(r.id.clone(), by_doc);
            }
        }
        out
    }

    pub(crate) fn frames_for(
        &mut self,
        kind: &str,
        document: &Value,
        times: &[i64],
        draws: u8,
    ) -> Drawn {
        if kind != deep_canvas_effects::audit::KIND {
            return self.frames_of(document, times, draws);
        }
        let lowered =
            deep_canvas::document::check_packed(document, &self.startup.sealed, &self.packs)
                .lowered;
        let mut at = times.to_vec();
        at.extend(deep_canvas_effects::audit::peak_times(&lowered));
        at.sort_unstable();
        at.dedup();
        self.frames_measured(document, &at, draws, true)
    }

    /// `document` drawn at each of `times`, `draws` frames from each, as render-back draws it.
    pub(crate) fn frames_of(&mut self, document: &Value, times: &[i64], draws: u8) -> Drawn {
        self.frames_measured(document, times, draws, false)
    }

    fn frames_measured(
        &mut self,
        document: &Value,
        times: &[i64],
        draws: u8,
        passes: bool,
    ) -> Drawn {
        let frame = document
            .get("transport")
            .and_then(deep_canvas::document::frame_rate_of)
            .and_then(|(p, q)| deep_canvas::time::frame_length(p, q).ok())
            .unwrap_or_else(|| deep_canvas::time::frame_length(60, 1).unwrap_or(1));
        let at: Vec<i64> = times
            .iter()
            .flat_map(|&t| (0..i64::from(draws.max(1))).map(move |k| t + k * frame))
            .collect();
        if crate::probe::draws_3d(document) {
            self.frames_3d(document, &at, passes)
        } else {
            self.frames_2d(document, &at)
        }
    }

    fn frames_3d(&mut self, document: &Value, at: &[i64], passes: bool) -> Drawn {
        let (_, fingerprint) = crate::kit::goldens::environment(self, "gpu");
        let size = crate::snapshot::px([0, 1].map(|i| document["size"][i].as_f64().unwrap_or(1.0)));
        let short = self.planted(Planted::ReductionLeavesOutLastRows);
        let Some(gpu) = self.gpu3() else {
            return Drawn::Blocked(json!({"code": "gpu_unavailable",
                "ask": "run the check on a machine with a GPU to draw its frames on"}));
        };
        let software = gpu
            .device()
            .adapter
            .as_ref()
            .is_some_and(deep_gpu::seam::software_adapter);
        if software {
            return Drawn::Elsewhere(json!({"code": "software_adapter", "drew": fingerprint}));
        }
        let mut frames = Vec::new();
        let cost = self.light_cost.clone();
        let expanded = self.expanded3d(document);
        let document = expanded.as_ref().unwrap_or(document);
        for &t in at {
            // #493: a shot writes the camera's pose the frame is drawn through.
            let doc = crate::film::posed(document, t).unwrap_or_else(|| document.clone());
            // #1729: its assets and maps from the evidence store, as render-back reads them.
            let frame = match self.evaluate3d(&doc, t, size) {
                Ok(s) => s,
                Err(u) => {
                    return Drawn::Blocked(
                        json!({"code": "not_presented", "reason": u.code, "path": u.path, "t": t}),
                    )
                }
            };
            let Some(gpu) = self.gpu3() else {
                return Drawn::Blocked(json!({"code": "gpu_unavailable", "t": t}));
            };
            // #2513: the frame's light stays on the GPU, reduced there when the check reads it.
            let drawn = gpu.draw_scene(&frame, false).and_then(|(rgba, targets)| {
                Some((rgba, targets, gpu.kept_light(short, cost.clone())?))
            });
            let Some((rgba, targets, reduce)) = drawn else {
                return Drawn::Blocked(
                    json!({"code": "not_presented", "reason": "unsupported_platform", "t": t}),
                );
            };
            let items = deep_canvas_effects::particles::rule::items(&doc);
            let measured = items
                .iter()
                .filter(|_| passes)
                .map(|(id, _)| ((*id).clone(), gpu.effect_pass(&frame, id)))
                .collect();
            if let crate::scene3d::finite::Settled::Refused(mut issue) = self.settle_count(&doc) {
                issue["t"] = json!(t);
                return Drawn::Refused(issue);
            }
            frames.push(Frame {
                t,
                size: targets.size,
                linear: Vec::new(),
                exposure: frame.staged.look.exposure,
                rgba,
                ids: ids_of(&targets.ids),
                picks: targets.picks,
                roles: frame.staged.look.roles,
                reduce: Some(reduce),
                passes: measured,
            });
        }
        Drawn::Frames(frames, fingerprint)
    }

    /// A 2D revision by the CPU raster render-back draws it with. Its object-ID pass is each
    /// item's box in draw order, and a text's own px are those its draw changes: the frame drawn
    /// again with the text hidden differs there.
    fn frames_2d(&mut self, document: &Value, at: &[i64]) -> Drawn {
        // #466: a film draws in its own look, captions and all, as a show of it does.
        let kept = self.with_look_of(document);
        let drawn = self.frames_2d_in_look(document, at);
        if let Some((look, def)) = kept {
            self.look = look;
            self.look_def = def;
        }
        drawn
    }

    fn frames_2d_in_look(&mut self, document: &Value, at: &[i64]) -> Drawn {
        let (_, fingerprint) = crate::kit::goldens::environment(self, "vello_cpu");
        let base = crate::shared::drawable(document);
        let ground = self.look.light.get("ground").copied().unwrap_or([255; 3]);
        // #466: each caption, as its layer draws it once it has entered, is read as a text of
        // the frame too (Look `look@1`: captions: render.contrast still checks them).
        let jobs = self.caption_frames(&base, at);
        let mut frames = Vec::new();
        for (t, shown) in jobs {
            let texts: Vec<String> = shown["items"]
                .as_object()
                .into_iter()
                .flatten()
                .filter(|(_, i)| i["kind"] == deep_canvas_loop::contrast::TEXT_2D)
                .map(|(id, _)| id.clone())
                .collect();
            let draw = |hub: &mut Self, doc: &Value| {
                let drawn = hub
                    .renderer
                    .prepare(
                        doc.as_object()?,
                        t,
                        &hub.look,
                        &hub.record(),
                        &hub.scenario.evidence,
                    )
                    .ok()?;
                let size = crate::snapshot::px(drawn.frame.size);
                let rgba = hub.renderer.raster(&drawn, size, Some(ground));
                Some((rgba, size, drawn.boxes(), drawn.frame.size))
            };
            let Some((rgba, size, boxes, units)) = draw(self, &shown) else {
                return Drawn::Blocked(json!({"code": "not_presented", "t": t}));
            };
            let [w, h] = [usize::from(size[0]), usize::from(size[1])];
            let scale = [w as f64 / units[0].max(1e-9), h as f64 / units[1].max(1e-9)];
            let mut picks: BTreeMap<u32, String> = BTreeMap::new();
            let mut ids = vec![0u32; w * h];
            let span = |b: &[f64; 4]| {
                let px = |v: f64, s: f64, n: usize| ((v * s).round().max(0.0) as usize).min(n);
                let (x0, x1) = (px(b[0], scale[0], w), px(b[0] + b[2], scale[0], w));
                let (y0, y1) = (px(b[1], scale[1], h), px(b[1] + b[3], scale[1], h));
                (x0, x1, y0, y1)
            };
            for (k, (id, b)) in boxes.iter().enumerate() {
                let pick = k as u32 + 1;
                picks.insert(pick, id.clone());
                if texts.contains(id) {
                    continue;
                }
                let (x0, x1, y0, y1) = span(b);
                for y in y0..y1 {
                    ids[y * w + x0..y * w + x1].fill(pick);
                }
            }
            for text in &texts {
                let Some((pick, b)) = boxes
                    .iter()
                    .enumerate()
                    .find(|(_, (i, _))| i == text)
                    .map(|(k, (_, b))| (k as u32 + 1, *b))
                else {
                    continue;
                };
                let mut hidden = shown.clone();
                hidden["items"][text]["visible"] = json!(false);
                let Some((without, ..)) = draw(self, &hidden) else {
                    return Drawn::Blocked(
                        json!({"code": "not_presented", "t": t, "path": format!("items/{text}")}),
                    );
                };
                let mut drew = false;
                for (i, (a, b)) in rgba
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .zip(without.as_chunks::<4>().0)
                    .enumerate()
                {
                    if a != b {
                        ids[i] = pick;
                        drew = true;
                    }
                }
                // A text drawn in its ground's own color changes no px: its glyphs' box is
                // where it is, on that ground.
                if !drew {
                    let (x0, x1, y0, y1) = span(&b);
                    for y in y0..y1 {
                        ids[y * w + x0..y * w + x1].fill(pick);
                    }
                }
            }
            frames.push(Frame {
                t,
                size: [w as u32, h as u32],
                linear: linear(&rgba),
                exposure: 1.0,
                rgba,
                ids,
                picks,
                roles: self.look.light.clone(),
                reduce: None,
                passes: BTreeMap::new(),
            });
        }
        Drawn::Frames(frames, fingerprint)
    }

    /// #1938: a verdict read as `against`, another run's verdict on the claim, reads it here: a
    /// pixel row holds where that verdict's row names this run's fingerprint, and is INCONCLUSIVE
    pub(crate) fn read_against(&self, rows: &mut [Value], against: &Value) {
        let theirs: BTreeMap<&str, &Value> = against["requirements"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|r| Some((r["id"].as_str()?, r)))
            .collect();
        let anywhere = self.planted(Planted::PixelChecksHoldAnywhere);
        for row in rows.iter_mut() {
            let Some(own) = row.get("fingerprint").cloned() else {
                continue;
            };
            let was = row["id"].as_str().and_then(|id| theirs.get(id));
            let drew = was.map(|r| r["fingerprint"].clone()).unwrap_or(Value::Null);
            if drew == own || anywhere {
                continue;
            }
            row["against"] =
                json!({"fingerprint": drew, "result": was.map(|r| r["result"].clone())});
            let elsewhere = json!({"code": "environment_changed", "drew": drew, "run": own});
            match row.get_mut("inconclusive").and_then(Value::as_array_mut) {
                Some(list) => list.push(elsewhere),
                None => row["inconclusive"] = json!([elsewhere]),
            }
            let anywhere = row["issues"]
                .as_array()
                .into_iter()
                .flatten()
                .any(|i| i["severity"] == "error" && i["actual"]["machines"] == "any");
            if row["result"] == "FAIL" && anywhere {
                continue;
            }
            if row["result"] != "BLOCKED" && row["result"] != "INVALID" {
                row["result"] = json!("INCONCLUSIVE");
            }
        }
    }
}
