//! Issue #397: a 2D document in the live window, such as a chart with no camera. Each frame
//! evaluates its items at t through the motion program, lays them out by marks2d in the look's
//! roles, and draws the marks by Vello GPU into the view's slot, over the look's ground; its
//! passes are timed as one pass of the session's. A frame where items only moved, by `at.pos`
//! alone and with no children, reuses the last frame's marks moved with them, so a panned series
//! is decimated once (Series and decimation: first decimation O(rows), then O(px)); a frame is the
//! same either way.
//!
//! Issue #1561: under a drawn look the frame is `film2d`'s. The look's drawn fields dress the
//! marks, a 2D camera places the items, and the frame composites on the look's paper, seen
//! through that camera; a frame that reuses the last one's marks draws on the same page.

use std::borrow::Cow;
use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;
use std::thread::ThreadId;

use deep_canvas::camera::Offsets;
use deep_canvas_marks::boil::Boil;
use deep_canvas_marks::drawn;
use deep_canvas_marks::hand;
use deep_canvas_marks::places::View;
use deep_canvas_marks::scene::{self, Drawn, Fill, Grouped, Mark, Palette, Record, Type};
use deep_canvas_motion::eval;
use deep_canvas_motion::program::{Program, State};
use deep_canvas_scene3d::look::Look3;
use deep_gpu::device::Device;
use deep_gpu::surface::FORMAT;
use deep_groups_render::frame2;
use deep_marks_render::gpu::{Options, Vello2d};
use deep_scene3d_render::surface::{self, Low, Surface, Upscale, SHARPEN_PASS, UPSCALE_PASS};
use deep_scene3d_render::{PassSet, Renderer};
use serde_json::{json, Map, Value};

use crate::drawn::Page;
use crate::groups::{self, Clock, Groups};
use crate::liveview::Timer;
use crate::Planted;

mod ahead;
mod maps;

use ahead::Ahead;
use maps::{Arrived, Laid, Laying, Maps, Order, Reach, Ready};

/// The pass a 2D view's frame is timed as.
pub const FLAT_PASS: &str = "flat";

pub const DRAWS_OLD_CAMERA: &str = "draws_old_camera";
pub const REBUILDS_MARKS_EACH_FRAME: &str = "rebuilds_marks_each_frame";
pub const CULLS_NOTHING: &str = "culls_nothing";
pub const REUSES_MOVED_RASTER: &str = "reuses_moved_raster";
pub const COMPOSES_OLD_CAMERA: &str = "composes_old_camera";
pub const OFFSETS_MARKS_NOT_GROUP_BOUNDS: &str = "offsets_marks_not_group_bounds";
pub const PLANTED: [&str; 6] = [
    DRAWS_OLD_CAMERA,
    REBUILDS_MARKS_EACH_FRAME,
    CULLS_NOTHING,
    REUSES_MOVED_RASTER,
    COMPOSES_OLD_CAMERA,
    OFFSETS_MARKS_NOT_GROUP_BOUNDS,
];

static OWN: Offsets = Offsets {
    azimuth: 0.0,
    elevation: 0.0,
    zoom: 1.0,
    pan: [0.0; 3],
    turn: deep_canvas::camera::NO_TURN,
};

#[derive(Clone)]
struct Clustered {
    layer: usize,
    before: usize,
    first: Drawn,
    set: Grouped,
}

#[derive(Clone, Default)]
struct Marks {
    drawn: Vec<Drawn>,
    ends: Vec<usize>,
    clustered: Vec<Clustered>,
    binned: Vec<Grouped>,
}

impl Marks {
    fn groups(&self) -> impl Iterator<Item = &Grouped> {
        self.clustered.iter().map(|c| &c.set).chain(&self.binned)
    }

    fn placed(&self, view: &View) -> (Vec<Drawn>, Vec<usize>) {
        let (mut out, mut ends) = (Vec::with_capacity(self.drawn.len()), Vec::new());
        let mut sets = self.clustered.iter().peekable();
        let mut from = 0;
        for (layer, &end) in self.ends.iter().enumerate() {
            while let Some(c) = sets.next_if(|c| c.layer == layer) {
                out.extend_from_slice(&self.drawn[from..c.before]);
                out.extend(c.set.marks(view).unwrap_or_default());
                from = c.before;
            }
            out.extend_from_slice(&self.drawn[from..end]);
            ends.push(out.len());
            from = end;
        }
        (out, ends)
    }
}

type Pose = [f64; 3];

#[derive(Clone, Copy, Debug, PartialEq)]
struct Place {
    zoom: f64,
    at: [i64; 2],
    exact: [f64; 2],
    size: [u32; 2],
    view: View,
}

#[derive(Clone, Copy, Debug)]
struct Cut {
    version: u64,
    place: Place,
    marks: usize,
    margin: u32,
}

