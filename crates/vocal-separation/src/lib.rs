// SPDX-License-Identifier: AGPL-3.0-only
//! Causal center estimate. Dry stereo and extracted mono share the same fixed
//! delay. Only the recombined signal goes to the next processor. No file I/O.
#![forbid(unsafe_code)]
mod mix;
mod model;
use mix::Mix;
pub use model::Model;
use rustfft::{Fft, FftPlanner, num_complex::Complex32};
use serde::{Deserialize, Serialize};
use std::{f32::consts::PI, sync::Arc};

pub type Frame = [f32; 2];
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    #[default]
    Off,
    Mix,
    Instrumental,
    Vocals,
}
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, default, rename_all = "camelCase")]
pub struct Settings {
    pub mode: Mode,
    pub model: Model,
    pub level: f32,
    pub azimuth: f32,
}
impl Default for Settings {
    fn default() -> Self {
        Self {
            mode: Mode::Off,
            model: Model::Light,
            level: 1.,
            azimuth: 0.,
        }
    }
}
impl Settings {
    pub fn validate(self) -> Result<(), &'static str> {
        if !(0.0..=1.5).contains(&self.level) || !(-90.0..=90.0).contains(&self.azimuth) {
            return Err("Choose a vocal level from 0 to 150% and a position within 90 degrees.");
        }
        Ok(())
    }
}
pub struct Separator {
    model: Model,
    n: usize,
    hop: usize,
    pos: usize,
    warmup: usize,
    window: Vec<f32>,
    input: Vec<Frame>,
    estimate: Vec<f32>,
    spectrum: Vec<Complex32>,
    scratch: Vec<Complex32>,
    power: Vec<f32>,
    ratio: Vec<f32>,
    peak: Vec<f32>,
    prior: Vec<f32>,
    smooth: Vec<f32>,
    forward: Arc<dyn Fft<f32>>,
    inverse: Arc<dyn Fft<f32>>,
    mixer: Mix,
}
fn band(hz: f32) -> f32 {
    let low = ((hz - 65.) / 155.).clamp(0., 1.);
    let high = ((10600. - hz) / 7000.).clamp(0., 1.);
    low * high
}
impl Separator {
    pub fn prepare(rate: u32, settings: Settings) -> Result<Self, &'static str> {
        settings.validate()?;
        if !(8000..=192000).contains(&rate) || settings.mode == Mode::Off {
            return Err("Invalid voice processor configuration.");
        }
        let model = settings.model;
        let n = model.window();
        let bins = n / 2 + 1;
        let mut planner = FftPlanner::new();
        let forward = planner.plan_fft_forward(n);
        let inverse = planner.plan_fft_inverse(n);
        let work = forward
            .get_inplace_scratch_len()
            .max(inverse.get_inplace_scratch_len());
        Ok(Self {
            n,
            model,
            hop: n / model.overlap(),
            pos: 0,
            warmup: n,
            window: (0..n).map(|k| (PI * k as f32 / n as f32).sin()).collect(),
            prior: (0..bins)
                .map(|i| band(rate as f32 * i as f32 / n as f32))
                .collect(),
            input: vec![[0.; 2]; n],
            estimate: vec![0.; n],
            spectrum: vec![Complex32::default(); n],
            scratch: vec![Complex32::default(); work],
            power: vec![0.; bins],
            ratio: vec![0.; bins],
            peak: vec![0.; bins],
            smooth: vec![0.; bins],
            forward,
            inverse,
            mixer: Mix::new(rate, settings),
        })
    }
    pub fn latency(&self) -> usize {
        self.n
    }
    pub fn reset(&mut self) {
        self.pos = 0;
        self.warmup = self.n;
        self.input.fill([0.; 2]);
        self.estimate.fill(0.);
        self.spectrum.fill(Complex32::default());
        self.scratch.fill(Complex32::default());
        self.power.fill(0.);
        self.ratio.fill(0.);
        self.smooth.fill(0.);
        self.peak.fill(0.);
        self.mixer.reset();
    }
    /// Can change mode, position and level without rebuilding any overlap buffers.
    pub fn set(&mut self, settings: Settings) -> Result<(), &'static str> {
        settings.validate()?;
        if settings.model != self.model || settings.mode == Mode::Off {
            return Err("Prepare a new voice processor for this model.");
        }
        self.mixer.set(settings);
        Ok(())
    }
    pub fn tick(&mut self, frame: Frame) -> Frame {
        let pos = self.pos;
        let dry = self.input[pos];
        self.input[pos] = frame.map(|v| {
            if v.is_finite() {
                v.clamp(-64., 64.)
            } else {
                0.
            }
        });
        let voice = std::mem::take(&mut self.estimate[pos]);
        self.pos = (pos + 1) & (self.n - 1);
        if self.pos.is_multiple_of(self.hop) {
            self.analyze();
        }
        if self.warmup > 0 {
            self.warmup -= 1;
            [0.; 2]
        } else {
            self.mixer.tick(dry, voice)
        }
    }
    fn analyze(&mut self) {
        let n = self.n;
        let end = n / 2;
        // A single complex FFT contains both real signals. Recover mid and
        // side spectra before storing the masked, conjugate-symmetric mid.
        for k in 0..n {
            let [l, r] = self.input[(self.pos + k) & (n - 1)];
            let w = 0.5 * self.window[k];
            self.spectrum[k] = Complex32::new((l + r) * w, (l - r) * w);
        }
        self.forward
            .process_with_scratch(&mut self.spectrum, &mut self.scratch);
        for k in 0..=end {
            let a = self.spectrum[k];
            let b = self.spectrum[(n - k) & (n - 1)].conj();
            let mid = (a + b) * 0.5;
            let energy = mid.norm_sqr();
            let side = (a - b).norm_sqr() * 0.25;
            self.spectrum[k] = mid;
            self.power[k] = energy;
            self.ratio[k] = energy / (energy + side + 1e-14_f32);
        }
        for k in 0..=end {
            let current = self.power[k];
            let prior = self.prior[k];
            let last = self.peak[k];
            self.peak[k] = current;
            let center = self.ratio[k];
            let target = if current < 1e-12 || prior <= 0. || center < 0.08 {
                0.
            } else {
                let stable = (last.min(current) / (last.max(current) + 1e-12)).sqrt();
                let mut support = 0.;
                for j in [k / 2, 2 * k, 3 * k] {
                    if j > 1 && j < end {
                        let power = self.power[j].max(self.power[j - 1]).max(self.power[j + 1]);
                        support += self.ratio[j] * (power / (current + power + 1e-12)).sqrt();
                    }
                }
                let harmonic = (0.24 + 0.18 * stable + support * 0.43).min(1.);
                let output = model::estimate(self.model, center, prior, stable, harmonic);
                output * center.min(1.) * prior.sqrt()
            };
            let gain = if target > self.smooth[k] { 0.84 } else { 0.62 };
            let mask = self.smooth[k] + gain * (target - self.smooth[k]);
            self.smooth[k] = if mask > 1e-8_f32 { mask } else { 0. };
            self.spectrum[k] *= self.smooth[k];
            if k != 0 && k != end {
                self.spectrum[n - k] = self.spectrum[k].conj();
            }
        }
        self.inverse
            .process_with_scratch(&mut self.spectrum, &mut self.scratch);
        // Sum of squared sine windows is overlap/2. rustfft is unnormalized.
        let norm = 2. / (self.model.overlap() * n) as f32;
        for k in 0..n {
            self.estimate[(self.pos + k) & (n - 1)] += self.spectrum[k].re * self.window[k] * norm;
        }
    }
}
