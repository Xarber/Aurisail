// SPDX-License-Identifier: AGPL-3.0-only
use crate::{Frame, Mode, Settings};

/// Left/right gains, stereo residual weight and signed interaural delay.
struct Target([f32; 4]);
impl Target {
    fn new(rate: u32, s: Settings) -> Self {
        let level = match s.mode {
            Mode::Instrumental => 0.,
            Mode::Vocals => 1.,
            _ => s.level,
        };
        let backing = if s.mode == Mode::Vocals { 0. } else { 1. };
        let pan = s.azimuth.to_radians().sin();
        Self([
            level * (1. - pan).sqrt(),
            level * (1. + pan).sqrt(),
            backing,
            rate as f32 * 0.0006 * pan,
        ])
    }
}
pub(crate) struct Mix {
    rate: u32,
    delay: [f32; 128],
    pos: usize,
    current: Target,
    target: Target,
    remaining: u32,
}
impl Mix {
    pub fn new(rate: u32, s: Settings) -> Self {
        Self {
            rate,
            delay: [0.; 128],
            pos: 0,
            current: Target::new(rate, s),
            target: Target::new(rate, s),
            remaining: 0,
        }
    }
    pub fn reset(&mut self) {
        self.delay.fill(0.);
        self.pos = 0;
        self.current.0 = self.target.0;
        self.remaining = 0;
    }
    pub fn set(&mut self, s: Settings) {
        let target = Target::new(self.rate, s);
        if self.target.0 != target.0 {
            self.target = target;
            self.remaining = (self.rate / 100).max(1);
        }
    }
    pub fn tick(&mut self, dry: Frame, voice: f32) -> Frame {
        if self.remaining != 0 {
            for (current, value) in self.current.0.iter_mut().zip(self.target.0) {
                *current += (value - *current) / self.remaining as f32;
            }
            self.remaining -= 1;
        }
        let [l, r, backing, offset] = self.current.0;
        self.delay[self.pos] = voice;
        let delta = offset.abs();
        let whole = delta as usize;
        let p = (self.pos + 128 - whole) & 127;
        let far =
            self.delay[p] + (self.delay[(p + 127) & 127] - self.delay[p]) * (delta - whole as f32);
        self.pos = (self.pos + 1) & 127;
        if l == 1. && r == 1. && backing == 1. && offset == 0. {
            return dry;
        }
        let (left, right) = if offset > 0. {
            (far, voice)
        } else {
            (voice, far)
        };
        [
            (dry[0] - voice) * backing + l * left,
            (dry[1] - voice) * backing + r * right,
        ]
    }
}
