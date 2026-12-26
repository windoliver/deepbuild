use std::sync::Arc;

use deep_canvas::ops::hypot;
use serde_json::{json, Map, Value};

use crate::inset::Picture;
use crate::light::Texels;
use crate::look::Look3;
use crate::pointer;
use crate::scene::{Affine3, Scene, Solid};

pub const MEMBER: &str = "lens";
pub const CALL: &str = "text_at";
const ZOOM: f64 = 2.0;
const RADIUS: f64 = 72.0;
const GAP: f64 = 16.0;
const PAD: f64 = 12.0;
const MEASURE_EM: f64 = 44.0;
const WINDOW_PROUD: f64 = 1e-4;
const SAFE: f64 = 24.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Text {
    pub item: String,
    pub inset: String,
    pub lensed: bool,
    pub zoom: f64,
    pub radius: f64,
    pub card_size: Option<f64>,
    pub size: f64,
    entry: Value,
    origin: [f64; 2],
    metres: [f64; 2],
    texels: [f64; 2],
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Viewer {
    pub pointer: Option<[f64; 2]>,
    pub focus: Option<(String, usize)>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Open {
    pub item: String,
    pub block: usize,
    pub at: [f64; 2],
    pub radius: f64,
    pub zoom: f64,
    pub text: String,
    pub size: f64,
    pub card: [f64; 4],
}

#[derive(Clone, Debug, PartialEq)]
pub struct Lens {
    pub at: [f64; 2],
    pub radius: f64,
    pub zoom: f64,
    pub card: [f64; 4],
    pub key: String,
    pub texels: Option<Arc<Texels>>,
}

fn num(v: Option<&Value>) -> Option<f64> {
    v.and_then(Value::as_f64).filter(|x| x.is_finite())
}

pub fn block_id(item: &str, block: usize) -> String {
    format!("{item}#line:{block}")
}

pub fn block_of(id: &str) -> Option<(&str, usize)> {
    let (item, n) = id.split_once("#line:")?;
    Some((item, n.parse().ok().filter(|n| *n > 0)?))
}

pub fn texts(doc: &Value) -> Vec<Text> {
    let items = doc.get("items").and_then(Value::as_object);
    let mut out = Vec::new();
    for (inset, item) in items.into_iter().flatten() {
        let params = item
            .get("params")
            .filter(|_| item["kind"] == crate::inset::KIND);
        let content = params
            .and_then(|p| p.get("content"))
            .and_then(Value::as_object);
        let size = params.and_then(|p| p.get("size")).and_then(Value::as_array);
        let metres = size.and_then(|s| Some([num(s.first())?, num(s.get(1))?]));
        let (Some(content), Some(metres), Some(params)) = (content, metres, params) else {
            continue;
        };
        if params.get("face").is_none() || metres[0] <= 0.0 || metres[1] <= 0.0 {
            continue;
        }
        let ppu = num(params.get("px_per_unit")).filter(|v| *v > 0.0);
        let ppu = ppu.unwrap_or(1024.0 / metres[0].max(metres[1]));
        let texels = metres.map(|m| (m * ppu).round().clamp(1.0, 8192.0));
        for (id, entry) in content.iter().filter(|(_, e)| e["kind"] == "text@1") {
            let p = &entry["params"];
            let mut entry = entry.clone();
            entry["id"] = json!(id);
            out.push(Text {
                item: id.clone(),
                inset: inset.clone(),
                lensed: p["reading"] == "lens",
                zoom: num(p.pointer("/lens/zoom"))
                    .filter(|z| *z >= 1.0)
                    .unwrap_or(ZOOM),
                radius: num(p.pointer("/lens/radius"))
                    .filter(|r| *r > 0.0)
                    .unwrap_or(RADIUS),
                card_size: num(p.pointer("/lens/card_size")).filter(|s| *s > 0.0),
                size: num(p.get("size")).unwrap_or(13.0),
                origin: [0, 1].map(|k| num(entry.pointer(&format!("/at/pos/{k}"))).unwrap_or(0.0)),
                entry,
                metres,
                texels,
            });
        }
    }
    out
}

impl Text {
    pub fn blocks(&self) -> Vec<&str> {
        let text = self.entry.pointer("/params/text").and_then(Value::as_str);
        text.map_or_else(Vec::new, |t| t.split('\n').collect())
    }

    pub fn ids(&self) -> Vec<String> {
        (1..=self.blocks().len())
            .map(|n| block_id(&self.item, n))
            .collect()
    }

    fn rows(&self) -> Vec<Vec<[f64; 4]>> {
        deep_canvas_marks::lines::line_boxes(&self.item, &self.entry).unwrap_or_default()
    }

    fn window<'a>(&self, scene: &'a Scene) -> Option<&'a Solid> {
        let solids = scene.layers.iter().flat_map(|l| &l.solids);
        solids.into_iter().find(|s| s.id == self.inset)
    }

    fn texel_under(&self, scene: &Scene, px: [f64; 2]) -> Option<[f64; 2]> {
        let ray = pointer::ray(&scene.camera, px);
        let uv = pointer::surface(scene, &self.inset, &ray, None)?.uv?;
        Some([uv[0] * self.texels[0], uv[1] * self.texels[1]])
    }

    fn frame_of(&self, scene: &Scene, texel: [f64; 2]) -> Option<[f64; 2]> {
        let model: &Affine3 = &self.window(scene)?.model;
        let local = [
            (texel[0] / self.texels[0] - 0.5) * self.metres[0],
            (0.5 - texel[1] / self.texels[1]) * self.metres[1],
            WINDOW_PROUD,
        ];
        let world = [0, 1, 2].map(|r| {
            model[r][0] * local[0] + model[r][1] * local[1] + model[r][2] * local[2] + model[r][3]
        });
        scene.camera.project(world).map(|p| [p[0], p[1]])
    }

    pub fn block_under(&self, scene: &Scene, px: [f64; 2]) -> Option<usize> {
        let texel = self.texel_under(scene, px)?;
        let [x, y] = [texel[0] - self.origin[0], texel[1] - self.origin[1]];
        let holds = |r: &[f64; 4]| y >= r[1] && y < r[1] + r[3] && x >= r[0] && x <= r[0] + r[2];
        let rows = self.rows();
        rows.iter()
            .position(|line| line.iter().any(holds))
            .map(|k| k + 1)
    }

    pub fn block_centre(&self, scene: &Scene, block: usize) -> Option<[f64; 2]> {
        let rows = self.rows();
        let line = rows.get(block.checked_sub(1)?).filter(|l| !l.is_empty())?;
        let left = line.iter().map(|r| r[0]).fold(f64::MAX, f64::min);
        let right = line.iter().map(|r| r[0] + r[2]).fold(f64::MIN, f64::max);
        let (top, bottom) = (
            line[0][1],
            line[line.len() - 1][1] + line[line.len() - 1][3],
        );
        let centre = [
            self.origin[0] + (left + right) / 2.0,
            self.origin[1] + (top + bottom) / 2.0,
        ];
        self.frame_of(scene, centre)
    }

    pub fn size_on_frame(&self, scene: &Scene) -> Option<f64> {
        let rows = self.rows();
        let all = rows.iter().flatten();
        let (top, bottom) = all.fold((f64::MAX, f64::MIN), |(t, b), r| {
            (t.min(r[1]), b.max(r[1] + r[3]))
        });
        let middle = [
            self.origin[0] + rows.iter().flatten().map(|r| r[0] + r[2] / 2.0).next()?,
            self.origin[1] + (top + bottom) / 2.0,
        ];
        let a = self.frame_of(scene, middle)?;
        let b = self.frame_of(scene, [middle[0], middle[1] + 1.0])?;
        Some(self.size * hypot(b[0] - a[0], b[1] - a[1]))
    }
}