#[derive(Clone, Copy, Default)]
pub struct Counts {
    evaluated: usize,
    uploaded: u64,
    encoded: usize,
    margin: u32,
}

impl Counts {
    pub fn report(&self, row: &mut Value) {
        row["evaluated"] = json!(self.evaluated);
        row["uploaded_bytes"] = json!(self.uploaded);
        row["encoded"] = json!(self.encoded);
        row["margin"] = json!(self.margin);
    }
}

#[derive(Clone, Copy, Default)]
struct Paper {
    drawing: Option<u32>,
    view: Option<drawn::View>,
}

fn margin_of(size: [u32; 2]) -> u32 {
    size[0].max(size[1]).div_ceil(2)
}

fn pose_of(offsets: &Offsets) -> Pose {
    [offsets.pan[0], offsets.pan[1], offsets.zoom]
}

fn meets(b: [f64; 4], r: [f64; 4]) -> bool {
    b[0] <= r[0] + r[2] && r[0] <= b[0] + b[2] && b[1] <= r[1] + r[3] && r[1] <= b[1] + b[3]
}

fn kept<'a>(
    marks: &'a Marks,
    reaches: &[Reach],
    (place, at): (Place, [f64; 2]),
    view: [f64; 4],
) -> Vec<Cow<'a, Drawn>> {
    let z = place.zoom;
    let seen = |[x, y, w, h]: [f64; 4]| meets([x * z + at[0], y * z + at[1], w * z, h * z], view);
    let held =
        |(drawn, reach): (&'a Drawn, &Reach)| seen(reach.extent).then(|| reach.seen(drawn, seen));
    if marks.clustered.is_empty() {
        return marks.drawn.iter().zip(reaches).filter_map(held).collect();
    }
    let within = [
        (view[0] - at[0]) / z,
        (view[1] - at[1]) / z,
        view[2] / z,
        view[3] / z,
    ];
    let looks = View {
        within: Some(within),
        ..place.view
    };
    let (mut out, mut from) = (Vec::new(), 0);
    for c in &marks.clustered {
        let run = from..c.before;
        out.extend((marks.drawn[run.clone()].iter().zip(&reaches[run])).filter_map(held));
        out.extend((c.set.marks(&looks).unwrap_or_default().into_iter()).map(Cow::Owned));
        from = c.before;
    }
    out.extend((marks.drawn[from..].iter().zip(&reaches[from..])).filter_map(held));
    out
}

/// A 2D document's frames, from its evaluated items at t.
pub struct Flat {
    doc: Arc<Map<String, Value>>,
    program: Program,
    every_item: Arc<BTreeSet<String>>,
    state: State,
    palette: Palette,
    roles: BTreeMap<String, [f64; 3]>,
    /// #1561: the look's drawn fields, which dress the marks.
    ty: Type,
    /// #1561: the look's paper as the last frame's camera and lamps saw it.
    page: Option<Page>,
    boil: Option<Boil>,
    paper: Paper,
    vello: Option<Vello2d>,
    groups: Option<Groups>,
    /// The last frame's evaluated items and marks, and where each writer layer's marks end.
    last: Option<(Map<String, Value>, Arc<Marks>)>,
    reaches: Option<(u64, Arc<Vec<Reach>>)>,
    maps: Option<Maps>,
    ahead: Option<Ahead>,
    content: u64,
    /// #1561: whether the marks it holds are an earlier frame's, moved, and not laid out anew.
    reused: bool,
    /// `--planted reuse_drops_page`: such a frame draws with no page.
    drops_page: bool,
    evaluated_at: Option<i64>,
    version: u64,
    composited: bool,
    shown: Option<(u64, Pose)>,
    cut: Option<Cut>,
    shifted: bool,
    counts: Counts,
    evaluated: usize,
    wrong: Option<&'static str>,
    raster: Option<([i64; 2], [f64; 2])>,
    /// #161: the frame's targets below internal scale 1, and the compositor's wrong program.
    low: Option<Low>,
    plant: Option<deep_groups_render::Planted>,
}

/// A `live` call's look as a 2D document's frames read it (#1561): the look as every view reads
/// it, the look@1 itself, whose `fw` and `fh` sizes convert at each document's size as
/// `film2d`'s do, and the call's assets, files by hash, which a paper's tooth is read from.
pub struct CallLook {
    look: Look3,
    def: Value,
    assets: Map<String, Value>,
    pub recorded: PassSet,
    pub traces: bool,
}

impl CallLook {
    /// `look`, read from a `live` call's `look`, with that call's `assets`.
    pub fn of(look: Look3, call: &Value) -> CallLook {
        CallLook {
            look,
            def: call["look"].clone(),
            assets: call["assets"].as_object().cloned().unwrap_or_default(),
            recorded: Renderer::RECORDED_WITH_GEOMETRY,
            traces: true,
        }
    }
}

