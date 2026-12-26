// SPDX-License-Identifier: AGPL-3.0-only
// Exactly one platform library implements the C ABI in include/aurisail.h.
use super::{Endpoint, Fault, Result, Role};
#[cfg(target_os = "linux")]
pub use aurisail_audio_linux::BACKEND;
#[cfg(target_os = "macos")]
pub use aurisail_audio_macos::BACKEND;
#[cfg(target_os = "windows")]
pub use aurisail_audio_windows::BACKEND;
use std::ffi::{CStr, c_char, c_void};
type Visit = unsafe extern "C" fn(*mut c_void, i32, *const c_char, *const c_char, u32);
type Process = unsafe extern "C" fn(*mut c_void, *mut f32, u32, u32) -> i32;

#[derive(Clone, Copy)]
pub(crate) struct Driver {
    pub list: unsafe extern "C" fn(*mut c_void, Visit) -> i32,
    pub start: unsafe extern "C" fn(
        *const c_char,
        *const c_char,
        u32,
        *mut c_void,
        Process,
        *mut *mut c_void,
    ) -> i32,
    pub status: unsafe extern "C" fn(*mut c_void) -> i32,
    pub stop: unsafe extern "C" fn(*mut c_void) -> i32,
}
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
unsafe extern "C" {
    fn aur_list(context: *mut c_void, visit: Visit) -> i32;
    fn aur_start(
        source: *const c_char,
        output: *const c_char,
        rate: u32,
        context: *mut c_void,
        process: Process,
        handle: *mut *mut c_void,
    ) -> i32;
    fn aur_status(handle: *mut c_void) -> i32;
    fn aur_stop(handle: *mut c_void) -> i32;
}
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
pub const PLATFORM: Option<Driver> = Some(Driver {
    list: aur_list,
    start: aur_start,
    status: aur_status,
    stop: aur_stop,
});
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
pub const BACKEND: &str = "Unavailable";
#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
pub const PLATFORM: Option<Driver> = None;

unsafe extern "C" fn visit(
    owner: *mut c_void,
    role: i32,
    key: *const c_char,
    label: *const c_char,
    rate: u32,
) {
    if owner.is_null() || key.is_null() || label.is_null() {
        return;
    }
    // SAFETY: the inventory borrows this exact vector exclusively for the synchronous list call.
    let items = unsafe { &mut *owner.cast::<Vec<Endpoint>>() };
    if items.len() >= 256 {
        return;
    }
    let kind = match role {
        1 => Role::Application,
        2 => Role::Cable,
        3 => Role::Output,
        _ => return,
    };
    // SAFETY: the adapter supplies NUL-terminated strings for this callback's lifetime.
    let Ok(key) = unsafe { CStr::from_ptr(key) }.to_str() else {
        return;
    };
    // SAFETY: the label satisfies the same visitor contract.
    let Ok(label) = unsafe { CStr::from_ptr(label) }.to_str() else {
        return;
    };
    if key.is_empty()
        || key.len() > 1024
        || key.chars().any(char::is_control)
        || label.trim().is_empty()
        || (rate == 0 && kind != Role::Application)
        || (rate != 0 && !(8000..=192000).contains(&rate))
        || items.iter().any(|e| e.key == key)
    {
        return;
    }
    let label: String = label
        .chars()
        .filter(|ch| {
            !ch.is_control() && !matches!(*ch,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
        })
        .take(180)
        .collect();
    if label.trim().is_empty() {
        return;
    }
    items.push(Endpoint {
        key: key.to_owned(),
        label,
        kind,
        rate,
    });
}
pub(crate) fn inventory(driver: Driver) -> Result<Vec<Endpoint>> {
    let mut list = Vec::<Endpoint>::new();
    // SAFETY: callbacks are synchronous and access the live list exclusively.
    let code = unsafe { (driver.list)((&mut list as *mut Vec<Endpoint>).cast(), visit) };
    Fault::check(code)?;
    Ok(list)
}
