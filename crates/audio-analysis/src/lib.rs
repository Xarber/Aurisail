// SPDX-License-Identifier: AGPL-3.0-only
//! Only low-rate, normalized visual features leave this local analyzer.
#![forbid(unsafe_code)]
use aurisail_dsp::{AudioResult, Frame, check_rate, decibels};
use rustfft::{Fft, FftPlanner, num_complex::Complex32};
use serde::Serialize;
use std::{f32::consts::TAU, sync::Arc};

#[derive(Default, Serialize, Debug, Clone, Copy, PartialEq)]
pub struct Spectrum {
    pub bands: [f32; 32],
    pub level: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub beat: f32,
}
pub struct Analysis {
    plan: Arc<dyn Fft<f32>>,
    ring: Vec<Complex32>,
    window: Vec<f32>,
    scratch: Vec<Complex32>,
    bin: Vec<Complex32>,
    buckets: [(usize, usize); 32],
    pos: usize,
    ticks: usize,
    step: usize,
    dt: f32,
    baseline: f32,
    since: f32,
    output: Spectrum,
}
impl Analysis {
    pub fn new(rate: u32) -> AudioResult<Self> {
        check_rate(rate)?;
        let n = match rate {
            0..=24000 => 1024,
            24001..=48000 => 2048,
            48001..=96000 => 4096,
            _ => 8192,
        };
        let plan = FftPlanner::new().plan_fft_forward(n);
        let limit = 17000.0_f32 / 30.;
        let bin = |i: usize| {
            ((30. * limit.powf(i as f32 / 32.) * n as f32 / rate as f32).round() as usize)
                .clamp(1, n / 2)
        };
        let step = (n / 2).max(rate as usize / 48);
        Ok(Self {
            scratch: vec![Complex32::default(); plan.get_inplace_scratch_len()],
            plan,
            ring: vec![Complex32::default(); n],
            bin: vec![Complex32::default(); n],
            window: (0..n)
                .map(|i| 0.5 - 0.5 * (TAU * i as f32 / n as f32).cos())
                .collect(),
            buckets: std::array::from_fn(|i| (bin(i), bin(i + 1).max(bin(i) + 1).min(n / 2))),
            pos: 0,
            ticks: n,
            step,
            dt: step as f32 / rate as f32,
            baseline: 0.,
            since: 1.,
            output: Spectrum::default(),
        })
    }

    pub fn reset(&mut self) {
        self.ring.fill(Complex32::default());
        self.bin.fill(Complex32::default());
        self.scratch.fill(Complex32::default());
        self.output = Spectrum::default();
        self.ticks = self.ring.len();
        self.pos = 0;
        self.baseline = 0.;
        self.since = 1.;
    }

    /// Returns only when a new full window has been analyzed.
    pub fn feed(&mut self, data: &[Frame]) -> Option<Spectrum> {
        let mut latest = None;
        for &[l, r] in data {
            let finite = |n: f32| {
                if n.is_finite() {
                    n.clamp(-64., 64.)
                } else {
                    0.
                }
            };
            self.ring[self.pos] = Complex32::new(finite(l), finite(r));
            self.pos = (self.pos + 1) % self.ring.len();
            self.ticks -= 1;
            if self.ticks == 0 {
                self.measure();
                latest = Some(self.output);
                self.ticks = self.step;
            }
        }
        latest
    }

    fn measure(&mut self) {
        let n = self.ring.len();
        for (i, sample) in self.bin.iter_mut().enumerate() {
            *sample = self.ring[(self.pos + i) % n] * self.window[i];
        }
        self.plan
            .process_with_scratch(&mut self.bin, &mut self.scratch);
        let attack = 1. - (-self.dt / 0.060).exp();
        let data = &mut self.output;
        for (index, &(lo, hi)) in self.buckets.iter().enumerate() {
            // The mirrored bin pair gives total stereo energy even when channels cancel in mono.
            let mut energy = 0.0_f32;
            for k in lo..hi {
                energy = energy.max(self.bin[k].norm_sqr() + self.bin[n - k].norm_sqr());
            }
            let target = ((decibels(2. * energy.sqrt() / n as f32) + 86.) / 72.).clamp(0., 1.);
            let last = &mut data.bands[index];
            *last += (target - *last) * attack * if target > *last { 1. } else { 0.32 };
            if *last < 1e-8 {
                *last = 0.;
            }
        }
        let mean = |x: &[f32]| x.iter().sum::<f32>() / x.len() as f32;
        data.bass = mean(&data.bands[..9]);
        data.mid = mean(&data.bands[9..23]);
        data.treble = mean(&data.bands[23..]);
        data.level = mean(&data.bands);
        self.since += self.dt;
        if self.since > 0.195 && data.bass > 0.14 && data.bass > self.baseline * 1.35 + 0.055 {
            data.beat = 1.;
            self.since = 0.;
        } else {
            data.beat *= (-self.dt / 0.145).exp();
        }
        self.baseline += (data.bass - self.baseline) * (1. - (-self.dt / 0.36).exp());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn signal(rate: u32, hz: f32, sides: f32) -> Vec<Frame> {
        (0..rate / 3)
            .map(|i| {
                let x = (TAU * i as f32 * hz / rate as f32).sin() * 0.16;
                [x, x * sides]
            })
            .collect()
    }
    #[test]
    fn stereo_energy_survives_phase_cancellation_and_reset() {
        for rate in [8000, 44100, 48000, 88200, 96000, 192000] {
            let mut a = Analysis::new(rate).unwrap();
            let examples = signal(rate, 1000., 1.);
            let Some(regular) = a.feed(&examples) else {
                panic!()
            };
            assert!(
                regular.mid > regular.bass && regular.mid > regular.treble,
                "{rate} {regular:?}"
            );
            a.reset();
            assert!(a.feed(&[]).is_none());
            let reverse = signal(rate, 1000., -1.)
                .chunks(37)
                .filter_map(|x| a.feed(x))
                .last()
                .unwrap();
            assert!((regular.level - reverse.level).abs() < 0.001);
            assert!((regular.mid - reverse.mid).abs() < 0.001);
            a.reset();
            assert_eq!(
                a.feed(&vec![[f32::INFINITY, f32::NAN]; rate as usize]),
                Some(Spectrum::default())
            );
        }
        assert!(Analysis::new(0).is_err());
    }
    #[test]
    fn low_transient_and_high_frequency_are_distinct() {
        let mut a = Analysis::new(48000).unwrap();
        let mut triggered = false;
        for chunk in signal(48000, 80., -1.).chunks(200) {
            if let Some(s) = a.feed(chunk) {
                triggered |= s.beat == 1. && s.bass > s.mid;
            }
        }
        assert!(triggered);
        a.reset();
        let s = a.feed(&signal(48000, 8000., 1.)).unwrap();
        assert!(s.treble > s.mid && s.treble > s.bass && s.beat == 0.);
    }
}
