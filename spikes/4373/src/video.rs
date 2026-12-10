use rav1e::prelude::*;
use std::io::Write;

pub struct Webm<W: Write> {
    out: W,
    cluster_at: Option<u64>,
}

fn vint_size(n: u64) -> Vec<u8> {
    let mut len = 1;
    while len < 8 && n >= (1u64 << (7 * len)) - 1 {
        len += 1;
    }
    let v = n | (1u64 << (7 * len));
    v.to_be_bytes()[8 - len..].to_vec()
}

fn id_bytes(id: u32) -> Vec<u8> {
    let b = id.to_be_bytes();
    let skip = b.iter().position(|&x| x != 0).unwrap_or(3);
    b[skip..].to_vec()
}

fn el(id: u32, body: &[u8]) -> Vec<u8> {
    let mut v = id_bytes(id);
    v.extend(vint_size(body.len() as u64));
    v.extend_from_slice(body);
    v
}

fn uint(id: u32, n: u64) -> Vec<u8> {
    let b = n.to_be_bytes();
    let skip = b.iter().position(|&x| x != 0).unwrap_or(7);
    el(id, &b[skip..])
}

const UNKNOWN: [u8; 8] = [0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF];

impl<W: Write> Webm<W> {
    pub fn new(mut out: W, width: usize, height: usize, av1c: &[u8]) -> std::io::Result<Self> {
        let header = [
            uint(0x4286, 1),
            uint(0x42F7, 1),
            uint(0x42F2, 4),
            uint(0x42F3, 8),
            el(0x4282, b"webm"),
            uint(0x4287, 4),
            uint(0x4285, 2),
        ]
        .concat();
        out.write_all(&el(0x1A45DFA3, &header))?;
        out.write_all(&id_bytes(0x18538067))?;
        out.write_all(&UNKNOWN)?;
        let info = [uint(0x2AD7B1, 1_000_000), el(0x4D80, b"spike-4373"), el(0x5741, b"spike-4373")].concat();
        out.write_all(&el(0x1549A966, &info))?;
        let video = [uint(0xB0, width as u64), uint(0xBA, height as u64)].concat();
        let track = [
            uint(0xD7, 1),
            uint(0x73C5, 1),
            uint(0x83, 1),
            el(0x86, b"V_AV1"),
            el(0x63A2, av1c),
            el(0xE0, &video),
        ]
        .concat();
        out.write_all(&el(0x1654AE6B, &el(0xAE, &track)))?;
        Ok(Self { out, cluster_at: None })
    }

    pub fn frame(&mut self, at_ms: u64, key: bool, data: &[u8]) -> std::io::Result<()> {
        let rel = match self.cluster_at {
            Some(c) if !key && at_ms - c < 30_000 => at_ms - c,
            _ => {
                self.out.write_all(&id_bytes(0x1F43B675))?;
                self.out.write_all(&UNKNOWN)?;
                self.out.write_all(&uint(0xE7, at_ms))?;
                self.cluster_at = Some(at_ms);
                0
            }
        };
        let mut block = vec![0x81];
        block.extend((rel as i16).to_be_bytes());
        block.push(if key { 0x80 } else { 0 });
        block.extend_from_slice(data);
        self.out.write_all(&el(0xA3, &block))
    }
}

pub struct Encoder {
    ctx: Context<u8>,
    width: usize,
    height: usize,
    y: Vec<u8>,
    u: Vec<u8>,
    v: Vec<u8>,
}

impl Encoder {
    pub fn new(width: usize, height: usize, fps: u64, speed: u8) -> Self {
        let mut enc = EncoderConfig::with_speed_preset(speed);
        enc.width = width;
        enc.height = height;
        enc.time_base = Rational::new(1, fps);
        enc.low_latency = true;
        enc.min_key_frame_interval = 0;
        enc.max_key_frame_interval = fps * 10;
        enc.bitrate = 0;
        enc.quantizer = 120;
        enc.speed_settings.rdo_lookahead_frames = 1;
        let ctx = Config::new().with_encoder_config(enc).with_threads(1).new_context().expect("a valid encoder config");
        Self { ctx, width, height, y: vec![0; width * height], u: vec![0; width * height / 4], v: vec![0; width * height / 4] }
    }

    pub fn av1c(&self) -> Vec<u8> {
        self.ctx.container_sequence_header()
    }

    pub fn send_rgb(&mut self, rgb: &[u8], src_w: usize, src_h: usize) {
        let (w, h) = (self.width, self.height);
        for yy in 0..h {
            for xx in 0..w {
                let sx = xx.min(src_w - 1);
                let sy = yy.min(src_h - 1);
                let o = (sy * src_w + sx) * 3;
                let (r, g, b) = (rgb[o] as i32, rgb[o + 1] as i32, rgb[o + 2] as i32);
                self.y[yy * w + xx] = (((66 * r + 129 * g + 25 * b + 128) >> 8) + 16) as u8;
                if yy % 2 == 0 && xx % 2 == 0 {
                    let i = (yy / 2) * (w / 2) + xx / 2;
                    self.u[i] = (((-38 * r - 74 * g + 112 * b + 128) >> 8) + 128) as u8;
                    self.v[i] = (((112 * r - 94 * g - 18 * b + 128) >> 8) + 128) as u8;
                }
            }
        }
        let mut f = self.ctx.new_frame();
        f.planes[0].copy_from_raw_u8(&self.y, w, 1);
        f.planes[1].copy_from_raw_u8(&self.u, w / 2, 1);
        f.planes[2].copy_from_raw_u8(&self.v, w / 2, 1);
        self.ctx.send_frame(f).expect("the encoder takes a frame");
    }

    pub fn flush(&mut self) {
        self.ctx.flush();
    }

    pub fn packets(&mut self) -> Vec<(u64, bool, Vec<u8>)> {
        let mut out = Vec::new();
        loop {
            match self.ctx.receive_packet() {
                Ok(p) => out.push((p.input_frameno, p.frame_type == FrameType::KEY, p.data)),
                Err(EncoderStatus::Encoded) => continue,
                Err(_) => return out,
            }
        }
    }
}
