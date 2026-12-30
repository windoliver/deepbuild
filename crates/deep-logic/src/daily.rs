use serde_json::Value;

use crate::clock::Clock;
use crate::piece::{h64, Piece};
use crate::track::{Entry, Given, Track};

pub(crate) const DAILY: &str = ":daily";
pub(crate) const DAY: f64 = 86_400.0;

pub(crate) fn entry(day: i32) -> Entry {
    Entry::by("shell", 0, DAILY, f64::from(day))
}

pub(crate) fn reread(
    entries: &mut [Entry],
    script: Option<&Value>,
    step: i64,
) -> Result<(), Value> {
    for e in entries.iter_mut().filter(|e| e.control == DAILY) {
        let [seconds, _] = Clock::of(script).at(0, step)?;
        e.value = Given::Number((seconds / DAY).floor());
    }
    Ok(())
}

pub(crate) fn seed(piece: &Piece, track: &Track) -> i64 {
    let entered = track.get(DAILY).and_then(|list| list.first());
    let Some(Given::Number(day)) = entered.map(|e| &e.value) else {
        return piece.seed;
    };
    let mut bytes = piece.seed.to_le_bytes().to_vec();
    bytes.extend(b"daily\0");
    bytes.extend((*day as i64).to_le_bytes());
    h64(&bytes) as i64
}
