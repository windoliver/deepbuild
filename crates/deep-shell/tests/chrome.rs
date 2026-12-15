use std::cell::Cell;
use std::rc::Rc;
use std::sync::Arc;

use deep_shell::ui::chrome_layers::{
    register_operator, ChromeGraph, ChromeInput, ChromeOperator, ChromeRun,
};
use deep_shell::ui::prelude::*;
use deep_shell::ui::{
    bounds, canvas, fill, point, px, rgb, size, App, BackdropScale, Bounds, Context, Corners,
    Dispatcher, Hsla, Offscreen, Pixels, Window, WindowBounds, WindowHandle, WindowOptions,
};

const W: u32 = 64;
const H: u32 = 48;

type Paint = Rc<dyn Fn(&mut Window)>;

struct Painted {
    paint: Paint,
}

impl Render for Painted {
    fn render(&mut self, _: &mut Window, _: &mut Context<Self>) -> impl IntoElement {
        let paint = self.paint.clone();
        canvas(|_, _, _| {}, move |_, _, window, _| paint(window)).size_full()
    }
}

fn open(cx: &mut App, paint: Paint) -> WindowHandle<Painted> {
    let options = WindowOptions {
        window_bounds: Some(WindowBounds::Windowed(bounds(
            point(px(0.), px(0.)),
            size(px(W as f32), px(H as f32)),
        ))),
        ..WindowOptions::default()
    };
    cx.open_window(options, move |_, cx| cx.new(|_| Painted { paint }))
        .expect("a window")
}

fn rect(x: f32, y: f32, w: f32, h: f32) -> Bounds<Pixels> {
    bounds(point(px(x), px(y)), size(px(w), px(h)))
}

fn white() -> Hsla {
    rgb(0xFFFFFF).into()
}

fn drawn(cx: &mut App, handle: WindowHandle<Painted>) -> Vec<u8> {
    cx.draw_window(handle.window_id()).expect("a frame");
    rendered(cx, handle)
}

fn rendered(cx: &mut App, handle: WindowHandle<Painted>) -> Vec<u8> {
    let mut gpu = Offscreen::new([W, H]).expect("a GPU adapter");
    cx.update_window(handle.window_id(), |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, white())
    });
    gpu.read()
}

fn pixel(image: &[u8], x: u32, y: u32) -> [u8; 4] {
    let at = ((y * W + x) * 4) as usize;
    [image[at], image[at + 1], image[at + 2], image[at + 3]]
}

fn near(a: [u8; 4], b: [u8; 4], by: u8) -> bool {
    a.iter().zip(b).all(|(a, b)| a.abs_diff(b) <= by)
}

fn register_frost() {
    use deep_effects_render::chrome::{operator, Input};
    let op = operator("frost@1")
        .expect("frost@1 is a shipped operator")
        .expect("frost@1 compiles");
    let graphs = op
        .graphs
        .iter()
        .map(|g| ChromeGraph {
            label: g.label.clone(),
            wgsl: g.wgsl.clone(),
        })
        .collect();
    let plan = Arc::new(move |params: &[f32]| {
        op.plan(params)
            .into_iter()
            .map(|run| ChromeRun {
                graph: run.graph,
                inputs: run.inputs,
                textures: run
                    .textures
                    .into_iter()
                    .map(|t| match t {
                        Input::Backdrop => ChromeInput::Backdrop,
                        Input::Run(i) => ChromeInput::Run(i),
                    })
                    .collect(),
            })
            .collect()
    });
    register_operator("frost@1", ChromeOperator { graphs, plan });
}

fn halves(window: &mut Window) {
    window.paint_quad(fill(rect(0., 0., 32., H as f32), rgb(0x000000)));
    window.paint_quad(fill(rect(32., 0., 32., H as f32), rgb(0xFFFFFF)));
}

fn frost(window: &mut Window, region: Bounds<Pixels>) {
    window
        .paint_chrome_effect(
            region,
            "frost".into(),
            "frost@1".into(),
            vec![4., 0., 0., 0., 0.],
            Some(BackdropScale::Full),
            None,
            Corners::default(),
            px(0.),
        )
        .expect("nothing guards the window");
}

#[test]
fn a_layer_at_half_opacity_blends_its_group_once_over_the_ground_and_leaves_the_ground_outside_its_rounded_corner(
) {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(
        cx,
        Rc::new(|window: &mut Window| {
            window.paint_quad(fill(rect(0., 0., W as f32, H as f32), rgb(0x0000FF)));
            let layer = rect(8., 8., 48., 32.);
            window.paint_chrome_layer(layer, 0.5, Corners::all(px(12.)), px(0.), |window| {
                window.paint_quad(fill(layer, rgb(0xFF0000)));
                window.paint_quad(fill(rect(24., 16., 16., 16.), rgb(0xFF0000)));
            });
        }),
    );
    let image = drawn(cx, handle);

    let center = pixel(&image, 32, 24);
    assert!(
        near(center, [0x80, 0x00, 0x80, 0xFF], 1),
        "the overlap at the layer's centre is half red over blue once: {center:?}"
    );
    let side = pixel(&image, 12, 24);
    assert!(
        near(side, [0x80, 0x00, 0x80, 0xFF], 1),
        "one quad's area matches the overlap: {side:?}"
    );
    assert_eq!(
        pixel(&image, 9, 9),
        [0x00, 0x00, 0xFF, 0xFF],
        "the ground shows outside the layer's rounded corner"
    );
}

