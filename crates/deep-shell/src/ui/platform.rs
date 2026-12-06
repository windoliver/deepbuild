use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use accesskit_winit::{Adapter, Event as AccessEvent, WindowEvent as AccessRequest};
use winit::application::ApplicationHandler;
use winit::dpi::{LogicalPosition, LogicalSize};
use winit::event::{ElementState, MouseScrollDelta, StartCause, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy};
use winit::keyboard::{Key, ModifiersState, NamedKey};
use winit::window::{CursorIcon, Window as NativeWindow, WindowId as NativeId};

use super::access;
use super::app::App;
use super::events::{
    KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton, MouseDownEvent, MouseExitEvent,
    MouseMoveEvent, MouseUpEvent, PlatformInput, ScrollDelta, ScrollWheelEvent, TouchPhase,
};
use super::executor::Dispatcher;
use super::geometry::{point, px, size, Pixels, Point};
use super::keys::{Keystroke, Modifiers};
use super::render::Renderer;
use super::style::CursorStyle;
use super::window::WindowId;

pub enum Wake {
    Work,
    Access(AccessEvent),
}

impl From<AccessEvent> for Wake {
    fn from(event: AccessEvent) -> Wake {
        Wake::Access(event)
    }
}

pub struct Application {
    event_loop: EventLoop<Wake>,
    dispatcher: Dispatcher,
}

pub fn application() -> Application {
    Application::new()
}

impl Default for Application {
    fn default() -> Self {
        Application::new()
    }
}

impl Application {
    pub fn new() -> Application {
        let event_loop = EventLoop::<Wake>::with_user_event()
            .build()
            .expect("an event loop");
        event_loop.set_control_flow(ControlFlow::Wait);
        let threads = std::thread::available_parallelism().map_or(2, |n| n.get().clamp(2, 8));
        Application {
            event_loop,
            dispatcher: Dispatcher::real(threads),
        }
    }

    pub fn run(self, start: impl FnOnce(&mut App) + 'static) {
        let proxy = self.event_loop.create_proxy();
        let app = App::start(self.dispatcher.clone());
        let woken = Arc::new(Mutex::new(proxy.clone()));
        let wake = woken.clone();
        self.dispatcher.set_wake(move || {
            let _ = wake.lock().map(|p| p.send_event(Wake::Work));
        });
        let wake = proxy.clone();
        app.borrow_mut().on_wake(move || {
            let _ = wake.send_event(Wake::Work);
        });
        let mut shell = Shell {
            app,
            dispatcher: self.dispatcher,
            proxy,
            start: Some(Box::new(start)),
            gpu: None,
            natives: HashMap::new(),
            by_native: HashMap::new(),
        };
        self.event_loop
            .run_app(&mut shell)
            .expect("the event loop runs");
        shell.dispatcher.stop();
    }
}

struct Gpu {
    instance: wgpu::Instance,
    adapter: wgpu::Adapter,
    device: wgpu::Device,
    queue: wgpu::Queue,
}

struct Native {
    window: Arc<NativeWindow>,
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    retained: wgpu::Texture,
    renderer: Renderer,
    filled: bool,
    unshown: bool,
    access: Adapter,
    pointer: Point<Pixels>,
    pressed: Option<MouseButton>,
    modifiers: Modifiers,
    clicks: (Instant, Point<Pixels>, usize),
    cursor: CursorStyle,
}

type Start = Box<dyn FnOnce(&mut App)>;

struct Shell {
    app: Rc<RefCell<App>>,
    dispatcher: Dispatcher,
    proxy: EventLoopProxy<Wake>,
    start: Option<Start>,
    gpu: Option<Gpu>,
    natives: HashMap<WindowId, Native>,
    by_native: HashMap<NativeId, WindowId>,
}

