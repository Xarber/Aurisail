// SPDX-License-Identifier: AGPL-3.0-only
use crate::{Compressor, Frame, Multiband, clean, decibels, gain};
use std::f32::consts::TAU;

pub(crate) fn peak(x: Frame) -> f32 {
    x[0].abs().max(x[1].abs())
}
pub(crate) fn mix(x: Frame, y: Frame, v: f32) -> Frame {
    [x[0] + v * (y[0] - x[0]), x[1] + v * (y[1] - x[1])]
}
pub(crate) fn scale(x: Frame, v: f32) -> Frame {
    [x[0] * v, x[1] * v]
}
fn smooth(ms: f32, rate: u32) -> f32 {
    1. - (-1000. / (ms * rate as f32)).exp()
}

pub(crate) struct Slope {
    threshold: f32,
    knee: f32,
    slope: f32,
    attack: f32,
    release: f32,
    makeup: f32,
    expansion: f32,
    env: f32,
}
impl Slope {
    pub fn new(rate: u32, p: Compressor, expansion: f32) -> Self {
        Self {
            threshold: p.threshold,
            knee: p.knee,
            slope: 1. - 1. / p.ratio,
            attack: smooth(p.attack, rate),
            release: smooth(p.release, rate),
            makeup: gain(p.makeup),
            expansion: expansion - 1.,
            env: 1.,
        }
    }
    pub fn transfer(&mut self, old: &Self) {
        self.env = old.env
    }
    pub fn reduction(&self) -> f32 {
        -decibels(self.env)
    }
    pub fn reset(&mut self) {
        self.env = 1.
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        let level = decibels(peak(x));
        let over = level - self.threshold;
        let half = self.knee * 0.5;
        let bend = if over <= -half {
            0.
        } else if over >= half {
            over
        } else {
            (over + half).powi(2) / (2. * self.knee)
        };
        let below = ((self.threshold - 28.).max(-72.) - level).clamp(0., 36.);
        let reduction = bend * self.slope + below * self.expansion;
        let target = if reduction > 0. { gain(-reduction) } else { 1. };
        let coefficient = if target < self.env {
            self.attack
        } else {
            self.release
        };
        self.env += (target - self.env) * coefficient;
        scale(x, self.env * self.makeup)
    }
}

pub(crate) struct Ceiling {
    limit: f32,
    release: f32,
    env: f32,
}
impl Ceiling {
    pub fn new(rate: u32, db: f32) -> Self {
        Self {
            limit: gain(db),
            release: smooth(65., rate),
            env: 1.,
        }
    }
    pub fn transfer(&mut self, old: &Self) {
        self.env = old.env
    }
    pub fn reduction(&self) -> f32 {
        -decibels(self.env)
    }
    pub fn reset(&mut self) {
        self.env = 1.
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        let value = peak(x);
        let target = if value > self.limit {
            self.limit / value
        } else {
            1.
        };
        self.env = target.min(self.env + (1. - self.env) * self.release);
        scale(x, self.env).map(|v| v.clamp(-self.limit, self.limit))
    }
}

pub(crate) struct LowPass {
    a: f32,
    state: Frame,
}
impl LowPass {
    pub fn new(rate: u32, hz: f32) -> Self {
        Self {
            a: 1. - (-TAU * (hz / rate as f32).min(0.45)).exp(),
            state: [0.; 2],
        }
    }
    pub fn transfer(&mut self, old: &Self) {
        self.state = old.state
    }
    pub fn reset(&mut self) {
        self.state = [0.; 2]
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        self.state = mix(self.state, x, self.a).map(clean);
        self.state
    }
}
pub(crate) struct Split {
    low: LowPass,
    upper: LowPass,
    states: [Slope; 3],
}
impl Split {
    pub fn new(rate: u32, m: Multiband) -> Self {
        let states = std::array::from_fn(|i| {
            Slope::new(
                rate,
                Compressor {
                    enabled: true,
                    attack: [17., 6., 2.][i],
                    release: [190., 130., 80.][i],
                    knee: 5.,
                    threshold: m.thresholds[i],
                    ratio: m.ratios[i],
                    makeup: m.trim[i],
                },
                m.expansion,
            )
        });
        Self {
            low: LowPass::new(rate, m.low),
            upper: LowPass::new(rate, m.high),
            states,
        }
    }
    pub fn transfer(&mut self, old: &Self) {
        self.low.transfer(&old.low);
        self.upper.transfer(&old.upper);
        for (new, previous) in self.states.iter_mut().zip(&old.states) {
            new.transfer(previous)
        }
    }
    pub fn reset(&mut self) {
        self.low.reset();
        self.upper.reset();
        for state in &mut self.states {
            state.reset()
        }
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        // Residual bands sum to the input at unity gain, including the crossover regions.
        let low = self.low.tick(x);
        let rest = [x[0] - low[0], x[1] - low[1]];
        let mid = self.upper.tick(rest);
        let high = [rest[0] - mid[0], rest[1] - mid[1]];
        let a = self.states[0].tick(low);
        let b = self.states[1].tick(mid);
        let c = self.states[2].tick(high);
        [a[0] + b[0] + c[0], a[1] + b[1] + c[1]]
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn compression_settles_and_releases_without_moving_the_stereo_image() {
        let mut curve = Slope::new(
            48000,
            Compressor {
                threshold: -20.,
                ratio: 4.,
                attack: 1.,
                release: 60.,
                ..Default::default()
            },
            1.,
        );
        for _ in 0..9600 {
            let y = curve.tick([1., -0.25]);
            assert_eq!(y[0], -4. * y[1]);
        }
        assert!((curve.reduction() - 15.).abs() < 0.01);
        for _ in 0..24000 {
            curve.tick([0.; 2]);
        }
        assert!(curve.reduction() < 0.01);
        let mut expander = Slope::new(48000, Compressor::default(), 1.7);
        for _ in 0..4800 {
            expander.tick([0.0001; 2]);
        }
        assert!(expander.reduction() > 20.);
    }
    #[test]
    fn complementary_bands_null_and_limiter_handles_single_sample_transients() {
        let mut split = Split::new(
            48000,
            Multiband {
                ratios: [1.; 3],
                ..Default::default()
            },
        );
        let mut limiter = Ceiling::new(48000, -2.);
        for n in 0..12000 {
            let x = [(n as f32 * 0.13).sin(), (n as f32 * 0.53).cos()];
            let y = split.tick(x);
            assert!((x[0] - y[0]).abs() < 3e-7 && (x[1] - y[1]).abs() < 3e-7);
            let z = limiter.tick(if n % 997 == 0 { [21., -4.] } else { x });
            assert!(peak(z) <= gain(-2.));
        }
    }
}
