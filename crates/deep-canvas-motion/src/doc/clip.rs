use deep_canvas::grammar::FLICKS_PER_SECOND;

use super::Channel;

pub const UNREAD_ASSET_SPAN: i64 = FLICKS_PER_SECOND * 1_000_000;

#[derive(Clone, Debug, PartialEq)]
pub struct Clip {
    pub id: String,
    pub span: i64,
    pub channels: Vec<Channel>,
    pub asset: Option<(String, String)>,
    pub sha: Option<String>,
}
