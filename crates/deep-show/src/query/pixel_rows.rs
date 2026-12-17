use deep_canvas::stored::is_name;
use serde_json::{json, Map, Value};

use crate::hub::{Call, Hub, Via};

pub const NEAREST_COLOR: &str = "pixels_nearest_color";
pub const CHANGED_OPAQUE_ONLY: &str = "pixels_changed_opaque_only";
pub const LONE_DIAGONAL: &str = "pixels_lone_diagonal";
pub const PLANTED: [&str; 3] = [NEAREST_COLOR, CHANGED_OPAQUE_ONLY, LONE_DIAGONAL];

const MOST_SIDE: usize = 64;
const MOST_FRAMES: usize = 64;
const MOST_COLORS: usize = 32;
const HELD_COLORS: usize = 256;
const KEYS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
const CLEAR: u8 = b'.';

#[derive(Clone)]
pub struct Pixels {
    pub via: Via,
    pub of: String,
    pub frame: u16,
    pub palette: Value,
    pub against: Option<u16>,
}

struct Picture {
    width: usize,
    height: usize,
    channels: usize,
    line: usize,
    raw: Vec<u8>,
}

impl Picture {
    fn rgba(&self, x: usize, y: usize) -> [u8; 4] {
        let at = y * self.line + x * self.channels;
        match self.raw[at..at + self.channels] {
            [g] => [g, g, g, 255],
            [g, a] => [g, g, g, a],
            [r, g, b] => [r, g, b, 255],
            [r, g, b, a] => [r, g, b, a],
            _ => unreachable!("a pixel has 1 to 4 channels"),
        }
    }
}

struct Frame {
    side: usize,
    height: usize,
    keys: Vec<u8>,
}

fn refusal(code: &str, why: String, named: Value) -> Value {
    let mut out = Map::new();
    out.insert("code".into(), json!(code));
    if let Value::Object(fields) = named {
        out.extend(fields);
    }
    out.insert("why".into(), json!(why));
    Value::Object(out)
}

fn rgb_of(hex: &str, lower_only: bool) -> Option<[u8; 3]> {
    let digits = hex.strip_prefix('#').filter(|d| d.len() == 6)?;
    if lower_only && digits.bytes().any(|b| b.is_ascii_uppercase()) {
        return None;
    }
    let at = |i: usize| u8::from_str_radix(digits.get(i..i + 2)?, 16).ok();
    Some([at(0)?, at(2)?, at(4)?])
}

fn hex_of([r, g, b]: [u8; 3]) -> String {
    format!("#{r:02x}{g:02x}{b:02x}")
}

fn listed(colors: &[Value], lower_only: bool) -> Option<Vec<[u8; 3]>> {
    colors
        .iter()
        .map(|c| rgb_of(c.as_str()?, lower_only))
        .collect()
}

const UNREADABLE: &str = "asset_unreadable";

fn picture_of(bytes: &[u8]) -> Result<Picture, (&'static str, String)> {
    let unreadable =
        |e: png::DecodingError| (UNREADABLE, format!("it is no PNG this read takes: {e}"));
    let mut decoder = png::Decoder::new(std::io::Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND);
    let mut reader = decoder.read_info().map_err(unreadable)?;
    let (width, height) = {
        let info = reader.info();
        (info.width as usize, info.height as usize)
    };
    if width == 0 || height == 0 {
        return Err((UNREADABLE, "it holds no pixel".into()));
    }
    let (count, side) = strip(width, height);
    if side > MOST_SIDE || height > MOST_SIDE || count > MOST_FRAMES {
        return Err((
            "rows.limit",
            format!("its frame is {side} × {height} px and it holds {count} frames, past the limit of {MOST_SIDE} × {MOST_SIDE} px and {MOST_FRAMES} frames"),
        ));
    }
    let channels = match reader.output_color_type() {
        (_, png::BitDepth::Sixteen) => {
            return Err((
                UNREADABLE,
                "it is a 16-bit PNG; rows read 8-bit colors".into(),
            ))
        }
        (png::ColorType::Grayscale, _) => 1,
        (png::ColorType::GrayscaleAlpha, _) => 2,
        (png::ColorType::Rgb, _) => 3,
        (png::ColorType::Rgba, _) => 4,
        (png::ColorType::Indexed, _) => {
            return Err((UNREADABLE, "its palette wasn't expanded".into()))
        }
    };
    let size = reader
        .output_buffer_size()
        .ok_or_else(|| (UNREADABLE, "it is too large to read".to_string()))?;
    let mut raw = vec![0; size];
    let info = reader.next_frame(&mut raw).map_err(unreadable)?;
    raw.truncate(info.buffer_size());
    Ok(Picture {
        width,
        height,
        channels,
        line: info.line_size,
        raw,
    })
}

fn strip(width: usize, height: usize) -> (usize, usize) {
    if width.is_multiple_of(height) {
        (width / height, height)
    } else {
        (1, width)
    }
}