impl std::ops::Deref for CallLook {
    type Target = Look3;

    fn deref(&self) -> &Look3 {
        &self.look
    }
}

/// Whether a document draws as 2D in the live window: it names no camera, or (#1561) its camera
/// is a 2D film's and it holds nothing of scene3d's, which only the 3D path reads: none of its
/// kinds, and no item it draws for another module.
pub fn is_flat(doc: &Value) -> bool {
    let of_scene3d = |items: &Map<String, Value>| {
        deep_canvas_scene3d::scene::has_3d(doc)
            || (items.values().filter_map(|i| i["kind"].as_str()))
                .any(|k| deep_canvas_scene3d::spec::SCENE3D.contains(&k))
    };
    match (doc.as_object(), doc["items"].as_object()) {
        (Some(d), Some(items)) if d.contains_key("camera") => {
            !of_scene3d(items) && drawn::camera_of(d, items).is_some()
        }
        _ => doc.get("camera").is_none(),
    }
}

/// An item's `at` with its position apart: the position as (x, y), and the rest.
fn pos(item: &Value) -> Option<([f64; 2], Map<String, Value>)> {
    let mut at = match item.get("at") {
        None => Map::new(),
        Some(Value::Object(at)) => at.clone(),
        Some(_) => return None,
    };
    let xy = match at.remove("pos") {
        None => [0.0, 0.0],
        Some(Value::Array(p)) => match p.as_slice() {
            [x, y, ..] => [x.as_f64()?, y.as_f64()?],
            _ => return None,
        },
        Some(_) => return None,
    };
    at.remove(deep_canvas_marks::drawn::PAGE);
    Some((xy, at))
}

/// How far each item moved from `before` to `after`, when every change is an item's `at.pos`
/// and no moved item is a parent; `None` when a frame must be rebuilt.
fn moved(
    before: &Map<String, Value>,
    after: &Map<String, Value>,
) -> Option<BTreeMap<String, [f64; 2]>> {
    if before.len() != after.len() {
        return None;
    }
    let mut out = BTreeMap::new();
    for (id, now) in after {
        let was = before.get(id)?;
        if was == now {
            continue;
        }
        let (Value::Object(w), Value::Object(n)) = (was, now) else {
            return None;
        };
        if w.iter().any(|(k, v)| k != "at" && n.get(k) != Some(v))
            || n.keys().any(|k| !w.contains_key(k) && k != "at")
        {
            return None;
        }
        let ((a, rest_a), (b, rest_b)) = (pos(was)?, pos(now)?);
        if rest_a != rest_b {
            return None;
        }
        out.insert(id.clone(), [b[0] - a[0], b[1] - a[1]]);
    }
    let parents = after
        .values()
        .filter_map(|i| i.get("parent").and_then(Value::as_str));
    for parent in parents {
        if out.contains_key(parent) {
            return None;
        }
    }
    Some(out)
}

pub(crate) fn simplified(doc: &Value) -> Ready {
    let items = doc.get("items").and_then(Value::as_object);
    items.map_or_else(Ready::default, |items| Ready {
        simplified: maps::simplified(items, 0),
        clustered: maps::clustered_first(items),
    })
}

fn laid_out(
    doc: &Map<String, Value>,
    items: &Map<String, Value>,
    look: (&Palette, &Type),
    (on_ground, camera): (bool, Option<&drawn::View>),
    (t, view): (i64, View),
) -> Result<Marks, (&'static str, String)> {
    let record = Record {
        pinned: t,
        ..Record::default()
    };
    let mut frame = scene::frame_planted(doc, items, look, &record, view, scene::Planted::None)
        .map_err(|r| (r.code, r.path))?;
    let hand = (look.1.drawn.as_deref(), look.0);
    hand::live(&mut frame, hand, (doc, items), camera, (t, false)).map_err(|r| (r.code, r.path))?;
    let mut out = Marks::default();
    let (clusters, binned): (Vec<_>, Vec<_>) =
        (frame.grouped.into_iter()).partition(|set| set.held.is_clusters());
    let mut clusters: BTreeMap<String, Grouped> = (clusters.into_iter())
        .map(|set| (set.id.clone(), set))
        .collect();
    let own: BTreeSet<String> = clusters.keys().cloned().collect();
    out.binned = binned;
    if on_ground {
        out.drawn.push(Drawn {
            mark: Mark::Rect {
                item: String::new(),
                bounds: [0.0, 0.0, frame.size[0], frame.size[1]],
                radius: 0.0,
                fill: Fill::Solid(frame.ground),
            },
            clip: None,
            scopes: Vec::new(),
        });
        out.ends.push(1);
    }
    for l in &frame.layers {
        for m in &l.marks {
            let id = m.mark.item().split('#').next().unwrap_or_default();
            if !own.contains(id) {
                out.drawn.push(Drawn::clone(m));
            } else if let Some(set) = clusters.remove(id) {
                out.clustered.push(Clustered {
                    layer: out.ends.len(),
                    before: out.drawn.len(),
                    first: Drawn::clone(m),
                    set,
                });
            }
        }
        out.ends.push(out.drawn.len());
    }
    Ok(out)
}

