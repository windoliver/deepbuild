mod common;

use common::{chain, gpu_passes_in, readings, view, warm_failures, ALL, PASSES, SIZE, STROKES};
use deep_effects_render::frame::{Effects, Planted};
use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::Job;
use deep_scene3d_render::{Post, PostFrame};

fn chains() -> Vec<&'static str> {
    PASSES.into_iter().chain([ALL]).collect()
}

#[test]
fn ac1_e50f6097_a_frame_after_the_first_with_values_and_views_held_makes_no_buffer_and_no_bind_group_for_each_pass() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let view = view(&device, SIZE);
    let mut failures = Vec::new();
    for name in chains() {
        let mut fx = chain(name, Planted::default());
        let made = readings(&device, &mut fx, &view, &[0.3; 4]);
        println!("PROOF #2656 counts {name}: {made:?}");
        failures.extend(warm_failures(name, &made));
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
    let raised = device.take_raised();
    assert!(raised.is_empty(), "the device raised: {raised:?}");
}

#[test]
fn ac2_3a6d1b72_with_the_camera_turning_each_pass_makes_nothing_and_writes_at_most_once_and_with_it_held_writes_nothing() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let view = view(&device, SIZE);
    let mut failures = Vec::new();
    for name in chains() {
        let mut fx = chain(name, Planted::default());
        let made = readings(&device, &mut fx, &view, &[0.0, 0.1, 0.2, 0.3, 0.3, 0.3]);
        println!("PROOF #2656 turning then held {name}: {made:?}");
        failures.extend(warm_failures(name, &made[..4]));
        let passes = gpu_passes_in(name);
        for (n, r) in made.iter().enumerate().take(4).skip(1) {
            if r.writes > passes {
                failures.push(format!(
                    "{name}: frame {n}, the camera turning, made {} queue writes for its {passes} passes",
                    r.writes
                ));
            }
        }
        for (n, r) in made.iter().enumerate().skip(4) {
            if (r.buffers, r.bind_groups, r.writes) != (0, 0, 0) {
                failures.push(format!(
                    "{name}: frame {n}, the camera held, made {} buffers, {} bind groups and {} queue writes",
                    r.buffers, r.bind_groups, r.writes
                ));
            }
        }
    }
    assert!(failures.is_empty(), "{}", failures.join("\n"));
}

struct OneUniformBufferEachFrame(Effects);

impl Post for OneUniformBufferEachFrame {
    fn shadows(&self) -> bool {
        self.0.shadows()
    }

    fn jobs(
        &mut self,
        device: &Device,
        frame: &PostFrame<'_>,
    ) -> (Vec<(String, Job)>, Option<wgpu::TextureView>) {
        let (mut jobs, out) = self.0.jobs(device, frame);
        let uniform = device.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("planted strokes uniform"),
            size: 80,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        jobs.push((STROKES.to_string(), Box::new(move |_: &mut wgpu::CommandEncoder| drop(uniform))));
        (jobs, out)
    }
}

#[test]
fn ac5_c6cc903c_a_planted_strokes_pass_making_one_uniform_buffer_a_frame_fails_the_first_criterion_naming_strokes() {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let device = gpu.device();
    let view = view(&device, SIZE);
    let mut planted = OneUniformBufferEachFrame(chain(STROKES, Planted::default()));
    let made = readings(&device, &mut planted, &view, &[0.3; 4]);
    println!("PROOF #2656 planted strokes: {made:?}");
    let failures = warm_failures(STROKES, &made);
    assert!(
        !failures.is_empty(),
        "the first criterion passes a strokes pass that makes one uniform buffer a frame: {made:?}"
    );
    assert!(
        failures
            .iter()
            .all(|f| f.starts_with("strokes: frame") && f.contains(" buffers and ")),
        "the first criterion's failures name another pass or no counts: {failures:?}"
    );
}