fn nearest(colors: &[[u8; 3]], rgb: [u8; 3]) -> usize {
    let far = |c: &[u8; 3]| -> i32 {
        c.iter()
            .zip(rgb)
            .map(|(&p, q)| (i32::from(p) - i32::from(q)).pow(2))
            .sum()
    };
    (0..colors.len())
        .min_by_key(|&i| far(&colors[i]))
        .unwrap_or(0)
}

fn frame_of(
    picture: &Picture,
    frame: usize,
    colors: &[[u8; 3]],
    near: bool,
) -> Result<Frame, Value> {
    let (count, side) = strip(picture.width, picture.height);
    if frame >= count {
        return Err(refusal(
            "out_of_range",
            format!(
                "frame {frame} is past the asset's last frame, {}",
                count - 1
            ),
            json!({"frame": frame, "frames": count}),
        ));
    }
    let mut keys = Vec::with_capacity(side * picture.height);
    for y in 0..picture.height {
        for x in 0..side {
            let [r, g, b, a] = picture.rgba(frame * side + x, y);
            if a == 0 {
                keys.push(0);
                continue;
            }
            let named = || json!({"frame": frame, "pixel": [x, y]});
            if a != 255 {
                return Err(refusal(
                    "pixel.soft_alpha",
                    format!("frame {frame}'s pixel ({x}, {y}) has alpha {a}, not 0 or 255"),
                    named(),
                ));
            }
            let color = match colors.iter().position(|c| *c == [r, g, b]) {
                Some(i) => i,
                None if near => nearest(colors, [r, g, b]),
                None => {
                    let hex = hex_of([r, g, b]);
                    let mut named = named();
                    named["color"] = json!(hex);
                    return Err(refusal(
                        "pixel.off_palette",
                        format!(
                            "frame {frame}'s pixel ({x}, {y}) is {hex}, no color of the palette"
                        ),
                        named,
                    ));
                }
            };
            keys.push(color as u8 + 1);
        }
    }
    Ok(Frame {
        side,
        height: picture.height,
        keys,
    })
}

fn key_char(key: u8) -> char {
    if key == 0 {
        CLEAR as char
    } else {
        KEYS[usize::from(key) - 1] as char
    }
}

fn box_of(side: usize, at: impl Iterator<Item = usize>) -> [usize; 4] {
    let mut held: Option<[usize; 4]> = None;
    for i in at {
        let (x, y) = (i % side, i / side);
        held = Some(match held {
            None => [x, y, x, y],
            Some([x0, y0, x1, y1]) => [x0.min(x), y0.min(y), x1.max(x), y1.max(y)],
        });
    }
    held.map_or([0; 4], |[x0, y0, x1, y1]| {
        [x0, y0, x1 - x0 + 1, y1 - y0 + 1]
    })
}

fn lone(f: &Frame, diagonal: bool) -> usize {
    let near: &[(isize, isize)] = if diagonal {
        &[
            (-1, -1),
            (0, -1),
            (1, -1),
            (-1, 0),
            (1, 0),
            (-1, 1),
            (0, 1),
            (1, 1),
        ]
    } else {
        &[(0, -1), (-1, 0), (1, 0), (0, 1)]
    };
    let key_at = |x: isize, y: isize| -> Option<u8> {
        let (x, y) = (usize::try_from(x).ok()?, usize::try_from(y).ok()?);
        (x < f.side && y < f.height).then(|| f.keys[y * f.side + x])
    };
    (0..f.keys.len())
        .filter(|&i| {
            let k = f.keys[i];
            let (x, y) = ((i % f.side) as isize, (i / f.side) as isize);
            k != 0
                && !near
                    .iter()
                    .any(|(dx, dy)| key_at(x + dx, y + dy) == Some(k))
        })
        .count()
}

fn readings(f: &Frame, colors: usize, diagonal: bool) -> Value {
    let mut counts = vec![0u32; colors + 1];
    for &k in &f.keys {
        counts[usize::from(k)] += 1;
    }
    let colors: Map<String, Value> = counts
        .iter()
        .enumerate()
        .map(|(k, n)| (key_char(k as u8).to_string(), json!(n)))
        .collect();
    let opaque = (0..f.keys.len()).filter(|&i| f.keys[i] != 0);
    json!({
        "colors": colors,
        "opaque_box": box_of(f.side, opaque),
        "lone": lone(f, diagonal),
    })
}

fn changed(a: &Frame, b: &Frame, opaque_only: bool) -> Value {
    let differs = (0..a.keys.len()).filter(|&i| {
        let (p, q) = (a.keys[i], b.keys[i]);
        p != q && !(opaque_only && (p == 0 || q == 0))
    });
    let at: Vec<usize> = differs.collect();
    json!({"count": at.len(), "box": box_of(a.side, at.into_iter())})
}

fn legend(colors: usize) -> Value {
    let mut out = Map::new();
    out.insert((CLEAR as char).to_string(), json!("none"));
    for (i, key) in KEYS.iter().enumerate().take(colors) {
        out.insert((*key as char).to_string(), json!(i));
    }
    Value::Object(out)
}

