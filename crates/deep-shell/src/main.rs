use std::sync::Arc;
use std::time::Instant;

use accesskit_winit::{Adapter, Event as AccessEvent, WindowEvent as AccessRequest};
use deep_shell::gpu::Gpu;
use deep_shell::paint::Text;
use deep_shell::{access, Row, Shell, ROW_HEIGHT};
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, MouseButton, MouseScrollDelta, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy};
use winit::window::{Window, WindowId};

struct App {
    started: Instant,
    proxy: EventLoopProxy<AccessEvent>,
    exit_after_first_frame: bool,
    log_frames: bool,
    window: Option<Arc<Window>>,
    access: Option<Adapter>,
    gpu: Option<Gpu>,
    shell: Shell,
    text: Text,
    pointer: (f32, f32),
    drawn: u64,
}

fn sessions() -> Vec<Row> {
    (0..1000)
        .map(|i| Row {
            id: i,
            title: format!("Session {:04}: fix the build", i + 1),
            state: if i % 7 == 0 { "waiting" } else { "running" }.into(),
        })
        .collect()
}

impl App {
    fn logical(&self, window: &Window) -> [f32; 2] {
        let size = window.inner_size();
        let scale = window.scale_factor() as f32;
        [size.width as f32 / scale, size.height as f32 / scale]
    }

    fn refresh_access(&mut self, scale: f64) {
        if let Some(access) = &mut self.access {
            let shell = &self.shell;
            access.update_if_active(|| access::tree(shell, scale));
        }
    }

    fn draw(&mut self, event_loop: &ActiveEventLoop, window: &Window) {
        let (Some(gpu), Some(frame)) = (&mut self.gpu, self.shell.take_frame()) else {
            return;
        };
        let scale = window.scale_factor() as f32;
        gpu.draw(&self.shell, &frame, &mut self.text, scale);
        gpu.show();
        self.drawn += 1;
        if self.log_frames {
            eprintln!(
                "frame {} views {:?} damage {:?}",
                self.drawn,
                frame.views(),
                frame.damage()
            );
        }
        if self.drawn == 1 {
            eprintln!(
                "first-frame-ms {:.1}",
                self.started.elapsed().as_secs_f64() * 1000.
            );
            if self.exit_after_first_frame {
                event_loop.exit();
            }
        }
    }
}

impl ApplicationHandler<AccessEvent> for App {
    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if self.window.is_some() {
            return;
        }
        let attributes = Window::default_attributes()
            .with_title("DeepBuild")
            .with_inner_size(LogicalSize::new(1100., 720.))
            .with_visible(false);
        let window = Arc::new(event_loop.create_window(attributes).expect("a window"));
        self.access = Some(Adapter::with_event_loop_proxy(
            event_loop,
            &window,
            self.proxy.clone(),
        ));
        let size = window.inner_size();
        self.shell.resize(self.logical(&window));
        self.gpu = Some(Gpu::new(window.clone(), [size.width, size.height]).expect("a GPU"));
        window.set_visible(true);
        window.request_redraw();
        self.window = Some(window);
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, _: WindowId, event: WindowEvent) {
        let Some(window) = self.window.clone() else {
            return;
        };
        if let Some(access) = &mut self.access {
            access.process_event(&window, &event);
        }
        let scale = window.scale_factor();
        match event {
            WindowEvent::CloseRequested => event_loop.exit(),
            WindowEvent::Resized(size) => {
                if let Some(gpu) = &mut self.gpu {
                    gpu.resize([size.width, size.height]);
                }
                self.shell.resize(self.logical(&window));
                self.refresh_access(scale);
            }
            WindowEvent::CursorMoved { position, .. } => {
                let at = (
                    position.x as f32 / scale as f32,
                    position.y as f32 / scale as f32,
                );
                self.pointer = at;
                self.shell.pointer_moved(at.0, at.1);
            }
            WindowEvent::CursorLeft { .. } => self.shell.pointer_left(),
            WindowEvent::MouseInput {
                state: ElementState::Pressed,
                button: MouseButton::Left,
                ..
            } => {
                self.shell.click(self.pointer.0, self.pointer.1);
                self.refresh_access(scale);
            }
            WindowEvent::MouseWheel { delta, .. } => {
                let dy = match delta {
                    MouseScrollDelta::LineDelta(_, y) => -y * ROW_HEIGHT * 3.,
                    MouseScrollDelta::PixelDelta(p) => -(p.y / scale) as f32,
                };
                self.shell.scroll_by(dy);
                self.refresh_access(scale);
            }
            WindowEvent::RedrawRequested => self.draw(event_loop, &window),
            WindowEvent::Occluded(false) => {
                if let Some(gpu) = self.gpu.as_mut().filter(|gpu| gpu.unshown()) {
                    gpu.show();
                }
            }
            _ => {}
        }
        if self.shell.needs_frame() {
            window.request_redraw();
        }
    }

    fn user_event(&mut self, _: &ActiveEventLoop, event: AccessEvent) {
        if event.window_event == AccessRequest::InitialTreeRequested {
            let scale = self.window.as_ref().map_or(1., |w| w.scale_factor());
            self.refresh_access(scale);
        }
    }
}

fn main() {
    let started = Instant::now();
    let event_loop = EventLoop::<AccessEvent>::with_user_event()
        .build()
        .expect("an event loop");
    event_loop.set_control_flow(ControlFlow::Wait);
    let mut app = App {
        started,
        proxy: event_loop.create_proxy(),
        exit_after_first_frame: std::env::var_os("DEEP_APP_EXIT_AFTER_FIRST_FRAME").is_some(),
        log_frames: std::env::var_os("DEEP_SHELL_LOG_FRAMES").is_some(),
        window: None,
        access: None,
        gpu: None,
        shell: Shell::new(sessions(), [1100., 720.]),
        text: Text::new(),
        pointer: (0., 0.),
        drawn: 0,
    };
    event_loop.run_app(&mut app).expect("the event loop runs");
}
