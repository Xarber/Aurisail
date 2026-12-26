// SPDX-License-Identifier: AGPL-3.0-only
//! Isolated fake driver for the real ABI and render handshake.
use super::*;
use std::cell::Cell;
use std::ffi::c_char;
type Visit = unsafe extern "C" fn(*mut c_void, i32, *const c_char, *const c_char, u32);
type Process = unsafe extern "C" fn(*mut c_void, *mut f32, u32, u32) -> i32;
struct Device {
    owner: *mut c_void,
    callback: Process,
}
thread_local! {
    static ERROR:Cell<i32>=const{Cell::new(0)};
    static STOP:Cell<i32>=const{Cell::new(0)};
    static COUNT:Cell<usize>=const{Cell::new(0)};
    static FIRST:Cell<i32>=const{Cell::new(0)};
}
unsafe extern "C" fn list(owner: *mut c_void, visit: Visit) -> i32 {
    // SAFETY: the synthetic driver invokes a live synchronous visitor with static C strings.
    unsafe {
        visit(owner, 0, c"other".as_ptr(), c"Unknown".as_ptr(), 0);
        visit(owner, 1, c"input".as_ptr(), c"Local\nplayer".as_ptr(), 0);
        visit(owner, 2, c"cable".as_ptr(), c"Virtual".as_ptr(), 48000);
        visit(owner, 3, c"output".as_ptr(), c"Speakers".as_ptr(), 48000);
        visit(owner, 3, c"output".as_ptr(), c"Duplicate".as_ptr(), 48000);
        visit(owner, 3, c"invalid".as_ptr(), c"Empty".as_ptr(), 0);
        visit(owner, 3, c"out2".as_ptr(), c"Another".as_ptr(), 44100);
        visit(owner, 3, c"bad".as_ptr(), ptr::null(), 48000);
    }
    0
}
unsafe extern "C" fn start(
    _: *const c_char,
    _: *const c_char,
    _: u32,
    owner: *mut c_void,
    callback: Process,
    slot: *mut *mut c_void,
) -> i32 {
    let value = Box::into_raw(Box::new(Device { owner, callback }));
    // SAFETY: the slot belongs to Route::connect for the duration of this call.
    unsafe {
        *slot = value.cast();
    }
    FIRST.get()
}
unsafe extern "C" fn status(_: *mut c_void) -> i32 {
    ERROR.get()
}
unsafe extern "C" fn stop(handle: *mut c_void) -> i32 {
    COUNT.set(COUNT.get() + 1);
    if STOP.get() != 0 {
        return STOP.replace(0);
    }
    // SAFETY: this handle comes only from start and this driver quiesces synchronously.
    unsafe {
        drop(Box::from_raw(handle.cast::<Device>()));
    }
    0
}
const MOCK: Driver = Driver {
    list,
    start,
    status,
    stop,
};
fn choice(ports: &[Endpoint]) -> Selection<'_> {
    Selection {
        source: &ports[0],
        output: &ports[2],
        authorized: true,
        isolated: false,
        analysis: false,
    }
}
fn run(route: &mut Route, buf: &mut [[f32; 2]], flags: u32) -> i32 {
    assert!(!route.handle.is_null());
    // SAFETY: handle holds an allocated Device from MOCK. This is the only callback.
    unsafe {
        let d = &*route.handle.cast::<Device>();
        (d.callback)(d.owner, buf.as_mut_ptr().cast(), buf.len() as u32, flags)
    }
}

