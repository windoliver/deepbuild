use std::mem::MaybeUninit;
use std::ptr::NonNull;

use rav1d::include::dav1d::data::Dav1dData;
use rav1d::include::dav1d::dav1d::{Dav1dContext, Dav1dSettings};
use rav1d::include::dav1d::headers::DAV1D_PIXEL_LAYOUT_I420;
use rav1d::include::dav1d::picture::Dav1dPicture;
use rav1d::src::lib as dav1d;
#[cfg(not(target_os = "macos"))]
use serde_json::{json, Value};

use crate::{Coded, Picture};

const AGAIN: i32 = -libc::EAGAIN;

#[cfg(not(target_os = "macos"))]
pub fn decoder() -> Value {
    json!({"name": "rav1d", "version": dav1d::rav1d_version(), "hardware": false})
}

#[cfg(not(target_os = "macos"))]
pub fn encoder() -> Value {
    json!({"name": "rav1e AV1", "version": rav1e::version::short(), "hardware": false})
}

struct Decoder(Option<Dav1dContext>);

impl Drop for Decoder {
    fn drop(&mut self) {
        unsafe { dav1d::dav1d_close(Some(NonNull::from(&mut self.0))) };
    }
}

impl Decoder {
    fn open() -> Result<Decoder, String> {
        let mut s = MaybeUninit::<Dav1dSettings>::uninit();
        let mut s = unsafe {
            dav1d::dav1d_default_settings(NonNull::new_unchecked(s.as_mut_ptr()));
            s.assume_init()
        };
        s.n_threads = std::thread::available_parallelism().map_or(1, |n| n.get().min(8)) as i32;
        s.max_frame_delay = 1;
        let mut d = Decoder(None);
        let r = unsafe {
            dav1d::dav1d_open(Some(NonNull::from(&mut d.0)), Some(NonNull::from(&mut s)))
        };
        match (r.0, d.0.is_some()) {
            (0, true) => Ok(d),
            (e, _) => Err(format!("the AV1 decoder didn't open ({e})")),
        }
    }

    fn send(&mut self, sample: usize, bytes: &[u8], out: &mut Vec<Picture>) -> Result<(), String> {
        let mut data = Dav1dData::default();
        let at = unsafe { dav1d::dav1d_data_create(Some(NonNull::from(&mut data)), bytes.len()) };
        if at.is_null() {
            return Err(format!("sample {sample} has no room to decode"));
        }
        unsafe { std::ptr::copy_nonoverlapping(bytes.as_ptr(), at, bytes.len()) };
        data.m.timestamp = sample as i64;
        while data.sz > 0 {
            let r = unsafe { dav1d::dav1d_send_data(self.0, Some(NonNull::from(&mut data))) };
            match r.0 {
                0 => {}
                AGAIN => {
                    self.take(out)?;
                }
                e => {
                    unsafe { dav1d::dav1d_data_unref(Some(NonNull::from(&mut data))) };
                    return Err(format!("sample {sample} didn't decode ({e})"));
                }
            }
        }
        self.take(out).map(drop)
    }

    fn take(&mut self, out: &mut Vec<Picture>) -> Result<bool, String> {
        let mut p = Dav1dPicture::default();
        let r = unsafe { dav1d::dav1d_get_picture(self.0, Some(NonNull::from(&mut p))) };
        match r.0 {
            0 => {
                let picture = planes(&p);
                unsafe { dav1d::dav1d_picture_unref(Some(NonNull::from(&mut p))) };
                out.push(picture?);
                Ok(true)
            }
            AGAIN => Ok(false),
            e => Err(format!("a picture didn't decode ({e})")),
        }
    }
}

fn planes(p: &Dav1dPicture) -> Result<Picture, String> {
    let (w, h, bpc) = (p.p.w as usize, p.p.h as usize, p.p.bpc as u32);
    if p.p.layout != DAV1D_PIXEL_LAYOUT_I420 {
        return Err("an AV1 picture that isn't 4:2:0".into());
    }
    let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
    let mut planes = Vec::with_capacity(w * h + 2 * cw * ch);
    for (k, (pw, ph)) in [(w, h), (cw, ch), (cw, ch)].into_iter().enumerate() {
        let base = p.data[k]
            .ok_or("an AV1 picture without its planes")?
            .as_ptr() as *const u8;
        let stride = p.stride[k.min(1)] as usize;
        for y in 0..ph {
            let row = unsafe { base.add(y * stride) };
            match bpc {
                8 => planes.extend_from_slice(unsafe { std::slice::from_raw_parts(row, pw) }),
                _ => {
                    let wide = unsafe { std::slice::from_raw_parts(row as *const u16, pw) };
                    let (shift, half) = (bpc - 8, 1u32 << (bpc - 9));
                    planes.extend(
                        wide.iter()
                            .map(|v| ((*v as u32 + half) >> shift).min(255) as u8),
                    );
                }
            }
        }
    }
    Ok(Picture {
        sample: p.m.timestamp as usize,
        width: w,
        height: h,
        planes,
    })
}

