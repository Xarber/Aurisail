// SPDX-License-Identifier: AGPL-3.0-only
use crate::{Action, Event, Now, Result, post};
use std::ffi::{CString, c_char};
unsafe extern "C" {
    fn aur_media(
        window: isize,
        epoch: u32,
        title: *const c_char,
        artist: *const c_char,
        album: *const c_char,
        duration: u32,
        position: u32,
        rate: f64,
        flags: u32,
    ) -> i32;
    fn aur_withdraw();
    fn aur_wake(enabled: i32) -> i32;
    #[cfg(target_os = "macos")]
    fn aur_pulse(strong: i32) -> i32;
    #[cfg(target_os = "macos")]
    fn aur_motion_start() -> i32;
    #[cfg(target_os = "macos")]
    fn aur_motion_next(triple: *mut f64) -> i32;
    #[cfg(target_os = "macos")]
    fn aur_motion_stop();
}
#[unsafe(no_mangle)]
pub extern "C" fn aur_transport(epoch: u32, kind: u32, value: u32) {
    let action = match kind {
        1 => Action::Play,
        2 => Action::Pause,
        3 => Action::Toggle,
        4 => Action::Previous,
        5 => Action::Next,
        6 => Action::Seek { position: value },
        _ => return,
    };
    post(Event { epoch, action });
}
#[derive(Default)]
pub(crate) struct Backend {
    live: bool,
}
impl Backend {
    pub fn publish(&mut self, s: &Now, window: isize) -> Result<()> {
        let label = |s: &str| CString::new(s).map_err(|_| "Invalid text.");
        let title = label(&s.title)?;
        let artist = label(s.artist.as_deref().unwrap_or(""))?;
        let album = label(s.album.as_deref().unwrap_or(""))?;
        let flags = (s.playing as u32)
            | ((s.toggle as u32) << 1)
            | ((s.previous as u32) << 2)
            | ((s.next as u32) << 3)
            | ((s.seek as u32) << 4);
        self.live = true;
        // SAFETY: strings are live and NUL terminated. The platform implementation
        // copies them before returning. Window identity never comes from IPC.
        if unsafe {
            aur_media(
                window,
                s.epoch,
                title.as_ptr(),
                artist.as_ptr(),
                album.as_ptr(),
                s.duration,
                s.position,
                s.rate,
                flags,
            )
        } != 0
        {
            return Err("System media controls are unavailable.");
        }
        Ok(())
    }
    pub fn withdraw(&mut self) {
        if self.live {
            // SAFETY: this main-thread owner only removes its own command targets.
            unsafe { aur_withdraw() };
            self.live = false;
        }
    }
    pub fn wake(&mut self, on: bool) -> Result<()> {
        // SAFETY: value-only API, platform code owns the scoped assertion.
        if unsafe { aur_wake(i32::from(on)) } == 0 {
            Ok(())
        } else {
            Err("Display wake request declined.")
        }
    }
}
pub fn feedback(strong: bool) -> Result<()> {
    #[cfg(target_os = "macos")]
    // SAFETY: this call uses the main-thread AppKit performer with no borrowed data.
    if unsafe { aur_pulse(i32::from(strong)) } == 0 {
        return Ok(());
    }
    #[cfg(not(target_os = "macos"))]
    let _ = strong;
    Err("No supported haptic device is available.")
}
pub fn start_sensor() -> Result<()> {
    #[cfg(target_os = "macos")]
    // SAFETY: Core Motion owns the manager. Only called following a visible user grant.
    if unsafe { aur_motion_start() } == 0 {
        return Ok(());
    }
    Err("Check headphone motion support, connection and permission.")
}
pub fn stop_sensor() {
    #[cfg(target_os = "macos")]
    // SAFETY: main-thread only, idempotent and manager-owned.
    unsafe {
        aur_motion_stop();
    }
}
pub fn sample() -> Result<Option<[f64; 3]>> {
    #[cfg(target_os = "macos")]
    {
        let mut triple = [0.; 3];
        // SAFETY: callee writes at most three doubles, with no pointer retention.
        match unsafe { aur_motion_next(triple.as_mut_ptr()) } {
            0 => return Ok(Some(triple)),
            1 => return Ok(None),
            _ => {}
        }
    }
    Err("Headphone motion was interrupted.")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_platform_calls_do_not_acquire_any_device_or_window() {
        // Link all native symbols. Missing authorization and null owners never activate hardware.
        let mut b = Backend::default();
        b.withdraw();
        assert!(b.wake(false).is_ok());
        stop_sensor();
        assert!(sample().is_err());
        #[cfg(target_os = "windows")]
        assert!(b.publish(&crate::fixture(), 0).is_err());
        aur_transport(0, 0, 0);
    }
}
