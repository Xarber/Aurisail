// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    AudioResult, Convolver, EqDesign, FilterBank, Frame, Impulse, Parameters, PitchShift, clean,
    dynamics::{Ceiling, Slope, Split, mix, peak, scale},
    gain, graphic_kernel,
    patch::Node,
    space::{RoomEffect, Spatial, Tube, width},
};
use aurisail_vocal_separation::{Mode, Separator};
use serde::Serialize;
use std::mem::swap;

#[derive(Default, Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Meter {
    pub frames: u64,
    pub invalid: u64,
    pub input_peak: f32,
    pub output_peak: f32,
    pub rms: f32,
    pub compression_db: f32,
    pub limiting_db: f32,
    pub latency_frames: u32,
    pub bypass: bool,
}
fn balance(p: &Parameters) -> Frame {
    let post = gain(p.gain);
    [
        post * (1. - p.balance.max(0.)),
        post * (1. + p.balance.min(0.)),
    ]
}
struct Targets {
    pre: f32,
    post: Frame,
    width: f32,
    room: f32,
    convolution: f32,
}
impl Targets {
    fn new(p: &Parameters) -> Self {
        Self {
            pre: gain(p.pre_gain),
            post: balance(p),
            width: p.width,
            room: p.reverb,
            convolution: p.convolution,
        }
    }
    fn toward(&mut self, goal: &Self, amount: f32) {
        self.pre += (goal.pre - self.pre) * amount;
        self.post = mix(self.post, goal.post, amount);
        self.width += (goal.width - self.width) * amount;
        self.room += (goal.room - self.room) * amount;
        self.convolution += (goal.convolution - self.convolution) * amount;
    }
}

pub struct Processor {
    rate: u32,
    parameters: Parameters,
    targets: Targets,
    knob: Targets,
    left: u32,
    compressor: Option<Slope>,
    split: Option<Split>,
    filters: FilterBank,
    parallel: Option<FilterBank>,
    fir: Option<Convolver>,
    impulse: Option<Convolver>,
    pitch: Option<PitchShift>,
    voice: Option<Separator>,
    effects: Vec<Node>,
    tube: Option<Tube>,
    spatial: Option<Spatial>,
    room: Option<RoomEffect>,
    ceiling: Option<Ceiling>,
    transition: u32,
}
impl Processor {
    pub fn prepare(rate: u32, p: Parameters, ir: Option<&Impulse>) -> AudioResult<Self> {
        let design = EqDesign::new(rate, &p)?;
        let impulse = if p.enabled && p.convolution > 0. {
            let filter = ir.ok_or("Choose a local impulse before enabling convolution.")?;
            if rate != filter.rate() {
                return Err("Prepare the impulse at the output rate.");
            }
            Some(Convolver::new(filter))
        } else {
            None
        };
        let graphic = if p.enabled {
            graphic_kernel(rate, &p.correction)?
        } else {
            None
        };
        Ok(Self {
            rate,
            targets: Targets::new(&p),
            knob: Targets::new(&p),
            left: 0,
            filters: FilterBank::new(&design),
            parallel: None,
            compressor: p
                .compressor
                .enabled
                .then(|| Slope::new(rate, p.compressor, 1.)),
            split: p.multiband.enabled.then(|| Split::new(rate, p.multiband)),
            fir: graphic.as_ref().map(Convolver::new),
            impulse,
            voice: if p.enabled && p.voice.mode != Mode::Off {
                Some(Separator::prepare(rate, p.voice)?)
            } else {
                None
            },
            pitch: if p.enabled && p.pitch != 0. {
                Some(PitchShift::new(rate, p.pitch)?)
            } else {
                None
            },
            effects: p.patch.iter().map(|&op| Node::compile(rate, op)).collect(),
            spatial: (p.crossfeed != 0. || p.space != 0.)
                .then(|| Spatial::new(rate, p.crossfeed, p.space, p.azimuth)),
            tube: (p.drive > 0.).then(|| Tube::new(rate, p.drive)),
            room: (p.reverb > 0.).then(|| RoomEffect::new(rate, p.room)),
            ceiling: p.limiter.then(|| Ceiling::new(rate, p.ceiling)),
            parameters: p,
            transition: (rate / 160).max(16),
        })
    }
    pub fn parameters(&self) -> &Parameters {
        &self.parameters
    }
    pub fn rate(&self) -> u32 {
        self.rate
    }
    pub fn latency(&self) -> usize {
        self.pitch.as_ref().map_or(0, PitchShift::latency)
            + self.voice.as_ref().map_or(0, Separator::latency)
    }
    pub fn reset(&mut self) {
        self.filters.reset();
        if let Some(c) = &mut self.voice {
            c.reset()
        }
        if let Some(c) = &mut self.fir {
            c.reset()
        }
        if let Some(c) = &mut self.impulse {
            c.reset()
        }
        if let Some(c) = &mut self.pitch {
            c.reset()
        }
        if let Some(c) = &mut self.compressor {
            c.reset()
        }
        if let Some(c) = &mut self.split {
            c.reset()
        }
        if let Some(c) = &mut self.tube {
            c.reset()
        }
        if let Some(c) = &mut self.room {
            c.reset()
        }
        if let Some(c) = &mut self.spatial {
            c.reset()
        }
        if let Some(c) = &mut self.ceiling {
            c.reset()
        }
        for op in &mut self.effects {
            op.reset()
        }
        self.knob = Targets::new(&self.parameters);
        self.left = 0;
    }

