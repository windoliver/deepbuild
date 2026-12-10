//! The GPU surface's slots and the fences between the renderer and GPUI (canvas primitives: GPU
//! surface). A frame renders into a free slot, which turns ready when the GPU signals it done; the
//! UI thread shows the newest ready slot and holds it until every GPUI command buffer that sampled
//! it completes, then releases it. With no free slot the frame is skipped. Every move is written to
//! the fence record, so a test can read back that no slot was drawn into while on screen and none
//! was released before GPUI finished with it.
//!
//! The ring is plain data with no GPU in it: the noop lane runs it, and a lock around it is held
//! only for these O(slots) moves, never while allocating or waiting.

use std::collections::BTreeSet;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SlotState {
    Free,
    Rendering,
    Ready,
    OnScreen,
}

impl SlotState {
    pub fn name(self) -> &'static str {
        match self {
            SlotState::Free => "free",
            SlotState::Rendering => "rendering",
            SlotState::Ready => "ready",
            SlotState::OnScreen => "on_screen",
        }
    }
}

#[derive(Clone, Debug)]
struct Slot {
    state: SlotState,
    /// The frame the slot holds, once a render began in it.
    frame: Option<u64>,
    generation: u64,
    /// The size it was drawn at, so a frame from before a resize is never shown after it.
    size: [u32; 2],
    /// GPUI command buffers that sampled the slot and haven't completed.
    sampled_by: BTreeSet<u64>,
    /// Whether a newer slot replaced it on screen, so it frees once `sampled_by` empties.
    retiring: bool,
}

/// One move, as the fence record keeps it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    /// A render began in the slot.
    Drawn {
        frame: u64,
        slot: usize,
    },
    /// The GPU signalled the slot's render done (its `gpu_done` fence).
    GpuDone {
        frame: u64,
        slot: usize,
    },
    /// The UI thread latched the slot for the window.
    Shown {
        frame: u64,
        slot: usize,
    },
    /// A GPUI frame command buffer that samples the slot, holding `frame`, was committed.
    Sampled {
        frame: u64,
        slot: usize,
        buffer: u64,
    },
    /// That command buffer completed, after `gpu_ns` on the GPU.
    Completed {
        buffer: u64,
        gpu_ns: u64,
    },
    /// The slot was released (its `released` fence) and is free again.
    Released {
        slot: usize,
    },
    /// A ready slot was passed over for a newer one and freed without being shown.
    Dropped {
        frame: u64,
        slot: usize,
    },
    /// No slot was free, so the frame was skipped.
    Skipped {
        frame: u64,
    },
    Abandoned {
        frame: u64,
        slot: usize,
    },
}

pub struct Ring {
    slots: Vec<Slot>,
    shown: Option<usize>,
    size: [u32; 2],
    record: Vec<Mark>,
    recording: bool,
    begun: u64,
    newest_shown: u64,
    unfinished_in_commit_order: Vec<u64>,
    /// The planted handoff that releases a shown slot when GPUI's frame is submitted, before its
    /// command buffer completes.
    releases_early: bool,
}

impl Ring {
    /// A ring of 2 or 3 slots at `size` pixels.
    pub fn new(slots: usize, size: [u32; 2]) -> Self {
        assert!((2..=3).contains(&slots), "a GPU surface has 2 or 3 slots");
        let slot = Slot {
            state: SlotState::Free,
            frame: None,
            generation: 0,
            size,
            sampled_by: BTreeSet::new(),
            retiring: false,
        };
        Self {
            slots: vec![slot; slots],
            shown: None,
            size,
            record: Vec::new(),
            recording: false,
            begun: 0,
            newest_shown: 0,
            unfinished_in_commit_order: Vec::new(),
            releases_early: false,
        }
    }

    pub fn plant_early_release(&mut self) {
        self.releases_early = true;
    }

    /// Keeps every move from now on in the fence record (a test's run turns this on).
    pub fn record(&mut self, on: bool) {
        self.recording = on;
    }

