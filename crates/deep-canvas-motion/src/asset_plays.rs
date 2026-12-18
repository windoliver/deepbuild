use crate::doc::Blend;
use crate::program::Program;

#[derive(Clone, Debug, PartialEq)]
pub struct AssetPlay {
    pub placement: String,
    pub clip: String,
    pub animation: String,
    pub sha: Option<String>,
    pub item: String,
    pub local: i64,
    pub weight: f64,
    pub add: bool,
}

impl Program {
    pub fn asset_plays(&self, t: i64) -> Vec<AssetPlay> {
        let motion = &self.motion;
        let (doc_t, _) = self.position(t);
        let timeline = self.timeline(doc_t);
        let mut out = Vec::new();
        for (p, placement) in motion.placements.iter().enumerate() {
            let Some((clip, (_, animation))) = motion
                .clip(&placement.clip)
                .and_then(|c| Some((c, c.asset.as_ref()?)))
            else {
                continue;
            };
            for b in &placement.bindings {
                let mut land = |local: i64, start: i64| {
                    out.push(AssetPlay {
                        placement: placement.id.clone(),
                        clip: clip.id.clone(),
                        animation: animation.clone(),
                        sha: clip.sha.clone(),
                        item: b.item.clone(),
                        local,
                        weight: self.weight(p, start, timeline),
                        add: placement.blending.blend == Blend::Add,
                    })
                };
                let mut overlaps = false;
                for start in placement.overlapping(motion, timeline, b.delay) {
                    land(placement.local_in_run(motion, timeline, start).local, start);
                    overlaps = true;
                }
                if overlaps {
                    continue;
                }
                if let Some(l) = placement.local_after(motion, timeline, b.delay) {
                    let start = placement
                        .run_start(timeline, b.delay)
                        .unwrap_or(placement.start + b.delay);
                    land(l.local, start);
                }
            }
        }
        out
    }
}
