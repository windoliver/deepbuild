use deep_canvas::camera::Vec3;

use crate::scene::Facing;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ImagePick {
    #[default]
    Covered,
    Whole,
    None,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Image {
    pub id: String,
    pub asset: String,
    pub pos: Vec3,
    pub size: [f64; 2],
    pub world: bool,
    pub facing: Facing,
    pub axes: [Vec3; 2],
    pub fog: bool,
    pub tint: [u8; 3],
    pub offset: [f64; 2],
    pub pick: ImagePick,
    pub mask: Option<crate::lod::Mask>,
}
