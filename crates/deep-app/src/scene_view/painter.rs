use super::*;

pub(super) fn assemblies_read(doc: &Map<String, Value>) -> std::collections::BTreeSet<String> {
    let items = doc
        .get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    let templates = items.filter_map(|(_, item)| item.pointer("/params/template")?.as_str());
    let slots = templates.flat_map(|t| deep_canvas::template::parts(t).unwrap_or_default());
    slots
        .filter_map(|part| match part {
            deep_canvas::template::Part::Slot(s, _) => s
                .strip_prefix("assemblies/")?
                .split('/')
                .next()
                .map(str::to_string),
            deep_canvas::template::Part::Words(_) => None,
        })
        .collect()
}

pub(super) fn flat(doc: &Value) -> Option<Map<String, Value>> {
    let drawn: std::collections::BTreeSet<String> =
        deep_play::access::draws(doc).into_iter().collect();
    let Value::Object(out) = deep_canvas_marks::scene::items_2d(doc, |id| drawn.contains(id))
    else {
        return None;
    };
    #[cfg(feature = "canvas-fixture")]
    let out = {
        let mut out = out;
        if let Some(controls) = doc
            .get("controls")
            .filter(|_| crate::canvas_fixture::drops_camera_from_shot_items())
        {
            out.insert("controls".into(), controls.clone());
        }
        out
    };
    let items = out.get("items").and_then(Value::as_object)?;
    (!items.is_empty()).then_some(out)
}

fn picture(
    renderer: &mut deep_marks_raster::Renderer,
    sealed: &Sealed,
    look: &Dressed,
    p: &deep_canvas_scene3d::inset::Picture,
    evidence: &std::path::Path,
) -> Result<Texels, Reason> {
    let mut form = (*p.document).clone();
    let items = form.get_mut("items").and_then(Value::as_object_mut);
    for item in items.into_iter().flat_map(|m| m.values_mut()) {
        let kind = item["kind"].as_str().unwrap_or("").to_string();
        if let (Some(core), Some(draw)) = (sealed.draws_as(&kind), sealed.draw_of(&kind)) {
            item["params"] = draw(&item["params"]);
            item["kind"] = json!(core);
        }
    }
    let map = form.as_object().cloned().unwrap_or_default();
    let drawn = renderer
        .prepare_typed(
            &map,
            0,
            (&look.look.roles, &look.ty),
            None,
            &Record::default(),
            evidence,
        )
        .map_err(|u| format!("{}: {}", u.code, u.path))?;
    let px = p.size.map(|v| v.min(u32::from(u16::MAX)) as u16);
    let mut rgba = renderer.raster(&drawn, px, None);
    deep_canvas_scene3d::inset::bleed(&mut rgba, p.size);
    Ok(Texels {
        format: deep_scene3d_render::inset::FORMAT.into(),
        size: p.size,
        mips: 1,
        data: Arc::new(rgba),
    })
}

fn draw_pictures(
    renderer: &mut deep_marks_raster::Renderer,
    pictures: &mut std::collections::BTreeMap<String, Arc<Texels>>,
    held: &Held,
    scene: &mut Scene,
    evidence: &std::path::Path,
) -> Result<(), Reason> {
    let sealed = self::held()?;
    let keys: Vec<&String> = scene.pictures.iter().map(|p| &p.key).collect();
    pictures.retain(|k, _| keys.contains(&k));
    for p in &scene.pictures {
        if !pictures.contains_key(&p.key) {
            let drawn = picture(renderer, sealed, &held.look, p, evidence)?;
            pictures.insert(p.key.clone(), Arc::new(drawn));
        }
        (scene.texels).insert(p.key.clone(), pictures[&p.key].clone());
    }
    Ok(())
}

type Shown<'a> = (
    &'a Option<Map<String, Value>>,
    &'a Program,
    &'a State,
    &'a Dressed,
    &'a std::collections::BTreeSet<String>,
);

#[derive(Default)]
pub(super) struct Page {
    previous: Option<([u16; 2], deep_canvas_marks::scene::Frame)>,
    #[cfg(test)]
    pub(super) rows: u16,
}

