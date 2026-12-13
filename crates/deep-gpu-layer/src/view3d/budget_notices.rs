use std::collections::BTreeSet;

use deep_scene3d_render::fill::Over;
use deep_scene3d_render::Counts;

use crate::view3d_reply::{Notice, Row};

#[derive(Default)]
pub(super) struct BudgetNotices {
    left_out: Vec<String>,
    dropped: Vec<String>,
    clusters_over: Vec<Over>,
}

impl BudgetNotices {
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
    }
}
