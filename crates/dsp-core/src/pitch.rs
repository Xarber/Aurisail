// SPDX-License-Identifier: AGPL-3.0-only
//! Constant-rate stereo phase vocoder. Transpose local spectra around
//! their peaks while retaining the two channels' relative phase.
use crate::{AudioResult, Frame, check_rate, clean, range};
use rustfft::{Fft, FftPlanner, num_complex::Complex32 as C};
use std::f32::consts::{PI, TAU};
use std::sync::Arc;

const OVERLAP: usize = 8;
const STEP: f32 = TAU / OVERLAP as f32;
const NORM: f32 = 3. * OVERLAP as f32 / 8.;
fn wrap(x: f32) -> f32 {
    (x + PI).rem_euclid(TAU) - PI
}
pub struct PitchShift {
    ratio: f32,
    cursor: usize,
    input: Vec<Frame>,
    output: Vec<Frame>,
    window: Vec<f32>,
    analysis: [Vec<C>; 2],
    synth: [Vec<C>; 2],
    previous: Vec<[C; 2]>,
    energy: Vec<f32>,
    offset: Vec<f32>,
    rotations: Vec<f32>,
    fft: Arc<dyn Fft<f32>>,
    inverse: Arc<dyn Fft<f32>>,
    scratch: Vec<C>,
}
impl PitchShift {
    pub fn new(rate: u32, semitones: f32) -> AudioResult<Self> {
        check_rate(rate)?;
        range(semitones, -12., 12.)?;
        let n = match rate {
            0..=24000 => 1024,
            24001..=50000 => 2048,
            50001..=100000 => 4096,
            _ => 8192,
        };
        let mut planner = FftPlanner::new();
        let fft = planner.plan_fft_forward(n);
        let inverse = planner.plan_fft_inverse(n);
        let bins = n / 2 + 1;
        let size = fft
            .get_inplace_scratch_len()
            .max(inverse.get_inplace_scratch_len());
        Ok(Self {
            ratio: 2_f32.powf(semitones / 12.),
            cursor: 0,
            input: vec![[0.; 2]; n],
            output: vec![[0.; 2]; n],
            window: (0..n)
                .map(|k| 0.5 - 0.5 * (TAU * k as f32 / n as f32).cos())
                .collect(),
            analysis: std::array::from_fn(|_| vec![C::default(); n]),
            synth: std::array::from_fn(|_| vec![C::default(); n]),
            previous: vec![[C::default(); 2]; bins],
            energy: vec![0.; bins],
            offset: vec![0.; bins],
            rotations: vec![0.; bins],
            fft,
            inverse,
            scratch: vec![C::default(); size],
        })
    }
    pub fn latency(&self) -> usize {
        self.window.len()
    }
    pub fn reset(&mut self) {
        self.cursor = 0;
        self.input.fill([0.; 2]);
        self.output.fill([0.; 2]);
        self.previous.fill([C::default(); 2]);
        self.rotations.fill(0.);
    }
    pub fn tick(&mut self, frame: Frame) -> Frame {
        let y = self.output[self.cursor];
        self.output[self.cursor] = [0.; 2];
        self.input[self.cursor] = frame.map(clean);
        self.cursor = (self.cursor + 1) & (self.window.len() - 1);
        if self.cursor.is_multiple_of(self.window.len() / OVERLAP) {
            self.process()
        }
        y.map(clean)
    }
    fn process(&mut self) {
        let n = self.window.len();
        let half = n / 2;
        for ch in 0..2 {
            for (k, v) in self.analysis[ch].iter_mut().enumerate() {
                *v = C::new(
                    self.window[k] * self.input[(self.cursor + k) & (n - 1)][ch],
                    0.,
                );
            }
            self.fft
                .process_with_scratch(&mut self.analysis[ch], &mut self.scratch);
            self.synth[ch].fill(C::default());
        }
        for k in 0..=half {
            let l = self.analysis[0][k];
            let r = self.analysis[1][k];
            self.energy[k] = l.norm_sqr() + r.norm_sqr();
            let estimate = l * self.previous[k][0].conj() + r * self.previous[k][1].conj();
            self.previous[k] = [l, r];
            let target = (k % OVERLAP) as f32 * STEP;
            let error = if estimate.norm_sqr() > 1e-20 {
                wrap(estimate.arg() - target) / STEP
            } else {
                0.
            };
            let shift = (k as f32 + error) * (self.ratio - 1.);
            self.offset[k] = shift;
            self.rotations[k] = wrap(self.rotations[k] + shift * STEP);
        }
        // Move each spectral neighborhood as a unit. One common complex
        // rotation preserves stereo direction and the peak's adjacent lobes.
        let mut start = 0;
        let mut previous: Option<usize> = None;
        for k in 0..=half {
            if self.energy[k] < 1e-14
                || (k > 0 && self.energy[k] <= self.energy[k - 1])
                || (k < half && self.energy[k] < self.energy[k + 1])
            {
                continue;
            }
            if let Some(peak) = previous {
                let split = (k + peak).div_ceil(2);
                self.move_peak(peak, start, split);
                start = split;
            }
            previous = Some(k);
        }
        if let Some(peak) = previous {
            self.move_peak(peak, start, half + 1)
        }
        for ch in 0..2 {
            let buffer = &mut self.synth[ch];
            buffer[0].im = 0.;
            buffer[half].im = 0.;
            for k in 1..half {
                buffer[n - k] = buffer[k].conj()
            }
            self.inverse.process_with_scratch(buffer, &mut self.scratch);
            for (k, v) in buffer.iter().enumerate() {
                self.output[(self.cursor + k) & (n - 1)][ch] +=
                    v.re * self.window[k] / (n as f32 * NORM);
            }
        }
    }
    fn move_peak(&mut self, peak: usize, start: usize, end: usize) {
        let offset = self.offset[peak].round() as isize;
        let rotation = C::from_polar(1., self.rotations[peak]);
        for k in start..end {
            let dst = k as isize + offset;
            if dst < 0 || dst as usize >= self.energy.len() {
                continue;
            }
            for ch in 0..2 {
                self.synth[ch][dst as usize] += self.analysis[ch][k] * rotation
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn tone(n: usize) -> f32 {
        0.3 * (TAU * 375. * (n % 48000) as f32 / 48000.).sin()
    }
    #[test]
    fn transposes_pitch_and_preserves_frame_count_and_opposite_phase() {
        for steps in [-12., -5., 7., 12.] {
            let mut fx = PitchShift::new(48000, steps).unwrap();
            assert_eq!(fx.latency(), 2048);
            let mut prev = 0.;
            let mut crossings = 0;
            let mut power = 0.;
            for n in 0..36000 {
                let x = tone(n);
                let [l, r] = fx.tick([x, -x]);
                assert!((l + r).abs() < 0.00005);
                if n >= 12000 {
                    power += l * l;
                    if l >= 0. && prev < 0. {
                        crossings += 1
                    }
                }
                prev = l;
            }
            let expected = 375. * 2_f32.powf(steps / 12.);
            assert!(
                (crossings as f32 * 2. - expected).abs() < 2.1,
                "shift {steps}, got {} Hz",
                crossings * 2
            );
            assert!(
                (0.022..0.08).contains(&(power / 24000.)),
                "power {}",
                power / 24000.
            );
            fx.reset();
            for _ in 0..4096 {
                assert_eq!(fx.tick([0.; 2]), [0.; 2]);
            }
        }
    }
    #[test]
    fn unity_reconstructs_with_measured_processing_delay() {
        let mut fx = PitchShift::new(44100, 0.).unwrap();
        for n in 0..8192 {
            let y = fx.tick([tone(n); 2])[0];
            let expected = if n < fx.latency() {
                0.
            } else {
                tone(n - fx.latency())
            };
            assert!((y - expected).abs() < 1e-5, "sample {n}")
        }
    }
}
