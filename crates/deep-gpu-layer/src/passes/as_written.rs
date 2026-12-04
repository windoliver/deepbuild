use deep_gpu::device::Device;
use serde_json::json;

use super::gpu::{self, Draw, Out};
use super::Ran;

const SIZE: [u32; 2] = [4, 2];
const T: f32 = 0.2;
const GAIN: f64 = 0.6;
const SOURCE: &str = "fn pass(i: In) -> Out {\n  var o: Out;\n  o.color = vec4<f32>(i.screen_uv.x, f32(i.pixel.y), i.gain, i.t);\n  return o;\n}\n";

fn reference() -> Vec<f64> {
    (0..SIZE[1])
        .flat_map(|y| {
            (0..SIZE[0]).flat_map(move |x| {
                [
                    (f64::from(x) + 0.5) / f64::from(SIZE[0]),
                    f64::from(y),
                    GAIN,
                    f64::from(T),
                ]
            })
        })
        .collect()
}

pub fn run(device: &Device, twin: bool) -> Result<Ran, String> {
    let op = json!({
        "kind": "pass",
        "inputs": {
            "gain": {"type": "f32", "default": GAIN},
            "t": {"type": "f32", "from": {"time": "t"}},
        },
        "outputs": {},
    });
    let module = deep_canvas_effects::source::as_written(&op, SOURCE, SIZE, T)?;
    let source = gpu::twin(
        &module,
        twin,
        "pos.xy / vec2<f32>(4.0, 2.0)",
        "pos.xy / vec2<f32>(2.0, 4.0)",
    )?;
    let tex = gpu::draw(
        device,
        Draw::full_screen(&source, "vs_as_written", "fs_as_written", SIZE),
    )?;
    Ok(Ran {
        gpu: Out::from_bytes(SIZE, 4, &gpu::read_texture(device, &tex, 4)),
        cpu: Out::from_unit(SIZE, 4, &reference()),
    })
}
