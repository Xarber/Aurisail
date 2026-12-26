// SPDX-License-Identifier: AGPL-3.0-only
//! Each worker owns a separate module instance. No imports, filesystem or host capabilities.
//! Exports expose only fixed scratch regions inside the instance. Callers must never retain
//! a JS typed array across preparation because WebAssembly memory may grow.
#![deny(unsafe_op_in_unsafe_fn)]
use aurisail_dsp::{
    AudioResult, Control, EqDesign, Frame, Impulse, Preset, Render, Update, stream,
};
use std::cell::RefCell;

const SETTINGS: usize = 131072;
const WAV: usize = 2097152;
const QUANTUM: usize = 2048;
const POINTS: usize = 257;
struct Bridge {
    preset: Box<[u8]>,
    wav: Box<[u8]>,
    audio: Box<[Frame]>,
    response: [f32; POINTS],
    meter: [f32; 8],
    impulse: Option<Impulse>,
    graph: Option<(Control, Render)>,
    message: &'static str,
}

impl Bridge {
    fn new() -> Self {
        Self {
            preset: vec![0; SETTINGS].into_boxed_slice(),
            wav: vec![0; WAV].into_boxed_slice(),
            audio: vec![[0.; 2]; QUANTUM].into_boxed_slice(),
            response: [0.; POINTS],
            meter: [0.; 8],
            impulse: None,
            graph: None,
            message: "",
        }
    }

    fn design(&mut self, rate: u32, length: usize) -> AudioResult<Preset> {
        let preset = Preset::read(self.preset.get(..length).ok_or("Preset too large.")?, rate)?;
        let design = EqDesign::new(rate, &preset.settings)?;
        let span = (rate as f32 * 0.49).min(20000.) / 20.;
        for (i, p) in self.response.iter_mut().enumerate() {
            *p = design.response(20. * span.powf(i as f32 / (POINTS - 1) as f32));
        }
        Ok(preset)
    }

    // -1 detaches a filter, 0 reuses the active filter. Only commit after validation.
    fn apply(&mut self, rate: u32, length: usize, impulse: i32) -> AudioResult<()> {
        if self.graph.as_ref().is_some_and(|(_, r)| r.rate() != rate) {
            return Err("Sample rate changed. Reopen the output.");
        }
        let preset = self.design(rate, length)?;
        let next = match impulse {
            -1 | 0 => None,
            1.. => {
                let bytes = self
                    .wav
                    .get_mut(..impulse as usize)
                    .ok_or("Impulse file too large.")?;
                let decoded = Impulse::decode(bytes, rate);
                bytes.fill(0);
                Some(decoded?)
            }
            _ => return Err("Invalid impulse length."),
        };
        let update = Update::prepare(
            rate,
            preset.settings,
            if impulse == 0 {
                self.impulse.as_ref()
            } else {
                next.as_ref()
            },
        )?;
        if impulse != 0 {
            self.impulse = next;
        }
        if let Some((control, _)) = self.graph.as_mut() {
            control.send(update);
        } else {
            self.graph = Some(stream(update));
        }
        Ok(())
    }

    fn process(&mut self, len: usize) -> AudioResult<()> {
        let (control, render) = self
            .graph
            .as_mut()
            .ok_or("Prepare the signal graph first.")?;
        let block = self
            .audio
            .get_mut(..len)
            .filter(|b| !b.is_empty())
            .ok_or("Invalid audio block.")?;
        let m = render.process(block);
        self.meter = [
            m.input_peak,
            m.output_peak,
            m.rms,
            m.compression_db,
            m.limiting_db,
            m.latency_frames as f32,
            m.invalid as f32,
            m.bypass as u8 as f32,
        ];
        control.flush();
        Ok(())
    }
}
thread_local! {static INSTANCE: RefCell<Bridge> = RefCell::new(Bridge::new());}
fn execute(job: impl FnOnce(&mut Bridge) -> AudioResult<()>) -> usize {
    INSTANCE.with_borrow_mut(|b| {
        b.message = job(b).err().unwrap_or("");
        b.message.len()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn settings_ptr() -> *mut u8 {
    INSTANCE.with_borrow_mut(|b| b.preset.as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn wav_ptr() -> *mut u8 {
    INSTANCE.with_borrow_mut(|b| b.wav.as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn frames_ptr() -> *mut Frame {
    INSTANCE.with_borrow_mut(|b| b.audio.as_mut_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn message_ptr() -> *const u8 {
    INSTANCE.with_borrow(|b| b.message.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn response_ptr() -> *const f32 {
    INSTANCE.with_borrow(|b| b.response.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn meter_ptr() -> *const f32 {
    INSTANCE.with_borrow(|b| b.meter.as_ptr())
}
#[unsafe(no_mangle)]
pub extern "C" fn design(rate: u32, len: usize) -> usize {
    execute(|b| b.design(rate, len).map(|_| ()))
}
#[unsafe(no_mangle)]
pub extern "C" fn configure(rate: u32, len: usize, wav: i32) -> usize {
    execute(|b| b.apply(rate, len, wav))
}
#[unsafe(no_mangle)]
pub extern "C" fn process(len: usize) -> usize {
    execute(|b| b.process(len))
}
#[unsafe(no_mangle)]
pub extern "C" fn reset() {
    INSTANCE.with_borrow_mut(|b| {
        if let Some((_, render)) = b.graph.as_mut() {
            render.reset();
        }
        b.audio.fill([0.; 2]);
        b.meter.fill(0.);
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_state_changes_and_reset() {
        let text = br#"{"schema":1,"name":"A","settings":{"enabled":true,"gain":-6}}"#;
        INSTANCE.with_borrow_mut(|b| b.preset[..text.len()].copy_from_slice(text));
        assert_ne!(process(128), 0);
        assert_ne!(configure(48000, SETTINGS + 1, 0), 0);
        assert_ne!(configure(48000, text.len(), WAV as i32 + 1), 0);
        assert_ne!(configure(48000, text.len(), -2), 0);
        assert_ne!(configure(48000, text.len(), 20), 0);
        assert_eq!(design(48000, text.len()), 0);
        assert_eq!(configure(48000, text.len(), -1), 0);
        assert_ne!(configure(44100, text.len(), 0), 0);
        assert_eq!(configure(48000, text.len(), 0), 0);
        INSTANCE.with_borrow_mut(|b| b.audio[0] = [0.5, -0.5]);
        assert_ne!(process(QUANTUM + 1), 0);
        assert_ne!(process(0), 0);
        assert_eq!(process(128), 0);
        INSTANCE.with_borrow(|b| assert!((b.audio[0][0] - 0.25059).abs() < 0.0001));
        reset();
        INSTANCE.with_borrow(|b| assert_eq!(b.audio[0], [0.; 2]));
    }
}
