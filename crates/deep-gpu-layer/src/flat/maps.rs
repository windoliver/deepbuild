use std::borrow::Cow;
use std::collections::BTreeSet;
use std::ops::Range;
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::thread::{self, ThreadId};
use std::time::Instant;

use deep_canvas_marks::data::{geo, grouped};
use deep_canvas_marks::drawn;
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::places::View;
use deep_canvas_marks::scene::{Drawn, Fill, Grouped, Mark, Palette, Type};
use serde_json::{json, Map, Value};

use super::{laid_out, Marks};

const CUT_FROM: usize = 2_048;

pub(super) struct Reach {
    pub extent: [f64; 4],
    parts: Vec<(Range<usize>, [f64; 4])>,
}

fn parts(drawn: &Drawn) -> Vec<(Range<usize>, [f64; 4])> {
    let solid = |fill: &Fill| matches!(fill, Fill::Solid(_));
    let (verbs, grows) = match &drawn.mark {
        Mark::Shape {
            verbs,
            fill,
            stroke,
            ..
        } if verbs.len() >= CUT_FROM && fill.as_ref().is_none_or(|(f, _)| solid(f)) => match stroke
        {
            None => (verbs, 0.0),
            Some(l) if solid(&l.paint) && l.profile.is_none() && l.dashes.is_none() => {
                (verbs, l.width)
            }
            Some(_) => return Vec::new(),
        },
        _ => return Vec::new(),
    };
    let starts = (0..verbs.len()).filter(|i| matches!(verbs[*i], Verb::Move(_)));
    let mut starts: Vec<usize> = starts.collect();
    starts.push(verbs.len());
    let boxed = |run: &[Verb]| {
        let points = run.iter().flat_map(|v| match v {
            Verb::Move(p) | Verb::Line(p) => vec![*p],
            Verb::Quad(a, b) => vec![*a, *b],
            Verb::Cubic(a, b, c) => vec![*a, *b, *c],
            Verb::Close => Vec::new(),
        });
        let [x0, y0, x1, y1] = points.fold(
            [
                f64::INFINITY,
                f64::INFINITY,
                f64::NEG_INFINITY,
                f64::NEG_INFINITY,
            ],
            |b, p| {
                [
                    b[0].min(p[0]),
                    b[1].min(p[1]),
                    b[2].max(p[0]),
                    b[3].max(p[1]),
                ]
            },
        );
        [
            x0 - grows,
            y0 - grows,
            x1 - x0 + 2.0 * grows,
            y1 - y0 + 2.0 * grows,
        ]
    };
    (starts.windows(2))
        .map(|w| (w[0]..w[1], boxed(&verbs[w[0]..w[1]])))
        .collect()
}

pub(super) fn reaches(marks: &[Drawn]) -> Vec<Reach> {
    let reach = |drawn: &Drawn| Reach {
        extent: drawn.extent(),
        parts: parts(drawn),
    };
    marks.iter().map(reach).collect()
}

impl Reach {
    pub fn seen<'a>(&self, drawn: &'a Drawn, meets: impl Fn([f64; 4]) -> bool) -> Cow<'a, Drawn> {
        let Mark::Shape {
            item,
            verbs,
            fill,
            stroke,
        } = &drawn.mark
        else {
            return Cow::Borrowed(drawn);
        };
        let held = self.parts.iter().filter(|(_, b)| meets(*b));
        let kept: Vec<&Range<usize>> = held.map(|(run, _)| run).collect();
        if kept.len() == self.parts.len() {
            return Cow::Borrowed(drawn);
        }
        Cow::Owned(Drawn {
            mark: Mark::Shape {
                item: item.clone(),
                verbs: kept
                    .into_iter()
                    .flat_map(|run| verbs[run.clone()].iter().cloned())
                    .collect(),
                fill: fill.clone(),
                stroke: stroke.clone(),
            },
            clip: drawn.clip,
            scopes: drawn.scopes.clone(),
        })
    }
}

pub(crate) struct Simplified {
    item: String,
    bucket: i32,
    ms: f64,
    by: ThreadId,
}

pub(super) fn simplified(items: &Map<String, Value>, bucket: i32) -> Vec<Simplified> {
    let new =
        |l: &geo::Layer| deep_canvas_geo::layer::drawn(&l.sha, &l.map.projection, bucket).is_none();
    (geo::Layer::all(items).into_iter())
        .filter(new)
        .filter_map(|layer| {
            let started = Instant::now();
            layer.sheet(bucket).ok()?;
            Some(Simplified {
                ms: started.elapsed().as_secs_f64() * 1e3,
                item: layer.id,
                bucket,
                by: thread::current().id(),
            })
        })
        .collect()
}

#[derive(Default)]
pub(crate) struct Ready {
    pub simplified: Vec<Simplified>,
    pub clustered: Vec<Simplified>,
}

fn timed(item: &str, bucket: i32, work: impl FnOnce() -> bool) -> Option<Simplified> {
    let started = Instant::now();
    work().then(|| Simplified {
        ms: started.elapsed().as_secs_f64() * 1e3,
        item: item.to_string(),
        bucket,
        by: thread::current().id(),
    })
}

