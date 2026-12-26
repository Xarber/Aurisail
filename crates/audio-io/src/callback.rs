// SPDX-License-Identifier: AGPL-3.0-only
use aurisail_audio_analysis::{Analysis, Spectrum};
use aurisail_dsp::{AudioResult, Control, Frame, Meter, Render, Update, stream};
use rtrb::{Consumer, Producer, RingBuffer};
use serde::Serialize;
use std::{
    cell::UnsafeCell,
    ffi::c_void,
    panic::{self, AssertUnwindSafe},
    ptr::NonNull,
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
};

pub(crate) const MAX_FRAMES: u32 = 8192;

#[derive(Clone, Copy, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Reading {
    pub blocks: u64,
    pub processed: u64,
    pub invalid_frames: u64,
    pub gaps: u64,
    pub skipped_readings: u64,
    pub revision: u64,
    pub meter: Meter,
    pub spectrum: Option<Spectrum>,
    #[serde(skip)]
    epoch: u64,
    #[serde(skip)]
    analysis_epoch: u64,
}
#[derive(Default)]
struct Flags {
    disarmed: AtomicBool,
    reset: AtomicU64,
    // A changing epoch prevents queued pre-revocation spectra becoming visible after opt-in.
    analysis: AtomicU64,
}
struct Audio {
    render: Render,
    analysis: Analysis,
    send: Producer<Reading>,
    latest: Reading,
    last_reset: u64,
    last_analysis: u64,
    count: u64,
    power: f64,
}
struct Callback {
    flags: Arc<Flags>,
    busy: AtomicBool,
    inner: UnsafeCell<Audio>,
}
impl Audio {
    fn process(&mut self, data: &mut [Frame], flags: &Flags, gap: bool) {
        let reset = flags.reset.load(Ordering::Acquire);
        let epoch = flags.analysis.load(Ordering::Acquire);
        if reset != self.last_reset || gap {
            self.render.reset();
            self.last_reset = reset;
            if gap {
                self.latest.gaps += 1;
            }
            self.latest.meter = Meter::default();
            self.power = 0.;
            self.count = 0;
        }
        if gap || epoch != self.last_analysis || self.latest.epoch != reset {
            self.analysis.reset();
            self.last_analysis = epoch;
            self.latest.spectrum = None;
        }
        let m = self.render.process(data);
        if epoch & 1 == 1
            && let Some(spectrum) = self.analysis.feed(data)
        {
            self.latest.spectrum = Some(spectrum);
        }
        self.latest.epoch = reset;
        self.latest.analysis_epoch = epoch;
        self.latest.revision = self.render.revision();
        self.latest.blocks += 1;
        self.latest.invalid_frames += m.invalid;
        self.latest.processed += m.frames;
        self.count += m.frames;
        self.power += (m.rms as f64).powi(2) * m.frames as f64;
        let totals = &mut self.latest.meter;
        totals.invalid += m.invalid;
        totals.frames += m.frames;
        totals.latency_frames = m.latency_frames;
        totals.input_peak = totals.input_peak.max(m.input_peak);
        totals.output_peak = totals.output_peak.max(m.output_peak);
        totals.compression_db = totals.compression_db.max(m.compression_db);
        totals.limiting_db = totals.limiting_db.max(m.limiting_db);
        totals.bypass = m.bypass;
        if self.count >= self.render.rate() as u64 / 40 {
            totals.rms = (self.power / self.count as f64).sqrt() as f32;
            if self.send.push(self.latest).is_err() {
                self.latest.skipped_readings += 1;
            }
            self.power = 0.;
            self.count = 0;
            self.latest.meter = Meter::default();
        }
    }
}

// SAFETY: The adapter must keep owner alive until all its callbacks have returned.
// AUR_LIMIT and stereo alignment are rechecked before constructing a Rust slice.
// The adapter grants exclusive access to 2 * frames f32 values for this call.
pub(crate) unsafe extern "C" fn process(
    owner: *mut c_void,
    samples: *mut f32,
    frames: u32,
    flags: u32,
) -> i32 {
    if owner.is_null()
        || samples.is_null()
        || !samples.is_aligned()
        || !(1..=MAX_FRAMES).contains(&frames)
        || flags & !1 != 0
    {
        return 6;
    }
    // SAFETY: The allocation was created by Prepared::new and is pinned by its raw owner.
    let callback = unsafe { &*owner.cast::<Callback>() };
    if callback.flags.disarmed.load(Ordering::Acquire) || callback.busy.swap(true, Ordering::AcqRel)
    {
        return 6;
    }
    let result = panic::catch_unwind(AssertUnwindSafe(|| {
        // SAFETY: busy excludes overlapping callbacks. No controller touches inner.
        let state = unsafe { &mut *callback.inner.get() };
        // SAFETY: The host provides a mutable block with exactly this validated span.
        let block =
            unsafe { std::slice::from_raw_parts_mut(samples.cast::<Frame>(), frames as usize) };
        state.process(block, &callback.flags, flags & 1 != 0);
    }));
    if result.is_err() {
        callback.flags.disarmed.store(true, Ordering::Release);
    }
    callback.busy.store(false, Ordering::Release);
    if result.is_ok() { 0 } else { 6 }
}

pub(crate) struct Prepared {
    context: NonNull<Callback>,
    flags: Arc<Flags>,
    pub control: Control,
    readings: Consumer<Reading>,
}
impl Prepared {
    pub fn new(initial: Update, rate: u32, analyze: bool) -> AudioResult<Self> {
        let (control, render) = stream(initial);
        let (send, readings) = RingBuffer::<Reading>::new(80);
        let flags = Arc::new(Flags::default());
        let analysis = Analysis::new(rate)?;
        flags.analysis.store(analyze as u64, Ordering::Release);
        let context = NonNull::from(Box::leak(Box::new(Callback {
            flags: Arc::clone(&flags),
            busy: AtomicBool::new(false),
            inner: UnsafeCell::new(Audio {
                render,
                analysis,
                send,
                latest: Reading::default(),
                last_reset: 0,
                last_analysis: 0,
                count: 0,
                power: 0.,
            }),
        })));
        Ok(Self {
            context,
            control,
            flags,
            readings,
        })
    }
    pub fn owner(&self) -> *mut c_void {
        self.context.as_ptr().cast()
    }
    pub fn disarm(&self) {
        self.flags.disarmed.store(true, Ordering::Release);
    }
    pub fn reset(&self) {
        self.flags.reset.fetch_add(1, Ordering::AcqRel);
    }
    pub fn analyze(&mut self, enabled: bool) {
        if (self.flags.analysis.load(Ordering::Acquire) & 1 == 1) != enabled {
            // Invalidate queued analysis without changing playback histories.
            self.flags.analysis.fetch_add(1, Ordering::AcqRel);
        }
    }
    pub fn latest(&mut self) -> Option<Reading> {
        self.control.flush();
        let mut last = None;
        let epoch = self.flags.reset.load(Ordering::Acquire);
        let analysis = self.flags.analysis.load(Ordering::Acquire);
        while let Ok(mut r) = self.readings.pop() {
            if r.epoch == epoch {
                if analysis & 1 == 0 || analysis != r.analysis_epoch {
                    r.spectrum = None;
                }
                last = Some(r);
            }
        }
        last
    }
    /// SAFETY: Never call if a backend might make another callback.
    pub unsafe fn destroy(self) {
        // SAFETY: this is the only owning pointer, returned by Box::leak.
        unsafe { drop(Box::from_raw(self.context.as_ptr())) }
    }
}
