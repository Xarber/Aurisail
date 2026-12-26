// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    Frame, Room, clean,
    dynamics::{LowPass, mix},
};
use std::f32::consts::TAU;

pub(crate) struct Delay<T: Copy + Default> {
    data: Box<[T]>,
    cursor: usize,
    valid: usize,
}
impl<T: Copy + Default> Delay<T> {
    pub fn new(samples: usize) -> Self {
        Self {
            data: vec![T::default(); samples.max(1)].into_boxed_slice(),
            cursor: 0,
            valid: 0,
        }
    }
    pub fn reset(&mut self) {
        self.cursor = 0;
        self.valid = 0
    }
    pub fn tap(&self, frames: usize) -> T {
        if frames == 0 || frames > self.valid {
            return T::default();
        }
        self.data[if frames > self.cursor {
            self.cursor + self.data.len() - frames
        } else {
            self.cursor - frames
        }]
    }
    pub fn read(&self) -> T {
        if self.valid < self.data.len() {
            T::default()
        } else {
            self.data[self.cursor]
        }
    }
    pub fn push(&mut self, x: T) {
        self.data[self.cursor] = x;
        self.valid = (self.valid + 1).min(self.data.len());
        self.cursor += 1;
        if self.cursor == self.data.len() {
            self.cursor = 0
        }
    }
}

pub(crate) struct RoomEffect {
    lines: [Delay<f32>; 4],
    decay: [f32; 4],
    damp: f32,
    state: [f32; 4],
}
impl RoomEffect {
    pub fn new(rate: u32, room: Room) -> Self {
        let (scale, rt60, high): (f32, f32, f32) = match room {
            Room::Booth => (0.43, 0.27, 5000.),
            Room::Studio => (0.71, 0.79, 6400.),
            Room::Chamber => (1., 1.45, 4200.),
            Room::Hall => (1.47, 2.52, 3600.),
        };
        let lengths = [0.02357, 0.02908, 0.03671, 0.04129]
            .map(|v| ((v * rate as f32 * scale).round() as usize) | 1);
        Self {
            lines: lengths.map(Delay::new),
            decay: lengths.map(|n| 10_f32.powf(-3. * n as f32 / (rate as f32 * rt60))),
            damp: 1. - (-TAU * high / rate as f32).exp(),
            state: [0.; 4],
        }
    }
    pub fn reset(&mut self) {
        self.state = [0.; 4];
        for l in &mut self.lines {
            l.reset()
        }
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        let taps = std::array::from_fn::<_, 4, _>(|i| {
            let v = self.lines[i].read();
            self.state[i] = clean(self.state[i] + (v - self.state[i]) * self.damp);
            self.state[i]
        });
        // Orthogonal feedback mixing keeps energy bounded by the delay-dependent decay.
        let [a, b, c, d] = taps;
        let feedback = [a + b + c + d, a - b + c - d, a + b - c - d, a - b - c + d];
        let input = [x[0], x[1], -x[1], x[0]];
        for i in 0..4 {
            self.lines[i].push(clean(0.5 * (input[i] + self.decay[i] * feedback[i])))
        }
        [0.48 * (a - c + d), 0.48 * (b - c - d)]
    }
}
pub(crate) fn width(x: Frame, mid: f32, side: f32) -> Frame {
    if mid == 1. && side == 1. {
        return x;
    }
    let sum = 0.5 * (x[0] + x[1]) * mid;
    let diff = 0.5 * (x[0] - x[1]) * side;
    [sum + diff, sum - diff]
}
pub(crate) struct Spatial {
    history: Delay<Frame>,
    shadows: LowPass,
    left_delay: usize,
    right_delay: usize,
    cross_delay: usize,
    gains: Frame,
    cross: f32,
    amount: f32,
}
impl Spatial {
    pub fn new(rate: u32, cross: f32, amount: f32, azimuth: f32) -> Self {
        let pan = azimuth.to_radians().sin();
        let delay = (pan.abs() * 0.00064 * rate as f32).round() as usize;
        let gains = [1. - 0.45 * pan.max(0.), 1. + 0.45 * pan.min(0.)];
        Self {
            history: Delay::new((rate as usize / 1000).max(1)),
            shadows: LowPass::new(rate, 860.),
            left_delay: if pan > 0. { delay } else { 0 },
            right_delay: if pan < 0. { delay } else { 0 },
            cross_delay: (0.00029 * rate as f32).round() as usize,
            gains,
            cross: cross * 0.4,
            amount,
        }
    }
    pub fn reset(&mut self) {
        self.history.reset();
        self.shadows.reset()
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        let bleed = self.shadows.tick(self.history.tap(self.cross_delay));
        let ears = [
            if self.left_delay == 0 {
                x[0]
            } else {
                self.history.tap(self.left_delay)[0]
            },
            if self.right_delay == 0 {
                x[1]
            } else {
                self.history.tap(self.right_delay)[1]
            },
        ];
        self.history.push(x);
        // A gentle interaural shadow and delayed contralateral blend. This is
        // stereo modeling, without personalized HRTFs or head tracking.
        let modeled = mix(
            x,
            [ears[0] * self.gains[0], ears[1] * self.gains[1]],
            self.amount,
        );
        let level = self.cross + 0.12 * self.amount;
        mix(modeled, [bleed[1], bleed[0]], level)
    }
}
pub(crate) struct Tube {
    amount: f32,
    drive: f32,
    offset: f32,
    dc: LowPass,
}
impl Tube {
    pub fn new(rate: u32, amount: f32) -> Self {
        Self {
            amount,
            drive: 1. + 3. * amount,
            offset: (0.14 * amount).tanh(),
            dc: LowPass::new(rate, 12.),
        }
    }
    pub fn reset(&mut self) {
        self.dc.reset()
    }
    pub fn tick(&mut self, x: Frame) -> Frame {
        let shaped = x.map(|v| (v * self.drive + 0.14 * self.amount).tanh() - self.offset);
        let bias = self.dc.tick(shaped);
        mix(x, [shaped[0] - bias[0], shaped[1] - bias[1]], self.amount)
    }
}
