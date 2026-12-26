// SPDX-License-Identifier: AGPL-3.0-only
//! A route has a single control-thread owner. The UI must confirm a route
//! locally and immediately before open. Never expose this interface over a relay.
#![deny(unsafe_op_in_unsafe_fn, clippy::undocumented_unsafe_blocks)]
mod callback;
mod native;
use aurisail_dsp::{Impulse, Parameters, SendStatus, Update};
use callback::Prepared;
pub use callback::Reading;
pub use native::BACKEND;
use native::{Driver, PLATFORM, inventory};
use serde::Serialize;
use std::{
    ffi::{CString, c_void},
    ptr,
};

pub type Result<T> = std::result::Result<T, Fault>;
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Fault(pub &'static str);
impl Fault {
    fn check(code: i32) -> Result<()> {
        Err(Self(match code {
            0 => return Ok(()),
            1 => "This route needs a supported operating system and audio service.",
            2 => "The selected endpoints are unavailable or no longer isolated.",
            3 => "Audio access failed. Check permission for the selected source.",
            4 => "Select matching stereo endpoints and sample rates.",
            6 => "The audio callback stopped. Check processor settings.",
            7 => "An audio device or application changed. Select it again.",
            8 => "The audio service timed out. Check the route.",
            9 => "This endpoint is already in use.",
            10 => "Effects stopped under critical heat or memory pressure. Wait before restarting.",
            _ => "The audio service could not complete this operation.",
        }))
    }
}
const UNSUPPORTED: Fault = Fault("No audio adapter is available for this build.");
const STOPPED: Fault = Fault("The audio route is off.");
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Application,
    Cable,
    Output,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Endpoint {
    pub key: String,
    pub label: String,
    pub kind: Role,
    /// Native sample rate, or zero when an application follows the output clock.
    pub rate: u32,
}
pub fn endpoints() -> Result<Vec<Endpoint>> {
    inventory(PLATFORM.ok_or(UNSUPPORTED)?)
}

pub struct Selection<'a> {
    pub source: &'a Endpoint,
    pub output: &'a Endpoint,
    pub authorized: bool,
    pub isolated: bool,
    pub analysis: bool,
}
impl Selection<'_> {
    fn check(&self, available: &[Endpoint]) -> Result<()> {
        if !self.authorized {
            return Err(Fault(
                "Confirm permission to process this local application.",
            ));
        }
        if self.source.kind == Role::Cable && !self.isolated {
            return Err(Fault(
                "Confirm that only the authorized source uses this virtual endpoint.",
            ));
        }
        if self.output.kind != Role::Output
            || self.source.kind == Role::Output
            || self.source.key == self.output.key
            || !available.contains(self.source)
            || !available.contains(self.output)
        {
            return Err(Fault(
                "The selected source or output changed. Refresh the device list.",
            ));
        }
        if self.source.rate != 0 && self.source.rate != self.output.rate {
            return Fault::check(4);
        }
        Ok(())
    }
}
pub struct Route {
    handle: *mut c_void,
    state: Option<Prepared>,
    driver: Driver,
    rate: u32,
    stopping: bool,
}
impl Route {
    pub fn open(
        selection: Selection<'_>,
        settings: Parameters,
        filter: Option<&Impulse>,
    ) -> Result<Self> {
        Self::connect(PLATFORM.ok_or(UNSUPPORTED)?, selection, settings, filter)
    }

    fn connect(
        driver: Driver,
        selected: Selection<'_>,
        settings: Parameters,
        filter: Option<&Impulse>,
    ) -> Result<Self> {
        selected.check(&inventory(driver)?)?;
        let source = CString::new(selected.source.key.as_str())
            .map_err(|_| Fault("Invalid source identifier."))?;
        let output = CString::new(selected.output.key.as_str())
            .map_err(|_| Fault("Invalid output identifier."))?;
        let rate = selected.output.rate;
        let initial = Update::prepare(rate, settings, filter).map_err(Fault)?;
        let state = Prepared::new(initial, rate, selected.analysis).map_err(Fault)?;
        let owner = state.owner();
        let mut route = Self {
            handle: ptr::null_mut(),
            state: Some(state),
            driver,
            rate,
            stopping: false,
        };
        // SAFETY: strings live through start, and the callback owner stays allocated
        // until stop confirms quiescence. The native handle is owned only by route.
        let code = unsafe {
            (driver.start)(
                source.as_ptr(),
                output.as_ptr(),
                rate,
                owner,
                callback::process,
                &mut route.handle,
            )
        };
        Fault::check(code)?;
        if route.handle.is_null() {
            return Err(Fault("The audio service returned no active session."));
        }
        Ok(route)
    }

    pub fn rate(&self) -> u32 {
        self.rate
    }
    fn current(&mut self) -> Result<&mut Prepared> {
        if self.stopping {
            return Err(STOPPED);
        }
        self.state.as_mut().ok_or(STOPPED)
    }
    pub fn update(&mut self, settings: Parameters, filter: Option<&Impulse>) -> Result<SendStatus> {
        let update = Update::prepare(self.rate, settings, filter).map_err(Fault)?;
        match self.current()?.control.send(update) {
            SendStatus::Detached => Err(STOPPED),
            ready => Ok(ready),
        }
    }
    pub fn reset(&mut self) -> Result<()> {
        self.current()?.reset();
        Ok(())
    }
    pub fn analysis(&mut self, active: bool) -> Result<()> {
        self.current()?.analyze(active);
        Ok(())
    }
    pub fn poll(&mut self) -> Result<Option<Reading>> {
        if self.stopping || self.handle.is_null() {
            return Err(STOPPED);
        }
        // SAFETY: this method is the sole, synchronous owner of a running handle.
        let code = unsafe { (self.driver.status)(self.handle) };
        if code != 0 {
            self.stop()?;
            Fault::check(code)?;
        }
        Ok(self.current()?.latest())
    }
    pub fn stop(&mut self) -> Result<()> {
        self.stopping = true;
        if let Some(state) = self.state.as_ref() {
            state.disarm();
        }
        if !self.handle.is_null() {
            // SAFETY: the C side owns the opaque handle. It can only free it on success.
            let code = unsafe { (self.driver.stop)(self.handle) };
            Fault::check(code)?;
            self.handle = ptr::null_mut();
        }
        if let Some(state) = self.state.take() {
            // SAFETY: a null initial handle or successful synchronous stop excludes callbacks.
            unsafe {
                state.destroy();
            }
        }
        Ok(())
    }
}
impl Drop for Route {
    fn drop(&mut self) {
        // A persistent OS teardown failure intentionally preserves the disarmed
        // raw context rather than freeing memory still visible to a device.
        for _ in 0..3 {
            if self.stop().is_ok() {
                return;
            }
        }
    }
}
#[cfg(test)]
mod tests;