pub fn decode(
    samples: &[(usize, &[u8])],
    each: &mut dyn FnMut(Picture) -> Result<(), String>,
) -> Result<(), String> {
    let mut d = Decoder::open()?;
    let mut out = Vec::new();
    for (i, bytes) in samples {
        d.send(*i, bytes, &mut out)?;
        out.drain(..).try_for_each(&mut *each)?;
    }
    while d.take(&mut out)? {}
    out.into_iter().try_for_each(each)
}

pub fn encode(
    frames: impl Iterator<Item = Result<Vec<u8>, String>>,
    (w, h): (usize, usize),
    step: (u64, u64),
    gop: Option<u32>,
) -> Result<(Vec<Coded>, Vec<u8>), String> {
    use rav1e::prelude::*;
    let mut enc = EncoderConfig::with_speed_preset(10);
    (enc.width, enc.height, enc.bit_depth) = (w, h, 8);
    enc.chroma_sampling = ChromaSampling::Cs420;
    enc.time_base = Rational::new(step.0.max(1), step.1.max(1));
    enc.low_latency = true;
    enc.quantizer = 60;
    if let Some(g) = gop {
        (enc.min_key_frame_interval, enc.max_key_frame_interval) = (g as u64, g.max(1) as u64);
    }
    enc.pixel_range = PixelRange::Limited;
    enc.color_description = Some(ColorDescription {
        color_primaries: ColorPrimaries::BT709,
        transfer_characteristics: TransferCharacteristics::BT709,
        matrix_coefficients: MatrixCoefficients::BT709,
    });
    let mut ctx: Context<u8> = (Config::new().with_encoder_config(enc).new_context())
        .map_err(|e| format!("the AV1 encoder didn't open: {e}"))?;
    let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
    let mut coded = Vec::new();
    let mut drain = |ctx: &mut Context<u8>| -> Result<(), String> {
        loop {
            match ctx.receive_packet() {
                Ok(p) => coded.push(Coded {
                    key: p.frame_type == FrameType::KEY,
                    bytes: match p.data.starts_with(&[0x12, 0]) {
                        true => p.data[2..].to_vec(),
                        false => p.data,
                    },
                }),
                Err(EncoderStatus::Encoded) => {}
                Err(EncoderStatus::NeedMoreData | EncoderStatus::LimitReached) => return Ok(()),
                Err(e) => return Err(format!("the AV1 encoder stopped: {e}")),
            }
        }
    };
    for (k, frame) in frames.enumerate() {
        let i420 = frame?;
        if i420.len() != w * h + 2 * cw * ch {
            return Err(format!("frame {k} isn't its I420 planes"));
        }
        let (y, uv) = i420.split_at(w * h);
        let (u, v) = uv.split_at(cw * ch);
        let mut f = ctx.new_frame();
        f.planes[0].copy_from_raw_u8(y, w, 1);
        f.planes[1].copy_from_raw_u8(u, cw, 1);
        f.planes[2].copy_from_raw_u8(v, cw, 1);
        ctx.send_frame(f).map_err(|e| e.to_string())?;
        drain(&mut ctx)?;
    }
    ctx.flush();
    drain(&mut ctx)?;
    Ok((coded, ctx.container_sequence_header()))
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn moving(w: usize, h: usize, n: usize) -> Vec<Vec<u8>> {
        let (cw, ch) = (w.div_ceil(2), h.div_ceil(2));
        (0..n)
            .map(|k| {
                let y = (0..w * h).map(|i| ((i % w) * 3 + (i / w) * 2 + k * 9) as u8);
                let u = (0..cw * ch).map(|i| (64 + (i % cw) * 4 + k) as u8);
                let v = (0..cw * ch).map(|i| (192 - (i / cw) * 4) as u8);
                y.chain(u).chain(v).collect()
            })
            .collect()
    }

    fn psnr(a: &[u8], b: &[u8]) -> f64 {
        let se: f64 = a
            .iter()
            .zip(b)
            .map(|(x, y)| (*x as f64 - *y as f64).powi(2))
            .sum();
        10.0 * (255.0f64.powi(2) / (se / a.len() as f64).max(1e-9)).log10()
    }

    #[test]
    fn frames_encode_to_av1_and_decode_back_in_order_to_their_planes() {
        let (w, h) = (66, 38);
        let frames = moving(w, h, 8);
        let (coded, record) = encode(
            frames.clone().into_iter().map(Ok),
            (w, h),
            (1001, 30000),
            Some(4),
        )
        .unwrap();
        assert_eq!(coded.len(), 8);
        assert_eq!(
            coded.iter().map(|c| c.key).collect::<Vec<_>>(),
            [true, false, false, false, true, false, false, false]
        );
        assert_eq!(record[0], 0x81);
        let samples: Vec<(usize, &[u8])> = coded.iter().map(|c| &c.bytes[..]).enumerate().collect();
        let mut pictures = Vec::new();
        decode(&samples, &mut |p| {
            pictures.push(p);
            Ok(())
        })
        .unwrap();
        assert_eq!(
            pictures.iter().map(|p| p.sample).collect::<Vec<_>>(),
            (0..8).collect::<Vec<_>>()
        );
        for (p, f) in pictures.iter().zip(&frames) {
            assert_eq!((p.width, p.height, p.planes.len()), (w, h, f.len()));
            assert!(psnr(&p.planes, f) > 30.0, "{}", psnr(&p.planes, f));
        }
    }
}
