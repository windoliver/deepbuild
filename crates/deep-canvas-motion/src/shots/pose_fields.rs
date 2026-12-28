use super::*;
use deep_canvas::document::{elements_in, entries_in, fnv1a};

/// The fields of a pose a channel may not write while an unkeyed shot holds its camera.
pub(super) const POSE_FIELDS: [&str; 7] = [
    "target",
    "position",
    "orbit",
    "view_width",
    "roll",
    "fov",
    "zoom",
];

fn unframed<T>(path: String, detail: Value) -> Result<T, Refused> {
    refused("out_of_range", path, detail)
}

impl Plan {
    /// Compiles the document's shots and their transitions against its compiled program.
    pub fn compile(doc: &Map<String, Value>, program: &Program) -> Result<Option<Plan>, Refused> {
        let shots_json = doc.get("shots").and_then(Value::as_object);
        // Only shots with a start are a timeline's; a stage's shots are #417's.
        let timeline: Vec<(&String, &Map<String, Value>)> = shots_json
            .into_iter()
            .flatten()
            .filter_map(|(id, s)| {
                s.as_object()
                    .filter(|s| s.contains_key("start"))
                    .map(|s| (id, s))
            })
            .collect();
        let planted = program.options.planted;
        let rate = program.motion.frame_rate;
        let ctx = Ctx::timeline(doc, rate)?;
        let own = doc.get("size").and_then(Value::as_array).map(Vec::as_slice);
        let size = match (program.options.size, own) {
            (Some(size), _) => size,
            (None, Some([w, h])) => [w.as_f64().unwrap_or(1920.0), h.as_f64().unwrap_or(1080.0)],
            (None, _) => [1920.0, 1080.0],
        };
        let safe = doc.get("safe").and_then(Value::as_f64).unwrap_or(24.0);
        let frame = Frame { size, safe };
        let mut cameras = Vec::new();
        for (id, item) in entries_in(doc.get("items")) {
            if item.get("kind").and_then(Value::as_str) != Some("camera@1") {
                continue;
            }
            let params = item
                .get("params")
                .and_then(Value::as_object)
                .cloned()
                .unwrap_or_default();
            let path = format!("items/{id}/params");
            let mut kicks = Vec::new();
            for (k, kick) in elements_in(params.get("kick")).enumerate() {
                let kp = format!("{path}/kick/{k}");
                let Some(kick) = kick.as_object() else {
                    return bad(kp);
                };
                let by = num(kick.get("by"), &format!("{kp}/by"))?.unwrap_or(2.0);
                let s = match kick.get("s") {
                    None => FLICKS_PER_SECOND * 18 / 100,
                    v => time_of(v, &ctx, &format!("{kp}/s"))?,
                };
                if s > FLICKS_PER_SECOND || s <= 0 {
                    return refuse("out_of_range", format!("{kp}/s"));
                }
                let hz = num(kick.get("hz"), &format!("{kp}/hz"))?.unwrap_or(30.0);
                for at in elements_in(kick.get("at")) {
                    let at = time_of(Some(at), &ctx, &format!("{kp}/at"))?;
                    kicks.push(Kick {
                        at,
                        by,
                        s,
                        hz,
                        index: kicks.len() as u64,
                    });
                }
            }
            let fit = match params.get("fit").and_then(Value::as_object) {
                Some(f) => Some(framing_of(f, None, &format!("{path}/fit"))?),
                None => None,
            };
            let mut readable = params.clone();
            readable.remove("kick");
            let own = Pose::read(&readable, &path);
            cameras.push(Camera {
                id: id.clone(),
                flat: own.is_some_and(|p| p.flat),
                params,
                own,
                kicks,
                fit,
            });
        }
        if cameras.is_empty() {
            return Ok(None);
        }
        // Read every shot's span and camera first: overlaps and transitions need them all.
        let mut raws: Vec<Raw> = Vec::new();
        for (id, s) in &timeline {
            let path = format!("shots/{id}");
            let camera_name = s
                .get("camera")
                .and_then(Value::as_str)
                .or(doc.get("camera").and_then(Value::as_str));
            let Some(camera) = cameras
                .iter()
                .position(|c| Some(c.id.as_str()) == camera_name)
            else {
                return refused(
                    "ref_unresolved",
                    format!("{path}/camera"),
                    json!({"shot": id}),
                );
            };
            let start = time_of(s.get("start"), &ctx, &format!("{path}/start"))?;
            let end = time_of(s.get("end"), &ctx, &format!("{path}/end"))?;
            if end <= start {
                return refused("bad_time", format!("{path}/end"), json!({"shot": id}));
            }
            raws.push(Raw {
                id: (*id).clone(),
                def: s,
                camera,
                start,
                end,
            });
        }
        raws.sort_by(|a, b| a.start.cmp(&b.start).then(a.id.cmp(&b.id)));
        // Transitions between shots.
        let mut trans_raw = Vec::new();
        for (id, tr) in entries_in(doc.get("transitions")) {
            let Some(tr) = tr.as_object() else { continue };
            let names = |f: &str| {
                tr.get(f)
                    .and_then(Value::as_str)
                    .and_then(|n| raws.iter().position(|r| r.id == n))
            };
            let (Some(from), Some(to)) = (names("from"), names("to")) else {
                continue;
            };
            trans_raw.push((id.clone(), tr, from, to));
        }
        // Two shots that overlap outside a transition joining them, on any camera (Shot). A
        // transition joins shots that meet at its cut, so any time two shots share lies outside it.
        for (i, a) in raws.iter().enumerate() {
            for b in &raws[i + 1..] {
                if a.start < b.end && b.start < a.end {
                    return refused(
                        "shot_overlap",
                        format!("shots/{}", b.id),
                        json!({"shots": [a.id, b.id], "why": "two shots overlap outside a transition that joins them"}),
                    );
                }
            }
        }
        // A channel or driver on a pose field of a camera an unkeyed shot holds (Shot).
        let writers = program
            .motion
            .channels
            .iter()
            .map(|c| ("channels", &c.id, &c.target))
            .chain(
                program
                    .motion
                    .drivers
                    .iter()
                    .map(|d| ("drivers", &d.id, &d.target)),
            );
        for (section, wid, target) in writers {
            let on_pose = target.field.len() >= 2
                && target.field[0] == "params"
                && POSE_FIELDS.contains(&target.field[1].as_str());
            if !on_pose {
                continue;
            }
            for r in &raws {
                let keyed = r.def.get("keyed").and_then(Value::as_bool).unwrap_or(false);
                if cameras[r.camera].id == target.owner && !keyed {
                    return refused(
                        "shot_pose_written",
                        format!("{section}/{wid}/target"),
                        json!({"channel": wid, "shot": r.id, "camera": target.owner,
                               "why": "while a shot is active it alone writes its camera's pose, unless it is keyed"}),
                    );
                }
            }
        }
        let mut shots: Vec<Shot> = Vec::new();
        for r in &raws {
            let shot = Plan::shot_of(doc, program, &cameras, r, &frame, planted)?;
            shots.push(shot);
        }
        let mut transitions = Vec::new();
        for (id, tr, from, to) in trans_raw {
            let path = format!("transitions/{id}");
            let cut = shots[from].end;
            if shots[to].start != cut {
                return refused("transition_gap", path, json!({"transition": id}));
            }
            let span = match tr.get("span") {
                None => 0,
                v => time_of(v, &ctx, &format!("{path}/span"))?,
            };
            let kind_name = tr.get("kind").and_then(Value::as_str).unwrap_or("cut");
            let mut kind = kinds::kind_of(kind_name, tr.get(kind_name), &path, &ctx)?;
            // #466: a document channel on the iris's radius keys it.
            if let Kind::Iris(iris) = &mut kind {
                let owner = format!("data/{}", crate::doc::iris_radius(&id));
                if let Some(c) = program
                    .motion
                    .channels
                    .iter()
                    .find(|c| c.target.owner == owner)
                {
                    iris.radius = Radius::Channel(c.id.clone());
                }
            }
            let align = kinds::align_from(tr.get("align"), &format!("{path}/align"))?;
            if let Kind::Iris(Iris {
                center: Center::Item { id: item, .. },
                ..
            }) = &kind
            {
                if !program.items.iter().any(|x| x == item) {
                    return refused(
                        "ref_unresolved",
                        format!("{path}/iris/center"),
                        json!({"transition": id}),
                    );
                }
            }
            let (a, b) = (&shots[from], &shots[to]);
            if span > (a.end - a.start).min(b.end - b.start) {
                return refused(
                    "transition_span",
                    format!("{path}/span"),
                    json!({"transition": id}),
                );
            }
            let ease = match tr.get("progress") {
                None => Ease::InOutCubic,
                v => ease_named(v, &format!("{path}/progress"))?,
            };
            // A match cut frames the incoming shot so `to` lands where `from` was (Transition).
            if let (Kind::Cut, Some(m)) = (&kind, tr.get("match").and_then(Value::as_object)) {
                if planted != Planted::MatchFramerIgnoresMatch {
                    let bends = |s: &Shot| s.framed.mapping.bends();
                    if bends(&shots[from]) || bends(&shots[to]) {
                        return unframed(
                            format!("{path}/match"),
                            json!({"transition": id, "why": "a match cut solves a framing, and a mapped lens has none"}),
                        );
                    }
                    let (Some(fid), Some(tid)) = (
                        m.get("from").and_then(Value::as_str),
                        m.get("to").and_then(Value::as_str),
                    ) else {
                        return bad(format!("{path}/match"));
                    };
                    let step = FLICKS_PER_SECOND * i64::from(rate.1) / i64::from(rate.0.max(1));
                    let last = (cut - step).max(a.start);
                    let mut state = program.state();
                    program.evaluate(last, Validity::Full, &mut state);
                    let outgoing = shots[from].moved(&shots[from].u(last), last, planted);
                    let Some(fb) = bounds_at(program, doc, &state, fid) else {
                        return refused(
                            "ref_unresolved",
                            format!("{path}/match/from"),
                            json!({"transition": id}),
                        );
                    };
                    program.evaluate(cut, Validity::Full, &mut state);
                    let Some(tb) = bounds_at(program, doc, &state, tid) else {
                        return refused(
                            "ref_unresolved",
                            format!("{path}/match/to"),
                            json!({"transition": id}),
                        );
                    };
                    let Some((c, bx)) = project(&outgoing.projector(size), &fb, size) else {
                        return refused(
                            "match_unseen",
                            format!("{path}/match/from"),
                            json!({"transition": id}),
                        );
                    };
                    let incoming = &mut shots[to];
                    incoming.framed = matched(&incoming.framed, &tb, c, bx[3] - bx[1], &frame);
                }
            }
            let mut tr = Transition {
                id,
                from,
                to,
                kind,
                cut,
                start: cut - span / 2,
                end: cut + (span - span / 2),
                ease,
                align,
            };
            kinds::place(&mut tr, span, rate, &path)?;
            if tr.start < shots[from].start || tr.end > shots[to].end {
                return refused(
                    "transition_span",
                    format!("{path}/align"),
                    json!({"transition": tr.id}),
                );
            }
            transitions.push(tr);
        }
        // #504: each stage's shot, framed once (its kept items bounded over the document's span).
        let transport = program.motion.transport;
        let (from, until) = (
            transport.start,
            transport.start + transport.span.unwrap_or(0),
        );
        let mut stage = Vec::with_capacity(program.motion.shots.len());
        for s in &program.motion.shots {
            let def = shots_json
                .and_then(|m| m.get(&s.id))
                .and_then(Value::as_object);
            stage.push(match def {
                Some(def) if !def.contains_key("start") && cameras[s.camera].own.is_some() => {
                    let r = Raw {
                        id: s.id.clone(),
                        def,
                        camera: s.camera,
                        start: from,
                        end: until,
                    };
                    Some(Plan::shot_of(doc, program, &cameras, &r, &frame, planted)?)
                }
                _ => None,
            });
        }
        Ok(Some(Plan {
            stage,
            staged: program.inputs.staged.clone(),
            size,
            safe,
            frame_rate: rate,
            shots,
            transitions,
            slow: doc
                .get("transport")
                .and_then(|t| t.get("reduced_motion"))
                .and_then(Value::as_str)
                == Some("slow"),
            doc_camera: doc
                .get("camera")
                .and_then(Value::as_str)
                .and_then(|c| cameras.iter().position(|x| x.id == c)),
            groups: entries_in(doc.get("items"))
                .filter_map(|(id, item)| Some((id.clone(), Parallax::of(id, item).ok()??)))
                .collect(),
            cameras,
        }))
    }

