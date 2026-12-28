use std::sync::mpsc;
use std::sync::Arc;
use std::time::{Duration, Instant};

use deep_gpu::device::Device;
use deep_gpu::surface::{allocate, Handoff, Path, Shown, FORMAT};
use deep_shell::ui::gpu_surfaces::{set_hook, Event};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, canvas, device, div, point, px, rgb, size, App, Bounds, Context, Dispatcher, Hsla,
    Offscreen, Paint, Pixels, Primitive, Window, WindowBounds, WindowOptions,
};
use deep_shell::Band;

const WIDTH: u32 = 80;
const HEIGHT: u32 = 60;
const SLOT: [u32; 2] = [48, 32];
const SLOT_COLOR: [u8; 4] = [0x33, 0x66, 0xCC, 0xFF];
const RED: [u8; 4] = [0xD0, 0x20, 0x20, 0xFF];
const WHITE: [u8; 4] = [0xFF, 0xFF, 0xFF, 0xFF];

struct Shows {
    slot: Shown,
}

impl Render for Shows {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let slot = self.slot.clone();
        div()
            .size_full()
            .bg(rgb(0xFFFFFF))
            .child(
                canvas(
                    |_, _, _| {},
                    move |_, _, window, _| {
                        let at = bounds(
                            point(px(8.), px(8.)),
                            size(px(SLOT[0] as f32), px(SLOT[1] as f32)),
                        );
                        window.paint_surface(at, &slot);
                    },
                )
                .size_full(),
            )
            .child(
                div()
                    .absolute()
                    .left(px(40.))
                    .top(px(24.))
                    .size(px(30.))
                    .bg(rgb(0xD02020)),
            )
    }
}

fn filled_slot(device: &Device, color: wgpu::Color) -> Box<dyn Handoff> {
    let slot = allocate(device, Path::ZeroCopy, SLOT).expect("a slot on the app's device");
    let mut encoder = device.device.create_command_encoder(&Default::default());
    encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: None,
        color_attachments: &[Some(wgpu::RenderPassColorAttachment {
            view: slot.target(),
            depth_slice: None,
            resolve_target: None,
            ops: wgpu::Operations {
                load: wgpu::LoadOp::Clear(color),
                store: wgpu::StoreOp::Store,
            },
        })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
        multiview_mask: None,
    });
    wgpu::Queue::submit(&device.queue, [encoder.finish()]);
    slot
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * WIDTH + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

#[test]
fn a_slot_on_the_apps_device_shows_its_pixels_at_its_bounds_under_what_paints_after_it() {
    let gpu = device::gpu().expect("the app's GPU");
    let device = gpu.device();
    let slot = filled_slot(
        &device,
        wgpu::Color {
            r: 0.2,
            g: 0.4,
            b: 0.8,
            a: 1.0,
        },
    );
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(WIDTH as f32), px(HEIGHT as f32)),
        ))),
        ..WindowOptions::default()
    };
    let shown = slot.shown();
    let handle = cx
        .open_window(options, move |_, cx| cx.new(|_| Shows { slot: shown }))
        .expect("a window");
    cx.draw_window(handle.window_id()).expect("the first frame");
    let mut offscreen = Offscreen::on(&device.device, &device.queue, [WIDTH, HEIGHT]);
    cx.update_window(handle.window_id(), |window, _| {
        offscreen.render(window.scene(), 1., &window.text.atlas, rgb(0xFFFFFF).into())
    });
    let image = offscreen.read();

    assert_eq!(pixel(&image, 20, 20), SLOT_COLOR, "inside the slot");
    assert_eq!(pixel(&image, 8, 8), SLOT_COLOR, "the slot's first texel");
    assert_eq!(pixel(&image, 55, 20), SLOT_COLOR, "the slot's last column");
    assert_eq!(pixel(&image, 56, 20), WHITE, "right of the slot");
    assert_eq!(pixel(&image, 20, 40), WHITE, "below the slot");
    assert_eq!(pixel(&image, 4, 4), WHITE, "above and left of the slot");
    assert_eq!(
        pixel(&image, 50, 34),
        RED,
        "the box painted after the slot covers it"
    );
}

#[test]
fn a_frame_that_samples_a_slot_reports_it_complete_only_once_the_gpu_finished_it() {
    let side = 4096u32;
    let mut offscreen = Offscreen::new([side, side]).expect("a GPU adapter");
    let device = offscreen.renderer.device().clone();
    let texture = device.create_texture(&wgpu::TextureDescriptor {
        label: None,
        size: wgpu::Extent3d {
            width: 64,
            height: 64,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: FORMAT,
        usage: wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    });
    let slot = Shown::new(&texture);
    let whole = bounds(
        point(px(0.), px(0.)),
        size(px(side as f32), px(side as f32)),
    );
    let veil: Hsla = rgb(0x808080).into();
    let mut scene = vec![primitive(
        whole,
        Paint::Surface {
            id: slot.id(),
            view: slot.view().clone(),
        },
    )];
    scene.extend((0..200).map(|_| {
        primitive(
            whole,
            Paint::Quad {
                background: Hsla { a: 0.1, ..veil },
                gradient: None,
                border_color: veil,
                border: Default::default(),
                radii: Default::default(),
            },
        )
    }));

    let (tx, rx) = mpsc::channel();
    let id = slot.id();
    set_hook(Some(Arc::new(move |event| {
        let _ = tx.send(event);
    })));
    offscreen.render(&scene, 1., &deep_text::Atlas::new(), rgb(0xFFFFFF).into());

    let frame = loop {
        match rx.recv_timeout(Duration::from_secs(10)) {
            Ok(Event::Encoded { frame, surfaces }) if surfaces.contains(&id) => {
                assert_eq!(surfaces, vec![id]);
                break frame;
            }
            Ok(Event::Completed { .. }) | Ok(Event::Encoded { .. }) => {}
            Err(e) => panic!("the frame never named the slot it samples: {e}"),
        }
    };
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        let _ = device.poll(wgpu::PollType::Poll);
        match rx.recv_timeout(Duration::from_micros(50)) {
            Ok(Event::Completed { frame: f, .. }) if f == frame => break,
            Ok(_) => {}
            Err(_) if Instant::now() < deadline => {}
            Err(e) => panic!("the frame that sampled the slot never completed: {e}"),
        }
    }
    let idle = device
        .poll(wgpu::PollType::Poll)
        .is_ok_and(|s| s.is_queue_empty());
    set_hook(None);
    assert!(
        idle,
        "the frame was reported complete while the GPU still had it"
    );
}

fn primitive(at: Bounds<Pixels>, paint: Paint) -> Primitive {
    Primitive {
        band: Band::Canvas,
        bounds: at,
        clip: at,
        paint,
        private: false,
    }
}
