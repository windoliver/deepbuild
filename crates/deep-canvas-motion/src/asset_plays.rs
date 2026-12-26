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
    pub mix: bool,
    pub phase: Option<f64>,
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
                let mut land = |local: i64, start: i64, phase: Option<f64>| {
                    out.push(AssetPlay {
                        placement: placement.id.clone(),
                        clip: clip.id.clone(),
                        animation: animation.clone(),
                        sha: clip.sha.clone(),
                        item: b.item.clone(),
                        local,
                        weight: self.weight(p, start, timeline),
                        add: placement.blending.blend == Blend::Add,
                        mix: placement.blending.blend == Blend::Mix,
                        phase,
                    })
                };
                if let Some(path) = &placement.phase {
                    let phase = crate::blend2::read(&motion.arrays, path, timeline);
                    let local = match phase.is_finite() {
                        true => (phase.rem_euclid(1.0) * clip.span as f64).round() as i64,
                        false => 0,
                    };
                    land(local, 0, Some(phase));
                    continue;
                }
                let mut overlaps = false;
                for start in placement.overlapping(motion, timeline, b.delay) {
                    land(
                        placement.local_in_run(motion, timeline, start).local,
                        start,
                        None,
                    );
                    overlaps = true;
                }
                if overlaps {
                    continue;
                }
                if let Some(l) = placement.local_after(motion, timeline, b.delay) {
                    let start = placement
                        .run_start(timeline, b.delay)
                        .unwrap_or(placement.start + b.delay);
                    land(l.local, start, None);
                }
            }
        }
        out
    }
}