    pub(super) fn shot_of(
        doc: &Map<String, Value>,
        program: &Program,
        cameras: &[Camera],
        r: &Raw,
        frame: &Frame,
        planted: Planted,
    ) -> Result<Shot, Refused> {
        let s = r.def;
        let id = &r.id;
        let path = format!("shots/{id}");
        let cam = &cameras[r.camera];
        let ctx = Ctx::timeline(doc, program.motion.frame_rate)?;
        let mv = match s.get("move") {
            None => Move::Hold,
            Some(Value::String(m)) => match m.as_str() {
                "hold" => Move::Hold,
                "push" => Move::Push,
                "pull" => Move::Pull,
                "pan" => Move::Pan,
                "orbit" => Move::Orbit,
                "slam" => Move::Slam,
                "shake" => Move::Shake,
                "log_zoom" => Move::LogZoom,
                "lens_zoom" => Move::LensZoom,
                _ => return bad(format!("{path}/move")),
            },
            Some(Value::Object(m)) if m.len() == 1 && m.contains_key("follow_forward") => {
                let item = m["follow_forward"].as_str();
                let Some(i) = program.items.iter().position(|x| Some(x.as_str()) == item) else {
                    return refused(
                        "ref_unresolved",
                        format!("{path}/move/follow_forward"),
                        json!({"shot": id}),
                    );
                };
                Move::FollowForward(i)
            }
            Some(Value::Object(m)) if m.len() == 1 && m.contains_key("follow") => {
                Move::Follow(Path::of(&m["follow"], &format!("{path}/move/follow"))?)
            }
            Some(_) => return bad(format!("{path}/move")),
        };
        let Some(own) = cam.own else {
            return refused(
                "out_of_range",
                format!("items/{}/params", cam.id),
                json!({"shot": id, "why": "the camera's params aren't a pose"}),
            );
        };
        if cam.flat && matches!(mv, Move::Orbit | Move::LensZoom) {
            return refused(
                "shot_move",
                format!("{path}/move"),
                json!({"shot": id, "why": "this move turns a 3D camera; it's refused in 2D"}),
            );
        }
        let ease = ease_named(s.get("ease"), &format!("{path}/ease"))?;
        let by_default = match mv {
            Move::Push | Move::Pull | Move::LensZoom => 0.15,
            Move::Pan => {
                if own.perspective() {
                    15.0
                } else {
                    0.25
                }
            }
            Move::Orbit => 30.0,
            Move::Slam => 1.7,
            Move::Shake => 0.5,
            _ => 0.0,
        };
        let by = num(s.get("by"), &format!("{path}/by"))?.unwrap_or(by_default);
        let angle = num(s.get("angle"), &format!("{path}/angle"))?.unwrap_or(0.0);
        let roll = num(s.get("roll"), &format!("{path}/roll"))?.unwrap_or(0.0);
        // The base orientation: the camera's own, with the shot's explicit pose over it.
        let target = match s.get("target") {
            Some(v) => vec3(v, &format!("{path}/target"))?,
            None => own.target,
        };
        let mut base = Pose {
            target,
            roll,
            ..own
        };
        if !own.flat {
            let (mut az, mut el) = own.angles();
            let mut d = own.distance();
            if let Some(o) = s.get("orbit").and_then(Value::as_object) {
                az = num(o.get("azimuth"), &format!("{path}/orbit/azimuth"))?.unwrap_or(az);
                el = num(o.get("elevation"), &format!("{path}/orbit/elevation"))?.unwrap_or(el);
                d = num(o.get("distance"), &format!("{path}/orbit/distance"))?.unwrap_or(d);
            }
            if let Some(w) = num(s.get("view_width"), &format!("{path}/view_width"))? {
                if own.perspective() {
                    d = w / (2.0 * tan(rad(own.fov) / 2.0));
                } else {
                    base.view_width = w;
                }
            }
            base.position = add(target, scale(orbit_direction(az, el), d));
        } else {
            if let Some(w) = num(s.get("view_width"), &format!("{path}/view_width"))? {
                base.view_width = w;
            }
            base.position = target;
        }
        if planted == Planted::ShotWritesRoll0 {
            base.roll = 0.0;
        }
        if own.mapping.bends() && s.contains_key("frame") {
            return unframed(
                format!("{path}/frame"),
                json!({"shot": id, "why": format!(
                    "a {} lens has no framing solve: give the shot its pose, or key it",
                    own.mapping.name()
                )}),
            );
        }
        let framing = match s.get("frame").and_then(Value::as_object) {
            Some(f) => Some(framing_of(f, cam.fit.as_ref(), &format!("{path}/frame"))?),
            None => None,
        };
        let mut union = None;
        let mut follow = None;
        let framed = match framing.as_ref().filter(|f| !f.keep.is_empty()) {
            Some(f) => {
                // A follow move takes the fit's centre from the move: it sizes to the item at the start.
                let u = match mv {
                    Move::FollowForward(_) => at_start(program, doc, &f.keep, r.start, id)?,
                    _ => union_over(program, doc, &f.keep, r.start, r.end, id)?,
                };
                union = Some(u);
                // #407: a shot's one framed pose is its explicit pose where it sets one (a view
                // width), else a fit of its kept items (Shot).
                if s.get("view_width").is_some() {
                    base
                } else {
                    fit(&base, &u, f.pad, f.fill, frame.place_px(f.place), frame)
                }
            }
            None => base,
        };
        if let Move::FollowForward(item) = mv {
            // Baked at check: the running maximum of the item's x plus a lead, smoothed by a
            // Gaussian, so the target never moves back and seeking equals playing.
            let mut state = program.state();
            let raw: Vec<f64> = grid(r.start, r.end + FOLLOW_STEP, FOLLOW_STEP)
                .into_iter()
                .map(|t| {
                    program.evaluate(t, Validity::Full, &mut state);
                    state.slots[item * TRANSFORM]
                })
                .collect();
            let first = raw.first().copied().unwrap_or(0.0);
            let mut high = f64::NEG_INFINITY;
            let maxed: Vec<f64> = raw
                .iter()
                .map(|x| {
                    high = high.max(*x);
                    high - first
                })
                .collect();
            let sigma = 24.0;
            let reach = 72i64;
            let weights: Vec<f64> = (-reach..=reach)
                .map(|k| exp(-((k * k) as f64) / (2.0 * sigma * sigma)))
                .collect();
            let total: f64 = weights.iter().sum();
            let n = maxed.len() as i64;
            let smooth: Vec<f64> = (0..n)
                .map(|i| {
                    (-reach..=reach)
                        .map(|k| {
                            weights[(k + reach) as usize] * maxed[(i + k).clamp(0, n - 1) as usize]
                        })
                        .sum::<f64>()
                        / total
                })
                .collect();
            follow = Some(smooth.into_iter().map(|d| framed.target[0] + d).collect());
        }
        let glide = match s.get("join") {
            None | Some(Value::Null) => None,
            Some(Value::String(j)) if j == "cut" => None,
            Some(Value::Object(j)) if j.contains_key("glide") => {
                Some(match j["glide"].get("span") {
                    None => FLICKS_PER_SECOND * 4 / 5,
                    v => time_of(v, &ctx, &format!("{path}/join/glide/span"))?,
                })
            }
            Some(_) => return bad(format!("{path}/join")),
        };
        let shake = match s.get("shake").and_then(Value::as_object) {
            Some(k) => Some(Shake {
                by: num(k.get("by"), &format!("{path}/shake/by"))?.unwrap_or(0.5),
                hz: num(k.get("hz"), &format!("{path}/shake/hz"))?.unwrap_or(2.0),
                roll: num(k.get("roll"), &format!("{path}/shake/roll"))?.unwrap_or(0.0),
            }),
            None if mv == Move::Shake => Some(Shake {
                by,
                hz: num(s.get("hz"), &format!("{path}/hz"))?.unwrap_or(2.0),
                roll: 0.0,
            }),
            None => None,
        };
        let from = match mv {
            Move::LogZoom => Some(if s.get("by").is_some() {
                framed.widened(by)
            } else {
                // From a fit of the first kept item at the shot's start.
                match framing
                    .as_ref()
                    .and_then(|f| f.keep.first().map(|k| (f, k)))
                {
                    Some((f, k)) => {
                        let u = at_start(program, doc, std::slice::from_ref(k), r.start, id)?;
                        fit(&base, &u, f.pad, f.fill, frame.place_px(f.place), frame)
                    }
                    None => framed.widened(0.01),
                }
            }),
            _ => None,
        };
        Ok(Shot {
            id: id.clone(),
            camera: r.camera,
            start: r.start,
            end: r.end,
            moves: mv,
            ease,
            by,
            angle,
            framed,
            from,
            glide,
            keyed: s.get("keyed").and_then(Value::as_bool).unwrap_or(false),
            essential: s.get("essential").and_then(Value::as_bool).unwrap_or(false),
            shake,
            look: s.get("look").and_then(Value::as_str).map(str::to_string),
            regions: regions_of(s, &path)?,
            union,
            follow,
        })
    }

