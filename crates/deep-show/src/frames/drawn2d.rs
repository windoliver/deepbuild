//! Issue #1561: a 2D document's frame under a drawn look, drawn on this machine's GPU through the
//! compositor and the passes the live window and `film2d` run (deep-groups-render), so a named
//! fill or line, paper, light and the 2D camera draw in `frames` as they do there. A look that
//! draws a document in its roles alone stays Vello CPU's, as every still does (Render-back).

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas_marks::drawn::{self, View};
use deep_canvas_marks::hand::{self, Look};
use deep_canvas_marks::look::document_theme;
use deep_canvas_marks::scene::{object_or_empty, Layer, Palette, Refused, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::Program;
use deep_groups_render::drawn::Page;
use deep_groups_render::frame2::{self, Frames2};
use serde_json::{json, Map, Value};

use crate::film::Side;
use crate::frames::Painted;
use crate::hub::Hub;
use crate::snapshot::{self, Drawn, Renderer, Unfit};

pub(crate) struct Ground {
    sheet: Sheet,
    paper: Option<Layer>,
}

enum Sheet {
    Flat(Option<[u8; 3]>),
    Textured(Vec<u8>),
}

impl Ground {
    fn flat(color: Option<[u8; 3]>) -> Ground {
        Ground {
            sheet: Sheet::Flat(color),
            paper: None,
        }
    }

    pub(crate) fn raster(self, renderer: &mut Renderer, part: &Drawn, size: [u16; 2]) -> Vec<u8> {
        let ruled = self.paper.map(|paper| part.over(paper));
        let part = ruled.as_ref().unwrap_or(part);
        match self.sheet {
            Sheet::Flat(color) => renderer.raster(part, size, color),
            Sheet::Textured(mut rgba) => {
                snapshot::over(&mut rgba, &renderer.raster(part, size, None));
                rgba
            }
        }
    }
}

pub(crate) fn paper_of(
    look: &Look,
    light: &Palette,
    camera: Option<&View>,
    frame: [f64; 2],
) -> Result<Option<Layer>, Unfit> {
    let paper = hand::paper(look, light, camera, frame).map_err(refused)?;
    Ok(paper.map(|paper| hand::unseen(paper, camera)))
}

fn refused(r: Refused) -> Unfit {
    Unfit {
        code: r.code,
        path: r.path,
    }
}

fn seen_at(page: &Page, camera: Option<View>, scale: f64) -> Page {
    let v = camera.unwrap_or(View::NONE);
    let view = View {
        target: v.target,
        k: v.k * scale,
        center: v.center.map(|c| c * scale),
    };
    let mut page = page.seen_through(Some(&view), Vec::new());
    if !page.scale_follows {
        (page.scale, page.zoom) = (1.0 / scale, scale);
    }
    page
}

fn items_at(doc: &Map<String, Value>, drawing: &Painted, ids: &[String]) -> Map<String, Value> {
    let keep = |id: &str| ids.iter().any(|l| l == id);
    match &drawing.evaluated {
        Some((program, t)) => {
            let mut state = program.state();
            program.evaluate(*t, eval::Validity::Full, &mut state);
            eval::items_where(doc, program, &state, keep)
        }
        None => (doc.get("items").and_then(Value::as_object).into_iter())
            .flatten()
            .filter(|(id, _)| keep(id))
            .map(|(id, item)| (id.clone(), item.clone()))
            .collect(),
    }
}

pub(crate) fn pose_view(pose: &deep_canvas_motion::shots::Pose, frame: [f64; 2]) -> View {
    View {
        target: [pose.target[0], pose.target[1]],
        k: frame[0] / pose.width(),
        center: frame.map(|side| side / 2.0),
    }
}

fn unit_roles(light: &Palette) -> BTreeMap<String, [f64; 3]> {
    (light.iter())
        .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
        .collect()
}

fn drawing_in(doc: &Value, def: Value) -> Option<(Value, Palette)> {
    let look = crate::scene3d::look::resolved(doc, &def).ok()?;
    let palette = look.palette_of(doc).into_owned();
    (def["basis"] == "drawing").then_some((def, palette))
}

impl Hub<'_> {
    /// A paper's tooth read from an image is the evidence store's file of that hash.
    fn tooth_files(&self, from: Option<&str>) -> Map<String, Value> {
        let mut assets = Map::new();
        if let Some(sha) = from.filter(|sha| sha.len() == 64 && sha.is_ascii()) {
            let file = crate::evidence::file_of(&self.scenario.evidence, sha);
            assets.insert(sha.to_string(), json!(file.to_string_lossy()));
        }
        assets
    }

    fn drawing_look(&self, doc: &Value, side: Option<&Side>) -> Option<(Value, Palette)> {
        let (def, palette) = match side.and_then(|s| s.look.as_deref()) {
            Some(name) => return drawing_in(doc, self.look_named(doc, name)?),
            None => {
                doc.pointer("/look/asset")?;
                let palette = self.look.palette_of(doc);
                (self.look_def.clone()?, palette.into_owned())
            }
        };
        (def["basis"] == "drawing").then_some((def, palette))
    }

    pub(crate) fn paper_on(&self, doc: &Value, frame: [f64; 2]) -> Result<Option<Layer>, Unfit> {
        let Some((def, light)) = self.drawing_look(doc, None) else {
            return Ok(None);
        };
        let look = deep_canvas_marks::drawn::read_look(&def, frame).map_err(refused)?;
        look.map_or(Ok(None), |look| paper_of(&look, &light, None, frame))
    }

    pub(crate) fn page_on(
        &self,
        doc: &Value,
        camera: Option<&View>,
        frame: [f64; 2],
    ) -> Result<Option<Layer>, Unfit> {
        let own = self.look_of(doc);
        let look = own.as_ref().unwrap_or(&self.look);
        hand::page(look, object_or_empty(Some(doc)), camera, frame).map_err(refused)
    }

    pub(crate) fn ground_of(
        &mut self,
        doc: &Value,
        drawing: &Painted,
        drawn: &Drawn,
        side: Option<&Side>,
        size: [u16; 2],
        opaque: bool,
    ) -> Result<Ground, Unfit> {
        let flat = self.look.ground_of(doc);
        let looked = opaque.then(|| self.drawing_look(doc, side)).flatten();
        let (Some((def, light)), Some(map)) = (looked, doc.as_object()) else {
            return Ok(Ground::flat(opaque.then_some(flat)));
        };
        let frame = drawn.frame.size;
        let camera = side.map(|s| pose_view(&s.pose, frame)).or(drawing.camera);
        let look = deep_canvas_marks::drawn::read_look(&def, frame).map_err(refused)?;
        let Some(look) = look.as_deref() else {
            let ground = light.get("ground").copied().unwrap_or(flat);
            return Ok(Ground::flat(Some(ground)));
        };
        let ruled = paper_of(look, &light, camera.as_ref(), frame)?;
        let on = |sheet| Ground {
            sheet,
            paper: ruled,
        };
        let Some(paper) = look.paper.as_ref() else {
            let ground = light.get("ground").copied().unwrap_or(flat);
            return Ok(on(Sheet::Flat(Some(ground))));
        };
        let from = paper.tooth.as_ref().and_then(|t| t.from.as_deref());
        let assets = self.tooth_files(from);
        let unfit = |(code, path): (&'static str, String)| Unfit { code, path };
        let page = frame2::page_of(look, map, &unit_roles(&light), &assets).map_err(unfit)?;
        let ids = (look.light.as_ref().and_then(|l| l.back.as_ref())).map_or(&[][..], |b| &b.lamps);
        let items = items_at(map, drawing, ids);
        let lamps = drawn::screen_lamps(look, &items, &light).map_err(refused)?;
        if !page.textured() && lamps.is_empty() {
            return Ok(on(Sheet::Flat(light.get(&paper.role).copied())));
        }
        let mut page = seen_at(&page, camera, drawn.scale(size));
        page.lamps = lamps;
        let _ = self.gpu3();
        let gpu = (self.gpu3.as_mut().and_then(Option::as_mut)).ok_or_else(|| Unfit {
            code: "gpu_unavailable",
            path: "look/ground".into(),
        })?;
        let device = gpu.device().clone();
        let frames2 = gpu.frames2.get_or_insert_with(|| Frames2::new(&device));
        let sheet = frames2.sheet_rgba(&device, &page, size.map(u32::from));
        self.work_unfailed()?;
        Ok(on(sheet
            .map_err(unfit)?
            .map_or(Sheet::Flat(Some(flat)), Sheet::Textured)))
    }

    pub(crate) fn drawn_inks(
        &mut self,
        def: &Value,
        doc: &Value,
        t: i64,
        size: [u16; 2],
        inks: (&[BTreeSet<String>], bool),
    ) -> Option<Result<frame2::Printed, Unfit>> {
        let unfit = |(code, path): (&'static str, String)| Unfit { code, path };
        let map = doc.as_object().filter(|_| def["basis"] == "drawing")?;
        let frame = [doc["size"][0].as_f64()?, doc["size"][1].as_f64()?];
        if size.map(f64::from) != frame {
            return None;
        }
        let look = deep_canvas_marks::drawn::read_look(def, frame).ok()??;
        let from = (look.paper.as_ref()).and_then(|p| p.tooth.as_ref()?.from.as_deref());
        let theme = document_theme(map);
        let roles = unit_roles(&self.look.palette(theme));
        let page = match frame2::page_of(&look, map, &roles, &self.tooth_files(from)) {
            Ok(page) => page,
            Err(e) => return Some(Err(unfit(e))),
        };
        if !frame2::drawn_by(&look, &page, map) || deep_canvas_scene3d::scene::has_3d(doc) {
            return None;
        }
        let program = Program::compile(map).ok()?;
        if crate::film::plan_of(&program, doc, t).is_some() {
            return None;
        }
        let mut state = program.state();
        program.evaluate(t, eval::Validity::Full, &mut state);
        let items = eval::items(map, &program, &state);
        let ty = Type {
            drawn: Some(look),
            ..self.look.type_of(theme).clone()
        };
        let _ = self.gpu3();
        let Some(gpu) = self.gpu3.as_mut().and_then(Option::as_mut) else {
            return Some(Err(unfit(("gpu_unavailable", "look/finish".into()))));
        };
        let device = gpu.device().clone();
        let frames2 = gpu.frames2.get_or_insert_with(|| Frames2::new(&device));
        let look = (&*self.look.palette(theme), &ty);
        let px = size.map(u32::from);
        Some((frames2.printed(&device, map, items, look, Some(&page), t, px, inks)).map_err(unfit))
    }

    /// The frame of `doc`'s session at `t` as its look's drawn fields draw it, kept as a PNG:
    /// its SHA-256, or inside why it can't be drawn (a machine with no GPU draws none,
    /// never a plain one). `None` for a document the look draws in its roles alone, and one with
    /// 3D writer layers or shots, which draw as before.
    #[cfg(target_os = "macos")]
    pub(crate) fn drawn_png(
        &mut self,
        doc: &str,
        t: i64,
        drawing: &Painted,
    ) -> Option<Result<String, Unfit>> {
        let def = self.look_def.as_ref().filter(|d| d["basis"] == "drawing")?;
        let session = self.sessions.get(doc)?;
        let document = session.document()?;
        let map = document.as_object()?;
        let frame = [document["size"][0].as_f64()?, document["size"][1].as_f64()?];
        let look = deep_canvas_marks::drawn::read_look(def, frame).ok()??;
        let theme = document_theme(map);
        let roles = unit_roles(&self.look.palette(theme));
        let from = look
            .paper
            .as_ref()
            .and_then(|p| p.tooth.as_ref()?.from.as_deref());
        let page = match frame2::page_of(&look, map, &roles, &self.tooth_files(from)) {
            Ok(page) => page,
            Err((code, path)) => return Some(Err(Unfit { code, path })),
        };
        if !frame2::drawn_by(&look, &page, map) || deep_canvas_scene3d::scene::has_3d(document) {
            return None;
        }
        // A document that holds still has no program in its session: its own, compiled here.
        let program = match crate::film::program_of(&self.sched, session) {
            Some(program) => program,
            None => std::sync::Arc::new(Program::compile(map).ok()?),
        };
        if crate::film::plan_of(&program, document, t).is_some() {
            return None;
        }
        let map = map.clone();
        let mut state = program.state();
        program.evaluate(t, eval::Validity::Full, &mut state);
        let items = eval::items(&map, &program, &state);
        let ty = Type {
            drawn: Some(look),
            ..self.look.type_of(theme).clone()
        };
        let size = snapshot::px(frame);
        Some(self.drawn_rgba(&map, items, &ty, &page, t, size, drawing))
    }

    /// That frame's pixels: its items on the GPU, then the caption and the status marks over
    /// them as every frame draws them, in the evidence store as a `display_only` PNG.
    #[cfg(target_os = "macos")]
    #[allow(clippy::too_many_arguments)]
    fn drawn_rgba(
        &mut self,
        doc: &serde_json::Map<String, serde_json::Value>,
        items: serde_json::Map<String, serde_json::Value>,
        ty: &Type,
        page: &deep_groups_render::drawn::Page,
        t: i64,
        size: [u16; 2],
        drawing: &Painted,
    ) -> Result<String, Unfit> {
        let unfit = |(code, path): (&'static str, String)| Unfit { code, path };
        // Opened on first use; then the GPU and the look are read side by side.
        let _ = self.gpu3();
        let gpu = (self.gpu3.as_mut().and_then(Option::as_mut))
            .ok_or_else(|| unfit(("gpu_unavailable", "frames".into())))?;
        let device = gpu.device().clone();
        let look = (&*self.look.palette(document_theme(doc)), ty);
        let mut rgba = gpu
            .frames2
            .get_or_insert_with(|| Frames2::new(&device))
            .rgba(
                &device,
                doc,
                items,
                look,
                Some(page),
                t,
                size.map(u32::from),
            )
            .map_err(unfit)?;
        let drawn = self
            .renderer
            .prepare_drawing(drawing, &self.scenario.evidence)?;
        self.caption_over(&mut rgba, size);
        let status = self
            .renderer
            .raster(&drawn.part(drawn.view, false, true), size, None);
        snapshot::over(&mut rgba, &status);
        // A picture from this machine's GPU: an agent sees it, and no check reads it.
        let sha = self.put_png(rgba, size)?;
        self.display_only.insert(sha.clone());
        Ok(sha)
    }
}
