use super::*;
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::{Program, State};

pub(super) struct Held {
    until: Option<i64>,
    program: Program,
    previous: State,
    current: State,
    texts: Option<Vec<TextAt>>,
}

impl Held {
    fn start(doc: &Value, t: i64) -> Option<Self> {
        let mut held = Self::new(&crate::played::at(doc, t))?;
        held.until = doc["track"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|e| e["t"].as_i64())
            .filter(|&u| u > t)
            .min();
        Some(held)
    }

    fn new(doc: &Value) -> Option<Self> {
        let items = doc.get("items")?.as_object()?;
        let camera = &items.get(doc.get("camera")?.as_str()?)?["params"];
        if doc.get("card").is_some()
            || !camera["position"].is_array()
            || !camera["target"].is_array()
            || items.values().any(|item| {
                item.get("modifiers").is_some()
                    || item.get("skin").is_some()
                    || deep_canvas_scene3d::vars::reads(item)
                    || item.pointer("/params/reveal").is_some()
                    || !matches!(
                        item["kind"].as_str(),
                        Some(
                            "camera@1"
                                | "group@1"
                                | "overlay.text@1"
                                | "spread@1"
                                | "inset@1"
                                | "light.sun@1"
                                | "sky@1"
                                | "material@1"
                                | "gpu.material@1"
                                | "cutaway@1"
                                | "puff@1"
                                | "mark.box@1"
                                | "mark.cylinder@1"
                                | "mark.sphere@1"
                                | "slab@1"
                                | "lathe@1"
                                | "ball@1"
                                | "coil@1"
                                | "tube@1"
                        )
                    )
            })
        {
            return None;
        }
        let program = Program::compile(doc.as_object()?).ok()?;
        Some(Self {
            until: None,
            previous: program.state(),
            current: program.state(),
            program,
            texts: None,
        })
    }

    fn frame(&mut self, t: i64) -> Option<FrameAt> {
        Some(FrameAt {
            texts: self.at(t)?.to_vec(),
            ..Default::default()
        })
    }

    fn at(&mut self, t: i64) -> Option<&[TextAt]> {
        self.program.reset(&mut self.current);
        self.program
            .evaluate_local(t, Validity::Full, &mut self.current);
        if self
            .program
            .agrees_but(&self.previous, &self.current, &[], &[])
        {
            return self.texts.as_deref();
        }
        std::mem::swap(&mut self.current, &mut self.previous);
        self.texts = None;
        None
    }
}

pub(super) fn begin(doc: Option<&Value>, t: i64, enabled: bool) -> Option<Held> {
    Held::start(doc.filter(|_| enabled)?, t)
}

pub(super) fn repeated(held: &mut Option<Held>, doc: Option<&Value>, t: i64) -> Option<FrameAt> {
    if held.as_ref()?.until.is_some_and(|u| t >= u) {
        *held = Held::start(doc?, t);
    }
    held.as_mut()?.frame(t)
}

pub(super) fn append(held: &mut Option<Held>, at: &mut FrameAt, texts: Vec<TextAt>) {
    if !at.texts.is_empty() || !at.extents.is_empty() {
        *held = None;
    }
    if let Some(h) = held {
        h.texts = Some(texts.clone());
    }
    at.texts.extend(texts);
}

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

#[test]
fn a_readout_visible_for_one_frame_breaks_a_hold_even_between_matching_frames() {
    let mut doc = json!({
        "format":1,"profile":"scene","size":[256,144],"camera":"cam",
        "transport":{"span":"1s","frame_rate":[60,1]},
        "items":{
            "cam":{"id":"cam","kind":"camera@1","params":{"position":[0,0,2],"target":[0,0,0],"projection":"perspective","fov":40}},
            "label":{"id":"label","kind":"overlay.text@1","params":{"show":false,"template":"First"}}
        },
        "channels":{"visible":{"type":"bool","target":"items/label/params/show","keys":{
            "a":{"t":"0s","value":false,"interp":"hold"},
            "b":{"t":"0.5s","value":true,"interp":"hold"},
            "c":{"t":"0.51s","value":false,"interp":"hold"}}}}
    });
    let mut held = Held::new(&doc).unwrap();
    let mut changed = Vec::new();
    for k in 0..60 {
        if held.at(k * 11_760_000).is_none() {
            changed.push(k);
            held.texts = Some(Vec::new());
        }
    }
    assert_eq!(changed, [0, 30, 31]);
    doc["items"]["other"] =
        json!({"id":"other","kind":"text@1","params":{"text":"unrelated animation"}});
    assert!(Held::new(&doc).is_none());
}