fn text_rows(mark: &deep_canvas_marks::scene::Mark, scale: f64) -> Option<(f64, f64)> {
    let deep_canvas_marks::scene::Mark::Text { spec, origin, .. } = mark else {
        return None;
    };
    if spec.width.is_some()
        || !spec.spans.is_empty()
        || spec.flow != Default::default()
        || spec.line_height.is_some()
        || !spec.text.is_ascii()
        || spec.pixel().is_some()
    {
        return None;
    }
    let lines = spec.text.lines().count().max(1) as f64;
    let top = (origin[1] - 2.0 * spec.size) * scale;
    let bottom = (origin[1] + (2.0 * lines + 1.0) * spec.size) * scale;
    Some((top.floor() - 2.0, bottom.ceil() + 2.0))
}

impl Page {
    fn changed(&self, drawn: &deep_marks_raster::Drawn, px: [u16; 2]) -> Option<(u16, u16)> {
        let (size, old) = self.previous.as_ref()?;
        if *size != px
            || old.size != drawn.frame.size
            || old.layers.len() != drawn.frame.layers.len()
        {
            return None;
        }
        let scale = drawn.scale(px);
        let mut top = px[1];
        let mut bottom = 0;
        for (a, b) in old.layers.iter().zip(&drawn.frame.layers) {
            if a.marks.len() != b.marks.len() {
                return None;
            }
            for (before, after) in a.marks.iter().zip(&b.marks).filter(|(a, b)| a != b) {
                for mark in [before, after] {
                    let (lo, hi) = text_rows(&mark.mark, scale)?;
                    top = top.min(lo as u16);
                    bottom = bottom.max(hi as u16);
                }
            }
        }
        bottom = bottom.min(px[1]);
        (top < bottom && bottom - top < px[1]).then_some((top, bottom))
    }

    fn raster(
        &mut self,
        renderer: &mut deep_marks_raster::Renderer,
        drawn: &deep_marks_raster::Drawn,
        px: [u16; 2],
    ) -> Vec<u8> {
        #[cfg(test)]
        {
            self.rows = px[1];
        }
        let mut bgra = renderer.raster(drawn, px, None);
        for p in bgra.as_chunks_mut::<4>().0 {
            p.swap(0, 2);
        }
        bgra
    }

    fn paint(
        &mut self,
        renderer: &mut deep_marks_raster::Renderer,
        mut drawn: deep_marks_raster::Drawn,
        px: [u16; 2],
        previous: Option<&[u8]>,
        plain: bool,
    ) -> Vec<u8> {
        let cacheable = plain
            && drawn.status.legend.is_empty()
            && drawn.status.marks.is_empty()
            && drawn
                .frame
                .layers
                .iter()
                .flat_map(|l| &l.marks)
                .all(|d| !matches!(d.mark, deep_canvas_marks::scene::Mark::Image { .. }));
        let band = previous
            .filter(|_| cacheable)
            .and_then(|bytes| self.changed(&drawn, px).map(|rows| (bytes, rows)));
        self.previous = cacheable.then(|| (px, drawn.frame.clone()));
        let Some((previous, (top, bottom))) = band else {
            return self.raster(renderer, &drawn, px);
        };
        let scale = drawn.scale(px);
        for layer in &mut drawn.frame.layers {
            layer.marks = layer
                .marks
                .iter()
                .filter(|m| {
                    text_rows(&m.mark, scale)
                        .is_none_or(|(lo, hi)| lo < f64::from(bottom) && hi > f64::from(top))
                })
                .cloned()
                .collect();
        }
        let size = [px[0], bottom - top];
        drawn.frame.size = size.map(|n| f64::from(n) / scale);
        drawn.view = Some(
            drawn
                .view
                .unwrap_or_default()
                .then_translate((0., -f64::from(top) / scale).into()),
        );
        let band = self.raster(renderer, &drawn, size);
        let mut pixels = previous.to_vec();
        let offset = usize::from(top) * usize::from(px[0]) * 4;
        pixels[offset..offset + band.len()].copy_from_slice(&band);
        pixels
    }
}

