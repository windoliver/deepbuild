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

fn only(doc: &Value, keep: impl Fn(&str) -> bool) -> Option<Map<String, Value>> {
    let drawn: std::collections::BTreeSet<String> =
        deep_play::access::draws(doc).into_iter().collect();
    let Value::Object(out) =
        deep_canvas_marks::scene::items_2d(doc, |id| drawn.contains(id) && keep(id))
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

pub(super) fn flat(doc: &Value) -> Option<Map<String, Value>> {
    let framed = deep_canvas_scene3d::views::framed(doc);
    only(doc, |id| framed.iter().all(|f| !f.items.contains(id)))
}

pub(super) type Part = (deep_canvas_scene3d::views::Framed, Map<String, Value>);

pub(super) fn parts(doc: &Value) -> Vec<Part> {
    let framed = deep_canvas_scene3d::views::framed(doc).into_iter();
    framed
        .filter_map(|f| only(doc, |id| f.items.contains(id)).map(|part| (f, part)))
        .collect()
}

type Shift = Option<[f64; 2]>;

pub(super) fn laid<'a>(parts: &'a [Part], scene: &Scene) -> Vec<(Shift, &'a Map<String, Value>)> {
    let origin = |id: &str| scene.overlays.iter().find(|o| o.id == id)?.origin;
    let at = |(f, part): &'a Part| {
        let shift = origin(&f.overlay).map(|o| [o[0] - f.corner[0], o[1] - f.corner[1]]);
        (shift, part)
    };
    parts.iter().map(at).collect()
}

fn over(base: &mut [u8], top: &[u8]) {
    for (b, t) in (base.as_chunks_mut::<4>().0.iter_mut()).zip(top.as_chunks::<4>().0) {
        let (ta, ba) = (u32::from(t[3]), u32::from(b[3]));
        if ta == 255 || (ba == 0 && ta > 0) {
            *b = *t;
        } else if ta > 0 {
            let a = ta * 255 + ba * (255 - ta);
            for c in 0..3 {
                let sum = u32::from(t[c]) * ta * 255 + u32::from(b[c]) * ba * (255 - ta);
                b[c] = ((sum + a / 2) / a) as u8;
            }
            b[3] = ((a + 127) / 255) as u8;
        }
    }
}

fn bordered(bgra: &mut [u8], size: [u32; 2], placed: &[deep_canvas_scene3d::views::Placed]) {
    let [fw, fh] = size.map(i64::from);
    for p in placed {
        let [r, g, b] = p.border;
        let [x0, y0, w, h] = p.rect.map(i64::from);
        let ring = (x0 - 1..=x0 + w).flat_map(|x| [(x, y0 - 1), (x, y0 + h)]);
        let sides = (y0..y0 + h).flat_map(|y| [(x0 - 1, y), (x0 + w, y)]);
        let within = |(x, y): &(i64, i64)| (0..fw).contains(x) && (0..fh).contains(y);
        for (x, y) in ring.chain(sides).filter(within) {
            let o = ((y * fw + x) * 4) as usize;
            bgra[o..o + 4].copy_from_slice(&[b, g, r, 255]);
        }
    }
}

#[derive(Clone)]
pub(super) struct Overlay {
    pub(super) image: Arc<RenderImage>,
    shown: Vec<(usize, [u32; 4])>,
}

impl Overlay {
    pub(super) fn of(bgra: Vec<u8>, [w, h]: [u32; 2]) -> Overlay {
        let row = w as usize * 4;
        let strips = inked(&bgra, [w, h]);
        let area = |[_, _, w, h]: &[u32; 4]| u64::from(*w) * u64::from(*h);
        let whole = [0, 0, w, h];
        let mostly_ink = strips.iter().map(area).sum::<u64>() * 2 > area(&whole);
        let strips = if mostly_ink { Vec::new() } else { strips };
        let cut = |&[x, y, w, h]: &[u32; 4]| {
            let rows = bgra.chunks_exact(row).skip(y as usize).take(h as usize);
            let across = x as usize * 4..(x + w) as usize * 4;
            ImageFrame::new(
                w,
                h,
                rows.flat_map(|r| &r[across.clone()]).copied().collect(),
            )
        };
        let cuts: Vec<ImageFrame> = strips.iter().map(cut).collect();
        let shown = match mostly_ink {
            true => vec![(0, whole)],
            false => (1..).zip(strips).collect(),
        };
        let frames = std::iter::once(ImageFrame::new(w, h, bgra)).chain(cuts);
        let image = Arc::new(RenderImage::new(frames));
        Overlay { image, shown }
    }

