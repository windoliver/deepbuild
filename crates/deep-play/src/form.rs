//! A bundle's document as the web player plays it (#172): the form the app's export draws from, on
//! the recorded input track. Its worlds are baked and its logic items stepped on that track over the
//! transport's span, each program inlined, and the core's column view resolved, by the same calls
//! the app makes.

use deep_canvas::document::Issue;
use deep_canvas::registry::Sealed;
use serde_json::Value;

/// `form` with `entries` inlined as its `track`; `form` itself when there are none.
pub fn with_track(form: &Value, entries: &[Value]) -> Value {
    let mut out = form.clone();
    if !entries.is_empty() {
        out["track"] = Value::Array(entries.to_vec());
    }
    out
}

/// `doc` played on `track`, its programs and assets read by `read` (by SHA-256): what the player's
/// session loads. A world or logic item the modules refuse is the issue that stops it.
pub fn played(
    sealed: &Sealed,
    doc: &Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Value, Box<Issue>> {
    // #1042, #5969: a reading a public source gave and a profile record's entry are on the track
    // for the logic items alone (Logic: readings, Logic: saves). Neither is a control's entry, so
    // the form's inline track, which motion compiles, holds none.
    let controls: Vec<Value> = (track.iter())
        .filter(|e| e.get("reading").is_none() && e.get("profile").is_none())
        .cloned()
        .collect();
    let mut form = with_track(doc, &controls);
    #[cfg(feature = "logic")]
    {
        let rows = bake_until_rows_settle(sealed, &mut form, track, read)?;
        let piece = crate::logic::logic_piece(sealed, &form, track, read, false)?;
        let with_rows = [track, &rows[..]].concat();
        crate::logic::inline_logic(&mut form, piece, &with_rows, false, Default::default())?;
        crate::logic::inline_programs(&mut form, read);
    }
    #[cfg(all(feature = "physics", not(feature = "logic")))]
    {
        let host = crate::worlds::Host {
            assets: Some(read),
            ..Default::default()
        };
        crate::worlds::inline(sealed, &mut form, track, &host)?;
    }
    #[cfg(not(feature = "logic"))]
    let _ = read;
    let _ = crate::logic::column_view(sealed, &mut form, 0);
    Ok(form)
}

#[cfg(feature = "logic")]
const TURNS_MOST: usize = 64;

#[cfg(feature = "logic")]
fn bake_until_rows_settle(
    sealed: &Sealed,
    form: &mut Value,
    track: &[Value],
    read: &dyn Fn(&str) -> Option<Vec<u8>>,
) -> Result<Vec<Value>, Box<Issue>> {
    let mut rows = Vec::new();
    for _ in 0..TURNS_MOST {
        if crate::fires::any(form) {
            if let Some(p) = crate::logic::logic_piece(sealed, form, track, read, false)? {
                let with_rows = [track, &rows[..]].concat();
                crate::fires::inline(form, p, &with_rows, Default::default())?;
            }
        }
        #[cfg(feature = "physics")]
        {
            let piece = |f: &Value| crate::logic::logic_piece(sealed, f, track, read, false);
            let with_rows = [track, &rows[..]].concat();
            crate::slowed::bake_rates(form, &with_rows, piece, Default::default())?;
        }
        let host = crate::worlds::Host {
            assets: Some(read),
            ..Default::default()
        };
        crate::worlds::inline(sealed, form, track, &host)?;
        let now = deep_logic::track::rows_read_by_logic(form);
        if now == rows {
            break;
        }
        rows = now;
    }
    Ok(rows)
}