    /// The camera at index `cam` at t.
    pub fn shown(&self, cam: usize, t: i64, at: &At) -> Shown {
        let mut out = self.shown_bare(cam, t, at);
        if !at.reduced {
            out.pose = self.kicked(cam, &out.pose, t, at);
        }
        out
    }

    /// Shot `i`'s side of a transition at t: its own pose at t, as if it alone wrote the camera,
    /// its camera's kick applied.
    pub fn side(&self, i: usize, t: i64, at: &At) -> Pose {
        let pose = self.shot_pose(i, t.min(self.shots[i].end), at).pose;
        if at.reduced {
            pose
        } else {
            self.kicked(self.shots[i].camera, &pose, t, at)
        }
    }

    /// The shot that writes camera `cam` at t: the active one, else the last one that ended.
    pub fn shot_at(&self, cam: usize, t: i64) -> Option<usize> {
        let mine = || {
            self.shots
                .iter()
                .enumerate()
                .filter(|(_, s)| s.camera == cam)
        };
        mine()
            .filter(|(_, s)| s.start <= t && t < s.end)
            .map(|(i, _)| i)
            .next_back()
            .or_else(|| {
                mine()
                    .filter(|(_, s)| s.end <= t)
                    .max_by_key(|(_, s)| s.end)
                    .map(|(i, _)| i)
            })
    }