impl Flat {
    /// `doc`'s motion program, in the look's roles and (#1561) its drawn fields; the code and
    /// path of what it can't compile.
    pub fn new(
        doc: &Value,
        look: &CallLook,
        planted: Option<Planted>,
    ) -> Result<Flat, (&'static str, String)> {
        let doc = doc.as_object().cloned().unwrap_or_default();
        let program = Program::compile(&doc).map_err(|r| (r.code, r.path))?;
        let mut state = program.state();
        program.evaluate(0, eval::Validity::Full, &mut state);
        let roles: BTreeMap<String, [f64; 3]> = look
            .roles
            .iter()
            .map(|(k, c)| (k.clone(), c.map(|v| f64::from(v) / 255.0)))
            .collect();
        // A drawing look's fields as film2d reads them: at the document's size.
        let size = [0, 1].map(|i| doc["size"][i].as_f64().unwrap_or(0.0));
        let drawn = match (&look.drawn, planted) {
            (None, _) | (_, Some(Planted::LivePassesNoPage)) => None,
            (Some(_), _) => drawn::read_look(&look.def, size).map_err(|r| (r.code, r.path))?,
        };
        // The paper's fields hold still; each frame's camera and lamps place the pixels on it.
        let page = match &drawn {
            Some(d) => Some(frame2::page_of(d, &doc, &roles, &look.assets)?),
            None => None,
        };
        let seed = deep_canvas::document::seed(&doc);
        let boil = drawn.as_ref().and_then(|look| hand::boil_of(look, seed));
        let empty = Map::new();
        let mut flat = Flat {
            maps: Maps::of(
                doc.get("items")
                    .and_then(Value::as_object)
                    .unwrap_or(&empty),
            ),
            doc: Arc::new(doc),
            every_item: Arc::new(program.items.iter().cloned().collect()),
            program,
            state,
            palette: look.roles.clone(),
            roles,
            ty: Type {
                drawn,
                ..Type::default()
            },
            page,
            boil,
            paper: Paper::default(),
            vello: None,
            groups: None,
            last: None,
            reaches: None,
            ahead: None,
            content: 0,
            reused: false,
            drops_page: planted == Some(Planted::ReuseDropsPage),
            evaluated_at: None,
            version: 0,
            composited: false,
            shown: None,
            cut: None,
            shifted: false,
            counts: Counts::default(),
            evaluated: 0,
            wrong: match planted {
                Some(Planted::Named(name)) => PLANTED.into_iter().find(|p| *p == name),
                _ => None,
            },
            raster: None,
            low: None,
            plant: planted.and_then(Planted::composed),
        };
        flat.frame(0)?;
        Ok(flat)
    }

    /// The frame at `t`: the ground, then every layer's marks in order, as its camera places
    /// them; a look's paper is the ground in the ground mark's place.
    fn frame(&mut self, t: i64) -> Result<(), (&'static str, String)> {
        let rebuilds = self.wrong == Some(REBUILDS_MARKS_EACH_FRAME);
        let drawing = self.boil.map(|boil| boil.drawing(t, false));
        let valid = self.evaluated_at.is_some_and(|at| at <= t)
            && self.state.valid_until.is_none_or(|v| t < v)
            && self.paper.drawing == drawing;
        if valid && self.last.is_some() && !rebuilds {
            return Ok(());
        }
        self.program
            .evaluate(t, eval::Validity::Full, &mut self.state);
        self.evaluated_at = Some(t);
        let mut items = eval::items(&self.doc, &self.program, &self.state);
        self.evaluated += items.len();
        let paper = Paper {
            drawing,
            view: drawn::camera_of(&self.doc, &items),
        };
        let ruled = self
            .ty
            .drawn
            .as_ref()
            .is_some_and(|look| look.ruled.is_some());
        let redrawn = paper.drawing != self.paper.drawing || ruled && paper.view != self.paper.view;
        self.paper = paper;
        let look = (&self.palette, &self.ty);
        let page = frame2::placed(&self.doc, &mut items, look, self.page.as_ref())
            .map_err(|r| (r.code, r.path))?;
        let page_changed = page != self.page;
        self.page = page;
        let reused =
            (self.last.as_ref().filter(|_| !rebuilds && !redrawn)).and_then(|(before, held)| {
                let moves = moved(before, &items)?;
                if held.groups().any(|set| moves.contains_key(&set.id)) {
                    return None;
                }
                let drawn = (held.drawn.iter())
                    .map(|d| {
                        let id = d.mark.item().split('#').next().unwrap_or_default();
                        match moves.get(id) {
                            Some(by) => d.translated(*by),
                            None => Some(d.clone()),
                        }
                    })
                    .collect::<Option<Vec<Drawn>>>()?;
                let marks = Marks {
                    drawn,
                    ends: held.ends.clone(),
                    clustered: held.clustered.clone(),
                    binned: held.binned.clone(),
                };
                Some((marks, !moves.is_empty()))
            });
        let marks = match reused {
            // The same items again are the same frame, reused or laid out as it was.
            Some((marks, moved)) => {
                self.reused |= moved;
                marks
            }
            None => {
                self.reused = false;
                let view = self.maps.as_mut().map_or(View::from(1.0), |maps| {
                    maps.simplify(&items);
                    maps.view()
                });
                let look = (&self.palette, &self.ty);
                let under = (self.on_ground(), self.paper.view.as_ref());
                laid_out(&self.doc, &items, look, under, (t, view))?
            }
        };
        let same = !page_changed
            && (self.last.as_ref()).is_some_and(|(before, held)| {
                held.drawn == marks.drawn && (marks.clustered.is_empty() || *before == items)
            });
        if !same || rebuilds {
            self.version += 1;
            self.content = self.version;
            let heavy = self.maps.is_some() && ahead::heavy(&marks.drawn);
            self.ahead = (self.ahead.take().or_else(|| Some(Ahead::default()))).filter(|_| heavy);
            let firsts = marks.clustered.iter().map(|c| &c.first);
            self.composited = groups::composited(marks.drawn.iter().chain(firsts));
        }
        self.last = Some((items, Arc::new(marks)));
        Ok(())
    }