#[test]
fn a_backdrop_at_half_scale_captures_the_pixels_under_it_before_the_element_paints() {
    register_operator(
        "backdrop.copy",
        ChromeOperator {
            graphs: Vec::new(),
            plan: Arc::new(|_: &[f32]| Vec::new()),
        },
    );
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let handle = open(
        cx,
        Rc::new(|window: &mut Window| {
            for x in 0..W {
                let color = if x % 2 == 0 { 0x000000 } else { 0xFFFFFF };
                window.paint_quad(fill(rect(x as f32, 0., 1., H as f32), rgb(color)));
            }
            let element = rect(16., 8., 32., 32.);
            let key = window.paint_chrome_backdrop(element, BackdropScale::Half);
            window.paint_quad(fill(element, rgb(0xFF0000)));
            window
                .paint_chrome_effect(
                    element,
                    "copy".into(),
                    "backdrop.copy".into(),
                    Vec::new(),
                    Some(BackdropScale::Half),
                    Some(key),
                    Corners::default(),
                    px(0.),
                )
                .expect("nothing guards the window");
        }),
    );
    let image = drawn(cx, handle);

    for (x, y) in [(20, 20), (21, 20), (32, 24), (33, 30)] {
        let at = pixel(&image, x, y);
        assert!(
            near(at, [0x80, 0x80, 0x80, 0xFF], 2),
            "({x}, {y}) shows the stripes under the element averaged in 2x2 blocks: {at:?}"
        );
    }
    assert_eq!(
        pixel(&image, 10, 20),
        [0x00, 0x00, 0x00, 0xFF],
        "outside the element the stripes stay sharp"
    );
}

#[test]
fn an_effect_changes_the_pixels_in_its_region_and_none_outside_it() {
    register_frost();
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let region = rect(16., 8., 32., 32.);
    let plain = open(cx, Rc::new(halves));
    let plain = drawn(cx, plain);
    let frosted = open(
        cx,
        Rc::new(move |window: &mut Window| {
            halves(window);
            frost(window, region);
        }),
    );
    let frosted = drawn(cx, frosted);

    let mut inside = 0;
    for y in 0..H {
        for x in 0..W {
            if pixel(&plain, x, y) == pixel(&frosted, x, y) {
                continue;
            }
            assert!(
                (16..48).contains(&x) && (8..40).contains(&y),
                "({x}, {y}) changed outside the effect's region"
            );
            inside += 1;
        }
    }
    assert!(
        inside >= 32 * 4,
        "the blur softened the edge in its region: {inside} pixels changed"
    );
    let edge = pixel(&frosted, 31, 24)[0];
    assert!(
        (0x10..0xF0).contains(&edge),
        "the black pixel beside the edge is grey under the blur: {edge}"
    );
}

#[test]
fn repainting_damage_that_reaches_into_an_effect_matches_a_full_repaint() {
    register_frost();
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let spot = Rc::new(Cell::new(false));
    let region = rect(16., 8., 32., 32.);
    let paint: Paint = {
        let spot = spot.clone();
        Rc::new(move |window: &mut Window| {
            halves(window);
            if spot.get() {
                window.paint_quad(fill(rect(40., 34., 12., 10.), rgb(0xFF0000)));
            }
            frost(window, region);
        })
    };
    let handle = open(cx, paint);
    let id = handle.window_id();
    cx.draw_window(id).expect("the first frame");
    let mut gpu = Offscreen::new([W, H]).expect("a GPU adapter");
    cx.update_window(id, |window, _| {
        gpu.render(window.scene(), 1., &window.text.atlas, white())
    });

    spot.set(true);
    handle
        .update(cx, |_, _, cx| cx.notify())
        .expect("the window is open");
    let frame = cx.draw_window(id).expect("the spot draws a frame");
    assert!(
        !frame.damage.iter().any(|d| d.covers(&region)),
        "the spot's own damage doesn't cover the effect"
    );
    cx.update_window(id, |window, _| {
        gpu.render_damage(
            window.scene(),
            &frame.damage,
            1.,
            &window.text.atlas,
            white(),
        )
    });
    let patched = gpu.read();
    let full = rendered(cx, handle);

    let differing: Vec<(u32, u32)> = (0..H)
        .flat_map(|y| (0..W).map(move |x| (x, y)))
        .filter(|&(x, y)| pixel(&patched, x, y) != pixel(&full, x, y))
        .collect();
    assert!(
        differing.is_empty(),
        "{} pixels differ from a full repaint, first {:?}",
        differing.len(),
        differing.first()
    );
}

#[test]
fn an_effect_that_would_cover_a_guarded_surface_is_refused_naming_it() {
    let app = App::start(Dispatcher::test());
    let cx = &mut *app.borrow_mut();
    let refusals = Rc::new(std::cell::RefCell::new(Vec::new()));
    let paint: Paint = {
        let refusals = refusals.clone();
        Rc::new(move |window: &mut Window| {
            window.guard_from_chrome("card", rect(40., 30., 20., 10.));
            for (name, at) in [
                ("beside", rect(0., 0., 30., 20.)),
                ("over", rect(30., 20., 20., 20.)),
            ] {
                let painted = window.paint_chrome_effect(
                    at,
                    name.into(),
                    "frost@1".into(),
                    vec![4., 0., 0., 0., 0.],
                    None,
                    None,
                    Corners::default(),
                    px(0.),
                );
                if let Err(refusal) = painted {
                    refusals
                        .borrow_mut()
                        .push((refusal.effect.to_string(), refusal.over.to_string()));
                }
            }
        })
    };
    let handle = open(cx, paint);
    cx.draw_window(handle.window_id()).expect("a frame");

    assert_eq!(
        *refusals.borrow(),
        vec![("over".to_string(), "card".to_string())]
    );
}
