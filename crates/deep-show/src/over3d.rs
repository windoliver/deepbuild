//! #506: a 3D document's frame as render-back draws it, with what #506 sets in and over it. The 3D
//! frame on the GPU, each inset's content rastered here by the 2D renderer into the texels its
//! window or cast reads (straight alpha, converted once as the raster leaves its premultiplied
//! pixmap); the document's 2D items over it; each `overlay.frame@1` shown at t, its 2D frame and
//! every item in it drawn on top of the scene with the frame's top left corner at its anchor's
//! projection plus its offset (an overlay hidden at t, its `visible` off or its point behind the
//! camera, draws nothing, and its frame never draws in place); then each `overlay.view@1`, the
//! document drawn again from its camera at its rect's size, with every view overlay taken out.

use std::collections::BTreeSet;
use std::sync::Arc;

use deep_canvas_scene3d::light::Texels;
use deep_canvas_scene3d::scene::Scene;
use serde_json::{json, Map, Value};
use vello_cpu::kurbo::Affine;

use crate::film_operator;
use crate::hub::Hub;
use crate::scene3d::{Frame3d, Layers};
use crate::snapshot::{self, Drawn, Unfit};
use exposed::Sides;

pub(crate) use exposed::{in_look, Class};

mod exposed;

pub(crate) fn inset_refusals(doc: &Value) -> Vec<deep_canvas::document::Issue> {
    let text = |v: &Value, k: &str| v[k].as_str().unwrap_or_default().to_string();
    deep_canvas_scene3d::inset::refusals(doc)
        .into_iter()
        .map(|r| {
            let code = match r["code"].as_str() {
                Some("over_budget") => "over_budget",
                Some("nested_view") => "nested_view",
                _ => "bad_input",
            };
            let ids = r["ids"].as_array().into_iter().flatten();
            deep_canvas::document::Issue {
                ids: ids.filter_map(Value::as_str).map(str::to_string).collect(),
                ..deep_canvas::document::Issue::envelope(
                    code,
                    text(&r, "path"),
                    Value::Null,
                    &text(&r, "what"),
                )
            }
        })
        .collect()
}

pub(crate) type Over = (Value, Scene);

fn viewed(doc: &Value) -> bool {
    let mut items = doc["items"].as_object().into_iter().flatten();
    items.any(|(_, item)| item["kind"] == deep_canvas_scene3d::views::KIND)
}

pub(crate) fn kept(doc: &Value, scene: Scene) -> Option<Over> {
    let framed = !deep_canvas_scene3d::views::framed(doc).is_empty();
    (framed || viewed(doc)).then(|| (doc.clone(), scene))
}

pub(crate) fn unpin(drawn: Option<&mut Drawn>, doc: &Value) {
    let framed = deep_canvas_scene3d::views::framed(doc);
    let pinned = |item: &str| {
        let id = item.split('#').next().unwrap_or(item);
        framed.iter().any(|f| f.items.contains(id))
    };
    for l in drawn.into_iter().flat_map(|d| &mut d.frame.layers) {
        l.marks = l
            .marks
            .iter()
            .filter(|m| !pinned(m.mark.item()))
            .cloned()
            .collect();
    }
}

