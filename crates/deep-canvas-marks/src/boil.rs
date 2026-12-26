//! The look's boil (canvas primitives: Look `look@1`, `time.boil`; #466): a drawn line's points
//! move by up to `amount_px` from a seed that is the drawing's index, ⌊t × hz⌋, and with
//! `cycle: n` that index mod n, so n drawings repeat. The boil is a function of time and IDs only,
//! never of playback, as the flicker check's `reseed` rule holds it.

use deep_canvas::grammar::FLICKS_PER_SECOND;
use serde_json::{Map, Value};

/// A look's boil.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Boil {
    pub hz: f64,
    pub amount_px: f64,
    /// How many drawings repeat; 0 for none.
    pub cycle: u32,
    /// The look's seed, or the document's.
    pub seed: u64,
}

/// The boil a look defines under `time.boil`, or `None`; a field out of its range is refused,
/// naming it.
pub fn read(look: &Map<String, Value>, document_seed: u64) -> Result<Option<Boil>, String> {
    let boil = look.get("time").and_then(|time| time.get("boil"));
    let Some(b) = boil.filter(|b| !b.is_null()) else {
        return Ok(None);
    };
    let Some(b) = b.as_object() else {
        return Err("time/boil".into());
    };
    let num = |k: &str, default: f64| -> Result<f64, String> {
        match b.get(k) {
            None => Ok(default),
            Some(v) => v
                .as_f64()
                .filter(|v| *v >= 0.0)
                .ok_or(format!("time/boil/{k}")),
        }
    };
    let hz = num("hz", 0.0)?;
    let amount_px = num("amount_px", 0.0)?;
    let cycle = match b.get("cycle") {
        None => 0,
        Some(v) => v
            .as_u64()
            .filter(|n| *n <= u64::from(u8::MAX))
            .ok_or("time/boil/cycle")? as u32,
    };
    match b.get("while").and_then(Value::as_str) {
        None | Some("always") => {}
        Some(_) => return Err("time/boil/while".into()),
    }
    // `item` seeds each line from its item alone; `document` adds the document's seed.
    let seed = match b.get("seed") {
        None => document_seed,
        Some(Value::String(s)) if s == "document" => document_seed,
        Some(Value::String(s)) if s == "item" => 0,
        Some(v) => v.as_u64().ok_or("time/boil/seed")?,
    };
    Ok(Some(Boil {
        hz,
        amount_px,
        cycle,
        seed,
    }))
}

impl Boil {
    /// The drawing shown at `t` (flicks): ⌊t × hz⌋, mod the cycle when it has one; 0 when held
    /// still under reduced motion.
    pub fn drawing(&self, t: i64, held: bool) -> u32 {
        let k = crate::print::step(t, self.hz, held);
        if self.cycle > 0 {
            k % self.cycle
        } else {
            k
        }
    }

    pub fn next(&self, t: i64) -> Option<i64> {
        let moves = self.hz > 0.0 && self.amount_px > 0.0 && self.cycle != 1;
        let turned = f64::from(crate::print::step(t, self.hz, false)) + 1.0;
        let at = (turned * FLICKS_PER_SECOND as f64 / self.hz).ceil() as i64;
        moves.then(|| at.max(t + 1))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECOND: i64 = deep_canvas::grammar::FLICKS_PER_SECOND;

    #[test]
    fn a_cycle_of_three_at_twelve_hz_repeats_every_quarter_second() {
        let b = Boil {
            hz: 12.0,
            amount_px: 1.0,
            cycle: 3,
            seed: 0,
        };
        for k in 0..48 {
            let t = k * SECOND / 48;
            assert_eq!(b.drawing(t, false), b.drawing(t + SECOND / 4, false));
        }
        // Three drawings, not one.
        let seen: std::collections::BTreeSet<u32> =
            (0..12).map(|k| b.drawing(k * SECOND / 12, false)).collect();
        assert_eq!(seen.len(), 3);
    }

    #[test]
    fn the_next_drawing_comes_when_the_one_shown_ends_and_never_where_nothing_moves() {
        let boil = |hz, amount_px, cycle| Boil {
            hz,
            amount_px,
            cycle,
            seed: 0,
        };
        for hz in [8.0, 7.5, 12.0] {
            let b = boil(hz, 1.0, 0);
            for t in [0, 1, SECOND / 9, SECOND, 10 * SECOND + 7] {
                let (shown, next) = (b.drawing(t, false), b.next(t).expect("it moves"));
                let around = [next - 1, next].map(|t| b.drawing(t, false));
                assert_eq!(around, [shown, shown + 1], "{hz} Hz at {t}");
            }
        }
        let still = [boil(0.0, 1.0, 0), boil(8.0, 0.0, 3), boil(8.0, 1.0, 1)];
        assert_eq!(still.map(|b| b.next(0)), [None; 3]);
    }
}
