use std::alloc::{GlobalAlloc, Layout, System};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};

use deep_gpu::counted::Queue;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::upload::Uploads;

const ID: &str = "#4427.e1989932";
const INSTANCES: usize = 10_000;
const STRIDE: usize = 64;
const BUFFER: usize = INSTANCES * STRIDE;
const REVISIONS: usize = 5;
const DELTA_LIMIT: u64 = 256;
const PER_FRAME: usize = 256 * 1024;
const FRAMES: usize = 64;
const WARM_INSTANCE: usize = 17;
const EDITED_INSTANCE: usize = 4_242;

struct Counting;

unsafe impl GlobalAlloc for Counting {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc(layout) }
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.alloc_zeroed(layout) }
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, size: usize) -> *mut u8 {
        deep_gpu::alloc::note();
        unsafe { System.realloc(ptr, layout, size) }
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        unsafe { System.dealloc(ptr, layout) }
    }
}

#[global_allocator]
static COUNTING: Counting = Counting;

static ONE_AT_A_TIME: Mutex<()> = Mutex::new(());

fn one_at_a_time() -> MutexGuard<'static, ()> {
    ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner())
}

trait Uploader {
    fn whole(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>);
    fn part(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>);
    fn frame(&mut self, queue: &Queue) -> bool;
}

impl Uploader for Uploads {
    fn whole(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>) {
        Uploads::queue(self, buffer, data);
    }

    fn part(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>) {
        Uploads::queue_range(self, buffer, offset, bytes);
    }

    fn frame(&mut self, queue: &Queue) -> bool {
        Uploads::flush(self, queue)
    }
}

struct PlantedFifoFullBuffer {
    pending: VecDeque<(wgpu::Buffer, Arc<[u8]>, usize)>,
    image: Vec<u8>,
}

impl Uploader for PlantedFifoFullBuffer {
    fn whole(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>) {
        self.image = data.to_vec();
        self.pending.push_back((buffer, data, 0));
    }

    fn part(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>) {
        let at = offset as usize;
        self.image[at..at + bytes.len()].copy_from_slice(&bytes);
        self.pending.push_back((buffer, self.image.clone().into(), 0));
    }

    fn frame(&mut self, queue: &Queue) -> bool {
        let mut left = PER_FRAME;
        while left > 0 {
            let Some((buffer, data, written)) = self.pending.front_mut() else {
                break;
            };
            let n = left.min(data.len() - *written);
            let end = *written + n;
            let tail = data[*written..end].to_vec();
            deep_gpu::alloc::outside(|| queue.write_buffer(buffer, *written as u64, &tail));
            *written = end;
            left -= n;
            if *written == data.len() {
                self.pending.pop_front();
            }
        }
        !self.pending.is_empty()
    }
}

struct PlantedCopiesEachRange {
    pending: Vec<(wgpu::Buffer, u64, Arc<[u8]>)>,
}

impl Uploader for PlantedCopiesEachRange {
    fn whole(&mut self, buffer: wgpu::Buffer, data: Arc<[u8]>) {
        self.pending.retain(|(b, _, _)| *b != buffer);
        self.pending.push((buffer, 0, data));
    }

    fn part(&mut self, buffer: wgpu::Buffer, offset: u64, bytes: Arc<[u8]>) {
        self.pending.push((buffer, offset, bytes));
    }

    fn frame(&mut self, queue: &Queue) -> bool {
        for (buffer, offset, data) in self.pending.drain(..) {
            let copy = data.to_vec();
            deep_gpu::alloc::outside(|| queue.write_buffer(&buffer, offset, &copy));
        }
        false
    }
}

struct Lane {
    _gpu: Arc<Gpu>,
    device: Arc<Device>,
    buffer: wgpu::Buffer,
}

fn noop_lane() -> Lane {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("acceptance 4427 instances"),
        size: BUFFER as u64,
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    Lane {
        _gpu: gpu,
        device,
        buffer,
    }
}

fn revision(r: usize) -> Vec<u8> {
    (0..BUFFER)
        .map(|j| ((j * 7 + r * 13) % 251 + 1) as u8)
        .collect()
}

fn uploaded(lane: &Lane) -> u64 {
    lane.device.device.counts().read().uploaded
}

fn settle(uploader: &mut impl Uploader, lane: &Lane) -> Result<(), String> {
    for _ in 0..FRAMES {
        if !uploader.frame(&lane.device.queue) {
            return Ok(());
        }
    }
    Err(format!(
        "the uploads still settle after {FRAMES} flushes of {PER_FRAME} B"
    ))
}

fn read_back(lane: &Lane) -> Vec<u8> {
    lane.device
        .queue
        .submit(std::iter::empty::<wgpu::CommandBuffer>());
    let slice = lane.buffer.slice(..);
    slice.map_async(wgpu::MapMode::Read, |_| {});
    let _ = deep_gpu::wait::poll(&lane.device.device, "acceptance 4427 read back");
    let held = slice
        .get_mapped_range()
        .expect("the instance buffer maps after its uploads")
        .to_vec();
    lane.buffer.unmap();
    held
}

fn differing(held: &[u8], expected: &[u8]) -> usize {
    held.iter().zip(expected).filter(|(a, b)| a != b).count() + held.len().abs_diff(expected.len())
}

