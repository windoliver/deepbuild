mod clips;

use std::alloc::{GlobalAlloc, Layout, System};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};

use deep_codecs::{run, Caps, Planted};
use serde_json::json;

use clips::{h264_film, Folder};

const ID: &str = "#2663.0d6ddc2c";
const FRAMES: usize = 300;
const PICTURE: usize = 1920 * 1080 * 3 / 2;

struct CountingPictures;
static COUNTING: AtomicBool = AtomicBool::new(false);
static PICTURES: AtomicUsize = AtomicUsize::new(0);
static PICTURE_BYTES: AtomicUsize = AtomicUsize::new(0);

unsafe impl GlobalAlloc for CountingPictures {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        if l.size() >= PICTURE && COUNTING.load(Relaxed) {
            PICTURES.fetch_add(1, Relaxed);
            PICTURE_BYTES.fetch_add(l.size(), Relaxed);
        }
        System.alloc(l)
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        System.dealloc(p, l)
    }
}

#[global_allocator]
static A: CountingPictures = CountingPictures;

#[test]
fn ac3_a_decode_of_300_frames_at_1080p_allocates_at_most_one_picture_more_than_its_output_holds() {
    let folder = Folder::new("decode-allocs");
    let clip = h264_film(&folder, "ten-seconds-1080p30.mp4", (1920, 1080), 10.0, "1000k");
    let out = folder.join("frames");
    let job = json!({"op": "decode", "path": clip, "out": out});
    COUNTING.store(true, Relaxed);
    let (reply, _) = run(
        job.as_object().expect("a job"),
        &Caps::default(),
        &Planted::default(),
    );
    COUNTING.store(false, Relaxed);
    let (pictures, bytes) = (PICTURES.load(Relaxed), PICTURE_BYTES.load(Relaxed));
    let frames = reply["decoded"]["streams"][0]["frames"]
        .as_array()
        .cloned()
        .unwrap_or_default();
    let held: Vec<u64> = frames
        .iter()
        .map(|f| {
            let name = f["file"].as_str().unwrap_or_default();
            std::fs::metadata(out.join(name)).map_or(0, |m| m.len())
        })
        .collect();
    let held_bytes: u64 = held.iter().sum();
    let held_pictures = held_bytes as usize / PICTURE;
    eprintln!(
        "{ID}: the decode wrote {} frames ({held_bytes} B, {held_pictures} pictures of {PICTURE} B) and allocated {pictures} blocks of at least one picture ({bytes} B) on any thread during the job",
        frames.len()
    );
    assert_eq!(
        (frames.len(), held.iter().filter(|b| **b == PICTURE as u64).count()),
        (FRAMES, FRAMES),
        "{ID}: the decode writes {FRAMES} frames of 1920×1080 I420 ({PICTURE} B each): {reply}"
    );
    assert!(
        pictures <= held_pictures + 1,
        "{ID}: a decode of {FRAMES} frames at 1080p allocates {pictures} blocks of at least one picture ({bytes} B) where its output holds {held_pictures}: {} more, not at most one",
        pictures.saturating_sub(held_pictures)
    );
}
