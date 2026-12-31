use std::cell::RefCell;
use std::collections::{HashMap, VecDeque};
use std::rc::Rc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use winit::application::ApplicationHandler;
use winit::cursor::CursorIcon;
use winit::dpi::{LogicalPosition, LogicalSize};
use winit::event::{
    ElementState, MouseButton as NativeButton, MouseScrollDelta, StartCause, SurfaceSizeWriter,
    WindowEvent,
};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy};
use winit::keyboard::{Key, KeyCode, ModifiersState, NamedKey, PhysicalKey};
use winit::monitor::MonitorHandle;
use winit::raw_window_handle::HasWindowHandle;
use winit::window::{
    Theme, Window as NativeWindow, WindowAttributes, WindowId as NativeId, WindowLevel,
};

use deep_gpu::counted::CountedView as _;

use super::access;
use super::access_adapter::{AccessEvent, AccessRequest, Adapter};
use super::app::App;
use super::display::PlatformDisplay;
use super::events::{
    Capslock, KeyDownEvent, KeyUpEvent, ModifiersChangedEvent, MouseButton, MouseDownEvent,
    MouseExitEvent, MouseMoveEvent, MouseUpEvent, PlatformInput, ScrollDelta, ScrollWheelEvent,
    Shifts, TouchPhase,
};
use super::executor::Dispatcher;
use super::geometry::{point, px, size, size as size_of, Bounds, Pixels, Point};
use super::gpu_ledger::Submission;
use super::held::{texture_bytes, Held, Holder};
use super::keys::{Keystroke, Modifiers};
use super::observe::WindowAppearance;
use super::render::Renderer;
use super::requests::WindowRequest;
use super::scene::{ImageFrame, Paint};
use super::style::CursorStyle;
use super::window::{DisplayId, WindowId, WindowKind, WindowOptions};

pub use super::headless::current_headless_renderer;

pub enum Wake {
    Work,
    Menu(usize),
    Access(AccessEvent),
    Frame(WindowId),
}

#[derive(Clone)]
struct Waker {
    queue: Arc<Mutex<VecDeque<Wake>>>,
    proxy: EventLoopProxy,
}

impl Waker {
    fn send(&self, wake: Wake) {
        if let Ok(mut queue) = self.queue.lock() {
            queue.push_back(wake);
        }
        self.proxy.wake_up();
    }

    fn take_into(&self, into: &mut Vec<Wake>) {
        if let Ok(mut queue) = self.queue.lock() {
            into.extend(queue.drain(..));
        }
    }
}

pub struct Application {
    event_loop: EventLoop,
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
        let event_loop = EventLoop::new().expect("an event loop");
        event_loop.set_control_flow(ControlFlow::Wait);
        let threads = std::thread::available_parallelism().map_or(2, |n| n.get().clamp(2, 8));
        Application {
            event_loop,
            dispatcher: Dispatcher::real(threads),
        }
    }

    pub fn on_open_urls(&self, opened: impl FnMut(Vec<String>) + 'static) {
        #[cfg(target_os = "macos")]
        open_urls::listen(Box::new(opened));
        #[cfg(not(target_os = "macos"))]
        drop(opened);
    }

    pub fn run(self, start: impl FnOnce(&mut App) + 'static) {
        super::test::frame_counts::record(false);
        let waker = Waker {
            queue: Arc::new(Mutex::new(VecDeque::new())),
            proxy: self.event_loop.create_proxy(),
        };
        let app = App::start(self.dispatcher.clone());
        app.borrow_mut().system_clipboard = true;
        let wake = waker.clone();
        self.dispatcher.set_wake(move || wake.send(Wake::Work));
        #[cfg(target_os = "macos")]
        {
            let chosen = waker.clone();
            super::menu::mac::on_choose(move |index| chosen.send(Wake::Menu(index)));
        }
        let wake = waker.clone();
        app.borrow_mut().on_wake(move || wake.send(Wake::Work));
        let dispatcher = self.dispatcher.clone();
        let shell = Shell {
            app,
            dispatcher: self.dispatcher,
            waker,
            start: Some(Box::new(start)),
            gpu: None,
            natives: HashMap::new(),
            by_native: HashMap::new(),
            menu_actions: Vec::new(),
            active: None,
            window_ids: Vec::new(),
            wakes: Vec::new(),
        };
        self.event_loop.run_app(shell).expect("the event loop runs");
        dispatcher.stop();
    }
}

struct Gpu {
    app: Arc<deep_gpu::device::Gpu>,
    instance: wgpu::Instance,
    adapter: wgpu::Adapter,
    device: Arc<deep_gpu::device::Device>,
}

struct Native {
    window: Arc<dyn NativeWindow>,
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    retained: wgpu::Texture,
    retained_view: wgpu::TextureView,
    held: [Held; 2],
    see_through: Option<wgpu::CompositeAlphaMode>,
    renderer: Renderer,
    filled: bool,
    unshown: bool,
    access: Adapter,
    pointer: Point<Pixels>,
    pressed: Option<MouseButton>,
    modifiers: Modifiers,
    capslock: Capslock,
    shifts: Shifts,
    clicks: (Instant, Point<Pixels>, usize),
    cursor: CursorStyle,
    last_frame: Option<Instant>,
    display: Duration,
    #[cfg(target_os = "macos")]
    link: Option<super::frame_link::Link>,
}