    pub(super) fn shown_bare(&self, cam: usize, t: i64, at: &At) -> Shown {
        self.shown_upto(cam, self.staged.get(cam).map_or(0, Vec::len), t, at)
    }

    /// [`Plan::shown_bare`] counting only the camera's first `n` stage shots: a stage shot's
    /// pose first, else the timeline's.
    pub(super) fn shown_upto(&self, cam: usize, n: usize, t: i64, at: &At) -> Shown {
        if let Some(shown) = self.staged(cam, n, t, at) {
            return shown;
        }
        let camera = &self.cameras[cam];
        // A whip's window turns the side it shows (Transition: whip).
        for tr in &self.transitions {
            let Kind::Whip { angle, sweep } = tr.kind else {
                continue;
            };
            if self.shots[tr.from].camera != cam || t < tr.start || t >= tr.end || at.reduced {
                continue;
            }
            let side = if t < tr.cut { tr.from } else { tr.to };
            let pose = self.shot_pose(side, t, at).pose;
            let half = (tr.end - tr.start) as f64 / 2.0;
            let quad_in_out = |x: f64| {
                if x < 0.5 {
                    2.0 * x * x
                } else {
                    1.0 - 2.0 * (1.0 - x) * (1.0 - x)
                }
            };
            let a = if t < tr.cut {
                let x = (t - tr.start) as f64 / half;
                sweep
                    * if at.planted == Planted::WhipEasesHalves {
                        quad_in_out(x)
                    } else {
                        x * x
                    }
            } else {
                let x = (t - tr.cut) as f64 / half;
                -sweep
                    * if at.planted == Planted::WhipEasesHalves {
                        1.0 - quad_in_out(x)
                    } else {
                        (1.0 - x) * (1.0 - x)
                    }
            };
            let turned = if pose.flat {
                pose
            } else {
                let (y, p) = yaw_pitch(sub(pose.target, pose.position));
                aimed(&pose, y + a * cos(rad(angle)), p - a * sin(rad(angle)))
            };
            return Shown {
                pose: turned,
                shot: Some(side),
                stage: None,
                dissolve: None,
                moving: true,
            };
        }
        match self.shot_at(cam, t) {
            Some(i) if t < self.shots[i].end => self.shot_pose(i, t, at),
            Some(i) => Shown::still(self.shot_pose(i, self.shots[i].end, at).pose, Some(i)),
            None => {
                let origin = Pose {
                    position: [0.0; 3],
                    target: [0.0; 3],
                    fov: 0.0,
                    view_width: 1.0,
                    roll: 0.0,
                    flat: true,
                    mapping: Mapping::Rectilinear,
                };
                let own = (at.keyed)(cam).or(camera.own);
                Shown::still(own.unwrap_or(origin), None)
            }
        }
    }