fn clustered(sets: &[Grouped], zoom: f64) -> Vec<Simplified> {
    let view = View::from(zoom);
    let ready = |set: &Grouped| {
        timed(&set.id, set.bucket(&view), || {
            set.held.cluster(&set.seen(&view))
        })
    };
    sets.iter().filter_map(ready).collect()
}

pub(super) fn clustered_first(items: &Map<String, Value>) -> Vec<Simplified> {
    let view = View::from(1.0);
    (items.iter())
        .filter(|(_, item)| grouped::is_grouped(item))
        .filter_map(|(id, item)| grouped::told((id, item, items), None).ok()?)
        .filter_map(|held| timed(&held.id, held.bucket(&view), || held.cluster(&view)))
        .collect()
}

pub(super) struct Laying {
    pub doc: Arc<Map<String, Value>>,
    pub items: Map<String, Value>,
    pub palette: Palette,
    pub ty: Type,
    pub on_ground: bool,
    pub camera: Option<drawn::View>,
    pub t: i64,
    pub version: u64,
}

pub(super) struct Order {
    pub bucket: i32,
    pub level: f64,
    pub sets: Vec<Grouped>,
    pub laying: Option<Laying>,
}

pub(super) struct Laid {
    pub version: u64,
    pub items: Map<String, Value>,
    pub marks: Marks,
    pub reaches: Vec<Reach>,
}

pub(super) enum Arrived {
    Clustered,
    Laid(Laid),
    Refused,
}

fn view_of(bucket: i32, level: f64) -> View {
    View {
        level: Some(level),
        ..View::from(deep_canvas::ops::powi(2.0, bucket))
    }
}

impl Order {
    fn laid(self) -> (Arrived, Ready) {
        let mut ready = Ready {
            clustered: clustered(&self.sets, self.level),
            ..Ready::default()
        };
        let Some(own) = self.laying else {
            return (Arrived::Clustered, ready);
        };
        ready.simplified = simplified(&own.items, self.bucket);
        let look = (&own.palette, &own.ty);
        let view = view_of(self.bucket, self.level);
        let under = (own.on_ground, own.camera.as_ref());
        let marks = laid_out(&own.doc, &own.items, look, under, (own.t, view));
        let laid = marks.map_or(Arrived::Refused, |marks| {
            Arrived::Laid(Laid {
                version: own.version,
                reaches: reaches(&marks.drawn),
                items: own.items,
                marks,
            })
        });
        (laid, ready)
    }
}

type Coming = (i32, f64, Receiver<(Arrived, Ready)>);

pub(super) struct Maps {
    pub mapped: bool,
    pub bucket: i32,
    pub level: f64,
    coming: Option<Coming>,
    ready: Ready,
}

impl Maps {
    pub fn of(items: &Map<String, Value>) -> Option<Maps> {
        let mapped = items
            .values()
            .any(|item| geo::map_of(item, items).is_some());
        let held = mapped || items.values().any(grouped::is_grouped);
        held.then(|| Maps {
            mapped,
            bucket: 0,
            level: 1.0,
            coming: None,
            ready: Ready::default(),
        })
    }

    pub fn view(&self) -> View {
        view_of(self.bucket, self.level)
    }

    pub fn simplify(&mut self, items: &Map<String, Value>) {
        self.ready.simplified.extend(simplified(items, self.bucket));
    }

    pub fn cluster(&mut self, sets: &[Grouped], zoom: f64) {
        self.ready.clustered.extend(clustered(sets, zoom));
    }

    pub fn told(&mut self, ready: Ready) {
        self.ready.simplified.extend(ready.simplified);
        self.ready.clustered.extend(ready.clustered);
    }

    pub fn waits(&self) -> bool {
        self.coming.is_some()
    }

    pub fn ask(&mut self, order: Order) {
        let (send, coming) = channel();
        self.coming = Some((order.bucket, order.level, coming));
        thread::spawn(move || drop(send.send(order.laid())));
    }

    pub fn arrived(&mut self) -> Option<Arrived> {
        let (bucket, level, coming) = self.coming.as_ref()?;
        let (laid, ready) = match coming.try_recv() {
            Ok(done) => done,
            Err(TryRecvError::Empty) => return None,
            Err(TryRecvError::Disconnected) => (Arrived::Refused, Ready::default()),
        };
        (self.bucket, self.level) = (*bucket, *level);
        self.coming = None;
        self.told(ready);
        Some(laid)
    }

    pub fn report(&self, ui: ThreadId) -> Value {
        rows(&self.ready.simplified, ui)
    }

    pub fn clustered(&self, ui: ThreadId) -> Value {
        rows(&self.ready.clustered, ui)
    }
}

fn rows(held: &[Simplified], ui: ThreadId) -> Value {
    let mut told = BTreeSet::new();
    (held.iter())
        .filter(|s| told.insert((s.item.as_str(), s.bucket)))
        .map(|s| json!({"item": s.item, "bucket": s.bucket, "ms": s.ms, "ui_thread": s.by == ui}))
        .collect()
}
