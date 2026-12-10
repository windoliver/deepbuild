use crate::buffer::RgbaImage;
use crate::ImageResult;

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
pub struct Delay {
    numer: u32,
    denom: u32,
}

const fn gcd(mut a: u32, mut b: u32) -> u32 {
    while b != 0 {
        (a, b) = (b, a.rem_euclid(b));
    }
    a
}

impl Delay {
    pub(crate) fn from_ratio(numer: u32, denom: u32) -> Self {
        assert_ne!(denom, 0);
        let divisor = gcd(numer, denom);
        Delay {
            numer: numer / divisor,
            denom: denom / divisor,
        }
    }

    pub fn from_numer_denom_ms(numer: u32, denom: u32) -> Self {
        Self::from_ratio(numer, denom)
    }

    pub fn numer_denom_ms(self) -> (u32, u32) {
        (self.numer, self.denom)
    }
}

#[derive(Clone, Debug)]
pub struct Frame {
    delay: Delay,
    left: u32,
    top: u32,
    buffer: RgbaImage,
}

impl Frame {
    pub fn new(buffer: RgbaImage) -> Frame {
        Frame {
            delay: Delay::from_ratio(0, 1),
            left: 0,
            top: 0,
            buffer,
        }
    }

    pub fn from_parts(buffer: RgbaImage, left: u32, top: u32, delay: Delay) -> Frame {
        Frame {
            delay,
            left,
            top,
            buffer,
        }
    }

    pub fn delay(&self) -> Delay {
        self.delay
    }

    pub fn buffer(&self) -> &RgbaImage {
        &self.buffer
    }

    pub fn into_buffer(self) -> RgbaImage {
        self.buffer
    }

    pub fn left(&self) -> u32 {
        self.left
    }

    pub fn top(&self) -> u32 {
        self.top
    }
}

pub struct Frames<'a> {
    iterator: Box<dyn Iterator<Item = ImageResult<Frame>> + 'a>,
}

impl<'a> Frames<'a> {
    pub fn new(iterator: Box<dyn Iterator<Item = ImageResult<Frame>> + 'a>) -> Self {
        Frames { iterator }
    }

    pub fn collect_frames(self) -> ImageResult<Vec<Frame>> {
        self.collect()
    }
}

impl Iterator for Frames<'_> {
    type Item = ImageResult<Frame>;

    fn next(&mut self) -> Option<ImageResult<Frame>> {
        self.iterator.next()
    }
}

pub trait AnimationDecoder<'a> {
    fn into_frames(self) -> Frames<'a>;
}
