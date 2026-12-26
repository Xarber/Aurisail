// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    Frame, Step, clean,
    dynamics::{mix, scale},
    filter::{Band, Biquad, Coefficients, Curve},
    gain,
    space::{Delay, Tube, width},
};

pub(crate) enum Node {
    Trim(f32),
    Tilt(Biquad, Biquad),
    Echo(Delay<Frame>, f32, f32),
    Drive(Tube),
    Matrix(f32, f32),
}
impl Node {
    pub fn compile(rate: u32, op: Step) -> Self {
        match op {
            Step::Trim { db } => Self::Trim(gain(db)),
            Step::Drive { amount } => Self::Drive(Tube::new(rate, amount)),
            Step::Matrix { mid, side } => Self::Matrix(mid, side),
            Step::Tilt { hz, db } => {
                let section = |curve, db| {
                    Biquad::new(Coefficients::design(
                        rate,
                        Band {
                            curve,
                            hz,
                            db,
                            q: std::f32::consts::FRAC_1_SQRT_2,
                        },
                    ))
                };
                Self::Tilt(
                    section(Curve::LowShelf, -db * 0.5),
                    section(Curve::HighShelf, db * 0.5),
                )
            }
            Step::Echo { ms, mix, feedback } => Self::Echo(
                Delay::new((ms * rate as f32 / 1000.).round() as usize),
                mix,
                feedback,
            ),
        }
    }
    pub fn reset(&mut self) {
        match self {
            Self::Tilt(a, b) => {
                a.reset();
                b.reset()
            }
            Self::Echo(delay, ..) => delay.reset(),
            Self::Drive(tube) => tube.reset(),
            _ => (),
        }
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        match self {
            Self::Trim(v) => scale(x, *v),
            Self::Tilt(a, b) => b.tick(a.tick(x)),
            Self::Drive(fx) => fx.tick(x),
            Self::Matrix(mid, side) => width(x, *mid, *side),
            Self::Echo(delay, level, fb) => {
                let old = delay.read();
                delay.push([clean(x[0] + old[0] * *fb), clean(x[1] + old[1] * *fb)]);
                mix(x, old, *level)
            }
        }
        .map(clean)
    }
}
