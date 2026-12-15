mod common;

use common::{chain, run, switch, view, PASSES, MIB, SIZE};
use deep_effects_render::frame::Planted;
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::memory::{allocated, drain};

fn held(device: &Device, pass: &str, frames_on: usize) -> u64 {
    let size = || {
        drain(device);
        allocated(device).expect("Metal reports what it holds")
    };
    let view = view(device, SIZE);
    let before = size();
    let mut fx = chain(pass, Planted::default());
    for k in 0..frames_on + 2 {
        switch(&mut fx, pass, k < frames_on);
        run(device, &mut fx, &view, 0.1 * k as f64);
    }
    size().saturating_sub(before)
}

fn mib(bytes: u64) -> f64 {
    bytes as f64 / MIB as f64
}

#[test]
#[cfg_attr(
    not(target_os = "macos"),
    ignore = "INCONCLUSIVE (platform): needs Metal, whose device reports what it holds; off macOS deep_gpu::memory::allocated reads nothing"
)]
fn ac4_542e03ba_a_pass_switched_off_for_two_frames_holds_within_1_mib_of_a_chain_that_never_ran_it() {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut failures = Vec::new();
    for pass in PASSES {
        let never = held(&device, pass, 0);
        let once = held(&device, pass, 2);
        println!(
            "PROOF #2656 held {pass}: {:.3} MiB after two frames on and two off, {:.3} MiB never on",
            mib(once),
            mib(never)
        );
        if once > never + MIB {
            failures.push(format!(
                "{pass}: switched off for two frames the chain holds {:.3} MiB, {:.3} MiB never having run it",
                mib(once),
                mib(never)
            ));
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}
