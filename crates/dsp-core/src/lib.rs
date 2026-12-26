// SPDX-License-Identifier: AGPL-3.0-only
//! Aurisail shared processor. The signal path never owns a file or network handle.
#![forbid(unsafe_code)]
mod config;
mod dynamics;
mod patch;
mod rack;
mod realtime;
pub use rack::{Meter, Processor};
pub use realtime::{Control, Render, SendStatus, Update, stream};
mod pitch;
mod space;
pub use pitch::PitchShift;
mod convolution;
mod filter;
mod impulse;
pub use convolution::{Convolver, graphic_kernel};
pub use impulse::{Impulse, MAX_TAPS};

pub use aurisail_vocal_separation::{Mode as VoiceMode, Model as VoiceModel, Settings as Voice};
pub use config::*;
pub use filter::{Band, CENTERS, Correction, Curve, EqDesign, FilterBank};

pub type Frame = [f32; 2];
pub type AudioResult<T> = Result<T, &'static str>;

pub fn check_rate(rate: u32) -> AudioResult<()> {
    if (8000..=192000).contains(&rate) {
        Ok(())
    } else {
        Err("Use a sample rate between 8 and 192 kHz.")
    }
}
pub fn gain(db: f32) -> f32 {
    10.0_f32.powf(db * 0.05)
}
pub fn decibels(gain: f32) -> f32 {
    20.0 * gain.max(1.0e-9).log10()
}

fn range(v: f32, min: f32, max: f32) -> AudioResult<()> {
    (min..=max)
        .contains(&v)
        .then_some(())
        .ok_or("A signal parameter is non-finite or out of range.")
}
fn clean(v: f32) -> f32 {
    if !v.is_finite() || v.abs() < 1e-25 {
        0.0
    } else {
        v.clamp(-64., 64.)
    }
}