    /// Shot `i`'s pose at t (at its end, its last pose), with its glide, its shake and reduced
    /// motion.
    pub(super) fn shot_pose(&self, i: usize, t: i64, at: &At) -> Shown {
        let s = &self.shots[i];
        if s.keyed {
            return Shown::still((at.keyed)(s.camera).unwrap_or(s.framed), Some(i));
        }
        let reduced_cut = at.reduced && !self.slow && !s.essential;
        let span = (s.end - s.start).max(1);
        let mut dissolve = None;
        let mut moving = s.moves != Move::Hold || s.shake.is_some();
        let mut pose = if reduced_cut && s.moves.animates() {
            // Under reduced motion a move cuts to its final framing at its midpoint, with a 200 ms
            // dissolve (Transport).
            let a = s.moved(&s.at_u(0.0), s.start, at.planted);
            let b = s.moved(&s.at_u(1.0), s.end, at.planted);
            moving = false;
            let (shown, faded) = cut_at(s.start + span / 2, &a, &b, t);
            dissolve = faded;
            shown
        } else if at.reduced && matches!(s.moves, Move::Slam) {
            s.framed
        } else {
            s.moved(&s.u(t), t, at.planted)
        };
        if let Some(g) = s.glide.filter(|g| *g > 0 && t < s.start + g) {
            let before = self
                .shots
                .iter()
                .enumerate()
                .filter(|(k, p)| p.camera == s.camera && p.end <= s.start && *k != i)
                .max_by_key(|(_, p)| p.end)
                .map(|(k, p)| self.shot_pose(k, p.end, at).pose)
                .or(self.cameras[s.camera].own);
            if let Some(before) = before {
                let (glided, faded, glides) =
                    joined(&before, &pose, s.start, g, s.ease, t, reduced_cut);
                pose = glided;
                dissolve = faded.or(dissolve);
                moving |= glides;
            }
        }
        if let Some(k) = s.shake.filter(|_| !at.reduced) {
            pose = self.shaken(s, &pose, k, t, at);
        }
        Shown {
            pose,
            shot: Some(i),
            stage: None,
            dissolve,
            moving,
        }
    }

    /// #504: what camera `cam` shows at t from its stage shots, counting the first `n`: the
    /// latest at or before t, unless a timeline shot started after it, glides from the pose shown
    /// at its entry into its stage's framed pose (Control: "A stage's shot starts at the stage's
    /// entry and, unless it says `join: cut`, glides there over 0.8 s from the pose shown").
    /// `None` where no stage shot writes the camera at t.
    pub(super) fn staged(&self, cam: usize, n: usize, t: i64, at: &At) -> Option<Shown> {
        let list = self.staged.get(cam)?;
        let k = list[..n.min(list.len())]
            .partition_point(|s| s.t <= t)
            .checked_sub(1)?;
        let st = list[k];
        let stage = self.stage.get(st.shot)?.as_ref()?;
        if self
            .shots
            .iter()
            .any(|s| s.camera == cam && s.start > st.t && s.start <= t)
        {
            return None;
        }
        // The pose shown at the entry: the earlier stage shots' and the timeline's.
        let before = self.shown_upto(cam, k, st.t, at).pose;
        let reduced = at.reduced && !self.slow && !stage.essential;
        let (mut pose, dissolve, moving) =
            joined(&before, &stage.framed, st.t, st.span, st.ease, t, reduced);
        if at.planted == Planted::StageGlideMovesTargetOnly {
            pose.position = stage.framed.position;
        }
        Some(Shown {
            pose,
            shot: None,
            stage: Some(st.shot),
            dissolve,
            moving,
        })
    }

    /// The pose turned by the shot's shake: lattice noise of (t × hz, the shot's ID) on yaw and
    /// pitch, and on roll, never past `by` (Shot).
    pub(super) fn shaken(&self, s: &Shot, pose: &Pose, k: Shake, t: i64, at: &At) -> Pose {
        let seed = fnv1a(&s.id);
        let x = if at.planted == Planted::ShakeFreshPerFrame {
            self.frame_of(t) as f64 + 0.5
        } else {
            t as f64 / F * k.hz
        };
        let (mut ex, mut ey) = (noise(seed, x), noise(seed ^ 0x5bd1_e995, x));
        let m = sqrt(ex * ex + ey * ey);
        if m > 1.0 {
            ex /= m;
            ey /= m;
        }
        let er = noise(seed ^ 0x2545_f491, x);
        let mut out = if pose.flat {
            let w = pose.view_width / self.size[0];
            let target = [
                pose.target[0] + ex * k.by * w,
                pose.target[1] - ey * k.by * w,
                pose.target[2],
            ];
            Pose {
                position: target,
                target,
                ..*pose
            }
        } else {
            tilted(pose, ex, ey, k.by)
        };
        out.roll = pose.roll + er * k.roll;
        out
    }

    pub(super) fn frame_of(&self, t: i64) -> i64 {
        let (p, q) = self.frame_rate;
        (i128::from(t) * i128::from(p)).div_euclid(i128::from(FLICKS_PER_SECOND) * i128::from(q))
            as i64
    }

    /// The camera's kicks at t added to `pose` (Camera `camera@1`: kick): their sum clamped to
    /// `by`, in an indexed look rounded to whole target pixels.
    pub(super) fn kicked(&self, cam: usize, pose: &Pose, t: i64, at: &At) -> Pose {
        let camera = &self.cameras[cam];
        let seed = fnv1a(&camera.id);
        let (mut ox, mut oy, mut by) = (0.0, 0.0, 0.0f64);
        for k in camera.kicks.iter().filter(|k| k.at <= t && t < k.at + k.s) {
            let u = (t - k.at) as f64 / k.s as f64;
            let w = (1.0 - u) * (1.0 - u);
            let x = if at.planted == Planted::KickFreshPerFrame {
                self.frame_of(t) as f64 + 0.5
            } else {
                t as f64 / F * k.hz
            };
            let ks = seed ^ k.index.wrapping_mul(0x9E37_79B9);
            ox += noise(ks, x) * k.by * w;
            oy += noise(ks ^ 0x5bd1_e995, x) * k.by * w;
            by = by.max(k.by);
        }
        if by == 0.0 {
            return *pose;
        }
        ox = ox.clamp(-by, by);
        oy = oy.clamp(-by, by);
        if pose.perspective() {
            let mut p = tilted(pose, ox / by, oy / by, by);
            p.roll = pose.roll;
            return p;
        }
        let per_px = match at.indexed {
            Some(w) => {
                ox = ox.round();
                oy = oy.round();
                pose.view_width / w
            }
            None => pose.view_width / self.size[0],
        };
        let d = [ox * per_px, oy * per_px];
        let target = [pose.target[0] + d[0], pose.target[1] + d[1], pose.target[2]];
        let position = if pose.flat {
            target
        } else {
            [
                pose.position[0] + d[0],
                pose.position[1] + d[1],
                pose.position[2],
            ]
        };
        Pose {
            position,
            target,
            ..*pose
        }
    }

