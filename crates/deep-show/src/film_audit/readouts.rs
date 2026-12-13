use super::*;

#[derive(Clone, Debug)]
pub(crate) struct TextAt {
    pub(crate) item: String,
    pub(crate) text: String,
    pub(crate) boxes: Vec<[f64; 4]>,
    pub(crate) opacity: Vec<f64>,
    pub(crate) color: [u8; 3],
    pub(crate) ground: [u8; 3],
    pub(crate) size: f64,
}

impl Hub<'_> {
    pub(super) fn readouts_at(&self, doc: &Value, t: i64) -> Vec<TextAt> {
        let planted = self.scenario.module_planted.as_deref();
        let sealed = &self.startup.sealed;
        let unplaced = &mut deep_canvas_scene3d::scene::Labels::unplaced();
        let Ok(scene) =
            crate::scene3d::scene_with(doc, t, &self.look.light, sealed, planted, unplaced, None)
        else {
            return Vec::new();
        };
        let mut by_item: BTreeMap<String, TextAt> = BTreeMap::new();
        for l in &scene.readouts {
            let Some(c) = scene.camera.project(l.pos) else {
                continue;
            };
            let [w, h] = l.quad;
            let at = by_item.entry(l.id.clone()).or_insert_with(|| TextAt {
                item: l.id.clone(),
                text: String::new(),
                boxes: Vec::new(),
                opacity: Vec::new(),
                color: l.color,
                ground: scene.ground,
                size: l.em,
            });
            if !at.text.is_empty() {
                at.text.push(' ');
            }
            at.text.push_str(&l.text);
            let px = |v: f64| (v * 1e6).round() / 1e6;
            at.boxes.push(
                [
                    c[0] - w / 2.0,
                    c[1] - h / 2.0,
                    c[0] + w / 2.0,
                    c[1] + h / 2.0,
                ]
                .map(px),
            );
            at.opacity.push(1.0);
            at.size = at.size.min(l.em);
        }
        by_item.into_values().collect()
    }
}
