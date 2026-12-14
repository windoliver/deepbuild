//! Issue #464: a 2D frame through its look's print finish on this machine's GPU, the print pass
//! the canvas's live frame runs (Look `look@1`: print finishes): a `display_only` snapshot beside
//! the Vello CPU one, and (#157) each frame an export draws, so a delivery holds the grain the
//! canvas shows and a look with grain raises the encoder's floor over frames that carry it.

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{json, Value};

use crate::evidence;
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
    let first_ink = runs.iter().position(|r| r.0);
    if first_ink.is_none_or(|f| runs[f..].iter().all(|r| r.0)) {
        let only = drawn.only(|i| set.contains(i));
        return renderer.raster_batched(&only, size, None, instanced).0;
    }
    let px = usize::from(size[0]) * usize::from(size[1]);
    let mut acc = vec![[0f32; 4]; px];
    let mut over = |rgba: &[u8], ink: bool| {
        for (a, s) in acc.iter_mut().zip(rgba.chunks_exact(4)) {
            let sa = f32::from(s[3]) / 255.0;
            if !ink {
                a[3] *= 1.0 - sa;
                continue;
            }
            let da = a[3] * (1.0 - sa);
            let out = sa + da;
            for (d, sc) in a[..3].iter_mut().zip(&s[..3]) {
                let sc = f32::from(*sc) / 255.0;
                *d = if out > 0.0 {
                    (sc * sa + *d * da) / out
                } else {
                    0.0
                };
            }
            a[3] = out;
        }
    };
    for (ink, at) in &runs[first_ink.unwrap_or(0)..] {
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
    acc.iter()
        .flat_map(|a| a.map(|c| (c * 255.0).round().clamp(0.0, 255.0) as u8))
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

impl Hub<'_> {
    /// `drawn` at `size` and time `t` through `def`'s print finish: the items no separation inks
    /// drawn over the ground, each separation's items drawn as its coverage, and the GPU's pass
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
    ) -> Result<Option<Vec<u8>>, ()> {
        let Ok(print) = deep_canvas_marks::print::read(def, &self.look.light, f64::from(size[0]))
        else {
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
        let inks: Vec<BTreeSet<String>> = print
            .separations
            .iter()
            .map(|s| {
                items
                    .iter()
                    .filter(|(_, i)| role(i).as_deref() == Some(s.role.as_str()))
                    .map(|(id, _)| id.clone())
                    .collect()
            })
            .collect();
        let inked: BTreeSet<&String> = inks.iter().flatten().collect();
        let ground = self.look.light.get("ground").copied().unwrap_or([255; 3]);
        let base = drawn.only(|i| !inked.iter().any(|k| k.as_str() == i));
        let (base, _) = self
            .renderer
            .raster_batched(&base, size, Some(ground), instanced);
        let hidden = self.planted_as(PRINTS_HIDDEN_COVERAGE);
        let covs: Vec<Vec<u8>> = inks
            .iter()
            .map(|set| {
                let renderer = &mut self.renderer;
                let knocks = |i: &str| !hidden && !inked.iter().any(|k| k.as_str() == i);
                coverage(renderer, drawn, set, &knocks, size, instanced)
            })
            .collect();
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
        let gpu = self.gpu3().ok_or(())?;
        gpu.print(&params, &base, &covs, px).ok_or(()).map(Some)
    }

    /// #157: the look an exported frame prints through: `look` (a look asset the document names)
    /// or else the document's own, when its finish isn't identity.
    pub(crate) fn print_look(&self, doc: &Value, look: Option<&str>) -> Option<Value> {
        let def = match look {
            Some(name) => self.look_named(doc, name),
            None => self.look_def_of(doc),
        }?;
        let print = deep_canvas_marks::print::read(&def, &self.look.light, 1.0).ok()?;
        (!print.is_identity()).then_some(def)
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
            .map_err(|()| Unfit {
                code: "print_unavailable",
                path: "look/finish".into(),
            })
    }

    /// A look@1 the document names by asset, read from the evidence store (#1162's way).
    pub(crate) fn look_named(&self, doc: &Value, name: &str) -> Option<Value> {
        let sha = doc.pointer(&format!("/assets/{name}/sha256"))?.as_str()?;
        let bytes = self.stored(sha).ok()?;
        serde_json::from_slice(&bytes).ok()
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
    ) -> Option<Value> {
        let def = self.look_def.clone()?;
        let rgba = self
            .printed(&def, &show.document, drawn, size, show.t, instanced)
            .ok()??;
        let sha = evidence::put(&self.scenario.evidence, &snapshot::png(rgba, size)).ok()?;
        self.display_only.insert(sha.clone());
        Some(json!({"sha256": sha, "w": size[0], "h": size[1], "display_only": true}))
    }
}
