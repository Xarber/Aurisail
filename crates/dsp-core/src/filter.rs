// SPDX-License-Identifier: AGPL-3.0-only
//! Independent biquad design from the W3C Audio EQ Cookbook.
use crate::{AudioResult, Frame, Parameters, clean, range};
use serde::{Deserialize, Serialize};
use std::f64::consts::TAU;

pub const CENTERS: [f32; 15] = [
    25., 40., 63., 100., 160., 250., 400., 630., 1000., 1600., 2500., 4000., 6300., 10000., 16000.,
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Curve {
    Peak,
    LowShelf,
    HighShelf,
    LowPass,
    HighPass,
    Notch,
}
#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Band {
    pub curve: Curve,
    pub hz: f32,
    pub db: f32,
    pub q: f32,
}
impl Band {
    pub fn validate(self) -> AudioResult<()> {
        range(self.hz, 10., 24000.)?;
        range(self.db, -30., 18.)?;
        range(self.q, 0.12, 24.)
    }
    pub fn peak(hz: f32, db: f32, q: f32) -> Self {
        Self {
            curve: Curve::Peak,
            hz,
            db,
            q,
        }
    }
}
pub type DdcRow = [f64; 5];
#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub enum Correction {
    #[default]
    None,
    Graphic {
        points: Vec<[f32; 2]>,
    },
    Ddc {
        hz44100: Vec<DdcRow>,
        hz48000: Vec<DdcRow>,
    },
}
impl Correction {
    pub fn validate(&self, rate: u32) -> AudioResult<()> {
        match self {
            Self::None => (),
            Self::Graphic { points } => {
                if !(2..=1024).contains(&points.len()) {
                    return Err("Use between 2 and 1024 graphic EQ points.");
                }
                let mut last = 0.;
                for &[hz, db] in points {
                    range(hz, 5., 96000.)?;
                    range(db, -60., 18.)?;
                    if hz <= last {
                        return Err("Graphic EQ frequencies must increase.");
                    }
                    last = hz;
                }
            }
            Self::Ddc { hz44100, hz48000 } => {
                for rows in [hz44100, hz48000] {
                    if rows.len() > 48 {
                        return Err("Limit DDC rows to 48 per rate.");
                    }
                    for &row in rows {
                        Coefficients::ddc(row)?;
                    }
                }
                if self.ddc(rate).is_empty() {
                    return Err("DDC requires coefficients for the current 44.1 or 48 kHz rate.");
                }
            }
        }
        Ok(())
    }
    fn ddc(&self, rate: u32) -> &[DdcRow] {
        match self {
            Self::Ddc { hz44100, .. } if rate == 44100 => hz44100,
            Self::Ddc { hz48000, .. } if rate == 48000 => hz48000,
            _ => &[],
        }
    }
    pub fn graphic_db(&self, hz: f32) -> f32 {
        let Self::Graphic { points } = self else {
            return 0.;
        };
        let after = points.partition_point(|p| p[0] < hz);
        if after == 0 {
            return points.first().map_or(0., |p| p[1]);
        }
        let [x, y] = points[after - 1];
        let Some(&[x1, y1]) = points.get(after) else {
            return y;
        };
        y + (y1 - y) * (hz / x).ln() / (x1 / x).ln()
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Coefficients {
    b: [f64; 3],
    a: [f64; 2],
}
impl Coefficients {
    fn ddc([b0, b1, b2, f1, f2]: DdcRow) -> AudioResult<Self> {
        if [b0, b1, b2, f1, f2]
            .iter()
            .any(|v| !v.is_finite() || v.abs() > 16.)
        {
            return Err("Invalid DDC coefficient.");
        }
        // VDC feedback terms are added to the recurrence. Store the normalized
        // denominator signs here. Require every pole to lie strictly inside the unit circle.
        if f2.abs() >= 0.9999999 || 1. - f1 - f2 <= 1e-10 || 1. + f1 - f2 <= 1e-10 {
            return Err("Refusing an unstable DDC section.");
        }
        Ok(Self {
            b: [b0, b1, b2],
            a: [-f1, -f2],
        })
    }
    pub(crate) fn design(rate: u32, band: Band) -> Self {
        let angle = TAU * (band.hz as f64 / rate as f64).min(0.495);
        let (sin, c) = angle.sin_cos();
        let alpha = sin / (2. * band.q as f64);
        let amp = 10_f64.powf(band.db as f64 / 40.);
        let p = amp + 1.;
        let m = amp - 1.;
        let damping = 2. * amp.sqrt() * alpha;
        let [b0, b1, b2, a0, a1, a2] = match band.curve {
            Curve::Peak => [
                1. + alpha * amp,
                -2. * c,
                1. - alpha * amp,
                1. + alpha / amp,
                -2. * c,
                1. - alpha / amp,
            ],
            Curve::LowShelf => [
                amp * (p - m * c + damping),
                2. * amp * (m - p * c),
                amp * (p - m * c - damping),
                p + m * c + damping,
                -2. * (m + p * c),
                p + m * c - damping,
            ],
            Curve::HighShelf => [
                amp * (p + m * c + damping),
                -2. * amp * (m + p * c),
                amp * (p + m * c - damping),
                p - m * c + damping,
                2. * (m - p * c),
                p - m * c - damping,
            ],
            Curve::LowPass => [
                (1. - c) * 0.5,
                1. - c,
                (1. - c) * 0.5,
                1. + alpha,
                -2. * c,
                1. - alpha,
            ],
            Curve::HighPass => [
                (1. + c) * 0.5,
                -1. - c,
                (1. + c) * 0.5,
                1. + alpha,
                -2. * c,
                1. - alpha,
            ],
            Curve::Notch => [1., -2. * c, 1., 1. + alpha, -2. * c, 1. - alpha],
        };
        Self {
            b: [b0 / a0, b1 / a0, b2 / a0],
            a: [a1 / a0, a2 / a0],
        }
    }
    fn db(self, angle: f64) -> f64 {
        let (s, c) = angle.sin_cos();
        let (s2, c2) = (2. * angle).sin_cos();
        let mag = |b: [f64; 3]| {
            let real = b[0] + b[1] * c + b[2] * c2;
            let imag = b[1] * s + b[2] * s2;
            (real * real + imag * imag).max(1e-30)
        };
        10. * (mag(self.b) / mag([1., self.a[0], self.a[1]])).log10()
    }
}

#[derive(Clone, Debug)]
pub struct EqDesign {
    rate: u32,
    sections: Vec<Coefficients>,
    correction: Correction,
}
impl EqDesign {
    pub fn new(rate: u32, p: &Parameters) -> AudioResult<Self> {
        p.validate(rate)?;
        let mut sections = Vec::new();
        if p.bass != 0. {
            sections.push(Coefficients::design(
                rate,
                Band {
                    curve: Curve::LowShelf,
                    hz: 110.,
                    db: p.bass,
                    q: std::f32::consts::FRAC_1_SQRT_2,
                },
            ))
        }
        for (hz, db) in CENTERS.into_iter().zip(p.equalizer) {
            if db != 0. && hz < rate as f32 * 0.49 {
                sections.push(Coefficients::design(rate, Band::peak(hz, db, 2.14)))
            }
        }
        for &band in &p.bands {
            if band.hz >= rate as f32 * 0.5 {
                return Err("An EQ band must be below half the sample rate.");
            }
            sections.push(Coefficients::design(rate, band));
        }
        for &row in p.correction.ddc(rate) {
            sections.push(Coefficients::ddc(row)?)
        }
        let design = Self {
            rate,
            sections,
            correction: p.correction.clone(),
        };
        if !design.sections.is_empty() {
            for n in 0..=512 {
                let hz = if n == 0 {
                    0.
                } else {
                    5. * (rate as f64 / 10.).powf(n as f64 / 512.)
                };
                let angle = TAU * hz / rate as f64;
                let mut db = 0.;
                for section in &design.sections {
                    db += section.db(angle);
                    if !db.is_finite() || db > 48. {
                        return Err("Excessive internal EQ gain. Reduce stacked boosts.");
                    }
                }
                if db + design.correction.graphic_db(hz as f32) as f64 > 48. {
                    return Err("Excessive combined boost.");
                }
            }
        }
        Ok(design)
    }
    pub fn response(&self, hz: f32) -> f32 {
        let angle = TAU * hz.clamp(0., self.rate as f32 * 0.5) as f64 / self.rate as f64;
        let db: f64 = self.sections.iter().map(|c| c.db(angle)).sum();
        (db as f32 + self.correction.graphic_db(hz)).max(-180.)
    }
    pub(crate) fn build(&self) -> Vec<Biquad> {
        self.sections.iter().copied().map(Biquad::new).collect()
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Biquad {
    c: Coefficients,
    z1: [f64; 2],
    z2: [f64; 2],
}
impl Biquad {
    pub(crate) fn new(c: Coefficients) -> Self {
        Self {
            c,
            z1: [0.; 2],
            z2: [0.; 2],
        }
    }
    pub(crate) fn tick(&mut self, frame: Frame) -> Frame {
        let mut out = [0.; 2];
        for ch in 0..2 {
            let x = frame[ch] as f64;
            let y = self.c.b[0] * x + self.z1[ch];
            let z = self.c.b[1] * x - self.c.a[0] * y + self.z2[ch];
            let w = self.c.b[2] * x - self.c.a[1] * y;
            if !z.is_finite() || !w.is_finite() || y.abs() > 1e5 {
                self.z1[ch] = 0.;
                self.z2[ch] = 0.;
                continue;
            }
            self.z1[ch] = if z.abs() < 1e-28 { 0. } else { z };
            self.z2[ch] = if w.abs() < 1e-28 { 0. } else { w };
            out[ch] = clean(y as f32);
        }
        out
    }
    pub(crate) fn reset(&mut self) {
        self.z1 = [0.; 2];
        self.z2 = [0.; 2];
    }
}
/// Prepared stereo IIR cascade. A graphic correction is a separate FIR stage.
pub struct FilterBank(Vec<Biquad>);
impl FilterBank {
    pub(crate) fn empty() -> Self {
        Self(Vec::new())
    }
    pub fn new(design: &EqDesign) -> Self {
        Self(design.build())
    }
    pub fn reset(&mut self) {
        for section in &mut self.0 {
            section.reset()
        }
    }
    pub fn tick(&mut self, mut x: Frame) -> Frame {
        for filter in &mut self.0 {
            x = filter.tick(x)
        }
        x
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{decibels, gain};
    fn response(band: Band, hz: f32) -> f32 {
        let mut filter = Biquad::new(Coefficients::design(48000, band));
        let mut a = 0.;
        let mut b = 0.;
        for n in 0..9600 {
            let x = (n as f64 * TAU * hz as f64 / 48000.).sin() as f32 * 0.1;
            let y = filter.tick([x, -x]);
            assert!((y[0] + y[1]).abs() < 1e-6);
            if n >= 4800 {
                a += x * x;
                b += y[0] * y[0]
            }
        }
        filter.reset();
        assert_eq!(filter.tick([0.; 2]), [0.; 2]);
        decibels((b / a).sqrt())
    }
    #[test]
    fn synthesized_tones_agree_with_complex_transfer_function() {
        for curve in [
            Curve::Peak,
            Curve::LowShelf,
            Curve::HighShelf,
            Curve::LowPass,
            Curve::HighPass,
            Curve::Notch,
        ] {
            let band = Band {
                curve,
                hz: 1200.,
                q: 1.2,
                db: 6.,
            };
            let p = Parameters {
                bands: vec![band],
                ..Default::default()
            };
            let eq = EqDesign::new(48000, &p).unwrap();
            for frequency in [100., 800., 4000., 11000.] {
                assert!((response(band, frequency) - eq.response(frequency)).abs() < 0.005);
            }
        }
        assert!((response(Band::peak(1000., 8., 1.), 1000.) - 8.).abs() < 0.002)
    }
    #[test]
    fn every_fixed_band_is_individually_addressable() {
        for (i, hz) in CENTERS.into_iter().enumerate() {
            let mut p = Parameters::default();
            p.equalizer[i] = -4.;
            let eq = EqDesign::new(44100, &p).unwrap();
            assert!((eq.response(hz) + 4.).abs() < 0.002);
            assert_eq!(eq.build().len(), 1)
        }
        let p = Parameters {
            bass: 6.,
            ..Default::default()
        };
        let eq = EqDesign::new(48000, &p).unwrap();
        assert!((eq.response(10.) - 6.).abs() < 0.02);
        assert!(eq.response(2000.).abs() < 0.01)
    }
    #[test]
    fn ddc_rate_selection_signs_and_stability() {
        let mut p = Parameters {
            correction: Correction::Ddc {
                hz44100: vec![[0.5, 0., 0., 0.5, 0.]],
                hz48000: vec![[0.5, 0., 0., 0., 0.]],
            },
            ..Default::default()
        };
        let at44 = EqDesign::new(44100, &p).unwrap();
        assert!((gain(at44.response(0.)) - 1.).abs() < 1e-5);
        let at48 = EqDesign::new(48000, &p).unwrap();
        assert!((gain(at48.response(0.)) - 0.5).abs() < 1e-5);
        assert!(EqDesign::new(96000, &p).is_err());
        for row in [
            [0., 0., 0., 2., -0.8],
            [0., 0., 0., 0., 1.],
            [1.0, 0., 0., -1., 0.],
            [f64::NAN, 0., 0., 0., 0.],
        ] {
            p.correction = Correction::Ddc {
                hz44100: vec![row],
                hz48000: vec![],
            };
            assert!(EqDesign::new(44100, &p).is_err());
        }
    }
    #[test]
    fn correction_interpolation_and_rejected_stacks() {
        let mut p = Parameters {
            correction: Correction::Graphic {
                points: vec![[100., -6.], [10000., 0.]],
            },
            ..Default::default()
        };
        assert_eq!(p.correction.graphic_db(1.), -6.);
        assert!((p.correction.graphic_db(1000.) + 3.).abs() < 1e-6);
        assert_eq!(p.correction.graphic_db(15000.), 0.);
        p.bands = vec![Band::peak(1000., 18., 2.); 3];
        assert!(EqDesign::new(48000, &p).is_err());
        p.bands = vec![Band::peak(23000., 1., 1.)];
        assert!(EqDesign::new(44100, &p).is_err());
    }
}
