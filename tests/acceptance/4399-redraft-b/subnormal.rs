use deep_canvas_media::reverb::{Reverb, Spec, State};

fn word(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(bytes[at..at + 4].try_into().unwrap())
}

fn delay_lines_and_stores(state: &State) -> Vec<(f32, Vec<f32>)> {
    let bytes = state.to_bytes();
    let lines = word(&bytes, 0) as usize + word(&bytes, 4) as usize;
    let mut at = 8;
    let mut out = Vec::new();
    for _ in 0..lines {
        let len = word(&bytes, at) as usize;
        let store = f32::from_bits(word(&bytes, at + 8));
        let buf = (0..len)
            .map(|k| f32::from_bits(word(&bytes, at + 12 + 4 * k)))
            .collect();
        out.push((store, buf));
        at += 12 + 4 * len;
    }
    assert_eq!(at, bytes.len());
    out
}

#[test]
fn ac1_64b32e35_reverb_impulse_then_five_seconds_of_silence_leaves_no_subnormal_in_output_delay_lines_or_stores(
) {
    let rate = 44_100;
    let mut reverb = Reverb::new(
        Spec {
            decay: 0.2,
            size: 1.0,
            damping: 0.5,
            mix: 0.5,
        },
        rate,
    );
    let mut signal = vec![0f32; 2 * (1 + 5 * rate as usize)];
    signal[0] = 1.0;
    signal[1] = 1.0;
    let mut output = 0;
    let mut held = 0;
    let mut lines = 0;
    for block in signal.chunks_mut(2 * 1_024) {
        reverb.process(block);
        output += block.iter().filter(|x| x.is_subnormal()).count();
        let state = delay_lines_and_stores(&reverb.state);
        lines = state.len();
        held += state
            .iter()
            .map(|(store, buf)| {
                buf.iter().filter(|x| x.is_subnormal()).count() + store.is_subnormal() as usize
            })
            .sum::<usize>();
    }
    assert_eq!(lines, 24);
    assert!(signal.iter().any(|x| *x != 0.0));
    assert_eq!(
        (output, held),
        (0, 0),
        "subnormal values in (output samples, delay lines and stores)"
    );
}