    pub fn take_record(&mut self) -> Vec<Mark> {
        std::mem::take(&mut self.record)
    }

    fn mark(&mut self, mark: Mark) {
        if self.recording {
            self.record.push(mark);
        }
    }

    pub fn len(&self) -> usize {
        self.slots.len()
    }

    pub fn is_empty(&self) -> bool {
        self.slots.is_empty()
    }

    /// The frame the slot on screen holds, if one is shown.
    pub fn on_screen(&self) -> Option<u64> {
        self.slots
            .iter()
            .find(|s| s.state == SlotState::OnScreen)
            .and_then(|s| s.frame)
    }

    pub fn state(&self, slot: usize) -> SlotState {
        self.slots[slot].state
    }

    pub fn frame(&self, slot: usize) -> Option<u64> {
        self.slots[slot].frame
    }

    /// The window's new size. A slot drawn at the old size is never shown again; the renderer
    /// reallocates each slot lazily, when it next begins a render in it.
    pub fn resize(&mut self, size: [u32; 2]) {
        self.size = size;
        for i in 0..self.slots.len() {
            if self.slots[i].state == SlotState::Ready && self.slots[i].size != size {
                let frame = self.slots[i].frame.unwrap_or_default();
                self.slots[i].state = SlotState::Free;
                self.mark(Mark::Dropped { frame, slot: i });
            }
        }
    }

    /// Takes a free slot for `frame`, or skips the frame when none is free. The returned flag says
    /// whether the slot's storage is at another size and must be reallocated before drawing.
    pub fn begin(&mut self, frame: u64) -> Option<(usize, bool)> {
        let Some(i) = self.slots.iter().position(|s| s.state == SlotState::Free) else {
            self.mark(Mark::Skipped { frame });
            return None;
        };
        let stale = self.slots[i].size != self.size;
        let size = self.size;
        self.begun += 1;
        let slot = &mut self.slots[i];
        slot.state = SlotState::Rendering;
        slot.frame = Some(frame);
        slot.generation = self.begun;
        slot.size = size;
        self.mark(Mark::Drawn { frame, slot: i });
        Some((i, stale))
    }

    /// The `gpu_done` fence: the slot's render finished on the GPU.
    pub fn gpu_done(&mut self, slot: usize) {
        let s = &mut self.slots[slot];
        if s.state != SlotState::Rendering {
            return;
        }
        let frame = s.frame.unwrap_or_default();
        if s.size == self.size {
            s.state = SlotState::Ready;
            self.mark(Mark::GpuDone { frame, slot });
        } else {
            // Drawn before a resize: done, but never shown.
            s.state = SlotState::Free;
            self.mark(Mark::GpuDone { frame, slot });
            self.mark(Mark::Dropped { frame, slot });
        }
    }

    pub fn failed(&mut self, slot: usize) {
        if self.slots[slot].state == SlotState::Rendering {
            let frame = self.slots[slot].frame.unwrap_or_default();
            self.mark(Mark::Abandoned { frame, slot });
        }
    }

    /// A render that never reached the GPU (a lost device) gives its slot back.
    pub fn abandon(&mut self, slot: usize) {
        if self.slots[slot].state == SlotState::Rendering {
            let frame = self.slots[slot].frame.unwrap_or_default();
            self.slots[slot].state = SlotState::Free;
            self.mark(Mark::Dropped { frame, slot });
        }
    }

