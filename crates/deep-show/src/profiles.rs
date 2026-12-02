use std::collections::BTreeMap;

use deep_canvas_media::captions::{self, Limits};
use deep_canvas_media::delivery::{self, Targets};
use deep_canvas_media::profiles::{
    caption_limits, loudness_targets, CAPTION, LOUDNESS, MIX_LOUDNESS,
};
use serde_json::Value;

use crate::hub::Hub;

impl Hub<'_> {
    pub(crate) fn loudness_row(&self, doc: &Value, name: &str) -> Option<(String, Targets)> {
        if let Some(shipped) = delivery::profile(name) {
            return Some((shipped.name.to_string(), shipped.targets()));
        }
        let row = self.entry_for(doc, LOUDNESS, name)?;
        Some((row.name, loudness_targets(&row.value).ok()?))
    }

    pub(crate) fn mix_runs(
        &mut self,
        c: &crate::hub::Claim,
    ) -> BTreeMap<String, Result<Value, Value>> {
        let mut out = BTreeMap::new();
        if !c
            .requirements
            .iter()
            .any(|r| r.check["kind"] == MIX_LOUDNESS)
        {
            return out;
        }
        for doc in &c.deliverables {
            if let Some(revision) = self.query_revision(doc, None) {
                out.insert(doc.clone(), self.mix_readings(&revision.drawn));
            }
        }
        out
    }

    pub(crate) fn caption_row(&self, doc: &Value, name: &str) -> Option<(String, Limits)> {
        if let Some(shipped) = captions::profile(name) {
            return Some((shipped.name.to_string(), shipped.limits));
        }
        let row = self.entry_for(doc, CAPTION, name)?;
        Some((row.name, caption_limits(&row.value).ok()?))
    }
}
