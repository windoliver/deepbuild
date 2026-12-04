use std::ffi::c_void;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use block2::RcBlock;
use objc2::encode::{Encode, Encoding, RefEncode};
use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::{AnyObject, Bool};
use objc2::{class, msg_send};
use objc2_foundation::{NSError, NSNumber, NSString, NSURL};

#[repr(C)]
#[derive(Clone, Copy)]
struct CMTime {
    value: i64,
    timescale: i32,
    flags: u32,
    epoch: i64,
}

unsafe impl Encode for CMTime {
    const ENCODING: Encoding = Encoding::Struct(
        "?",
        &[
            Encoding::LongLong,
            Encoding::Int,
            Encoding::UInt,
            Encoding::LongLong,
        ],
    );
}

#[repr(C)]
struct CVBuffer {
    _opaque: [u8; 0],
}

unsafe impl RefEncode for CVBuffer {
    const ENCODING_REF: Encoding = Encoding::Pointer(&Encoding::Struct("__CVBuffer", &[]));
}

const BGRA: u32 = u32::from_be_bytes(*b"BGRA");
const WRITER_COMPLETED: isize = 2;
const WAIT: Duration = Duration::from_secs(10);

#[link(name = "AVFoundation", kind = "framework")]
extern "C" {
    static AVFileTypeMPEG4: &'static NSString;
    static AVMediaTypeVideo: &'static NSString;
    static AVVideoCodecKey: &'static NSString;
    static AVVideoCodecTypeH264: &'static NSString;
    static AVVideoWidthKey: &'static NSString;
    static AVVideoHeightKey: &'static NSString;
}

#[link(name = "CoreVideo", kind = "framework")]
extern "C" {
    fn CVPixelBufferCreate(
        allocator: *const c_void,
        width: usize,
        height: usize,
        format: u32,
        attributes: *const c_void,
        out: *mut *mut CVBuffer,
    ) -> i32;
    fn CVPixelBufferLockBaseAddress(buffer: *mut CVBuffer, flags: u64) -> i32;
    fn CVPixelBufferUnlockBaseAddress(buffer: *mut CVBuffer, flags: u64) -> i32;
    fn CVPixelBufferGetBaseAddress(buffer: *mut CVBuffer) -> *mut u8;
    fn CVPixelBufferGetBytesPerRow(buffer: *mut CVBuffer) -> usize;
    fn CVPixelBufferRelease(buffer: *mut CVBuffer);
}

pub struct Recorder {
    writer: Retained<AnyObject>,
    input: Retained<AnyObject>,
    adaptor: Retained<AnyObject>,
    width: u32,
    height: u32,
    fps: u32,
    frames: u64,
}

fn writer_error(writer: &AnyObject) -> String {
    let error: Option<Retained<NSError>> = unsafe { msg_send![writer, error] };
    error.map_or_else(String::new, |e| e.to_string())
}