    fn on_ground(&self) -> bool {
        self.page.as_ref().is_none_or(|p| p.sheet.is_none())
    }

    /// #1561: whether the frame it last made moved an earlier frame's marks, and laid none out.
    pub fn reused(&self) -> bool {
        self.reused
    }

    pub fn counts(&self) -> Counts {
        self.counts
    }

    /// #467: whether the frame at `t` draws the same marks the view last drew, on the same page,
    /// so the view keeps its last frame and records nothing (a still item costs nothing per
    /// frame).
    pub fn still(&mut self, t: i64, offsets: &Offsets) -> Result<bool, (&'static str, String)> {
        self.frame(t)?;
        self.sharpen(t)?;
        let settled = !self.shifted || self.wrong == Some(REUSES_MOVED_RASTER);
        Ok(settled && self.shown == Some((self.version, pose_of(self.seen(offsets)))))
    }

    fn seen<'a>(&self, offsets: &'a Offsets) -> &'a Offsets {
        if self.wrong == Some(DRAWS_OLD_CAMERA) {
            &OWN
        } else {
            offsets
        }
    }

    fn place(&self, size: [u32; 2], scale: f64, offsets: &Offsets) -> Place {
        let centre = [0, 1].map(|i| self.doc["size"][i].as_f64().unwrap_or(0.0) / 2.0);
        let z = offsets.zoom;
        let exact = [0, 1].map(|i| (centre[i] * (1.0 - z) - offsets.pan[i] * z) * scale);
        Place {
            zoom: scale * z,
            at: exact.map(|v| v.round() as i64),
            exact,
            size,
            view: View {
                level: self.maps.as_ref().map(|maps| maps.level),
                ..View::seen(z)
            },
        }
    }

    /// Records the frame at `t` into `slot`, `size` px, timed by `timer` as `session`'s. With
    /// `below`, the view's surface under internal scale 1, the frame draws at its internal size,
    /// every u that many px, and returns to `size` through the upscale's two passes.
    #[allow(clippy::too_many_arguments)]
    pub fn draw(
        &mut self,
        device: &Device,
        t: i64,
        size: [u32; 2],
        slot: &wgpu::TextureView,
        encoder: &mut wgpu::CommandEncoder,
        timer: &mut Timer,
        session: usize,
        below: Option<(&Upscale, Surface)>,
        offsets: &Offsets,
        settles: bool,
    ) -> Result<(), (&'static str, String)> {
        let mut vello = self
            .vello
            .take()
            .unwrap_or_else(|| Vello2d::new(&device.device, FORMAT));
        let internal = below.map_or(size, |(_, s)| surface::scaled(size, s.scale));
        let below = below.filter(|_| internal != size);
        if let Some((up, _)) = below {
            let fits = |l: &Low| l.internal == internal && l.size == size;
            if !self.low.as_ref().is_some_and(fits) {
                self.low = Some(Low::new(device, up, internal, size));
            }
        }
        let zoom = below.map_or(1.0, |(_, s)| s.scale);
        let target = &match (&self.low, below) {
            (Some(low), Some(_)) => low.view.clone(),
            _ => slot.clone(),
        };
        let size = internal;
        self.frame(t)?;
        let offsets = self.seen(offsets);
        let pose = pose_of(offsets);
        self.follow(t, self.place(size, zoom, offsets), settles)?;
        let place = self.place(size, zoom, offsets);
        let moving = self.shown.is_some_and(|(_, p)| p != pose);
        self.shown = Some((self.version, pose));
        vello.set_moving(match moving {
            true => self.every_item.clone(),
            false => Arc::new(self.program.moving_or_turned(&self.state)),
        });
        let uploaded = vello.uploaded_bytes();
        self.counts.evaluated = std::mem::take(&mut self.evaluated);
        // A look's paper and relief draw in the compositor, as a composited group does.
        let on_paper = frame2::on_paper(self.page.as_ref());
        // `--planted reuse_drops_page`: a reused frame goes to Vello GPU alone, which has no page.
        let paged = !(self.reused && self.drops_page);
        let i = timer.start(FLAT_PASS, session);
        let (begin, end) = timer.bracket(i);
        let drawn = if paged && (on_paper || self.composited) {
            self.shifted = false;
            self.cut = None;
            self.counts.margin = 0;
            // The compositor submits as it goes, so the frame's first stamp goes ahead of it.
            let mut first = device.device.create_command_encoder(&Default::default());
            mark_pass(&mut first, target, begin);
            device.queue.submit([first.finish()]);
            let place = match self.wrong {
                Some(COMPOSES_OLD_CAMERA) => self.place(size, zoom, &OWN),
                _ => place,
            };
            self.composed(device, &mut vello, t, place, target, encoder)
        } else {
            // No pass of a group runs in a frame Vello draws alone.
            self.groups.iter_mut().for_each(|g| g.ran.clear());
            mark_pass(encoder, target, begin);
            if !settles && self.shows_ahead(device, encoder, target, place) {
                mark_pass(encoder, target, end);
                timer.end(i);
                self.counts.uploaded = 0;
                self.asks_ahead(device, moving, place);
                self.vello = Some(vello);
                return Ok(());
            }
            let cut = (self.cut).filter(|c| {
                c.version == self.version && c.place.zoom == place.zoom && c.place.size == size
            });
            let to = self.moved_raster(place).unwrap_or(place.at);
            let by = cut.and_then(|c| {
                let by = [0, 1].map(|i| i32::try_from(to[i] - c.place.at[i]).ok());
                Some([by[0]?, by[1]?])
            });
            self.shifted = moving
                && by.is_some_and(|by| {
                    vello.shift(&device.device, &device.queue, encoder, (target, size), by)
                });
            match (cut, by) {
                (Some(c), Some(by)) if self.shifted => {
                    self.counts.encoded = c.marks;
                    self.counts.margin = c.margin + by[0].unsigned_abs().max(by[1].unsigned_abs());
                    Ok(())
                }
                _ => {
                    self.raster = None;
                    self.cut_afresh(device, &mut vello, encoder, (target, size), place)
                }
            }
        };
        mark_pass(encoder, target, end);
        timer.end(i);
        self.counts.uploaded = vello.uploaded_bytes() - uploaded;
        // Each operator a group's pass named ran in this frame: a pass row under its name, so a
        // frame that dispatches one says so, and a still canvas, which draws no frame, none.
        for op in self.groups.iter().flat_map(|g| g.ran.clone()) {
            let k = timer.start(deep_effects_render::docops::mark_of(&op), session);
            let (from, to) = timer.bracket(k);
            mark_pass(encoder, target, from);
            mark_pass(encoder, target, to);
            timer.end(k);
        }
        if let (Some(low), Some((up, s))) = (&mut self.low, below) {
            low.hold(device, s.sharpen);
            for name in [UPSCALE_PASS, SHARPEN_PASS] {
                let step = low.step(up, &s, surface::Planted::default(), name, slot);
                let k = timer.start(step.name(), session);
                step.record(encoder, timer.writes(k));
                timer.end(k);
            }
        }
        self.vello = Some(vello);
        if !settles {
            self.asks_ahead(device, moving, place);
        }
        drawn.map_err(|e| ("not_drawn", e.to_string()))
    }
}