type Start = Box<dyn FnOnce(&mut App)>;

struct Shell {
    app: Rc<RefCell<App>>,
    dispatcher: Dispatcher,
    waker: Waker,
    start: Option<Start>,
    gpu: Option<Gpu>,
    natives: HashMap<WindowId, Native>,
    by_native: HashMap<NativeId, WindowId>,
    menu_actions: Vec<Box<dyn super::keys::Action>>,
    active: Option<WindowId>,
    window_ids: Vec<WindowId>,
    wakes: Vec<Wake>,
}

fn retained(
    device: &deep_gpu::counted::Wgpu,
    config: &wgpu::SurfaceConfiguration,
) -> wgpu::Texture {
    super::render::texture(
        device,
        "deep-shell retained frame",
        [config.width, config.height],
        config.format,
        wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
    )
}

fn held(config: &wgpu::SurfaceConfiguration) -> [Held; 2] {
    let size = [config.width, config.height];
    let drawables = u64::from(config.desired_maximum_frame_latency) + 1;
    [
        Held::texture(Holder::Frames, size, 1, config.format),
        Held::new(
            Holder::Drawables,
            drawables,
            drawables * texture_bytes(size, 1, config.format),
        ),
    ]
}

fn configure(
    surface: &wgpu::Surface<'static>,
    device: &wgpu::Device,
    config: &wgpu::SurfaceConfiguration,
) {
    surface.configure(device, config);
    #[cfg(target_os = "macos")]
    if super::layer_colorspace::untagged() {
        if let Some(hal) = unsafe { surface.as_hal::<wgpu::hal::api::Metal>() } {
            hal.render_layer().lock().setColorspace(None);
        }
    }
}

