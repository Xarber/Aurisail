// SPDX-License-Identifier: AGPL-3.0-only
//! MPRIS 2.2, session bus only. Export the Player interface only while the
//! owner opts in and is supplying a valid clock. No URI-opening capability.
use crate::{Action, Clock, EXPIRED, Now, Result, post};
use dbus::{
    Message, MethodErr, Path,
    arg::{PropMap, RefArg, Variant},
    blocking::{Connection, stdintf::org_freedesktop_dbus::RequestNameReply},
    channel::{MatchingReceiver, Sender},
    message::MatchRule,
};
use dbus_crossroads::{Crossroads, IfaceBuilder};
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
const BUS: &str = "org.mpris.MediaPlayer2.Aurisail";
const PATH: &str = "/org/mpris/MediaPlayer2";
const PLAYER: &str = "org.mpris.MediaPlayer2.Player";
const DBUS: &str = "The session media interface is unavailable.";
const SLEEP: &str = "This desktop declined the display wake request.";
type State = Arc<Mutex<Clock>>;
type Reply<T> = std::result::Result<T, MethodErr>;
fn track(epoch: u32) -> Path<'static> {
    Path::new(format!("/org/mpris/MediaPlayer2/track/{epoch}")).expect("numeric track token")
}
fn state(shared: &State) -> Reply<Now> {
    shared
        .lock()
        .ok()
        .and_then(|c| c.current(Instant::now()).cloned())
        .ok_or_else(|| MethodErr::failed(EXPIRED))
}
fn position(shared: &State) -> Reply<i64> {
    let clock = shared.lock().map_err(|_| MethodErr::failed(EXPIRED))?;
    let time = Instant::now();
    if clock.current(time).is_none() {
        return Err(MethodErr::failed(EXPIRED));
    }
    Ok(i64::from(clock.position(time)) * 1000)
}
fn command(frame: &Now, action: Action) -> Reply<()> {
    let e = frame
        .event(action)
        .ok_or_else(|| MethodErr::failed("Control unavailable"))?;
    post(e);
    Ok(())
}
fn property(map: &mut PropMap, key: &str, v: impl RefArg + 'static) {
    map.insert(key.into(), Variant(Box::new(v)));
}
fn metadata(frame: &Now) -> PropMap {
    let mut m = PropMap::new();
    property(&mut m, "mpris:trackid", track(frame.epoch));
    property(&mut m, "mpris:length", i64::from(frame.duration) * 1000);
    property(&mut m, "xesam:title", frame.title.clone());
    if let Some(artist) = &frame.artist {
        property(&mut m, "xesam:artist", vec![artist.clone()]);
    }
    if let Some(album) = &frame.album {
        property(&mut m, "xesam:album", album.clone());
    }
    m
}
fn status(s: &Now) -> String {
    if s.playing { "Playing" } else { "Paused" }.into()
}
fn register(conn: &Connection, shared: State) {
    let mut cr = Crossroads::new();
    let root = cr.register("org.mpris.MediaPlayer2", |b: &mut IfaceBuilder<State>| {
        b.property("Identity")
            .get(|_, _| Ok(String::from("Aurisail")));
        b.property("CanQuit").get(|_, _| Ok(false));
        b.property("CanRaise").get(|_, _| Ok(true));
        b.property("HasTrackList").get(|_, _| Ok(false));
        b.property("SupportedUriSchemes")
            .get(|_, _| Ok(Vec::<String>::new()));
        b.property("SupportedMimeTypes")
            .get(|_, _| Ok(Vec::<String>::new()));
        b.method("Raise", (), (), |_, s, ()| {
            command(&state(s)?, Action::Show)
        });
        b.method("Quit", (), (), |_, _, ()| {
            Err::<(), _>(MethodErr::failed("Quit from Aurisail."))
        });
    });
    let player = cr.register(PLAYER, |b: &mut IfaceBuilder<State>| {
        for (name, kind) in [
            ("Next", Action::Next),
            ("Previous", Action::Previous),
            ("PlayPause", Action::Toggle),
            ("Pause", Action::Pause),
            ("Play", Action::Play),
            ("Stop", Action::Pause),
        ] {
            b.method(name, (), (), move |_, s, ()| {
                let frame = state(s)?;
                if (kind == Action::Play && frame.playing)
                    || (kind == Action::Pause && !frame.playing)
                {
                    return Ok(());
                }
                command(&frame, kind)
            });
        }
        b.method("OpenUri", ("Uri",), (), |_, _, (_uri,): (String,)| {
            Err::<(), _>(MethodErr::failed("Choose files directly in Aurisail."))
        });
        b.method("Seek", ("Offset",), (), |_, s, (offset,): (i64,)| {
            let frame = state(s)?;
            let target = position(s)?.saturating_add(offset).max(0) / 1000;
            if target > i64::from(frame.duration) && frame.next {
                return command(&frame, Action::Next);
            }
            command(
                &frame,
                Action::Seek {
                    position: target.min(i64::from(frame.duration)) as u32,
                },
            )
        });
        b.method(
            "SetPosition",
            ("TrackId", "Position"),
            (),
            |_, s, (id, value): (Path<'static>, i64)| {
                let frame = state(s)?;
                if id != track(frame.epoch) || value < 0 || value > i64::from(frame.duration) * 1000
                {
                    return Ok(());
                }
                command(
                    &frame,
                    Action::Seek {
                        position: (value / 1000) as u32,
                    },
                )
            },
        );
        b.signal::<(i64,), _>("Seeked", ("Position",));
        b.property("Metadata").get(|_, s| Ok(metadata(&state(s)?)));
        b.property("PlaybackStatus")
            .get(|_, s| Ok(status(&state(s)?)));
        b.property("Position")
            .get(|_, s| position(s))
            .emits_changed_false();
        b.property("Volume")
            .get(|_, s| Ok(state(s)?.volume.unwrap_or(1.)))
            .set(|_, s, n| {
                command(&state(s)?, Action::Volume { value: n })?;
                Ok(None)
            });
        for k in ["MinimumRate", "MaximumRate"] {
            b.property(k).get(|_, s| Ok(state(s)?.rate));
        }
        b.property("Rate")
            .get(|_, s| Ok(state(s)?.rate))
            .set(|_, s, n| {
                let f = state(s)?;
                if n == 0. && f.playing {
                    command(&f, Action::Pause)?;
                } else if n != f.rate {
                    return Err(MethodErr::failed("Use the player rate selector."));
                }
                Ok(None)
            });
        b.property("CanGoNext").get(|_, s| Ok(state(s)?.next));
        b.property("CanGoPrevious")
            .get(|_, s| Ok(state(s)?.previous));
        b.property("CanPlay").get(|_, s| Ok(state(s)?.toggle));
        b.property("CanPause").get(|_, s| Ok(state(s)?.toggle));
        b.property("CanSeek").get(|_, s| Ok(state(s)?.seek));
        b.property("CanControl")
            .get(|_, _| Ok(true))
            .emits_changed_false();
    });
    cr.insert(PATH, &[root, player], shared);
    conn.start_receive(
        MatchRule::new_method_call(),
        Box::new(move |msg, connection| {
            let _ = cr.handle_message(msg, connection);
            true
        }),
    );
}
fn changed(conn: &Connection, old: &Clock, s: &Now) -> bool {
    let Some(before) = old.current(Instant::now()) else {
        return false;
    };
    let mut changes = PropMap::new();
    if before.epoch != s.epoch
        || before.title != s.title
        || before.album != s.album
        || before.artist != s.artist
        || before.duration != s.duration
    {
        property(&mut changes, "Metadata", metadata(s));
    }
    if before.playing != s.playing {
        property(&mut changes, "PlaybackStatus", status(s));
    }
    if before.rate != s.rate {
        for name in ["Rate", "MinimumRate", "MaximumRate"] {
            property(&mut changes, name, s.rate);
        }
    }
    if before.volume != s.volume {
        property(&mut changes, "Volume", s.volume.unwrap_or(1.));
    }
    for (name, a, b) in [
        ("CanSeek", before.seek, s.seek),
        ("CanPlay", before.toggle, s.toggle),
        ("CanPause", before.toggle, s.toggle),
        ("CanGoNext", before.next, s.next),
        ("CanGoPrevious", before.previous, s.previous),
    ] {
        if a != b {
            property(&mut changes, name, b);
        }
    }
    if !changes.is_empty() {
        let Ok(signal) =
            Message::new_signal(PATH, "org.freedesktop.DBus.Properties", "PropertiesChanged")
        else {
            return false;
        };
        if conn
            .send(signal.append3(PLAYER, changes, Vec::<String>::new()))
            .is_err()
        {
            return false;
        }
    }
    if before.epoch == s.epoch && old.position(Instant::now()).abs_diff(s.position) > 800 {
        let Ok(signal) = Message::new_signal(PATH, PLAYER, "Seeked") else {
            return false;
        };
        if conn
            .send(signal.append1(i64::from(s.position) * 1000))
            .is_err()
        {
            return false;
        }
    }
    true
}
struct Service {
    state: State,
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
}
impl Service {
    fn start(clock: Clock) -> Result<Self> {
        let conn = Connection::new_session().map_err(|_| DBUS)?;
        if conn
            .request_name(BUS, false, false, true)
            .map_err(|_| DBUS)?
            != RequestNameReply::PrimaryOwner
        {
            return Err(DBUS);
        }
        let state = Arc::new(Mutex::new(clock.clone()));
        let current = state.clone();
        let stop = Arc::new(AtomicBool::new(false));
        let stopping = stop.clone();
        let worker = thread::Builder::new()
            .name("aurisail-mpris".into())
            .spawn(move || {
                register(&conn, current.clone());
                let mut last = clock;
                while !stopping.load(Ordering::Acquire) {
                    if conn.process(Duration::from_millis(40)).is_err() {
                        break;
                    }
                    let Ok(next) = current.lock().map(|v| v.clone()) else {
                        break;
                    };
                    if next.current(Instant::now()).is_none() {
                        break;
                    }
                    if next.since != last.since {
                        let Some(frame) = next.current(Instant::now()) else {
                            break;
                        };
                        if !changed(&conn, &last, frame) {
                            break;
                        }
                        last = next;
                    }
                }
            })
            .map_err(|_| DBUS)?;
        Ok(Self {
            state,
            stop,
            worker: Some(worker),
        })
    }
}
impl Drop for Service {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
#[derive(Default)]
pub(crate) struct Backend {
    service: Option<Service>,
    inhibitor: Option<(Connection, u32)>,
}
impl Backend {
    pub fn publish(&mut self, state: &Now, _window: isize) -> Result<()> {
        let clock = Clock::new(state.clone(), Instant::now())?;
        if let Some(service) = &self.service {
            if service.worker.as_ref().is_none_or(|h| h.is_finished()) {
                return Err(DBUS);
            }
            *service.state.lock().map_err(|_| DBUS)? = clock;
        } else {
            self.service = Some(Service::start(clock)?);
        }
        Ok(())
    }
    pub fn withdraw(&mut self) {
        self.service = None;
    }
    pub fn wake(&mut self, on: bool) -> Result<()> {
        const ID: &str = "org.freedesktop.ScreenSaver";
        const PREFIX: &str = "/org/freedesktop/ScreenSaver";
        let wait = Duration::from_millis(750);
        if on && self.inhibitor.is_none() {
            let conn = Connection::new_session().map_err(|_| SLEEP)?;
            let (cookie,): (u32,) = conn
                .with_proxy(ID, PREFIX, wait)
                .method_call(ID, "Inhibit", ("Aurisail", "Lyrics display"))
                .map_err(|_| SLEEP)?;
            self.inhibitor = Some((conn, cookie));
        } else if !on && let Some((conn, cookie)) = self.inhibitor.take() {
            let _: () = conn
                .with_proxy(ID, PREFIX, wait)
                .method_call(ID, "UnInhibit", (cookie,))
                .map_err(|_| SLEEP)?;
        }
        Ok(())
    }
}
pub fn feedback(_: bool) -> Result<()> {
    Err("Hardware feedback unavailable.")
}
pub fn start_sensor() -> Result<()> {
    Err("Headphone motion unavailable.")
}
pub fn stop_sensor() {}
pub fn sample() -> Result<Option<[f64; 3]>> {
    Err("Headphone motion unavailable.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{System, fixture};
    use dbus::blocking::stdintf::org_freedesktop_dbus::Properties;
    #[test]
    #[ignore = "must run inside a fresh dbus-run-session"]
    fn isolated_bus_media_round_trip() {
        let mut host = System::default();
        let mut s = fixture();
        host.publish(Some(s.clone()), 0).unwrap();
        let client = Connection::new_session().unwrap();
        let proxy = client.with_proxy(BUS, PATH, Duration::from_secs(2));
        let meta: PropMap = proxy.get(PLAYER, "Metadata").unwrap();
        assert_eq!(meta["xesam:title"].0.as_str(), Some("Test source"));
        assert_eq!(meta["mpris:length"].0.as_i64(), Some(90_000_000));
        let pos: i64 = proxy.get(PLAYER, "Position").unwrap();
        assert!((1_200_000..90_000_000).contains(&pos));
        let can: bool = proxy.get(PLAYER, "CanGoPrevious").unwrap();
        assert!(!can);
        let _: () = proxy
            .method_call(PLAYER, "SetPosition", (track(8), 10_000_000_i64))
            .unwrap();
        let blocked: std::result::Result<(), _> = proxy.method_call(PLAYER, "Previous", ());
        assert!(blocked.is_err());
        let forbidden: std::result::Result<(), _> =
            proxy.method_call(PLAYER, "OpenUri", ("file:///sample",));
        assert!(forbidden.is_err());
        assert!(host.drain().is_empty());
        let _: () = proxy
            .method_call(PLAYER, "SetPosition", (track(1), 5_000_000_i64))
            .unwrap();
        let _: () = proxy.method_call(PLAYER, "Next", ()).unwrap();
        proxy.set(PLAYER, "Volume", 0.7f64).unwrap();
        assert_eq!(
            host.drain().iter().map(|e| e.action).collect::<Vec<_>>(),
            [
                Action::Seek { position: 5000 },
                Action::Next,
                Action::Volume { value: 0.7 }
            ]
        );
        s.epoch = 2;
        s.title = "Another test".into();
        s.position = 0;
        s.playing = false;
        host.publish(Some(s), 0).unwrap();
        let status: String = proxy.get(PLAYER, "PlaybackStatus").unwrap();
        assert_eq!(status, "Paused");
        let _: () = proxy
            .method_call(PLAYER, "SetPosition", (track(1), 4_000_000_i64))
            .unwrap();
        assert!(host.drain().is_empty());
        host.publish(None, 0).unwrap();
        let after: std::result::Result<String, _> = proxy.get(PLAYER, "PlaybackStatus");
        assert!(after.is_err());
    }
}