impl Flat {
    fn ahead_of(&self, place: Place) -> ahead::Of {
        ahead::Of {
            content: self.content,
            version: self.version,
            place,
        }
    }

    fn shows_ahead(
        &mut self,
        device: &Device,
        encoder: &mut wgpu::CommandEncoder,
        target: &wgpu::TextureView,
        place: Place,
    ) -> bool {
        let of = self.ahead_of(place);
        let shown = (self.ahead.as_mut()).and_then(|a| a.show(device, encoder, target, of));
        let Some(shown) = shown else {
            return false;
        };
        (self.cut, self.raster) = (None, None);
        self.shifted = !shown.sharp;
        self.counts.encoded = shown.marks;
        self.counts.margin = shown.margin;
        true
    }

    fn asks_ahead(&mut self, device: &Device, moving: bool, place: Place) {
        let of = self.ahead_of(place);
        let reaches = self.reaches();
        let (Some(ahead), Some((_, marks)), Some(reaches)) = (&mut self.ahead, &self.last, reaches)
        else {
            return;
        };
        let order = || ahead::Order {
            marks: marks.clone(),
            reaches,
            moving: self.every_item.clone(),
            content: of.content,
            version: of.version,
            place,
        };
        ahead.ask(device, moving, order, of);
    }

    fn reaches(&mut self) -> Option<Arc<Vec<Reach>>> {
        let (_, marks) = self.last.as_ref()?;
        let held = self.reaches.take().filter(|(v, _)| *v == self.version);
        let held = held.unwrap_or_else(|| (self.version, Arc::new(maps::reaches(&marks.drawn))));
        Some(self.reaches.insert(held).1.clone())
    }

