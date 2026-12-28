use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock};

use deep_canvas_effects::particles::spec::Refusal;
use deep_canvas_scene3d::contributed::Fills;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_effects_render::drawn::{frame3, Frame3, Post3};
use deep_effects_render::frame::{Effects, Shared as Post};
use deep_effects_render::scene::staged;
use deep_gpu::device::{Backend, Gpu};
use deep_gpu::encode::Pool;
use deep_gpu::surface::Path as Handoff;
use deep_gpu::view::{Config, View};
use deep_scene3d_render::Module3;
use serde_json::{json, Map, Value};

// fixed: the GPU device or why it failed to open, opened on first use
static GPU: OnceLock<Result<Arc<Gpu>, String>> = OnceLock::new();

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn render(doc: &Path, look: &Value, size: [u32; 2]) -> Result<image::RgbaImage, String> {
    let text = std::fs::read_to_string(doc).map_err(|e| format!("doc: {e}"))?;
    let mut doc: Value = serde_json::from_str(&text).map_err(|e| format!("doc: {e}"))?;
    let drawn_in = Look3::read(look).map_err(|e| format!("look: {e}"))?;
    if size[0] == 0 || size[1] == 0 {
        return Err("size is [w, h]".into());
    }
    if let Some(d) = doc.as_object_mut() {
        deep_canvas_scene3d::views::hosted(d, json!(size));
    }
    let px = size.map(|side| u16::try_from(side).unwrap_or(u16::MAX));
    let mut labels = Labels::new();
    let no_assets = |_: &str| None;
    let frame = staged(&doc, 0, look, &mut |doc, t| {
        let look = drawn_in.clone();
        let fills = Fills::default();
        deep_play::scene::evaluate_in(doc, t, look, px, &mut labels, &no_assets, fills)
            .map_err(|r| Refusal::new(r.code, r.path, ""))
    })
    .map_err(|r| format!("{}: {}", r.code, r.path))?;
    let over = match frame.look.drawn {
        Some(_) => frame3(&doc, &frame.look, &Map::new(), &frame.scene, false, false)
            .map_err(|r| format!("look: {r}"))?,
        None => Frame3::default(),
    };

    let gpu = GPU.get_or_init(|| Gpu::open(Backend::Gpu)).clone()?;
    let (module, shared) = Module3::new(Default::default());
    let fx = Arc::new(Mutex::new(Effects::new(
        Default::default(),
        Default::default(),
    )));
    let drawn = Arc::new(Mutex::new(over));
    lock(&shared).post = Some(Box::new(Post3::new(
        Box::new(Post(fx.clone())),
        drawn,
        fx.clone(),
    )));
    let config = Config {
        path: Handoff::ZeroCopy,
        slots: 3,
        size,
        upload_bytes_per_frame: 64 << 20,
    };
    let mut view = View::new(gpu, config, Box::new(module), Pool::new(1))?;
    let device = view.device().clone();
    let want = frame.want;
    lock(&shared).setup(&device, move |renderer, _| {
        renderer.set_occlusion(true);
        renderer.core.want = want;
    });
    lock(&fx).stage(&frame);
    let next = (Arc::new(frame.scene), drawn_in);
    let slot = loop {
        lock(&shared).next = Some(next.clone());
        let mut waits = 0;
        let drawn = loop {
            if let Some(d) = view.render(0)? {
                break d;
            }
            view.wait_free(&mut waits)?;
        };
        view.wait_done(drawn.slot);
        let again = (lock(&shared).renderer.as_mut()).is_some_and(|r| r.check_fragments(&device));
        if !again {
            break drawn.slot;
        }
    };
    let mut bytes = view.read(slot).ok_or("the frame isn't read back")?;
    for p in bytes.as_chunks_mut::<4>().0 {
        p.swap(0, 2);
    }
    image::RgbaImage::from_raw(size[0], size[1], bytes).ok_or_else(|| "the frame's size".into())
}
