use std::io::Read as _;
use std::sync::Arc;
use std::time::Duration;

use deep_canvas_effects::interp::Image;
use deep_effects_render::mips::{levels, Mips};
use serde_json::{json, Value};

#[derive(Clone, Copy, PartialEq)]
enum Format {
    Rgba8,
    Rgba16f,
}

impl Format {
    fn parse(s: &str) -> Format {
        match s {
            "rgba8unorm" => Format::Rgba8,
            "rgba16float" => Format::Rgba16f,
            other => panic!("unknown format {other}"),
        }
    }

    fn wgpu(self) -> wgpu::TextureFormat {
        match self {
            Format::Rgba8 => wgpu::TextureFormat::Rgba8Unorm,
            Format::Rgba16f => wgpu::TextureFormat::Rgba16Float,
        }
    }

    fn texel(self) -> usize {
        match self {
            Format::Rgba8 => 4,
            Format::Rgba16f => 8,
        }
    }

    fn encode(self, v: f64) -> Vec<u8> {
        match self {
            Format::Rgba8 => vec![(v.clamp(0.0, 1.0) * 255.0).round() as u8],
            Format::Rgba16f => half::f16::from_f64(v).to_bits().to_le_bytes().to_vec(),
        }
    }

    fn decode(self, bytes: &[u8]) -> Vec<f64> {
        match self {
            Format::Rgba8 => bytes.iter().map(|b| f64::from(*b) / 255.0).collect(),
            Format::Rgba16f => bytes
                .chunks_exact(2)
                .map(|c| half::f16::from_bits(u16::from_le_bytes([c[0], c[1]])).to_f64())
                .collect(),
        }
    }
}

fn mix(mut v: u32) -> u32 {
    v ^= v >> 16;
    v = v.wrapping_mul(0x7feb_352d);
    v ^= v >> 15;
    v = v.wrapping_mul(0x846c_a68b);
    v ^= v >> 16;
    v
}