#[test]
fn rejects_stale_and_unconfirmed_sources_and_closes_partial_start() {
    let ports = inventory(MOCK).unwrap();
    assert_eq!(ports.len(), 4);
    assert_eq!(ports[0].label, "Localplayer");
    let start = |selected| Route::connect(MOCK, selected, Parameters::default(), None);
    let mut selected = choice(&ports);
    selected.authorized = false;
    assert!(start(selected).is_err());
    let mut selected = choice(&ports);
    selected.source = &ports[1];
    assert!(start(selected).is_err());
    let mut selected = choice(&ports);
    selected.source = &ports[1];
    selected.isolated = true;
    selected.output = &ports[3];
    assert!(start(selected).is_err());
    let mut selected = choice(&ports);
    let mut stale = ports[0].clone();
    stale.key = "wrong".into();
    selected.source = &stale;
    assert!(start(selected).is_err());
    COUNT.set(0);
    FIRST.set(3);
    assert!(start(choice(&ports)).is_err());
    assert_eq!(COUNT.get(), 1);
    FIRST.set(0);
    for code in 1..11 {
        assert!(Fault::check(code).is_err());
    }
}

#[test]
fn guarded_render_handoff_analysis_revoke_and_deferred_cleanup() {
    let ports = inventory(MOCK).unwrap();
    let mut route = Route::connect(MOCK, choice(&ports), Parameters::default(), None).unwrap();
    assert_eq!(route.rate(), 48000);
    let mut buf = vec![[0.25, -0.25]; 2400];
    assert_eq!(run(&mut route, &mut [], 0), 6);
    assert_eq!(run(&mut route, &mut vec![[0.; 2]; 8193], 0), 6);
    assert_eq!(run(&mut route, &mut buf, 0), 0);
    let direct = route.poll().unwrap().unwrap();
    assert!(direct.meter.bypass && direct.spectrum.is_none());
    assert_eq!(direct.processed, 2400);
    assert_eq!(buf[0], [0.25, -0.25]);
    let params = Parameters {
        enabled: true,
        gain: -6.,
        ..Parameters::default()
    };
    route.update(params.clone(), None).unwrap();
    route.analysis(true).unwrap();
    assert_eq!(run(&mut route, &mut buf, 1), 0);
    let next = route.poll().unwrap().unwrap();
    assert_eq!(next.revision, 1);
    assert_eq!(next.gaps, 1);
    assert!(next.spectrum.is_some() && !next.meter.bypass);
    assert!((buf[0][0] - 0.1252968).abs() < 0.00001);
    run(&mut route, &mut buf, 0);
    route.analysis(false).unwrap();
    route.analysis(true).unwrap();
    assert!(route.poll().unwrap().unwrap().spectrum.is_none());
    route.analysis(false).unwrap();
    run(&mut route, &mut buf, 0);
    route.reset().unwrap();
    assert!(route.poll().unwrap().is_none());
    assert!(
        route
            .update(
                Parameters {
                    pitch: 13.,
                    ..params
                },
                None
            )
            .is_err()
    );
    COUNT.set(0);
    STOP.set(5);
    assert!(route.stop().is_err());
    assert_eq!(run(&mut route, &mut buf, 0), 6);
    assert!(route.poll().is_err());
    route.stop().unwrap();
    route.stop().unwrap();
    assert!(route.analysis(true).is_err());
    assert_eq!(COUNT.get(), 2);
}
#[test]
fn slow_control_poll_drops_readings_without_blocking_and_device_loss_ends_route() {
    let ports = inventory(MOCK).unwrap();
    let mut route = Route::connect(MOCK, choice(&ports), Parameters::default(), None).unwrap();
    let mut buf = vec![[0.01, -0.01]; 1200];
    for _ in 0..100 {
        assert_eq!(run(&mut route, &mut buf, 0), 0);
    }
    let first = route.poll().unwrap().unwrap();
    assert_eq!(first.blocks, 80);
    run(&mut route, &mut buf, 0);
    assert_eq!(route.poll().unwrap().unwrap().skipped_readings, 20);
    ERROR.set(7);
    assert!(route.poll().is_err());
    ERROR.set(0);
    assert_eq!(route.poll().unwrap_err(), STOPPED);
}

#[test]
#[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
fn link_platform_abi_without_device_access() {
    let driver = std::hint::black_box(PLATFORM);
    if let Some(api) = driver {
        std::hint::black_box((api.start, api.stop, api.list, api.status));
        assert_ne!(BACKEND, "Unavailable");
    } else {
        assert_eq!(BACKEND, "Unavailable");
    }
}
