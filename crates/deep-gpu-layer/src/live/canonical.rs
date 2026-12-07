use super::*;

/// The `canonical` call: the same render a `canonical` event makes, in a process with no live
/// session.
pub fn canonical(app: &mut App, out: &str, call: &Value) -> Value {
    let bad = |what: &str| refused("bad_input", what);
    let (Some(writer), Some(doc), Some(size), Some(frame), Some(purpose)) = (
        call["writer"].as_str().map(str::to_string),
        call["doc"].as_str().map(PathBuf::from),
        pair(&call["size"]),
        call["frame"].as_u64(),
        call["purpose"].as_str().and_then(Purpose::parse),
    ) else {
        return bad("canonical is {look, writer, doc, size, frame, purpose}");
    };
    let look = match Look3::read(&call["look"]) {
        Ok(l) => crate::flat::CallLook::of(l, call),
        Err(e) => return bad(&format!("look: {e}")),
    };
    let looks = match crate::regions::looks_of(call, None) {
        Ok(l) => l,
        Err(e) => return e,
    };
    let fps = call["fps"].as_u64().unwrap_or(60).max(1) as i64;
    let plants = Plants::of(app.planted);
    let wants = |name: &str| {
        call["targets"]
            .as_array()
            .is_some_and(|t| t.iter().any(|t| t == name))
    };
    let (final_, linear) = (wants("final"), wants("linear"));
    let out = (final_ || linear).then(|| out.to_string());
    let memo = app.memo.clone();
    app.worker.run(move |state| {
        let device = match state.gpu.recover() {
            Ok(d) => d,
            Err(e) => return refused("no_device", e),
        };
        let mut labels = Labels::sharing(memo);
        let admitted = read_payload(&doc).and_then(|payload| {
            admit(
                payload,
                &writer,
                "01jb3790000000000000000000",
                Some(size),
                &look,
                0,
                Path::Copy,
                &mut labels,
                None,
                None,
                None,
                true,
            )
        });
        let doc = match admitted {
            Ok(a) => a.doc,
            Err(issues) => return json!({"code": "refused", "issues": issues}),
        };
        let kit = Kit::new(&device);
        let t = (frame as i64 - 1) * FLICKS_PER_SECOND / fps;
        let mut c = render_canonical(
            &device,
            &kit,
            &look,
            &looks,
            &doc,
            size,
            t,
            purpose,
            None,
            None,
            &BTreeMap::new(),
            &mut labels,
            &plants,
            &[],
            out.as_deref().map(|o| (o, final_, linear)),
        );
        if let Some(o) = c.as_object_mut() {
            o.insert("frame".into(), json!(frame));
        }
        c
    })
}