pub fn pixels(c: &Map<String, Value>) -> Option<Call> {
    if c.get("what") != Some(&json!("pixels")) {
        return None;
    }
    let frame = |v: Option<&Value>| match v {
        None => Some(None),
        Some(n) => u16::try_from(n.as_u64()?).ok().map(Some),
    };
    Some(Call::Pixels(Box::new(Pixels {
        via: match c.get("session")? {
            Value::Null => Via::Mcp(None),
            Value::String(s) => Via::Mcp(Some(s.clone())),
            _ => return None,
        },
        of: c
            .get("of")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string(),
        frame: frame(c.get("frame"))?.unwrap_or(0),
        palette: c.get("palette").cloned().unwrap_or(Value::Null),
        against: frame(c.get("against"))?,
    })))
}

impl Hub<'_> {
    pub(crate) fn query_reply(&mut self, call: &Call) -> Value {
        match call {
            Call::Pixels(p) => self.pixels_query(p),
            Call::SceneQuery(q) => self.scene_query(q),
            _ => Value::Null,
        }
    }

    fn held_palette(&self, id: &str) -> Result<Vec<[u8; 3]>, Value> {
        let unreadable = |why: String| refusal("palette.unreadable", why, json!({"palette": id}));
        let bytes = crate::evidence::read(&self.scenario.evidence, id)
            .ok_or_else(|| unreadable(format!("no palette asset is kept under {id}")))?;
        let colors = serde_json::from_slice::<Value>(&bytes)
            .ok()
            .and_then(|v| v.get("colors")?.as_array().cloned())
            .filter(|c| (1..=HELD_COLORS).contains(&c.len()))
            .and_then(|c| listed(&c, true))
            .ok_or_else(|| {
                unreadable(format!(
                    "the palette asset {id} isn't {{colors: [#rrggbb]}} of 1 to {HELD_COLORS} colors"
                ))
            })?;
        if let Some(twice) = (0..colors.len()).find(|&i| colors[..i].contains(&colors[i])) {
            return Err(unreadable(format!(
                "the palette asset {id} lists {} twice, so one color has two indices",
                hex_of(colors[twice])
            )));
        }
        Ok(colors)
    }

    fn palette_colors(&self, palette: &Value) -> Result<Vec<[u8; 3]>, Value> {
        let colors = match palette {
            Value::String(id) if is_name(id) => self.held_palette(id)?,
            Value::String(name) => deep_canvas_marks::pixel::palette(name)
                .and_then(|c| listed(&c, true))
                .ok_or_else(|| {
                    refusal(
                        "ref_unresolved",
                        format!("{name:?} is no pixel@1 palette"),
                        json!({"palette": name}),
                    )
                })?,
            Value::Array(c) if (1..=MOST_COLORS).contains(&c.len()) => listed(c, false)
                .ok_or_else(|| {
                    refusal(
                        "bad_input",
                        "a listed palette holds only #rrggbb colors".into(),
                        json!({"palette": palette}),
                    )
                })?,
            _ => {
                return Err(refusal(
                    "bad_input",
                    format!("palette is a pixel@1 palette's name, a palette asset's SHA-256 or a list of 1 to {MOST_COLORS} #rrggbb colors"),
                    json!({"palette": palette}),
                ))
            }
        };
        if colors.len() > MOST_COLORS {
            return Err(refusal(
                "rows.limit",
                format!(
                    "the palette holds {} colors, past the limit of {MOST_COLORS} that rows name",
                    colors.len()
                ),
                json!({"colors": colors.len(), "limit": MOST_COLORS}),
            ));
        }
        Ok(colors)
    }

    pub fn pixels_query(&self, q: &Pixels) -> Value {
        if self.writer(&q.via).is_none() {
            return json!({"code": "no_session"});
        }
        self.pixels_read(q).unwrap_or_else(|refused| refused)
    }

    fn pixels_read(&self, q: &Pixels) -> Result<Value, Value> {
        if !is_name(&q.of) {
            return Err(refusal(
                "bad_input",
                "of names the asset by its SHA-256".into(),
                json!({"of": q.of}),
            ));
        }
        let colors = self.palette_colors(&q.palette)?;
        let bytes = crate::evidence::read(&self.scenario.evidence, &q.of).ok_or_else(|| {
            refusal(
                "asset_missing",
                format!("no asset is kept under {}", q.of),
                json!({"of": q.of}),
            )
        })?;
        let picture =
            picture_of(&bytes).map_err(|(code, why)| refusal(code, why, json!({"of": q.of})))?;
        let near = self.planted_as(NEAREST_COLOR);
        let read = frame_of(&picture, usize::from(q.frame), &colors, near)?;
        let rows: Vec<String> = read
            .keys
            .chunks(read.side)
            .map(|row| row.iter().map(|&k| key_char(k)).collect())
            .collect();
        let mut reply = json!({
            "cell": [read.side, read.height],
            "legend": legend(colors.len()),
            "rows": rows,
            "readings": readings(&read, colors.len(), self.planted_as(LONE_DIAGONAL)),
        });
        if let Some(against) = q.against {
            let other = frame_of(&picture, usize::from(against), &colors, near)?;
            reply["changed"] = changed(&read, &other, self.planted_as(CHANGED_OPAQUE_ONLY));
        }
        Ok(reply)
    }
}
