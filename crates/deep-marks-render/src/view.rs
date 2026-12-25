use deep_canvas_marks::places;
use serde_json::Value;

use crate::Theme;

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct View {
    pub zoom: f64,
    pub seen: bool,
    pub rect: Option<[f64; 4]>,
    pub theme: Theme,
    pub reduced: bool,
}

impl View {
    pub fn placed(&self) -> places::View {
        match self.seen {
            true => places::View::seen(self.zoom),
            false => self.zoom.into(),
        }
    }

    pub fn part(&self, size: [f64; 2]) -> [f64; 4] {
        self.rect.unwrap_or([0.0, 0.0, size[0], size[1]])
    }
}

impl Default for View {
    fn default() -> View {
        View {
            zoom: 1.0,
            seen: false,
            rect: None,
            theme: Theme::Light,
            reduced: false,
        }
    }
}

pub(crate) const FARTHEST: f64 = 16.0;
const DEEPEST: f64 = 65_536.0;

pub(crate) fn view(value: Option<&Value>) -> Option<View> {
    viewed(value).filter(|v| v.zoom <= FARTHEST)
}

pub(crate) fn viewed(value: Option<&Value>) -> Option<View> {
    let Some(value) = value else {
        return Some(View::default());
    };
    let map = value.as_object()?;
    let zoom = match map.get("zoom") {
        None => 1.0,
        Some(z) => z
            .as_f64()
            .filter(|z| z.is_finite() && *z > 0.0 && *z <= DEEPEST)?,
    };
    let rect = match map.get("rect") {
        None => None,
        Some(r) => {
            let sides = r.as_array()?.iter().map(Value::as_f64);
            let rect: [f64; 4] = sides.collect::<Option<Vec<_>>>()?.try_into().ok()?;
            Some(rect).filter(|r| r.iter().all(|v| v.is_finite()) && r[2] > 0.0 && r[3] > 0.0)
        }
    };
    let theme = match map.get("theme").and_then(Value::as_str) {
        None | Some("light") => Theme::Light,
        Some("dark") => Theme::Dark,
        Some(_) => return None,
    };
    let reduced = match map.get("reduced_motion") {
        None => false,
        Some(r) => r.as_bool()?,
    };
    Some(View {
        zoom,
        seen: map.contains_key("zoom"),
        rect,
        theme,
        reduced,
    })
}