fn rapid_revisions_upload_no_obsolete_bytes(
    uploader: &mut impl Uploader,
    lane: &Lane,
) -> Result<(), String> {
    let before = uploaded(lane);
    for r in 1..=REVISIONS {
        uploader.whole(lane.buffer.clone(), revision(r).into());
    }
    settle(uploader, lane)?;
    let sent = uploaded(lane) - before;
    let wrong = differing(&read_back(lane), &revision(REVISIONS));
    if wrong > 0 {
        return Err(format!(
            "after settling, {wrong} of the buffer's {BUFFER} B differ from revision {REVISIONS}, the last queued"
        ));
    }
    if sent < BUFFER as u64 {
        return Err(format!(
            "the queue's upload counter saw {sent} B for a {BUFFER} B revision that reached the buffer: an upload went around the counted queue"
        ));
    }
    let obsolete = sent - BUFFER as u64;
    if obsolete > 0 {
        return Err(format!(
            "{REVISIONS} revisions of a {BUFFER} B buffer queued before a flush uploaded {sent} B: {obsolete} obsolete bytes, not 0"
        ));
    }
    Ok(())
}

fn single_instance_delta_uploads_its_range_without_allocating(
    uploader: &mut impl Uploader,
    lane: &Lane,
) -> Result<(), String> {
    let mut expected = revision(REVISIONS);
    uploader.whole(lane.buffer.clone(), expected.clone().into());
    settle(uploader, lane)?;
    let mut reading = None;
    for (instance, value) in [(WARM_INSTANCE, 0xA5u8), (EDITED_INSTANCE, 0x5A)] {
        let offset = instance * STRIDE;
        expected[offset..offset + STRIDE].fill(value);
        let bytes: Arc<[u8]> = vec![value; STRIDE].into();
        uploader.part(lane.buffer.clone(), offset as u64, bytes);
        let before = uploaded(lane);
        deep_gpu::alloc::core_thread();
        deep_gpu::alloc::start();
        let settling = uploader.frame(&lane.device.queue);
        let allocations = deep_gpu::alloc::stop();
        reading = Some((uploaded(lane) - before, settling, allocations));
    }
    let (sent, settling, allocations) = reading.expect("the edited instance was flushed");
    if sent > DELTA_LIMIT {
        return Err(format!(
            "a {STRIDE} B delta of instance {EDITED_INSTANCE} in a {BUFFER} B buffer uploaded {sent} B, over {DELTA_LIMIT} B"
        ));
    }
    if sent < STRIDE as u64 {
        return Err(format!(
            "the queue's upload counter saw {sent} B for a {STRIDE} B delta: an upload went around the counted queue"
        ));
    }
    if settling {
        return Err(format!(
            "a {STRIDE} B delta still settles after one flush of {PER_FRAME} B"
        ));
    }
    if allocations > 0 {
        return Err(format!(
            "Uploads::flush made {allocations} heap allocations for a {STRIDE} B delta, not 0"
        ));
    }
    let wrong = differing(&read_back(lane), &expected);
    if wrong > 0 {
        return Err(format!(
            "after the deltas, {wrong} of the buffer's {BUFFER} B differ from the last revision with instances {WARM_INSTANCE} and {EDITED_INSTANCE} edited"
        ));
    }
    Ok(())
}

fn settled(result: Result<(), String>) {
    if let Err(why) = result {
        panic!("{ID}: {why}");
    }
}

fn failed(result: Result<(), String>, names: &str) {
    match result {
        Ok(()) => panic!("{ID}: the planted uploader passed the check it must fail ({names})"),
        Err(why) => assert!(
            why.contains(names),
            "{ID}: the planted uploader failed, but not on {names}: {why}"
        ),
    }
}

#[test]
fn ac2_e1989932_five_rapid_revisions_of_a_640_kb_buffer_upload_0_obsolete_bytes() {
    let _one = one_at_a_time();
    let lane = noop_lane();
    settled(rapid_revisions_upload_no_obsolete_bytes(
        &mut Uploads::new(PER_FRAME),
        &lane,
    ));
}

#[test]
fn ac2_e1989932_a_single_instance_delta_uploads_at_most_256_b_with_0_heap_allocations_in_flush() {
    let _one = one_at_a_time();
    let lane = noop_lane();
    settled(single_instance_delta_uploads_its_range_without_allocating(
        &mut Uploads::new(PER_FRAME),
        &lane,
    ));
}

#[test]
fn ac2_e1989932_planted_fifo_uploader_sending_stale_versions_and_the_full_640_kb_fails() {
    let _one = one_at_a_time();
    let planted = || PlantedFifoFullBuffer {
        pending: VecDeque::new(),
        image: Vec::new(),
    };
    failed(
        rapid_revisions_upload_no_obsolete_bytes(&mut planted(), &noop_lane()),
        "obsolete bytes",
    );
    failed(
        single_instance_delta_uploads_its_range_without_allocating(&mut planted(), &noop_lane()),
        "over 256 B",
    );
}

#[test]
fn ac2_e1989932_planted_uploader_copying_each_range_into_a_vec_in_flush_fails_the_allocation_check() {
    let _one = one_at_a_time();
    let planted = || PlantedCopiesEachRange {
        pending: Vec::new(),
    };
    settled(rapid_revisions_upload_no_obsolete_bytes(
        &mut planted(),
        &noop_lane(),
    ));
    failed(
        single_instance_delta_uploads_its_range_without_allocating(&mut planted(), &noop_lane()),
        "heap allocations",
    );
}
