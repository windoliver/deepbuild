//! #1164: the `track` call: a document's input track as the hub holds it, with its hash and its
//! `fork_at` (Input track), and a recorded track loaded whole, which is how a fresh process
//! replays a recording.

use deep_canvas_input::look::LOCK_ENDS;
use deep_canvas_input::track::{Entry, Sample, Track, Writer, REWIND, SEAT};
use serde_json::{json, Value};

use crate::hub::Hub;

impl Hub<'_> {
    /// `doc`'s input track, its hash and its fork; with `load`, the track becomes exactly those
    /// entries first, in their order, and the document's logic bakes again and replays on it.
    pub(crate) fn track_call(&mut self, doc: &str, load: Option<&[Value]>) -> Value {
        if !self.forms.contains_key(doc) {
            return json!({"code": "no_revision"});
        }
        if let Some(entries) = load {
            let Some(parsed) = entries.iter().map(entry_of).collect::<Option<Vec<_>>>() else {
                return json!({"code": "bad_input", "what": "load: each entry is {t, control, value, writer} as the track call gives it"});
            };
            let mut track = Track::default();
            for e in parsed {
                track.append(e);
            }
            self.tracks.insert(doc.to_string(), track);
            let now = self.now;
            self.rebake(doc, now);
        }
        let held = self.tracks.get(doc);
        let (hash, fork_at) = held.map_or_else(
            || (Track::default().hash(), None),
            |t| (t.hash(), t.fork_at),
        );
        // #1250: every byte the app holds to keep the track, its entries, values and index.
        let kept = held.map_or(0, Track::kept_bytes);
        json!({"track": self.track_json(doc), "hash": hash, "fork_at": fork_at, "kept_bytes": kept})
    }
}

/// The recorded input track as the hub holds it, the bytes a web export writes and a match's
/// start card hashes, so the app's copy and the web player's agree by hash (#551); `None` for an
/// entry that isn't one.
pub(crate) fn held_bytes(track: &[Value]) -> Option<Vec<u8>> {
    let mut held = deep_canvas_input::track::Track::default();
    for e in track {
        held.append(entry_of(e)?);
    }
    Some(held.bytes())
}

/// An entry in the form [`Entry::to_json`] writes; `seq` is the track's to give again.
pub(crate) fn entry_of(v: &Value) -> Option<Entry> {
    // #860: a rewind names no control either; the logic module reads where it returns.
    let (control, value) = match (v.get("present"), v.get("rewind"), v.get("seat")) {
        (Some(p), ..) => (String::new(), p.clone()),
        (None, Some(r), _) => (REWIND.to_string(), r.clone()),
        (None, None, Some(seat)) => (SEAT.to_string(), seat.clone()),
        (None, None, None) => (
            v.get("control")?.as_str()?.to_string(),
            v.get("value")?.clone(),
        ),
    };
    let pair = |p: Option<&Value>| -> Option<Option<[f64; 2]>> {
        match p {
            None => Some(None),
            Some(p) => Some(Some([p.get(0)?.as_f64()?, p.get(1)?.as_f64()?])),
        }
    };
    let samples = crate::optional(v.get("samples"), |s| {
        s.as_array()?
            .iter()
            .map(|s| {
                Some(Sample {
                    t: s.get("t")?.as_i64()?,
                    value: s.get("value")?.clone(),
                    at: pair(s.get("at"))?,
                    px: pair(s.get("px"))?,
                })
            })
            .collect::<Option<Vec<_>>>()
    })?;
    Some(Entry {
        t: v.get("t")?.as_i64()?,
        seq: 0,
        control,
        value,
        samples,
        writer: match v.get("writer")?.as_str()? {
            "you" => Writer::You,
            "tour" => Writer::Tour,
            "agent" => Writer::Agent,
            "peer" => Writer::Peer,
            "plugin" => Writer::Plugin,
            _ => return None,
        },
        serial: crate::optional(v.get("serial"), |s| u32::try_from(s.as_u64()?).ok())?,
        // #297: a match's record names each entry's player, 1 to 8.
        player: crate::optional(v.get("player"), |p| {
            u8::try_from(p.as_u64().filter(|p| (1..=8).contains(p))?).ok()
        })?,
        device: crate::optional(v.get("bytes"), |b| {
            Some(Box::new(deep_canvas_input::track::Device {
                plugin: v.get("plugin").and_then(Value::as_str).map(str::to_string),
                bytes: deep_canvas_input::device::unhex(b.as_str()?)?,
            }))
        })?,
        ended: crate::optional(v.get("ended"), |named| {
            LOCK_ENDS[1..].iter().find(|cause| named == *cause).copied()
        })?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_entry_reads_back_as_the_track_wrote_it() {
        let e = Entry::new(705_600_000, "c1", json!(1), Writer::You, Some(4));
        assert_eq!(entry_of(&e.to_json()), Some(e));
        assert_eq!(
            entry_of(&json!({"t": 1, "control": "c1", "value": 1, "writer": "nobody"})),
            None
        );
    }

    #[test]
    fn a_track_read_back_keeps_what_ended_a_drag_and_its_hash() {
        for cause in ["focus", "card"] {
            let mut track = Track::default();
            track.append(Entry {
                ended: Some(cause),
                ..Entry::new(705_600_000, "c1", json!(0.5), Writer::You, Some(4))
            });
            let written = track.to_json();
            assert_eq!(written[0]["ended"], cause);
            let entries = written.as_array().expect("a list");
            assert_eq!(held_bytes(entries), Some(track.bytes()));
        }
        let unknown = json!({"t": 1, "control": "c1", "value": 1, "writer": "you", "ended": "esc"});
        assert_eq!(entry_of(&unknown), None);
    }
}