impl Recorder {
    pub fn new(path: &Path, width: u32, height: u32, fps: u32) -> Result<Recorder, String> {
        if width == 0 || height == 0 || fps == 0 {
            return Err(format!("a recording of {width}x{height} at {fps} fps"));
        }
        autoreleasepool(|_| unsafe {
            let url = NSURL::fileURLWithPath(&NSString::from_str(&path.to_string_lossy()));
            let mut err: *mut NSError = std::ptr::null_mut();
            let writer: Option<Retained<AnyObject>> = msg_send![class!(AVAssetWriter),
                assetWriterWithURL: &*url, fileType: AVFileTypeMPEG4, error: &mut err];
            let writer = writer.ok_or_else(|| {
                format!(
                    "AVAssetWriter: {}",
                    err.as_ref().map_or(String::new(), |e| e.to_string())
                )
            })?;
            let settings: Retained<AnyObject> = msg_send![class!(NSMutableDictionary), dictionary];
            let w = NSNumber::numberWithInt(width as i32);
            let h = NSNumber::numberWithInt(height as i32);
            let _: () =
                msg_send![&*settings, setObject: AVVideoCodecTypeH264, forKey: AVVideoCodecKey];
            let _: () = msg_send![&*settings, setObject: &*w, forKey: AVVideoWidthKey];
            let _: () = msg_send![&*settings, setObject: &*h, forKey: AVVideoHeightKey];
            let input: Retained<AnyObject> = msg_send![class!(AVAssetWriterInput),
                assetWriterInputWithMediaType: AVMediaTypeVideo, outputSettings: &*settings];
            let _: () = msg_send![&*input, setExpectsMediaDataInRealTime: Bool::NO];
            let adaptor: Retained<AnyObject> = msg_send![class!(AVAssetWriterInputPixelBufferAdaptor),
                assetWriterInputPixelBufferAdaptorWithAssetWriterInput: &*input,
                sourcePixelBufferAttributes: std::ptr::null::<AnyObject>()];
            let can: Bool = msg_send![&*writer, canAddInput: &*input];
            if !can.as_bool() {
                return Err("the recording takes no video input".into());
            }
            let _: () = msg_send![&*writer, addInput: &*input];
            let started: Bool = msg_send![&*writer, startWriting];
            if !started.as_bool() {
                return Err(format!(
                    "the recording didn't start: {}",
                    writer_error(&writer)
                ));
            }
            let zero = CMTime {
                value: 0,
                timescale: fps as i32,
                flags: 1,
                epoch: 0,
            };
            let _: () = msg_send![&*writer, startSessionAtSourceTime: zero];
            Ok(Recorder {
                writer,
                input,
                adaptor,
                width,
                height,
                fps,
                frames: 0,
            })
        })
    }

    pub fn push(&mut self, frame: &deep_pixels::RgbaImage) -> Result<(), String> {
        if frame.dimensions() != (self.width, self.height) {
            return Err(format!(
                "a {}x{} frame in a {}x{} recording",
                frame.width(),
                frame.height(),
                self.width,
                self.height
            ));
        }
        let buffer = self.bgra(frame)?;
        let appended = self.append(buffer);
        unsafe { CVPixelBufferRelease(buffer) };
        appended?;
        self.frames += 1;
        Ok(())
    }

    fn bgra(&self, frame: &deep_pixels::RgbaImage) -> Result<*mut CVBuffer, String> {
        let mut buffer: *mut CVBuffer = std::ptr::null_mut();
        unsafe {
            let made = CVPixelBufferCreate(
                std::ptr::null(),
                self.width as usize,
                self.height as usize,
                BGRA,
                std::ptr::null(),
                &mut buffer,
            );
            if made != 0 || buffer.is_null() {
                return Err(format!("CVPixelBufferCreate: {made}"));
            }
            if CVPixelBufferLockBaseAddress(buffer, 0) != 0 {
                CVPixelBufferRelease(buffer);
                return Err("the frame's buffer didn't lock".into());
            }
            let base = CVPixelBufferGetBaseAddress(buffer);
            let stride = CVPixelBufferGetBytesPerRow(buffer);
            let row = self.width as usize * 4;
            for (y, src) in frame.as_raw().chunks_exact(row).enumerate() {
                let dst = std::slice::from_raw_parts_mut(base.add(y * stride), row);
                for (d, s) in dst
                    .as_chunks_mut::<4>()
                    .0
                    .iter_mut()
                    .zip(src.as_chunks::<4>().0)
                {
                    d.copy_from_slice(&[s[2], s[1], s[0], s[3]]);
                }
            }
            CVPixelBufferUnlockBaseAddress(buffer, 0);
        }
        Ok(buffer)
    }

    fn append(&self, buffer: *mut CVBuffer) -> Result<(), String> {
        let began = Instant::now();
        loop {
            let ready: Bool = unsafe { msg_send![&*self.input, isReadyForMoreMediaData] };
            if ready.as_bool() {
                break;
            }
            if began.elapsed() > WAIT {
                return Err(format!(
                    "the recording never took frame {}: {}",
                    self.frames,
                    writer_error(&self.writer)
                ));
            }
            std::thread::sleep(Duration::from_millis(1));
        }
        let at = CMTime {
            value: self.frames as i64,
            timescale: self.fps as i32,
            flags: 1,
            epoch: 0,
        };
        let ok: Bool = autoreleasepool(|_| unsafe {
            msg_send![&*self.adaptor, appendPixelBuffer: buffer, withPresentationTime: at]
        });
        if ok.as_bool() {
            Ok(())
        } else {
            Err(format!(
                "the recording refused frame {}: {}",
                self.frames,
                writer_error(&self.writer)
            ))
        }
    }