    pub(super) fn paint(&self, fitted: Bounds<Pixels>, window: &mut Window) {
        for (frame, rect) in &self.shown {
            let at = hosted::bounds(fitted, *rect, window.scale_factor());
            let image = self.image.clone();
            let _ = window.paint_image(at, at, Default::default(), image, *frame, false);
        }
    }
}

const ROWS_APART: u32 = 32;

fn inked(bgra: &[u8], [w, h]: [u32; 2]) -> Vec<[u32; 4]> {
    let mut strips: Vec<[u32; 4]> = Vec::new();
    for (y, row) in (0..h).zip(bgra.chunks_exact(w as usize * 4)) {
        let px = row.as_chunks::<4>().0;
        if px.iter().fold(0, |any, p| any | p[3]) == 0 {
            continue;
        }
        let first = px.iter().position(|p| p[3] > 0).unwrap_or(0) as u32;
        let last = px.iter().rposition(|p| p[3] > 0).unwrap_or(0) as u32;
        let [x0, y0] = [first.saturating_sub(1), y.saturating_sub(1)];
        let [x1, y1] = [(last + 2).min(w), (y + 2).min(h)];
        match strips.last_mut() {
            Some(s) if y0 < s[3] + ROWS_APART => *s = [s[0].min(x0), s[1], s[2].max(x1), y1],
            _ => strips.push([x0, y0, x1, y1]),
        }
    }
    for s in &mut strips {
        *s = [s[0], s[1], s[2] - s[0], s[3] - s[1]];
    }
    strips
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
    #[cfg(feature = "canvas-fixture")]
    if crate::canvas_fixture::leaves_insets_out() {
        rgba.fill(0);
    }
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
    look: &Dressed,
    scene: &mut Scene,
    evidence: &std::path::Path,
) -> Result<(), Reason> {
    let sealed = self::held()?;
    let keys: Vec<&String> = scene.pictures.iter().map(|p| &p.key).collect();
    pictures.retain(|k, _| keys.contains(&k));
    for p in &scene.pictures {
        if !pictures.contains_key(&p.key) {
            let drawn = picture(renderer, sealed, look, p, evidence)?;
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
    Option<&'a (Arc<hand::Look>, u64)>,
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

pub(super) type Over<'a> = (
    &'a [(Shift, &'a Map<String, Value>)],
    &'a [deep_canvas_scene3d::views::Placed],
);

