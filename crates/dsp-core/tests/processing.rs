// SPDX-License-Identifier: AGPL-3.0-only
use aurisail_dsp::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::time::Instant;

thread_local! {static CALLS:Cell<Option<usize>>=const{Cell::new(None)}}
fn track() {
    CALLS.with(|c| {
        if let Some(n) = c.get() {
            c.set(Some(n + 1))
        }
    })
}
struct Monitored;
// SAFETY: Memory is always allocated and released by the same System
// allocator. The counter uses const-initialized, non-allocating thread-local state.
unsafe impl GlobalAlloc for Monitored {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        track();
        // SAFETY: Forward the exact caller-provided layout unchanged.
        unsafe { System.alloc(layout) }
    }
    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        track();
        // SAFETY: This pointer and layout came from the System allocator.
        unsafe { System.dealloc(ptr, layout) }
    }
}
#[global_allocator]
static CHECK: Monitored = Monitored;
fn no_heap(f: impl FnOnce()) {
    CALLS.set(Some(0));
    f();
    let calls = CALLS.replace(None);
    assert_eq!(calls, Some(0), "Heap activity on render thread")
}
fn through() -> Parameters {
    Parameters {
        enabled: true,
        limiter: false,
        ..Default::default()
    }
}
fn populated() -> Parameters {
    Parameters {
        pre_gain: -6.,
        gain: 1.5,
        bass: 1.,
        enabled: true,
        drive: 0.1,
        width: 1.2,
        crossfeed: 0.1,
        compressor: Compressor {
            enabled: true,
            ..Default::default()
        },
        multiband: Multiband {
            enabled: true,
            expansion: 1.15,
            ..Default::default()
        },
        equalizer: std::array::from_fn(|i| if i % 2 == 0 { 1. } else { -0.5 }),
        correction: Correction::Graphic {
            points: vec![[20., -3.], [10000., -1.], [20000., -2.]],
        },
        bands: vec![Band::peak(4000., -3., 1.4)],
        pitch: 3.,
        voice: Voice {
            model: VoiceModel::Focus,
            mode: VoiceMode::Mix,
            level: 0.43,
            azimuth: -22.,
        },
        azimuth: 18.,
        space: 0.15,
        reverb: 0.14,
        convolution: 0.32,
        patch: vec![
            Step::Trim { db: -1. },
            Step::Drive { amount: 0.13 },
            Step::Tilt { hz: 800., db: 1.5 },
            Step::Matrix {
                mid: 0.95,
                side: 1.1,
            },
            Step::Echo {
                ms: 30.,
                mix: 0.08,
                feedback: 0.23,
            },
        ],
        ..Default::default()
    }
}
fn kernel(len: usize) -> Impulse {
    let mut taps = vec![[0.; 2]; len];
    taps[0] = [0.63; 2];
    for (i, row) in taps.iter_mut().enumerate().skip(1) {
        let phase = i as f32 * 0.571;
        let a = 0.1 / (1. + i as f32);
        *row = [a * phase.sin(), a * phase.cos()];
    }
    Impulse::from_taps(48000, taps).unwrap()
}
#[test]
fn bypass_is_transparent_and_invalid_samples_never_escape() {
    let p = Parameters {
        gain: 12.,
        pitch: -12.,
        reverb: 0.9,
        ..Default::default()
    };
    let mut rack = Processor::prepare(44100, p, None).unwrap();
    let mut x = [
        [-0., 1.25],
        [-0.00000000001, 0.12],
        [f32::NAN, f32::INFINITY],
    ];
    let original = x;
    let m = rack.process(&mut x);
    assert!(m.bypass);
    assert_eq!((m.latency_frames, m.invalid), (0, 1));
    for n in 0..2 {
        assert_eq!(x[n].map(f32::to_bits), original[n].map(f32::to_bits))
    }
    assert_eq!(x[2], [0.; 2]);
    assert_eq!(m.input_peak, 1.25);
    assert!(m.rms.is_finite());
    assert_eq!(rack.process(&mut []).rms, 0.);
}
#[test]
fn linked_limiter_post_gain_and_directional_controls() {
    let mut p = Parameters {
        gain: 6.,
        balance: 0.5,
        ..through()
    };
    let sample = |cfg: Parameters, input: Frame| {
        let mut rack = Processor::prepare(48000, cfg, None).unwrap();
        let mut x = [input];
        let m = rack.process(&mut x);
        (x[0], m)
    };
    let (x, _) = sample(p.clone(), [0.3; 2]);
    assert!((x[0] - 0.15 * gain(6.)).abs() < 1e-6);
    assert_eq!(x[0] * 2., x[1]);
    p.limiter = true;
    p.ceiling = -3.;
    let (x, m) = sample(p, [1.; 2]);
    assert!(x[1] <= gain(-3.) && m.limiting_db > 8.9);
    assert_eq!(x[0] * 2., x[1]);
    let (x, _) = sample(
        Parameters {
            width: 0.,
            ..through()
        },
        [0.5, -0.5],
    );
    assert_eq!(x, [0.; 2]);
    let (x, _) = sample(
        Parameters {
            width: 2.,
            ..through()
        },
        [0.25, -0.25],
    );
    assert_eq!(x, [0.5, -0.5]);
    let mut positioned = Processor::prepare(
        48000,
        Parameters {
            azimuth: 90.,
            space: 1.,
            ..through()
        },
        None,
    )
    .unwrap();
    let mut impulse = [[0.; 2]; 64];
    impulse[0] = [1.; 2];
    positioned.process(&mut impulse);
    assert!(impulse[0][1] > 0.8 && impulse[0][0] == 0.);
    assert!(impulse[31][0] > 0.4);
    let mut feed = Processor::prepare(
        48000,
        Parameters {
            crossfeed: 1.,
            ..through()
        },
        None,
    )
    .unwrap();
    let mut left = [[0.; 2]; 64];
    left[0][0] = 1.;
    feed.process(&mut left);
    assert!(left[14][1] > 0.01);
}
#[test]
fn reverb_and_program_are_causal_and_discontinuities_clear_delay_memory() {
    for room in [Room::Booth, Room::Studio, Room::Chamber, Room::Hall] {
        let mut rack = Processor::prepare(
            48000,
            Parameters {
                room,
                reverb: 0.7,
                ..through()
            },
            None,
        )
        .unwrap();
        let mut x = vec![[0.; 2]; 11000];
        x[0] = [0.5; 2];
        rack.process(&mut x);
        assert!(x[1..400].iter().all(|v| *v == [0.; 2]));
        let (onset, cutoff) = match room {
            Room::Booth => (487, 5000.),
            Room::Studio => (803, 6400.),
            Room::Chamber => (1131, 4200.),
            Room::Hall => (1663, 3600.),
        };
        let expected = 0.25 * 0.48 * 0.7 * (1. - (-std::f32::consts::TAU * cutoff / 48000.).exp());
        assert_eq!(
            x[1..].iter().position(|v| v[0] != 0.).map(|i| i + 1),
            Some(onset)
        );
        assert!(
            (x[onset][0] - expected).abs() < 0.00001,
            "{room:?} {} vs {expected}",
            x[onset][0]
        );
        rack.reset();
        x.fill([0.; 2]);
        rack.process(&mut x);
        assert!(x.iter().all(|v| *v == [0.; 2]));
    }
    let mut delay = Processor::prepare(
        48000,
        Parameters {
            patch: vec![Step::Echo {
                ms: 1.,
                mix: 1.,
                feedback: 0.5,
            }],
            ..through()
        },
        None,
    )
    .unwrap();
    let mut x = [[0.; 2]; 128];
    x[0] = [0.5; 2];
    delay.process(&mut x);
    assert_eq!(x[0], [0.; 2]);
    assert_eq!(x[48], [0.5; 2]);
    assert_eq!(x[96], [0.25; 2]);
}
#[test]
fn validation_rejects_bad_graphs_and_round_trips_new_presets() {
    let preset = Preset {
        schema: 1,
        name: "Generated room".into(),
        settings: populated(),
    };
    let bytes = preset.export(48000).unwrap();
    assert_eq!(Preset::read(&bytes, 48000).unwrap(), preset);
    for bad in [
        br#"{"schema":1,"name":"x","settings":{"script":"file"}}"#.as_slice(),
        br#"{"schema":2,"name":"x","settings":{}}"#,
        br#"{"schema":1,"name":"x","settings":{"patch":[{"op":"run"}]}}"#,
        b"{}",
    ] {
        assert!(Preset::read(bad, 48000).is_err())
    }
    for bad in [
        Parameters {
            gain: f32::NAN,
            ..through()
        },
        Parameters {
            width: 3.,
            ..through()
        },
        Parameters {
            patch: vec![Step::Trim { db: 1. }; 13],
            ..through()
        },
        Parameters {
            correction: Correction::Graphic {
                points: vec![[20., 0.], [10., 0.]],
            },
            ..through()
        },
        Parameters {
            patch: vec![Step::Echo {
                ms: 8.,
                mix: 0.4,
                feedback: 1.,
            }],
            ..through()
        },
    ] {
        assert!(Processor::prepare(48000, bad, None).is_err())
    }
    assert!(Processor::prepare(48000, populated(), None).is_err());
    assert!(Processor::prepare(44100, populated(), Some(&kernel(200))).is_err());
}
#[test]
fn callback_and_swaps_never_allocate_or_free() {
    let ir = kernel(4800);
    let prepared = |p| Update::prepare(48000, p, Some(&ir)).unwrap();
    let (mut tx, mut rx) = stream(prepared(populated()));
    let mut samples = [[0.03, -0.15]; 127];
    for i in 0..5 {
        let mut cfg = populated();
        cfg.equalizer[2] = i as f32;
        cfg.gain = i as f32;
        assert_eq!(tx.send(prepared(cfg)), SendStatus::Ready);
        no_heap(|| {
            for _ in 0..42 {
                rx.process(&mut samples);
            }
            rx.reset();
        });
        assert_eq!(rx.revision(), i + 1);
    }
    samples.fill([0.; 2]);
    for _ in 0..65 {
        rx.process(&mut samples);
        assert!(samples.iter().all(|x| *x == [0.; 2]))
    }
    assert_eq!(rx.latency(), 4096);
    assert_eq!(tx.send(prepared(through())), SendStatus::Ready);
    assert_eq!(tx.send(prepared(populated())), SendStatus::Pending);
    assert_eq!(
        tx.send(prepared(Parameters::default())),
        SendStatus::Pending
    );
    no_heap(|| {
        rx.process(&mut samples);
    });
    assert_eq!(rx.latency(), 0);
    assert_eq!(tx.flush(), SendStatus::Ready);
    no_heap(|| assert!(rx.process(&mut samples).bypass));
    drop(rx);
    assert_eq!(tx.flush(), SendStatus::Detached)
}
#[test]
fn steady_gain_ramps_and_repeated_changes_keep_echo_history() {
    let mut cfg = Parameters {
        patch: vec![Step::Echo {
            ms: 10.,
            mix: 0.5,
            feedback: 0.,
        }],
        ..through()
    };
    let (mut tx, mut rx) = stream(Update::prepare(48000, cfg.clone(), None).unwrap());
    let mut x = [[0.25; 2]; 128];
    rx.process(&mut x);
    cfg.gain = 6.;
    tx.send(Update::prepare(48000, cfg, None).unwrap());
    let mut y = [[0.25; 2]; 500];
    rx.process(&mut y);
    assert!((y[0][0] - x[127][0]).abs() < 0.001);
    assert!(y[298][0] > 0.24);
    assert!(y[352][0] > 0.49);
    tx.send(Update::prepare(44100, through(), None).unwrap());
    rx.process(&mut y);
    assert_eq!(rx.rate(), 44100);
}
#[test]
#[ignore = "run only for an optimized local callback timing check"]
fn callback_cost() {
    let impulse = kernel(48000);
    let (mut tx, mut rx) = stream(Update::prepare(48000, populated(), Some(&impulse)).unwrap());
    let mut times = Vec::with_capacity(4000);
    let mut x = [[0.; 2]; 128];
    for i in 0..4200 {
        for (k, v) in x.iter_mut().enumerate() {
            let t = (k + i * 128) as f32 * 0.042;
            *v = [0.1 * t.sin(), 0.18 * t.cos()];
        }
        if i % 500 == 0 {
            let p = Parameters {
                gain: -((i / 500) as f32),
                ..populated()
            };
            tx.send(Update::prepare(48000, p, Some(&impulse)).unwrap());
        }
        let start = Instant::now();
        let meter = std::hint::black_box(rx.process(std::hint::black_box(&mut x)));
        let elapsed = start.elapsed().as_secs_f64() * 1000.;
        if i >= 200 {
            times.push(elapsed)
        }
        assert_eq!(meter.invalid, 0);
        assert!(meter.output_peak <= 1.0);
    }
    times.sort_by(f64::total_cmp);
    let p99 = times[3959];
    let deadline = 128. / 48.;
    let missed = times.iter().filter(|&&ms| ms > deadline).count();
    println!(
        "4200 blocks including warmup, n=4000, 48 kHz, 128 frames, 1s stereo kernel, graphics EQ, Focus and pitch. p50 {:.4} ms p99 {:.4} ms max {:.4} ms over budget {} deadline {:.4} ms",
        times[1999], p99, times[3999], missed, deadline
    );
    assert!(p99 / deadline < 0.7);
}

