//! Uploads that settle (canvas primitives: Render worker). A frame writes at most its budget
//! class's `upload_bytes_per_frame`; whatever is left continues in later frames, and each frame
//! with uploads still pending reports settling. A canonical render, an export or a snapshot never
//! uses a frame that reports settling.

use std::collections::VecDeque;
use std::sync::Arc;

const UNIT: u64 = wgpu::COPY_BUFFER_ALIGNMENT;

struct Pending {
    buffer: wgpu::Buffer,
    at: u64,
    data: Arc<[u8]>,
    from: usize,
    to: usize,
}

impl Pending {
    fn end(&self) -> u64 {
        self.at + ((self.to - self.from) as u64).div_ceil(UNIT) * UNIT
    }

    fn part(&self, from: u64, to: u64) -> Option<Pending> {
        let (from, to) = (from.max(self.at), to.min(self.end()));
        (from < to).then(|| Pending {
            buffer: self.buffer.clone(),
            at: from,
            data: self.data.clone(),
            from: self.from + (from - self.at) as usize,
            to: (self.from + (to - self.at) as usize).min(self.to),
        })
    }
}

pub struct Uploads {
    per_frame: usize,
    pending: VecDeque<Pending>,
}

impl Uploads {
    pub fn new(upload_bytes_per_frame: usize) -> Self {
        let unit = UNIT as usize;
        Self {
            per_frame: upload_bytes_per_frame.max(unit) / unit * unit,
            pending: VecDeque::new(),
        }
    }

    /// Queues `data` for `buffer`, written from its start over the frames that follow.
    pub fn queue(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>) {
        self.queue_range(buffer, 0, data);
    }

    pub fn queue_range(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>) {
        assert_eq!(
            offset % UNIT,
            0,
            "an upload's offset is a multiple of {UNIT}"
        );
        if bytes.is_empty() {
            return;
        }
        let new = Pending {
            buffer,
            at: offset,
            from: 0,
            to: bytes.len(),
            data: bytes,
        };
        let (start, end) = (new.at, new.end());
        let mut kept = VecDeque::with_capacity(self.pending.len() + 1);
        for p in self.pending.drain(..) {
            if p.buffer != new.buffer || p.end() <= start || end <= p.at {
                kept.push_back(p);
                continue;
            }
            kept.extend(p.part(p.at, start));
            kept.extend(p.part(end, p.end()));
        }
        kept.push_back(new);
        self.pending = kept;
    }

    /// Writes this frame's share; returns whether the frame is settling (uploads remain).
    pub fn flush(&mut self, queue: &crate::counted::Queue) -> bool {
        let mut left = self.per_frame;
        while left > 0 {
            let Some(p) = self.pending.front_mut() else {
                break;
            };
            let n = left.min(p.to - p.from);
            let padded = (n as u64).div_ceil(UNIT) * UNIT;
            let size = wgpu::BufferSize::new(padded).expect("a pending upload has bytes");
            let source = &p.data[p.from..p.from + n];
            crate::alloc::outside(|| {
                if let Some(mut view) = queue.write_buffer_with(&p.buffer, p.at, size) {
                    view.slice(..n).copy_from_slice(source);
                    view.slice(n..).fill(0);
                }
            });
            p.from += n;
            p.at += padded;
            left -= padded as usize;
            if p.from == p.to {
                self.pending.pop_front();
            }
        }
        !self.pending.is_empty()
    }

    /// Drops every pending upload, as a lost device does: its buffers are gone.
    pub fn clear(&mut self) {
        self.pending.clear();
    }
}