fn pattern(format: Format, w: u32, h: u32) -> Vec<f64> {
    let mut out = Vec::new();
    for y in 0..h {
        for x in 0..w {
            for c in 0..4u32 {
                let v = mix(x.wrapping_mul(0x9e37_79b9) ^ mix(y.wrapping_add(0x51ed_270b)) ^ mix(c + 7));
                out.push(match format {
                    Format::Rgba8 => f64::from(v & 255) / 255.0,
                    Format::Rgba16f => f64::from(v % 1025) / 1024.0,
                });
            }
        }
    }
    out
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn rows(values: &[f64]) -> Value {
    Value::Array(values.chunks(4).map(|c| json!(c)).collect())
}

fn gpu(format: Format, w: u32, h: u32, bytes: &[u8]) -> Value {
    let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
    desc.backends = wgpu::Backends::PRIMARY;
    let instance = wgpu::Instance::new(desc);
    let adapter = match pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions::default())) {
        Ok(a) => a,
        Err(e) => return json!({ "adapter": null, "why": e.to_string() }),
    };
    let info = adapter.get_info();
    let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default()))
        .expect("the adapter opens a device");
    let d = deep_gpu::counted::Wgpu::new(device, Arc::new(deep_gpu::counted::Counts::default()));
    let count = levels([w, h]);
    let tex = d.create_texture(&wgpu::TextureDescriptor {
        label: Some("acceptance 4387"),
        size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
        mip_level_count: count,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: format.wgpu(),
        usage: wgpu::TextureUsages::STORAGE_BINDING
            | wgpu::TextureUsages::TEXTURE_BINDING
            | wgpu::TextureUsages::COPY_SRC
            | wgpu::TextureUsages::COPY_DST,
        view_formats: &[],
    });
    let texel = format.texel() as u32;
    queue.write_texture(
        wgpu::TexelCopyTextureInfo {
            texture: &tex,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        bytes,
        wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(w * texel), rows_per_image: Some(h) },
        wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
    );
    let mips = Mips::new(&d);
    let chain = mips.chain(&d, &tex);
    let mut encoder = d.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: None });
    chain.record(&mut encoder);
    let mut reads = Vec::new();
    for level in 0..count {
        let (lw, lh) = ((w >> level).max(1), (h >> level).max(1));
        let stride = (lw * texel).div_ceil(wgpu::COPY_BYTES_PER_ROW_ALIGNMENT) * wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let buf = d.create_buffer(&wgpu::BufferDescriptor {
            label: None,
            size: u64::from(stride * lh),
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });
        encoder.copy_texture_to_buffer(
            wgpu::TexelCopyTextureInfo {
                texture: &tex,
                mip_level: level,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            wgpu::TexelCopyBufferInfo {
                buffer: &buf,
                layout: wgpu::TexelCopyBufferLayout { offset: 0, bytes_per_row: Some(stride), rows_per_image: Some(lh) },
            },
            wgpu::Extent3d { width: lw, height: lh, depth_or_array_layers: 1 },
        );
        reads.push((lw, lh, stride, buf));
    }
    queue.submit([encoder.finish()]);
    let mut out = Vec::new();
    for (lw, lh, stride, buf) in reads {
        let slice = buf.slice(..);
        slice.map_async(wgpu::MapMode::Read, |r| r.expect("the readback maps"));
        d.poll(wgpu::PollType::Wait { submission_index: None, timeout: Some(Duration::from_secs(120)) })
            .expect("the GPU finishes the chain");
        let mapped = slice.get_mapped_range().expect("the readback is mapped");
        let mut tight = Vec::new();
        for row in 0..lh {
            let at = (row * stride) as usize;
            tight.extend_from_slice(&mapped[at..at + (lw * texel) as usize]);
        }
        drop(mapped);
        buf.unmap();
        out.push(json!({ "w": lw, "h": lh, "hex": hex(&tight), "values": rows(&format.decode(&tight)) }));
    }
    json!({ "adapter": info.name, "backend": format!("{:?}", info.backend), "levels": out })
}

fn cpu(w: u32, h: u32, values: &[f64]) -> Value {
    let mut image = Image::new(w, h);
    for (i, px) in image.px.iter_mut().enumerate() {
        px.copy_from_slice(&values[i * 4..i * 4 + 4]);
    }
    let levels: Vec<Value> = image
        .mips()
        .iter()
        .map(|m| json!({ "w": m.w, "h": m.h, "values": Value::Array(m.px.iter().map(|p| json!(p)).collect()) }))
        .collect();
    json!({ "levels": levels })
}

fn main() {
    let mut text = String::new();
    std::io::stdin().read_to_string(&mut text).expect("a request on stdin");
    let req: Value = serde_json::from_str(&text).expect("the request is JSON");
    let format = Format::parse(req["format"].as_str().expect("format"));
    let w = req["w"].as_u64().expect("w") as u32;
    let h = req["h"].as_u64().expect("h") as u32;
    let asked: Vec<f64> = match &req["texels"] {
        Value::Array(t) => t
            .iter()
            .flat_map(|px| px.as_array().expect("a texel is [r, g, b, a]").iter().map(|v| v.as_f64().expect("a number")).collect::<Vec<_>>())
            .collect(),
        _ => pattern(format, w, h),
    };
    assert_eq!(asked.len(), (w * h * 4) as usize, "one [r, g, b, a] per texel");
    let bytes: Vec<u8> = asked.iter().flat_map(|v| format.encode(*v)).collect();
    let stored = format.decode(&bytes);
    let gpu = if req["gpu"].as_bool().unwrap_or(true) { gpu(format, w, h, &bytes) } else { Value::Null };
    let out = json!({
        "level0": { "w": w, "h": h, "hex": hex(&bytes), "values": rows(&stored) },
        "gpu": gpu,
        "cpu": cpu(w, h, &stored),
    });
    println!("{out}");
}