/// #298: `doc` with the view values its drivers read at t bound on it for a frame of `size`
/// (Overlay: clamped to the edge), as `view3d` binds them, so the 3D frame and the 2D raster of
/// an overlay's own items read one `edge` and `edge_angle`; none where no driver reads one.
fn edged(doc: &Value, t: i64, size: [u16; 2]) -> Result<Option<Value>, Unfit> {
    use deep_canvas_scene3d::scene::{bound, view_values, Refused};
    let unfit = |r: Refused| Unfit {
        code: r.code,
        path: r.path,
    };
    let reads = |d: &Value| {
        let vars = d.get("vars").and_then(Value::as_object);
        let mut names = vars.into_iter().flatten().filter_map(|(_, v)| v.as_str());
        names.any(|v| v.ends_with(".edge") || v.ends_with(".edge_angle"))
    };
    let drivers = doc.get("drivers").and_then(Value::as_object);
    if !drivers.into_iter().flatten().any(|(_, d)| reads(d)) {
        return Ok(None);
    }
    // The values are the frame's: its size is the one the camera projects onto.
    let mut sized = doc.clone();
    sized["size"] = json!(size);
    let values = view_values(&sized, t, None).map_err(unfit)?;
    if values.is_empty() {
        return Ok(None);
    }
    let mut out = bound(&sized, t, &values).map_err(unfit)?;
    if let Some(o) = out.as_object_mut() {
        match doc.get("size") {
            Some(own) => o.insert("size".into(), own.clone()),
            None => o.remove("size"),
        };
    }
    Ok(Some(out))
}