fn card_item(text: &str, size: f64, width: Option<f64>) -> Value {
    let mut params =
        json!({"text": text, "font": "body", "size": size, "paint": {"fill": {"role": "ink"}}});
    if let Some(w) = width {
        params["box"] = json!({"w": w});
    }
    json!({"id": "text", "kind": "text@1", "name": "Text", "layer": "inset", "order": "a1",
        "at": {"pos": [PAD, PAD, 0]}, "params": params})
}

fn card_extent(text: &str, size: f64, room: f64) -> [f64; 2] {
    let measured = |width: Option<f64>| {
        let b = deep_canvas_marks::lines::text_box("text", &card_item(text, size, width), None);
        b.map_or([size, size * 1.3], |b| [b[2], b[3]])
    };
    let widest = (MEASURE_EM * size).min(room).max(size);
    let one = measured(None);
    if one[0] <= widest {
        [one[0].ceil(), one[1].ceil()]
    } else {
        [widest.ceil(), measured(Some(widest))[1].ceil()]
    }
}

fn scale_of(doc: &Value, scene: &Scene) -> f64 {
    match num(doc.pointer("/size/0")) {
        Some(w) if w > 0.0 => scene.camera.size[0] / w,
        _ => 1.0,
    }
}

pub fn open(doc: &Value, scene: &Scene, viewer: &Viewer, minimum: f64) -> Option<Open> {
    let k = scale_of(doc, scene);
    let lensed: Vec<Text> = texts(doc).into_iter().filter(|t| t.lensed).collect();
    let pointed = viewer.pointer.and_then(|p| {
        let found = |t: &Text| Some((t.clone(), t.block_under(scene, [p[0] * k, p[1] * k])?, p));
        lensed.iter().find_map(found)
    });
    let focused = || {
        let (item, block) = viewer.focus.as_ref()?;
        let text = lensed.iter().find(|t| t.item == *item)?;
        let at = text.block_centre(scene, *block)?;
        Some((text.clone(), *block, [at[0] / k, at[1] / k]))
    };
    let (text, block, at) = pointed.or_else(focused)?;
    let source = (*text.blocks().get(block - 1)?).to_string();
    let frame = [0, 1].map(|i| scene.camera.size[i] / k);
    let safe = num(doc.get("safe")).unwrap_or(SAFE);
    let size = text.card_size.unwrap_or(minimum);
    let reach = text.radius + GAP;
    let room = (frame[0] - 2.0 * safe - 2.0 * PAD).max(size);
    let [w, h] = card_extent(
        &source,
        size,
        room.min(
            (frame[0] - safe - at[0] - reach - 2.0 * PAD).max(at[0] - reach - safe - 2.0 * PAD),
        ),
    );
    let (w, h) = (w + 2.0 * PAD, h + 2.0 * PAD);
    let right = at[0] + reach;
    let x = if right + w <= frame[0] - safe {
        right
    } else {
        (at[0] - reach - w).max(safe)
    };
    let y = (at[1] - h / 2.0).min(frame[1] - safe - h).max(safe);
    Some(Open {
        item: text.item,
        block,
        at,
        radius: text.radius,
        zoom: text.zoom,
        text: source,
        size,
        card: [x.round(), y.round(), w, h],
    })
}