    /// Called once on a freshly prepared replacement. Exchange existing
    /// allocations with the old rack. Both are reclaimed on the control side.
    pub(crate) fn inherit(&mut self, old: &mut Self) {
        if self.rate != old.rate || !self.parameters.enabled || !old.parameters.enabled {
            return;
        }
        let p = &self.parameters;
        let prev = &old.parameters;
        // A new delay changes the phase of every downstream effect. Start
        // those from silence when switching model, enabling or disabling.
        if self.voice.is_some() != old.voice.is_some()
            || (self.voice.is_some() && p.voice.model != prev.voice.model)
        {
            return;
        }
        if let Some(v) = &mut old.voice {
            if v.set(p.voice).is_err() {
                return;
            }
            swap(&mut self.voice, &mut old.voice);
        }
        if let (Some(a), Some(b)) = (&mut self.ceiling, &old.ceiling) {
            a.transfer(b)
        }
        if let (Some(a), Some(b)) = (&mut self.compressor, &old.compressor) {
            a.transfer(b)
        }
        if let (Some(a), Some(b)) = (&mut self.split, &old.split) {
            a.transfer(b)
        }
        if p.room == prev.room && self.room.is_some() && old.room.is_some() {
            swap(&mut self.room, &mut old.room)
        }
        if p.crossfeed == prev.crossfeed && p.azimuth == prev.azimuth && p.space == prev.space {
            swap(&mut self.spatial, &mut old.spatial)
        }
        if p.pitch == prev.pitch {
            swap(&mut self.pitch, &mut old.pitch)
        }
        if p.drive == prev.drive {
            swap(&mut self.tube, &mut old.tube)
        }
        if p.patch == prev.patch {
            swap(&mut self.effects, &mut old.effects)
        }
        if p.correction == prev.correction {
            swap(&mut self.fir, &mut old.fir)
        }
        if p.correction == prev.correction
            && p.bass == prev.bass
            && p.equalizer == prev.equalizer
            && p.bands == prev.bands
        {
            swap(&mut self.filters, &mut old.filters)
        } else {
            // Retain the previous bank to feather the response over the next 6.25 ms.
            let mut spare = FilterBank::empty();
            swap(&mut spare, &mut old.filters);
            self.parallel = Some(spare)
        }
        if let (Some(a), Some(b)) = (&self.impulse, &old.impulse)
            && a.impulse().same_filter(b.impulse())
        {
            swap(&mut self.impulse, &mut old.impulse)
        }
        swap(&mut self.knob, &mut old.knob);
        self.left = self.transition;
    }
    fn process_frame(&mut self, mut x: Frame) -> Frame {
        if self.left != 0 {
            self.knob.toward(&self.targets, 1. / self.left as f32);
            self.left -= 1;
        }
        let knobs = &self.knob;
        if let Some(voice) = &mut self.voice {
            x = voice.tick(x)
        }
        x = scale(x, knobs.pre);
        if let Some(pitch) = &mut self.pitch {
            x = pitch.tick(x)
        }
        let mut y = self.filters.tick(x);
        if self.left != 0
            && let Some(old) = &mut self.parallel
        {
            y = mix(y, old.tick(x), self.left as f32 / self.transition as f32);
        }
        if let Some(fir) = &mut self.fir {
            y = fir.tick(y)
        }
        if let Some(processor) = &mut self.split {
            y = processor.tick(y)
        }
        if let Some(c) = &mut self.compressor {
            y = c.tick(y)
        }
        for node in &mut self.effects {
            y = node.tick(y)
        }
        if let Some(fx) = &mut self.tube {
            y = fx.tick(y)
        }
        y = width(y, 1., knobs.width);
        if let Some(conv) = &mut self.impulse {
            y = mix(y, conv.tick(y), knobs.convolution)
        }
        if let Some(room) = &mut self.room {
            y = mix(y, room.tick(y), knobs.room)
        }
        if let Some(spatial) = &mut self.spatial {
            y = spatial.tick(y)
        }
        y = [clean(y[0] * knobs.post[0]), clean(y[1] * knobs.post[1])];
        if let Some(limiter) = &mut self.ceiling {
            y = limiter.tick(y)
        }
        y
    }
    pub fn process(&mut self, buffer: &mut [Frame]) -> Meter {
        let mut m = Meter {
            frames: buffer.len() as u64,
            latency_frames: self.latency() as u32,
            bypass: !self.parameters.enabled,
            ..Default::default()
        };
        let mut power = 0_f64;
        for x in buffer.iter_mut() {
            if !x[0].is_finite() || !x[1].is_finite() {
                m.invalid += 1;
                *x = x.map(|v| if v.is_finite() { v } else { 0. });
            }
            m.input_peak = m.input_peak.max(peak(*x));
            // Finite bypass samples go through bit-for-bit, including signed zero.
            if !m.bypass {
                *x = self.process_frame(x.map(clean));
            }
            m.output_peak = m.output_peak.max(peak(*x));
            power += (x[0] as f64).powi(2) + (x[1] as f64).powi(2);
        }
        if m.frames > 0 {
            m.rms = (power / (m.frames as f64 * 2.)).sqrt() as f32;
        }
        if !m.bypass {
            m.compression_db = self.compressor.as_ref().map_or(0., Slope::reduction);
            m.limiting_db = self.ceiling.as_ref().map_or(0., Ceiling::reduction);
        }
        m
    }
}
