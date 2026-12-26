// SPDX-License-Identifier: AGPL-3.0-only
use crate::{AudioResult, Frame, check_rate};
use std::f64::consts::PI;
use std::sync::Arc;

pub const MAX_TAPS: usize = 196608;
const FORMAT: &str =
    "Use a complete mono or stereo RIFF WAVE impulse with PCM16/24/32 or float32 samples.";
const LENGTH: &str = "Choose a nonempty impulse of up to 4 seconds and 196,608 taps per channel.";
#[derive(Clone, Debug)]
pub struct Impulse {
    rate: u32,
    samples: Arc<[Frame]>,
}
impl Impulse {
    pub fn from_taps(rate: u32, samples: Vec<Frame>) -> AudioResult<Self> {
        check_rate(rate)?;
        if samples.is_empty() || samples.len() > MAX_TAPS.min(rate as usize * 4) {
            return Err(LENGTH);
        }
        let mut norm = [0_f64; 2];
        for frame in &samples {
            for c in 0..2 {
                let v = frame[c];
                if !v.is_finite() || v.abs() > 8. {
                    return Err("Invalid or excessive filter coefficient.");
                }
                norm[c] += (v as f64).powi(2);
            }
        }
        let peak = norm[0].max(norm[1]);
        if !(1e-14..=64.).contains(&peak) {
            return Err("Silent or excessive impulse energy. Normalize the filter first.");
        }
        Ok(Self {
            rate,
            samples: samples.into(),
        })
    }
    pub fn samples(&self) -> &[Frame] {
        &self.samples
    }
    pub fn rate(&self) -> u32 {
        self.rate
    }
    pub fn same_filter(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.samples, &other.samples)
    }
    pub fn decode(bytes: &[u8], target: u32) -> AudioResult<Self> {
        check_rate(target)?;
        if !(44..=2_097_152).contains(&bytes.len())
            || &bytes[..4] != b"RIFF"
            || &bytes[8..12] != b"WAVE"
            || u32le(bytes, 4) as usize != bytes.len() - 8
        {
            return Err(FORMAT);
        }
        let mut rest = &bytes[12..];
        let (mut format, mut data) = (None, None);
        let mut chunks = 0;
        while !rest.is_empty() {
            chunks += 1;
            if rest.len() < 8 || chunks > 128 {
                return Err(FORMAT);
            }
            let n = u32le(rest, 4) as usize;
            if n > rest.len() - 8 {
                return Err(FORMAT);
            }
            let chunk = &rest[8..8 + n];
            match &rest[..4] {
                b"fmt " => {
                    if format.replace(chunk).is_some() {
                        return Err(FORMAT);
                    }
                }
                b"data" => {
                    if data.replace(chunk).is_some() {
                        return Err(FORMAT);
                    }
                }
                _ => (),
            }
            rest = rest.get(8 + n + (n & 1)..).ok_or(FORMAT)?;
        }
        let fmt = format.filter(|f| f.len() >= 16).ok_or(FORMAT)?;
        let data = data.ok_or(FORMAT)?;
        let rate = u32le(fmt, 4);
        check_rate(rate)?;
        let mut encoding = u16le(fmt, 0);
        let channels = u16le(fmt, 2) as usize;
        let bits = u16le(fmt, 14) as usize;
        let stride = u16le(fmt, 12) as usize;
        if encoding == 0xfffe {
            if fmt.len() < 40
                || u16le(fmt, 16) < 22
                || u16le(fmt, 18) as usize != bits
                || fmt[26..40] != [0, 0, 0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113]
            {
                return Err(FORMAT);
            }
            encoding = u16le(fmt, 24);
        }
        if !matches!((encoding, bits), (1, 16 | 24 | 32) | (3, 32))
            || !(1..=2).contains(&channels)
            || stride != bits / 8 * channels
            || u32le(fmt, 8) != rate * stride as u32
            || !data.len().is_multiple_of(stride)
        {
            return Err(FORMAT);
        }
        if data.len() / stride > MAX_TAPS.min(rate as usize * 4) {
            return Err(LENGTH);
        }
        let sample = |s: &[u8]| -> f32 {
            match (encoding, bits) {
                (1, 16) => (u16le(s, 0) as i16) as f32 / 32768.,
                (1, 24) => i32::from_le_bytes([0, s[0], s[1], s[2]]) as f32 / 2147483648.,
                (1, 32) => (u32le(s, 0) as i32) as f32 / 2147483648.,
                _ => f32::from_bits(u32le(s, 0)),
            }
        };
        let frames = data
            .chunks_exact(stride)
            .map(|row| {
                let l = sample(row);
                [
                    l,
                    if channels == 1 {
                        l
                    } else {
                        sample(&row[bits / 8..])
                    },
                ]
            })
            .collect();
        Self::from_taps(rate, frames)?.convert(target)
    }
    pub fn convert(&self, rate: u32) -> AudioResult<Self> {
        check_rate(rate)?;
        if self.rate == rate {
            return Ok(self.clone());
        }
        let ratio = rate as f64 / self.rate as f64;
        let length = (self.samples.len() as f64 * ratio).ceil() as usize;
        if length > MAX_TAPS {
            return Err(LENGTH);
        }
        let mut taps = vec![[0.; 2]; length];
        let cutoff = ratio.min(1.);
        let radius = (16. / cutoff).ceil() as isize;
        // Band-limit on downsampling. Scale by the inverse rate ratio to
        // preserve impulse area instead of the amplitude of an audio stream.
        for (n, tap) in taps.iter_mut().enumerate() {
            let at = n as f64 / ratio;
            let start = (at as isize - radius).max(0) as usize;
            let end = ((at as isize + radius + 1) as usize).min(self.samples.len());
            for i in start..end {
                let distance = i as f64 - at;
                let x = PI * distance * cutoff;
                let sinc = if x.abs() < 1e-12 { 1. } else { x.sin() / x };
                let window = 0.5 + 0.5 * (PI * distance / radius as f64).cos();
                let gain = (cutoff * sinc * window / ratio) as f32;
                tap[0] += self.samples[i][0] * gain;
                tap[1] += self.samples[i][1] * gain;
            }
        }
        Self::from_taps(rate, taps)
    }
}
fn u16le(bytes: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([bytes[at], bytes[at + 1]])
}
fn u32le(bytes: &[u8], at: usize) -> u32 {
    u32::from_le_bytes([bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]])
}
