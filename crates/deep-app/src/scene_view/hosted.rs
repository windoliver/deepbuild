use std::collections::btree_map::{BTreeMap, Entry};
use std::path::PathBuf;
use std::sync::Arc;

use deep_canvas::camera::Offsets;
use deep_canvas_motion::arrange::{is_arrangement, solve_doc, Arranged};
use deep_canvas_scene3d::scene::{Assets, Labels};
use deep_canvas_scene3d::views::{self, Placed};
use deep_gpu::device::Gpu;
use deep_gpu::view::Ui;
use deep_shell::ui::{point, px, size, Bounds, Pixels};
use serde_json::{json, Value};

use super::painter::{Overlay, Painter};
use super::{evaluated, lit, load, lock, maps, open, Held, Look, Opened, Reason};

pub(super) fn arranged(mut doc: Value) -> Result<Value, Reason> {
    let items = doc["items"].as_object().into_iter().flatten();
    let sets: Vec<String> = (items.filter(|(_, item)| is_arrangement(item)))
        .map(|(id, _)| id.clone())
        .collect();
    let mut all = Arranged::default();
    for id in &sets {
        let solved =
            solve_doc(&doc, id, None).map_err(|(code, path, _)| format!("{code}: {path}"))?;
        all.0.extend(solved.0);
    }
    all.apply(&mut doc);
    Ok(doc)
}

pub(super) fn placed(held: &Held, size: [u32; 2]) -> Result<Vec<Placed>, Reason> {
    let look = held.drawn_in(&held.look, super::OVERLAYS_IN_CLEAN);
    let placed = views::placed(&held.doc, size, Some(&look.look));
    placed.map_err(|r| format!("{}: {}", r.code, r.path).into())
}

fn viewed(held: (&Value, Option<&Look>), p: &Placed, read: Assets<'_>) -> Result<Held, Reason> {
    let mut sub = views::document(held.0, p);
    sub["size"] = json!([p.rect[2], p.rect[3]]);
    load(sub, held.1, read)
}

fn drawn_px(p: &Placed) -> [u16; 2] {
    [p.rect[2], p.rect[3]].map(|side| u16::try_from(side).unwrap_or(u16::MAX))
}

pub(super) fn refused(
    held: &Held,
    size: [u32; 2],
    page: &Labels,
    read: Assets<'_>,
) -> Option<Reason> {
    let drawn = |p: &Placed| {
        let sub = viewed((&held.doc, held.session.as_ref()), p, read)?;
        let mut stored = maps::Stored(read);
        let none = Offsets::default();
        evaluated(
            &sub,
            0,
            drawn_px(p),
            &none,
            &mut page.twin(),
            read,
            &mut stored,
        )
        .map(|_| ())
    };
    let placed = placed(held, size).and_then(|p| p.iter().try_for_each(drawn));
    placed.err()
}

#[derive(Clone)]
pub(super) struct Laid {
    pub(super) ui: Ui,
    pub(super) rect: [u32; 4],
    pub(super) items: Option<Overlay>,
}

struct Sub {
    opened: Opened,
    held: Option<([u32; 4], Held)>,
    labels: Labels,
    painter: Painter,
    maps: maps::Worker,
}

pub(super) struct Views {
    gpu: Option<Arc<Gpu>>,
    evidence: PathBuf,
    doc: Value,
    session: Option<Look>,
    open: BTreeMap<String, Sub>,
}

impl Views {
    pub(super) fn new(gpu: Option<Arc<Gpu>>, evidence: PathBuf) -> Views {
        let open = Default::default();
        Views {
            gpu,
            evidence,
            doc: Value::Null,
            session: None,
            open,
        }
    }

    pub(super) fn free_targets(&mut self) {
        for sub in self.open.values_mut() {
            super::free_targets(&sub.opened.1, &mut sub.opened.0);
        }
    }

    pub(super) fn hold(&mut self, held: &Held) {
        self.doc = held.doc.clone();
        let fresh = self.session != held.session;
        self.session = held.session.clone();
        for sub in self.open.values_mut() {
            sub.held = None;
            if fresh {
                sub.painter = Painter::default();
            }
        }
    }

    pub(super) fn draw(
        &mut self,
        placed: &[Placed],
        t: i64,
        frame: u64,
        page: &Labels,
        read: Assets<'_>,
    ) -> Result<Vec<Laid>, Reason> {
        let gone = self
            .open
            .keys()
            .filter(|id| placed.iter().all(|p| p.id != **id));
        let gone: Vec<String> = gone.cloned().collect();
        for sub in gone.iter().filter_map(|id| self.open.remove(id)) {
            crate::gpu_view::unwatch(&sub.opened.0.ui());
        }
        let mut laid = Vec::new();
        for p in placed {
            let sub = match self.open.entry(p.id.clone()) {
                Entry::Occupied(sub) => sub.into_mut(),
                Entry::Vacant(free) => {
                    let opened = open(self.gpu.clone())?;
                    crate::gpu_view::watch(&opened.0.ui());
                    free.insert(Sub {
                        opened,
                        held: None,
                        labels: page.twin(),
                        painter: Painter::default(),
                        maps: maps::Worker::new(self.evidence.clone()),
                    })
                }
            };
            if sub.held.as_ref().is_none_or(|(rect, _)| *rect != p.rect) {
                sub.held = Some((p.rect, viewed((&self.doc, self.session.as_ref()), p, read)?));
                sub.labels = page.twin();
            }
            let Some((_, held)) = sub.held.as_ref() else {
                continue;
            };
            let none = Offsets::default();
            let (labels, maps) = (&mut sub.labels, &mut sub.maps);
            let (mut staged, over, _, state) =
                evaluated(held, t, drawn_px(p), &none, labels, read, maps)?;
            let size = [p.rect[2], p.rect[3]];
            let items = (sub.painter).paint(
                held,
                &mut staged.scene,
                &state,
                (t, size),
                &[],
                &self.evidence,
            )?;
            lit(held, t, &mut staged.scene, read)?;
            let (view, shared, fx, drawn) = &mut sub.opened;
            view.resize(size);
            lock(fx).stage(&staged);
            *lock(drawn) = over;
            if let Some(renderer) = lock(shared).renderer.as_mut() {
                renderer.core.want = staged.want;
            }
            lock(shared).next = Some((Arc::new(staged.scene), staged.look));
            if let Some(d) = view.render(frame)? {
                view.wait_done(d.slot);
            }
            laid.push(Laid {
                ui: view.ui(),
                rect: p.rect,
                items,
            });
        }
        Ok(laid)
    }

    pub(super) fn close(&self) {
        self.open
            .values()
            .for_each(|sub| crate::gpu_view::unwatch(&sub.opened.0.ui()));
    }
}

pub(super) fn bounds(fitted: Bounds<Pixels>, rect: [u32; 4], scale: f32) -> Bounds<Pixels> {
    let at = |v: u32| px(v as f32 / scale);
    let origin = fitted.origin + point(at(rect[0]), at(rect[1]));
    Bounds {
        origin,
        size: size(at(rect[2]), at(rect[3])),
    }
}
