use super::color::{Fill, Hsla};
use super::geometry::{
    px, AbsoluteLength, Corners, DefiniteLength, Edges, Length, Pixels, Point, Size,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Display {
    #[default]
    Flex,
    Block,
    None,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Position {
    #[default]
    Relative,
    Absolute,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Overflow {
    #[default]
    Visible,
    Hidden,
    Scroll,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum Visibility {
    #[default]
    Visible,
    Hidden,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FlexDirection {
    #[default]
    Row,
    Column,
    RowReverse,
    ColumnReverse,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum FlexWrap {
    #[default]
    NoWrap,
    Wrap,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Align {
    Start,
    End,
    Center,
    Baseline,
    Stretch,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Justify {
    Start,
    End,
    Center,
    Between,
    Around,
    Evenly,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum TextAlign {
    #[default]
    Left,
    Center,
    Right,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum WhiteSpace {
    #[default]
    Normal,
    Nowrap,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum CursorStyle {
    #[default]
    Arrow,
    PointingHand,
    IBeam,
    ResizeLeftRight,
    ResizeUpDown,
    ResizeColumn,
    ResizeRow,
    OperationNotAllowed,
    Crosshair,
    ClosedHand,
    OpenHand,
}

#[derive(Clone, Copy, Debug, PartialEq, PartialOrd, Default)]
pub struct FontWeight(pub f32);

impl FontWeight {
    pub const THIN: FontWeight = FontWeight::new(100);
    pub const EXTRA_LIGHT: FontWeight = FontWeight::new(200);
    pub const LIGHT: FontWeight = FontWeight::new(300);
    pub const NORMAL: FontWeight = FontWeight::new(400);
    pub const MEDIUM: FontWeight = FontWeight::new(500);
    pub const SEMIBOLD: FontWeight = FontWeight::new(600);
    pub const BOLD: FontWeight = FontWeight::new(700);
    pub const EXTRA_BOLD: FontWeight = FontWeight::new(800);
    pub const BLACK: FontWeight = FontWeight::new(900);

    pub const fn new(weight: u16) -> FontWeight {
        FontWeight(weight as f32)
    }

    pub fn value(self) -> u16 {
        self.0.round().clamp(1., 1000.) as u16
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct FontFeatures(pub std::sync::Arc<Vec<(String, u32)>>);

impl FontFeatures {
    pub fn tabular(&self) -> bool {
        self.0.iter().any(|(tag, on)| tag == "tnum" && *on != 0)
    }
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct TextStyle {
    pub color: Option<Hsla>,
    pub font_family: Option<String>,
    pub font_size: Option<AbsoluteLength>,
    pub font_weight: Option<FontWeight>,
    pub font_features: Option<FontFeatures>,
    pub line_height: Option<DefiniteLength>,
    pub text_align: Option<TextAlign>,
    pub white_space: Option<WhiteSpace>,
    pub truncate: Option<bool>,
    pub line_clamp: Option<u16>,
}

impl TextStyle {
    pub fn refine(&mut self, o: &TextStyle) {
        macro_rules! over {
            ($($f:ident),*) => {$(if o.$f.is_some() { self.$f = o.$f.clone(); })*};
        }
        over!(
            color,
            font_family,
            font_size,
            font_weight,
            font_features,
            line_height,
            text_align,
            white_space,
            truncate,
            line_clamp
        );
    }

    pub fn color(&self) -> Hsla {
        self.color.unwrap_or(super::color::black())
    }

    pub fn size(&self, rem: Pixels) -> Pixels {
        self.font_size.map(|s| s.to_pixels(rem)).unwrap_or(rem)
    }

    pub fn weight(&self) -> u16 {
        self.font_weight.unwrap_or(FontWeight::NORMAL).value()
    }

    pub fn line_height_in(&self, rem: Pixels) -> Option<Pixels> {
        self.line_height.map(|l| l.to_pixels(self.size(rem), rem))
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct BoxShadow {
    pub color: Hsla,
    pub offset: Point<Pixels>,
    pub blur_radius: Pixels,
    pub spread_radius: Pixels,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Style {
    pub display: Option<Display>,
    pub position: Option<Position>,
    pub visibility: Option<Visibility>,
    pub overflow: Point<Option<Overflow>>,
    pub inset: Edges<Option<Length>>,
    pub size: Size<Option<Length>>,
    pub min_size: Size<Option<Length>>,
    pub max_size: Size<Option<Length>>,
    pub margin: Edges<Option<Length>>,
    pub padding: Edges<Option<DefiniteLength>>,
    pub border_widths: Edges<Option<AbsoluteLength>>,
    pub gap: Size<Option<DefiniteLength>>,
    pub flex_direction: Option<FlexDirection>,
    pub flex_wrap: Option<FlexWrap>,
    pub flex_grow: Option<f32>,
    pub flex_shrink: Option<f32>,
    pub flex_basis: Option<Length>,
    pub align_items: Option<Align>,
    pub align_self: Option<Align>,
    pub align_content: Option<Align>,
    pub justify_content: Option<Justify>,
    pub aspect_ratio: Option<f32>,
    pub background: Option<Fill>,
    pub border_color: Option<Hsla>,
    pub corner_radii: Corners<Option<AbsoluteLength>>,
    pub box_shadow: Option<Vec<BoxShadow>>,
    pub opacity: Option<f32>,
    pub cursor: Option<CursorStyle>,
    pub text: TextStyle,
}

fn over<T: Clone>(to: &mut Option<T>, from: &Option<T>) {
    if from.is_some() {
        *to = from.clone();
    }
}

fn over_edges<T: Clone>(to: &mut Edges<Option<T>>, from: &Edges<Option<T>>) {
    over(&mut to.top, &from.top);
    over(&mut to.right, &from.right);
    over(&mut to.bottom, &from.bottom);
    over(&mut to.left, &from.left);
}

fn over_size<T: Clone>(to: &mut Size<Option<T>>, from: &Size<Option<T>>) {
    over(&mut to.width, &from.width);
    over(&mut to.height, &from.height);
}

impl Style {
    pub fn refine(&mut self, o: &Style) {
        over(&mut self.display, &o.display);
        over(&mut self.position, &o.position);
        over(&mut self.visibility, &o.visibility);
        over(&mut self.overflow.x, &o.overflow.x);
        over(&mut self.overflow.y, &o.overflow.y);
        over_edges(&mut self.inset, &o.inset);
        over_size(&mut self.size, &o.size);
        over_size(&mut self.min_size, &o.min_size);
        over_size(&mut self.max_size, &o.max_size);
        over_edges(&mut self.margin, &o.margin);
        over_edges(&mut self.padding, &o.padding);
        over_edges(&mut self.border_widths, &o.border_widths);
        over_size(&mut self.gap, &o.gap);
        over(&mut self.flex_direction, &o.flex_direction);
        over(&mut self.flex_wrap, &o.flex_wrap);
        over(&mut self.flex_grow, &o.flex_grow);
        over(&mut self.flex_shrink, &o.flex_shrink);
        over(&mut self.flex_basis, &o.flex_basis);
        over(&mut self.align_items, &o.align_items);
        over(&mut self.align_self, &o.align_self);
        over(&mut self.align_content, &o.align_content);
        over(&mut self.justify_content, &o.justify_content);
        over(&mut self.aspect_ratio, &o.aspect_ratio);
        over(&mut self.background, &o.background);
        over(&mut self.border_color, &o.border_color);
        over(&mut self.corner_radii.top_left, &o.corner_radii.top_left);
        over(&mut self.corner_radii.top_right, &o.corner_radii.top_right);
        over(
            &mut self.corner_radii.bottom_right,
            &o.corner_radii.bottom_right,
        );
        over(
            &mut self.corner_radii.bottom_left,
            &o.corner_radii.bottom_left,
        );
        over(&mut self.box_shadow, &o.box_shadow);
        over(&mut self.opacity, &o.opacity);
        over(&mut self.cursor, &o.cursor);
        self.text.refine(&o.text);
    }

    pub fn is_hidden(&self) -> bool {
        self.visibility == Some(Visibility::Hidden)
    }

    pub fn clips(&self) -> bool {
        self.overflow.x.is_some_and(|o| o != Overflow::Visible)
            || self.overflow.y.is_some_and(|o| o != Overflow::Visible)
    }

    pub fn scrolls_y(&self) -> bool {
        self.overflow.y == Some(Overflow::Scroll)
    }

    pub fn scrolls_x(&self) -> bool {
        self.overflow.x == Some(Overflow::Scroll)
    }

    pub fn to_taffy(&self, rem: Pixels) -> taffy::Style {
        use taffy::prelude as t;
        let abs = |l: AbsoluteLength| l.to_pixels(rem).0;
        let def = |l: DefiniteLength| -> t::LengthPercentage {
            match l {
                DefiniteLength::Absolute(a) => t::length(abs(a)),
                DefiniteLength::Fraction(f) => t::percent(f),
            }
        };
        let dim = |l: Option<Length>| -> t::Dimension {
            match l {
                None | Some(Length::Auto) => t::Dimension::auto(),
                Some(Length::Definite(DefiniteLength::Absolute(a))) => t::length(abs(a)),
                Some(Length::Definite(DefiniteLength::Fraction(f))) => t::percent(f),
            }
        };
        let lpa = |l: Option<Length>| -> t::LengthPercentageAuto {
            match l {
                None | Some(Length::Auto) => t::LengthPercentageAuto::auto(),
                Some(Length::Definite(DefiniteLength::Absolute(a))) => t::length(abs(a)),
                Some(Length::Definite(DefiniteLength::Fraction(f))) => t::percent(f),
            }
        };
        let zero_lpa = |l: Option<Length>| -> t::LengthPercentageAuto {
            match l {
                None => t::length(0.),
                other => lpa(other),
            }
        };
        let pad = |l: Option<DefiniteLength>| l.map(def).unwrap_or(t::length(0.));
        let border = |l: Option<AbsoluteLength>| t::length(l.map(abs).unwrap_or(0.));
        let align = |a: Align| match a {
            Align::Start => taffy::AlignItems::FLEX_START,
            Align::End => taffy::AlignItems::FLEX_END,
            Align::Center => taffy::AlignItems::CENTER,
            Align::Baseline => taffy::AlignItems::BASELINE,
            Align::Stretch => taffy::AlignItems::STRETCH,
        };
        let content = |a: Align| match a {
            Align::Start => taffy::AlignContent::FLEX_START,
            Align::End => taffy::AlignContent::FLEX_END,
            Align::Center => taffy::AlignContent::CENTER,
            Align::Baseline => taffy::AlignContent::FLEX_START,
            Align::Stretch => taffy::AlignContent::STRETCH,
        };
        let overflow = |o: Option<Overflow>| match o {
            None | Some(Overflow::Visible) => taffy::Overflow::Visible,
            Some(Overflow::Hidden) => taffy::Overflow::Clip,
            Some(Overflow::Scroll) => taffy::Overflow::Scroll,
        };
        taffy::Style {
            display: match self.display {
                Some(Display::None) => taffy::Display::None,
                Some(Display::Flex) => taffy::Display::Flex,
                _ => taffy::Display::Block,
            },
            position: match self.position {
                Some(Position::Absolute) => taffy::Position::Absolute,
                _ => taffy::Position::Relative,
            },
            overflow: taffy::Point {
                x: overflow(self.overflow.x),
                y: overflow(self.overflow.y),
            },
            scrollbar_width: 0.,
            inset: taffy::Rect {
                left: lpa(self.inset.left),
                right: lpa(self.inset.right),
                top: lpa(self.inset.top),
                bottom: lpa(self.inset.bottom),
            },
            size: taffy::Size {
                width: dim(self.size.width),
                height: dim(self.size.height),
            },
            min_size: taffy::Size {
                width: lpa(self.min_size.width),
                height: lpa(self.min_size.height),
            },
            max_size: taffy::Size {
                width: lpa(self.max_size.width),
                height: lpa(self.max_size.height),
            },
            aspect_ratio: self.aspect_ratio,
            margin: taffy::Rect {
                left: zero_lpa(self.margin.left),
                right: zero_lpa(self.margin.right),
                top: zero_lpa(self.margin.top),
                bottom: zero_lpa(self.margin.bottom),
            },
            padding: taffy::Rect {
                left: pad(self.padding.left),
                right: pad(self.padding.right),
                top: pad(self.padding.top),
                bottom: pad(self.padding.bottom),
            },
            border: taffy::Rect {
                left: border(self.border_widths.left),
                right: border(self.border_widths.right),
                top: border(self.border_widths.top),
                bottom: border(self.border_widths.bottom),
            },
            gap: taffy::Size {
                width: pad(self.gap.width),
                height: pad(self.gap.height),
            },
            flex_direction: match self.flex_direction.unwrap_or_default() {
                FlexDirection::Row => taffy::FlexDirection::Row,
                FlexDirection::Column => taffy::FlexDirection::Column,
                FlexDirection::RowReverse => taffy::FlexDirection::RowReverse,
                FlexDirection::ColumnReverse => taffy::FlexDirection::ColumnReverse,
            },
            flex_wrap: match self.flex_wrap.unwrap_or_default() {
                FlexWrap::NoWrap => taffy::FlexWrap::NoWrap,
                FlexWrap::Wrap => taffy::FlexWrap::Wrap,
            },
            flex_grow: self.flex_grow.unwrap_or(0.),
            flex_shrink: self.flex_shrink.unwrap_or(1.),
            flex_basis: dim(self.flex_basis),
            align_items: self.align_items.map(align),
            align_self: self.align_self.map(align),
            align_content: self.align_content.map(content),
            justify_content: self.justify_content.map(|j| match j {
                Justify::Start => taffy::JustifyContent::FLEX_START,
                Justify::End => taffy::JustifyContent::FLEX_END,
                Justify::Center => taffy::JustifyContent::CENTER,
                Justify::Between => taffy::JustifyContent::SPACE_BETWEEN,
                Justify::Around => taffy::JustifyContent::SPACE_AROUND,
                Justify::Evenly => taffy::JustifyContent::SPACE_EVENLY,
            }),
            ..taffy::Style::default()
        }
    }
}

fn full() -> Length {
    Length::Definite(DefiniteLength::Fraction(1.))
}

pub trait Styled: Sized {
    fn style(&mut self) -> &mut Style;

    fn flex(mut self) -> Self {
        self.style().display = Some(Display::Flex);
        self
    }
    fn block(mut self) -> Self {
        self.style().display = Some(Display::Block);
        self
    }
    fn hidden(mut self) -> Self {
        self.style().display = Some(Display::None);
        self
    }
    fn visible(mut self) -> Self {
        self.style().visibility = Some(Visibility::Visible);
        self
    }
    fn invisible(mut self) -> Self {
        self.style().visibility = Some(Visibility::Hidden);
        self
    }
    fn absolute(mut self) -> Self {
        self.style().position = Some(Position::Absolute);
        self
    }
    fn relative(mut self) -> Self {
        self.style().position = Some(Position::Relative);
        self
    }
    fn flex_row(mut self) -> Self {
        self.style().flex_direction = Some(FlexDirection::Row);
        self
    }
    fn flex_col(mut self) -> Self {
        self.style().flex_direction = Some(FlexDirection::Column);
        self
    }
    fn flex_wrap(mut self) -> Self {
        self.style().flex_wrap = Some(FlexWrap::Wrap);
        self
    }
    fn flex_none(mut self) -> Self {
        self.style().flex_grow = Some(0.);
        self.style().flex_shrink = Some(0.);
        self
    }
    fn flex_1(mut self) -> Self {
        self.style().flex_grow = Some(1.);
        self.style().flex_shrink = Some(1.);
        self.style().flex_basis = Some(Length::Definite(DefiniteLength::Fraction(0.)));
        self
    }
    fn flex_auto(mut self) -> Self {
        self.style().flex_grow = Some(1.);
        self.style().flex_shrink = Some(1.);
        self.style().flex_basis = Some(Length::Auto);
        self
    }
    fn flex_initial(mut self) -> Self {
        self.style().flex_grow = Some(0.);
        self.style().flex_shrink = Some(1.);
        self.style().flex_basis = Some(Length::Auto);
        self
    }
    fn flex_grow(mut self, grow: f32) -> Self {
        self.style().flex_grow = Some(grow);
        self
    }
    fn flex_grow_0(mut self) -> Self {
        self.style().flex_grow = Some(0.);
        self
    }
    fn flex_grow_1(mut self) -> Self {
        self.style().flex_grow = Some(1.);
        self
    }
    fn flex_shrink(mut self) -> Self {
        self.style().flex_shrink = Some(1.);
        self
    }
    fn flex_shrink_0(mut self) -> Self {
        self.style().flex_shrink = Some(0.);
        self
    }
    fn flex_basis(mut self, basis: impl Into<Length>) -> Self {
        self.style().flex_basis = Some(basis.into());
        self
    }
    fn items_start(mut self) -> Self {
        self.style().align_items = Some(Align::Start);
        self
    }
    fn items_end(mut self) -> Self {
        self.style().align_items = Some(Align::End);
        self
    }
    fn items_center(mut self) -> Self {
        self.style().align_items = Some(Align::Center);
        self
    }
    fn items_baseline(mut self) -> Self {
        self.style().align_items = Some(Align::Baseline);
        self
    }
    fn self_start(mut self) -> Self {
        self.style().align_self = Some(Align::Start);
        self
    }
    fn self_end(mut self) -> Self {
        self.style().align_self = Some(Align::End);
        self
    }
    fn self_center(mut self) -> Self {
        self.style().align_self = Some(Align::Center);
        self
    }
    fn content_start(mut self) -> Self {
        self.style().align_content = Some(Align::Start);
        self
    }
    fn content_center(mut self) -> Self {
        self.style().align_content = Some(Align::Center);
        self
    }
    fn justify_start(mut self) -> Self {
        self.style().justify_content = Some(Justify::Start);
        self
    }
    fn justify_end(mut self) -> Self {
        self.style().justify_content = Some(Justify::End);
        self
    }
    fn justify_center(mut self) -> Self {
        self.style().justify_content = Some(Justify::Center);
        self
    }
    fn justify_between(mut self) -> Self {
        self.style().justify_content = Some(Justify::Between);
        self
    }
    fn justify_around(mut self) -> Self {
        self.style().justify_content = Some(Justify::Around);
        self
    }
    fn overflow_hidden(mut self) -> Self {
        self.style().overflow = Point {
            x: Some(Overflow::Hidden),
            y: Some(Overflow::Hidden),
        };
        self
    }
    fn overflow_x_hidden(mut self) -> Self {
        self.style().overflow.x = Some(Overflow::Hidden);
        self
    }
    fn overflow_y_hidden(mut self) -> Self {
        self.style().overflow.y = Some(Overflow::Hidden);
        self
    }

    fn w(mut self, w: impl Into<Length>) -> Self {
        self.style().size.width = Some(w.into());
        self
    }
    fn h(mut self, h: impl Into<Length>) -> Self {
        self.style().size.height = Some(h.into());
        self
    }
    fn size(self, s: impl Into<Length>) -> Self {
        let s = s.into();
        self.w(s).h(s)
    }
    fn min_w(mut self, w: impl Into<Length>) -> Self {
        self.style().min_size.width = Some(w.into());
        self
    }
    fn min_h(mut self, h: impl Into<Length>) -> Self {
        self.style().min_size.height = Some(h.into());
        self
    }
    fn max_w(mut self, w: impl Into<Length>) -> Self {
        self.style().max_size.width = Some(w.into());
        self
    }
    fn max_h(mut self, h: impl Into<Length>) -> Self {
        self.style().max_size.height = Some(h.into());
        self
    }
    fn w_full(self) -> Self {
        self.w(full())
    }
    fn h_full(self) -> Self {
        self.h(full())
    }
    fn size_full(self) -> Self {
        self.w_full().h_full()
    }
    fn w_auto(self) -> Self {
        self.w(Length::Auto)
    }
    fn h_auto(self) -> Self {
        self.h(Length::Auto)
    }
    fn size_0(self) -> Self {
        self.w(px(0.)).h(px(0.))
    }
    fn w_0(self) -> Self {
        self.w(px(0.))
    }
    fn h_0(self) -> Self {
        self.h(px(0.))
    }
    fn min_w_0(self) -> Self {
        self.min_w(px(0.))
    }
    fn min_h_0(self) -> Self {
        self.min_h(px(0.))
    }
    fn min_w_full(self) -> Self {
        self.min_w(full())
    }
    fn min_h_full(self) -> Self {
        self.min_h(full())
    }
    fn max_w_full(self) -> Self {
        self.max_w(full())
    }
    fn max_h_full(self) -> Self {
        self.max_h(full())
    }

    fn inset(mut self, v: impl Into<Length>) -> Self {
        let v = v.into();
        let inset = &mut self.style().inset;
        inset.top = Some(v);
        inset.right = Some(v);
        inset.bottom = Some(v);
        inset.left = Some(v);
        self
    }
    fn top(mut self, v: impl Into<Length>) -> Self {
        self.style().inset.top = Some(v.into());
        self
    }
    fn bottom(mut self, v: impl Into<Length>) -> Self {
        self.style().inset.bottom = Some(v.into());
        self
    }
    fn left(mut self, v: impl Into<Length>) -> Self {
        self.style().inset.left = Some(v.into());
        self
    }
    fn right(mut self, v: impl Into<Length>) -> Self {
        self.style().inset.right = Some(v.into());
        self
    }
    fn top_0(self) -> Self {
        self.top(px(0.))
    }
    fn bottom_0(self) -> Self {
        self.bottom(px(0.))
    }
    fn left_0(self) -> Self {
        self.left(px(0.))
    }
    fn right_0(self) -> Self {
        self.right(px(0.))
    }
    fn inset_0(self) -> Self {
        self.top_0().bottom_0().left_0().right_0()
    }

    fn m(self, v: impl Into<Length>) -> Self {
        let v = v.into();
        self.mx(v).my(v)
    }
    fn mx(mut self, v: impl Into<Length>) -> Self {
        let v = v.into();
        self.style().margin.left = Some(v);
        self.style().margin.right = Some(v);
        self
    }
    fn my(mut self, v: impl Into<Length>) -> Self {
        let v = v.into();
        self.style().margin.top = Some(v);
        self.style().margin.bottom = Some(v);
        self
    }
    fn mt(mut self, v: impl Into<Length>) -> Self {
        self.style().margin.top = Some(v.into());
        self
    }
    fn mb(mut self, v: impl Into<Length>) -> Self {
        self.style().margin.bottom = Some(v.into());
        self
    }
    fn ml(mut self, v: impl Into<Length>) -> Self {
        self.style().margin.left = Some(v.into());
        self
    }
    fn mr(mut self, v: impl Into<Length>) -> Self {
        self.style().margin.right = Some(v.into());
        self
    }
    fn mx_auto(self) -> Self {
        self.mx(Length::Auto)
    }

    fn p(self, v: impl Into<DefiniteLength>) -> Self {
        let v = v.into();
        self.px(v).py(v)
    }
    fn px(mut self, v: impl Into<DefiniteLength>) -> Self {
        let v = v.into();
        self.style().padding.left = Some(v);
        self.style().padding.right = Some(v);
        self
    }
    fn py(mut self, v: impl Into<DefiniteLength>) -> Self {
        let v = v.into();
        self.style().padding.top = Some(v);
        self.style().padding.bottom = Some(v);
        self
    }
    fn pt(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().padding.top = Some(v.into());
        self
    }
    fn pb(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().padding.bottom = Some(v.into());
        self
    }
    fn pl(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().padding.left = Some(v.into());
        self
    }
    fn pr(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().padding.right = Some(v.into());
        self
    }
    fn p_0(self) -> Self {
        self.p(px(0.))
    }
    fn p_1(self) -> Self {
        self.p(super::geometry::rems(0.25))
    }
    fn p_2(self) -> Self {
        self.p(super::geometry::rems(0.5))
    }
    fn p_3(self) -> Self {
        self.p(super::geometry::rems(0.75))
    }
    fn p_4(self) -> Self {
        self.p(super::geometry::rems(1.))
    }
    fn px_0(self) -> Self {
        self.px(px(0.))
    }
    fn px_1(self) -> Self {
        self.px(super::geometry::rems(0.25))
    }
    fn px_2(self) -> Self {
        self.px(super::geometry::rems(0.5))
    }
    fn px_3(self) -> Self {
        self.px(super::geometry::rems(0.75))
    }
    fn px_4(self) -> Self {
        self.px(super::geometry::rems(1.))
    }
    fn py_1(self) -> Self {
        self.py(super::geometry::rems(0.25))
    }
    fn py_2(self) -> Self {
        self.py(super::geometry::rems(0.5))
    }

    fn gap(mut self, v: impl Into<DefiniteLength>) -> Self {
        let v = v.into();
        self.style().gap = Size {
            width: Some(v),
            height: Some(v),
        };
        self
    }
    fn gap_x(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().gap.width = Some(v.into());
        self
    }
    fn gap_y(mut self, v: impl Into<DefiniteLength>) -> Self {
        self.style().gap.height = Some(v.into());
        self
    }
    fn gap_1(self) -> Self {
        self.gap(super::geometry::rems(0.25))
    }
    fn gap_2(self) -> Self {
        self.gap(super::geometry::rems(0.5))
    }
    fn gap_3(self) -> Self {
        self.gap(super::geometry::rems(0.75))
    }
    fn gap_4(self) -> Self {
        self.gap(super::geometry::rems(1.))
    }

    fn bg(mut self, fill: impl Into<Fill>) -> Self {
        self.style().background = Some(fill.into());
        self
    }
    fn border(mut self, v: impl Into<AbsoluteLength>) -> Self {
        let v = Some(v.into());
        self.style().border_widths = Edges {
            top: v,
            right: v,
            bottom: v,
            left: v,
        };
        self
    }
    fn border_1(self) -> Self {
        self.border(px(1.))
    }
    fn border_0(self) -> Self {
        self.border(px(0.))
    }
    fn border_t(mut self, v: impl Into<AbsoluteLength>) -> Self {
        self.style().border_widths.top = Some(v.into());
        self
    }
    fn border_b(mut self, v: impl Into<AbsoluteLength>) -> Self {
        self.style().border_widths.bottom = Some(v.into());
        self
    }
    fn border_l(mut self, v: impl Into<AbsoluteLength>) -> Self {
        self.style().border_widths.left = Some(v.into());
        self
    }
    fn border_r(mut self, v: impl Into<AbsoluteLength>) -> Self {
        self.style().border_widths.right = Some(v.into());
        self
    }
    fn border_t_1(self) -> Self {
        self.border_t(px(1.))
    }
    fn border_b_1(self) -> Self {
        self.border_b(px(1.))
    }
    fn border_l_1(self) -> Self {
        self.border_l(px(1.))
    }
    fn border_r_1(self) -> Self {
        self.border_r(px(1.))
    }
    fn border_color(mut self, c: impl Into<Hsla>) -> Self {
        self.style().border_color = Some(c.into());
        self
    }
    fn rounded(mut self, r: impl Into<AbsoluteLength>) -> Self {
        let r = Some(r.into());
        self.style().corner_radii = Corners {
            top_left: r,
            top_right: r,
            bottom_right: r,
            bottom_left: r,
        };
        self
    }
    fn rounded_sm(self) -> Self {
        self.rounded(super::geometry::rems(0.125))
    }
    fn rounded_md(self) -> Self {
        self.rounded(super::geometry::rems(0.375))
    }
    fn rounded_lg(self) -> Self {
        self.rounded(super::geometry::rems(0.5))
    }
    fn rounded_full(self) -> Self {
        self.rounded(px(9999.))
    }
    fn shadow(mut self, shadows: Vec<BoxShadow>) -> Self {
        self.style().box_shadow = Some(shadows);
        self
    }
    fn shadow_sm(self) -> Self {
        self.shadow(vec![BoxShadow {
            color: super::color::hsla(0., 0., 0., 0.05),
            offset: Point {
                x: px(0.),
                y: px(1.),
            },
            blur_radius: px(2.),
            spread_radius: px(0.),
        }])
    }
    fn shadow_md(self) -> Self {
        self.shadow(vec![BoxShadow {
            color: super::color::hsla(0., 0., 0., 0.1),
            offset: Point {
                x: px(0.),
                y: px(4.),
            },
            blur_radius: px(6.),
            spread_radius: px(-1.),
        }])
    }
    fn shadow_lg(self) -> Self {
        self.shadow(vec![BoxShadow {
            color: super::color::hsla(0., 0., 0., 0.1),
            offset: Point {
                x: px(0.),
                y: px(10.),
            },
            blur_radius: px(15.),
            spread_radius: px(-3.),
        }])
    }
    fn opacity(mut self, o: f32) -> Self {
        self.style().opacity = Some(o);
        self
    }
    fn cursor(mut self, c: CursorStyle) -> Self {
        self.style().cursor = Some(c);
        self
    }
    fn cursor_pointer(self) -> Self {
        self.cursor(CursorStyle::PointingHand)
    }
    fn cursor_text(self) -> Self {
        self.cursor(CursorStyle::IBeam)
    }
    fn cursor_col_resize(self) -> Self {
        self.cursor(CursorStyle::ResizeColumn)
    }
    fn cursor_row_resize(self) -> Self {
        self.cursor(CursorStyle::ResizeRow)
    }

    fn text_color(mut self, c: impl Into<Hsla>) -> Self {
        self.style().text.color = Some(c.into());
        self
    }
    fn text_size(mut self, s: impl Into<AbsoluteLength>) -> Self {
        self.style().text.font_size = Some(s.into());
        self
    }
    fn text_xs(self) -> Self {
        self.text_size(super::geometry::rems(0.75))
    }
    fn text_sm(self) -> Self {
        self.text_size(super::geometry::rems(0.875))
    }
    fn text_base(self) -> Self {
        self.text_size(super::geometry::rems(1.))
    }
    fn text_lg(self) -> Self {
        self.text_size(super::geometry::rems(1.125))
    }
    fn text_xl(self) -> Self {
        self.text_size(super::geometry::rems(1.25))
    }
    fn font_weight(mut self, w: FontWeight) -> Self {
        self.style().text.font_weight = Some(w);
        self
    }
    fn font_family(mut self, family: impl Into<super::element::SharedString>) -> Self {
        self.style().text.font_family = Some(family.into().to_string());
        self
    }
    fn font_features(mut self, features: FontFeatures) -> Self {
        self.style().text.font_features = Some(features);
        self
    }
    fn line_height(mut self, h: impl Into<DefiniteLength>) -> Self {
        self.style().text.line_height = Some(h.into());
        self
    }
    fn text_left(mut self) -> Self {
        self.style().text.text_align = Some(TextAlign::Left);
        self
    }
    fn text_center(mut self) -> Self {
        self.style().text.text_align = Some(TextAlign::Center);
        self
    }
    fn text_right(mut self) -> Self {
        self.style().text.text_align = Some(TextAlign::Right);
        self
    }
    fn whitespace_nowrap(mut self) -> Self {
        self.style().text.white_space = Some(WhiteSpace::Nowrap);
        self
    }
    fn whitespace_normal(mut self) -> Self {
        self.style().text.white_space = Some(WhiteSpace::Normal);
        self
    }
    fn truncate(mut self) -> Self {
        self.style().text.white_space = Some(WhiteSpace::Nowrap);
        self.style().text.truncate = Some(true);
        self.overflow_hidden()
    }
    fn line_clamp(mut self, lines: u16) -> Self {
        self.style().text.line_clamp = Some(lines);
        self
    }
    fn text_style(&mut self) -> &mut TextStyle {
        &mut self.style().text
    }
}
