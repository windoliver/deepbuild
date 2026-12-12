use std::sync::mpsc::Sender;

use dispatch2::DispatchQueue;
use objc2::rc::Retained;
use objc2::runtime::ProtocolObject;
use objc2::{define_class, msg_send, AllocAnyThread, DefinedClass};
use objc2_av_foundation::{
    AVAuthorizationStatus, AVCaptureConnection, AVCaptureDevice, AVCaptureDeviceInput,
    AVCaptureDevicePosition, AVCaptureDeviceTypeBuiltInWideAngleCamera, AVCaptureOutput,
    AVCaptureSession, AVCaptureSessionPreset1280x720, AVCaptureVideoDataOutput,
    AVCaptureVideoDataOutputSampleBufferDelegate, AVMediaTypeVideo,
};
use objc2_core_media::{CMSampleBuffer, CMTime};
use objc2_foundation::{NSObject, NSObjectProtocol};

use super::{vision, Frame};

define_class!(
    #[unsafe(super(NSObject))]
    #[name = "DeepHandsCameraOutput"]
    #[ivars = Sender<Frame>]
    struct Output;

    unsafe impl NSObjectProtocol for Output {}

    unsafe impl AVCaptureVideoDataOutputSampleBufferDelegate for Output {
        #[unsafe(method(captureOutput:didOutputSampleBuffer:fromConnection:))]
        fn did_output(
            &self,
            _output: &AVCaptureOutput,
            sample: &CMSampleBuffer,
            _connection: &AVCaptureConnection,
        ) {
            let Some(picture) = (unsafe { sample.image_buffer() }) else {
                return;
            };
            let at: CMTime = unsafe { sample.presentation_time_stamp() };
            let Some(time) = vision::seconds(at) else {
                return;
            };
            let started = std::time::Instant::now();
            let Ok(hands) = vision::detect(&picture) else {
                return;
            };
            let (width, height) = vision::size(&picture);
            let _ = self.ivars().send(Frame {
                time,
                width,
                height,
                hands,
                detect_ns: (started.elapsed().as_nanos() as u64).max(1),
            });
        }
    }
);

pub(crate) struct Camera {
    session: Retained<AVCaptureSession>,
    _output: Retained<Output>,
}

impl Drop for Camera {
    fn drop(&mut self) {
        unsafe { self.session.stopRunning() };
    }
}

pub(crate) fn permitted() -> bool {
    let Some(video) = (unsafe { AVMediaTypeVideo }) else {
        return false;
    };
    (unsafe { AVCaptureDevice::authorizationStatusForMediaType(video) })
        == AVAuthorizationStatus::Authorized
}

pub(crate) fn start(frames: Sender<Frame>) -> Result<Camera, String> {
    let video = unsafe { AVMediaTypeVideo }.ok_or("no video media type")?;
    if !permitted() {
        return Err("the OS permission for the camera isn't granted".into());
    }
    let device = unsafe {
        AVCaptureDevice::defaultDeviceWithDeviceType_mediaType_position(
            AVCaptureDeviceTypeBuiltInWideAngleCamera,
            Some(video),
            AVCaptureDevicePosition::Front,
        )
    }
    .or_else(|| unsafe { AVCaptureDevice::defaultDeviceWithMediaType(video) })
    .ok_or("this Mac has no camera")?;
    let input = unsafe { AVCaptureDeviceInput::deviceInputWithDevice_error(&device) }
        .map_err(|e| format!("the camera can't be opened: {}", e.localizedDescription()))?;
    let session = unsafe { AVCaptureSession::new() };
    unsafe { session.setSessionPreset(AVCaptureSessionPreset1280x720) };
    if !unsafe { session.canAddInput(&input) } {
        return Err("the camera's input can't join the capture session".into());
    }
    unsafe { session.addInput(&input) };
    let out = unsafe { AVCaptureVideoDataOutput::new() };
    unsafe { out.setAlwaysDiscardsLateVideoFrames(true) };
    let output = Output::alloc().set_ivars(frames);
    let output: Retained<Output> = unsafe { msg_send![super(output), init] };
    let queue = DispatchQueue::new("deep.hands.camera", None);
    unsafe {
        out.setSampleBufferDelegate_queue(
            Some(ProtocolObject::from_ref(&*output)),
            Some(&queue),
        )
    };
    if !unsafe { session.canAddOutput(&out) } {
        return Err("the camera's frames can't reach the detector".into());
    }
    unsafe { session.addOutput(&out) };
    if let Some(c) = unsafe { out.connectionWithMediaType(video) } {
        unsafe {
            c.setAutomaticallyAdjustsVideoMirroring(false);
            c.setVideoMirrored(false);
        }
    }
    unsafe { session.startRunning() };
    Ok(Camera {
        session,
        _output: output,
    })
}
