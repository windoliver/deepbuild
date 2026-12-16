// Copyright Zed Industries, Inc.
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0

use std::cell::RefCell;
use std::collections::HashMap;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use super::app::{App, AppContext, Entity};
use super::assets::AssetSource;
use super::color::transparent_black;
use super::element::{AnyView, Render};
use super::executor::Dispatcher;
use super::geometry::{point, px, Bounds, Pixels, Point, Size};
use super::observe::WindowVisibility;
use super::render::Offscreen;
use super::requests::WindowRequest;
use super::test::{draw_now, update_drawing};
use super::text_system::TextSystem;
use super::window::{
    AnyWindowHandle, DisplayId, Window, WindowBounds, WindowError, WindowHandle, WindowId,
    WindowOptions,
};

pub trait PlatformTextSystem {
    fn shaper(&self) -> deep_text::Shaper;
}

struct BundledFonts;

impl PlatformTextSystem for BundledFonts {
    fn shaper(&self) -> deep_text::Shaper {
        deep_text::Shaper::new()
    }
}

pub(crate) fn bundled_fonts() -> Arc<dyn PlatformTextSystem> {
    Arc::new(BundledFonts)
}

pub struct HeadlessPlatform;

impl HeadlessPlatform {
    pub fn text_system(&self) -> Arc<dyn PlatformTextSystem> {
        bundled_fonts()
    }
}

pub fn current_platform(_: bool) -> HeadlessPlatform {
    HeadlessPlatform
}

pub fn current_headless_renderer() -> Result<Option<Offscreen>, String> {
    Offscreen::new([1, 1]).map(Some)
}

pub fn headless_context() -> HeadlessAppContext {
    headless_context_with(current_headless_renderer)
}

