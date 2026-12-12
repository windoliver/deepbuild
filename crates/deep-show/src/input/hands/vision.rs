use objc2::rc::{autoreleasepool, Retained};
use objc2::runtime::AnyObject;
use objc2::AnyThread;
use objc2_av_foundation::{
    AVAsset, AVAssetReader, AVAssetReaderStatus, AVAssetReaderTrackOutput, AVMediaTypeVideo,
};
use objc2_core_media::CMTime;
use objc2_core_video::{
    kCVPixelBufferPixelFormatTypeKey, kCVPixelFormatType_32BGRA, CVPixelBuffer,
    CVPixelBufferGetBaseAddress, CVPixelBufferGetBytesPerRow, CVPixelBufferGetHeight,
    CVPixelBufferGetWidth, CVPixelBufferLockBaseAddress, CVPixelBufferLockFlags,
    CVPixelBufferUnlockBaseAddress,
};
use objc2_foundation::{NSDictionary, NSNumber, NSString, NSURL};
use objc2_image_io::CGImagePropertyOrientation;
use objc2_vision::{
    VNChirality, VNDetectHumanHandPoseRequest, VNHumanHandPoseObservation,
    VNHumanHandPoseObservationJointName, VNImageRequestHandler, VNRequest,
};

use super::{Detection, Frame, JOINTS, MOST_HANDS};

pub(crate) fn size(picture: &CVPixelBuffer) -> (usize, usize) {
    (
        CVPixelBufferGetWidth(picture),
        CVPixelBufferGetHeight(picture),
    )
}

pub(crate) fn bgra(picture: &CVPixelBuffer) -> (Vec<u8>, usize, usize) {
    let (w, h) = size(picture);
    let flags = CVPixelBufferLockFlags::ReadOnly;
    if unsafe { CVPixelBufferLockBaseAddress(picture, flags) } != 0 {
        return (Vec::new(), 0, 0);
    }
    let base = CVPixelBufferGetBaseAddress(picture) as *const u8;
    let stride = CVPixelBufferGetBytesPerRow(picture);
    let mut out = Vec::with_capacity(w * h * 4);
    if !base.is_null() {
        for y in 0..h {
            let row = unsafe { std::slice::from_raw_parts(base.add(y * stride), w * 4) };
            out.extend_from_slice(row);
        }
    }
    unsafe { CVPixelBufferUnlockBaseAddress(picture, flags) };
    (out, w, h)
}

pub(crate) fn small(picture: &CVPixelBuffer, to: [usize; 2]) -> Vec<u8> {
    let (full, w, h) = bgra(picture);
    let mut out = vec![0u8; to[0] * to[1] * 4];
    if full.is_empty() {
        return out;
    }
    for y in 0..to[1] {
        for x in 0..to[0] {
            let (sx, sy) = (x * w / to[0], y * h / to[1]);
            let i = (sy * w + sx) * 4;
            let o = (y * to[0] + x) * 4;
            out[o..o + 4].copy_from_slice(&[full[i + 2], full[i + 1], full[i], 255]);
        }
    }
    out
}

fn joint_names() -> [&'static VNHumanHandPoseObservationJointName; JOINTS] {
    use objc2_vision::*;
    unsafe {
        [
            VNHumanHandPoseObservationJointNameWrist,
            VNHumanHandPoseObservationJointNameThumbCMC,
            VNHumanHandPoseObservationJointNameThumbMP,
            VNHumanHandPoseObservationJointNameThumbIP,
            VNHumanHandPoseObservationJointNameThumbTip,
            VNHumanHandPoseObservationJointNameIndexMCP,
            VNHumanHandPoseObservationJointNameIndexPIP,
            VNHumanHandPoseObservationJointNameIndexDIP,
            VNHumanHandPoseObservationJointNameIndexTip,
            VNHumanHandPoseObservationJointNameMiddleMCP,
            VNHumanHandPoseObservationJointNameMiddlePIP,
            VNHumanHandPoseObservationJointNameMiddleDIP,
            VNHumanHandPoseObservationJointNameMiddleTip,
            VNHumanHandPoseObservationJointNameRingMCP,
            VNHumanHandPoseObservationJointNameRingPIP,
            VNHumanHandPoseObservationJointNameRingDIP,
            VNHumanHandPoseObservationJointNameRingTip,
            VNHumanHandPoseObservationJointNameLittleMCP,
            VNHumanHandPoseObservationJointNameLittlePIP,
            VNHumanHandPoseObservationJointNameLittleDIP,
            VNHumanHandPoseObservationJointNameLittleTip,
        ]
    }
}