    /// The sub-samples a frame at t averages under motion blur (Motion blur: stratified over the
    /// shutter centred on t), each with the shot whose side it draws, inside a declared move.
    pub fn blur(
        &self,
        cam: usize,
        t: i64,
        at: &At,
        shutter: f64,
        samples: u32,
    ) -> Vec<(i64, Option<usize>, Pose)> {
        if at.reduced || samples == 0 || !self.shown(cam, t, at).moving {
            return Vec::new();
        }
        let (p, q) = self.frame_rate;
        let open = shutter / 360.0 * F * f64::from(q) / f64::from(p);
        (0..samples)
            .map(|k| {
                let dt = ((f64::from(k) + 0.5) / f64::from(samples) - 0.5) * open;
                let ts = t + dt.round() as i64;
                let shown = self.sampled(cam, (t, ts), at);
                (ts, shown.shot, shown.pose)
            })
            .collect()
    }

    pub fn sampled(&self, cam: usize, (t, ts): (i64, i64), at: &At) -> Shown {
        let shown = self.shown(cam, ts, at);
        let frame = self.shown(cam, t, at);
        let Some(i) = frame.shot else {
            return shown;
        };
        if shown
            .shot
            .is_none_or(|j| j != i && !self.moves_across(i, j))
        {
            return Shown {
                pose: self.side(i, ts.max(self.shots[i].start), at),
                dissolve: None,
                ..frame
            };
        }
        shown
    }

    fn moves_across(&self, i: usize, j: usize) -> bool {
        let (a, b) = (&self.shots[i], &self.shots[j]);
        let later = if a.start > b.start { a } else { b };
        let glides = a.camera == b.camera && later.glide.is_some_and(|g| g > 0);
        glides
            || self.transitions.iter().any(|tr| {
                matches!(tr.kind, Kind::Whip { .. })
                    && ((tr.from, tr.to) == (i, j) || (tr.from, tr.to) == (j, i))
            })
    }

    /// A keyed shot's pose: its camera's own params as the program's channels write them.
    pub fn keyed_pose(&self, cam: usize, program: &Program, state: &State) -> Option<Pose> {
        let camera = &self.cameras[cam];
        let mut params = Value::Object(camera.params.clone());
        params.as_object_mut()?.remove("kick");
        let (_, fields) = program.item_values(state, &camera.id)?;
        for (path, value) in fields {
            if path.first().map(String::as_str) != Some("params") {
                continue;
            }
            let pointer = format!("/{}", path[1..].join("/"));
            let v = match value {
                Datum::Num(x) => json!(x),
                Datum::Nums(xs) => json!(xs),
                _ => continue,
            };
            if let Some(slot) = params.pointer_mut(&pointer) {
                *slot = v;
            }
        }
        let path = format!("items/{}/params", camera.id);
        Pose::read(params.as_object()?, &path)
    }

    fn kicks(&self) -> impl Iterator<Item = &Kick> {
        self.cameras.iter().flat_map(|camera| &camera.kicks)
    }

    pub(crate) fn ends(&self) -> impl Iterator<Item = i64> + '_ {
        let shots = self.shots.iter().map(|shot| shot.end);
        shots.chain(self.kicks().map(|kick| kick.at + kick.s))
    }

    pub(crate) fn flat_view_moves(&self, t: i64) -> Option<i64> {
        let at = At {
            reduced: false,
            planted: Planted::None,
            indexed: None,
            keyed: &|_| None,
        };
        let mut flat = (0..self.cameras.len()).filter(|c| self.cameras[*c].orthographic());
        let kicked = self
            .kicks()
            .any(|kick| kick.at <= t && t < kick.at + kick.s);
        if kicked || flat.any(|camera| self.shown(camera, t, &at).moving) {
            return Some(t + 1);
        }
        let shots = self.shots.iter().map(|shot| shot.start);
        let kicks = self.kicks().map(|kick| kick.at);
        let whips = self.transitions.iter().map(|transition| transition.start);
        let starts = shots.chain(kicks).chain(whips);
        starts.chain(self.ends()).filter(|at| *at > t).min()
    }

    /// The index of the camera named `id`.
    pub fn camera(&self, id: &str) -> Option<usize> {
        self.cameras.iter().position(|c| c.id == id)
    }

    /// #508: the camera the picture shows at t, from camera `main` and each camera no item views
    /// through: the one whose shot came in last at or before t (a timeline shot's start, a stage
    /// shot's entry); `main` on a tie or where no other camera's shot has.
    pub fn showing(&self, doc: &Value, main: usize, t: i64) -> usize {
        let viewed = |id: &str| {
            entries_in(doc.get("items")).any(|(_, i)| {
                ["/params/camera", "/params/view/camera"]
                    .iter()
                    .any(|p| i.pointer(p).and_then(Value::as_str) == Some(id))
            })
        };
        let came_in = |c: usize| {
            let timeline = self
                .shots
                .iter()
                .filter(|s| s.camera == c && s.start <= t)
                .map(|s| s.start);
            let staged = self
                .staged
                .get(c)
                .into_iter()
                .flatten()
                .filter(|s| s.t <= t);
            timeline.chain(staged.map(|s| s.t)).max()
        };
        let mut best = (came_in(main), main);
        for c in (0..self.cameras.len()).filter(|c| *c != main) {
            let at = came_in(c);
            if at > best.0 && !viewed(&self.cameras[c].id) {
                best = (at, c);
            }
        }
        best.1
    }
}

fn camera_writers(doc: &Value, camera: &str) -> Vec<(String, String)> {
    let own = |section: &str| (format!("/{section}"), format!("items/{camera}"));
    let mut writers = vec![own("channels"), own("drivers")];
    let placements = doc.get("placements").and_then(Value::as_object);
    for placement in placements.into_iter().flat_map(Map::values) {
        let clip = placement["clip"].as_str().unwrap_or_default();
        let slots = placement.get("slots").and_then(Value::as_object);
        for (slot, bound) in slots.into_iter().flatten() {
            let list = bound.as_array().map(Vec::as_slice);
            if list
                .unwrap_or(std::slice::from_ref(bound))
                .iter()
                .any(|id| id == camera)
            {
                writers.push((format!("/clips/{clip}/channels"), format!("slot:{slot}")));
            }
        }
    }
    writers
}