fn retained(device: &wgpu::Device, config: &wgpu::SurfaceConfiguration) -> wgpu::Texture {
    device.create_texture(&wgpu::TextureDescriptor {
        label: Some("deep-shell retained frame"),
        size: wgpu::Extent3d {
            width: config.width,
            height: config.height,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: config.format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        view_formats: &[],
    })
}

fn cursor_icon(style: CursorStyle) -> CursorIcon {
    match style {
        CursorStyle::Arrow => CursorIcon::Default,
        CursorStyle::PointingHand => CursorIcon::Pointer,
        CursorStyle::IBeam => CursorIcon::Text,
        CursorStyle::ResizeLeftRight => CursorIcon::EwResize,
        CursorStyle::ResizeUpDown => CursorIcon::NsResize,
        CursorStyle::ResizeColumn => CursorIcon::ColResize,
        CursorStyle::ResizeRow => CursorIcon::RowResize,
        CursorStyle::OperationNotAllowed => CursorIcon::NotAllowed,
        CursorStyle::Crosshair => CursorIcon::Crosshair,
        CursorStyle::ClosedHand => CursorIcon::Grabbing,
        CursorStyle::OpenHand => CursorIcon::Grab,
    }
}

fn modifiers(state: ModifiersState) -> Modifiers {
    Modifiers {
        control: state.control_key(),
        alt: state.alt_key(),
        shift: state.shift_key(),
        platform: state.super_key(),
        function: false,
    }
}

fn named(key: NamedKey) -> Option<&'static str> {
    Some(match key {
        NamedKey::Enter => "enter",
        NamedKey::Escape => "escape",
        NamedKey::Backspace => "backspace",
        NamedKey::Delete => "delete",
        NamedKey::Tab => "tab",
        NamedKey::Space => "space",
        NamedKey::ArrowLeft => "left",
        NamedKey::ArrowRight => "right",
        NamedKey::ArrowUp => "up",
        NamedKey::ArrowDown => "down",
        NamedKey::Home => "home",
        NamedKey::End => "end",
        NamedKey::PageUp => "pageup",
        NamedKey::PageDown => "pagedown",
        NamedKey::Insert => "insert",
        NamedKey::F1 => "f1",
        NamedKey::F2 => "f2",
        NamedKey::F3 => "f3",
        NamedKey::F4 => "f4",
        NamedKey::F5 => "f5",
        NamedKey::F6 => "f6",
        NamedKey::F7 => "f7",
        NamedKey::F8 => "f8",
        NamedKey::F9 => "f9",
        NamedKey::F10 => "f10",
        NamedKey::F11 => "f11",
        NamedKey::F12 => "f12",
        _ => return None,
    })
}

pub fn keystroke(key: &Key, text: Option<&str>, modifiers: Modifiers) -> Option<Keystroke> {
    let (key, key_char) = match key {
        Key::Named(NamedKey::Space) => ("space".to_string(), Some(" ".to_string())),
        Key::Named(name) => (named(*name)?.to_string(), None),
        Key::Character(c) => (
            c.to_lowercase(),
            text.map(str::to_string).or_else(|| Some(c.to_string())),
        ),
        _ => return None,
    };
    let key_char = key_char.filter(|_| !modifiers.control && !modifiers.platform);
    Some(Keystroke {
        modifiers,
        key,
        key_char,
    })
}

