use deep_canvas::grammar::TimeContext;
use deep_canvas_media::air::{Air, Lowpass, Send};
use deep_canvas_media::doc;
use deep_canvas_media::grid::Grid;
use deep_canvas_motion::tempo::Tempo;
use serde_json::Value;

pub(super) enum Lines {
    Grid(Grid),
    Map {
        tempo: Box<Tempo>,
        per_beat: Option<u64>,
    },
}

fn none(v: Option<&Value>) -> bool {
    matches!(v, None | Some(Value::Null)) || v.and_then(Value::as_str) == Some("none")
}

pub(super) fn lines(
    d: &Value,
    sid: &str,
    sp: &Value,
    rounded: bool,
) -> Result<Option<Lines>, String> {
    let q = sp.get("quantize");
    if none(q) {
        return Ok(None);
    }
    let q = q.filter(|q| q.is_object()).ok_or(format!(
        "spawn {sid}: quantize is {{tempo, grid, beats_per_bar, origin}} or none"
    ))?;
    let per_beat = match q.get("grid") {
        Some(Value::String(g)) if g == "bar" => None,
        Some(Value::String(g)) if g == "beat" => Some(1),
        grid => Some(
            grid.and_then(|g| g.get("per_beat"))
                .and_then(Value::as_u64)
                .filter(|n| (1..=255).contains(n))
                .ok_or(format!(
                    "spawn {sid}: quantize.grid is bar, beat or {{per_beat: 1 to 255}}"
                ))?,
        ),
    };
    if q.get("tempo").and_then(Value::as_str) == Some("tempo_map") {
        if q.get("origin").is_some() || q.get("beats_per_bar").is_some() {
            return Err(format!(
                "spawn {sid}: quantize on the tempo map takes its start and its bars from the map, so it names no origin or beats_per_bar"
            ));
        }
        let frame_rate = doc::rate(d.pointer("/transport/frame_rate")).unwrap_or((60, 1));
        let ctx = TimeContext {
            frame_rate: (frame_rate.0 as u32, frame_rate.1 as u32),
            ..TimeContext::default()
        };
        let tempo = d
            .as_object()
            .and_then(|o| Tempo::read(o, &ctx, false).transpose())
            .ok_or(format!(
                "spawn {sid}: quantize.tempo is tempo_map, and the document has no tempo_map"
            ))?
            .map_err(|r| {
                format!(
                    "spawn {sid}: the tempo map is refused {} at {}",
                    r.code, r.path
                )
            })?;
        return Ok(Some(Lines::Map {
            tempo: Box::new(tempo),
            per_beat,
        }));
    }
    let bpm = q
        .get("tempo")
        .and_then(|t| doc::rate(Some(t)))
        .ok_or(format!(
            "spawn {sid}: quantize.tempo is beats a minute above 0, or tempo_map"
        ))?;
    let per_bar = q
        .get("beats_per_bar")
        .map_or(Some(4), Value::as_u64)
        .filter(|n| (1..=255).contains(n))
        .ok_or(format!("spawn {sid}: quantize.beats_per_bar is 1 to 255"))?;
    let origin =
        doc::time(d, q.get("origin")).ok_or(format!("spawn {sid}: quantize.origin is a time"))?;
    let beats_per_line = match per_beat {
        None => (per_bar as i64, 1),
        Some(n) => (1, n as i64),
    };
    let grid = Grid::new(bpm, beats_per_line, origin);
    Ok(Some(Lines::Grid(if rounded {
        grid.rounded()
    } else {
        grid
    })))
}

fn first_reaching(line: impl Fn(u64) -> Option<i64>, t: i64) -> Option<i64> {
    let reaches = |k: u64| line(k).is_none_or(|l| l >= t);
    let mut hi = 1u64;
    while !reaches(hi) {
        hi = hi.checked_mul(2)?;
    }
    let mut lo = 0u64;
    while lo < hi {
        let mid = lo + (hi - lo) / 2;
        if reaches(mid) {
            hi = mid;
        } else {
            lo = mid + 1;
        }
    }
    line(lo)
}

impl Lines {
    pub(super) fn first_at_or_after(&self, t: i64) -> Option<i64> {
        match self {
            Lines::Grid(grid) => Some(grid.line(grid.first_at_or_after(t))),
            Lines::Map {
                tempo,
                per_beat: None,
            } => first_reaching(|bar| tempo.beat(bar + 1, 1).ok(), t),
            Lines::Map {
                tempo,
                per_beat: Some(n),
            } => first_reaching(|k| tempo.at_position(k as f64 / *n as f64).ok(), t),
        }
    }

    pub(super) fn beats_from(&self, line: i64, beats: (i64, i64)) -> i64 {
        match self {
            Lines::Grid(grid) => grid.beats(beats),
            Lines::Map { tempo, .. } => {
                let end = tempo.position_of(line) + beats.0 as f64 / beats.1 as f64;
                tempo.at_position(end).map_or(0, |t| (t - line).max(0))
            }
        }
    }
}

pub(crate) fn air(
    whose: &str,
    v: Option<&Value>,
    bus: &dyn Fn(&str) -> Option<usize>,
) -> Result<Option<Air>, String> {
    if none(v) {
        return Ok(None);
    }
    let a = v
        .filter(|a| a.is_object())
        .ok_or(format!("{whose}: air is {{lowpass, send}} or none"))?;
    let number = |o: &Value, part: &str, k: &str, default: f64| match o.get(k) {
        None => Ok(default),
        Some(n) => n
            .as_f64()
            .filter(|n| n.is_finite())
            .ok_or(format!("{whose}: air.{part}.{k} is a number")),
    };
    let lowpass = match a.get("lowpass") {
        None => Some(Lowpass::default()),
        l if none(l) => None,
        Some(l) => {
            let d = Lowpass::default();
            let read = Lowpass {
                near: number(l, "lowpass", "near", d.near)?,
                far: number(l, "lowpass", "far", d.far)?,
                from: number(l, "lowpass", "from", d.from)?,
                to: number(l, "lowpass", "to", d.to)?,
            };
            if !(l.is_object() && read.from > 0.0 && read.to > 0.0) {
                return Err(format!(
                    "{whose}: air.lowpass is {{near, far, from, to}} with from and to above 0 Hz, or none"
                ));
            }
            Some(read)
        }
    };
    let send = match a.get("send") {
        s if none(s) => None,
        Some(s) => {
            let id = s
                .get("bus")
                .and_then(Value::as_str)
                .ok_or(format!("{whose}: air.send names its bus"))?;
            let d = Send::to(
                bus(id).ok_or(format!("{whose}: air.send goes to {id}, which isn't a bus"))?,
            );
            Some(Send {
                near: number(s, "send", "near", d.near)?,
                far: number(s, "send", "far", d.far)?,
                from: number(s, "send", "from", d.from)?,
                to: number(s, "send", "to", d.to)?,
                ..d
            })
        }
        None => None,
    };
    Ok(Some(Air { lowpass, send }))
}