#[test]
fn same_voice_model_preserves_history_on_updates_and_new_model_restarts() {
    let mut config = through();
    config.voice.mode = VoiceMode::Mix;
    let prepared = |s: &Parameters| Update::prepare(48000, s.clone(), None).unwrap();
    let (mut tx, mut rx) = stream(prepared(&config));
    let mut initial = [[0.125; 2]; 512];
    assert_eq!(rx.process(&mut initial).latency_frames, 512);
    assert_eq!(initial, [[0.; 2]; 512]);
    config.voice.level = 0.5;
    tx.send(prepared(&config));
    let mut one = [[0.; 2]];
    no_heap(|| {
        rx.process(&mut one);
    });
    assert!((one[0][0] - 0.125).abs() < 0.001);
    config.voice.model = VoiceModel::Focus;
    tx.send(prepared(&config));
    let mut next = [[0.2; 2]; 2048];
    no_heap(|| assert_eq!(rx.process(&mut next).latency_frames, 2048));
    assert_eq!(next, [[0.; 2]; 2048]);
    config.voice.mode = VoiceMode::Off;
    tx.send(prepared(&config));
    no_heap(|| {
        assert_eq!(rx.process(&mut next).latency_frames, 0);
    });
    assert_eq!(next, [[0.; 2]; 2048]);
    config.voice.level = f32::NAN;
    assert!(Processor::prepare(48000, config, None).is_err());
}