impl Shell {
    fn gpu_for(&mut self, window: &Arc<NativeWindow>) -> Option<wgpu::Surface<'static>> {
        if self.gpu.is_none() {
            let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_with_display_handle(
                Box::new(window.clone()),
            ));
            let surface = instance.create_surface(window.clone()).ok()?;
            let adapter =
                pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
                    compatible_surface: Some(&surface),
                    ..Default::default()
                }))
                .ok()?;
            let (device, queue) =
                pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
                    label: Some("deep-shell"),
                    ..Default::default()
                }))
                .ok()?;
            self.gpu = Some(Gpu {
                instance,
                adapter,
                device,
                queue,
            });
            return Some(surface);
        }
        self.gpu.as_ref()?.instance.create_surface(window.clone()).ok()
    }

    fn open_natives(&mut self, event_loop: &ActiveEventLoop) {
        let pending: Vec<(WindowId, String, Option<super::geometry::Bounds<Pixels>>, bool)> = {
            let app = self.app.borrow();
            app.windows
                .iter()
                .filter(|(id, _)| !self.natives.contains_key(id))
                .filter_map(|(id, w)| {
                    let w = w.as_ref()?;
                    Some((*id, w.title().to_string(), Some(w.bounds()), w.is_visible()))
                })
                .collect()
        };
        for (id, title, bounds, shows) in pending {
            let mut attributes = NativeWindow::default_attributes()
                .with_title(title)
                .with_visible(false);
            if let Some(b) = bounds.filter(|b| b.size.width.0 > 0. && b.size.height.0 > 0.) {
                attributes = attributes
                    .with_inner_size(LogicalSize::new(b.size.width.0, b.size.height.0))
                    .with_position(LogicalPosition::new(b.origin.x.0, b.origin.y.0));
            }
            let Ok(window) = event_loop.create_window(attributes) else {
                continue;
            };
            let window = Arc::new(window);
            let access = Adapter::with_event_loop_proxy(event_loop, &window, self.proxy.clone());
            let Some(surface) = self.gpu_for(&window) else {
                continue;
            };
            let Some(gpu) = &self.gpu else { continue };
            let size = window.inner_size();
            let caps = surface.get_capabilities(&gpu.adapter);
            let format = caps
                .formats
                .iter()
                .copied()
                .find(|f| !f.is_srgb())
                .unwrap_or(caps.formats[0]);
            let Some(mut config) =
                surface.get_default_config(&gpu.adapter, size.width.max(1), size.height.max(1))
            else {
                continue;
            };
            config.format = format;
            config.usage = wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_DST;
            config.present_mode = wgpu::PresentMode::Fifo;
            config.desired_maximum_frame_latency = 2;
            surface.configure(&gpu.device, &config);
            let scale = window.scale_factor() as f32;
            let logical = size.to_logical::<f32>(f64::from(scale));
            self.app.borrow_mut().update_window(id, |w, _| {
                w.set_scale_factor(scale);
                w.resize(super::geometry::size(px(logical.width), px(logical.height)));
            });
            let native = Native {
                retained: retained(&gpu.device, &config),
                renderer: Renderer::new(&gpu.device, &gpu.queue, format),
                surface,
                config,
                filled: false,
                unshown: false,
                access,
                pointer: point(px(-1.), px(-1.)),
                pressed: None,
                modifiers: Modifiers::default(),
                clicks: (Instant::now(), point(px(0.), px(0.)), 0),
                cursor: CursorStyle::Arrow,
                window: window.clone(),
            };
            self.by_native.insert(window.id(), id);
            self.natives.insert(id, native);
            if shows {
                window.set_visible(true);
            }
            window.request_redraw();
        }
        let gone: Vec<WindowId> = {
            let app = self.app.borrow();
            self.natives
                .keys()
                .filter(|id| !app.windows.contains_key(id))
                .copied()
                .collect()
        };
        for id in gone {
            if let Some(native) = self.natives.remove(&id) {
                self.by_native.remove(&native.window.id());
            }
        }
    }

    fn settle(&mut self, event_loop: &ActiveEventLoop) {
        while self.dispatcher.run_foreground() {}
        self.app.borrow_mut().flush();
        self.open_natives(event_loop);
        let ids: Vec<WindowId> = self.natives.keys().copied().collect();
        for id in ids {
            if self.app.borrow_mut().window_needs_draw(id) {
                if let Some(native) = self.natives.get(&id) {
                    native.window.request_redraw();
                }
            }
        }
        if self.app.borrow().has_quit() {
            event_loop.exit();
            return;
        }
        let control = match self.dispatcher.next_timer() {
            Some(due) => {
                let now = self.dispatcher.now();
                ControlFlow::WaitUntil(Instant::now() + due.saturating_sub(now))
            }
            None => ControlFlow::Wait,
        };
        event_loop.set_control_flow(control);
    }

    fn draw(&mut self, id: WindowId) {
        let Some(gpu) = &self.gpu else { return };
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        let mut app = self.app.borrow_mut();
        let Some(frame) = app.draw_window(id) else {
            return;
        };
        let size = [native.config.width, native.config.height];
        let filled = native.filled;
        let drawn = app.update_window(id, |window, _| {
            let scale = window.scale_factor();
            native.renderer.upload_atlas(&window.text.atlas);
            let view = native.retained.create_view(&Default::default());
            let damage = filled.then_some(frame.damage.as_slice());
            native.renderer.draw(
                &view,
                size,
                scale,
                window.scene(),
                damage,
                super::color::transparent_black(),
            );
            let cursor = window.cursor_style();
            let title = window.title().to_string();
            let nodes = window.access_nodes().to_vec();
            (cursor, title, nodes, f64::from(scale))
        });
        drop(app);
        let Some((cursor, title, nodes, scale)) = drawn else {
            return;
        };
        native.filled = true;
        native.unshown = true;
        if cursor != native.cursor {
            native.cursor = cursor;
            native.window.set_cursor(cursor_icon(cursor));
        }
        native
            .access
            .update_if_active(|| access::tree(&title, &nodes, scale));
        present(gpu, native);
    }

    fn input(&mut self, id: WindowId, input: PlatformInput) {
        let mut app = self.app.borrow_mut();
        app.update_window(id, |window, cx| window.dispatch_event(input, cx));
        app.flush();
    }

    fn window_event(&mut self, id: WindowId, event: WindowEvent) {
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        native.access.process_event(&native.window, &event);
        let scale = native.window.scale_factor() as f32;
        let logical = |x: f64, y: f64| point(px(x as f32 / scale), px(y as f32 / scale));
        match event {
            WindowEvent::CloseRequested => {
                self.app.borrow_mut().remove_window(id);
                if let Some(native) = self.natives.remove(&id) {
                    self.by_native.remove(&native.window.id());
                }
            }
            WindowEvent::Resized(new) => {
                if let Some(gpu) = &self.gpu {
                    native.config.width = new.width.max(1);
                    native.config.height = new.height.max(1);
                    native.surface.configure(&gpu.device, &native.config);
                    native.retained = retained(&gpu.device, &native.config);
                    native.filled = false;
                }
                let l = new.to_logical::<f32>(f64::from(scale));
                self.app.borrow_mut().update_window(id, |w, _| {
                    w.resize(size(px(l.width), px(l.height)))
                });
                native.window.request_redraw();
            }
            WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                native.filled = false;
                self.app
                    .borrow_mut()
                    .update_window(id, |w, _| w.set_scale_factor(scale_factor as f32));
            }
            WindowEvent::RedrawRequested => self.draw(id),
            WindowEvent::Occluded(false) => {
                if native.unshown {
                    if let Some(gpu) = &self.gpu {
                        present(gpu, native);
                    }
                }
            }
            WindowEvent::ModifiersChanged(state) => {
                native.modifiers = modifiers(state.state());
                let modifiers = native.modifiers;
                self.input(
                    id,
                    PlatformInput::ModifiersChanged(ModifiersChangedEvent { modifiers }),
                );
            }
            WindowEvent::CursorMoved { position, .. } => {
                native.pointer = logical(position.x, position.y);
                let event = MouseMoveEvent {
                    position: native.pointer,
                    pressed_button: native.pressed,
                    modifiers: native.modifiers,
                };
                self.input(id, PlatformInput::MouseMove(event));
            }
            WindowEvent::CursorLeft { .. } => {
                let event = MouseExitEvent {
                    position: native.pointer,
                    pressed_button: native.pressed,
                    modifiers: native.modifiers,
                };
                native.pointer = point(px(-1.), px(-1.));
                self.input(id, PlatformInput::MouseExited(event));
            }
            WindowEvent::MouseInput { state, button, .. } => {
                let button = match button {
                    winit::event::MouseButton::Left => MouseButton::Left,
                    winit::event::MouseButton::Right => MouseButton::Right,
                    winit::event::MouseButton::Middle => MouseButton::Middle,
                    winit::event::MouseButton::Back => {
                        MouseButton::Navigate(super::events::NavigationDirection::Back)
                    }
                    winit::event::MouseButton::Forward => {
                        MouseButton::Navigate(super::events::NavigationDirection::Forward)
                    }
                    winit::event::MouseButton::Other(_) => return,
                };
                let position = native.pointer;
                let modifiers = native.modifiers;
                match state {
                    ElementState::Pressed => {
                        let (at, from, count) = native.clicks;
                        let near = (from.x - position.x).0.abs() < 4.
                            && (from.y - position.y).0.abs() < 4.;
                        let count = if near && at.elapsed() < Duration::from_millis(500) {
                            count + 1
                        } else {
                            1
                        };
                        native.clicks = (Instant::now(), position, count);
                        native.pressed = Some(button);
                        let event = MouseDownEvent {
                            button,
                            position,
                            modifiers,
                            click_count: count,
                            first_mouse: false,
                        };
                        self.input(id, PlatformInput::MouseDown(event));
                    }
                    ElementState::Released => {
                        native.pressed = None;
                        let event = MouseUpEvent {
                            button,
                            position,
                            modifiers,
                            click_count: native.clicks.2,
                        };
                        self.input(id, PlatformInput::MouseUp(event));
                    }
                }
            }
            WindowEvent::MouseWheel { delta, phase, .. } => {
                let delta = match delta {
                    MouseScrollDelta::LineDelta(x, y) => ScrollDelta::Lines(point(x, y)),
                    MouseScrollDelta::PixelDelta(p) => {
                        ScrollDelta::Pixels(logical(p.x, p.y))
                    }
                };
                let touch_phase = match phase {
                    winit::event::TouchPhase::Started => TouchPhase::Started,
                    winit::event::TouchPhase::Ended | winit::event::TouchPhase::Cancelled => {
                        TouchPhase::Ended
                    }
                    winit::event::TouchPhase::Moved => TouchPhase::Moved,
                };
                let event = ScrollWheelEvent {
                    position: native.pointer,
                    delta,
                    modifiers: native.modifiers,
                    touch_phase,
                };
                self.input(id, PlatformInput::ScrollWheel(event));
            }
            WindowEvent::KeyboardInput { event, .. } => {
                let Some(keystroke) = keystroke(
                    &event.logical_key,
                    event.text.as_deref(),
                    native.modifiers,
                ) else {
                    return;
                };
                let input = match event.state {
                    ElementState::Pressed => PlatformInput::KeyDown(KeyDownEvent {
                        keystroke,
                        is_held: event.repeat,
                        prefer_character_input: false,
                    }),
                    ElementState::Released => PlatformInput::KeyUp(KeyUpEvent { keystroke }),
                };
                self.input(id, input);
            }
            WindowEvent::Focused(focused) => {
                self.app
                    .borrow_mut()
                    .update_window(id, |w, _| w.set_active(focused));
            }
            _ => {}
        }
    }

    fn access_event(&mut self, event: AccessEvent) {
        let Some(id) = self.by_native.get(&event.window_id).copied() else {
            return;
        };
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        match event.window_event {
            AccessRequest::InitialTreeRequested => {
                let scale = native.window.scale_factor();
                let tree = self.app.borrow_mut().update_window(id, |w, _| {
                    access::tree(w.title(), w.access_nodes(), scale)
                });
                if let Some(tree) = tree {
                    native.access.update_if_active(|| tree);
                }
            }
            AccessRequest::ActionRequested(request) => {
                let mut app = self.app.borrow_mut();
                app.update_window(id, |window, cx| {
                    let Some(node) = access::node_at(window.access_nodes(), request.target_node)
                    else {
                        return;
                    };
                    let center = node.bounds.center();
                    match request.action {
                        accesskit::Action::Click => {
                            window.simulate_click(center, Modifiers::none(), cx)
                        }
                        accesskit::Action::Focus => {
                            if let Some(focus) = node.focus {
                                window.focus_id(focus);
                            }
                        }
                        _ => {}
                    }
                });
                app.flush();
            }
            AccessRequest::AccessibilityDeactivated => {}
        }
    }
}

