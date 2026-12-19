use std::collections::BTreeSet;

use deep_scene3d_render::fill::Over;
use deep_scene3d_render::Counts;

use crate::view3d_reply::{Notice, Row};
use crate::Planted;

pub(crate) const FALLBACK_EVERY_FRAME: [&str; 2] = [
    "fallback_reported_every_frame",
    "lobe_fallback_reported_every_frame",
];

#[derive(Default)]
pub(super) struct BudgetNotices {
    left_out: Vec<String>,
    dropped: Vec<String>,
    clusters_over: Vec<Over>,
    fallbacks: Vec<(String, &'static str)>,
    every_frame: bool,
}

impl BudgetNotices {
    pub(super) fn of(planted: Option<Planted>) -> BudgetNotices {
        BudgetNotices {
            every_frame: (FALLBACK_EVERY_FRAME.iter()).any(|n| planted == Some(Planted::Named(n))),
            ..Default::default()
        }
    }

    pub(super) fn report_changes(&mut self, row: &mut Row, c: &Counts) {
        if c.lights_left_out != self.left_out || c.shadows_dropped != self.dropped {
            self.left_out.clone_from(&c.lights_left_out);
            self.dropped.clone_from(&c.shadows_dropped);
            row.notice(Notice::LightsOverBudget(
                self.left_out.clone(),
                self.dropped.clone(),
            ));
        }
        if c.clusters_over != self.clusters_over {
            self.clusters_over.clone_from(&c.clusters_over);
            let dropped: BTreeSet<&String> =
                self.clusters_over.iter().flat_map(|o| &o.dropped).collect();
            if !self.clusters_over.is_empty() {
                let clusters: Vec<[u32; 3]> =
                    self.clusters_over.iter().map(|o| o.cluster).collect();
                let dropped = dropped.into_iter().cloned().collect();
                row.notice(Notice::ClusterOverBudget(clusters, dropped));
            }
        }
        for f in &c.fallbacks {
            if self.every_frame || !self.fallbacks.contains(f) {
                for joined in ['.', '_'] {
                    row.notice(Notice::Fallback(
                        f.0.clone(),
                        format!("{}{joined}fallback", f.1),
                    ));
                }
            }
        }
        self.fallbacks.clone_from(&c.fallbacks);
    }
}
