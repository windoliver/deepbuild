use deep_canvas_scene3d::frames::Frames;
use deep_canvas_scene3d::image::ImagePick;
use deep_canvas_scene3d::lod::Mask;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{Facing, Image, Labels, Scene};
use deep_gpu::device::{Backend, Gpu};
use deep_scene3d_render::{draw_offscreen, Planted, Renderer};
use serde_json::json;

const SIZE: [u32; 2] = [160, 120];
const ICON_PX: u32 = 16;

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"accent": "#1aa3c8", "ground": "#000000"}})).unwrap()
}

fn unit_with_icon(level: Option<u32>) -> Scene {
    let doc = json!({
        "format": 1, "profile": "scene", "title": "T", "size": SIZE, "camera": "cam",
        "layers": {"main": {"writer": "w", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a000", "layer": "main",
                "kind": "camera@1", "params": {"projection": "perspective",
                "position": [0, 1, 8], "target": [0, 1, 0], "fov": 40, "near": 0.1, "far": 100}},
            "sun": {"id": "sun", "name": "sun", "order": "a001", "layer": "main",
                "kind": "light.sun@1", "params": {"illuminance": 3, "color": [1, 1, 1], "shadow": false},
                "at": {"rot": [-35, 25, 0]}},
            "stone": {"id": "stone", "name": "stone", "order": "a009", "layer": "main",
                "kind": "material@1", "params": {"base_color": [0.1, 0.6, 0.2], "roughness": 1}},
            "tank": {"id": "tank", "name": "tank", "order": "a002", "layer": "main",
                "kind": "mark.box@1", "material": "stone", "params": {"size": [2, 2, 1]}, "at": {"pos": [0, 1, 0]}},
        },
    });
    let mut labels = Labels::new();
    let mut frames = Frames::new(&doc, &look(), &mut labels).unwrap();
    frames
        .at(0, SIZE, &Default::default(), &mut labels)
        .unwrap();
    let mut scene = frames.scene().clone();
    let layer = (scene.layers.iter_mut())
        .find(|l| l.solids.iter().any(|s| s.id == "tank"))
        .expect("the tank's layer");
    for s in &mut layer.solids {
        s.mask = level.map(|level| Mask {
            level,
            lower: false,
            pair: false,
        });
    }
    layer.images.push(Image {
        id: "tank".into(),
        asset: String::new(),
        pos: [0.0, 1.0, 0.6],
        size: [f64::from(ICON_PX); 2],
        world: false,
        facing: Facing::Camera,
        axes: [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]],
        fog: false,
        tint: [255, 0, 255],
        offset: [0.0; 2],
        pick: ImagePick::Whole,
        mask: level.map(|level| Mask {
            level,
            lower: true,
            pair: false,
        }),
    });
    scene
}

fn icon_pixels_shown(level: Option<u32>) -> u32 {
    let gpu = Gpu::open(Backend::Gpu).expect("this test runs on the machine's GPU");
    let device = gpu.device();
    let mut renderer = Renderer::new(&device, Planted::default());
    let bytes = draw_offscreen(
        &device,
        &mut renderer,
        &unit_with_icon(level),
        &look(),
        None,
    )
    .expect("a frame");
    let [cx, cy] = [SIZE[0] / 2, SIZE[1] / 2];
    let half = ICON_PX / 2 - 1;
    let mut shown = 0;
    for y in cy - half..cy + half {
        for x in cx - half..cx + half {
            let i = ((y * SIZE[0] + x) * 4) as usize;
            let [b, g, r] = [bytes[i], bytes[i + 1], bytes[i + 2]];
            if r > 150 && b > 150 && g < 90 {
                shown += 1;
            }
        }
    }
    shown
}

#[test]
fn an_icon_inside_its_band_margin_keeps_only_its_share_of_the_pixels_over_its_mesh() {
    let all = (2 * (ICON_PX / 2 - 1)).pow(2);
    assert_eq!(
        icon_pixels_shown(None),
        all,
        "an unmasked icon covers its quad"
    );
    let half = icon_pixels_shown(Some(32));
    assert!(
        half > all / 4 && half < all * 3 / 4,
        "at blend level 32 of 64 the icon keeps about half its {all} pixels, not {half}"
    );
    assert_eq!(
        icon_pixels_shown(Some(0)),
        0,
        "at level 0 the mesh keeps every pixel"
    );
}