impl Open {
    pub fn id(&self) -> String {
        block_id(&self.item, self.block)
    }

    pub fn row(&self) -> Value {
        json!({"item": self.item, "block": self.id(), "at": self.at, "radius": self.radius, "zoom": self.zoom,
            "card": {"text": self.text, "size": self.size, "box": self.card}})
    }

    pub fn of_row(row: &Value) -> Option<Open> {
        let pair = |v: &Value| Some([num(v.get(0))?, num(v.get(1))?]);
        let (item, block) = block_of(row.get("block")?.as_str()?)?;
        let card = row.get("card")?;
        let b = card.get("box")?;
        Some(Open {
            item: item.to_string(),
            block,
            at: pair(row.get("at")?)?,
            radius: num(row.get("radius"))?,
            zoom: num(row.get("zoom"))?,
            text: card.get("text")?.as_str()?.to_string(),
            size: num(card.get("size"))?,
            card: [
                num(b.get(0))?,
                num(b.get(1))?,
                num(b.get(2))?,
                num(b.get(3))?,
            ],
        })
    }

    fn picture(&self, k: f64, look: &Look3) -> Picture {
        let [_, _, w, h] = self.card;
        let plate = json!({"id": "plate", "kind": "rect@1", "name": "Plate", "layer": "inset", "order": "a0",
            "params": {"box": [0.5, 0.5, w - 1.0, h - 1.0],
                "paint": {"fill": {"role": "ground"}, "stroke": {"role": "ink", "width": 1}}}});
        let text = card_item(&self.text, self.size, Some(w - 2.0 * PAD));
        let items: Map<String, Value> = [("plate", plate), ("text", text)]
            .into_iter()
            .map(|(id, item)| (id.to_string(), item))
            .collect();
        let size = [
            (w * k).round().max(1.0) as u32,
            (h * k).round().max(1.0) as u32,
        ];
        let document = json!({"format": 1, "id": MEMBER, "profile": "figure", "title": MEMBER, "size": [w, h],
            "layers": {"inset": {"writer": "inset", "title": "Inset", "order": "a0"}}, "items": items});
        let mut hash = deep_canvas::schedule::Hasher::new("scene3d.reading");
        hash.text(&document.to_string());
        hash.text(&format!("{size:?}")).key(&look.digest);
        let hex: String = hash.finish().0[..8]
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        Picture {
            id: MEMBER.to_string(),
            key: format!("{MEMBER}:{}:{hex}", self.item),
            size,
            document: Arc::new(document),
        }
    }

    pub fn staged(&self, doc: &Value, look: &Look3, scene: &mut Scene) -> Lens {
        let k = scale_of(doc, scene);
        let picture = self.picture(k, look);
        let key = picture.key.clone();
        scene.pictures.push(picture);
        Lens {
            at: self.at.map(|v| v * k),
            radius: self.radius * k,
            zoom: self.zoom,
            card: self.card.map(|v| v * k),
            key,
            texels: None,
        }
    }
}

pub fn painted(mut lens: Lens, scene: &Scene) -> Lens {
    lens.texels = scene.texels.get(&lens.key).cloned();
    lens
}
