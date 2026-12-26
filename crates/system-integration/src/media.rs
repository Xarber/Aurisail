// SPDX-License-Identifier: AGPL-3.0-only
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};
pub type Result<T> = std::result::Result<T, &'static str>;
pub const MAX_MS: u32 = 604800000;
pub const LEASE: Duration = Duration::from_secs(15);
pub const EXPIRED: &str = "The player is no longer available.";
/// Only short labels and a session-local revision. No path, URL, source ID,
/// user or remote identity is needed for transport.
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Now {
    pub epoch: u32,
    pub title: String,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub duration: u32,
    pub position: u32,
    pub playing: bool,
    pub rate: f64,
    pub volume: Option<f64>,
    pub toggle: bool,
    pub previous: bool,
    pub next: bool,
    pub seek: bool,
}
impl Now {
    pub fn validate(&self) -> Result<()> {
        if self.epoch == 0
            || self.position > self.duration
            || !(1..=MAX_MS).contains(&self.duration)
            || !(0.25..=4.).contains(&self.rate)
            || self.volume.is_some_and(|v| !(0.0..=1.0).contains(&v))
        {
            return Err("Invalid playback clock.");
        }
        for label in [Some(&self.title), self.artist.as_ref(), self.album.as_ref()]
            .into_iter()
            .flatten()
        {
            if !safe_text(label, 240) {
                return Err("Invalid media label.");
            }
        }
        Ok(())
    }
    pub fn accepts(&self, action: Action) -> bool {
        match action {
            Action::Show => true,
            Action::Toggle => self.toggle,
            Action::Play => self.toggle && !self.playing,
            Action::Pause => self.toggle && self.playing,
            Action::Previous => self.previous,
            Action::Next => self.next,
            Action::Seek { position } => self.seek && position <= self.duration,
            Action::Volume { value } => self.volume.is_some() && (0.0..=1.0).contains(&value),
        }
    }
    pub fn event(&self, action: Action) -> Option<Event> {
        self.accepts(action).then_some(Event {
            epoch: self.epoch,
            action,
        })
    }
}
pub fn safe_text(s: &str, n: usize) -> bool {
    !s.trim().is_empty()
        && s.len() <= n * 4
        && s.chars().count() <= n
        && !s
            .chars()
            .any(|c| c.is_control() || matches!(c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}'))
}
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq)]
#[serde(deny_unknown_fields, tag = "kind", rename_all = "camelCase")]
pub enum Action {
    Play,
    Pause,
    Toggle,
    Previous,
    Next,
    Show,
    Seek { position: u32 },
    Volume { value: f64 },
}
#[derive(Clone, Copy, Debug, Serialize, PartialEq)]
pub struct Event {
    pub epoch: u32,
    pub action: Action,
}
#[derive(Clone, Debug)]
pub struct Clock {
    state: Now,
    pub(crate) since: Instant,
}
impl Clock {
    pub fn new(state: Now, at: Instant) -> Result<Self> {
        state.validate()?;
        Ok(Self { state, since: at })
    }
    pub fn current(&self, at: Instant) -> Option<&Now> {
        (at.saturating_duration_since(self.since) < LEASE).then_some(&self.state)
    }
    pub fn position(&self, at: Instant) -> u32 {
        let elapsed = if self.state.playing {
            at.saturating_duration_since(self.since).as_secs_f64() * 1000. * self.state.rate
        } else {
            0.
        };
        self.state
            .position
            .saturating_add(elapsed.round() as u32)
            .min(self.state.duration)
    }
    pub fn event(&self, epoch: u32, action: Action, at: Instant) -> Option<Event> {
        self.current(at).filter(|s| s.epoch == epoch)?.event(action)
    }
}
#[cfg(test)]
pub fn fixture() -> Now {
    Now {
        epoch: 1,
        title: "Test source".into(),
        artist: None,
        album: None,
        position: 1200,
        duration: 90000,
        rate: 1.75,
        volume: Some(0.25),
        playing: true,
        toggle: true,
        next: true,
        previous: false,
        seek: true,
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn constrained_commands_and_stale_controls() {
        let now = Instant::now();
        let clock = Clock::new(fixture(), now).unwrap();
        assert_eq!(clock.position(now + Duration::from_secs(2)), 4700);
        assert!(clock.event(1, Action::Pause, now).is_some());
        assert!(clock.event(1, Action::Play, now).is_none());
        assert!(clock.event(1, Action::Previous, now).is_none());
        assert!(clock.event(2, Action::Next, now).is_none());
        assert!(clock.event(1, Action::Next, now + LEASE).is_none());
        assert!(
            clock
                .event(1, Action::Volume { value: f64::NAN }, now)
                .is_none()
        );
        assert!(
            clock
                .event(1, Action::Seek { position: 90001 }, now)
                .is_none()
        );
        assert_eq!(clock.position(now + Duration::from_secs(100)), 90000);
        let mut state = fixture();
        state.playing = false;
        state.volume = None;
        state.seek = false;
        assert!(!state.accepts(Action::Volume { value: 0. }));
        assert!(!state.accepts(Action::Seek { position: 0 }));
        assert_eq!(Clock::new(state, now).unwrap().position(now + LEASE), 1200);
    }
    #[test]
    fn strict_labels_and_closed_wire_format() {
        let mut now = fixture();
        for label in [
            "".into(),
            "\n".into(),
            "over\u{202e}ride".into(),
            "x".repeat(241),
        ] {
            now.title = label;
            assert!(now.validate().is_err());
        }
        now.title = "اختبار".into();
        now.validate().unwrap();
        let mut json = serde_json::to_value(&now).unwrap();
        json["path"] = "unexpected".into();
        assert!(serde_json::from_value::<Now>(json).is_err());
        assert!(
            serde_json::from_str::<Action>(r#"{"kind":"volume","value":0.2,"other":true}"#)
                .is_err()
        );
        for v in [0., 4.1, f64::INFINITY] {
            now.rate = v;
            assert!(now.validate().is_err());
        }
    }
}