pub fn headless_context_with(
    renderer: impl Fn() -> Result<Option<Offscreen>, String> + 'static,
) -> HeadlessAppContext {
    HeadlessAppContext::with_platform(current_platform(true).text_system(), Arc::new(()), renderer)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Screenshot {
    width: u32,
    height: u32,
    rgba: Vec<u8>,
}

impl Screenshot {
    pub fn dimensions(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn get_pixel(&self, x: u32, y: u32) -> ScreenshotPixel {
        let at = ((y * self.width + x) * 4) as usize;
        ScreenshotPixel([
            self.rgba[at],
            self.rgba[at + 1],
            self.rgba[at + 2],
            self.rgba[at + 3],
        ])
    }

    pub fn into_raw(self) -> Vec<u8> {
        self.rgba
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ScreenshotPixel(pub [u8; 4]);

type RendererFactory = Box<dyn Fn() -> Result<Option<Offscreen>, String>>;

pub struct HeadlessAppContext {
    app: Rc<RefCell<App>>,
    text_system: Arc<TextSystem>,
    renderer_factory: RendererFactory,
    renderer_epoch: Box<dyn Fn() -> u64>,
    renderers: HashMap<WindowId, (u64, Offscreen)>,
    draws_on_request: bool,
}

impl HeadlessAppContext {
    pub fn new(text_system: Arc<dyn PlatformTextSystem>) -> HeadlessAppContext {
        HeadlessAppContext::with_platform(text_system, Arc::new(()), || Ok(None))
    }

    pub fn with_platform(
        text_system: Arc<dyn PlatformTextSystem>,
        asset_source: Arc<dyn AssetSource>,
        renderer_factory: impl Fn() -> Result<Option<Offscreen>, String> + 'static,
    ) -> HeadlessAppContext {
        let app = App::start(Dispatcher::test());
        let text_system = Arc::new(TextSystem::new(text_system));
        {
            let mut cx = app.borrow_mut();
            cx.text_system = text_system.clone();
            cx.set_asset_source(asset_source);
        }
        HeadlessAppContext {
            app,
            text_system,
            renderer_factory: Box::new(renderer_factory),
            renderer_epoch: Box::new(|| 0),
            renderers: HashMap::new(),
            draws_on_request: false,
        }
    }

    pub fn text_system(&self) -> &Arc<TextSystem> {
        &self.text_system
    }

    pub fn rebuild_renderers_when(&mut self, epoch: impl Fn() -> u64 + 'static) {
        self.renderer_epoch = Box::new(epoch);
    }

    pub fn open_window<V: Render>(
        &mut self,
        size: Size<Pixels>,
        build: impl FnOnce(&mut Window, &mut App) -> Entity<V>,
    ) -> Result<WindowHandle<V>, WindowError> {
        let options = WindowOptions {
            window_bounds: Some(WindowBounds::Windowed(Bounds::new(
                point(px(0.), px(0.)),
                size,
            ))),
            focus: false,
            ..Default::default()
        };
        self.update(|cx| cx.open_window(options, build))
    }

    pub fn update<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        update_drawing(
            &self.app,
            |cx| {
                let out = f(cx);
                serve_activations(cx);
                out
            },
            !self.draws_on_request,
        )
    }

    pub fn update_window<R>(
        &mut self,
        window: AnyWindowHandle,
        f: impl FnOnce(AnyView, &mut Window, &mut App) -> R,
    ) -> Result<R, WindowError> {
        self.update(|cx| window.update(cx, f))
    }

    pub fn run_until_parked(&self) {
        let dispatcher = self.app.borrow().dispatcher().clone();
        dispatcher.run_until_parked();
        self.app.borrow_mut().flush();
        dispatcher.run_until_parked();
        update_drawing(&self.app, |_| (), !self.draws_on_request);
    }

    pub fn advance_clock(&self, by: Duration) {
        let dispatcher = self.app.borrow().dispatcher().clone();
        dispatcher.advance_clock(by);
        self.app.borrow_mut().flush();
        dispatcher.run_until_parked();
        update_drawing(&self.app, |_| (), !self.draws_on_request);
    }

    pub fn draw_on_request(&mut self) {
        self.draws_on_request = true;
    }

    pub fn request_frame(&mut self, window: AnyWindowHandle) -> bool {
        let drawn = self.app.borrow_mut().draw_window(window.window_id());
        drawn.is_some()
    }

    pub fn present_frame(&mut self, window: AnyWindowHandle) {
        let app = self.app.clone();
        let mut cx = app.borrow_mut();
        let factory = &self.renderer_factory;
        let epoch = &self.renderer_epoch;
        let renderers = &mut self.renderers;
        cx.update_window(window.window_id(), |window, cx| {
            draw_now(window, cx);
            if let Ok(gpu) = renderer(renderers, factory, epoch, window) {
                super::label::upload(&gpu.renderer, window.window_id());
                gpu.render(
                    window.scene(),
                    window.scale_factor(),
                    &window.text.atlas,
                    transparent_black(),
                );
            }
        });
    }

    pub fn capture_screenshot(
        &mut self,
        window: AnyWindowHandle,
    ) -> Result<Screenshot, WindowError> {
        let app = self.app.clone();
        let mut cx = app.borrow_mut();
        let factory = &self.renderer_factory;
        let epoch = &self.renderer_epoch;
        let renderers = &mut self.renderers;
        cx.update_window(window.window_id(), |window, _| {
            let gpu = renderer(renderers, factory, epoch, window)?;
            super::label::upload(&gpu.renderer, window.window_id());
            gpu.render(
                window.scene(),
                window.scale_factor(),
                &window.text.atlas,
                transparent_black(),
            );
            let [width, height] = gpu.size();
            Ok(Screenshot {
                width,
                height,
                rgba: gpu.read(),
            })
        })
        .unwrap_or_else(|| Err(WindowError("the window is closed".into())))
    }

    pub fn simulate_scale_factor_change(&mut self, window: AnyWindowHandle, scale: f32) {
        let _ = self.update_window(window, |_, window, _| window.set_scale_factor(scale));
        self.run_until_parked();
    }

    pub fn simulate_window_scale_factor_change(&mut self, window: AnyWindowHandle, scale: f32) {
        self.simulate_scale_factor_change(window, scale);
    }

    pub fn simulate_visibility_change(
        &mut self,
        window: AnyWindowHandle,
        visibility: WindowVisibility,
    ) {
        let _ = self.update_window(window, |_, window, cx| {
            window.set_visible(visibility.is_visible(), cx)
        });
    }

    pub fn simulate_move(&mut self, window: AnyWindowHandle, origin: Point<Pixels>) {
        let _ = self.update_window(window, |_, window, cx| {
            window.set_origin(origin);
            window.bounds_changed(cx);
        });
    }

    pub fn simulate_active_status_change(&mut self, window: AnyWindowHandle, active: bool) {
        let _ = self.update_window(window, |_, window, cx| window.set_active(active, cx));
    }

    pub fn simulate_move_to_display(&mut self, window: AnyWindowHandle, display: DisplayId) {
        let _ = self.update_window(window, |_, window, cx| {
            window.set_display(Some(display), cx)
        });
    }

    pub fn simulate_resize(&mut self, window: AnyWindowHandle, size: Size<Pixels>) {
        let _ = self.update_window(window, |_, window, cx| {
            window.resize(size);
            window.bounds_changed(cx);
        });
    }
}

fn serve_activations(cx: &mut App) {
    for handle in cx.windows() {
        let id = handle.window_id();
        let asked = cx
            .update_window(id, |window, _| {
                let mut requests = window.requests.borrow_mut();
                let asked = requests.contains(&WindowRequest::Activate);
                requests.retain(|request| *request != WindowRequest::Activate);
                asked
            })
            .unwrap_or(false);
        let previous = cx.active_window().map(|window| window.window_id());
        if !asked || previous == Some(id) {
            continue;
        }
        cx.set_active_window(Some(id));
        if let Some(previous) = previous {
            cx.update_window(previous, |window, cx| window.set_active(false, cx));
        }
        cx.update_window(id, |window, cx| window.set_active(true, cx));
    }
}

fn renderer<'a>(
    renderers: &'a mut HashMap<WindowId, (u64, Offscreen)>,
    factory: &RendererFactory,
    epoch: &dyn Fn() -> u64,
    window: &Window,
) -> Result<&'a mut Offscreen, WindowError> {
    let scale = window.scale_factor();
    let viewport = window.viewport_size();
    let size = [
        (viewport.width.0 * scale).round().max(1.) as u32,
        (viewport.height.0 * scale).round().max(1.) as u32,
    ];
    let now = epoch();
    let gpu = match renderers.entry(window.window_id()) {
        std::collections::hash_map::Entry::Occupied(gpu) if gpu.get().0 == now => gpu.into_mut(),
        entry => {
            let made = factory()
                .map_err(WindowError)?
                .ok_or_else(|| WindowError("the headless app has no renderer".into()))?;
            let made = (epoch(), made);
            match entry {
                std::collections::hash_map::Entry::Occupied(mut gpu) => {
                    gpu.insert(made);
                    gpu.into_mut()
                }
                std::collections::hash_map::Entry::Vacant(slot) => slot.insert(made),
            }
        }
    };
    gpu.1.resize(size);
    Ok(&mut gpu.1)
}

impl AppContext for HeadlessAppContext {
    fn update_app<R>(&mut self, f: impl FnOnce(&mut App) -> R) -> R {
        self.update(f)
    }

    fn read_app<R>(&self, f: impl FnOnce(&App) -> R) -> R {
        f(&self.app.borrow())
    }
}