fn draw_items(
    page: &mut Page,
    renderer: &mut deep_marks_raster::Renderer,
    kept: &mut Option<(u64, Overlay)>,
    (flat, program, state, look, hand, read_assemblies): Shown<'_>,
    (laid, placed): Over<'_>,
    (t, size): (i64, [u32; 2]),
    evidence: &std::path::Path,
) -> Result<Option<Overlay>, Reason> {
    if flat.is_none() && laid.is_empty() && placed.is_empty() {
        *kept = None;
        return Ok(None);
    }
    let base = Map::new();
    let items = deep_canvas_motion::eval::items(flat.as_ref().unwrap_or(&base), program, state);
    let mut shown =
        deep_canvas_motion::eval::shown_values(flat.as_ref().unwrap_or(&base), program, state);
    if let Some(turns) = shown.get_mut("assemblies").and_then(Value::as_object_mut) {
        turns.retain(|id, _| read_assemblies.contains(id));
    }
    let plain = laid.is_empty()
        && placed.is_empty()
        && items
            .values()
            .all(|item| item.pointer("/params/paint/fill/noise").is_none());
    let boil = hand.and_then(|(look, seed)| {
        let boil = hand::boil_of(look, *seed)?;
        Some((boil, boil.drawing(t, false)))
    });
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    (
        Value::from(items),
        &shown["assemblies"],
        &shown["controls"],
        size,
        boil.map(|(_, drawing)| drawing),
        look.look.digest,
    )
        .hash(&mut hasher);
    for (shift, part) in laid {
        let moved = deep_canvas_motion::eval::items(part, program, state);
        (Value::from(moved), shift.map(|at| at.map(f64::to_bits))).hash(&mut hasher);
    }
    (placed.iter().map(|p| (p.rect, p.border))).for_each(|p| p.hash(&mut hasher));
    let key = hasher.finish();
    if let Some((_, overlay)) = kept.as_ref().filter(|(k, _)| *k == key) {
        return Ok(Some(overlay.clone()));
    }
    let mut prepare = |map: &Map<String, Value>| {
        let mut drawn = renderer
            .prepare_typed(
                map,
                t,
                (&look.look.roles, &look.ty),
                look.status.as_ref(),
                &Record::default(),
                evidence,
            )
            .map_err(|u| Reason::from(format!("{}: {}", u.code, u.path)))?;
        if let Some((look, seed)) = hand {
            hand::Pen {
                look,
                items: deep_canvas_marks::scene::object_or_empty(map.get("items")),
                seed: *seed,
                boil,
                zoom: 1.0,
                dressed: false,
            }
            .draw(&mut drawn.frame);
        }
        Ok::<_, Reason>(drawn)
    };
    let drawn = flat.as_ref().map(&mut prepare).transpose()?;
    let visible = laid
        .iter()
        .filter_map(|(shift, part)| Some(((*shift)?, part)));
    let parts = visible.map(|(shift, part)| Ok((shift, prepare(part)?)));
    let parts = parts.collect::<Result<Vec<_>, Reason>>()?;
    let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
    let previous = kept.as_ref().and_then(|(_, over)| over.image.as_bytes(0));
    let mut bgra = match drawn {
        Some(drawn) => page.paint(renderer, drawn, px, previous, plain),
        None => vec![0; (size[0] as usize) * (size[1] as usize) * 4],
    };
    for (shift, mut part) in parts {
        let at = part
            .view
            .unwrap_or_default()
            .then_translate((shift[0], shift[1]).into());
        part.view = Some(at.then_scale(1.0 / part.scale(px)));
        let top = page.raster(renderer, &part, px);
        over(&mut bgra, &top);
    }
    bordered(&mut bgra, size, placed);
    let overlay = Overlay::of(bgra, size);
    *kept = Some((key, overlay.clone()));
    Ok(Some(overlay))
}

#[derive(Default)]
pub(super) struct Painter {
    pub(super) page: Page,
    renderer: deep_marks_raster::Renderer,
    drawer: deep_marks_raster::Renderer,
    pictures: std::collections::BTreeMap<String, Arc<Texels>>,
    items: Option<(u64, Overlay)>,
}

impl Painter {
    pub(super) fn paint(
        &mut self,
        held: &Held,
        scene: &mut Scene,
        state: &State,
        at: (i64, [u32; 2]),
        placed: &[deep_canvas_scene3d::views::Placed],
        evidence: &std::path::Path,
    ) -> Result<Option<Overlay>, Reason> {
        let Painter {
            page,
            renderer,
            drawer,
            pictures,
            items,
        } = self;
        let look = held.drawn_in(&held.look, OVERLAYS_IN_CLEAN);
        let look = &*look;
        let Held {
            program,
            items: flat,
            hand,
            read_assemblies,
            parts,
            ..
        } = held;
        let shown = (flat, program, state, look, hand.as_ref(), read_assemblies);
        let laid = laid(parts, scene);
        let over = (laid.as_slice(), placed);
        if flat.is_none() || scene.pictures.is_empty() {
            draw_pictures(drawer, pictures, held.worn(at.0).0, scene, evidence)?;
            return draw_items(page, renderer, items, shown, over, at, evidence);
        }
        std::thread::scope(|threads| {
            let drawn =
                threads.spawn(move || draw_items(page, renderer, items, shown, over, at, evidence));
            let pictured = draw_pictures(drawer, pictures, held.worn(at.0).0, scene, evidence);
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
        let look = held.drawn_in(&held.look, OVERLAYS_IN_CLEAN);
        let shown = (
            &held.items,
            &held.program,
            &state,
            &*look,
            held.hand.as_ref(),
            &held.read_assemblies,
        );
        let drawn = draw_items(
            &mut self.page,
            &mut self.renderer,
            &mut self.items,
            shown,
            (&[], &[]),
            (t, size),
            evidence,
        );
        Ok(drawn?.map(|over| over.image))
    }
}