#[allow(clippy::too_many_arguments)]
pub(super) fn render_canonical(
    device: &Arc<Device>,
    kit: &Kit,
    look: &Look3,
    looks: &BTreeMap<String, crate::regions::Named>,
    doc: &Value,
    size: [u32; 2],
    t: i64,
    purpose: Purpose,
    live: Option<(Rung, f64)>,
    surface: Option<Surface>,
    assets: &BTreeMap<String, PathBuf>,
    labels: &mut Labels,
    plants: &Plants,
    fail: &[String],
    out: Option<(&str, bool, bool)>,
) -> Value {
    let mut doc = doc.clone();
    doc["size"] = json!(size);
    let frames = Frames::compile(&doc)
        .and_then(|p| Frames::with_program(&doc, p, look, labels, Some(reader(assets))));
    let frames = match frames {
        Ok(f) => f,
        Err(r) => return refused(r.code, r.path),
    };
    let content = Content::Scene(Box::new(frames));
    let planted3 = crate::session3::msaa_planted(plants.planted);
    let mut view = match View::new(
        device,
        Path::Copy,
        size,
        1,
        content,
        1.0,
        0,
        look,
        labels,
        planted3,
        true,
    ) {
        Ok(v) => v,
        Err(e) => return refused("no_view", e),
    };
    if let Some(s) = surface {
        view.surface = s;
        view.scale = s.scale;
    }
    let independent = plants.planted == Some(Planted::RegionSidesClipIndependently);
    if let Err(e) = view.set_regions(device, &doc, look, looks, labels, planted3, independent) {
        return e;
    }
    #[cfg(feature = "test-meter")]
    let mut results: Cache<crate::testgpu::Made> = Cache::new(cache::Planted::default());
    #[cfg(feature = "test-meter")]
    {
        let (placed, burns) = crate::testgpu::items(&doc).unwrap_or_default();
        let reader = Reader {
            revision: 0,
            writer: "canonical".into(),
        };
        for p in &placed {
            if let Err(e) = results.read(&p.key, &reader, || {
                kit.test.make(device, &p.need, assets, &p.key)
            }) {
                return refused("asset_unreadable", e);
            }
        }
        view.test.set(device, kit, &placed, &burns, &results);
    }
    let (options, planted) = plants.ops;
    view.ops = DocOps::new(device, &doc, options, planted, fail);
    view.ops
        .hold_images(device, &crate::effects::held_images(&doc, assets));
    view.canonical_draws_live_only = plants.render_back_live_only;
    view.want_targets(&doc, plants.builds_unread_targets);
    let (rung, resolution) = live.unwrap_or((Rung::Base, 1.0));
    let drawing = Drawing {
        rung,
        offsets: Offsets::default(),
        effects_resolution: resolution,
        canonical: live.is_none() && surface.is_none(),
        settles: false,
    };
    let mut timer = Timer::new(device);
    timer.begin_frame();
    let mut encoder = device.device.create_command_encoder(&Default::default());
    if let Err(r) = view.draw(
        device,
        kit,
        look,
        t,
        &drawing,
        labels,
        &mut encoder,
        &mut timer,
        0,
    ) {
        return refused(r.code, r.path);
    }
    device.queue.submit([encoder.finish()]);
    memory::drain(device);
    let pixels = (device.backend != Backend::Noop)
        .then(|| view.finish(device).ok().and_then(|()| view.pixels()))
        .flatten();
    let mut operators: Vec<Value> = Vec::new();
    let mut seen = BTreeSet::new();
    for m in &timer.marks[..timer.n] {
        if seen.insert(m.name) {
            let res = if m.name == "test.burn" {
                resolution
            } else {
                1.0
            };
            operators.push(json!({"operator": m.name, "resolution": res}));
        }
    }
    let claims = plants.planted == Some(Planted::ClaimsMsaaOverSingleSample);
    let (msaa, render_targets) = crate::session3::msaa(view.renderer(), claims);
    let failed: Vec<&str> = view
        .ops
        .ops
        .iter()
        .filter(|o| o.failed.is_some())
        .map(|o| o.item.as_str())
        .collect();
    let presented = failed.is_empty() || plants.settles_with_fallback;
    let reason = (!presented).then(|| {
        format!(
            "settling: operator {} draws its fallback (operator_compile)",
            failed.join(", ")
        )
    });
    let verdict = match purpose {
        Purpose::PixelCheck => Some(if presented { "PASS" } else { "BLOCKED" }),
        _ => None,
    };
    let mut reply = json!({
        "purpose": purpose.name(),
        "presented": presented, "reason": reason, "verdict": verdict,
        "pixel_hash": pixels.as_ref().map(|p| hex(p)),
        "rung": rung.name(),
        "internal_scale": if live.is_some() { rung.scale(1.0) } else { view.drew.0 },
        "upscale": view.drew.1,
        "operators": operators,
        "msaa": msaa,
        "render_targets": render_targets,
    });
    let Some((out, final_, linear)) = out else {
        return reply;
    };
    if let (true, Some(bgra)) = (final_, &pixels) {
        match crate::view3d_reply::write_final(out, bgra, size) {
            Ok(name) => reply["final"] = json!(name),
            Err(e) => return e,
        }
    }
    let read = (linear && device.backend != Backend::Noop)
        .then(|| view.renderer().read_targets(device))
        .flatten();
    if let Some((floats, _)) = read {
        match crate::view3d_reply::write_named(out, &floats, "f32") {
            Ok(name) => reply["linear"] = json!(name),
            Err(e) => return e,
        }
    }
    reply
}
