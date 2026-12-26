// SPDX-License-Identifier: AGPL-3.0-only
//! A small state machine for intentional return-to-center motions. Stores
//! only a running baseline and the timestamps of the current attempt.
use serde::Serialize;
use std::f64::consts::TAU;
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Gesture {
    Calibrating,
    Ready,
    Nod,
    Shake,
}
#[derive(Clone, Copy, Debug, Default)]
enum Stage {
    #[default]
    Idle,
    Nod(f64, f64),
    Turn(f64, f64),
    Return(f64),
    Cooldown(f64),
}
#[derive(Default)]
pub struct Detector {
    yaw: f64,
    pitch: f64,
    n: u16,
    start: f64,
    last: Option<f64>,
    stage: Stage,
}
fn delta(a: f64, b: f64) -> f64 {
    let v = a - b;
    v.sin().atan2(v.cos())
}
impl Detector {
    pub fn reset(&mut self) {
        *self = Default::default();
    }
    pub fn sample(&mut self, time: f64, pitch: f64, yaw: f64, sensitivity: f64) -> Gesture {
        use Gesture::*;
        if !time.is_finite()
            || time < 0.
            || !(0.6..=1.6).contains(&sensitivity)
            || !(-TAU..=TAU).contains(&pitch)
            || !(-TAU..=TAU).contains(&yaw)
        {
            self.reset();
            return Calibrating;
        }
        if let Some(last) = self.last {
            if time <= last {
                return if self.n < 16 { Calibrating } else { Ready };
            }
            if time - last > 0.36 {
                self.reset();
            }
        }
        self.last = Some(time);
        let x = delta(yaw, self.yaw);
        let y = delta(pitch, self.pitch);
        if self.n < 16 {
            if self.n == 0 || x.abs() > 0.14 || y.abs() > 0.14 {
                self.start = time;
                self.yaw = yaw;
                self.pitch = pitch;
                self.n = 1;
            } else {
                self.yaw += x / (self.n + 1) as f64;
                self.pitch += y / (self.n + 1) as f64;
                if time - self.start >= self.n as f64 * 0.045 {
                    self.n += 1;
                }
            }
            return Calibrating;
        }
        let nod = 0.32 / sensitivity;
        let turn = 0.38 / sensitivity;
        let center = x.abs() < 0.11 && y.abs() < 0.11;
        let mut result = Ready;
        self.stage = match self.stage {
            Stage::Idle if y.abs() > nod && x.abs() < 0.16 => Stage::Nod(time, y.signum()),
            Stage::Idle if x.abs() > turn && y.abs() < 0.18 => Stage::Turn(time, x.signum()),
            Stage::Idle => {
                if center {
                    self.yaw += x * 0.015;
                    self.pitch += y * 0.015;
                }
                Stage::Idle
            }
            Stage::Nod(s, d) if time - s > 0.85 || x.abs() > 0.23 || y * d < -nod => {
                Stage::Cooldown(time + 0.5)
            }
            Stage::Nod(s, _) if center => {
                if time - s >= 0.1 {
                    result = Nod;
                }
                Stage::Cooldown(time + 1.5)
            }
            Stage::Turn(s, _) | Stage::Return(s) if time - s > 1.3 || y.abs() > 0.24 => {
                Stage::Cooldown(time + 0.5)
            }
            Stage::Turn(s, d) if x * d < -turn && time - s > 0.12 => Stage::Return(s),
            Stage::Return(s) if center => {
                if time - s >= 0.24 {
                    result = Shake;
                }
                Stage::Cooldown(time + 1.5)
            }
            Stage::Cooldown(end) if center && time >= end => Stage::Idle,
            s => s,
        };
        result
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn calibrated() -> Detector {
        let mut d = Detector::default();
        for n in 0..21 {
            d.sample(n as f64 / 20., 0., 0., 1.);
        }
        assert_eq!(d.sample(1.05, 0., 0., 1.), Gesture::Ready);
        d
    }
    #[test]
    fn deliberate_gestures_need_calibration_center_and_cooldown() {
        let mut d = calibrated();
        assert_eq!(d.sample(1.2, 0.42, 0., 1.), Gesture::Ready);
        assert_eq!(d.sample(1.45, 0., 0., 1.), Gesture::Nod);
        assert_eq!(d.sample(1.55, 0.5, 0., 1.), Gesture::Ready);
        assert_eq!(d.sample(1.75, 0., 0., 1.), Gesture::Ready);
        for i in 36..64 {
            d.sample(i as f64 / 20., 0., 0., 1.);
        }
        assert_eq!(d.sample(3.2, 0., -0.5, 1.), Gesture::Ready);
        assert_eq!(d.sample(3.4, 0., 0., 1.), Gesture::Ready);
        assert_eq!(d.sample(3.61, 0., 0.5, 1.), Gesture::Ready);
        assert_eq!(d.sample(3.85, 0., 0., 1.), Gesture::Shake);
    }
    #[test]
    fn reject_invalid_delayed_partial_or_diagonal_motion() {
        let mut d = calibrated();
        d.sample(1.2, 0., 0.55, 1.);
        assert_eq!(d.sample(1.3, 0., 0., 1.), Gesture::Ready);
        assert_eq!(d.sample(1.1, 0., -0.55, 1.), Gesture::Ready);
        assert_eq!(d.sample(1.5, 0., 0., 1.), Gesture::Ready);
        assert_eq!(d.sample(2.5, 0., 0., 1.), Gesture::Calibrating);
        assert_eq!(d.sample(f64::NAN, 0., 0., 1.), Gesture::Calibrating);
        let mut d = calibrated();
        d.sample(1.2, 0.48, 0.48, 1.);
        assert_eq!(d.sample(1.4, 0., 0., 1.), Gesture::Ready);
        d.sample(1.65, 0.51, 0., 1.);
        assert_eq!(d.sample(2.4, 0., 0., 1.), Gesture::Calibrating);
        assert!(delta(-3.13, 3.13).abs() < 0.03);
    }
}
