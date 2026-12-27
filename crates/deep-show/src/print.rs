//! Issue #464: a 2D frame through its look's print finish on this machine's GPU, the print pass
//! the canvas's live frame runs (Look `look@1`: print finishes): a `display_only` snapshot beside
//! the Vello CPU one, and (#157) each frame an export draws, so a delivery holds the grain the
//! canvas shows and a look with grain raises the encoder's floor over frames that carry it.

use std::collections::{BTreeMap, BTreeSet};

use deep_canvas::schedule::Session as DocSession;
use deep_canvas_marks::fields::original;
use deep_canvas_marks::scene::{Layer, Palette};
use serde_json::{json, Value};

use crate::frames::drawn2d::paper_of;
use crate::hub::{Hub, Show};
use crate::snapshot::{self, Drawn, Renderer, Unfit};

pub(crate) const PRINTS_HIDDEN_COVERAGE: &str = "prints_hidden_coverage";

fn coverage(
    renderer: &mut Renderer,
    drawn: &Drawn,
    set: &BTreeSet<String>,
    knocks: &dyn Fn(&str) -> bool,
    size: [u16; 2],
    instanced: &BTreeMap<String, (String, String)>,
) -> Vec<u8> {
    let marks = drawn.frame.layers.iter().flat_map(|l| &l.marks);
    let classes: Vec<Option<bool>> = marks
        .map(|m| {
            let item = m.mark.item();
            (set.contains(item) || knocks(item)).then(|| set.contains(item))
        })
        .collect();
    let mut runs: Vec<(bool, Vec<usize>)> = Vec::new();
    for (k, ink) in classes.iter().enumerate() {
        let Some(ink) = *ink else { continue };
        match runs.last_mut() {
            Some((last, at)) if *last == ink => at.push(k),
            _ => runs.push((ink, vec![k])),
        }
    }
    let ink_from = runs.iter().position(|r| r.0);
    let Some(from) = ink_from.filter(|f| runs[*f..].iter().any(|r| !r.0)) else {
        let only = drawn.only(|i| set.contains(i));
        return renderer.raster_batched(&only, size, None, instanced).0;
    };
    let mut alpha = vec![0f32; usize::from(size[0]) * usize::from(size[1])];
    let mut over = |rgba: &[u8], ink: bool| {
        for (a, s) in alpha.iter_mut().zip(rgba.as_chunks::<4>().0) {
            let sa = f32::from(s[3]) / 255.0;
            *a = if ink {
                sa + *a * (1.0 - sa)
            } else {
                *a * (1.0 - sa)
            };
        }
    };
    for (ink, at) in &runs[from..] {
        let run = marks_where(drawn, |k| at.binary_search(&k).is_ok());
        over(
            &renderer.raster_batched(&run, size, None, instanced).0,
            *ink,
        );
    }
    let status = &drawn.status;
    if !drawn.boxes.is_empty() || !status.marks.is_empty() || !status.legend.is_empty() {
        let only = drawn.only(|_| false);
        over(
            &renderer.raster_batched(&only, size, None, instanced).0,
            true,
        );
    }
    alpha
        .iter()
        .flat_map(|a| [0, 0, 0, (a * 255.0).round().clamp(0.0, 255.0) as u8])
        .collect()
}

fn marks_where(drawn: &Drawn, keep: impl Fn(usize) -> bool) -> Drawn {
    let mut out = drawn.only(|_| true);
    out.boxes.clear();
    out.status = Default::default();
    let mut k = 0;
    for l in &mut out.frame.layers {
        let kept = (&l.marks).into_iter().filter(|_| {
            k += 1;
            keep(k - 1)
        });
        l.marks = kept.cloned().collect();
    }
    out
}

fn unavailable() -> Unfit {
    Unfit {
        code: "print_unavailable",
        path: "look/finish".into(),
    }
}

fn paper_under(def: &Value, roles: &Palette, drawn: &Drawn) -> Option<Layer> {
    let look = deep_canvas_marks::drawn::read_look(def, drawn.frame.size).ok()??;
    let camera = drawn.camera();
    paper_of(&look, roles, camera.as_ref(), drawn.frame.size).ok()?
}

