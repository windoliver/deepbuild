use deep_gpu::ring::{Mark, Ring};

const AC1: &str = "AC1 #3930.2611edb9";

fn two_slot_ring() -> Ring {
    let mut ring = Ring::new(2, [8, 8]);
    ring.record(true);
    ring
}

fn shown_frames(record: &[Mark]) -> Vec<u64> {
    record
        .iter()
        .filter_map(|mark| match *mark {
            Mark::Shown { frame, .. } => Some(frame),
            _ => None,
        })
        .collect()
}

#[test]
fn ac1_2611edb9_a_frame_signalled_done_after_a_newer_frame_is_on_screen_is_never_presented() {
    let mut ring = two_slot_ring();
    let (first, _) = ring.begin(1).expect("frame 1 takes a free slot");
    let (second, _) = ring.begin(2).expect("frame 2 takes a free slot");
    ring.gpu_done(second);
    let (_, on_screen) = ring.latch().expect("frame 2 is latched");
    assert_eq!(on_screen, 2, "{AC1}: frame 2 is the first frame on screen");

    ring.gpu_done(first);
    let (_, after_late_done) = ring.latch().expect("a frame stays on screen");
    assert_eq!(
        after_late_done, 2,
        "{AC1}: with frame 2 on screen, latching after frame 1 is signalled done presented frame {after_late_done}"
    );

    let (third, _) = ring
        .begin(3)
        .unwrap_or_else(|| panic!("{AC1}: frame 3 was skipped after frame 1 was refused"));
    ring.gpu_done(third);
    let (_, newest) = ring.latch().expect("a frame stays on screen");
    assert_eq!(newest, 3, "{AC1}: frame 3 is presented after frame 2");

    let shown = shown_frames(&ring.take_record());
    assert!(
        shown.windows(2).all(|pair| pair[0] <= pair[1]),
        "{AC1}: the fence record presents frames in the order {shown:?}"
    );
}

#[test]
fn ac1_2611edb9_frames_signalled_done_in_order_are_each_presented_in_turn() {
    let mut ring = two_slot_ring();
    for frame in 1..=10u64 {
        let (slot, _) = ring
            .begin(frame)
            .unwrap_or_else(|| panic!("{AC1}: frame {frame} was skipped"));
        ring.gpu_done(slot);
        let (shown_slot, shown) = ring.latch().expect("a frame is on screen");
        assert_eq!(shown, frame, "{AC1}: frame {frame} is presented once done");
        ring.sampled(shown_slot, frame);
        ring.completed(frame, 0);
    }
    assert_eq!(
        shown_frames(&ring.take_record()),
        (1..=10).collect::<Vec<u64>>(),
        "{AC1}: each frame is presented once, in order"
    );
}
