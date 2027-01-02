use deep_canvas::schedule::with_whole_zeros;

use super::*;
use crate::scene3d::look::EXPORT_IN_HELD;
use deep_canvas::document::entries_in;

impl Hub<'_> {
    /// `export` with an `out`: the job checked, the readiness gate passed before anything is
    /// written, every shard rendered, the target's writer handed the frames and samples, and
    /// the receipt. Nothing is left at `out` or beside it unless the export is whole.
    pub fn export_run(&mut self, job: &Job) -> Value {
        let doc = match self.current(&job.doc) {
            Some(r) => r.doc.clone(),
            None => return json!({"outcome": "refused", "code": "no_revision"}),
        };
        if let Some(blocked) = self.closure_blocks(&job.doc, Some(job)) {
            return blocked;
        }
        // #409: what the hub's own frames draw, each recipe instance's derived items in its place.
        let form = self.export_form(&doc);
        self.export_doc(job, form)
    }

    pub(crate) fn export_form(&self, doc: &Value) -> Value {
        self.arranged_anew(self.drawing_form(doc).0)
    }

    /// [`Hub::export_run`] of a given document, under `job.doc` as its ID.
    pub(crate) fn export_doc(&mut self, job: &Job, doc: Value) -> Value {
        let Some(own) = self.own_look(&doc, EXPORT_IN_HELD) else {
            return self.export_in_held_look(job, doc);
        };
        let held = (self.look.clone(), self.look_def.clone());
        (self.look, self.look_def) = own;
        let reply = self.export_in_held_look(job, doc);
        (self.look, self.look_def) = held;
        reply
    }

    fn export_in_held_look(&mut self, job: &Job, doc: Value) -> Value {
        // #157: the export's scratch (its PCM and the encoded parts) sits beside its output, on the
        // volume the disk gate reads; nothing of it outlives the export.
        let out = PathBuf::from(&job.out);
        let temp = temp_of(&out);
        let scratch = out.with_file_name(format!(
            ".{}.export-{}-{}",
            name_of(&out),
            std::process::id(),
            self.media.exports
        ));
        self.media.exports += 1;
        let unpictured = ["page", "web", "gltf", "dieline", "lottie"];
        let pictured = job.print.is_some() || !unpictured.contains(&job.codec.as_str());
        let mut warned = if pictured {
            self.undrawn(&doc)
        } else {
            Vec::new()
        };
        warned.extend(self.unproven_inputs(&job.doc));
        // #231: the receipt's `wall` runs from the command to the file, and its `prepare` holds
        // what the export compiles and decodes from here on.
        let began = self.began();
        self.media.readings = job.readings.clone();
        self.begin_render();
        self.media.handed = None;
        let mut result = self.export_inner(job, doc, &scratch, began);
        let encoded = result
            .as_ref()
            .map_or_else(|_| Vec::new(), |r| self.encode_fallbacks(job, r));
        self.end_render(result.as_mut().ok(), encoded);
        self.media.readings = Vec::new();
        self.media.frame = None;
        self.media.captions = None;
        self.media.sent = None;
        // #518: an encode job the export opened and didn't finish is ended first, so its tool
        // has let go of what it wrote before that is removed.
        self.end_stale_encoder();
        let _ = std::fs::remove_dir_all(&scratch);
        // All or nothing: a failed export leaves nothing at its temporary name (only #501's
        // planted export that starts and stops leaves its partial file).
        if result.is_err() && self.scenario.planted != Some(Planted::ExportStartsThenStops) {
            for p in [
                temp.clone(),
                PathBuf::from(format!("{}.part", temp.display())),
            ] {
                let _ = std::fs::remove_file(&p);
                let _ = std::fs::remove_dir_all(&p);
            }
        }
        let handed = self.media.handed.take();
        let mut reply = match result {
            Ok(mut receipt) => {
                if !warned.is_empty() {
                    let warnings = receipt["warnings"].as_array().cloned();
                    receipt["warnings"] = json!([warnings.unwrap_or_default(), warned].concat());
                }
                // #525: the receipt names the runtime digest, so two backends' evidence never mixes.
                if self.scenario.planted != Some(Planted::ReceiptOmitsRuntimeDigest) {
                    receipt["runtime_digest"] = json!(self.startup.sealed.runtime_digest);
                }
                let mut beside = |key: &str| receipt.as_object_mut().and_then(|r| r.remove(key));
                let lifted = ["readback", "work", "reports", "asks"].map(|key| (key, beside(key)));
                self.media.receipts.insert(job.out.clone(), receipt.clone());
                let mut reply = json!({"outcome": "exported", "receipt": receipt});
                for (key, value) in lifted {
                    if let Some(v) = value {
                        reply[key] = v;
                    }
                }
                reply
            }
            Err(mut why) => {
                self.media.receipts.remove(&job.out);
                if why.get("outcome").is_none() {
                    why["outcome"] = json!("refused");
                }
                why
            }
        };
        if let Some(rows) = handed {
            reply["handed"] = json!(rows);
        }
        reply
    }

    /// #169: on a track whose path holds or jumps, a marker's still is the frame where the
    /// timeline first reaches it on that path, read from the form as its frames evaluate it: a
    /// driver that reads a logic item's output compiles only once the item is baked (#1040).
    pub(crate) fn marker_at(&self, job: &Job, doc: &Value, id: &str) -> Result<i64, Value> {
        let (m, _) = *context_of(doc)
            .markers
            .get(id)
            .ok_or_else(|| json!({"code": "unknown_marker", "marker": id}))?;
        let track = match job.track.is_empty() {
            true => self.track_json(&job.doc),
            false => job.track.clone(),
        };
        let played = crate::played::with_track(doc, &track);
        let baked = self.baked_once(&played);
        let path = crate::present::path_of(baked.as_ref().unwrap_or(&played));
        Ok(path.clock_end(m).unwrap_or(m))
    }

    pub(crate) fn receipt_of(&self, out: &str) -> Value {
        match self.media.receipts.get(out) {
            Some(receipt) => json!({"receipt": receipt}),
            None => json!({"outcome": "refused", "code": "no_receipt", "out": out,
                "why": format!("no export finished at {out} in this run, so it has no receipt")}),
        }
    }

    pub(super) fn export_inner(
        &mut self,
        job: &Job,
        mut doc: Value,
        scratch: &Path,
        began: work::Began,
    ) -> Result<Value, Value> {
        let refuse = |code: &str| json!({"code": code});
        let _ = self.work_unfailed();
        if job.software && !self.draws_on_software_adapter() {
            return Err(no_software_adapter());
        }
        let module = self.scenario.module_planted.as_deref();
        let (rides_gain, sidecar_24) = (module == Some(NORMALIZER), module == Some(SIDECAR_24));
        if let Some(page) = &job.print {
            return self.export_printed(job, page, &doc);
        }
        if job.codec == "pdf" {
            return self.export_pdf(job, &doc);
        }
        // #169: the playable page, the export module's own writer outside export.target@1.
        if job.codec == "page" {
            return self.export_page(job, &doc);
        }
        // #172: the web player's bundle, the export module's own writer outside export.target@1.
        if job.codec == "web" {
            return self.export_web(job, &doc);
        }
        if job.codec == "gltf" {
            return self.export_gltf(job, &doc);
        }
        // #1250: an indexed look's GIF, each frame its index target (clip.rs).
        if job.codec == "gif" {
            return self.export_gif(job, &doc);
        }
        // #518: a named tool is one the brief pins, or the export is refused at check.
        self.pinned(job)?;
        // Planted: whatever is at the destination goes before the export finds its tool.
        if self.guard_planted(Guard::ClearsDestinationFirst) {
            let _ = std::fs::remove_file(&job.out);
            let _ = std::fs::remove_dir_all(&job.out);
        }
        let targets = self.startup.sealed.registry("export.target@1");
        let sealed = |name: &str| targets.and_then(|r| r.entry(name)).map(|e| e.value.clone());
        // #518: a codec names an export target, or is one a qualified encode tool registers and
        // media's video target, or its PNG sequence, is written through that tool. A codec with
        // neither is BLOCKED here, before a frame is drawn or hashed.
        let tool = match sealed(&job.codec) {
            Some(_) if job.tool.is_none() => None,
            _ => Some(self.tool_for(job)?),
        };
        if let Some(row) = tool.as_ref().and_then(|t| self.in_software(job, t)) {
            self.fell_back(row);
        }
        // A codec this machine's decode worker can't decode can't be checked from its own bytes:
        // BLOCKED, naming the codec, before a frame is drawn.
        if tool.is_some() && !deep_codecs::decodes(&job.codec) {
            return Err(tools::undecodable(&job.codec));
        }
        if let Some(t) = &tool {
            tools::ready(job, t)?;
        }
        if self.gpu3().is_none() {
            if let Some(blocked) = bundled_adapter_removed() {
                return Err(blocked);
            }
        }
        let target = match &tool {
            Some(_) if job.codec == "png_seq" => "png".to_string(),
            Some(_) => "video".to_string(),
            None => job.codec.clone(),
        };
        // The target, as this build sealed it.
        let entry = sealed(&target).ok_or_else(
            || json!({"code": "unknown_target", "target": target, "codec": job.codec}),
        )?;
        // #732: the pptx deck, a slide per stage, read back apart from its writer.
        if target == "pptx" {
            return self.export_pptx(job, &doc);
        }
        if target == "dieline" {
            return self.export_dieline(job);
        }
        // #162: a Lottie can't keep the status rule: refused before anything is written.
        if let Some(r) = lottie::refused(&doc).filter(|_| target == "lottie") {
            return Err(r);
        }
        // Rates, and what the check refuses before anything is drawn.
        let ((p, q), frame) = super::grid_of(job.frame_rate, &doc)?;
        self.media.frame = Some(frame);
        let tc = timecode::of_rate(p, q, job.drop_frame).map_err(|why| {
            json!({"code": "drop_frame_rate", "frame_rate": format!("{p}/{q}"), "why": format!("drop_frame: {why}")})
        })?;
        let start_number = tc
            .number(&job.timecode)
            .map_err(|why| json!({"code": "bad_timecode", "why": why}))?;
        if target == "video" {
            if !matches!(job.audio_codec.as_str(), "aac" | "pcm") {
                return Err(json!({"code": "codec_unbuilt", "audio": job.audio_codec}));
            }
            // #157: a 4:2:0 codec needs an even size, the job's or the document's own.
            let own = job.size.or_else(|| doc_size(&doc));
            if let Some(odd) = own
                .filter(|_| job.codec != "prores_4444")
                .and_then(guards::odd_size)
            {
                return Err(odd);
            }
        }
        if let Some(r) = super::wide::is_wide(job)
            .then(|| super::wide::refused(job, &doc, tool.as_ref()))
            .flatten()
        {
            return Err(r);
        }
        // #502: the captions asked for: a mode that draws them or sidecars that carry them.
        let cap = &job.captions;
        if !matches!(cap.mode.as_str(), "open" | "closed" | "both")
            || cap.files.iter().any(|f| f != "srt" && f != "vtt")
        {
            return Err(
                json!({"code": "bad_captions", "captions": {"mode": cap.mode, "files": cap.files},
                "why": "captions.mode is open, closed or both, and captions.files lists srt, vtt or both"}),
            );
        }
        if cap.mode != "open" && cap.files.is_empty() {
            return Err(
                json!({"code": "captions_not_carried", "captions": {"mode": cap.mode, "files": cap.files},
                "why": format!("captions: mode {} with no file would carry no captions; name srt or vtt in captions.files", cap.mode)}),
            );
        }
        let profile = job.loudness_profile.as_deref().unwrap_or("none");
        let (profile, loud) = self.loudness_row(&doc, profile).ok_or_else(
            || json!({"code": "unknown_loudness_profile", "loudness_profile": profile}),
        )?;
        // The frames that leave, as absolute indices on the frame grid.
        let on_grid = |t: i64| -> Result<i64, Value> {
            if t.rem_euclid(frame) != 0 {
                return Err(json!({"code": "not_whole_frames", "t": t, "frame": frame}));
            }
            Ok(t.div_euclid(frame))
        };
        let resolve = |hub: &Hub, t: &EvalTime| hub.resolve_time(&job.doc, t).map_err(refuse);
        let frames = match &job.range {
            Span::Unbuilt(form) => return Err(json!({"code": "range_unbuilt", "range": form})),
            Span::Asset(sha) => {
                let made = doc
                    .get("assets")
                    .and_then(Value::as_object)
                    .and_then(|a| a.values().find(|e| e["sha256"].as_str() == Some(sha)))
                    .map(|e| &e["job"])
                    .filter(|j| j["kind"].as_str() == Some("render"));
                return Err(match made {
                    Some(j) => json!({"code": "render_still_not_a_frame", "asset": sha, "job": j,
                        "why": format!("{sha} is the still of the render job {}, display only: an item may show it as an image, and no export takes it as a frame", j["key"].as_str().unwrap_or("with no key"))}),
                    None => json!({"code": "range_unbuilt", "range": "still.asset"}),
                });
            }
            Span::Stages => {
                return Err(
                    json!({"code": "range_unbuilt", "range": "stages", "why": "range: stages is the pdf handout's"}),
                )
            }
            Span::Whole => {
                // An open span has no end: an export takes a finite range of its own (Transport).
                if doc.pointer("/transport/span").and_then(Value::as_str) == Some("open") {
                    return Err(json!({"code": "span_open", "span": "open",
                        "why": "span open has no end: give the export a range, such as the recorded track's"}));
                }
                let span = doc_span(&doc).ok_or_else(|| refuse("no_span"))?;
                0..on_grid(span)?
            }
            Span::Between(a, b) => {
                let (a, b) = (resolve(self, a)?, resolve(self, b)?);
                if b <= a {
                    return Err(refuse("empty_range"));
                }
                // #1163: the planted range starts one frame late, and ends one late.
                let late =
                    i64::from(self.scenario.planted == Some(Planted::RangeStartsOneFrameLate));
                on_grid(a)? + late..on_grid(b)? + late
            }
            Span::Still(t) => {
                let k = clock::index(resolve(self, t)?, frame);
                k..k + 1
            }
            Span::Marker(id) => {
                let at = self.marker_at(job, &doc, id)?;
                let k = clock::index(clock::film_time(at, 0, frame), frame);
                k..k + 1
            }
        };
        if target == "sheet" {
            return self.export_sheet(job, &doc, ((p, q), frame), frames);
        }
        // Written under a temporary name beside `out`, renamed only when whole.
        let out = PathBuf::from(&job.out);
        let temp = temp_of(&out);
        // #504: the frames replay the document's input track (the job's, or the hub's), so an
        // export shows each pick from its entry on; session view values never reach it (#501).
        let mut track = if job.track.is_empty() {
            self.track_json(&job.doc)
        } else {
            job.track.clone()
        };
        if self.planted(Planted::VariantExportFinalChoice) {
            // Planted: each choice's entries all take its last entry's option.
            let last: BTreeMap<String, Value> = track
                .iter()
                .map(|e| (e["control"].to_string(), e["value"].clone()))
                .collect();
            for e in &mut track {
                e["value"] = last[&e["control"].to_string()].clone();
            }
        }
        doc = crate::played::with_track(&doc, &track);
        // #903: an export no one gave input to plays the document's tour.
        crate::tour::inline(&mut doc);
        if self.scenario.module_planted.as_deref() == Some("export_keeps_live_hover") {
            // Planted (#539): the frames evaluate hover as the panel's live hover, not none.
            self.hover_into(&job.doc, &mut doc);
        }
        if self.scenario.module_planted.as_deref() == Some("export_keeps_live_hover_at") {
            // Planted (#298): the frames evaluate `hover_at` as the panel's live hover.
            self.hover_at_kept(&job.doc, &mut doc);
        }
        // #507: a film whose markers wait or branch exports one path, each hold as long as the
        // film audit's hold rule asks for what it shows.
        let path = match (&job.range, doc_span(&doc)) {
            (Span::Whole, Some(end)) => self.export_path(&doc, end)?,
            _ => None,
        };
        let frames = match &path {
            Some(p) => {
                doc = p.doc.clone();
                0..(p.frames + frame - 1).div_euclid(frame)
            }
            None => frames,
        };
        let _ = self.inline_tables(&mut doc);
        let _ = self.inline_vectors(&mut doc);
        // #552: the side it draws, a view value its frames read through `match.me`.
        doc["match.me"] = job.me.clone();
        self.inline_occurrences(&mut doc, &job.track)
            .map_err(|i| json!({"code": i.code, "issues": [i.to_json()]}))?;
        let _ = self.column_view(&mut doc, 0);
        std::fs::create_dir_all(scratch).map_err(|_| refuse("export_unwritable"))?;
        // The readiness gate: every asset the frames or the mix read, before any frame.
        if let Err(issue) = self.ready(&mut doc) {
            let mut drawn = 0;
            if self.scenario.planted == Some(Planted::ExportStartsThenStops) {
                // Planted: it starts anyway and stops at the missing strip's first frame, its
                // frames' rows written to the temporary name as they are drawn.
                let stop = issue["start"]
                    .as_i64()
                    .map_or(0, |t| clock::index(t, frame));
                let shard = Shard {
                    frames: frames.start..stop.max(frames.start),
                    frame,
                    size: job.size,
                    opaque: !job.alpha,
                    gain: 0.0,
                    ceiling: None,
                };
                let file = std::fs::File::create(&temp).map_err(|_| refuse("export_unwritable"))?;
                let mut run = Run::new(scratch, Vec::new(), false);
                self.export_frames(&Arc::new(doc), &shard, &mut run, &mut Sink::Raw(file))?;
                drawn = (shard.frames.end - shard.frames.start) as usize;
            }
            return Err(
                json!({"outcome": "stopped", "state": "BLOCKED", "gate": "readiness", "frames_drawn": drawn, "issues": [issue]}),
            );
        }
        let mut doc = with_whole_zeros(Arc::new(doc));
        self.media.sent = Some(Vec::new());
        // #162: the Lottie target writes no frames: its writer reads the document as the frames show it.
        if target == "lottie" {
            return self.export_lottie(job, &doc, ((p, q), frame), frames, &out, &temp);
        }
        if target == "exr" {
            return self.export_exr(job, &doc, frame, frames, (&out, &temp));
        }
        // Shards: contiguous runs of frames, each from its own fresh session and player.
        let len = frames.end - frames.start;
        let n = i64::from(job.shards).min(len.max(1));
        // #518: the encode job's session opens here, while the sound is rendered and before any
        // frame is drawn, so the tool's open runs beside the export's preparing; nothing waits
        // for its answer until the first frame is handed over.
        if let Some(parent) = out.parent() {
            std::fs::create_dir_all(parent).map_err(|_| refuse("export_unwritable"))?;
        }
        let chapters = chapters_of(&doc, frame, &frames);
        let mut run = Run::new(
            scratch,
            chapters.iter().map(|c| c.2).collect(),
            job.readback,
        );
        // Planted: the hand-off never gives the encode job the last frame's buffer.
        if self.guard_planted(Guard::HandoffDropsLast) {
            run.dropped = Some(frames.end - 1);
        }
        let mut sink = self.sink_for(
            job,
            &doc,
            &target,
            &entry,
            &temp,
            (p, q),
            frames.clone(),
            tool.as_ref(),
        )?;
        // Planted: the session opens only once the first frame is drawn.
        let ahead = job
            .size
            .or_else(|| doc_size(&doc))
            .filter(|_| !self.guard_planted(Guard::OpensAfterFirstFrame));
        if let Some(size) = ahead {
            let first = frames.start..frames.start + len / n;
            self.sink_open(&mut sink, &first, size, &run)?;
        }
        // #502: the script's lines, their captions laid out on this export's frames and held to
        // their profile, before any frame is drawn.
        if let Some(s) = self.script_of(&doc) {
            if let Some(problem) = &s.problem {
                return Err(problem.clone());
            }
            if let Some(who) = &s.unshareable {
                // #157: one ask, naming whose licence it is, the one thing that unblocks it.
                let ask = json!({"kind": "unblock", "about": who,
                    "ask": format!("give a licence that says shareable: true for {who}, or replace it, so the export can carry the narration")});
                return Err(
                    json!({"outcome": "blocked", "state": "BLOCKED", "code": "narration.unshareable", "unshareable": who, "asks": [ask],
                    "reason": format!("an export carries narration only under a license that says shareable: true; this one's doesn't: {who}")}),
                );
            }
            crate::narration::heard_back::fits(&doc, &s)?;
        }
        // #157: the licences the export carries, through every job output to its inputs; a CC BY
        // input without its credit FAILs.
        let (licenses, credits, missing) = guards::licenses(&doc);
        if !missing.is_empty() {
            return Err(json!({"outcome": "failed", "code": "credit_missing", "issues": missing}));
        }
        let cuts = self.cuts_of(&doc);
        self.media.captions = Some(crate::narration::View {
            frame,
            draw: cap.mode != "closed",
            profile: cap.profile.clone(),
            cuts,
        });
        let laid = self.captions_of(&doc, frame, cap.profile.as_deref())?;
        if let Some(l) = &laid {
            let found = captions::check(&l.captions, &l.limits, &crate::narration::graphemes);
            if !found.is_empty() {
                let list: Vec<Value> = found
                    .iter()
                    .map(|v| json!({"caption": v.caption, "measure": v.limit, "what": v.what}))
                    .collect();
                return Err(
                    json!({"outcome": "failed", "code": "captions", "profile": l.profile, "issues": list}),
                );
            }
        }
        let hz = job.sample_rate.unwrap_or_else(|| sample_rate_of(&doc));
        let mix = if target == "video" {
            let doc = Arc::make_mut(&mut doc);
            let arrays = doc.get_mut("arrays").map(Value::take);
            let mut d = doc.clone();
            if let Some(arrays) = arrays {
                d["arrays"] = arrays;
            }
            d["transport"]["sample_rate"] = json!(hz);
            let mix = self.mix_of(&d)?;
            if let Some(lent) = doc.get_mut("arrays") {
                *lent = d["arrays"].take();
            }
            Some(Arc::new(mix))
        } else {
            None
        };
        // #502: the delivery gain: the master measured with none, then one static gain to the
        // profile's target ahead of the master's limiter, and one correction where its cuts left
        // the loudness outside the profile.
        // #157: the delivery limiter's ceiling sits below the profile's by the meter's worst
        // under-read and the codec's margin (planted: no margin).
        let ceiling = match self.guard_planted(Guard::NoCodecMargin) {
            true => loud.true_peak,
            false => loud.limiter_ceiling(8, &job.audio_codec),
        };
        let (mut gain, mut before) = (0.0, None);
        if let (Some(mix), Some((target_lufs, _))) = (&mix, loud.integrated) {
            let (first, last) = (
                self.span_start(frames.start, frame, hz),
                self.span_start(frames.end, frame, hz),
            );
            let planted = crate::mixdown::export_planted(self.scenario);
            let pass = |db: f64| {
                let mut player = Player::new(mix.clone(), planted);
                player.delivery = amp(db);
                if let Some(db) = ceiling {
                    player.set_ceiling(db);
                }
                player.seek(first);
                let mut buf = vec![0f32; 2 * (last - first).max(0) as usize];
                player.read(&mut buf);
                (
                    loudness::measure(&buf, &[1.0, 1.0], i64::from(hz), 8),
                    player.limited(),
                )
            };
            let (master, _) = pass(0.0);
            // Planted: no static gain; the normalizer rides the master instead.
            if let Some(g) = loud.gain(master.integrated).filter(|_| !rides_gain) {
                let (read, cut) = pass(g);
                gain = if cut && !loud.holds(read.integrated) {
                    g + target_lufs - read.integrated
                } else {
                    g
                };
                // #157: a delivery louder than the streaming level is held to a lower ceiling; the one
                // correction keeps it at the level instead (0.01 LU under it).
                if let Some((level, _)) = loud.above.filter(|(level, _)| read.integrated > *level) {
                    gain -= read.integrated - level + 0.01;
                }
            }
            before = Some(master);
        }
        // Planted: the png writer exports only the session's selected items.
        if target == "png" && self.scenario.planted == Some(Planted::TargetExportsSelection) {
            let selection = self
                .session_state
                .get(&job.doc)
                .map(|s| s["selection"].clone())
                .unwrap_or(Value::Null);
            if let (Some(sel), Some(items)) = (
                selection.as_array().filter(|s| !s.is_empty()),
                Arc::make_mut(&mut doc)["items"].as_object_mut(),
            ) {
                items.retain(|id, i| sel.contains(&json!(id)) || i["kind"] == "camera@1");
            }
        }
        let shards: Vec<Shard> = (0..n)
            .map(|i| Shard {
                frames: frames.start + len * i / n..frames.start + len * (i + 1) / n,
                frame,
                size: job.size,
                opaque: !job.alpha,
                gain,
                ceiling,
            })
            .collect();
        // #157: each strip the film's end cuts, listed as a warning a brief may refuse.
        let warnings = mix
            .as_deref()
            .map(|m| guards::end_cuts(m, frames.end * frame))
            .unwrap_or_default();
        if job.refuse_end_cuts && !warnings.is_empty() {
            return Err(json!({"outcome": "failed", "code": "end_cut", "issues": warnings}));
        }
        // #157: the readiness gate's disk count: the PCM is all an export keeps on disk.
        let needed = match mix {
            Some(_) => {
                (self.span_start(frames.end, frame, hz) - self.span_start(frames.start, frame, hz))
                    .max(0) as u64
                    * 8
            }
            None => 0,
        };
        let disk = guards::disk_gate(needed, scratch);
        if !disk.fits && !self.guard_planted(Guard::NoDiskGate) {
            return Err(
                json!({"outcome": "refused", "code": "export_disk_short", "needed": needed, "free": disk.free, "frames_drawn": 0,
                "what": format!("the export keeps {needed} bytes of PCM on disk while it runs, and {} has {} bytes free", scratch.display(), disk.free)}),
            );
        }
        // #157: the sound first, held to its profile before any frame is drawn; and, when the
        // limiter never cut, its loudness range held to the master's before the gain (#502).
        let (mut pcm, mut pcm_hashes, mut cut, mut sound) = (Vec::new(), Vec::new(), false, None);
        if let Some(mix) = &mix {
            for shard in &shards {
                let (hashes, c) = self.export_sound(shard, mix, &mut pcm);
                pcm_hashes.extend(hashes);
                cut |= c;
            }
            if before.is_some() && rides_gain {
                ride_gain(&mut pcm, hz);
            }
            let samples: Vec<f32> = pcm
                .as_chunks::<4>()
                .0
                .iter()
                .map(|b| f32::from_le_bytes(*b))
                .collect();
            let read = loudness::measure(&samples, &[1.0, 1.0], i64::from(hz), 8);
            let mut misses = loud.misses(&read);
            misses.extend(
                before
                    .as_ref()
                    .and_then(|b: &Loudness| delivery::range_kept(b.range, read.range, cut)),
            );
            if !misses.is_empty() {
                return Err(loudness_failed(&profile, "pcm", &misses, &read));
            }
            sound = Some(read);
        }
        // The PCM the join reads, kept beside the delivery until the delivery is checked.
        let audio = scratch.join("audio.f32");
        if mix.is_some() && target == "video" {
            std::fs::write(&audio, &pcm).map_err(|e| {
                json!({"outcome": "failed", "code": "export_unwritable", "issues": [{"code": "export_unwritable", "path": audio,
                    "what": format!("{} couldn't be written: {e}", audio.display())}]})
            })?;
        }
        let raw: Vec<f32> = pcm
            .as_chunks::<4>()
            .0
            .iter()
            .map(|b| f32::from_le_bytes(*b))
            .collect();
        drop(pcm);
        // #157, #3219: the machine's GPU lease, exclusive, held while the export draws and reads its frames.
        let planted = self.scenario.module_planted.clone();
        let lease = crate::kit::lease::GpuLease::take(
            crate::kit::lease::Mode::Exclusive,
            "deep-show export",
            None,
            planted.as_deref(),
        );
        let first = start_number + frames.start as u64;
        let tc_start = match self.scenario.planted {
            Some(Planted::RangeRestartsTimecode) => start_number,
            _ => first,
        };
        if target == "video" && super::wide::is_wide(job) {
            let ctx = super::wide::Ctx {
                job,
                doc: &doc,
                shards: &shards,
                frames: frames.clone(),
                rate: (p, q),
                out: &out,
                temp: &temp,
                audio: &audio,
                hz,
                tc: &tc,
                tc_start,
                scratch,
            };
            let made = self.export_wide(ctx, sink, &run);
            let holder = job
                .session
                .clone()
                .unwrap_or_else(|| format!("process {}", std::process::id()));
            let lease = lease.release(&holder, planted.as_deref());
            let mut receipt = made?;
            receipt["lease"] = lease;
            if mix.is_some() {
                receipt["sample_rate"] = json!(hz);
                receipt["audio"] = json!(job.audio_codec);
                receipt["pcm_hashes"] = json!(pcm_hashes);
            }
            return Ok(receipt);
        }
        for shard in &shards {
            if let Err(why) = self.export_frames(&doc, shard, &mut run, &mut sink) {
                self.media.handed = run.handed_before_failing(frames.start);
                return Err(why);
            }
        }
        // #169: film.wrap holds an export of whole passes of the loop, not a part of one.
        let passes = doc_span(&doc)
            .is_some_and(|span| span > 0 && ((frames.end - frames.start) * frame) % span == 0);
        let looping =
            passes && doc.pointer("/transport/loop").and_then(Value::as_str) == Some("wrap");
        let seen = run.seen.take().ok_or_else(|| refuse("no_frames"))?;
        // #231: which frames were held: the frame before them again.
        let held = seen.held();
        let (hashes, reads, wrap) = seen.finish(looping).map_err(|()| {
            stopped(
                frames.end - 1,
                "device_lost",
                &format!("the GPU device was lost at frame {}", frames.end - 1),
            )
        })?;
        self.unfailed(frames.end - 1)?;
        self.media.handed = Some(run.handed(&hashes, frames.start));
        // #157: frames.finite, film.blank and film.wrap, from what the GPU read of each frame.
        let guarded = std::time::Instant::now();
        let mut issues = std::mem::take(&mut run.nonfinite);
        issues.extend(self.frame_guards(
            &doc,
            job,
            frame,
            frames.start,
            &reads,
            wrap.filter(|_| looping),
            run.size,
        )?);
        if !issues.is_empty() {
            return Err(json!({"outcome": "failed", "code": "export.frames", "issues": issues}));
        }
        run.phases.guards += guarded.elapsed();
        let size = run.size;
        let encoder =
            self.sink_finish(sink, job, &target, &entry, &temp, &audio, hz, &tc, tc_start)?;
        // #231: what the hand-off took, and how long the tool was busy encoding.
        let spent = |i: usize| encoder["spent"][i].as_f64().unwrap_or(0.0).max(0.0);
        run.phases.handoff += std::time::Duration::from_secs_f64(spent(0));
        run.phases.encode += std::time::Duration::from_secs_f64(spent(1));
        let (guarded, prepared) = (std::time::Instant::now(), self.preparing());
        // #518: a delivery check that fails comes after every frame is hashed: its reply holds
        // the hashes the receipt would have held.
        let hashed = |mut e: Value| {
            if e["outcome"] == "failed" {
                e["frame_hashes"] = json!(hashes.iter().map(hex).collect::<Vec<_>>());
            }
            e
        };
        // #157: the colour probe, and the delivery read back from its own bytes.
        let (mut probe, mut read, mut found) = (Value::Null, None, Vec::new());
        // The probe is the build's own encoder's: a plug-in's tool is held to its delivery alone.
        let own = matches!(tool.as_ref().map(|t| &t.run), Some(tools::Run::Own(_)));
        // #231: a draft runs film.blank and frames.finite, above, but not the delivery decode:
        // neither the colour probe nor the read of its own bytes.
        if target == "video" && own && !job.draft {
            match self.color_probe(job, size, (p, q), scratch) {
                Ok(p) => probe = p,
                Err(e) if e["outcome"] == "failed" => {
                    found.extend(e["issues"].as_array().cloned().unwrap_or_default())
                }
                Err(e) => return Err(e),
            }
        }
        if (target == "video" || target == "png") && !job.draft {
            let pcm = mix.as_ref().map(|_| (&raw[..], 2, hz));
            let d = fidelity::Delivery {
                path: &temp,
                doc: &doc,
                job,
                frames: frames.clone(),
                frame,
                rate: (p, q),
                size,
                hashes: &hashes,
                back: &run.back,
                pcm,
                chapters: &chapters,
                kept: self
                    .guard_planted(Guard::FidelityKeepsFrames)
                    .then_some(&run.kept[..]),
                priming: encoder.pointer("/audio/priming").and_then(Value::as_i64),
                reads: &reads,
                held: &held,
            };
            match self.read_delivery(&d) {
                Ok(r) => read = Some(r),
                Err(e) if e["outcome"] == "failed" && found.is_empty() => return Err(hashed(e)),
                Err(e) if e["outcome"] == "failed" => {
                    found.extend(e["issues"].as_array().cloned().unwrap_or_default())
                }
                Err(e) => return Err(e),
            }
        }
        // export.color and export.fidelity, each raised: every issue they found.
        if !found.is_empty() {
            return Err(hashed(
                json!({"outcome": "failed", "code": "export.delivery", "issues": found}),
            ));
        }
        let preparing = self.preparing() - prepared;
        run.phases.guards += guarded.elapsed().saturating_sub(preparing);
        if let Some(n) = read.as_ref().and_then(|r| r.fidelity["redrawn"].as_u64()) {
            (run.work.redraws, run.work.rehashes) = (n, n);
        }
        // #502: the readings of the decoded delivery, held to the profile too.
        let mut delivered = None;
        if sound.is_some() && !job.draft {
            let Some((rate, channels, samples)) = read.as_ref().and_then(|r| r.pcm.as_ref()) else {
                return Err(
                    json!({"code": "delivery_unread", "why": "the delivery holds no sound"}),
                );
            };
            let got = loudness::measure(samples, &vec![1.0; *channels], i64::from(*rate), 8);
            let misses = loud.misses(&got);
            if !misses.is_empty() {
                return Err(loudness_failed(&profile, "delivery", &misses, &got));
            }
            delivered = Some(got);
        }
        let drop_temp = || {
            let _ = std::fs::remove_file(&temp);
            let _ = std::fs::remove_dir_all(&temp);
        };
        // #231: a draft is marked in the store by its bytes before it takes its name, so no Send
        // ever takes it; a delivery of the same bytes clears that mark.
        let marked = match job.draft {
            true => self.mark_draft(&temp),
            false => self.clear_drafts(&temp),
        };
        if marked.is_err() {
            drop_temp();
            return Err(refuse("export_unwritable"));
        }
        // #502: the sidecars, beside the delivery under its name, whole or not at all.
        let mut sidecars: Vec<(PathBuf, PathBuf)> = Vec::new();
        if let Some(l) = &laid {
            for kind in &job.captions.files {
                let cues = sidecar_cues(&l.captions, frame, sidecar_24);
                let text = if kind == "srt" {
                    captions::srt(&cues)
                } else {
                    captions::vtt(&cues)
                };
                let to = out.with_extension(kind);
                let part = to.with_file_name(format!(
                    ".{}.part",
                    to.file_name()
                        .map(|f| f.to_string_lossy())
                        .unwrap_or_default()
                ));
                if std::fs::write(&part, text).is_err() {
                    drop_temp();
                    sidecars
                        .iter()
                        .for_each(|(part, _)| drop(std::fs::remove_file(part)));
                    return Err(refuse("export_unwritable"));
                }
                sidecars.push((part, to));
            }
        }
        let renamed = std::fs::rename(&temp, &out).and_then(|()| {
            sidecars
                .iter()
                .try_for_each(|(part, to)| std::fs::rename(part, to))
        });
        if let Err(e) = renamed {
            drop_temp();
            for (part, to) in &sidecars {
                let _ = std::fs::remove_file(part);
                let _ = std::fs::remove_file(to);
            }
            let _ = std::fs::remove_file(&out);
            return Err(json!({"code": "export_unwritable", "why": e.to_string()}));
        }
        // #231: the file is at its name: the receipt's `wall` runs from the command to here.
        let wall = began.wall();
        // Planted: the png writer writes a baked channel back into the document.
        if target == "png" && self.scenario.planted == Some(Planted::TargetWritesBakedChannel) {
            self.bake_back(&job.doc, &doc);
        }
        let count = frames.end - frames.start;
        let adapter = self.gpu3().and_then(|g| g.device().adapter.clone());
        let adapter = adapter.as_ref().map(adapter_named);
        let holder = job
            .session
            .clone()
            .unwrap_or_else(|| format!("process {}", std::process::id()));
        let lease = lease.release(&holder, planted.as_deref());
        let hidden: Vec<&String> = match entry["hidden"].as_str() {
            Some("listed") => doc["items"]
                .as_object()
                .into_iter()
                .flatten()
                .filter(|(_, i)| i["visible"] == json!(false))
                .map(|(id, _)| id)
                .collect(),
            _ => Vec::new(),
        };
        let mut receipt = json!({
            "target": target,
            "size": size,
            "frame_rate": [p, q],
            "frames": count,
            "duration": count * frame,
            "frame_hashes": hashes.iter().map(hex).collect::<Vec<_>>(),
            "timecode": {"start": self.label(&tc, tc_start), "last": self.label(&tc, tc_start + count.max(1) as u64 - 1), "drop_frame": job.drop_frame},
            "encoder": encoder["encoder"],
            "handoff": encoder["handoff"].as_str().unwrap_or("copy"),
            "purpose": if job.draft { "draft" } else { "delivery" },
            "reused_frames": run.work.reused,
            "adapter": adapter.unwrap_or_else(|| json!({"name": null, "software": false})),
            "shards": n,
            "hidden": hidden,
            "nonfinite": [],
            "chapters": chapters.iter().map(|(marker, name, k)| json!({"marker": marker, "name": name, "frame": k})).collect::<Vec<_>>(),
            "warnings": warnings,
            "lease": lease,
            "seams": shards.iter().skip(1).map(|s| s.frames.start).collect::<Vec<_>>(),
            "disk": {"needed": needed, "free": disk.free},
            "licenses": licenses,
            "credits": credits,
        });
        if let Some(r) = &read {
            receipt["fidelity"] = r.fidelity.clone();
            if mix.is_some() {
                receipt["av_offset"] = json!({"samples": r.av_offset, "priming": encoder.pointer("/audio/priming").cloned().unwrap_or(json!(0)),
                    "edit_list": r.edit_list});
            }
        }
        if target == "video" {
            receipt["color_probe"] = probe;
        }
        if let Some(p) = &path {
            receipt["ranges"] = json!(p.ranges);
            receipt["holds"] = json!(p.holds);
        }
        if mix.is_some() {
            receipt["sample_rate"] = json!(hz);
            receipt["audio"] = json!(job.audio_codec);
            receipt["pcm_hashes"] = json!(pcm_hashes);
            receipt["bakes"] = self.bakes_listed(&doc, hz)?;
        }
        if let Some(read) = &sound {
            for (k, v) in readings(read) {
                receipt[k] = v;
            }
            receipt["loudness_profile"] = json!(profile);
            receipt["gain"] = json!(gain);
            receipt["limiter_cut"] = json!(cut);
            receipt["delivery"] =
                Value::Object(delivered.as_ref().map(readings).unwrap_or_default());
        }
        if let Some(l) = &laid {
            receipt["captions"] = json!({
                "profile": l.profile,
                "mode": job.captions.mode,
                "files": job.captions.files,
                "cues": l.captions.iter().map(caption_json).collect::<Vec<_>>(),
                "violations": [],
            });
        }
        let timed: Vec<Value> = self
            .script_of(&doc)
            .map(|s| s.lines.iter().filter_map(|l| l.timed.clone()).collect())
            .unwrap_or_default();
        if !timed.is_empty() {
            receipt["words"] = Value::Array(timed);
        }
        // #231: each phase's busy time beside the wall time from the command to the file, which
        // is now at its name; #518's `open` stays beside them.
        // `prepare` holds every compile and asset decode the export made, whenever it happened,
        // as the reply's `reports` list them; an export that made none started warm.
        let under_draw = self.guard_planted(Guard::BooksCompilesUnderDraw);
        let (reports, prepared) = self.reports(began.mark, under_draw);
        run.phases.prepare = prepared;
        let made = |list: &str| reports[list].as_array().is_some_and(|l| !l.is_empty());
        let cold = made("compiles") || made("decodes");
        receipt["start"] = json!(if cold { "cold" } else { "warm" });
        // Planted: `wall` is the sum of the phases, which overlap.
        let wall = match self.guard_planted(Guard::WallSumsPhases) {
            true => run.phases.sum(),
            false => wall,
        };
        receipt["timing"] = run.phases.json(wall);
        receipt["timing"]["open"] = encoder["open"].clone();
        let mut reply = json!(receipt);
        // The export's work counters and its reports, which the reply holds beside the receipt.
        reply["work"] = run.work.json(!self.guard_planted(Guard::HashesOnCpu));
        reply["reports"] = reports;
        if job.readback {
            reply["readback"] = json!({"frames": run.back});
        }
        Ok(reply)
    }

    /// Frame `n`'s timecode label, or the planted labeller's that drops in tenth minutes too.
    pub(crate) fn label(&self, tc: &timecode::Timecode, n: u64) -> String {
        if self.scenario.planted != Some(Planted::DropFrameEveryTenthMinute) || tc.drop == 0 {
            return tc.label(n);
        }
        let (fps, drop) = (u64::from(tc.nominal), u64::from(tc.drop));
        let per_minute = fps * 60 - drop;
        let f = if n >= drop {
            n + drop * ((n - drop) / per_minute)
        } else {
            n
        };
        let (s, ff) = (f / fps, f % fps);
        format!("{:02}:{:02}:{:02};{:02}", s / 3600, s / 60 % 60, s % 60, ff)
    }

    /// The readiness gate: every strip's asset, and every asset an item probes, in the store;
    /// the first missing one named, with the strip's start.
    pub(super) fn ready(&mut self, doc: &mut Value) -> Result<(), Value> {
        let strips: Vec<(String, String, Option<i64>)> = entries_in(doc.get("strips"))
            .filter_map(|(id, s)| {
                let sha = deep_canvas_media::doc::strip_asset(s)?.to_string();
                Some((
                    id.clone(),
                    sha,
                    deep_canvas_media::doc::time(doc, s.get("start")),
                ))
            })
            .collect();
        for (id, sha, start) in strips {
            if sha.len() != 64 || crate::evidence::read(&self.scenario.evidence, &sha).is_none() {
                return Err(
                    json!({"code": "asset_missing", "severity": "error", "strip": id, "asset": sha, "start": start,
                    "what": format!("strip `{id}` plays asset {sha}, which the evidence store doesn't hold")}),
                );
            }
        }
        if let Some(issue) = self.probe_assets(doc).into_iter().next() {
            return Err(
                json!({"code": "asset_missing", "severity": "error", "item": issue.ids.first(), "path": issue.path,
                "asset": issue.actual, "why": issue.code, "what": issue.what}),
            );
        }
        Ok(())
    }

    /// Planted: a new current revision of `id` holding a baked channel, written by the export.
    pub(super) fn bake_back(&mut self, id: &str, doc: &Value) {
        let mut baked = doc.clone();
        baked["channels"]["baked"] = json!({"target": "items/baked", "type": "f32", "keys": {}});
        self.push_revision(id, baked);
    }

    /// Planted programs' edit: `doc` as a new current revision of `id`, by the last writer.
    pub(crate) fn push_revision(&mut self, id: &str, baked: Value) {
        let hash = hex(Sha256::digest(baked.to_string()));
        let rows = self.revisions.entry(id.to_string()).or_default();
        let last = rows.iter().rev().find(|r| r.state == "current");
        let row = crate::hub::Row {
            rev: last.map_or(1, |r| r.rev + 1),
            base_rev: last.map_or(0, |r| r.rev),
            writer: last.map_or_else(
                || deep_canvas::show::Writer {
                    kind: deep_canvas::show::WriterKind::Plugin,
                    id: "export".into(),
                },
                |r| r.writer.clone(),
            ),
            patch: None,
            hash,
            state: "current",
            doc: baked.into(),
            back: None,
        };
        self.push_row(id, row);
    }
}
