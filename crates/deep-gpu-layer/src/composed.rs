use crate::Planted;

impl Planted {
    pub(crate) fn composed(self) -> Option<deep_groups_render::Planted> {
        use deep_groups_render::Planted as P;
        Some(match self {
            Planted::GroupPassAtLayerEnd => P::GroupPassAtLayerEnd,
            Planted::GroupPassReadsEarlier => P::GroupPassReadsEarlier,
            Planted::GroupPassPastGrow => P::GroupPassPastGrow,
            Planted::BackdropReadsLaterItems => P::BackdropReadsLaterItems,
            Planted::BackdropPastCoverage => P::BackdropPastCoverage,
            Planted::BevelLitOpposite => P::BevelLitOpposite,
            Planted::LightLinearFalloff => P::LightLinearFalloff,
            Planted::LightEncodedSum => P::LightEncodedSum,
            Planted::LightDefaultAmbientZero => P::LightDefaultAmbientZero,
            Planted::LightEveryChild => P::LightEveryChild,
            Planted::LightStaleList => P::LightStaleList,
            Planted::VividLightAsLinearLight => P::VividLightAsLinearLight,
            Planted::PassLinearIn2d => P::PassLinearIn2d,
            Planted::PassEncodedIn3d => P::PassEncodedIn3d,
            Planted::InkFillFlat => P::InkFillFlat,
            Planted::RimKeepsFirst => P::RimKeepsFirst,
            Planted::ShadowBoundingBoxes => P::ShadowBoundingBoxes,
            Planted::SunFarPointLight => P::SunFarPointLight,
            Planted::ShadowInsideOutline => P::ShadowInsideOutline,
            Planted::ShadowRemovesAmbient => P::ShadowRemovesAmbient,
            Planted::ShadowEdgeAliased => P::ShadowEdgeAliased,
            Planted::NormalFlippedGreen => P::NormalFlippedGreen,
            Planted::NormalDotAlone => P::NormalDotAlone,
            Planted::NormalUnturned => P::NormalUnturned,
            Planted::LightStaleHeight => P::LightStaleHeight,
            Planted::SliceShiftSeededByFrame => P::SliceShiftSeededByFrame,
            Planted::InvertOnPremultiplied => P::InvertOnPremultiplied,
            Planted::InvertWithoutAlphaGuard => P::InvertWithoutAlphaGuard,
            Planted::TwirlCenterFromFrameOrigin => P::TwirlCenterFromFrameOrigin,
            Planted::BlurRadiusInDevicePx => P::BlurRadiusInDevicePx,
            Planted::KeyKeepsColorAtAlpha0 => P::KeyKeepsColorAtAlpha0,
            _ => return None,
        })
    }
}
