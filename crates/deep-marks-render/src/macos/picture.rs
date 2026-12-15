use super::*;

/// #140: `marks` alone over transparent black at `size` px, drawn by GPUI's frame path (the draws
/// `present` makes, with no layer cache) in a window of `cx` at scale 1, read back from GPUI's
/// offscreen Metal renderer; straight alpha. That renderer's frames are opaque, so the marks draw
/// twice, over a black ground and over a white one: where they leave `1 - a` of the ground showing,
/// the two differ by `(1 - a) · 255`, and the color over black is the marks' premultiplied color.
pub(crate) fn picture(
    cx: &mut HeadlessAppContext,
    marks: &[&Drawn],
    size: [u32; 2],
    planted: crate::layer::Planted,
    store: Option<&std::path::Path>,
) -> Result<image::RgbaImage, Value> {
    gpui_draws(marks.iter().copied())?;
    let mut session = Renderer::new_session();
    session.store = store.map(std::path::Path::to_path_buf);
    let mut list = Renderer::draws(
        &mut session,
        marks,
        path::bucket(1.0),
        1.0,
        false,
        &mut BTreeSet::new(),
    )?;
    if planted.shifts_glyphs {
        // #385 AC1's wrong program: every glyph quad half a device px to the right.
        for (draw, _) in &mut list {
            if let Draw::Text { origin, .. } = draw {
                origin.x += px(0.5);
            }
        }
    }
    if planted.paths_apart {
        // #385 AC8's wrong program: each path drawn alone, its own antialiased coverage laid
        // over what's under it, so a shared edge shows the ground between two paths.
        for placed in &mut list {
            if let Draw::Path { .. } = placed.0 {
                let mut alone = picture_of(cx, std::slice::from_ref(placed), size)?;
                for p in alone.pixels_mut() {
                    p.0.swap(0, 2);
                }
                placed.0 = Draw::Picture {
                    image: Arc::new(RenderImage::new([image::shell::frame(alone)])),
                    bounds: None,
                    image_bounds: None,
                };
            }
        }
    }
    picture_of(cx, &list, size)
}

/// The document's status marks and their legend alone over transparent black, as GPUI draws them
/// after every writer layer (#385's window).
pub(crate) fn status_picture(
    cx: &mut HeadlessAppContext,
    status: &[StatusMark],
    frame: &scene::Frame,
    palette: &scene::Palette,
) -> Result<image::RgbaImage, Value> {
    let mut list = Vec::new();
    status_draws(
        status,
        &status::occupied(frame),
        palette,
        frame.size,
        1.0,
        &mut list,
    );
    let size = [frame.size[0].round() as u32, frame.size[1].round() as u32];
    picture_of(cx, &list, size)
}

fn picture_of(
    cx: &mut HeadlessAppContext,
    list: &[Placed],
    size: [u32; 2],
) -> Result<image::RgbaImage, Value> {
    let whole = rect([0.0, 0.0, f64::from(size[0]), f64::from(size[1])]);
    let over = |ground: u8| {
        let mut over = vec![(Draw::Quad(fill_quad(whole, hsla([ground; 3]))), None)];
        over.extend(list.iter().cloned());
        over
    };
    let (over_black, over_white) = (over(0), over(255));
    let draws = Rc::new(RefCell::new(over_black));
    let canvas = Canvas {
        draws: draws.clone(),
    };
    let (handle, _) = cx
        .update(|cx| {
            open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(Bounds {
                        origin: Point::default(),
                        size: deep_shell::ui::size(px(size[0] as f32), px(size[1] as f32)),
                    })),
                    focus: false,
                    show: false,
                    ..Default::default()
                },
                cx,
                |_, cx| cx.new(|_| canvas),
            )
        })
        .map_err(|_| refused("no_window", ""))?;
    cx.simulate_scale_factor_change(handle, 1.0);
    let capture = |cx: &mut HeadlessAppContext| {
        cx.present_frame(handle);
        cx.capture_screenshot(handle)
            .ok()
            .map(deep_replica::picture)
    };
    let black = capture(cx);
    *draws.borrow_mut() = over_white;
    let white = capture(cx);
    let _ = cx.update_window(handle, |_, w, _| w.remove_window());
    let (Some(black), Some(white)) = (black, white) else {
        return Err(refused("no_capture", ""));
    };
    if black.dimensions() != (size[0], size[1]) || white.dimensions() != black.dimensions() {
        return Err(refused("no_capture", "size"));
    }
    let mut out = image::RgbaImage::new(size[0], size[1]);
    for ((o, b), w) in out.pixels_mut().zip(black.pixels()).zip(white.pixels()) {
        let shown = (0..3)
            .map(|c| f64::from(w[c]) - f64::from(b[c]))
            .sum::<f64>()
            / (3.0 * 255.0);
        let a = (1.0 - shown).clamp(0.0, 1.0);
        let a8 = (a * 255.0).round() as u8;
        if a8 == 0 {
            continue;
        }
        let un = |c: u8| (f64::from(c) / a).round().min(255.0) as u8;
        *o = image::Rgba([un(b[0]), un(b[1]), un(b[2]), a8]);
    }
    Ok(out)
}
