// SPDX-License-Identifier: AGPL-3.0-only
use crate::{AudioResult, Band, Correction, check_rate, range};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase", default)]
pub struct Compressor {
    pub enabled: bool,
    pub threshold: f32,
    pub ratio: f32,
    pub attack: f32,
    pub release: f32,
    pub knee: f32,
    pub makeup: f32,
}
impl Default for Compressor {
    fn default() -> Self {
        Self {
            enabled: false,
            threshold: -18.,
            ratio: 3.,
            attack: 8.,
            release: 130.,
            knee: 5.,
            makeup: 0.,
        }
    }
}
impl Compressor {
    fn validate(&self) -> AudioResult<()> {
        range(self.threshold, -60., 0.)?;
        range(self.ratio, 1., 30.)?;
        range(self.attack, 0.1, 200.)?;
        range(self.release, 10., 2000.)?;
        range(self.knee, 0., 24.)?;
        range(self.makeup, -12., 12.)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(default, deny_unknown_fields, rename_all = "camelCase")]
pub struct Multiband {
    pub enabled: bool,
    pub low: f32,
    pub high: f32,
    pub thresholds: [f32; 3],
    pub ratios: [f32; 3],
    pub expansion: f32,
    pub trim: [f32; 3],
}
impl Default for Multiband {
    fn default() -> Self {
        Self {
            enabled: false,
            low: 190.,
            high: 2600.,
            thresholds: [-20., -21., -18.],
            ratios: [2., 1.7, 2.4],
            expansion: 1.,
            trim: [0.; 3],
        }
    }
}
impl Multiband {
    fn validate(&self) -> AudioResult<()> {
        range(self.low, 50., 500.)?;
        range(self.high, 700., 8000.)?;
        for threshold in self.thresholds {
            range(threshold, -60., 0.)?
        }
        for ratio in self.ratios {
            range(ratio, 1., 12.)?
        }
        for db in self.trim {
            range(db, -12., 12.)?
        }
        range(self.expansion, 1., 3.)
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Room {
    #[default]
    Booth,
    Studio,
    Hall,
    Chamber,
}
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Step {
    Trim { db: f32 },
    Tilt { hz: f32, db: f32 },
    Echo { ms: f32, mix: f32, feedback: f32 },
    Drive { amount: f32 },
    Matrix { mid: f32, side: f32 },
}
impl Step {
    fn validate(&self) -> AudioResult<()> {
        match *self {
            Self::Trim { db } => range(db, -18., 6.),
            Self::Tilt { hz, db } => {
                range(hz, 40., 8000.)?;
                range(db, -9., 9.)
            }
            Self::Echo { ms, mix, feedback } => {
                range(ms, 0.5, 400.)?;
                range(mix, 0., 1.)?;
                range(feedback, -0.75, 0.75)
            }
            Self::Drive { amount } => range(amount, 0., 1.),
            Self::Matrix { mid, side } => {
                range(mid, -1.5, 1.5)?;
                range(side, -1.5, 1.5)
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase", default)]
pub struct Parameters {
    pub enabled: bool,
    pub pre_gain: f32,
    pub gain: f32,
    pub limiter: bool,
    pub ceiling: f32,
    pub compressor: Compressor,
    pub multiband: Multiband,
    pub bass: f32,
    pub equalizer: [f32; 15],
    pub bands: Vec<Band>,
    pub correction: Correction,
    pub convolution: f32,
    pub reverb: f32,
    pub room: Room,
    pub width: f32,
    pub crossfeed: f32,
    pub drive: f32,
    pub balance: f32,
    pub space: f32,
    pub azimuth: f32,
    pub pitch: f32,
    pub voice: crate::Voice,
    pub patch: Vec<Step>,
}
impl Default for Parameters {
    fn default() -> Self {
        Self {
            enabled: false,
            pre_gain: 0.,
            gain: 0.,
            limiter: true,
            ceiling: -1.,
            compressor: Compressor::default(),
            multiband: Multiband::default(),
            bass: 0.,
            equalizer: [0.; 15],
            bands: Vec::new(),
            correction: Correction::default(),
            convolution: 0.,
            reverb: 0.,
            room: Room::Studio,
            width: 1.,
            crossfeed: 0.,
            drive: 0.,
            balance: 0.,
            space: 0.,
            azimuth: 0.,
            pitch: 0.,
            voice: Default::default(),
            patch: Vec::new(),
        }
    }
}
impl Parameters {
    pub fn validate(&self, rate: u32) -> AudioResult<()> {
        check_rate(rate)?;
        range(self.pre_gain, -36., 12.)?;
        range(self.gain, -36., 12.)?;
        range(self.ceiling, -18., 0.)?;
        self.compressor.validate()?;
        self.multiband.validate()?;
        range(self.bass, -9., 12.)?;
        for db in self.equalizer {
            range(db, -15., 15.)?
        }
        if self.bands.len() > 24 || self.patch.len() > 12 {
            return Err("Too many filters or effect instructions.");
        }
        for band in &self.bands {
            band.validate()?
        }
        self.correction.validate(rate)?;
        for v in [
            self.convolution,
            self.reverb,
            self.space,
            self.drive,
            self.crossfeed,
        ] {
            range(v, 0., 1.)?
        }
        range(self.width, 0., 2.)?;
        range(self.balance, -1., 1.)?;
        range(self.azimuth, -90., 90.)?;
        range(self.pitch, -12., 12.)?;
        self.voice.validate()?;
        for op in &self.patch {
            op.validate()?
        }
        Ok(())
    }
}
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Preset {
    pub schema: u8,
    pub name: String,
    pub settings: Parameters,
}
impl Preset {
    pub fn validate(&self, rate: u32) -> AudioResult<()> {
        if self.schema != 1
            || self.name.trim().is_empty()
            || self.name.chars().count() > 64
            || self.name.contains(char::is_control)
        {
            return Err("Choose a version 1 named audio preset.");
        }
        self.settings.validate(rate)
    }
    pub fn read(bytes: &[u8], rate: u32) -> AudioResult<Self> {
        if bytes.len() > 131072 {
            return Err("Audio presets are limited to 128 KiB.");
        }
        let value: Self = serde_json::from_slice(bytes).map_err(|_| "Invalid preset structure.")?;
        value.validate(rate)?;
        Ok(value)
    }
    pub fn export(&self, rate: u32) -> AudioResult<Vec<u8>> {
        self.validate(rate)?;
        serde_json::to_vec(self).map_err(|_| "Could not export this preset.")
    }
}
