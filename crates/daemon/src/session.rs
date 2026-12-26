// SPDX-License-Identifier: AGPL-3.0-only
use crate::{
    Result,
    hardware::{Device, Running},
    profiles::Profiles,
    protocol::{Choice, Consent, Reply, Request},
};
use aurisail_audio_io::{BACKEND, Endpoint, Reading, Role, Selection};
use aurisail_dsp::{Impulse, Parameters};
use std::{
    path::PathBuf,
    time::{Duration, Instant},
};

const EXPIRED: &str = "The device list expired. Refresh devices to continue.";
const STOPPED: &str = "The local audio session ended.";
const CANCELED: &str = "Audio processing was canceled.";
const BUSY: &str = "Stop the current route or finish the open permission request first.";
const NO_CONTROL: &str = "Processing stopped after the controls disconnected.";
const STALE: Duration = Duration::from_secs(90);
const LEASE: Duration = Duration::from_secs(20);

struct List {
    id: u32,
    ports: Vec<Endpoint>,
    since: Instant,
}
struct Pending {
    ticket: u32,
    list: u32,
    input: Endpoint,
    output: Endpoint,
    audio: Parameters,
    filter: Option<Impulse>,
    analysis: bool,
    isolated: bool,
    since: Instant,
}
struct Session {
    id: u32,
    rate: u32,
    stream: Box<dyn Running>,
    filter: Option<Impulse>,
    order: u32,
    last: Instant,
    reading: Option<Reading>,
}
pub(crate) struct State {
    device: Box<dyn Device>,
    root: Option<PathBuf>,
    list: Option<List>,
    pending: Option<Pending>,
    live: Option<Session>,
    fault: Option<(u32, &'static str)>,
    serial: u32,
}
impl State {
    pub fn new(device: Box<dyn Device>, root: Option<PathBuf>) -> Self {
        Self {
            device,
            root,
            list: None,
            pending: None,
            live: None,
            fault: None,
            serial: 0,
        }
    }
    pub fn interval(&self) -> Duration {
        if self.live.is_some() {
            Duration::from_millis(100)
        } else {
            Duration::from_secs(15)
        }
    }
    fn next(&mut self) -> u32 {
        self.serial = self.serial.wrapping_add(1).max(1);
        self.serial
    }
    fn port(&self, id: u32, index: usize, output: bool) -> Result<Endpoint> {
        self.list
            .as_ref()
            .filter(|l| l.id == id && l.since.elapsed() < STALE)
            .and_then(|l| l.ports.get(index))
            .filter(|p| (p.kind == Role::Output) == output)
            .cloned()
            .ok_or(EXPIRED)
    }
    fn profiles(&self) -> Result<Profiles> {
        Profiles::open(
            self.root
                .as_deref()
                .ok_or("Device storage is unavailable.")?,
        )
    }
    fn running(&mut self, id: u32) -> Result<&mut Session> {
        let reason = self
            .fault
            .filter(|(session, _)| *session == id)
            .map_or(STOPPED, |(_, error)| error);
        self.live.as_mut().filter(|v| v.id == id).ok_or(reason)
    }
    pub fn shutdown(&mut self) -> Result<()> {
        self.list = None;
        self.pending = None;
        if let Some(mut live) = self.live.take() {
            live.stream.stop()?;
        }
        Ok(())
    }
    pub fn tick(&mut self, now: Instant) {
        if self
            .list
            .as_ref()
            .is_some_and(|v| now.saturating_duration_since(v.since) >= STALE)
        {
            self.list = None;
        }
        if self
            .pending
            .as_ref()
            .is_some_and(|v| now.saturating_duration_since(v.since) >= STALE)
        {
            self.pending = None;
        }
        let Some(live) = self.live.as_mut() else {
            return;
        };
        let result = if now.saturating_duration_since(live.last) >= LEASE {
            Err(NO_CONTROL)
        } else {
            live.stream.poll()
        };
        match result {
            Ok(Some(reading)) => live.reading = Some(reading),
            Ok(None) => {}
            Err(reason) => {
                let id = live.id;
                let failure = self.shutdown().err().unwrap_or(reason);
                self.fault = Some((id, failure));
            }
        }
    }
    pub fn confirm(&mut self, ticket: u32, allowed: bool) -> Result<Reply> {
        if self.pending.as_ref().is_none_or(|v| v.ticket != ticket) {
            return Err(EXPIRED);
        }
        let Some(pending) = self.pending.take() else {
            return Err(EXPIRED);
        };
        if !allowed {
            return Err(CANCELED);
        }
        if pending.since.elapsed() >= STALE {
            return Err(EXPIRED);
        }
        let session = pending.list;
        let rate = pending.output.rate;
        self.list = None;
        let stream = self.device.attach(
            Selection {
                source: &pending.input,
                output: &pending.output,
                authorized: true,
                isolated: pending.isolated,
                analysis: pending.analysis,
            },
            pending.audio,
            pending.filter.as_ref(),
        )?;
        self.live = Some(Session {
            id: session,
            rate,
            stream,
            filter: pending.filter,
            order: 0,
            last: Instant::now(),
            reading: None,
        });
        self.fault = None;
        Ok(Reply::Ready { session, rate })
    }
    pub fn apply(&mut self, command: Request) -> Result<Reply> {
        use Request::*;
        match command {
            Scan {} => {
                if self.live.is_some() || self.pending.is_some() {
                    return Err(BUSY);
                }
                self.list = None;
                let ports = self.device.scan()?;
                let list = self.next();
                let choices = ports
                    .iter()
                    .enumerate()
                    .map(|(index, device)| Choice {
                        index,
                        label: device.label.clone(),
                        kind: device.kind,
                        rate: device.rate,
                    })
                    .collect();
                self.list = Some(List {
                    id: list,
                    ports,
                    since: Instant::now(),
                });
                Ok(Reply::Devices {
                    list,
                    backend: BACKEND,
                    choices,
                })
            }
            Recall { list, output } => {
                let device = self.port(list, output, true)?;
                Ok(Reply::Profile {
                    saved: self.profiles()?.get(&device)?.map(Box::new),
                })
            }
            Save {
                list,
                output,
                expected,
                preset,
            } => {
                let device = self.port(list, output, true)?;
                Ok(Reply::Profile {
                    saved: self
                        .profiles()?
                        .change(&device, expected, Some(*preset))?
                        .map(Box::new),
                })
            }
            Forget {
                list,
                output,
                expected,
            } => {
                let device = self.port(list, output, true)?;
                self.profiles()?.change(&device, Some(expected), None)?;
                Ok(Reply::Profile { saved: None })
            }
            Begin {
                list,
                source,
                output,
                authorized,
                isolated,
                analysis,
                mut audio,
                filter,
            } => {
                if self.live.is_some() || self.pending.is_some() {
                    return Err(BUSY);
                }
                let input = self.port(list, source, false)?;
                let target = self.port(list, output, true)?;
                let cable = input.kind == Role::Cable;
                if !authorized || (cable && !isolated) {
                    return Err("Confirm authorization and source isolation first.");
                }
                let rate = target.rate;
                if input.rate != 0 && input.rate != rate {
                    return Err("Choose matching rates.");
                }
                audio.enabled = true;
                audio.validate(rate)?;
                let filter = filter.apply(None, rate, &audio)?;
                let ticket = self.next();
                let prompt = Consent {
                    ticket,
                    source: input.label.clone(),
                    output: target.label.clone(),
                    rate,
                    cable,
                    analysis,
                };
                self.pending = Some(Pending {
                    ticket,
                    list,
                    input,
                    output: target,
                    audio: *audio,
                    filter,
                    analysis,
                    isolated,
                    since: Instant::now(),
                });
                Ok(Reply::Confirm(prompt))
            }
            Adjust {
                session,
                order,
                mut audio,
                filter,
            } => {
                let live = self.running(session)?;
                if order <= live.order {
                    return Err("A more recent change is already active.");
                }
                audio.enabled = true;
                audio.validate(live.rate)?;
                let ir = filter.apply(live.filter.as_ref(), live.rate, &audio)?;
                let pending = live.stream.update(*audio, ir.as_ref())?;
                live.filter = ir;
                live.order = order;
                Ok(Reply::Updated { pending })
            }
            Inspect { session } => {
                let live = self.running(session)?;
                live.last = Instant::now();
                Ok(Reply::Status {
                    reading: live.reading.take().map(Box::new),
                })
            }
            RevokeAnalysis { session } => {
                let live = self.running(session)?;
                live.reading = None;
                live.stream.revoke()?;
                Ok(Reply::Done)
            }
            Reset { session } => {
                let live = self.running(session)?;
                live.reading = None;
                live.stream.reset()?;
                Ok(Reply::Done)
            }
            Stop { session } => {
                if self.pending.as_ref().is_some_and(|p| p.list == session)
                    || self.live.as_ref().is_some_and(|v| v.id == session)
                    || self.list.as_ref().is_some_and(|l| l.id == session)
                {
                    self.shutdown()?;
                }
                Ok(Reply::Done)
            }
        }
    }
}
impl Drop for State {
    fn drop(&mut self) {
        let _ = self.shutdown();
    }
}