    fn follow(
        &mut self,
        t: i64,
        place: Place,
        settles: bool,
    ) -> Result<(), (&'static str, String)> {
        self.sharpen(t)?;
        let (bucket, zoom) = (deep_canvas_marks::path::bucket(place.zoom), place.view.zoom);
        let (version, on_ground) = (self.version, self.on_ground());
        let (Some(maps), Some((items, marks))) = (&mut self.maps, &self.last) else {
            return Ok(());
        };
        let anew =
            |set: &Grouped| set.bucket(&View::from(maps.level)) != set.bucket(&View::from(zoom));
        let lays = maps.mapped && maps.bucket != bucket || marks.binned.iter().any(anew);
        let sets: Vec<Grouped> = marks.clustered.iter().map(|c| c.set.clone()).collect();
        if !lays && !sets.iter().any(anew) || maps.waits() && !settles {
            return Ok(());
        }
        if settles {
            (maps.bucket, maps.level) = (bucket, zoom);
            maps.cluster(&sets, zoom);
            self.version += 1;
            if lays {
                self.last = None;
                return self.frame(t);
            }
            return Ok(());
        }
        let laying = lays.then(|| Laying {
            doc: self.doc.clone(),
            items: items.clone(),
            palette: self.palette.clone(),
            ty: self.ty.clone(),
            on_ground,
            camera: self.paper.view,
            t,
            version,
        });
        maps.ask(Order {
            bucket,
            level: zoom,
            sets,
            laying,
        });
        Ok(())
    }

    fn sharpen(&mut self, t: i64) -> Result<(), (&'static str, String)> {
        match self.maps.as_mut().and_then(Maps::arrived) {
            None => Ok(()),
            Some(Arrived::Clustered) => {
                self.version += 1;
                Ok(())
            }
            Some(Arrived::Laid(Laid {
                version,
                items,
                marks,
                reaches,
            })) if version == self.version => {
                self.version += 1;
                self.last = Some((items, Arc::new(marks)));
                self.reaches = Some((self.version, Arc::new(reaches)));
                Ok(())
            }
            Some(_) => {
                self.last = None;
                self.frame(t)
            }
        }
    }

    pub(crate) fn simplified_before(&mut self, ready: Ready) {
        if let Some(maps) = &mut self.maps {
            maps.told(ready);
        }
    }

    pub fn simplified(&self, ui: ThreadId) -> Option<Value> {
        self.maps
            .as_ref()
            .filter(|maps| maps.mapped)
            .map(|maps| maps.report(ui))
    }

    pub fn clustered(&self, ui: ThreadId) -> Option<Value> {
        let (_, marks) = self.last.as_ref()?;
        let maps = self.maps.as_ref().filter(|_| !marks.clustered.is_empty())?;
        Some(maps.clustered(ui))
    }

    fn moved_raster(&mut self, place: Place) -> Option<[i64; 2]> {
        if self.wrong != Some(REUSES_MOVED_RASTER) {
            return None;
        }
        let (at, exact) = (self.raster).unwrap_or((self.cut?.place.at, self.cut?.place.exact));
        let moved = [0, 1].map(|i| at[i] + (place.exact[i] - exact[i]).round() as i64);
        self.raster = Some((moved, place.exact));
        Some(moved)
    }

