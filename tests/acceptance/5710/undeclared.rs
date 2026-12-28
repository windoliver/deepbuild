use std::collections::BTreeMap;

use deep_gpu::device::{Backend, Device, Gpu};
use deep_gpu::encode::{Job, Pool};
use deep_gpu::render::{Determinism, Pass, RenderModule, Resolution, Target};
use deep_gpu::ring::SlotState;
use deep_gpu::surface::Path;
use deep_gpu::view::{Config, View};

struct HandsBackMore {
    epoch: Option<u64>,
    declared: Vec<String>,
    undeclared_at: BTreeMap<u64, String>,
}

fn geometry_pass(name: &str) -> Pass {
    Pass {
        name: name.into(),
        place: "geometry",
        order: 0,
        reads: Vec::new(),
        writes: vec!["slot"],
        keeps: Vec::new(),
        resolution: Resolution::Full,
        ns_per_px: 0.01,
        determinism: Determinism::SameMachine,
    }
}

fn clearing_job(target: &Target) -> Job {
    let view = target.view.clone();
    Box::new(move |encoder: &mut wgpu::CommandEncoder| {
        let _ = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: None,
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &view,
                resolve_target: None,
                depth_slice: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                    store: wgpu::StoreOp::Store,
                },
            })],
            ..Default::default()
        });
    }) as Job
}

impl RenderModule for HandsBackMore {
    fn name(&self) -> &'static str {
        "test.hands_back_more"
    }

    fn declared(&self) -> Vec<&'static str> {
        Vec::new()
    }

    fn passes(&self) -> Vec<Pass> {
        self.declared.iter().map(|n| geometry_pass(n)).collect()
    }

    fn build(&mut self, device: &Device) -> Result<(), String> {
        self.epoch = Some(device.epoch);
        Ok(())
    }

    fn built_on(&self) -> Option<u64> {
        self.epoch
    }

    fn layers(&mut self, _: &Device, target: &Target) -> Vec<(String, Job)> {
        let extra = self.undeclared_at.get(&target.frame).cloned();
        (self.declared.iter().cloned().chain(extra))
            .map(|name| (name, clearing_job(target)))
            .collect()
    }
}

fn view_handing_back(declared: &[&str], undeclared_at: &[(u64, &str)]) -> View {
    let gpu = Gpu::open(Backend::Noop).expect("the noop backend gives a device");
    let module = HandsBackMore {
        epoch: None,
        declared: declared.iter().map(|n| n.to_string()).collect(),
        undeclared_at: (undeclared_at.iter())
            .map(|(frame, name)| (*frame, name.to_string()))
            .collect(),
    };
    let config = Config {
        path: Path::Copy,
        slots: 3,
        size: [64, 32],
        upload_bytes_per_frame: 1 << 20,
    };
    View::new(gpu, config, Box::new(module), Pool::new(1)).expect("the view takes the declared passes")
}

fn refusal_of(view: &mut View, frame: u64) -> String {
    match view.render(frame) {
        Ok(_) => panic!("frame {frame} drew with a pass its module never declared"),
        Err(why) => why,
    }
}

fn assert_refused_naming(why: &str, name: &str) {
    assert!(
        why.starts_with("undeclared_pass") && why.contains(&format!("`{name}`")),
        "the frame is refused with undeclared_pass naming `{name}`; it said: {why}"
    );
}

#[test]
fn a_module_handing_back_an_operator_pass_it_never_declared_is_refused_naming_it_on_the_first_frame_5710_9da31b5d() {
    let mut view = view_handing_back(&["draw"], &[(0, "op.sneak")]);
    let why = refusal_of(&mut view, 0);
    assert_refused_naming(&why, "op.sneak");
    assert!(
        view.ui().states().iter().all(|s| *s == SlotState::Free),
        "the refused frame gives its slot back"
    );
}

#[test]
fn a_module_handing_back_an_undeclared_pass_after_frames_that_drew_is_refused_naming_it_5710_9da31b5d() {
    let mut view = view_handing_back(&["draw"], &[(3, "op.late")]);
    for frame in 0..3 {
        let drawn = (view.render(frame))
            .unwrap_or_else(|why| panic!("frame {frame} with only declared passes draws: {why}"))
            .unwrap_or_else(|| panic!("frame {frame} has a free slot"));
        assert!(view.wait_done(drawn.slot), "frame {frame} finishes");
        view.ui().retire();
    }
    let why = refusal_of(&mut view, 3);
    assert_refused_naming(&why, "op.late");
}
