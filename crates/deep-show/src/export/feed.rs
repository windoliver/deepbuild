//! Issue #157: an export's frames reach the encode tool one at a time, as they are drawn
//! (Export: encode job: a copy through memory), so no frame is stored raw and the tool holds one
//! frame. A 4:2:0 codec gets the frame's NV12 planes, made by the one exact conversion; ProRes
//! 4444 and PNG get its BGRA8 bytes. A tool that takes no frame for 10 s stops the export, naming
//! the frame. This is the build's own tools' wire (#518): each frame is answered before the next
//! is sent, so the tool never holds more than one; a plug-in's tool speaks `program.rs`'s.
//!
//! Issue #231: a frame is sent without waiting for its answer, which is heard before the next
//! frame goes, so the tool encodes a frame while the export draws the next; and a held frame is
//! sent as a repeat, with no bytes: the tool encodes the frame it was last sent again.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use deep_codecs::Helper;
use serde_json::{json, Value};

/// How long the tool may take to take one frame.
pub(crate) const WAIT: Duration = Duration::from_secs(10);
/// How long it may take to finish a part once its last frame is in.
const FINISH: Duration = Duration::from_secs(600);

/// One encode tool job taking its frames as they are drawn: a video part, or a PNG sequence.
pub(crate) struct Part {
    pub path: PathBuf,
    /// The next frame it takes, and the frame after its last.
    next: i64,
    end: i64,
    /// The frames' size it was opened for.
    pub size: [u16; 2],
    /// #518: the open's seconds as the tool timed it, once the tool has answered its open.
    pub opened: Option<f64>,
    /// Set when the job is dropped unfinished: the tool still waits for its frames, so the run
    /// ends that process before it asks the tool anything else.
    unfinished: Arc<AtomicBool>,
    done: bool,
    /// #231: the frame the tool was sent and hasn't answered yet; the seconds the tool has said
    /// it spent on the frames it answered, and how long handing it its frames took.
    owed: Option<i64>,
    busy: f64,
    handoff: Duration,
    ring: Option<Ring>,
}

#[cfg(target_os = "macos")]
pub(crate) struct Ring {
    slots: Vec<deep_gpu::export_slot::PlanesSlot>,
    offer: deep_codecs::surface::Offer,
    next: usize,
}

#[cfg(not(target_os = "macos"))]
pub(crate) struct Ring;

#[cfg(target_os = "macos")]
impl Ring {
    pub(crate) fn offer(gpu: &deep_gpu::device::Device, size: [u16; 2]) -> Result<Ring, String> {
        static RINGS: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let k = RINGS.fetch_add(1, Ordering::Relaxed);
        let name = format!("deepbuild.encode.own.{}.{k}", std::process::id());
        let made = (0..2).map(|_| deep_gpu::export_slot::PlanesSlot::new(gpu, size.map(u32::from)));
        Ok(Ring {
            slots: made.collect::<Result<_, _>>()?,
            offer: deep_codecs::surface::Offer::new(&name)?,
            next: 0,
        })
    }

    fn hand(self) -> Option<Ring> {
        let surfaces: Vec<_> = self.slots.iter().map(|s| s.surface()).collect();
        let sent = unsafe { self.offer.send(&surfaces, WAIT.as_millis() as u32) };
        sent.is_ok().then_some(self)
    }
}

impl Drop for Part {
    fn drop(&mut self) {
        if !self.done {
            self.unfinished.store(true, Ordering::Relaxed);
        }
    }
}