fn pose_field<'a>(writer: &'a Value, owner: &str) -> Option<&'a str> {
    let field = writer["target"].as_str()?.strip_prefix(owner)?;
    let field = field.strip_prefix("/params/")?;
    let named = field.split('/').next()?;
    POSE_FIELDS.contains(&named).then_some(field)
}

pub fn moves_camera(doc: &Value) -> bool {
    let Some(camera) = doc.get("camera").and_then(Value::as_str) else {
        return false;
    };
    let shots = doc.get("shots").and_then(Value::as_object);
    shots.is_some_and(|shots| !shots.is_empty())
        || camera_writers(doc, camera).iter().any(|(section, owner)| {
            let writers = doc.pointer(section).and_then(Value::as_object);
            let mut writers = writers.into_iter().flat_map(Map::values);
            writers.any(|w| pose_field(w, owner).is_some())
        })
}

pub fn camera_at(doc: &Value, t: i64, program: &Program) -> Option<Map<String, Value>> {
    camera_in(doc, (t, false), program)
}

pub fn camera_in(
    doc: &Value,
    (t, reduced): (i64, bool),
    program: &Program,
) -> Option<Map<String, Value>> {
    if !moves_camera(doc) {
        return None;
    }
    let mut state = program.state();
    program.evaluate(t, Validity::Unasked, &mut state);
    let filmed = shown_at(doc, (t, reduced), program, &state).filter(|(id, _)| {
        let mut cameras = program.shots.iter().flat_map(|plan| &plan.cameras);
        cameras.any(|camera| camera.id == *id && camera.own.is_some())
    });
    let id = match &filmed {
        Some((id, _)) => *id,
        None => doc["camera"].as_str()?,
    };
    let mut film = json!({"items": {id: doc["items"][id]}});
    if let Some((_, pose)) = &filmed {
        pose_camera(&mut film, id, pose)?;
    }
    let mut items = crate::wire::items_where(film.as_object()?, program, &state, |_| true);
    items.remove(id)?["params"].as_object().cloned()
}

pub fn release_camera(doc: &mut Value, camera: &str) {
    for (section, owner) in camera_writers(doc, camera) {
        let writers = doc.pointer_mut(&section).and_then(Value::as_object_mut);
        for writer in writers.into_iter().flat_map(Map::values_mut) {
            if let Some(field) = pose_field(writer, &owner) {
                writer["target"] = json!(format!("{owner}/params/authored/{field}"));
            }
        }
    }
}

pub fn posed(doc: &Value, t: i64) -> Option<Value> {
    posed_in(doc, t, t)
}

pub fn posed_in(doc: &Value, t: i64, at: i64) -> Option<Value> {
    doc.get("shots")?.as_object()?;
    let program = Program::compile(doc.as_object()?).ok()?;
    posed_with(doc, &program, (t, at), false)
}

pub fn posed_with(
    doc: &Value,
    program: &Program,
    (t, at): (i64, i64),
    reduced: bool,
) -> Option<Value> {
    doc.get("shots")?.as_object()?;
    let mut state = program.state();
    program.evaluate(at, Validity::Full, &mut state);
    posed_by(doc, shown_at(doc, (t, reduced), program, &state)?)
}

pub fn posed_at(doc: &Value, at: (i64, bool), program: &Program, state: &State) -> Option<Value> {
    posed_by(doc, shown_at(doc, at, program, state)?)
}

fn posed_by(doc: &Value, (id, pose): (&str, Pose)) -> Option<Value> {
    let mut out = doc.clone();
    pose_camera(&mut out, id, &pose)?;
    Some(out)
}

const UNPOSED: &str = "unposed";

pub fn pose_camera(doc: &mut Value, id: &str, pose: &Pose) -> Option<()> {
    let main = std::mem::replace(&mut doc["camera"], json!(id));
    let params = doc
        .pointer_mut(&format!("/items/{id}/params"))?
        .as_object_mut()?;
    let own = Value::Object(params.clone());
    for k in ["orbit", "view_width", "fit", "kick"] {
        params.remove(k);
    }
    if !pose.flat {
        params.insert("position".into(), json!(pose.position));
    }
    params.insert("target".into(), json!(pose.target));
    params.insert("roll".into(), json!(pose.roll));
    if !pose.perspective() {
        params.insert("view_width".into(), json!(pose.view_width));
    } else if !sets_focal_length(params.get("lens")) {
        params.insert("fov".into(), json!(pose.fov));
    }
    let kept = doc.as_object_mut()?.entry(UNPOSED);
    let kept = kept.or_insert_with(|| json!({"camera": main, "params": {}}));
    kept["params"].as_object_mut()?.entry(id).or_insert(own);
    Some(())
}

pub(crate) fn keep_poses(doc: &Map<String, Value>, items: &mut Map<String, Value>) {
    let posed = doc.get(UNPOSED).and_then(|own| own.get("params"));
    for (id, _) in entries_in(posed) {
        let own = (doc.get("items")).and_then(|items| items.get(id)?.get("params"));
        let drawn = items.get_mut(id).and_then(|cam| cam.get_mut("params"));
        let (Some(own), Some(Value::Object(drawn))) = (own, drawn) else {
            continue;
        };
        for field in [
            "position",
            "target",
            "orbit",
            "roll",
            "fov",
            "view_width",
            "fit",
        ] {
            match own.get(field) {
                Some(value) => drawn.insert(field.into(), value.clone()),
                None => drawn.remove(field),
            };
        }
    }
}

pub fn unposed(doc: &Value) -> Option<Value> {
    let own = doc.get(UNPOSED)?;
    let mut out = doc.clone();
    for (id, params) in entries_in(own.get("params")) {
        *out.pointer_mut(&format!("/items/{id}/params"))? = params.clone();
    }
    out["camera"] = own["camera"].clone();
    out.as_object_mut()?.remove(UNPOSED);
    Some(out)
}