fn present(gpu: &Gpu, native: &mut Native) {
    let surface = match native.surface.get_current_texture() {
        wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => t,
        wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
            native.surface.configure(&gpu.device, &native.config);
            return;
        }
        _ => return,
    };
    let mut encoder = gpu.device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_texture(
        native.retained.as_image_copy(),
        surface.texture.as_image_copy(),
        wgpu::Extent3d {
            width: native.config.width,
            height: native.config.height,
            depth_or_array_layers: 1,
        },
    );
    gpu.queue.submit([encoder.finish()]);
    native.window.pre_present_notify();
    gpu.queue.present(surface);
    native.unshown = false;
}

impl ApplicationHandler<Wake> for Shell {
    fn new_events(&mut self, event_loop: &ActiveEventLoop, cause: StartCause) {
        if matches!(cause, StartCause::Init) {
            if let Some(start) = self.start.take() {
                start(&mut self.app.borrow_mut());
                self.settle(event_loop);
            }
        }
    }

    fn resumed(&mut self, event_loop: &ActiveEventLoop) {
        if let Some(start) = self.start.take() {
            start(&mut self.app.borrow_mut());
        }
        self.settle(event_loop);
    }

    fn window_event(&mut self, event_loop: &ActiveEventLoop, native: NativeId, event: WindowEvent) {
        if let Some(id) = self.by_native.get(&native).copied() {
            self.window_event(id, event);
        }
        self.settle(event_loop);
    }

    fn user_event(&mut self, event_loop: &ActiveEventLoop, event: Wake) {
        match event {
            Wake::Work => {}
            Wake::Access(event) => self.access_event(event),
        }
        self.settle(event_loop);
    }

    fn about_to_wait(&mut self, event_loop: &ActiveEventLoop) {
        self.settle(event_loop);
    }
}
