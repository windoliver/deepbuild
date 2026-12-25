#![cfg(target_os = "macos")]

use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::{Job, Pool};
use deep_gpu::failed::{claim, plant_next_submission, PlantedBuffer, Status};
use deep_gpu::render::{Determinism, Pass, RenderModule, Resolution, Target};
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, View};

struct Grouped {
    epoch: Option<u64>,
    fails_at: u64,
    beside_another_view: bool,
}

fn submit_one_that_fails(device: &Device, label: &str) {
    let buffer = PlantedBuffer {
        label: label.into(),
        statuses: vec![Status::Error],
    };
    plant_next_submission(device, &[buffer]);
    submit_one(device);
}

fn submit_one(device: &Device) {
    let group = device.device.create_command_encoder(&Default::default());
    device.queue.submit([group.finish()]);
}

impl RenderModule for Grouped {
    fn name(&self) -> &'static str {
        "test.grouped"
    }

    fn declared(&self) -> Vec<&'static str> {
        Vec::new()
    }

    fn passes(&self) -> Vec<Pass> {
        vec![Pass {
            name: "page".into(),
            place: "geometry",
            order: 0,
            reads: Vec::new(),
            writes: vec!["slot"],
            keeps: Vec::new(),
            resolution: Resolution::Full,
            ns_per_px: 0.01,
            determinism: Determinism::SameMachine,
        }]
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        self.epoch = Some(device.epoch);
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        self.epoch
    }

    fn layers(&mut self, device: &Device, target: &Target) -> Vec<(String, Job)> {
        match (target.frame == self.fails_at, self.beside_another_view) {
            (false, _) => submit_one(device),
            (true, false) => submit_one_that_fails(device, "group"),
            (true, true) => std::thread::scope(|other| {
                other.spawn(|| submit_one_that_fails(device, "another view's"));
            }),
        }
        let view = target.view.clone();
        let page = move |encoder: &mut wgpu::CommandEncoder| {
            let _ = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    resolve_target: None,
                    depth_slice: None,
                    ops: Default::default(),
                })],
                ..Default::default()
            });
        };
        vec![("page".into(), Box::new(page))]
    }
}

type Shown = (bool, Option<String>);

fn three_frames(beside_another_view: bool) -> ([Shown; 3], Vec<Option<String>>) {
    let gpu = Gpu::open(Backend::Gpu).expect("a GPU");
    let config = Config {
        path: Path::Copy,
        slots: 3,
        size: [64, 32],
        upload_bytes_per_frame: 1 << 20,
    };
    let module = Grouped {
        epoch: None,
        fails_at: 1,
        beside_another_view,
    };
    let mut view = View::new(gpu, config, Box::new(module), Pool::new(1)).expect("a view");
    let frames = [0, 1, 2].map(|frame| {
        let drawn = view.render(frame).expect("renders").expect("a free slot");
        view.wait_done(drawn.slot);
        let failed = view.failure(drawn.slot).and_then(|f| f.label.clone());
        let read = view.read(drawn.slot).is_some();
        view.ui().retire();
        (read, failed)
    });
    let left = claim(view.device(), |_| true);
    (frames, left.into_iter().map(|f| f.label).collect())
}

#[test]
fn a_frame_whose_group_failed_on_the_gpu_shows_nothing_and_the_next_one_draws() {
    let (frames, left) = three_frames(false);
    let failed = (false, Some("group".into()));
    assert_eq!(frames, [(true, None), failed, (true, None)]);
    assert_eq!(left, []);
}

#[test]
fn a_failure_of_another_view_during_a_frame_is_left_to_that_view() {
    let (frames, left) = three_frames(true);
    assert_eq!(frames, [(); 3].map(|()| (true, None)));
    assert_eq!(left, [Some("another view's".into())]);
}
