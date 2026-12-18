use std::mem::take;

use deep_canvas::ops;

use crate::path;
use crate::place::Place;
use crate::scene::{Fill, Line, Mark};

pub(super) fn closer(bucket: i32, place: &Place) -> i32 {
    let whole = path::bucket(place.size());
    let between = ops::powi(2.0, whole) < place.size();
    bucket + whole + i32::from(between)
}

pub(super) fn zoomed(mut mark: Mark, camera: &Place) -> Mark {
    if let Mark::Text { spec, origin, .. } = &mut mark {
        spec.zoomed(camera.size());
        *origin = camera.at(*origin);
        return mark;
    }
    enlarged(mark, camera)
}

pub(super) fn enlarged(mut mark: Mark, place: &Place) -> Mark {
    let grown = ops::sqrt((place.scale[0] * place.scale[1]).abs());
    match &mut mark {
        Mark::Rect { bounds, radius, .. } => {
            *bounds = place.rect(*bounds);
            *radius *= grown;
        }
        Mark::Image { bounds, .. } => *bounds = place.rect(*bounds),
        Mark::Circle {
            center, r, inner_r, ..
        } => {
            *center = place.at(*center);
            *r *= grown;
            *inner_r *= grown;
        }
        Mark::Text { spec, origin, .. } => {
            spec.size *= grown;
            *origin = place.at(*origin);
        }
        Mark::Shape { verbs, stroke, .. } => {
            *verbs = place.verbs(take(verbs));
            if let Some(line) = stroke {
                line.width *= grown;
            }
        }
        Mark::Path {
            item,
            geometry,
            offset,
            color,
            ..
        } => {
            let mut place = *place;
            place.offset = place.at(*offset);
            return Mark::Shape {
                item: take(item),
                verbs: place.verbs(take(&mut geometry.verbs)),
                fill: geometry.fill.then_some((Fill::Solid(*color), 1.0)),
                stroke: geometry.stroke.map(|width| Line {
                    width: width * grown,
                    paint: Fill::Solid(*color),
                    opacity: 1.0,
                    dashes: None,
                    profile: None,
                }),
            };
        }
    }
    mark
}