fn read_back(
    device: &wgpu::Device,
    queue: &wgpu::Queue,
    texture: &wgpu::Texture,
) -> Option<ImageFrame> {
    let (w, h) = (texture.width(), texture.height());
    let row =
        (w * 4).div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
    let buffer = device.create_buffer(&wgpu::BufferDescriptor {
        label: Some("deep-shell frame read"),
        size: u64::from(row * h),
        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    encoder.copy_texture_to_buffer(
        texture.as_image_copy(),
        wgpu::TexelCopyBufferInfo {
            buffer: &buffer,
            layout: wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(row),
                rows_per_image: Some(h),
            },
        },
        texture.size(),
    );
    super::gpu_ledger::submit(queue, Submission::ReadBack, encoder.finish(), |_| {});
    deep_gpu::readback::submit_to_host(device, queue);
    let slice = buffer.slice(..);
    slice.map_async(wgpu::MapMode::Read, |_| {});
    deep_gpu::wait::poll(device, "deep-shell window read-back").ok()?;
    let mut bgra: Vec<u8> = {
        let data = slice.get_mapped_range().ok()?;
        data.chunks_exact(row as usize)
            .take(h as usize)
            .flat_map(|r| r[..(w * 4) as usize].iter().copied())
            .collect()
    };
    if matches!(
        texture.format(),
        wgpu::TextureFormat::Rgba8Unorm | wgpu::TextureFormat::Rgba8UnormSrgb
    ) {
        deep_gpu::surface::swap_red_blue(&mut bgra);
    }
    Some(ImageFrame::new(w, h, bgra))
}

fn attributes(title: &str, options: &WindowOptions) -> WindowAttributes {
    let mut attributes = WindowAttributes::default()
        .with_title(title)
        .with_visible(false)
        .with_active(options.focus);
    if let Some(bounds) = options.window_bounds {
        let b = bounds.get_bounds();
        if b.size.width.0 > 0. && b.size.height.0 > 0. {
            attributes = attributes
                .with_surface_size(LogicalSize::new(b.size.width.0, b.size.height.0))
                .with_position(LogicalPosition::new(b.origin.x.0, b.origin.y.0));
        }
    }
    if let Some(min) = options.window_min_size {
        attributes = attributes.with_min_surface_size(LogicalSize::new(min.width.0, min.height.0));
    }
    if options.kind == WindowKind::PopUp {
        attributes = attributes
            .with_decorations(false)
            .with_window_level(WindowLevel::AlwaysOnTop);
    }
    #[cfg(target_os = "macos")]
    if options
        .titlebar
        .as_ref()
        .is_some_and(|t| t.appears_transparent)
    {
        use winit::platform::macos::WindowAttributesMacOS;
        attributes = attributes.with_platform_attributes(Box::new(
            WindowAttributesMacOS::default()
                .with_titlebar_transparent(true)
                .with_title_hidden(true)
                .with_fullsize_content_view(true),
        ));
    }
    attributes
}

fn appearance(theme: Theme) -> WindowAppearance {
    match theme {
        Theme::Dark => WindowAppearance::Dark,
        Theme::Light => WindowAppearance::Light,
    }
}

fn cursor_icon(style: CursorStyle) -> CursorIcon {
    match style {
        CursorStyle::Arrow => CursorIcon::Default,
        CursorStyle::IBeam => CursorIcon::Text,
        CursorStyle::ResizeColumn => CursorIcon::ColResize,
    }
}

fn modifiers(state: ModifiersState) -> Modifiers {
    Modifiers {
        control: state.control_key(),
        alt: state.alt_key(),
        shift: state.shift_key(),
        platform: state.meta_key(),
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

fn shifted(was: Shifts, key: PhysicalKey, down: bool) -> Option<Shifts> {
    match key {
        PhysicalKey::Code(KeyCode::ShiftLeft) => Some(Shifts { left: down, ..was }),
        PhysicalKey::Code(KeyCode::ShiftRight) => Some(Shifts { right: down, ..was }),
        _ => None,
    }
}

pub fn keystroke(key: &Key, text: Option<&str>, modifiers: Modifiers) -> Option<Keystroke> {
    let (key, key_char) = match key {
        Key::Character(c) if c == " " => ("space".to_string(), Some(" ".to_string())),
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
    fn gpu_for(&mut self, window: &Arc<dyn NativeWindow>) -> Option<wgpu::Surface<'static>> {
        if self.gpu.is_none() {
            let app = super::device::gpu().ok()?;
            let seam = app.seam()?;
            self.gpu = Some(Gpu {
                instance: seam.instance.clone(),
                adapter: seam.raw.clone(),
                device: app.device(),
                app,
            });
        }
        self.gpu
            .as_ref()?
            .instance
            .create_surface(window.clone())
            .ok()
    }

    fn recover(&mut self) {
        let Some(gpu) = &mut self.gpu else { return };
        let Ok(device) = gpu.app.recover() else {
            return;
        };
        if device.epoch == gpu.device.epoch {
            return;
        }
        gpu.device = device;
        for native in self.natives.values_mut() {
            native.renderer =
                Renderer::new(&gpu.device.device, &gpu.device.queue, native.config.format);
            configure(&native.surface, &gpu.device.device, &native.config);
            native.retained = retained(&gpu.device.device, &native.config);
            native.retained_view = native.retained.counted_view(&Default::default());
            native.filled = false;
        }
    }

    fn open_natives(&mut self, event_loop: &dyn ActiveEventLoop) {
        let pending: Vec<(WindowId, String, WindowOptions)> = {
            let app = self.app.borrow();
            app.windows
                .iter()
                .filter(|(id, _)| !self.natives.contains_key(id))
                .filter_map(|(id, w)| {
                    let w = w.as_ref()?;
                    Some((*id, w.title().to_string(), w.options.clone()))
                })
                .collect()
        };
        for (id, title, options) in pending {
            let attributes = attributes(&title, &options);
            let Ok(window) = event_loop.create_window(attributes) else {
                continue;
            };
            let window: Arc<dyn NativeWindow> = Arc::from(window);
            let Ok(raw) = window.window_handle().map(|h| h.as_raw()) else {
                continue;
            };
            let waker = self.waker.clone();
            let access = Adapter::new(raw, id, move |event| waker.send(Wake::Access(event)));
            let Some(surface) = self.gpu_for(&window) else {
                continue;
            };
            let Some(gpu) = &self.gpu else { continue };
            let size = window.surface_size();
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
            if caps
                .color_spaces(format)
                .contains(wgpu::SurfaceColorSpaces::SRGB)
            {
                config.color_space = wgpu::SurfaceColorSpace::Srgb;
            }
            let see_through = [
                wgpu::CompositeAlphaMode::PreMultiplied,
                wgpu::CompositeAlphaMode::PostMultiplied,
            ]
            .into_iter()
            .find(|mode| caps.alpha_modes.contains(mode));
            configure(&surface, &gpu.device.device, &config);
            let scale = window.scale_factor() as f32;
            let logical = size.to_logical::<f32>(f64::from(scale));
            let theme = window.theme().unwrap_or(Theme::Light);
            let display = window.current_monitor().map(|m| monitor_id(&m));
            self.app.borrow_mut().update_window(id, |w, cx| {
                w.native_handle = Some(raw);
                w.set_appearance(appearance(theme), cx);
                w.set_display(display, cx);
                w.set_scale_factor(scale);
                w.resize(super::geometry::size(px(logical.width), px(logical.height)));
            });
            let kept = retained(&gpu.device.device, &config);
            let native = Native {
                retained_view: kept.counted_view(&Default::default()),
                retained: kept,
                held: held(&config),
                see_through,
                renderer: Renderer::new(&gpu.device.device, &gpu.device.queue, format),
                surface,
                config,
                filled: false,
                unshown: false,
                access,
                pointer: point(px(-1.), px(-1.)),
                pressed: None,
                modifiers: Modifiers::default(),
                capslock: Capslock::default(),
                shifts: Shifts::default(),
                clicks: (Instant::now(), point(px(0.), px(0.)), 0),
                cursor: CursorStyle::Arrow,
                last_frame: None,
                display: display_interval(window.as_ref()),
                #[cfg(target_os = "macos")]
                link: frame_link(raw, &self.waker, id),
                window: window.clone(),
            };
            self.by_native.insert(window.id(), id);
            self.natives.insert(id, native);
            if options.show {
                window.set_visible(true);
                if options.focus {
                    window.focus_window();
                }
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

    fn settle(&mut self, event_loop: &dyn ActiveEventLoop) {
        while self.dispatcher.run_foreground() {}
        self.app.borrow_mut().flush();
        let menus = self.app.borrow_mut().menus.take();
        if let Some(menus) = menus {
            self.install_menus(&menus);
        }
        self.open_natives(event_loop);
        self.carry_out_requests();
        let ids = self.take_window_ids();
        for id in &ids {
            let tree = self
                .app
                .borrow_mut()
                .update_window(*id, |w, _| w.unseen.tree.take())
                .flatten();
            if let (Some(tree), Some(native)) = (tree, self.natives.get_mut(id)) {
                native.access.update_if_active(|| tree);
            }
        }
        let now = Instant::now();
        let mut paced: Option<Instant> = None;
        #[cfg(target_os = "macos")]
        let mut restarted = Vec::new();
        for &id in &ids {
            let needs = self.app.borrow_mut().window_needs_draw(id);
            if needs {
                super::frame_log::arm(id);
            }
            if !needs && !super::frame_link::wants_present(id) {
                continue;
            }
            let Some(native) = self.natives.get(&id) else {
                continue;
            };
            #[cfg(target_os = "macos")]
            if let Some(link) = native
                .link
                .as_ref()
                .filter(|_| native.window.is_visible() != Some(false))
            {
                let waker = self
                    .app
                    .borrow_mut()
                    .update_window(id, |w, _| !w.next_frame.is_empty())
                    .unwrap_or(false);
                if (waker || !super::frame_link::ignores_schedule_frame()) && link.resume() {
                    restarted.push(id);
                }
                continue;
            }
            if !needs {
                continue;
            }
            let display = native.display;
            let interval = self
                .app
                .borrow_mut()
                .update_window(id, |w, _| w.frame_interval(display))
                .unwrap_or(display);
            let due = native.last_frame.map_or(now, |last| last + interval);
            if due <= now {
                native.window.request_redraw();
            } else {
                paced = Some(paced.map_or(due, |p| p.min(due)));
            }
        }
        self.window_ids = ids;
        #[cfg(target_os = "macos")]
        for id in restarted {
            self.frame(id);
        }
        if self.app.borrow().has_quit() {
            event_loop.exit();
            return;
        }
        let timer = self
            .dispatcher
            .next_timer()
            .map(|due| Instant::now() + due.saturating_sub(self.dispatcher.now()));
        let control = match (timer, paced) {
            (Some(a), Some(b)) => ControlFlow::WaitUntil(a.min(b)),
            (Some(at), None) | (None, Some(at)) => ControlFlow::WaitUntil(at),
            (None, None) => ControlFlow::Wait,
        };
        event_loop.set_control_flow(control);
    }

    fn close(&mut self, id: WindowId) {
        self.app.borrow_mut().remove_window(id);
        if let Some(native) = self.natives.remove(&id) {
            self.by_native.remove(&native.window.id());
        }
    }

    fn take_window_ids(&mut self) -> Vec<WindowId> {
        let mut ids = std::mem::take(&mut self.window_ids);
        ids.clear();
        ids.extend(self.natives.keys().copied());
        ids
    }

    fn carry_out_requests(&mut self) {
        let ids = self.take_window_ids();
        for &id in &ids {
            let asked = self.app.borrow_mut().update_window(id, |w, _| {
                (std::mem::take(&mut *w.requests.borrow_mut()), w.removed)
            });
            let Some((requests, removed)) = asked else {
                continue;
            };
            if removed {
                self.close(id);
                continue;
            }
            let Some(native) = self.natives.get(&id) else {
                continue;
            };
            let mut scales = Vec::new();
            for request in requests {
                match request {
                    WindowRequest::DisplayScale(scale) => scales.push(scale),
                    WindowRequest::Activate => native.window.focus_window(),
                    WindowRequest::Minimize => native.window.set_minimized(true),
                    WindowRequest::StartMove => {
                        let _ = native.window.drag_window();
                    }
                    WindowRequest::TitlebarDoubleClick => {
                        native.window.set_maximized(!native.window.is_maximized())
                    }
                }
            }
            for scale_factor in scales {
                let surface_size_writer = SurfaceSizeWriter::new(std::sync::Weak::new());
                self.window_event(
                    id,
                    WindowEvent::ScaleFactorChanged {
                        scale_factor,
                        surface_size_writer,
                    },
                );
            }
        }
        self.window_ids = ids;
        if self.app.borrow().hide_requested.replace(false) {
            hide_app(self.natives.values().map(|n| n.window.as_ref()));
        }
        if let Some(ignoring_other_apps) = self.app.borrow().activate_requested.take() {
            let front = self.active.or_else(|| self.natives.keys().min().copied());
            if let Some(native) = front.and_then(|id| self.natives.get(&id)) {
                activate_app(native.window.as_ref(), ignoring_other_apps);
            }
        }
    }

    fn draw(&mut self, id: WindowId) {
        self.recover();
        let Some(gpu) = &self.gpu else { return };
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        let mut app = self.app.borrow_mut();
        native.last_frame = Some(Instant::now());
        let Some(frame) = app.draw_window(id) else {
            return;
        };
        let clears = app
            .update_window(id, |window, _| {
                window.scene().iter().any(|p| p.paint == Paint::Clear)
            })
            .unwrap_or(false);
        let alpha = match (clears, native.see_through) {
            (true, Some(mode)) => mode,
            _ => wgpu::CompositeAlphaMode::Opaque,
        };
        if alpha != native.config.alpha_mode {
            native.config.alpha_mode = alpha;
            configure(&native.surface, &gpu.device.device, &native.config);
        }
        let surface = acquire(gpu, native);
        if let Some(surface) = &surface {
            native
                .renderer
                .copy_after_draw(&native.retained, &surface.texture);
        }
        let size = [native.config.width, native.config.height];
        let filled = native.filled;
        let drawn = app.update_window(id, |window, _| {
            let scale = window.scale_factor();
            native.renderer.upload_atlas(&window.text.atlas);
            super::label::upload(&native.renderer, window.window_id());
            let damage = filled.then_some(frame.damage.as_slice());
            native.renderer.draw(
                &native.retained_view,
                size,
                scale,
                window.scene(),
                damage,
                super::color::transparent_black(),
            );
            let cursor = window.cursor_style();
            (cursor, f64::from(scale))
        });
        drop(app);
        let Some((cursor, scale)) = drawn else {
            return;
        };
        if super::layer_colorspace::reading() {
            if let Some(frame) = read_back(&gpu.device.device, &gpu.device.queue, &native.retained)
            {
                super::layer_colorspace::keep(frame);
            }
        }
        native.filled = true;
        native.unshown = true;
        super::frame_log::drawing(id, native.display, native.renderer.device());
        if cursor != native.cursor {
            native.cursor = cursor;
            native.window.set_cursor(cursor_icon(cursor).into());
        }
        let app = &self.app;
        native.access.update_if_active(|| {
            app.borrow_mut()
                .update_window(id, |w, _| access::tree(w.title(), w.access_nodes(), scale))
                .unwrap_or_else(|| access::tree("", &[], scale))
        });
        present(gpu, native, surface);
    }

    #[cfg(target_os = "macos")]
    fn frame(&mut self, id: WindowId) {
        super::frame_link::note_callback();
        if super::frame_link::sits_out() {
            return;
        }
        let Some(native) = self.natives.get(&id) else {
            return;
        };
        let display = native.display;
        let last = native.last_frame;
        let asked = self.app.borrow_mut().update_window(id, |w, cx| {
            let notified = cx.take_notified(id);
            w.invalidate(&notified);
            cx.give_back_notified(id, notified);
            (w.is_dirty(), w.frame_interval(display))
        });
        let Some((dirty, interval)) = asked else {
            return;
        };
        if dirty {
            super::frame_log::arm(id);
        }
        let presents = super::frame_link::take_present(id);
        let due = dirty && last.is_none_or(|last| Instant::now() + display / 2 >= last + interval);
        if due {
            self.draw(id);
        } else if presents {
            if let (Some(gpu), Some(native)) = (&self.gpu, self.natives.get_mut(&id)) {
                present_again(gpu, native);
            }
        }
        if dirty || presents || super::frame_link::never_stops() {
            return;
        }
        if let Some(link) = self.natives.get(&id).and_then(|n| n.link.as_ref()) {
            link.pause();
        }
    }

    #[cfg(not(target_os = "macos"))]
    fn frame(&mut self, _: WindowId) {}

    fn input(&mut self, id: WindowId, input: PlatformInput) {
        super::frame_log::heard();
        let mut app = self.app.borrow_mut();
        app.update_window(id, |window, cx| window.dispatch_event(input, cx));
        app.flush();
    }

    fn window_event(&mut self, id: WindowId, event: WindowEvent) {
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        match &event {
            WindowEvent::Focused(focused) => native.access.set_focused(*focused),
            WindowEvent::Moved(_) | WindowEvent::SurfaceResized(_) => {
                let (outer, inner) = access_bounds(native.window.as_ref());
                native.access.set_bounds(outer, inner);
            }
            _ => {}
        }
        let scale = native.window.scale_factor() as f32;
        let logical = |x: f64, y: f64| point(px(x as f32 / scale), px(y as f32 / scale));
        match event {
            WindowEvent::CloseRequested => {
                let close =
                    self.app
                        .borrow_mut()
                        .update_window(id, |w, cx| match w.should_close.take() {
                            Some(mut ask) => {
                                let close = ask(w, cx);
                                w.should_close.get_or_insert(ask);
                                close
                            }
                            None => true,
                        });
                if close.unwrap_or(true) {
                    self.close(id);
                }
            }
            WindowEvent::Moved(at) => {
                let at = at.to_logical::<f32>(f64::from(scale));
                native.display = display_interval(native.window.as_ref());
                let display = native.window.current_monitor().map(|m| monitor_id(&m));
                self.app.borrow_mut().update_window(id, |w, cx| {
                    w.set_origin(point(px(at.x), px(at.y)));
                    w.bounds_changed(cx);
                    w.set_display(display, cx);
                });
            }
            WindowEvent::ThemeChanged(theme) => {
                self.app
                    .borrow_mut()
                    .update_window(id, |w, cx| w.set_appearance(appearance(theme), cx));
            }
            WindowEvent::SurfaceResized(new) => {
                let resized = [new.width.max(1), new.height.max(1)]
                    != [native.config.width, native.config.height];
                if let (true, Some(gpu)) = (resized, &self.gpu) {
                    native.config.width = new.width.max(1);
                    native.config.height = new.height.max(1);
                    configure(&native.surface, &gpu.device.device, &native.config);
                    native.retained = retained(&gpu.device.device, &native.config);
                    native.retained_view = native.retained.counted_view(&Default::default());
                    native.held = held(&native.config);
                    native.filled = false;
                }
                let l = new.to_logical::<f32>(f64::from(scale));
                self.app
                    .borrow_mut()
                    .update_window(id, |w, _| w.resize(size(px(l.width), px(l.height))));
                native.window.request_redraw();
            }
            WindowEvent::ScaleFactorChanged { scale_factor, .. } => {
                native.filled = false;
                native.display = display_interval(native.window.as_ref());
                let display = native.window.current_monitor().map(|m| monitor_id(&m));
                self.app.borrow_mut().update_window(id, |w, cx| {
                    w.set_scale_factor(scale_factor as f32);
                    w.set_display(display, cx);
                });
            }
            WindowEvent::RedrawRequested => {
                super::frame_link::note_callback();
                self.draw(id);
            }
            WindowEvent::Occluded(occluded) => {
                if !occluded && native.unshown {
                    if let Some(gpu) = &self.gpu {
                        present_again(gpu, native);
                    }
                }
                self.app
                    .borrow_mut()
                    .update_window(id, |w, cx| w.set_visible(!occluded, cx));
            }
            WindowEvent::ModifiersChanged(state) => {
                native.modifiers = modifiers(state.state());
                let (modifiers, capslock, shifts) =
                    (native.modifiers, native.capslock, native.shifts);
                self.input(
                    id,
                    PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                        modifiers,
                        capslock,
                        shifts,
                    }),
                );
            }
            WindowEvent::PointerMoved { position, .. } => {
                native.pointer = logical(position.x, position.y);
                let event = MouseMoveEvent {
                    position: native.pointer,
                    pressed_button: native.pressed,
                    modifiers: native.modifiers,
                };
                self.input(id, PlatformInput::MouseMove(event));
            }
            WindowEvent::PointerLeft { .. } => {
                let event = MouseExitEvent {
                    position: native.pointer,
                    pressed_button: native.pressed,
                    modifiers: native.modifiers,
                };
                native.pointer = point(px(-1.), px(-1.));
                self.input(id, PlatformInput::MouseExited(event));
            }
            WindowEvent::PointerButton { state, button, .. } => {
                let button = match button.mouse_button() {
                    Some(NativeButton::Left) => MouseButton::Left,
                    Some(NativeButton::Right) => MouseButton::Right,
                    Some(NativeButton::Middle) => MouseButton::Middle,
                    Some(NativeButton::Back) => {
                        MouseButton::Navigate(super::events::NavigationDirection::Back)
                    }
                    Some(NativeButton::Forward) => {
                        MouseButton::Navigate(super::events::NavigationDirection::Forward)
                    }
                    _ => return,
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
                    MouseScrollDelta::PixelDelta(p) => ScrollDelta::Pixels(logical(p.x, p.y)),
                    _ => return,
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
            WindowEvent::KeyboardInput { event, .. }
                if event.logical_key == Key::Named(NamedKey::CapsLock) =>
            {
                native.capslock = Capslock {
                    on: event.state == ElementState::Pressed,
                };
                let (modifiers, capslock, shifts) =
                    (native.modifiers, native.capslock, native.shifts);
                self.input(
                    id,
                    PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                        modifiers,
                        capslock,
                        shifts,
                    }),
                );
            }
            WindowEvent::KeyboardInput { event, .. }
                if shifted(native.shifts, event.physical_key, true).is_some() =>
            {
                let pressed = event.state == ElementState::Pressed;
                native.shifts =
                    shifted(native.shifts, event.physical_key, pressed).unwrap_or_default();
                let (modifiers, capslock, shifts) =
                    (native.modifiers, native.capslock, native.shifts);
                self.input(
                    id,
                    PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                        modifiers,
                        capslock,
                        shifts,
                    }),
                );
            }
            WindowEvent::KeyboardInput { event, .. } => {
                let Some(keystroke) =
                    keystroke(&event.logical_key, event.text.as_deref(), native.modifiers)
                else {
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
                if !focused && native.shifts != Shifts::default() {
                    native.shifts = Shifts::default();
                    let (modifiers, capslock) = (native.modifiers, native.capslock);
                    self.input(
                        id,
                        PlatformInput::ModifiersChanged(ModifiersChangedEvent {
                            modifiers,
                            capslock,
                            shifts: Shifts::default(),
                        }),
                    );
                }
                let mut app = self.app.borrow_mut();
                if focused {
                    self.active = Some(id);
                    app.set_active_window(Some(id));
                } else if app.active_window().map(|w| w.window_id()) == Some(id) {
                    app.set_active_window(None);
                }
                app.update_window(id, |w, cx| w.set_active(focused, cx));
            }
            _ => {}
        }
    }

    #[cfg(target_os = "macos")]
    fn install_menus(&mut self, menus: &[super::menu::Menu]) {
        let app = self.app.borrow();
        self.menu_actions = super::menu::mac::install(menus, &app.key_bindings().borrow());
    }

    #[cfg(not(target_os = "macos"))]
    fn install_menus(&mut self, _: &[super::menu::Menu]) {}

    fn menu_chosen(&mut self, index: usize) {
        let Some(action) = self.menu_actions.get(index).map(|a| a.boxed_clone()) else {
            return;
        };
        let target = self
            .active
            .filter(|id| self.natives.contains_key(id))
            .or_else(|| self.natives.keys().next().copied());
        let mut app = self.app.borrow_mut();
        match target {
            Some(id) => {
                app.update_window(id, |window, cx| window.dispatch_action(action, cx));
            }
            None => {
                app.dispatch_global_action(action.as_ref());
            }
        }
        app.flush();
    }

    fn access_event(&mut self, event: AccessEvent) {
        let id = event.window_id;
        let Some(native) = self.natives.get_mut(&id) else {
            return;
        };
        match event.request {
            AccessRequest::InitialTreeRequested => {
                let scale = native.window.scale_factor();
                let tree = self.app.borrow_mut().update_window(id, |w, _| {
                    w.set_a11y_active(true);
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
                    match request.action {
                        accesskit::Action::Click => {
                            let node = node.clone();
                            window.press_access_node(&node, cx)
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
            AccessRequest::AccessibilityDeactivated => {
                self.app
                    .borrow_mut()
                    .update_window(id, |w, _| w.set_a11y_active(false));
            }
        }
    }
}

fn acquire(gpu: &Gpu, native: &Native) -> Option<wgpu::SurfaceTexture> {
    #[cfg(target_os = "macos")]
    if super::presentation::reporting() {
        return None;
    }
    match native.surface.get_current_texture() {
        wgpu::CurrentSurfaceTexture::Success(t) | wgpu::CurrentSurfaceTexture::Suboptimal(t) => {
            Some(t)
        }
        wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
            configure(&native.surface, &gpu.device.device, &native.config);
            None
        }
        _ => None,
    }
}

fn present(gpu: &Gpu, native: &mut Native, surface: Option<wgpu::SurfaceTexture>) {
    #[cfg(target_os = "macos")]
    if super::presentation::reporting() {
        native.window.pre_present_notify();
        if super::presentation::present(&native.renderer, &native.surface, &native.retained) {
            native.unshown = false;
        }
        return;
    }
    let Some(surface) = surface else {
        return;
    };
    native.window.pre_present_notify();
    wgpu::Queue::present(&gpu.device.queue, surface);
    native.unshown = false;
}

fn present_again(gpu: &Gpu, native: &mut Native) {
    let surface = acquire(gpu, native);
    if let Some(surface) = &surface {
        let mut encoder = gpu
            .device
            .device
            .create_command_encoder(&Default::default());
        encoder.copy_texture_to_texture(
            native.retained.as_image_copy(),
            surface.texture.as_image_copy(),
            wgpu::Extent3d {
                width: native.retained.width().min(surface.texture.width()),
                height: native.retained.height().min(surface.texture.height()),
                depth_or_array_layers: 1,
            },
        );
        native
            .renderer
            .commit(Submission::PresentAgain, encoder.finish());
    }
    present(gpu, native, surface);
}

#[cfg(target_os = "macos")]
fn frame_link(
    raw: winit::raw_window_handle::RawWindowHandle,
    waker: &Waker,
    id: WindowId,
) -> Option<super::frame_link::Link> {
    let winit::raw_window_handle::RawWindowHandle::AppKit(handle) = raw else {
        return None;
    };
    let waker = waker.clone();
    super::frame_link::Link::new(handle.ns_view.as_ptr().cast(), move || {
        waker.send(Wake::Frame(id));
    })
}

fn display_interval(window: &dyn NativeWindow) -> Duration {
    let millihertz = window
        .current_monitor()
        .and_then(|m| m.current_video_mode())
        .and_then(|mode| mode.refresh_rate_millihertz())
        .map_or(60_000, |hz| hz.get());
    Duration::from_secs_f64(1000. / f64::from(millihertz))
}

fn access_bounds(window: &dyn NativeWindow) -> (accesskit::Rect, accesskit::Rect) {
    let outer = window.outer_position().unwrap_or_default();
    let offset = window.surface_position();
    let outer_size = window.outer_size();
    let inner_size = window.surface_size();
    let rect = |x: i32, y: i32, w: u32, h: u32| {
        accesskit::Rect::from_origin_size(
            (f64::from(x), f64::from(y)),
            (f64::from(w), f64::from(h)),
        )
    };
    (
        rect(outer.x, outer.y, outer_size.width, outer_size.height),
        rect(
            outer.x + offset.x,
            outer.y + offset.y,
            inner_size.width,
            inner_size.height,
        ),
    )
}

fn monitor_id(monitor: &MonitorHandle) -> DisplayId {
    #[cfg(target_os = "macos")]
    {
        DisplayId::new(monitor.native_id())
    }
    #[cfg(not(target_os = "macos"))]
    {
        use std::hash::{Hash, Hasher};
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        monitor.name().hash(&mut hasher);
        DisplayId::new(hasher.finish())
    }
}

fn displays(event_loop: &dyn ActiveEventLoop) -> Vec<PlatformDisplay> {
    let primary = event_loop.primary_monitor();
    let mut monitors: Vec<MonitorHandle> = event_loop.available_monitors().collect();
    monitors.sort_by_key(|m| Some(m) != primary.as_ref());
    monitors
        .iter()
        .map(|monitor| {
            let scale = monitor.scale_factor();
            let at = monitor
                .position()
                .unwrap_or_default()
                .to_logical::<f32>(scale);
            let size = monitor
                .current_video_mode()
                .map(|mode| mode.size())
                .unwrap_or_default()
                .to_logical::<f32>(scale);
            #[cfg(target_os = "macos")]
            let uuid = super::display::display_uuid(monitor.native_id() as u32);
            #[cfg(not(target_os = "macos"))]
            let uuid = monitor.name().map(|name| name.into_owned());
            PlatformDisplay::new(
                monitor_id(monitor),
                Bounds::new(
                    point(px(at.x), px(at.y)),
                    size_of(px(size.width), px(size.height)),
                ),
                uuid,
            )
        })
        .collect()
}

impl Shell {
    fn begin(&mut self, event_loop: &dyn ActiveEventLoop) {
        if let Some(start) = self.start.take() {
            let mut app = self.app.borrow_mut();
            app.set_displays(displays(event_loop));
            start(&mut app);
        }
        self.settle(event_loop);
    }
}

impl ApplicationHandler for Shell {
    fn new_events(&mut self, event_loop: &dyn ActiveEventLoop, cause: StartCause) {
        if matches!(cause, StartCause::Init) {
            self.begin(event_loop);
        }
    }

    fn can_create_surfaces(&mut self, event_loop: &dyn ActiveEventLoop) {
        self.begin(event_loop);
    }

    fn window_event(
        &mut self,
        event_loop: &dyn ActiveEventLoop,
        native: NativeId,
        event: WindowEvent,
    ) {
        if let Some(id) = self.by_native.get(&native).copied() {
            self.window_event(id, event);
        }
        self.settle(event_loop);
    }

    fn proxy_wake_up(&mut self, event_loop: &dyn ActiveEventLoop) {
        let mut wakes = std::mem::take(&mut self.wakes);
        self.waker.take_into(&mut wakes);
        for wake in wakes.drain(..) {
            match wake {
                Wake::Work => {}
                Wake::Menu(index) => self.menu_chosen(index),
                Wake::Access(event) => self.access_event(event),
                Wake::Frame(id) => self.frame(id),
            }
        }
        self.wakes = wakes;
        self.settle(event_loop);
    }

    fn about_to_wait(&mut self, event_loop: &dyn ActiveEventLoop) {
        self.settle(event_loop);
    }
}

#[cfg(target_os = "macos")]
fn hide_app<'a>(_: impl Iterator<Item = &'a dyn NativeWindow>) {
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        objc2_app_kit::NSApplication::sharedApplication(mtm).hide(None);
    }
}

#[cfg(target_os = "macos")]
fn activate_app(window: &dyn NativeWindow, ignoring_other_apps: bool) {
    if let Some(mtm) = objc2::MainThreadMarker::new() {
        #[allow(deprecated)]
        objc2_app_kit::NSApplication::sharedApplication(mtm)
            .activateIgnoringOtherApps(ignoring_other_apps);
    }
    window.focus_window();
}

#[cfg(not(target_os = "macos"))]
fn activate_app(window: &dyn NativeWindow, _: bool) {
    window.focus_window();
}

#[cfg(not(target_os = "macos"))]
fn hide_app<'a>(windows: impl Iterator<Item = &'a dyn NativeWindow>) {
    for window in windows {
        window.set_minimized(true);
    }
}

#[cfg(target_os = "macos")]
mod open_urls {
    use std::cell::RefCell;

    use objc2::runtime::{AnyObject, Imp, Sel};
    use objc2::{sel, MainThreadMarker};
    use objc2_app_kit::NSApplication;
    use objc2_foundation::{NSArray, NSURL};

    type Opened = Box<dyn FnMut(Vec<String>)>;

    thread_local! {
        // fixed: the app's open-URLs handler, set once at its start
        static OPENED: RefCell<Option<Opened>> = const { RefCell::new(None) };
    }

    unsafe extern "C-unwind" fn open_urls(
        _: &AnyObject,
        _: Sel,
        _: &AnyObject,
        urls: &NSArray<NSURL>,
    ) {
        let urls = urls
            .iter()
            .filter_map(|url| url.absoluteString())
            .map(|url| url.to_string())
            .collect();
        if let Some(mut opened) = OPENED.with_borrow_mut(Option::take) {
            opened(urls);
            OPENED.with_borrow_mut(|kept| {
                kept.get_or_insert(opened);
            });
        }
    }

    pub(super) fn listen(opened: Opened) {
        OPENED.with_borrow_mut(|kept| *kept = Some(opened));
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let Some(delegate) = NSApplication::sharedApplication(mtm).delegate() else {
            return;
        };
        let delegate: &AnyObject = delegate.as_ref();
        let class = delegate.class();
        let imp = open_urls as unsafe extern "C-unwind" fn(_, _, _, _);
        unsafe {
            objc2::ffi::class_addMethod(
                std::ptr::from_ref(class).cast_mut(),
                sel!(application:openURLs:),
                std::mem::transmute::<unsafe extern "C-unwind" fn(_, _, _, _), Imp>(imp),
                c"v@:@@".as_ptr(),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_shift_key_is_held_apart_from_the_other() {
        let (left, right) = (
            PhysicalKey::Code(KeyCode::ShiftLeft),
            PhysicalKey::Code(KeyCode::ShiftRight),
        );
        let both = shifted(Shifts::default(), left, true).and_then(|s| shifted(s, right, true));
        let held = |left, right| Some(Shifts { left, right });
        assert_eq!(
            both,
            held(true, true),
            "each Shift key is held on its own side"
        );
        let right_up = both.and_then(|s| shifted(s, right, false));
        assert_eq!(
            right_up,
            held(true, false),
            "letting go of right Shift keeps left held"
        );
        let j = PhysicalKey::Code(KeyCode::KeyJ);
        assert_eq!(
            shifted(Shifts::default(), j, true),
            None,
            "J is no Shift key"
        );
    }
}