    fn cut_afresh(
        &mut self,
        device: &Device,
        vello: &mut Vello2d,
        encoder: &mut wgpu::CommandEncoder,
        (target, size): (&wgpu::TextureView, [u32; 2]),
        place: Place,
    ) -> Result<(), serde_json::Value> {
        let (Some(reaches), Some((_, marks))) = (self.reaches(), &self.last) else {
            return Ok(());
        };
        let margin = margin_of(size);
        let m = f64::from(margin);
        let view = [
            -m,
            -m,
            f64::from(size[0]) + 2.0 * m,
            f64::from(size[1]) + 2.0 * m,
        ];
        let at = place.at.map(|v| v as f64);
        let z = place.zoom;
        let view = match self.wrong {
            Some(CULLS_NOTHING) => [f64::MIN / 4.0, f64::MIN / 4.0, f64::MAX, f64::MAX],
            _ => view,
        };
        let kept = kept(marks, &reaches, (place, at), view);
        self.counts.encoded = kept.len();
        self.counts.margin = margin;
        self.cut = Some(Cut {
            version: self.version,
            place,
            marks: kept.len(),
            margin,
        });
        vello.draw(
            &device.device,
            &device.queue,
            encoder,
            kept.iter().map(|d| &**d),
            size,
            target,
            Options {
                zoom: z,
                at,
                margin,
                ..Options::default()
            },
        )
    }

    /// The last frame through the group compositor, each writer layer alone.
    fn composed(
        &mut self,
        device: &Device,
        vello: &mut Vello2d,
        t: i64,
        place: Place,
        target: &wgpu::TextureView,
        encoder: &mut wgpu::CommandEncoder,
    ) -> Result<(), serde_json::Value> {
        let Some((_, held)) = &self.last else {
            return Ok(());
        };
        let (marks, ends) = held.placed(&place.view);
        let mut layers: Vec<Vec<Arc<Drawn>>> = Vec::with_capacity(ends.len());
        let mut from = 0;
        for &end in &ends {
            layers.push(marks[from..end].iter().cloned().map(Arc::new).collect());
            from = end;
        }
        let slices: Vec<&[Arc<Drawn>]> = layers.iter().map(Vec::as_slice).collect();
        let clock = Clock::of(&self.doc, t);
        let page = self.page.as_ref().map(|p| posed(p, place));
        let mut layer = frame2::layer(&slices, place.size, clock, &self.roles, page.as_ref());
        layer.options.zoom = place.zoom;
        layer.options.at = place.at.map(|v| v as f64);
        self.counts.encoded = marks.len();
        layer.planted = match self.wrong {
            Some(OFFSETS_MARKS_NOT_GROUP_BOUNDS) => {
                Some(deep_groups_render::Planted::OffsetsMarksNotGroupBounds)
            }
            _ => self.plant,
        };
        let groups = self
            .groups
            .get_or_insert_with(|| Groups::new(&device.device));
        let (done, ..) = groups.compose(device, vello, &layer)?;
        groups.finish(&device.device, encoder, &done, target, FORMAT, false);
        Ok(())
    }
}

fn posed(page: &Page, place: Place) -> Page {
    let (z, at) = (place.zoom, place.at.map(|v| v as f64));
    let through = |(s, o): (f64, [f64; 2])| (s / z, [o[0] - at[0] * s / z, o[1] - at[1] * s / z]);
    let mut out = page.clone();
    (out.scale, out.offset) = through((page.scale, page.offset));
    out.zoom = page.zoom * z;
    out.world = through(page.world);
    out
}

/// An empty pass on `target` that only writes a timestamp, so passes another renderer records
/// between two of them are timed as one.
fn mark_pass(
    encoder: &mut wgpu::CommandEncoder,
    target: &wgpu::TextureView,
    writes: Option<wgpu::RenderPassTimestampWrites<'_>>,
) {
    if writes.is_none() {
        return;
    }
    let _ = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: Some(FLAT_PASS),
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: target,
            resolve_target: None,
            depth_slice: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Load,
                store: wgpu::StoreOp::Store,
            },
        })],
        timestamp_writes: writes,
        ..Default::default()
    });
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::is_flat;

    /// #1561: under a camera only a 2D film is 2D. A document that holds anything of scene3d's
    /// stays the 3D path's, whatever its camera's projection.
    #[test]
    fn a_camera_makes_a_document_2d_only_when_it_holds_nothing_of_scene3ds() {
        let camera = json!({"kind": "camera@1", "params": {
            "projection": "orthographic", "target": [160, 90, 0], "view_width": 320}});
        let rect = json!({"kind": "rect@1", "params": {"box": [0, 0, 60, 60]}});
        let doc = |items| json!({"size": [320, 180], "camera": "cam", "items": items});
        assert!(is_flat(&json!({"size": [320, 180], "items": {"r": rect}})));
        assert!(is_flat(&doc(json!({"cam": camera, "r": rect}))));
        let ball = json!({"kind": "ball@1", "params": {"radius": 5, "segments": 16}});
        assert!(
            !is_flat(&doc(json!({"cam": camera, "ball": ball}))),
            "a ball under an orthographic camera"
        );
        let sky = json!({"kind": "sky@1", "params": {}});
        assert!(
            !is_flat(&doc(json!({"cam": camera, "r": rect, "sky": sky}))),
            "a sky over 2D marks"
        );
    }
}