impl Hub<'_> {
    /// `drawn` at `size` and time `t` through `def`'s print finish: the items no separation inks
    /// drawn over the ground, each separation's items less what unseparated ones over them cover, and the GPU's pass
    /// over them, its grain from hash(the frame at the finish's rate, the document's seed).
    /// `Ok(None)` when the finish is identity; `Err` when this machine's GPU can't run the pass.
    pub(crate) fn printed(
        &mut self,
        def: &Value,
        doc: &Value,
        drawn: &Drawn,
        size: [u16; 2],
        t: i64,
        instanced: &BTreeMap<String, (String, String)>,
    ) -> Result<Option<Vec<u8>>, Unfit> {
        let roles = self.look.palette_of(doc).into_owned();
        let Ok(print) = deep_canvas_marks::print::read(def, &roles, f64::from(size[0])) else {
            return Ok(None);
        };
        if print.is_identity() {
            return Ok(None);
        }
        let items = doc
            .get("items")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let role = |i: &Value| {
            i.pointer("/params/paint/fill/role")
                .or_else(|| i.pointer("/params/paint/stroke/role"))
                .and_then(Value::as_str)
                .map(str::to_string)
        };
        let marks = drawn.frame.layers.iter().flat_map(|l| &l.marks);
        let ids = (items.keys().map(String::as_str)).chain(marks.map(|m| m.mark.item()));
        let inks: Vec<BTreeSet<String>> = print
            .separations
            .iter()
            .map(|s| {
                let role = |id: &str| items.get(original(id)).and_then(role);
                ids.clone()
                    .filter(|id| role(id).as_deref() == Some(s.role.as_str()))
                    .map(str::to_owned)
                    .collect()
            })
            .collect();
        let inked: BTreeSet<&String> = inks.iter().flatten().collect();
        let ground = self.look.ground_of(doc);
        let hidden = self.planted_as(PRINTS_HIDDEN_COVERAGE);
        let drawn_inks = self.drawn_inks(def, doc, t, size, (&inks, !hidden));
        self.work_unfailed()?;
        let drawn_inks = drawn_inks.transpose().map_err(|_| unavailable())?;
        let cpu = drawn_inks.is_none();
        let base = drawn.only(|i| cpu && !inked.iter().any(|k| k.as_str() == i));
        let base = match paper_under(def, &roles, drawn).filter(|_| cpu) {
            Some(paper) => base.over(paper),
            None => base,
        };
        let (base, _) = self
            .renderer
            .raster_batched(&base, size, Some(ground), instanced);
        let covs: Vec<Vec<u8>> = inks
            .iter()
            .filter(|_| cpu)
            .map(|set| {
                let renderer = &mut self.renderer;
                let knocks = |i: &str| !hidden && !inked.iter().any(|k| k.as_str() == i);
                coverage(renderer, drawn, set, &knocks, size, instanced)
            })
            .collect();
        let (base, covs) = drawn_inks.unwrap_or((base, covs));
        let seed = deep_canvas::document::seed(doc) as u32;
        let frame = deep_canvas_marks::print::frame(&print, seed, t, false);
        let px = [u32::from(size[0]), u32::from(size[1])];
        let placed = deep_scene3d_render::print::Placed {
            scale: 1.0 / drawn.scale(size),
            offset: [0.0, 0.0],
        };
        let params = deep_scene3d_render::print::params(
            &print,
            &frame,
            px,
            placed,
            ground,
            false,
            Default::default(),
        );
        let gpu = self.gpu3().ok_or_else(unavailable)?;
        let printed = gpu.print(&params, &base, &covs, px);
        self.work_unfailed()?;
        printed.ok_or_else(unavailable).map(Some)
    }

    /// #157: the look an exported frame prints through: `look` (a look asset the document names)
    /// or else the document's own, when its finish isn't identity.
    pub(crate) fn print_look(&self, doc: &Value, look: Option<&str>) -> Option<Value> {
        let def = match look {
            Some(name) => self.look_named(doc, name),
            None => self.look_def_of(doc),
        }?;
        self.prints(&def).then_some(def)
    }

    fn prints(&self, def: &Value) -> bool {
        let print = deep_canvas_marks::print::read(def, &self.look.light, 1.0);
        print.is_ok_and(|print| !print.is_identity())
    }

    /// #157: an exported 2D frame's items through `def`'s print finish at `t`. A look that
    /// prints on a machine whose GPU can't run the pass stops the frame, never delivering it
    /// without its finish.
    pub(crate) fn print_part(
        &mut self,
        def: &Value,
        doc: &Value,
        drawn: &Drawn,
        size: [u16; 2],
        t: i64,
    ) -> Result<Option<Vec<u8>>, Unfit> {
        self.printed(def, doc, drawn, size, t, &BTreeMap::new())
    }

    /// #464: a 2D frame under a print look through the look's finish on this machine's GPU (the
    /// print pass, as the canvas's live frame runs it), kept as evidence and labelled
    /// `display_only`: an agent sees the grain and the halftone, and no check reads it.
    pub(crate) fn print_snapshot(
        &mut self,
        show: &Show,
        drawn: &Drawn,
        size: [u16; 2],
        instanced: &BTreeMap<String, (String, String)>,
    ) -> Result<Option<Value>, Unfit> {
        let Some(def) = self.look_def.clone().filter(|def| self.prints(def)) else {
            return Ok(None);
        };
        let session = self.sessions.get(&show.doc);
        let Some(document) = session.and_then(DocSession::document_held) else {
            return Ok(None);
        };
        let printed = self.printed(&def, &document, drawn, size, show.t, instanced);
        let sha = match printed.and_then(|p| p.map(|rgba| self.put_png(rgba, size)).transpose()) {
            Err(u) if u.code == snapshot::GPU_FAILED => return Err(u),
            kept => kept.ok().flatten(),
        };
        self.display_only.extend(sha.clone());
        Ok(sha.map(|sha| json!({"sha256": sha, "w": size[0], "h": size[1], "display_only": true})))
    }
}
