use serde_json::{json, Value};

pub const MOST_MAX: u32 = 4_096;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Pivot {
    Center,
    Anchor {
        item: String,
        anchor: Option<String>,
    },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Options {
    pub item: Option<String>,
    pub pivot: Pivot,
    pub padding: u32,
    pub max: u32,
    pub scale: u32,
    pub looped: bool,
    pub separate: bool,
}

fn refused(code: &str, path: &str, why: &str) -> Value {
    json!({"code": code, "path": format!("sheet/{path}"), "why": why})
}

pub fn options(v: &Value) -> Result<Options, Value> {
    let o = match v {
        Value::Null => serde_json::Map::new(),
        Value::Object(o) => o.clone(),
        _ => return Err(refused("bad_input", "", "`sheet` is an object")),
    };
    let whole = |key: &str, default: u32, most: u32| -> Result<u32, Value> {
        match o.get(key) {
            None => Ok(default),
            Some(n) => n
                .as_u64()
                .and_then(|n| u32::try_from(n).ok())
                .filter(|n| *n <= most)
                .ok_or_else(|| {
                    refused(
                        "out_of_range",
                        key,
                        &format!("`{key}` is a whole number from 0 to {most}"),
                    )
                }),
        }
    };
    let item = match o.get("item") {
        None => None,
        Some(Value::String(s)) if s == "document" => None,
        Some(Value::String(s)) => Some(s.clone()),
        Some(_) => {
            return Err(refused(
                "bad_input",
                "item",
                "`item` is an item's ID or `document`",
            ))
        }
    };
    let pivot = match o.get("pivot") {
        None => Pivot::Center,
        Some(Value::String(s)) if s == "center" => Pivot::Center,
        Some(Value::String(s)) => match s.split_once('#') {
            Some((item, anchor)) => Pivot::Anchor {
                item: item.to_string(),
                anchor: Some(anchor.to_string()),
            },
            None => Pivot::Anchor {
                item: s.clone(),
                anchor: None,
            },
        },
        Some(_) => {
            return Err(refused(
                "bad_input",
                "pivot",
                "`pivot` is `center` or an anchor `ID[#anchor]`",
            ))
        }
    };
    let max = whole("max", 2_048, MOST_MAX)?;
    let scale = whole("scale", 1, u32::from(u8::MAX))?;
    if max == 0 || scale == 0 {
        let key = if max == 0 { "max" } else { "scale" };
        return Err(refused(
            "out_of_range",
            key,
            &format!("`{key}` is at least 1"),
        ));
    }
    let separate = match o.get("light").and_then(Value::as_str) {
        None if o.get("light").is_none() => false,
        Some("bake") => false,
        Some("separate") => true,
        _ => {
            return Err(refused(
                "bad_input",
                "light",
                "`light` is `bake` or `separate`",
            ))
        }
    };
    Ok(Options {
        item,
        pivot,
        padding: whole("padding", 1, MOST_MAX)?,
        max,
        scale,
        looped: match o.get("loop") {
            None => false,
            Some(b) => b
                .as_bool()
                .ok_or_else(|| refused("bad_input", "loop", "`loop` is true or false"))?,
        },
        separate,
    })
}

pub fn durations(frames: usize, rate: (u32, u32)) -> Vec<u32> {
    let (p, q) = (u128::from(rate.0.max(1)), u128::from(rate.1));
    let end = |k: u128| (2_000 * k * q + p) / (2 * p);
    (1..=frames as u128)
        .map(|k| (end(k) - end(k - 1)) as u32)
        .collect()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Grid {
    pub cell: [u32; 2],
    pub cols: u32,
    pub rows: u32,
    pub frames: u32,
}

impl Grid {
    pub fn of(frames: u32, cell: [u32; 2], max: u32) -> Result<Grid, Value> {
        if cell[0] > max || cell[1] > max {
            return Err(
                json!({"code": "sheet.cell_past_max", "cell": cell, "max": max,
                "why": format!("a {} × {} px cell is past `max` {max} px, so no page holds one", cell[0], cell[1])}),
            );
        }
        let cols = (max / cell[0].max(1)).clamp(1, frames.max(1));
        let rows = (max / cell[1].max(1)).max(1);
        Ok(Grid {
            cell,
            cols,
            rows,
            frames,
        })
    }

    pub fn per_page(&self) -> u32 {
        self.cols * self.rows
    }

    pub fn pages(&self) -> u32 {
        self.frames.div_ceil(self.per_page()).max(1)
    }

    pub fn place(&self, k: u32) -> (u32, [u32; 2]) {
        let (page, at) = (k / self.per_page(), k % self.per_page());
        (
            page,
            [
                (at % self.cols) * self.cell[0],
                (at / self.cols) * self.cell[1],
            ],
        )
    }

    pub fn page_size(&self, page: u32) -> [u32; 2] {
        let held = (self.frames - page * self.per_page()).min(self.per_page());
        [
            self.cols.min(held.max(1)) * self.cell[0],
            held.div_ceil(self.cols).max(1) * self.cell[1],
        ]
    }
}

pub fn bake(color: Option<[u8; 3]>, light: [u8; 3]) -> [u8; 4] {
    match color {
        Some(c) => {
            let [r, g, b] = [0, 1, 2].map(|k| c[k].saturating_add(light[k]));
            [r, g, b, 255]
        }
        None => {
            let most = u32::from(*light.iter().max().unwrap_or(&0));
            if most == 0 {
                return [0; 4];
            }
            let [r, g, b] = light.map(|l| ((u32::from(l) * 255 + most / 2) / most) as u8);
            [r, g, b, most as u8]
        }
    }
}
