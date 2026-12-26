use std::borrow::Cow;
use std::collections::BTreeSet;
use std::ops::Range;
use std::sync::mpsc::{channel, Receiver, TryRecvError};
use std::sync::Arc;
use std::thread::{self, ThreadId};
use std::time::Instant;

use deep_canvas_marks::data::geo;
use deep_canvas_marks::drawn::View;
use deep_canvas_marks::path::Verb;
use deep_canvas_marks::scene::{Drawn, Fill, Mark, Palette, Type};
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

pub(super) struct Order {
    pub doc: Arc<Map<String, Value>>,
    pub items: Map<String, Value>,
    pub palette: Palette,
    pub ty: Type,
    pub on_ground: bool,
    pub view: Option<View>,
    pub t: i64,
    pub version: u64,
}

pub(super) struct Laid {
    pub version: u64,
    pub items: Map<String, Value>,
    pub marks: Marks,
    pub reaches: Vec<Reach>,
}

impl Order {
    fn laid(self, bucket: i32) -> (Option<Laid>, Vec<Simplified>) {
        let simplified = simplified(&self.items, bucket);
        let look = (&self.palette, &self.ty);
        let marks = laid_out(
            &self.doc,
            &self.items,
            look,
            (self.on_ground, self.view.as_ref()),
            (self.t, bucket),
        );
        let laid = marks.ok().map(|marks| Laid {
            version: self.version,
            reaches: reaches(&marks.0),
            items: self.items,
            marks,
        });
        (laid, simplified)
    }
}

type Coming = Receiver<(Option<Laid>, Vec<Simplified>)>;

pub(super) struct Maps {
    pub bucket: i32,
    coming: Option<(i32, Coming)>,
    simplified: Vec<Simplified>,
}

impl Maps {
    pub fn of(items: &Map<String, Value>) -> Option<Maps> {
        let mapped = items
            .values()
            .any(|item| geo::map_of(item, items).is_some());
        mapped.then(|| Maps {
            bucket: 0,
            coming: None,
            simplified: Vec::new(),
        })
    }

    pub fn simplify(&mut self, items: &Map<String, Value>) {
        self.simplified.extend(simplified(items, self.bucket));
    }

    pub fn told(&mut self, rows: Vec<Simplified>) {
        self.simplified.extend(rows);
    }

    pub fn waits(&self) -> bool {
        self.coming.is_some()
    }

    pub fn ask(&mut self, bucket: i32, order: Order) {
        let (send, coming) = channel();
        self.coming = Some((bucket, coming));
        thread::spawn(move || drop(send.send(order.laid(bucket))));
    }

    pub fn arrived(&mut self) -> Option<Option<Laid>> {
        let (bucket, coming) = self.coming.as_ref()?;
        let laid = match coming.try_recv() {
            Ok((laid, simplified)) => {
                self.simplified.extend(simplified);
                laid
            }
            Err(TryRecvError::Empty) => return None,
            Err(TryRecvError::Disconnected) => None,
        };
        self.bucket = *bucket;
        self.coming = None;
        Some(laid)
    }

    pub fn report(&self, ui: ThreadId) -> Value {
        let mut told = BTreeSet::new();
        (self.simplified.iter())
            .filter(|s| told.insert((s.item.as_str(), s.bucket)))
            .map(|s| json!({"item": s.item, "bucket": s.bucket, "ms": s.ms, "ui_thread": s.by == ui}))
            .collect()
    }
}
