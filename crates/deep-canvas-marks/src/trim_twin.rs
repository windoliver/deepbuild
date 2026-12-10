use serde_json::Value;

use crate::pathops::{self, Op};
use crate::scene::{Planted, Refused};

pub const TRIM_KEEPS_LAST_FRAME_LENGTH: &str = "trim_keeps_last_frame_length";
pub const PLANTED: [&str; 1] = [TRIM_KEEPS_LAST_FRAME_LENGTH];

type Window = (f64, f64, f64);
// cache: entries one per item the planted trim draws, bytes its last frame's windows each
static LAST_TRIMS: std::sync::Mutex<std::collections::BTreeMap<String, Vec<Window>>> =
    std::sync::Mutex::new(std::collections::BTreeMap::new());

fn keep_last_trims(item: &str, ops: &mut [Op]) {
    let Ok(mut last) = LAST_TRIMS.lock() else {
        return;
    };
    let windows: Vec<Window> = ops
        .iter()
        .filter_map(|op| match op {
            Op::Trim {
                start, end, offset, ..
            } => Some((*start, *end, *offset)),
            _ => None,
        })
        .collect();
    if let Some(kept) = last.insert(item.to_string(), windows) {
        let trims = ops.iter_mut().filter_map(|op| match op {
            Op::Trim {
                start, end, offset, ..
            } => Some((start, end, offset)),
            _ => None,
        });
        for ((start, end, offset), (s, e, o)) in trims.zip(kept) {
            (*start, *end, *offset) = (s, e, o);
        }
    }
}

pub fn read(
    planted: Planted,
    item: &str,
    value: Option<&Value>,
    at: &str,
) -> Result<Vec<Op>, Refused> {
    let mut ops = pathops::read(value, at)?;
    if planted == Planted::TrimKeepsLastFrameLength {
        keep_last_trims(item, &mut ops);
    }
    Ok(ops)
}