impl Hub<'_> {
    /// Each picture `scene` draws (an inset's, or a module's mark's, #2450), rastered into its
    /// texels under its key and kept by key between frames.
    pub(crate) fn paint_pictures(&mut self, doc: &Value, scene: &mut Scene) -> Result<(), Unfit> {
        let record = self.record();
        let keys: Vec<String> = scene.pictures.iter().map(|p| p.key.clone()).collect();
        self.inset_pictures.retain(|k, _| keys.contains(k));
        let mut look = None;
        for p in &scene.pictures {
            if !self.inset_pictures.contains_key(&p.key) {
                // #2450: a pictured module's item draws as the core kind its module registered, a
                // vector's outline imported again at its picture's size.
                let mut form = (*p.document).clone();
                self.inline_vectors(&mut form);
                let sealed = &self.startup.sealed;
                let items = form.get_mut("items").and_then(Value::as_object_mut);
                for item in items.into_iter().flat_map(|m| m.values_mut()) {
                    let kind = item["kind"].as_str().unwrap_or("").to_string();
                    if let (Some(core), Some(draw)) =
                        (sealed.draws_as(&kind), sealed.draw_of(&kind))
                    {
                        item["params"] = draw(&item["params"]);
                        item["kind"] = json!(core);
                    }
                }
                let map = form.as_object().cloned().unwrap_or_default();
                let look = look.get_or_insert_with(|| deep_canvas_marks::look::Look {
                    status: None,
                    ..self.drawn_in(doc)
                });
                let evidence = &self.scenario.evidence;
                let drawn = self.renderer.prepare(&map, 0, look, &record, evidence)?;
                let px = p.size.map(|v| v.min(u32::from(u16::MAX)) as u16);
                let mut rgba = self.renderer.raster(&drawn, px, None);
                deep_canvas_scene3d::inset::bleed(&mut rgba, p.size);
                let texels = Texels {
                    format: "rgba8unorm-srgb".into(),
                    size: p.size,
                    mips: 1,
                    data: Arc::new(rgba),
                };
                self.inset_pictures.insert(p.key.clone(), Arc::new(texels));
            }
            scene
                .texels
                .insert(p.key.clone(), self.inset_pictures[&p.key].clone());
        }
        Ok(())
    }

    /// `doc`'s 3D frame at `t` and `size`, its pictures in the scene's texels
    /// ([`Hub::paint_pictures`]); straight RGBA and the scene it drew.
    pub(crate) fn painted3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        class: Class,
    ) -> Result<(Vec<u8>, Scene), Unfit> {
        // Insets and view overlays the check refuses draw nothing (#506), as in view3d.
        if let Some(issue) = deep_canvas_scene3d::inset::refusals(doc).into_iter().next() {
            return Err(Unfit {
                code: "refused",
                path: issue["path"].as_str().unwrap_or("items").to_string(),
            });
        }
        let Sides { own, next } = self.sides3d(doc, t)?;
        let next = match &next {
            Some((next, window)) => Some((self.side3d(next, t, size, class)?.0, window)),
            None => None,
        };
        let (rgba, scene) = self.side3d(own.as_ref().unwrap_or(doc), t, size, class)?;
        let Some((next, window)) = next else {
            return Ok((rgba, scene));
        };
        let sides = [rgba, next].map(|side| film_operator::image(&side, size.map(u32::from)));
        let mixed = self.mixed(doc, window, [&sides[0], &sides[1]])?;
        Ok((film_operator::rgba(&mixed), scene))
    }

    fn side3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        class: Class,
    ) -> Result<(Vec<u8>, Scene), Unfit> {
        let frame = self.staged3d(doc, t, size, class)?;
        let rgba = self
            .gpu3()
            .and_then(|g| g.draw(&frame))
            .ok_or_else(|| Unfit {
                code: "unsupported_platform",
                path: String::new(),
            })?;
        Ok((rgba, frame.staged.scene))
    }

    pub(crate) fn layers3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<(Layers, Frame3d), Unfit> {
        let edged = edged(doc, t, size)?;
        let doc = edged.as_ref().unwrap_or(doc);
        let Sides { own, next } = self.sides3d(doc, t)?;
        self.raising_on_export(|hub| {
            let mut side = |doc: &Value| -> Result<(Layers, Frame3d), Unfit> {
                let mut frame = hub.staged3d(doc, t, size, Class::Export)?;
                let layers = hub.gpu3().and_then(|g| g.draw_layers(&mut frame));
                let layers = layers.ok_or_else(|| Unfit {
                    code: "gpu_unavailable",
                    path: String::new(),
                })?;
                Ok((layers, frame))
            };
            let next = match &next {
                Some((next, window)) => Some((side(next)?.0, window)),
                None => None,
            };
            let (mut layers, frame) = side(own.as_ref().unwrap_or(doc))?;
            if let Some((next, window)) = next {
                layers = hub.mixed_layers(doc, window, [layers, next])?;
            }
            #[cfg(feature = "test-export-guards")]
            if hub.faults(doc, t, "layers") {
                crate::export::test_guards::magenta(&mut layers.toned);
                crate::export::test_guards::linear_magenta(&mut layers.color);
            }
            Ok((layers, frame))
        })
    }

    fn raising<T>(&mut self, draw: impl FnOnce(&mut Self) -> Result<T, Unfit>) -> Result<T, Unfit> {
        if let Some(gpu) = self.gpu3() {
            let _ = gpu.raised();
        }
        let drawn = draw(self)?;
        if let Some(gpu) = self.gpu3() {
            gpu.raised()?;
        }
        Ok(drawn)
    }

    pub(crate) fn scene3d_at(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<Scene, Unfit> {
        let edged = edged(doc, t, size)?;
        let doc = edged.as_ref().unwrap_or(doc);
        let posed = crate::film::posed(doc, t);
        let doc = posed.as_ref().unwrap_or(doc);
        Ok(self.evaluate3d(doc, t, size)?.staged.scene)
    }

    pub(crate) fn raising_on_export<T>(
        &mut self,
        draw: impl FnOnce(&mut Self) -> Result<T, Unfit>,
    ) -> Result<T, Unfit> {
        match self.scenario.module_planted.as_deref() == Some(crate::scene3d::IGNORES_RAISED) {
            true => draw(self),
            false => self.raising(draw),
        }
    }

    #[cfg(feature = "test-export-guards")]
    fn faults(&mut self, doc: &Value, t: i64, draw: &str) -> bool {
        use crate::export::test_guards::{validation_error_at, VALIDATION_ERROR};
        let Some(k) = validation_error_at(doc, t) else {
            return false;
        };
        if let Some(gpu) = self.gpu3() {
            gpu.raise(&format!("{VALIDATION_ERROR} frame {k} {draw}"));
        }
        true
    }

    /// #231: `doc`'s frame at `t` as the GPU texture its 3D frame is drawn into (BGRA8), for an
    /// export that hands its frames on as GPU surfaces: `None` unless the frame is that texture
    /// and nothing more, with no 2D item, status mark, caption, overlay, view overlay or readout
    /// over it, and its rows are a whole number of wgpu's copy alignment, so [`Hub::frame3d`]
    /// would lay nothing over what it read back.
    pub(crate) fn frame3d_bare(
        &mut self,
        doc: &Value,
        t: i64,
        size: Option<[u16; 2]>,
        drawing: &crate::frames::Painted,
    ) -> Result<Option<(wgpu::Texture, [u16; 2])>, Unfit> {
        let size = size.unwrap_or_else(|| snapshot::px(drawing.size));
        let no_marks = |d: &Arc<deep_canvas_marks::modules::Drawing>| {
            (d.frame.layers.iter()).all(|l| l.marks.iter().next().is_none())
        };
        let bare = size[0].is_multiple_of(64)
            && drawing.drawing.as_ref().is_none_or(no_marks)
            && drawing.boxes.is_empty()
            && (drawing.status.as_ref()).is_none_or(|s| s.marks.is_empty() && s.legend.is_empty())
            && self.renderer.caption.is_none();
        if !bare
            || deep_canvas_scene3d::inset::refusals(doc)
                .into_iter()
                .next()
                .is_some()
            || self.exposes3d(doc, t)?
        {
            return Ok(None);
        }
        let edged = edged(doc, t, size)?;
        let doc = edged.as_ref().unwrap_or(doc);
        let look = deep_canvas_scene3d::look::Look3::from_roles(self.look.light.clone());
        let px = size.map(u32::from);
        // A view overlay, or one that can't be placed, is [`Hub::frame3d`]'s to draw or refuse.
        let views = deep_canvas_scene3d::views::placed(doc, px, Some(&look));
        if !deep_canvas_scene3d::views::framed(doc).is_empty() || !views.is_ok_and(|v| v.is_empty())
        {
            return Ok(None);
        }
        let posed = crate::film::posed(doc, t);
        let doc = posed.as_ref().unwrap_or(doc);
        let texture = self.raising_on_export(|hub| {
            let frame = hub.evaluate3d(doc, t, size)?;
            let texture = hub.gpu3().and_then(|g| g.draw_texture(&frame));
            #[cfg(feature = "test-export-guards")]
            if let Some(texture) = texture.as_ref().filter(|_| hub.faults(doc, t, "texture")) {
                let gpu = hub.gpu3().expect("it drew the texture");
                crate::export::test_guards::clear_magenta(gpu.device(), texture);
            }
            Ok(texture)
        })?;
        Ok(texture.map(|texture| (texture, size)))
    }

    /// #3017: `doc`'s 3D frame at `t` and `size` ([`Hub::painted3d`]) with its visible table,
    /// read from the object-ID pass that frame drew. Under the planted `visible_table_as_boxes`
    /// nothing is read; under `visible_picks_before_cutaway` the frame is drawn again without its
    /// cutaway for its picks.
    pub(crate) fn shown3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<(Vec<u8>, crate::scene3d::Shown, Scene), Unfit> {
        let shown = self.checked3d(doc, t, size);
        let plant = self.scenario.module_planted.as_deref();
        match shown {
            Err(_) if plant == Some(crate::scene3d::ERRORS_AS_TIMEOUT) => Err(Unfit {
                code: "timeout",
                path: String::new(),
            }),
            shown => shown,
        }
    }

    fn checked3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
    ) -> Result<(Vec<u8>, crate::scene3d::Shown, Scene), Unfit> {
        use crate::scene3d::{Shown, AS_BOXES, BEFORE_CUTAWAY};
        let edged = edged(doc, t, size)?;
        let doc = edged.as_ref().unwrap_or(doc);
        let (rgba, scene) = self.raising(|hub| hub.painted3d(doc, t, size, Class::Back))?;
        self.keep_settled(doc);
        let plant = self.scenario.module_planted.clone();
        let plant = plant.as_deref();
        if plant == Some(AS_BOXES) {
            let shown = Shown::of_boxes(scene.boxes(), size);
            return Ok((rgba, shown, scene));
        }
        let unfit = || Unfit {
            code: "unsupported_platform",
            path: String::new(),
        };
        let targets = if plant == Some(BEFORE_CUTAWAY) {
            let posed = crate::film::posed(doc, t);
            let mut uncut = self.evaluate3d(posed.as_ref().unwrap_or(doc), t, size)?;
            uncut.staged.scene.set_cutaway(None);
            let gpu = self.gpu3().ok_or_else(unfit)?;
            gpu.draw_scene(&uncut, false).ok_or_else(unfit)?.1
        } else {
            let gpu = self.gpu3().ok_or_else(unfit)?;
            gpu.targets(size.map(u32::from), false).ok_or_else(unfit)?
        };
        let shown = targets.shown(scene.boxes(), size, plant);
        Ok((rgba, shown, scene))
    }

    /// #1722: `doc`'s 2D items as render-back, and a shared document's presenting, draw them over
    /// its 3D frame, prepared from the revision itself in the look it names (a sole writer's
    /// presenting draws its session's drawing of the same items); `None` when it has none.
    pub(crate) fn items2d(&mut self, doc: &Value, t: i64) -> Result<Option<Drawn>, Unfit> {
        let drawn: BTreeSet<String> = crate::shared::draws(doc).into_iter().collect();
        let own = doc.get("items").and_then(Value::as_object);
        let has_2d = own.into_iter().flatten().any(|(id, item)| {
            let kind = item.get("kind").and_then(Value::as_str).unwrap_or("");
            drawn.contains(id) && deep_canvas_marks::scene::KINDS.contains(&kind)
        });
        if !has_2d {
            return Ok(None);
        }
        let flat = deep_canvas_marks::scene::items_2d(&crate::shared::drawable(doc), |_| true);
        let record = self.record();
        let named = self.look_of(doc);
        let look = named.as_ref().unwrap_or(&self.look);
        self.renderer
            .prepare(
                flat.as_object().expect("a document is an object"),
                t,
                look,
                &record,
                &self.scenario.evidence,
            )
            .map(Some)
    }

    /// `doc`'s frame at `t` and `size` with what #506 sets in and over it (see the module's note).
    /// `drawing`, where given, is the 2D items as the session's operators drew them; else the
    /// document's own 2D items are drawn.
    pub(crate) fn frame3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        drawing: Option<&crate::frames::Painted>,
        class: Class,
    ) -> Result<Vec<u8>, Unfit> {
        self.raising(|hub| {
            #[allow(unused_mut)]
            let mut rgba = hub.framed3d(doc, t, size, drawing, class)?;
            #[cfg(feature = "test-export-guards")]
            if hub.faults(doc, t, "bytes") {
                crate::export::test_guards::magenta(&mut rgba);
            }
            Ok(rgba)
        })
    }

    fn framed3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        drawing: Option<&crate::frames::Painted>,
        class: Class,
    ) -> Result<Vec<u8>, Unfit> {
        let edged = edged(doc, t, size)?;
        let doc = edged.as_ref().unwrap_or(doc);
        let disclosed = self.disclosed(doc, t, size)?;
        let doc = disclosed.as_ref().map_or(doc, |(d, _)| d);
        let (mut rgba, scene) = self.painted3d(doc, t, size, class)?;
        let shown = crate::shared::drawable(doc);
        let overlays = deep_canvas_scene3d::views::framed(doc);
        let inside: BTreeSet<String> = overlays
            .iter()
            .flat_map(|f| f.items.iter().cloned())
            .collect();
        let record = self.record();
        let mut base = match drawing {
            Some(d) => {
                let mut drawn = self.renderer.prepare_drawing(d, &self.scenario.evidence)?;
                unpin(Some(&mut drawn), doc);
                drawn
            }
            None => {
                let part = deep_canvas_marks::scene::items_2d(&shown, |id| !inside.contains(id));
                let map: &Map<String, Value> = part.as_object().expect("a document is an object");
                let look = self.drawn_in(doc);
                let evidence = &self.scenario.evidence;
                self.renderer.prepare(map, t, &look, &record, evidence)?
            }
        };
        base.view = None;
        // #231: a layer with nothing to draw is neither rastered nor laid over: it is clear.
        let clear = base.frame.layers.iter().all(|l| l.marks.is_empty())
            && base.boxes.is_empty()
            && base.status.marks.is_empty()
            && base.status.legend.is_empty();
        if !clear {
            snapshot::over(&mut rgba, &self.renderer.raster(&base, size, None));
        }
        self.overlaid3d(doc, t, size, &scene, &mut rgba, class)?;
        Ok(rgba)
    }

    pub(crate) fn overlaid(
        &mut self,
        over: Option<&Over>,
        t: i64,
        size: [u16; 2],
        rgba: &mut [u8],
    ) -> Result<(), Unfit> {
        let Some((doc, scene)) = over else {
            return Ok(());
        };
        self.overlaid3d(doc, t, size, scene, rgba, Class::Back)
    }

    pub(crate) fn unfit_frame(
        &mut self,
        u: Unfit,
        show: &crate::hub::Show,
        mut reply: Map<String, Value>,
    ) -> Value {
        if u.code != "unsupported_platform" {
            let issue = snapshot::issue(&u);
            match reply.get_mut("issues").and_then(Value::as_array_mut) {
                Some(list) => list.push(issue),
                None => {
                    reply.insert("issues".into(), json!([issue]));
                }
            }
        }
        reply.insert("outcome".into(), json!("not_presented"));
        reply.insert("reason".into(), json!(u.code));
        reply.insert("snapshots".into(), json!([]));
        if show.check {
            reply.insert("result".into(), json!(self.verdict(show, false)));
        }
        Value::Object(reply)
    }

    pub(crate) fn overlaid3d(
        &mut self,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        scene: &Scene,
        rgba: &mut [u8],
        class: Class,
    ) -> Result<(), Unfit> {
        let mut shown = None;
        let mut look = None;
        let record = self.record();
        for f in deep_canvas_scene3d::views::framed(doc) {
            let origin = scene.overlays.iter().find(|o| o.id == f.overlay);
            let Some(origin) = origin.and_then(|o| o.origin) else {
                continue;
            };
            let shown = shown.get_or_insert_with(|| crate::shared::drawable(doc));
            let part = deep_canvas_marks::scene::items_2d(shown, |i| f.items.contains(i));
            let part = part.as_object().expect("a document is an object");
            let look = look.get_or_insert_with(|| self.drawn_in(doc));
            let evidence = &self.scenario.evidence;
            let mut drawn = self.renderer.prepare(part, t, look, &record, evidence)?;
            let shift = Affine::translate((origin[0] - f.corner[0], origin[1] - f.corner[1]));
            drawn.view = Some(Affine::scale(1.0 / drawn.scale(size)) * shift);
            snapshot::over(rgba, &self.renderer.raster(&drawn, size, None));
        }
        if !viewed(doc) {
            return Ok(());
        }
        let look = self.look3(doc)?.look;
        let [w, h] = size.map(u32::from);
        let placed =
            deep_canvas_scene3d::views::placed(doc, [w, h], Some(&look)).map_err(|r| Unfit {
                code: r.code,
                path: r.path,
            })?;
        for p in placed {
            let mut sub = deep_canvas_scene3d::views::document(doc, &p);
            sub["size"] = json!([p.rect[2], p.rect[3]]);
            let rect = [p.rect[2], p.rect[3]].map(|v| v.min(u32::from(u16::MAX)) as u16);
            let picture = self.framed3d(&sub, t, rect, None, class)?;
            let [r, g, b] = p.border;
            deep_canvas_scene3d::views::lay(&p, &picture, rgba, [w, h], [r, g, b, 255]);
        }
        Ok(())
    }

    /// The view of `doc` at `t`, a 3D document, as [`Hub::frame3d`] draws it; `None` without a
    /// GPU.
    #[allow(clippy::type_complexity)]
    pub(crate) fn view3d(
        &mut self,
        doc: &Value,
        t: i64,
    ) -> Result<Option<(Vec<u8>, [u16; 2])>, Value> {
        let size = snapshot::px([0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(1.0)));
        match self.frame3d(doc, t, size, None, Class::Live) {
            Ok(rgba) => Ok(Some((rgba, size))),
            Err(u) if u.code == "unsupported_platform" => Ok(None),
            Err(u) => Err(json!({"code": u.code, "path": u.path})),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// #298: a tag on a post near the frame's right side, and an arrow in it a driver turns by
    /// the tag's `edge_angle`. The post's top projects 0.9 of the half width right of the center.
    fn tagged(vars: Value) -> Value {
        let item = |kind: &str, order: &str, params: Value| json!({"kind": kind, "order": order, "params": params});
        let cam = json!({"projection": "perspective", "position": [0, 0, 9.6], "target": [0, 0, 0], "fov": 90, "near": 0.05, "far": 500});
        let mut post = item("mark.box@1", "a1", json!({"size": [0.6, 2.4, 0.6]}));
        post["at"] = json!({"pos": [8.64, 1.2, 0]});
        let mut arrow = item("path@1", "a4", json!({"d": "M -16 -14 L 16 0 L -16 14 Z"}));
        arrow["parent"] = json!("tag-frame");
        arrow["at"] = json!({"pos": [24, 24, 0], "rot": [0, 0, 0]});
        let tag = json!({"frame": "tag-frame", "anchor": {"item": "post", "point": [0, 1.2, 0]}, "offset": [-24, -24], "hide": "clamp"});
        json!({"size": [320, 180], "camera": "cam", "safe": 48, "transport": {"span": "1s"},
            "items": {"cam": item("camera@1", "a0", cam), "post": post, "tag-frame": item("frame@1", "a2", json!({"box": [0, 0, 48, 48]})),
                "tag": item("overlay.frame@1", "a3", tag), "arrow": arrow},
            "drivers": {"turn": {"target": "items/arrow/at/rot/2", "expr": "a", "vars": vars}}})
    }

    #[test]
    fn a_frame_binds_the_edge_values_its_drivers_read_at_the_frames_own_size() {
        let doc = tagged(json!({"a": "tag.edge_angle"}));
        let bound = |size| {
            edged(&doc, 0, size)
                .expect("it evaluates")
                .expect("a driver reads it")
        };
        // On 1920 x 1080 the top projects to (1824, 300), inside the safe frame: the tag rests on
        // it, and its arrow turns toward it, atan2(-240, 864) = 344.476 deg.
        let wide = bound([1920, 1080]);
        assert_eq!(
            wide["size"],
            json!([320, 180]),
            "the document keeps its own size"
        );
        assert_eq!(wide["items"]["tag"]["edge"], json!(0));
        let turn = wide["items"]["arrow"]["at"]["rot"][2]
            .as_f64()
            .expect("the arrow's turn");
        assert!((turn - 344.4759).abs() < 1e-3, "{turn}");
        // On 320 x 180 it projects to (304, 50), past the 48 px margin: clamped.
        assert_eq!(bound([320, 180])["items"]["tag"]["edge"], json!(1));
        let other = tagged(json!({"a": "time"}));
        assert_eq!(edged(&other, 0, [1920, 1080]).expect("it evaluates"), None);
    }
}