    /// The UI thread's latch: shows the last-begun ready slot if it began after every slot shown
    /// before, and returns the slot to draw this frame with its frame. Other ready slots are freed
    /// unseen; the slot it replaces retires until GPUI is done reading it.
    pub fn latch(&mut self) -> Option<(usize, u64)> {
        let newest = (0..self.slots.len())
            .filter(|&i| self.slots[i].state == SlotState::Ready)
            .max_by_key(|&i| self.slots[i].generation)
            .filter(|&i| self.slots[i].generation > self.newest_shown);
        for i in 0..self.slots.len() {
            if Some(i) != newest && self.slots[i].state == SlotState::Ready {
                let frame = self.slots[i].frame.unwrap_or_default();
                self.slots[i].state = SlotState::Free;
                self.mark(Mark::Dropped { frame, slot: i });
            }
        }
        if let Some(n) = newest {
            self.newest_shown = self.slots[n].generation;
            if let Some(old) = self.shown.replace(n) {
                self.slots[old].retiring = true;
                self.free_if_done(old);
            }
            self.slots[n].state = SlotState::OnScreen;
            self.slots[n].retiring = false;
            let frame = self.slots[n].frame.unwrap_or_default();
            self.mark(Mark::Shown { frame, slot: n });
        }
        self.shown
            .map(|i| (i, self.slots[i].frame.unwrap_or_default()))
    }

    /// Takes the shown slot off screen (the view closed or its device was lost); it frees once
    /// GPUI is done reading it.
    pub fn hide(&mut self) {
        if let Some(old) = self.shown.take() {
            self.slots[old].retiring = true;
            self.free_if_done(old);
        }
    }

    /// A GPUI frame command buffer that samples `slot` was committed.
    pub fn sampled(&mut self, slot: usize, buffer: u64) {
        self.slots[slot].sampled_by.insert(buffer);
        if !self.unfinished_in_commit_order.contains(&buffer) {
            self.unfinished_in_commit_order.push(buffer);
        }
        let frame = self.slots[slot].frame.unwrap_or_default();
        self.mark(Mark::Sampled {
            frame,
            slot,
            buffer,
        });
        if self.releases_early && self.slots[slot].state == SlotState::OnScreen {
            self.slots[slot].state = SlotState::Free;
            if self.shown == Some(slot) {
                self.shown = None;
            }
            self.mark(Mark::Released { slot });
        }
    }

    /// It and every buffer committed before it completed (ADR 0084): their retiring slots free.
    pub fn completed(&mut self, buffer: u64, gpu_ns: u64) {
        let Some(at) = self
            .unfinished_in_commit_order
            .iter()
            .position(|&b| b == buffer)
        else {
            return;
        };
        let done: Vec<u64> = self.unfinished_in_commit_order.drain(..=at).collect();
        for s in &mut self.slots {
            s.sampled_by.retain(|b| !done.contains(b));
        }
        self.mark(Mark::Completed { buffer, gpu_ns });
        for i in 0..self.slots.len() {
            self.free_if_done(i);
        }
    }

    fn free_if_done(&mut self, slot: usize) {
        let s = &mut self.slots[slot];
        if s.retiring && s.sampled_by.is_empty() && s.state == SlotState::OnScreen {
            s.state = SlotState::Free;
            s.retiring = false;
            self.mark(Mark::Released { slot });
        }
    }
}