pub fn shown_at<'p>(
    doc: &Value,
    (t, reduced): (i64, bool),
    program: &'p Program,
    state: &State,
) -> Option<(&'p str, Pose)> {
    let shots = doc.get("shots")?.as_object()?;
    let staged = entries_in(doc.get("controls"))
        .any(|(_, c)| entries_in(c.get("stages")).any(|(_, s)| s.get("shot").is_some()));
    if !shots.values().any(|s| s.get("start").is_some()) && !staged {
        return None;
    }
    let plan = program.shots.as_deref()?;
    let (clock, t) = (t, program.shot_position(t));
    let cam = plan.showing(doc, plan.camera(doc.get("camera")?.as_str()?)?, t);
    let keyed = |c: usize| plan.keyed_pose(c, program, state);
    let pose = plan
        .sampled(
            cam,
            (t, t + state.t - clock),
            &At {
                reduced,
                planted: Planted::None,
                indexed: None,
                keyed: &keyed,
            },
        )
        .pose;
    Some((plan.cameras[cam].id.as_str(), pose))
}

#[cfg(test)]
mod tests {
    use super::*;

    const S: i64 = FLICKS_PER_SECOND;

    fn filmed(shots: Value) -> Value {
        json!({
            "transport": {"span": "2s"},
            "camera": "cam",
            "items": {"cam": {"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, 0],
                "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "fov": 40}}},
            "shots": shots,
        })
    }

    fn turning(shots: Value) -> Value {
        let keys = |to: f64| json!({"a": {"t": "0s", "value": 0, "interp": "linear"}, "b": {"t": "2s", "value": to, "interp": "linear"}});
        let mut doc = filmed(shots);
        doc["channels"] = json!({
            "turn": {"target": "items/cam/params/orbit/azimuth", "type": "f32", "keys": keys(90.0)},
            "rise": {"target": "items/cam/params/target/1", "type": "f32", "keys": keys(2.0)},
        });
        doc
    }

    fn drawn(doc: &Value, t: i64) -> Pose {
        let posed = posed(doc, t).unwrap();
        let map = posed.as_object().unwrap();
        let program = Program::compile(map).unwrap();
        let mut state = program.state();
        program.evaluate(t, Validity::Full, &mut state);
        let items = crate::eval::written(map, &program, &state);
        let cam = items.get("cam").unwrap_or(&map["items"]["cam"]);
        pose_of(cam["params"].as_object().unwrap())
    }

    fn pose_of(params: &Map<String, Value>) -> Pose {
        let params = deep_canvas::kinds::with_defaults("camera@1", params);
        let spec = Spec::read(&params, "cam").expect("the camera a shot posed can be read");
        Pose::of_core(&spec.pose(&spec.rig("cam").unwrap(), &Offsets::default()))
    }

    fn whipped() -> Value {
        let mut doc = turning(json!({
            "one": {"start": "0s", "end": "1s", "camera": "cam", "keyed": true},
            "two": {"start": "1s", "end": "2s", "camera": "cam", "keyed": true},
        }));
        doc["transitions"] = json!({"w": {"from": "one", "to": "two", "kind": "whip", "span": "1s",
            "whip": {"angle": 0, "sweep": 20}}});
        doc
    }

    #[test]
    fn a_camera_follows_its_channels_until_its_first_shot() {
        let doc =
            turning(json!({"late": {"start": "1s", "end": "2s", "camera": "cam", "keyed": true}}));
        let away = scale(orbit_direction(22.5, 0.0), 10.0);
        let (pose, eye) = (drawn(&doc, S / 2), add([0.0, 0.5, 0.0], away));
        assert!(
            length(sub(pose.position, eye)) < 1e-6,
            "half a second before its first shot the camera is {pose:?}, not at {eye:?}"
        );
    }

    #[test]
    fn a_shot_is_shown_by_the_timelines_position_and_not_by_the_clock() {
        let shot = |start: &str, end: &str, azimuth: f64| {
            json!({"start": start, "end": end, "camera": "cam", "move": "hold", "target": [0, 0, 0],
                "orbit": {"azimuth": azimuth, "elevation": 0, "distance": 10}})
        };
        let doc = filmed(json!({"one": shot("0s", "1s", 0.0), "two": shot("1s", "2s", 70.0)}));
        let eye = |doc: &Value, t: i64| drawn(doc, t).position;
        let [one, two] = [S / 2, 3 * S / 2].map(|t| eye(&doc, t));
        assert!(
            length(sub(one, two)) > 5.0,
            "the shots stand on two sides: {one:?} and {two:?}"
        );
        let mut looped = doc.clone();
        looped["transport"]["loop"] = json!("wrap");
        assert_eq!(
            [5 * S / 2, 7 * S / 2].map(|t| eye(&looped, t)),
            [one, two],
            "a loop's second pass shows its shots again"
        );
        let mut jumped = doc;
        jumped["markers"] = json!({
            "skip": {"kind": "section", "name": "Skip", "t": "0.5s", "goto": "on"},
            "on": {"kind": "section", "name": "On", "t": "1.25s"},
        });
        assert_eq!(
            eye(&jumped, 3 * S / 4),
            two,
            "past a marker that jumps into the second shot, that shot is shown"
        );
    }

    #[test]
    fn a_keyed_shot_draws_what_its_channels_and_a_whip_make_of_its_camera() {
        let doc = whipped();
        for (t, turned) in [(S / 4, 0.0), (3 * S / 4, 5.0), (7 * S / 4, 0.0)] {
            let s = t as f64 / S as f64;
            let away = orbit_direction(45.0 * s, 0.0);
            let (pose, eye) = (drawn(&doc, t), add([0.0, s, 0.0], scale(away, 10.0)));
            let ahead = yaw_pitch(scale(away, -1.0)).0;
            let (yaw, pitch) = yaw_pitch(sub(pose.target, pose.position));
            let off = length(sub(pose.position, eye)) + (yaw - ahead - turned).abs() + pitch.abs();
            assert!(
                off < 1e-6,
                "at {s} s the camera is {pose:?}, not {turned}° aside of {eye:?}"
            );
        }
    }

    #[test]
    fn a_viewer_takes_over_the_camera_where_a_shot_draws_it() {
        let doc = whipped();
        let program = Program::compile(doc.as_object().unwrap()).unwrap();
        for t in [S / 4, 3 * S / 4, 7 * S / 4] {
            let taken = pose_of(&camera_at(&doc, t, &program).expect("the camera moves"));
            let shown = drawn(&doc, t);
            let off = length(sub(taken.position, shown.position))
                + length(sub(taken.target, shown.target));
            assert!(
                off < 1e-6,
                "at {t} the viewer starts from {taken:?}, not from {shown:?}"
            );
        }
    }
}
