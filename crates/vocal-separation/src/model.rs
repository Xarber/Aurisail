// SPDX-License-Identifier: AGPL-3.0-only
use serde::{Deserialize, Serialize};
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Model {
    #[default]
    Light,
    Focus,
}
impl Model {
    pub fn window(self) -> usize {
        match self {
            Self::Light => 512,
            Self::Focus => 2048,
        }
    }
    pub(crate) fn overlap(self) -> usize {
        match self {
            Self::Light => 2,
            Self::Focus => 4,
        }
    }
    pub(crate) fn table(self) -> &'static [u8; 4096] {
        match self {
            Self::Light => include_bytes!("../../../public/models/light-1.lut"),
            Self::Focus => include_bytes!("../../../public/models/focus-1.lut"),
        }
    }
}
#[inline]
fn address(value: f32, last: usize) -> (usize, f32) {
    let x = value.clamp(0., 1.) * last as f32;
    let base = (x as usize).min(last - 1);
    (base, x - base as f32)
}
#[inline]
fn blend(a: f32, b: f32, amount: f32) -> f32 {
    a + (b - a) * amount
}

/// Four-dimensional linear interpolation of a quantized ORT inference grid.
/// The stride order is shared with public/audio/model.mjs.
pub(crate) fn estimate(model: Model, center: f32, prior: f32, stable: f32, harmonic: f32) -> f32 {
    let (a, t) = address(center, 15);
    let (b, u) = address(prior, 15);
    let (c, v) = address(stable, 3);
    let (d, w) = address(harmonic, 3);
    let base = a + 16 * b + 256 * c + 1024 * d;
    let data = model.table();
    let pair = |k: usize| blend(data[k] as f32, data[k + 1] as f32, t);
    let plane = |k| blend(pair(k), pair(k + 16), u);
    let cube = |k| blend(plane(k), plane(k + 256), v);
    blend(cube(base), cube(base + 1024), w) * (1. / 255.)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exact_nodes_and_bounded_extremes() {
        for model in [Model::Light, Model::Focus] {
            for (i, &node) in model.table().iter().enumerate() {
                let mask = estimate(
                    model,
                    (i % 16) as f32 / 15.,
                    (i / 16 % 16) as f32 / 15.,
                    (i / 256 % 4) as f32 / 3.,
                    (i / 1024) as f32 / 3.,
                );
                assert!((mask - node as f32 / 255.).abs() < 1e-6);
            }
            assert!(estimate(model, -1., 0., 0., 0.) < 0.03);
            assert!(estimate(model, 1., 2., 1., 1.) > 0.95);
        }
    }
}
