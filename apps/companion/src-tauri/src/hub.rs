// SPDX-License-Identifier: AGPL-3.0-only
//! Only main-thread callbacks touch OS interfaces. Consumers hold snapshots,
//! never user file paths or direct references to a media session.
use crate::{
    boundary,
    controls::{self, Tray},
    panel::{self, DisplayText, Mode, Snapshot},
};
use aurisail_system_integration::{Action, Clock, EXPIRED, Event, Gesture, Now, Result, System};
use serde::{Deserialize, Serialize};
use std::{
    sync::{Mutex, MutexGuard, mpsc},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, tag = "op", rename_all = "camelCase")]
pub enum Change {
    Pulse {
        now: Now,
        text: DisplayText,
        media: bool,
        awake: bool,
    },
    Artwork {
        epoch: u32,
        data: Option<String>,
    },
    Feedback {
        strong: bool,
    },
    Motion {
        sensitivity: Option<f64>,
    },
    Keys {
        on: bool,
    },
    Automation {
        on: bool,
    },
    Stop {},
    Displays,
    Panel {
        mode: Mode,
        display: Option<String>,
    },
    Status,
}
#[derive(Serialize)]
#[serde(tag = "type", content = "value", rename_all = "camelCase")]
pub enum Response {
    Done,
    Displays(Vec<panel::Display>),
    Status {
        platform: &'static str,
        tray: bool,
        keys: bool,
        motion: bool,
        automation: bool,
        panel: bool,
    },
}
const UNAVAILABLE: &str = "The desktop service is unavailable.";
#[derive(Default)]
struct Hub {
    system: System,
    clock: Option<Clock>,
    text: Option<DisplayText>,
    image_id: u32,
    image: Option<String>,
    mode: Mode,
    sensor: Option<f64>,
    last_gesture: Option<Gesture>,
    keys: bool,
    #[cfg(target_os = "macos")]
    automation: Option<aurisail_system_integration::shortcuts::Listener>,
}
impl Hub {
    fn current(&self) -> Option<&Now> {
        self.clock.as_ref()?.current(Instant::now())
    }
    fn image(&mut self, data: Option<String>) {
        self.image = data;
        self.image_id = self.image_id.wrapping_add(1).max(1)
    }
    fn stop_sensor(&mut self) {
        self.sensor = None;
        self.last_gesture = None;
        self.system.stop_sensor();
    }
    fn shutdown(&mut self) -> bool {
        self.stop_sensor();
        self.system.shutdown();
        self.clock = None;
        self.text = None;
        self.image(None);
        #[cfg(target_os = "macos")]
        {
            self.automation = None;
        }
        std::mem::take(&mut self.keys)
    }
    fn automation(&self) -> bool {
        #[cfg(target_os = "macos")]
        return self.automation.is_some();
        #[cfg(not(target_os = "macos"))]
        false
    }
    fn automate(&mut self, on: bool) -> Result<()> {
        #[cfg(target_os = "macos")]
        {
            if self.automation() != on {
                self.automation = if on {
                    Some(aurisail_system_integration::shortcuts::Listener::enable()?)
                } else {
                    None
                };
            }
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        if on {
            Err("Shortcuts require macOS.")
        } else {
            Ok(())
        }
    }
}
#[derive(Default)]
pub struct Bridge(Mutex<Hub>);
impl Bridge {
    fn state(&self) -> Result<MutexGuard<'_, Hub>> {
        self.0.lock().map_err(|_| UNAVAILABLE)
    }
    pub fn snapshot(&self, known: u32) -> Result<Snapshot> {
        let h = self.state()?;
        let now = Instant::now();
        let card = h.clock.as_ref().and_then(|c| {
            c.current(now).map(|s| Now {
                position: c.position(now),
                ..s.clone()
            })
        });
        let present = card.is_some();
        Ok(Snapshot {
            mode: h.mode,
            now: card,
            text: if present { h.text.clone() } else { None },
            image_id: if present { h.image_id } else { 0 },
            image: if present && known != h.image_id {
                h.image.clone()
            } else {
                None
            },
        })
    }
    pub fn mode(&self, mode: Mode) -> Result<()> {
        self.state()?.mode = mode;
        Ok(())
    }
    pub fn shortcut(&self, app: &AppHandle, action: Action) -> Result<()> {
        if !self.state()?.keys {
            return Err(EXPIRED);
        }
        self.send(app, None, action)
    }
    pub fn send(&self, app: &AppHandle, epoch: Option<u32>, action: Action) -> Result<()> {
        let event = {
            let hub = self.state()?;
            let s = hub.current().ok_or(EXPIRED)?;
            if epoch.is_some_and(|e| e != s.epoch) {
                return Err(EXPIRED);
            }
            s.event(action).ok_or("That action is unavailable.")?
        };
        deliver(app, event)
    }
}
fn deliver(app: &AppHandle, event: Event) -> Result<()> {
    if event.action == Action::Show {
        controls::reveal(app);
        return Ok(());
    }
    app.emit_to("main", "desktop-transport", event)
        .map_err(|_| UNAVAILABLE)
}
fn stop(app: &AppHandle, bridge: &Bridge) -> Result<()> {
    let keys = bridge.state()?.shutdown();
    if let Some(tray) = app.try_state::<Tray>() {
        tray.update(None);
    }
    if keys {
        controls::bind(app, false)?
    }
    Ok(())
}
pub fn release(app: &AppHandle) {
    if let Some(bridge) = app.try_state::<Bridge>() {
        let _ = stop(app, &bridge);
    }
    if let Some(desk) = app.try_state::<aurisail_daemon::Desk>() {
        let _ = desk.release();
    }
}
pub fn suspend_sensor(app: &AppHandle) {
    if let Some(bridge) = app.try_state::<Bridge>()
        && let Ok(mut hub) = bridge.0.try_lock()
    {
        hub.stop_sensor();
    }
}
fn apply(view: &WebviewWindow, request: Change) -> Result<Response> {
    let app = view.app_handle();
    let bridge = app.state::<Bridge>();
    match request {
        Change::Pulse {
            now,
            text,
            media,
            awake,
        } => {
            if !text.valid() {
                return Err("Invalid panel text or colors.");
            }
            let clock = Clock::new(now.clone(), Instant::now())?;
            #[cfg(target_os = "windows")]
            let window = view.hwnd().map_err(|_| UNAVAILABLE)?.0 as isize;
            #[cfg(not(target_os = "windows"))]
            let window = 0;
            let visible = view.is_visible().unwrap_or(false)
                || app
                    .get_webview_window("panel")
                    .is_some_and(|w| w.is_visible().unwrap_or(false));
            let (changed, publication, inhibit) = {
                let mut h = bridge.state()?;
                let prior = h.current();
                let changed = prior.is_none_or(|s| {
                    (s.toggle, s.previous, s.next, s.playing)
                        != (now.toggle, now.previous, now.next, now.playing)
                });
                if prior.is_none_or(|s| s.epoch != now.epoch) {
                    h.image(None);
                    if h.automation() {
                        h.automate(false)?;
                        h.automate(true)?;
                    }
                }
                h.clock = Some(clock);
                h.text = Some(text);
                let publication = h.system.publish(media.then(|| now.clone()), window);
                let inhibit = h.system.wake(awake && now.playing && visible);
                (changed, publication, inhibit)
            };
            if changed && let Some(tray) = app.try_state::<Tray>() {
                tray.update(Some(&now));
            }
            publication?;
            inhibit?;
        }
        Change::Status => {
            let tray = app.try_state::<Tray>().is_some();
            let panel = app.get_webview_window("panel").is_some();
            let h = bridge.state()?;
            return Ok(Response::Status {
                platform: std::env::consts::OS,
                tray,
                panel,
                keys: h.keys,
                motion: h.sensor.is_some(),
                automation: h.automation(),
            });
        }
        Change::Artwork { epoch, data } => {
            let mut h = bridge.state()?;
            if !h.current().is_some_and(|s| s.epoch == epoch) {
                return Err(EXPIRED);
            }
            if data.as_deref().is_some_and(|s| !panel::photo(s)) {
                return Err("Expected a small PNG.");
            }
            h.image(data);
        }
        Change::Stop {} => stop(app, &bridge)?,
        Change::Keys { on } => {
            if on {
                boundary::foreground(view)?;
                bridge.state()?.current().ok_or(EXPIRED)?;
            }
            if bridge.state()?.keys != on {
                bridge.state()?.keys = false;
                controls::bind(app, on)?;
                bridge.state()?.keys = on;
            }
        }
        Change::Automation { on } => {
            if on {
                boundary::foreground(view)?;
                bridge.state()?.current().ok_or(EXPIRED)?;
            }
            bridge.state()?.automate(on)?;
        }
        Change::Motion { sensitivity } => {
            if let Some(scale) = sensitivity {
                boundary::foreground(view)?;
                if !(0.6..=1.6).contains(&scale) {
                    return Err("Invalid motion sensitivity.");
                }
                let mut h = bridge.state()?;
                h.current().ok_or(EXPIRED)?;
                h.stop_sensor();
                h.system.start_sensor()?;
                h.sensor = Some(scale);
            } else {
                bridge.state()?.stop_sensor();
            }
        }
        Change::Feedback { strong } => {
            boundary::foreground(view)?;
            let mut h = bridge.state()?;
            h.current().ok_or(EXPIRED)?;
            h.system.feedback(strong)?;
        }
        _ => return Err(UNAVAILABLE),
    }
    Ok(Response::Done)
}
pub async fn change(view: WebviewWindow, request: Change) -> Result<Response> {
    let (tx, rx) = mpsc::sync_channel(1);
    let at = Instant::now();
    let app = view.app_handle().clone();
    app.run_on_main_thread(move || {
        if at.elapsed() < Duration::from_secs(2) {
            let result = boundary::guard(&view, "main").and_then(|_| apply(&view, request));
            let _ = tx.send(result);
        }
    })
    .map_err(|_| UNAVAILABLE)?;
    tauri::async_runtime::spawn_blocking(move || {
        rx.recv_timeout(Duration::from_secs(4))
            .map_err(|_| UNAVAILABLE)
    })
    .await
    .map_err(|_| UNAVAILABLE)??
}
fn tick(app: &AppHandle) -> u64 {
    let Some(bridge) = app.try_state::<Bridge>() else {
        return 900;
    };
    let Ok(mut h) = bridge.state() else {
        return 900;
    };
    if h.clock.is_none() {
        return 800;
    }
    if h.current().is_none() {
        drop(h);
        let _ = stop(app, &bridge);
        return 800;
    }
    let mut events = h.system.drain();
    #[cfg(target_os = "macos")]
    if let Some(listener) = &h.automation
        && let Some(action) = listener.read()
        && let Some(event) = h.current().and_then(|s| s.event(action))
    {
        events.push(event)
    }
    let mut notice = None;
    if let Some(scale) = h.sensor {
        match h.system.sense(scale) {
            Ok(gesture) if Some(gesture) != h.last_gesture => {
                h.last_gesture = Some(gesture);
                notice = Some(Some(gesture))
            }
            Err(_) => {
                h.stop_sensor();
                notice = Some(None)
            }
            _ => {}
        }
    }
    let delay = if h.sensor.is_some() { 34 } else { 125 };
    drop(h);
    for e in events {
        let _ = deliver(app, e);
    }
    if let Some(g) = notice {
        let _ = app.emit_to("main", "desktop-motion", g);
    }
    delay
}
/// At most one timer callback queued. Stalled webviews cannot hold a display,
/// system controls or orientation sensor after their last heartbeat expires.
pub fn watch(app: AppHandle) {
    std::thread::spawn(move || {
        loop {
            let (tx, rx) = mpsc::sync_channel(1);
            let handle = app.clone();
            if app
                .run_on_main_thread(move || {
                    let _ = tx.send(tick(&handle));
                })
                .is_err()
            {
                break;
            }
            let Ok(ms) = rx.recv() else { break };
            std::thread::sleep(Duration::from_millis(ms))
        }
    });
}
