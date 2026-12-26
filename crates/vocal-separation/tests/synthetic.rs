// SPDX-License-Identifier: AGPL-3.0-only
//! Original calibration signals only. No material is read from disk.
use aurisail_vocal_separation::{Frame, Mode, Model, Separator, Settings};
use std::f32::consts::TAU;

fn signal(sample: usize, hz: f32) -> f32 {
    (TAU * hz * sample as f32 / 48000.).sin()
}
fn fixture(i: usize) -> Frame {
    let mid = 0.16 * signal(i, 750.) + 0.12 * signal(i, 45.);
    let side = 0.09 * signal(i, 1210.);
    [mid + side, mid - side]
}
fn settings(model: Model, mode: Mode) -> Settings {
    Settings {
        model,
        mode,
        ..Default::default()
    }
}
fn engine(model: Model, mode: Mode) -> Separator {
    Separator::prepare(48000, settings(model, mode)).unwrap()
}
#[test]
fn latency_is_exact_and_parts_reconstruct_input() {
    for model in [Model::Light, Model::Focus] {
        let mut dry = engine(model, Mode::Mix);
        let mut backing = engine(model, Mode::Instrumental);
        let mut solo = engine(model, Mode::Vocals);
        let n = dry.latency();
        assert_eq!(n, model.window());
        for i in 0..n + 9600 {
            let input = fixture(i);
            let aligned = if i < n { [0.; 2] } else { fixture(i - n) };
            let a = solo.tick(input);
            let b = backing.tick(input);
            assert_eq!(dry.tick(input), aligned);
            for k in 0..2 {
                assert!((a[k] + b[k] - aligned[k]).abs() < 3e-7);
                if i < n {
                    assert_eq!(a[k], 0.);
                    assert_eq!(b[k], 0.);
                }
            }
        }
    }
}
#[test]
fn favors_stable_center_band_preserving_side() {
    for model in [Model::Light, Model::Focus] {
        let mut solo = engine(model, Mode::Vocals);
        let n = solo.latency();
        let mut projection = [0.; 3];
        for i in 0..n + 24000 {
            let [l, r] = solo.tick(fixture(i));
            assert_eq!(l, r);
            if i >= n + 4800 {
                for (p, hz) in projection.iter_mut().zip([750., 45., 1210.]) {
                    *p += l * signal(i - n, hz) / 9600.;
                }
            }
        }
        let [mid, bass, side] = projection;
        println!(
            "{model:?}: retained centered 750 Hz {:.4}, 45 Hz {:.4}, side 1210 Hz {:.4}",
            mid / 0.16,
            bass / 0.12,
            side / 0.09
        );
        assert!(mid / 0.16 > 0.67);
        assert!(bass.abs() / 0.12 < 0.44);
        assert!(side.abs() / 0.09 < 0.02);
    }
}
#[test]
fn positioning_steers_smoothly_and_reset_clears_all_history() {
    for model in [Model::Light, Model::Focus] {
        let mut sep = engine(model, Mode::Vocals);
        for i in 0..8192 {
            sep.tick(fixture(i));
        }
        let mut s = settings(model, Mode::Vocals);
        s.azimuth = 90.;
        sep.set(s).unwrap();
        let first = sep.tick(fixture(8192));
        assert!((first[0] - first[1]).abs() < 0.005);
        for i in 8193..9000 {
            sep.tick(fixture(i));
        }
        let mut power = [0.; 2];
        for i in 9000..10000 {
            let [l, r] = sep.tick(fixture(i));
            power[0] += l * l;
            power[1] += r * r;
        }
        assert_eq!(power[0], 0.);
        assert!(power[1] > 5.);
        sep.reset();
        for _ in 0..sep.latency() * 3 {
            assert_eq!(sep.tick([0.; 2]), [0.; 2]);
        }
        // A running FFT may pre-ring at the edge of a transient while a
        // new instance mutes its first N frames. Compare both histories.
        let mut cold = Separator::prepare(48000, s).unwrap();
        for _ in 0..sep.latency() * 3 {
            cold.tick([0.; 2]);
        }
        for i in 0..6144 {
            assert_eq!(sep.tick(fixture(i)), cold.tick(fixture(i)));
        }
        sep.reset();
        let mut fresh = Separator::prepare(48000, s).unwrap();
        for i in 0..6144 {
            assert_eq!(sep.tick(fixture(i)), fresh.tick(fixture(i)));
        }
    }
}
#[test]
fn rates_invalid_controls_offsets_and_discontinuities() {
    let s = settings(Model::Light, Mode::Mix);
    for rate in [8000, 44100, 48000, 96000, 192000] {
        let mut sep = Separator::prepare(rate, s).unwrap();
        for x in [
            Settings { level: -0.1, ..s },
            Settings {
                azimuth: f32::NAN,
                ..s
            },
            Settings { azimuth: 91., ..s },
            Settings { level: 1.55, ..s },
            Settings::default(),
        ] {
            assert!(sep.set(x).is_err());
            assert!(Separator::prepare(rate, x).is_err());
        }
        assert!(
            sep.set(Settings {
                model: Model::Focus,
                ..s
            })
            .is_err()
        );
        for i in 0..5200 {
            if i % 500 == 0 {
                sep.set(Settings {
                    azimuth: if i % 1000 == 0 { -87. } else { 90. },
                    level: 1.5,
                    ..s
                })
                .unwrap();
            }
            let x = if i % 257 == 0 {
                [f32::NAN, f32::INFINITY]
            } else {
                fixture(i)
            };
            assert!(sep.tick(x).into_iter().all(f32::is_finite));
        }
    }
    assert!(Separator::prepare(7999, s).is_err());
    assert!(Separator::prepare(192001, s).is_err());
}