    pub fn finish(self) -> Result<u64, String> {
        let done = Arc::new(AtomicBool::new(false));
        let flag = done.clone();
        let block = RcBlock::new(move || flag.store(true, Ordering::SeqCst));
        unsafe {
            let _: () = msg_send![&*self.input, markAsFinished];
            let _: () = msg_send![&*self.writer, finishWritingWithCompletionHandler: &*block];
        }
        let began = Instant::now();
        while !done.load(Ordering::SeqCst) {
            if began.elapsed() > WAIT {
                return Err("the recording never finished".into());
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        let status: isize = unsafe { msg_send![&*self.writer, status] };
        if status != WRITER_COMPLETED {
            return Err(format!(
                "the recording ended {status}: {}",
                writer_error(&self.writer)
            ));
        }
        Ok(self.frames)
    }
}

#[cfg(test)]
mod tests {
    use super::Recorder;

    fn boxes(bytes: &[u8]) -> Vec<([u8; 4], &[u8])> {
        let mut out = Vec::new();
        let mut at = 0;
        while at + 8 <= bytes.len() {
            let kind: [u8; 4] = bytes[at + 4..at + 8].try_into().unwrap();
            let (size, header) = match u32::from_be_bytes(bytes[at..at + 4].try_into().unwrap()) {
                0 => (bytes.len() - at, 8),
                1 if at + 16 <= bytes.len() => (
                    u64::from_be_bytes(bytes[at + 8..at + 16].try_into().unwrap()) as usize,
                    16,
                ),
                n => (n as usize, 8),
            };
            if size < header || at + size > bytes.len() {
                break;
            }
            out.push((kind, &bytes[at + header..at + size]));
            at += size;
        }
        out
    }

    fn child<'a>(bytes: &'a [u8], path: &[&[u8; 4]]) -> Vec<&'a [u8]> {
        let Some((first, rest)) = path.split_first() else {
            return vec![bytes];
        };
        boxes(bytes)
            .into_iter()
            .filter(|(kind, _)| kind == *first)
            .flat_map(|(_, body)| child(body, rest))
            .collect()
    }

    fn video_samples(file: &[u8]) -> Vec<u32> {
        child(file, &[b"moov", b"trak"])
            .into_iter()
            .filter(|trak| {
                child(trak, &[b"mdia", b"hdlr"])
                    .first()
                    .is_some_and(|h| &h[8..12] == b"vide")
            })
            .flat_map(|trak| child(trak, &[b"mdia", b"minf", b"stbl", b"stsz"]))
            .map(|stsz| u32::from_be_bytes(stsz[8..12].try_into().unwrap()))
            .collect()
    }

    #[test]
    fn a_recording_of_150_frames_is_an_mp4_whose_video_track_holds_150_samples() {
        let dir = std::env::temp_dir().join(format!("deep-chrome-record-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("lit.mp4");
        let (w, h) = (320, 200);
        let mut recorder = Recorder::new(&path, w, h, 30).unwrap();
        for i in 0..150u32 {
            let frame = deep_pixels::RgbaImage::from_fn(w, h, |x, y| {
                deep_pixels::Rgba([
                    ((x + i * 2) % 256) as u8,
                    (y % 256) as u8,
                    (i % 256) as u8,
                    255,
                ])
            });
            recorder.push(&frame).unwrap();
        }
        let frames = recorder.finish().unwrap();
        let file = std::fs::read(&path).unwrap();
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(&file[4..8], b"ftyp");
        assert_eq!(frames, 150);
        assert_eq!(video_samples(&file), vec![150]);
    }
}