fn draw_items(
    page: &mut Page,
    renderer: &mut deep_marks_raster::Renderer,
    kept: &mut Option<(u64, Arc<RenderImage>)>,
    (flat, program, state, look, read_assemblies): Shown<'_>,
    (t, size): (i64, [u32; 2]),
    evidence: &std::path::Path,
) -> Result<Option<Arc<RenderImage>>, Reason> {
    let Some(flat) = flat else {
        *kept = None;
        return Ok(None);
    };
    let items = deep_canvas_motion::eval::items(flat, program, state);
    let mut shown = deep_canvas_motion::eval::shown_values(flat, program, state);
    if let Some(turns) = shown.get_mut("assemblies").and_then(Value::as_object_mut) {
        turns.retain(|id, _| read_assemblies.contains(id));
    }
    let plain = items
        .values()
        .all(|item| item.pointer("/params/paint/fill/noise").is_none());
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (
        Value::from(items),
        &shown["assemblies"],
        &shown["controls"],
        size,
    )
        .hash(&mut hasher);
    let key = hasher.finish();
    if let Some((_, image)) = kept.as_ref().filter(|(k, _)| *k == key) {
        return Ok(Some(image.clone()));
    }
    let drawn = renderer
        .prepare_typed(
            flat,
            t,
            (&look.look.roles, &look.ty),
            look.status.as_ref(),
            &Record::default(),
            evidence,
        )
        .map_err(|u| format!("{}: {}", u.code, u.path))?;
    let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
    let previous = kept.as_ref().and_then(|(_, image)| image.as_bytes(0));
    let bgra = page.paint(renderer, drawn, px, previous, plain);
    let picture = image::RgbaImage::from_raw(size[0], size[1], bgra)
        .ok_or("out_of_range: the 2D items' picture")?;
    let image = Arc::new(RenderImage::new([image::shell::frame(picture)]));
    *kept = Some((key, image.clone()));
    Ok(Some(image))
}

#[derive(Default)]
pub(super) struct Painter {
    pub(super) page: Page,
    renderer: deep_marks_raster::Renderer,
    drawer: deep_marks_raster::Renderer,
    pictures: std::collections::BTreeMap<String, Arc<Texels>>,
    items: Option<(u64, Arc<RenderImage>)>,
}

impl Painter {
    pub(super) fn paint(
        &mut self,
        held: &Held,
        scene: &mut Scene,
        state: &State,
        at: (i64, [u32; 2]),
        evidence: &std::path::Path,
    ) -> Result<Option<Arc<RenderImage>>, Reason> {
        let Painter {
            page,
            renderer,
            drawer,
            pictures,
            items,
        } = self;
        let Held {
            program,
            look,
            items: flat,
            read_assemblies,
            ..
        } = held;
        let shown = (flat, program, state, look, read_assemblies);
        if flat.is_none() || scene.pictures.is_empty() {
            draw_pictures(drawer, pictures, held, scene, evidence)?;
            return draw_items(page, renderer, items, shown, at, evidence);
        }
        std::thread::scope(|threads| {
            let drawn =
                threads.spawn(move || draw_items(page, renderer, items, shown, at, evidence));
            let pictured = draw_pictures(drawer, pictures, held, scene, evidence);
            let drawn = drawn
                .join()
                .unwrap_or_else(|_| Err("the 2D items' drawing stopped".into()));
            pictured.and(drawn)
        })
    }

    #[cfg(test)]
    pub(super) fn items(
        &mut self,
        held: &Held,
        t: i64,
        size: [u32; 2],
        evidence: &std::path::Path,
    ) -> Result<Option<Arc<RenderImage>>, Reason> {
        let mut state = held.program.state();
        held.program.evaluate(t, Validity::Full, &mut state);
        let shown = (
            &held.items,
            &held.program,
            &state,
            &held.look,
            &held.read_assemblies,
        );
        draw_items(
            &mut self.page,
            &mut self.renderer,
            &mut self.items,
            shown,
            (t, size),
            evidence,
        )
    }
}
