//! A 2D writer layer's frame on the GPU layer (issue #1561): the group compositor ([`groups`],
//! #430), a drawn look's passes and the page they read ([`drawn`], #149), the paint and light
//! built from a mark's coverage ([`paintfx`], #467; [`lightfx`], #2031), and a 2D document's
//! frame under a look as `film2d` draws it ([`frame2`]), and an indexed look's index target
//! ([`indexed`], #464, moved here for #1250's clips). `deep-gpu`'s calls and `deep-show`'s
//! frames draw through it, so both draw one picture.

use serde_json::{json, Value};

pub mod drawn;
pub mod frame2;
pub mod groups;
pub mod indexed;
pub mod lightfx;
pub mod paintfx;
pub mod read;
mod shader_layout;

// A release build refuses #3256's planted comparison (tests/acceptance/3256).
#[cfg(all(feature = "plant-3256-host-sizes", not(debug_assertions)))]
compile_error!("the plant-3256-host-sizes feature is for test builds only, never a release build");

deep_gpu::named! {
    /// The wrong programs the compositor and its passes plant, each reachable only through a
    /// binary's `--planted` (the acceptance READMEs of #430, #149, #467, #2031, #2032, #2053: Planted
    /// programs).
    #[derive(Clone, Copy, Debug, PartialEq, Eq)]
    pub enum Planted {
        GroupPassAtLayerEnd = "group_pass_at_layer_end",
        GroupPassReadsEarlier = "group_pass_reads_earlier",
        GroupPassPastGrow = "group_pass_past_grow",
        BackdropReadsLaterItems = "backdrop_reads_later_items",
        BackdropPastCoverage = "backdrop_past_coverage",
        BevelLitOpposite = "bevel_lit_opposite",
        LightLinearFalloff = "light_linear_falloff",
        LightEncodedSum = "light_encoded_sum",
        LightDefaultAmbientZero = "light_default_ambient_zero",
        LightEveryChild = "light_every_child",
        LightStaleList = "light_stale_list",
        VividLightAsLinearLight = "vivid_light_as_linear_light",
        PassLinearIn2d = "pass_linear_in_2d",
        PassEncodedIn3d = "pass_encoded_in_3d",
        InkFillFlat = "ink_fill_flat",
        RimKeepsFirst = "rim_keeps_first",
        ShadowBoundingBoxes = "shadow_bounding_boxes",
        SunFarPointLight = "sun_far_point_light",
        ShadowInsideOutline = "shadow_inside_outline",
        ShadowRemovesAmbient = "shadow_removes_ambient",
        ShadowEdgeAliased = "shadow_edge_aliased",
        NormalFlippedGreen = "normal_flipped_green",
        NormalDotAlone = "normal_dot_alone",
        NormalUnturned = "normal_unturned",
        LightStaleHeight = "light_stale_height",
        /// #161's wrong programs (tests/acceptance/161/README.md: Planted programs), each on one
        /// operator a group's pass names.
        InvertOnPremultiplied = "invert_on_premultiplied",
        InvertWithoutAlphaGuard = "invert_without_alpha_guard",
        KeyKeepsColorAtAlpha0 = "key_keeps_color_at_alpha_0",
        TwirlCenterFromFrameOrigin = "twirl_center_from_frame_origin",
        BlurRadiusInDevicePx = "blur_radius_in_device_px",
        SliceShiftSeededByFrame = "slice_shift_seeded_by_frame",
        OffsetsMarksNotGroupBounds,
    }
}

/// A refusal as a call answers it.
pub fn refused(code: &str, reason: impl Into<String>) -> Value {
    json!({"code": code, "reason": reason.into()})
}
