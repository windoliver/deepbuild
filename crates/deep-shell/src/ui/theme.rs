// Copyright 2024 - 2026 Longbridge <https://longbridge.com>
// Licensed under the Apache License, Version 2.0: http://www.apache.org/licenses/LICENSE-2.0
use super::app::{App, Global};
use super::color::{hsla, rgb, Hsla};
use super::element::SharedString;
use super::geometry::{px, Pixels};
use super::style::FontWeight;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ThemeAppearance {
    #[default]
    Light,
    Dark,
}

#[derive(Clone, Debug, Default, PartialEq)]
#[non_exhaustive]
pub struct Theme {
    pub appearance: ThemeAppearance,
    pub tokens: SemanticThemeTokens,
}

impl Global for Theme {}

impl Theme {
    pub fn global(cx: &App) -> Self {
        cx.try_global::<Self>().cloned().unwrap_or_default()
    }

    pub fn global_mut(cx: &mut App) -> &mut Self {
        cx.default_global::<Self>()
    }
}

#[derive(Debug, Default, Clone, PartialEq)]
#[non_exhaustive]
pub struct SemanticThemeTokens {
    pub colors: ColorTokens,
    pub radius: RadiusTokens,
    pub spacing: SpacingTokens,
    pub typography: TypographyTokens,
}

#[derive(Debug, Clone, Copy, PartialEq)]
#[non_exhaustive]
pub struct ColorTokens {
    pub background: Hsla,
    pub foreground: Hsla,
    pub surface: Hsla,
    pub surface_foreground: Hsla,
    pub primary: Hsla,
    pub primary_foreground: Hsla,
    pub secondary: Hsla,
    pub secondary_foreground: Hsla,
    pub muted: Hsla,
    pub muted_foreground: Hsla,
    pub accent: Hsla,
    pub accent_foreground: Hsla,
    pub destructive: Hsla,
    pub destructive_foreground: Hsla,
    pub border: Hsla,
    pub input: Hsla,
    pub ring: Hsla,
    pub selection: Hsla,
}

impl Default for ColorTokens {
    fn default() -> Self {
        Self::light()
    }
}

impl ColorTokens {
    pub fn light() -> Self {
        Self {
            background: hsla(0., 0., 1., 1.),
            foreground: hsla(0., 0., 0.039, 1.),
            surface: hsla(0., 0., 1., 1.),
            surface_foreground: hsla(0., 0., 0.039, 1.),
            primary: hsla(0., 0., 0.09, 1.),
            primary_foreground: hsla(0., 0., 0.98, 1.),
            secondary: hsla(0., 0., 0.898, 1.),
            secondary_foreground: hsla(0., 0., 0.09, 1.),
            muted: hsla(0., 0., 0.961, 1.),
            muted_foreground: hsla(0., 0., 0.451, 1.),
            accent: hsla(0., 0., 0.961, 1.),
            accent_foreground: hsla(0., 0., 0.09, 1.),
            destructive: hsla(0., 0.842, 0.602, 1.),
            destructive_foreground: hsla(0., 0., 0.98, 1.),
            border: hsla(0., 0., 0.898, 1.),
            input: hsla(0., 0., 0.898, 1.),
            ring: hsla(0., 0., 0.639, 1.),
            selection: Hsla::from(rgb(0x55a0fc)).alpha(0.3),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
#[non_exhaustive]
pub struct RadiusTokens {
    pub none: Pixels,
    pub sm: Pixels,
    pub md: Pixels,
    pub lg: Pixels,
    pub xl: Pixels,
    pub full: Pixels,
}

impl Default for RadiusTokens {
    fn default() -> Self {
        Self {
            none: px(0.),
            sm: px(3.),
            md: px(6.),
            lg: px(8.),
            xl: px(12.),
            full: px(9999.),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
#[non_exhaustive]
pub struct SpacingTokens {
    pub xxs: Pixels,
    pub xs: Pixels,
    pub sm: Pixels,
    pub md: Pixels,
    pub lg: Pixels,
    pub xl: Pixels,
    pub xxl: Pixels,
}

impl Default for SpacingTokens {
    fn default() -> Self {
        Self {
            xxs: px(2.),
            xs: px(4.),
            sm: px(8.),
            md: px(12.),
            lg: px(16.),
            xl: px(24.),
            xxl: px(32.),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
#[non_exhaustive]
pub struct TextStyleToken {
    pub size: Pixels,
    pub line_height: Pixels,
    pub weight: FontWeight,
}

impl Default for TextStyleToken {
    fn default() -> Self {
        text_style(16., 24.)
    }
}

#[derive(Debug, Clone, PartialEq)]
#[non_exhaustive]
pub struct TypographyTokens {
    pub sans: SharedString,
    pub mono: SharedString,
    pub xs: TextStyleToken,
    pub sm: TextStyleToken,
    pub md: TextStyleToken,
    pub lg: TextStyleToken,
    pub xl: TextStyleToken,
    pub mono_md: TextStyleToken,
}

impl Default for TypographyTokens {
    fn default() -> Self {
        Self {
            sans: ".SystemUIFont".into(),
            mono: default_mono_font_family(),
            xs: text_style(12., 16.),
            sm: text_style(14., 20.),
            md: text_style(16., 24.),
            lg: text_style(18., 28.),
            xl: text_style(20., 28.),
            mono_md: text_style(13., 20.),
        }
    }
}

fn text_style(size: f32, line_height: f32) -> TextStyleToken {
    TextStyleToken {
        size: px(size),
        line_height: px(line_height),
        weight: FontWeight::NORMAL,
    }
}

fn default_mono_font_family() -> SharedString {
    if cfg!(target_os = "macos") {
        "Menlo".into()
    } else if cfg!(target_os = "windows") {
        "Consolas".into()
    } else {
        "DejaVu Sans Mono".into()
    }
}