impl Part {
    /// Asks the tool to open the job `ask` (its `frames`, `first` and `format` set here) for
    /// frames `first..first + n`, without waiting for its answer (#518): the open runs beside
    /// the export's preparing, and [`Part::push`] hears its answer before the first frame.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn open(
        tool: &mut Helper,
        mut ask: Value,
        path: PathBuf,
        first: i64,
        n: i64,
        nv12: bool,
        unfinished: Arc<AtomicBool>,
        ring: Option<Ring>,
    ) -> Result<Part, Value> {
        #[cfg(target_os = "macos")]
        if let Some(ring) = &ring {
            ask["ring"] = json!(ring.offer.name);
        }
        ask["frames"] = json!(n);
        ask["first"] = json!(first);
        ask["out"] = json!(path);
        if ask.get("format").is_none() {
            ask["format"] = json!(if nv12 { "nv12" } else { "bgra" });
        }
        let size = [0, 1].map(|i| ask["size"][i].as_u64().unwrap_or(0) as u16);
        if !tool.send(&ask) {
            return Err(stalled(first));
        }
        #[cfg(target_os = "macos")]
        let ring = ring.and_then(Ring::hand);
        Ok(Part {
            path,
            next: first,
            end: first + n,
            size,
            opened: None,
            unfinished,
            done: false,
            owed: None,
            busy: 0.0,
            handoff: Duration::ZERO,
            ring,
        })
    }

    #[cfg(target_os = "macos")]
    pub(crate) fn by_surface(&mut self, tool: &mut Helper) -> Result<bool, Value> {
        self.ready(tool)?;
        Ok(self.ring.is_some())
    }

    pub(crate) fn handed(&self) -> &'static str {
        match self.ring {
            Some(_) => "surface",
            None => "copy",
        }
    }

    #[cfg(target_os = "macos")]
    pub(crate) fn push_slot(
        &mut self,
        tool: &mut Helper,
        k: i64,
        key: bool,
        fill: impl FnOnce(&deep_gpu::export_slot::PlanesSlot) -> Result<(), Value>,
    ) -> Result<(), Value> {
        let ring = self.ring.as_mut().ok_or_else(|| stalled(k))?;
        let slot = ring.next;
        ring.next ^= 1;
        fill(&ring.slots[slot])?;
        self.send(tool, json!({"frame": k, "slot": slot, "key": key}), &[])
    }

    /// The tool's answer to its open, heard once: its encoder is open.
    fn ready(&mut self, tool: &mut Helper) -> Result<(), Value> {
        if self.opened.is_some() {
            return Ok(());
        }
        match tool.hear_within(WAIT) {
            Some(r) if r.get("ready").is_some() => {
                self.opened = Some(r["ready"]["open_seconds"].as_f64().unwrap_or(0.0));
                if r["ready"]["handoff"] != "surface" {
                    self.ring = None;
                }
                Ok(())
            }
            Some(r) => Err(
                json!({"outcome": "failed", "code": "writer_failed", "frame": self.next, "reply": r,
                "what": format!("the encode tool refused the part starting at frame {}", self.next)}),
            ),
            None => Err(stalled(self.next)),
        }
    }

    /// #231: the tool's answer to the frame it was last sent, heard once: it took the frame.
    fn settle(&mut self, tool: &mut Helper) -> Result<(), Value> {
        let Some(k) = self.owed.take() else {
            return Ok(());
        };
        match tool.hear_within(WAIT) {
            Some(r) if r["frame"] == json!(k) => {
                self.busy += r["seconds"].as_f64().unwrap_or(0.0);
                Ok(())
            }
            Some(r) => Err(json!({"code": "writer_failed", "frame": k, "reply": r,
                "what": format!("the encode tool failed at frame {k}")})),
            None => Err(stalled(k)),
        }
    }

    /// Hands frame `k` to the tool as `bytes`, its NV12 planes or its straight BGRA8 rows as
    /// it was opened for; `key` asks for a key frame. The frame before it is answered first.
    pub(crate) fn push(
        &mut self,
        tool: &mut Helper,
        k: i64,
        bytes: &[u8],
        key: bool,
    ) -> Result<(), Value> {
        self.send(
            tool,
            json!({"frame": k, "bytes": bytes.len(), "key": key}),
            bytes,
        )
    }

    /// #231: hands frame `k` to the tool as the frame before it again, with no bytes.
    pub(crate) fn repeat(&mut self, tool: &mut Helper, k: i64, key: bool) -> Result<(), Value> {
        self.send(tool, json!({"frame": k, "repeat": true, "key": key}), &[])
    }

    fn send(&mut self, tool: &mut Helper, head: Value, bytes: &[u8]) -> Result<(), Value> {
        let k = self.next;
        debug_assert_eq!(head["frame"], json!(k));
        self.ready(tool)?;
        self.settle(tool)?;
        let at = std::time::Instant::now();
        let given = tool.give(&head, bytes, WAIT);
        self.handoff += at.elapsed();
        if !given {
            return Err(stalled(k));
        }
        self.owed = Some(k);
        self.next += 1;
        Ok(())
    }

    /// The part, once its last frame is in: the tool's reply.
    pub(crate) fn finish(mut self, tool: &mut Helper) -> Result<Value, Value> {
        if self.next != self.end {
            return Err(json!({"code": "writer_failed", "frame": self.next,
                "what": format!("the part ended at frame {} before its last frame {}", self.next, self.end - 1)}));
        }
        self.ready(tool)?;
        self.settle(tool)?;
        // Answered or not, the tool is past this job: it waits for no more of its frames.
        self.done = true;
        match tool.feed(&json!({"end": true}), &[], FINISH) {
            // #231: with the reply, the seconds the hand-off took and the tool said it encoded.
            Some(mut r) if r.get("error").is_none() && r.get("refused").is_none() => {
                if let Some(o) = r.as_object_mut() {
                    let spent = json!([self.handoff.as_secs_f64(), self.busy]);
                    o.insert("spent".into(), spent);
                }
                Ok(r)
            }
            Some(r) => Err(json!({"code": "writer_failed", "frame": self.end - 1, "reply": r})),
            None => Err(stalled(self.end - 1)),
        }
    }
}

/// The export stopped at frame `k`, which the tool took nothing of within its wait: the frame
/// that found no free slot.
pub(crate) fn stalled(k: i64) -> Value {
    super::stopped(
        k,
        "encoder_stalled",
        &format!(
            "the encode tool let no frame go for {} s, so frame {k} found no free slot",
            WAIT.as_secs()
        ),
    )
}
