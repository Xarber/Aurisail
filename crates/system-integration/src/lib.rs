// SPDX-License-Identifier: AGPL-3.0-only
//! Main-window transport adapter. No audio, account or network capability.
//! The application owns one instance and calls it only from its main thread.
#![deny(unsafe_op_in_unsafe_fn, clippy::undocumented_unsafe_blocks)]
mod media;
#[cfg(target_os = "macos")]
pub mod shortcuts;
pub use media::*;
mod gesture;
pub use gesture::{Detector, Gesture};
#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod platform;
#[cfg(any(target_os = "macos", target_os = "windows"))]
#[path = "native.rs"]
mod platform;

use std::{
    collections::VecDeque,
    sync::Mutex,
    time::{Duration, Instant},
};
static EVENTS: Mutex<VecDeque<(Instant, Event)>> = Mutex::new(VecDeque::new());
fn post(event: Event) {
    if let Ok(mut pending) = EVENTS.try_lock()
        && pending.len() < 12
    {
        pending.push_back((Instant::now(), event));
    }
}
fn clear() {
    if let Ok(mut q) = EVENTS.lock() {
        q.clear();
    }
}
/// All events are tied to the exact track generation, rejected if late, and
/// checked again by the foreground player before transport dispatch.
#[derive(Default)]
pub struct System {
    backend: platform::Backend,
    clock: Option<Clock>,
    awake: bool,
    sensor: Option<Detector>,
    last_pulse: Option<Instant>,
}
impl System {
    pub fn publish(&mut self, snapshot: Option<Now>, window: isize) -> Result<()> {
        if let Some(state) = snapshot {
            let time = Instant::now();
            let clock = Clock::new(state.clone(), time)?;
            if self
                .clock
                .as_ref()
                .and_then(|c| c.current(time))
                .is_none_or(|s| s.epoch != state.epoch)
            {
                clear();
            }
            if let Err(e) = self.backend.publish(&state, window) {
                self.withdraw();
                return Err(e);
            }
            self.clock = Some(clock);
        } else {
            self.withdraw();
        }
        Ok(())
    }
    fn withdraw(&mut self) {
        self.backend.withdraw();
        self.clock = None;
        clear();
    }
    pub fn drain(&mut self) -> Vec<Event> {
        let time = Instant::now();
        let Some(ref current) = self.clock else {
            return vec![];
        };
        if current.current(time).is_none() {
            self.withdraw();
            return vec![];
        }
        let Ok(mut events) = EVENTS.lock() else {
            return vec![];
        };
        events
            .drain(..)
            .filter(|(at, _)| time.saturating_duration_since(*at) < Duration::from_secs(2))
            .filter_map(|(_, e)| current.event(e.epoch, e.action, time))
            .take(8)
            .collect()
    }
    pub fn wake(&mut self, awake: bool) -> Result<()> {
        if self.awake != awake {
            self.backend.wake(awake)?;
            self.awake = awake;
        }
        Ok(())
    }
    pub fn feedback(&mut self, strong: bool) -> Result<()> {
        let at = Instant::now();
        if self
            .last_pulse
            .is_some_and(|p| at.duration_since(p) < Duration::from_millis(140))
        {
            return Ok(());
        }
        self.last_pulse = Some(at);
        platform::feedback(strong)
    }
    pub fn start_sensor(&mut self) -> Result<()> {
        self.stop_sensor();
        platform::start_sensor()?;
        self.sensor = Some(Detector::default());
        Ok(())
    }
    pub fn sense(&mut self, sensitivity: f64) -> Result<Gesture> {
        let d = self.sensor.as_mut().ok_or("Headphone gestures are off.")?;
        if !(0.6..=1.6).contains(&sensitivity) {
            return Err("Invalid gesture sensitivity.");
        }
        match platform::sample() {
            Ok(None) => Ok(Gesture::Calibrating),
            Ok(Some([time, pitch, yaw])) => Ok(d.sample(time, pitch, yaw, sensitivity)),
            Err(e) => {
                self.stop_sensor();
                Err(e)
            }
        }
    }
    pub fn stop_sensor(&mut self) {
        if self.sensor.take().is_some() {
            platform::stop_sensor();
        }
    }
    pub fn shutdown(&mut self) {
        self.withdraw();
        self.stop_sensor();
        let _ = self.wake(false);
    }
}
impl Drop for System {
    fn drop(&mut self) {
        self.shutdown();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_queue_rechecks_generation_and_expiration() {
        let mut state = System::default();
        let now = Instant::now();
        state.clock = Some(Clock::new(fixture(), now).unwrap());
        clear();
        post(Event {
            epoch: 3,
            action: Action::Pause,
        });
        post(Event {
            epoch: 1,
            action: Action::Previous,
        });
        post(Event {
            epoch: 1,
            action: Action::Volume { value: 3. },
        });
        post(Event {
            epoch: 1,
            action: Action::Next,
        });
        assert_eq!(
            state.drain(),
            vec![Event {
                epoch: 1,
                action: Action::Next
            }]
        );
        for _ in 0..50 {
            post(Event {
                epoch: 1,
                action: Action::Toggle,
            });
        }
        assert_eq!(state.drain().len(), 8);
        assert!(state.drain().is_empty());
        state.clock = Some(Clock::new(fixture(), Instant::now() - LEASE).unwrap());
        post(Event {
            epoch: 1,
            action: Action::Next,
        });
        assert!(state.drain().is_empty());
        assert!(state.clock.is_none());
        assert!(state.sense(1.).is_err());
    }
}