/// What a fence record shows went wrong: a slot drawn into while shown or read, released before its
/// readers completed, a frame shown before its GPU work was done or after a later render, or a
/// frame skipped while a replaced slot GPUI finished reading is still held.
pub fn audit(record: &[Mark], slots: usize) -> Result<(), String> {
    #[derive(Clone, Default)]
    struct Seen {
        on_screen: bool,
        retiring: bool,
        done: bool,
        frame: u64,
        generation: u64,
        readers: BTreeSet<u64>,
    }
    let mut seen = vec![Seen::default(); slots];
    let mut open: Vec<u64> = Vec::new();
    let mut begun = 0;
    let mut newest: Option<(u64, u64)> = None;
    let mut shown: Option<usize> = None;
    for (n, mark) in record.iter().enumerate() {
        match *mark {
            Mark::Drawn { frame, slot } => {
                let s = &mut seen[slot];
                if s.on_screen || !s.readers.is_empty() {
                    return Err(format!(
                        "mark {n}: frame {frame} drawn into slot {slot} while it is on screen"
                    ));
                }
                begun += 1;
                *s = Seen {
                    frame,
                    generation: begun,
                    ..Seen::default()
                };
            }
            Mark::GpuDone { slot, .. } => seen[slot].done = true,
            Mark::Shown { frame, slot } => {
                let s = &mut seen[slot];
                if !s.done || s.frame != frame {
                    return Err(format!(
                        "mark {n}: frame {frame} shown from slot {slot} before its GPU work was done"
                    ));
                }
                if let Some((_, later)) = newest.filter(|(g, _)| *g > s.generation) {
                    return Err(format!(
                        "mark {n}: frame {frame} shown from slot {slot} after frame {later}, a later render"
                    ));
                }
                newest = Some((s.generation, frame));
                s.on_screen = true;
                s.retiring = false;
                if let Some(old) = shown.replace(slot).filter(|&old| old != slot) {
                    seen[old].retiring = true;
                }
            }
            Mark::Sampled { slot, buffer, .. } => {
                seen[slot].readers.insert(buffer);
                if !open.contains(&buffer) {
                    open.push(buffer);
                }
            }
            Mark::Completed { buffer, .. } => {
                let done: Vec<u64> = match open.iter().position(|&b| b == buffer) {
                    Some(at) => open.drain(..=at).collect(),
                    None => vec![buffer],
                };
                for s in &mut seen {
                    s.readers.retain(|b| !done.contains(b));
                }
            }
            Mark::Released { slot } => {
                let s = &mut seen[slot];
                if let Some(b) = s.readers.iter().next() {
                    return Err(format!(
                        "mark {n}: slot {slot} released before GPUI command buffer {b} completed"
                    ));
                }
                s.on_screen = false;
                s.retiring = false;
            }
            Mark::Dropped { slot, .. } => seen[slot].on_screen = false,
            Mark::Abandoned { .. } => {}
            Mark::Skipped { frame } => {
                if let Some(slot) = seen
                    .iter()
                    .position(|s| s.on_screen && s.retiring && s.readers.is_empty())
                {
                    return Err(format!(
                        "mark {n}: frame {frame} skipped while slot {slot} is held after GPUI finished reading it"
                    ));
                }
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ring() -> Ring {
        let mut r = Ring::new(3, [8, 8]);
        r.record(true);
        r
    }

    #[test]
    fn a_shown_slot_is_held_until_gpui_completes() {
        let mut r = ring();
        let (a, _) = r.begin(1).unwrap();
        r.gpu_done(a);
        assert_eq!(r.latch(), Some((a, 1)));
        r.sampled(a, 10);
        let (b, _) = r.begin(2).unwrap();
        r.gpu_done(b);
        assert_eq!(r.latch(), Some((b, 2)));
        // `a` is off screen but GPUI's buffer 10 still reads it.
        assert_eq!(r.state(a), SlotState::OnScreen);
        let (c, _) = r.begin(3).unwrap();
        assert_ne!(c, a);
        assert!(r.begin(4).is_none(), "no free slot: the frame is skipped");
        r.completed(10, 0);
        assert_eq!(r.state(a), SlotState::Free);
        audit(&r.take_record(), 3).unwrap();
    }

    #[test]
    fn the_newest_ready_slot_wins_and_older_ones_free_unseen() {
        let mut r = ring();
        let (a, _) = r.begin(1).unwrap();
        let (b, _) = r.begin(2).unwrap();
        r.gpu_done(b);
        r.gpu_done(a);
        assert_eq!(r.latch(), Some((b, 2)));
        assert_eq!(r.state(a), SlotState::Free);
        audit(&r.take_record(), 3).unwrap();
    }

    #[test]
    fn an_older_render_done_late_never_replaces_a_newer_frame_on_screen() {
        let mut r = ring();
        let (a, _) = r.begin(1).unwrap();
        let (b, _) = r.begin(2).unwrap();
        r.gpu_done(b);
        assert_eq!(r.latch(), Some((b, 2)));
        r.gpu_done(a);
        assert_eq!(r.latch(), Some((b, 2)));
        assert_eq!(r.on_screen(), Some(2));
        assert_eq!(r.state(a), SlotState::Free);
        audit(&r.take_record(), 3).unwrap();
    }

    #[test]
    fn the_audit_names_an_older_render_shown_after_a_newer_one() {
        let record = [
            Mark::Drawn { frame: 1, slot: 0 },
            Mark::Drawn { frame: 2, slot: 1 },
            Mark::GpuDone { frame: 2, slot: 1 },
            Mark::Shown { frame: 2, slot: 1 },
            Mark::GpuDone { frame: 1, slot: 0 },
            Mark::Shown { frame: 1, slot: 0 },
        ];
        let err = audit(&record, 3).unwrap_err();
        assert!(
            err.contains("frame 1 shown from slot 0 after frame 2, a later render"),
            "{err}"
        );
    }

    #[test]
    fn a_lost_completion_frees_its_slot_once_a_later_buffer_completes() {
        let mut r = Ring::new(2, [8, 8]);
        r.record(true);
        let (a, _) = r.begin(1).unwrap();
        r.gpu_done(a);
        r.latch();
        r.sampled(a, 10);
        let mut buffer = 11;
        let mut skipped = 0;
        for frame in 2..1_002 {
            let Some((slot, _)) = r.begin(frame) else {
                skipped += 1;
                continue;
            };
            r.gpu_done(slot);
            let (shown, _) = r.latch().unwrap();
            r.sampled(shown, buffer);
            r.completed(buffer, 0);
            buffer += 1;
        }
        assert_eq!(skipped, 0, "frames skipped behind a lost completion");
        audit(&r.take_record(), 2).unwrap();
    }

    #[test]
    fn the_audit_names_a_frame_skipped_while_a_slot_gpui_finished_with_is_held() {
        let record = [
            Mark::Drawn { frame: 1, slot: 0 },
            Mark::GpuDone { frame: 1, slot: 0 },
            Mark::Shown { frame: 1, slot: 0 },
            Mark::Sampled {
                frame: 1,
                slot: 0,
                buffer: 10,
            },
            Mark::Drawn { frame: 2, slot: 1 },
            Mark::GpuDone { frame: 2, slot: 1 },
            Mark::Shown { frame: 2, slot: 1 },
            Mark::Sampled {
                frame: 2,
                slot: 1,
                buffer: 11,
            },
            Mark::Completed {
                buffer: 11,
                gpu_ns: 0,
            },
            Mark::Skipped { frame: 3 },
        ];
        let err = audit(&record, 2).unwrap_err();
        assert!(
            err.contains("frame 3 skipped while slot 0 is held after GPUI finished reading it"),
            "{err}"
        );
    }

    #[test]
    fn a_frame_drawn_before_a_resize_is_never_shown() {
        let mut r = ring();
        let (a, _) = r.begin(1).unwrap();
        r.resize([16, 8]);
        r.gpu_done(a);
        assert_eq!(r.latch(), None);
        let (b, stale) = r.begin(2).unwrap();
        assert!(stale || b != a);
        r.gpu_done(b);
        assert_eq!(r.latch(), Some((b, 2)));
    }

    #[test]
    fn the_audit_names_a_slot_drawn_while_on_screen() {
        let record = [
            Mark::Drawn { frame: 1, slot: 0 },
            Mark::GpuDone { frame: 1, slot: 0 },
            Mark::Shown { frame: 1, slot: 0 },
            Mark::Drawn { frame: 2, slot: 0 },
        ];
        let err = audit(&record, 2).unwrap_err();
        assert!(
            err.contains("frame 2 drawn into slot 0 while it is on screen"),
            "{err}"
        );
    }

    #[test]
    fn the_audit_names_an_early_release() {
        let record = [
            Mark::Drawn { frame: 1, slot: 0 },
            Mark::GpuDone { frame: 1, slot: 0 },
            Mark::Shown { frame: 1, slot: 0 },
            Mark::Sampled {
                frame: 1,
                slot: 0,
                buffer: 7,
            },
            Mark::Released { slot: 0 },
        ];
        let err = audit(&record, 2).unwrap_err();
        assert!(
            err.contains("released before GPUI command buffer 7 completed"),
            "{err}"
        );
    }
}
