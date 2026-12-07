use std::cell::{Cell, RefCell};
use std::collections::BTreeMap;
use std::rc::Rc;
use std::sync::Arc;
use std::time::Duration;

use deep_gpu::view::Ui;

const NO_CAPTURE: &str =
    "this platform's build draws headless only: no window holds a picture to capture";

pub struct HeadlessAppContext;

pub fn headless_context(_: Arc<deep_gpu::device::Gpu>) -> HeadlessAppContext {
    HeadlessAppContext
}

pub fn watch(_: &Ui) {}

pub fn unwatch(_: &Ui) {}

pub struct RenderImage;

impl RenderImage {
    pub fn new(_: impl IntoIterator<Item = image::Frame>) -> Self {
        RenderImage
    }
}

pub fn frame(picture: image::RgbaImage) -> image::Frame {
    image::Frame::new(picture)
}

#[derive(Clone, Debug)]
pub struct Card {
    pub question: String,
    pub options: Vec<String>,
    pub rect: [f32; 4],
}

pub struct Paint {
    pub page: (u32, Vec<[u8; 3]>),
    pub view: [u32; 2],
    pub size: [u32; 2],
    pub ui: Option<Ui>,
    pub hdr: bool,
    pub card: Option<Card>,
    pub waits_on_gpu: bool,
    pub ui_time: Duration,
    pub shown: Option<u64>,
    pub overlays: BTreeMap<u64, Vec<OverlayPicture>>,
    pub current: u64,
    pub pairs_newest: bool,
    pub panel: Option<((), [f32; 4])>,
    pub pictures: [Vec<Arc<RenderImage>>; 2],
}

pub struct OverlayPicture {
    pub at: [i64; 2],
    pub size: [u16; 2],
    pub image: Arc<RenderImage>,
}

pub struct Win {
    pub size: [u32; 2],
    pub paint: Rc<RefCell<Paint>>,
    presented: Cell<u64>,
}

impl Win {
    pub fn open(_: &mut HeadlessAppContext, size: [u32; 2]) -> Result<Win, String> {
        let paint = Paint {
            page: (32, Vec::new()),
            view: [0, 0],
            size: [0, 0],
            ui: None,
            hdr: false,
            card: None,
            waits_on_gpu: false,
            ui_time: Duration::ZERO,
            shown: None,
            overlays: BTreeMap::new(),
            current: 0,
            pairs_newest: false,
            panel: None,
            pictures: Default::default(),
        };
        Ok(Win {
            size,
            paint: Rc::new(RefCell::new(paint)),
            presented: Cell::new(0),
        })
    }

    pub fn present(&self, _: &mut HeadlessAppContext) {
        let mut paint = self.paint.borrow_mut();
        paint.ui_time = Duration::ZERO;
        let latched = paint
            .ui
            .as_ref()
            .and_then(|ui| Some((ui.clone(), ui.latch()?)));
        let Some((ui, (shown, frame))) = latched else {
            return;
        };
        let buffer = self.presented.get() + 1;
        self.presented.set(buffer);
        ui.committed(buffer, &[deep_gpu::view::identity(&shown)]);
        ui.completed(buffer, 0);
        paint.shown = Some(frame);
    }

    pub fn capture(&self, _: &mut HeadlessAppContext) -> Result<image::RgbaImage, String> {
        Err(NO_CAPTURE.into())
    }

    pub fn close(self, _: &mut HeadlessAppContext) {}
}