fn observed(hand: &VNHumanHandPoseObservation) -> Option<Detection> {
    let mut points = [(0.0, 0.0); JOINTS];
    for (k, name) in joint_names().into_iter().enumerate() {
        let p = unsafe { hand.recognizedPointForJointName_error(name) }.ok()?;
        if unsafe { p.confidence() } <= 0.0 {
            return None;
        }
        let at = unsafe { p.location() };
        points[k] = (at.x, 1.0 - at.y);
    }
    let right = match unsafe { hand.chirality() } {
        VNChirality::Left => Some(false),
        VNChirality::Right => Some(true),
        _ => None,
    };
    Some(Detection {
        right,
        score: unsafe { hand.confidence() },
        points,
    })
}

pub(crate) fn detect(picture: &CVPixelBuffer, mirrored: bool) -> Result<Vec<Detection>, String> {
    autoreleasepool(|_| {
        let request = unsafe { VNDetectHumanHandPoseRequest::new() };
        unsafe { request.setMaximumHandCount(MOST_HANDS) };
        let options = NSDictionary::new();
        let handler = unsafe {
            VNImageRequestHandler::initWithCVPixelBuffer_orientation_options(
                VNImageRequestHandler::alloc(),
                picture,
                match mirrored {
                    true => CGImagePropertyOrientation::UpMirrored,
                    false => CGImagePropertyOrientation::Up,
                },
                &options,
            )
        };
        let base: &VNRequest = &request;
        let requests = objc2_foundation::NSArray::from_slice(&[base]);
        handler.performRequests_error(&requests).map_err(|e| {
            format!(
                "Vision's hand-pose request failed: {}",
                e.localizedDescription()
            )
        })?;
        let found = unsafe { request.results() }
            .map(|r| r.to_vec())
            .unwrap_or_default();
        Ok(found.iter().filter_map(|h| observed(h)).collect())
    })
}

pub(crate) fn seconds(t: CMTime) -> Option<(i64, i32)> {
    (t.timescale > 0).then_some((t.value, t.timescale))
}

pub(crate) fn clip(
    path: &str,
    mirrored: bool,
    mut each: impl FnMut(Frame, &CVPixelBuffer) -> bool,
) -> Result<usize, String> {
    let url = NSURL::fileURLWithPath(&NSString::from_str(path));
    let asset = unsafe { AVAsset::assetWithURL(&url) };
    #[allow(deprecated)]
    let tracks =
        unsafe { asset.tracksWithMediaType(AVMediaTypeVideo.ok_or("no video media type")?) };
    let track = tracks
        .firstObject()
        .ok_or_else(|| format!("{path} holds no video track"))?;
    let reader = unsafe { AVAssetReader::assetReaderWithAsset_error(&asset) }
        .map_err(|e| format!("{path} can't be read: {}", e.localizedDescription()))?;
    let key: &NSString =
        unsafe { &*(kCVPixelBufferPixelFormatTypeKey as *const _ as *const NSString) };
    let format = NSNumber::new_u32(kCVPixelFormatType_32BGRA);
    let value: &AnyObject = &format;
    let settings: Retained<NSDictionary<NSString, AnyObject>> =
        NSDictionary::from_slices(&[key], &[value]);
    let output = unsafe {
        AVAssetReaderTrackOutput::assetReaderTrackOutputWithTrack_outputSettings(
            &track,
            Some(&settings),
        )
    };
    unsafe { reader.addOutput(&output) };
    if !unsafe { reader.startReading() } {
        return Err(format!("{path} didn't start reading"));
    }
    let mut frames = 0;
    loop {
        let done = autoreleasepool(|_| -> Result<bool, String> {
            let Some(sample) = (unsafe { output.copyNextSampleBuffer() }) else {
                return Ok(true);
            };
            let Some(picture) = (unsafe { sample.image_buffer() }) else {
                return Ok(false);
            };
            let time = seconds(unsafe { sample.presentation_time_stamp() })
                .ok_or_else(|| format!("a frame of {path} has no presentation time"))?;
            let (width, height) = size(&picture);
            let started = std::time::Instant::now();
            let hands = detect(&picture, mirrored)?;
            frames += 1;
            let frame = Frame {
                time,
                width,
                height,
                hands,
                detect_ns: (started.elapsed().as_nanos() as u64).max(1),
            };
            Ok(!each(frame, &picture))
        })?;
        if done {
            break;
        }
    }
    if unsafe { reader.status() } == AVAssetReaderStatus::Failed {
        return Err(format!("{path} wasn't read to its end"));
    }
    Ok(frames)
}
