// SPDX-License-Identifier: AGPL-3.0-only
use aurisail_dsp::{Convolver, Correction, Impulse, MAX_TAPS, decibels, graphic_kernel};
use std::f64::consts::TAU;

fn wav(payload: &[u8], bits: u16, channels: u16, float: bool) -> Vec<u8> {
    let stride = bits / 8 * channels;
    let rate = 48000_u32;
    let mut data = b"RIFF".to_vec();
    data.extend((36 + payload.len() as u32).to_le_bytes());
    data.extend(b"WAVEfmt ");
    data.extend(16_u32.to_le_bytes());
    data.extend(if float { 3_u16 } else { 1 }.to_le_bytes());
    data.extend(channels.to_le_bytes());
    data.extend(rate.to_le_bytes());
    data.extend((rate * stride as u32).to_le_bytes());
    data.extend(stride.to_le_bytes());
    data.extend(bits.to_le_bytes());
    data.extend(b"data");
    data.extend((payload.len() as u32).to_le_bytes());
    data.extend(payload);
    data
}
#[test]
fn filter_file_contract_and_truncation() {
    let wav16 = wav(&[0, 64, 0, 192], 16, 2, false);
    let k = Impulse::decode(&wav16, 48000).unwrap();
    assert_eq!(k.samples(), &[[0.5, -0.5]]);
    assert_eq!(
        Impulse::decode(&wav(&[0, 0, 64, 0, 0, 128], 24, 1, false), 48000)
            .unwrap()
            .samples(),
        &[[0.5; 2], [-1.; 2]]
    );
    assert_eq!(
        Impulse::decode(&wav(&[0, 0, 0, 32], 32, 1, false), 48000)
            .unwrap()
            .samples(),
        &[[0.25; 2]]
    );
    assert_eq!(
        Impulse::decode(&wav(&1_f32.to_le_bytes(), 32, 1, true), 48000)
            .unwrap()
            .samples(),
        &[[1.; 2]]
    );
    for i in 0..wav16.len() {
        assert!(Impulse::decode(&wav16[..i], 48000).is_err())
    }
    for i in 0..wav16.len() {
        let mut x = wav16.clone();
        x[i] ^= 0xff;
        if let Ok(ir) = Impulse::decode(&x, 44100) {
            assert!(ir.samples().len() <= MAX_TAPS)
        }
    }
    for invalid in [
        wav(&f32::NAN.to_le_bytes(), 32, 1, true),
        wav(&[0; 4], 32, 1, true),
        wav(&[1, 2], 16, 0, false),
        wav(&[1, 1], 16, 2, false),
        wav(&[1, 1], 8, 1, false),
    ] {
        assert!(Impulse::decode(&invalid, 48000).is_err())
    }
    assert!(Impulse::from_taps(192000, vec![[1.; 2]; MAX_TAPS + 1]).is_err());
    assert!(Impulse::from_taps(48000, vec![[1.; 2]; 70]).is_err());
}
#[test]
fn conversion_preserves_a_centered_impulse_and_timing() {
    let mut samples = vec![[0.; 2]; 1000];
    samples[480] = [0.75, -0.5];
    let ir = Impulse::from_taps(48000, samples).unwrap();
    assert!(ir.same_filter(&ir.convert(48000).unwrap()));
    for rate in [32000, 44100, 96000] {
        let new = ir.convert(rate).unwrap();
        let (peak, _) = new
            .samples()
            .iter()
            .enumerate()
            .max_by(|a, b| a.1[0].total_cmp(&b.1[0]))
            .unwrap();
        assert_eq!(peak, rate as usize / 100);
        assert!((new.samples().iter().map(|x| x[0]).sum::<f32>() - 0.75).abs() < 0.001)
    }
}
#[test]
fn tails_match_direct_convolution_across_every_boundary_and_reset() {
    let mut taps = vec![[0.; 2]; 4103];
    let indexes = [
        0, 5, 127, 128, 129, 255, 256, 799, 1023, 1024, 1025, 2048, 3060, 4096, 4102,
    ];
    for (i, &n) in indexes.iter().enumerate() {
        taps[n] = [0.1 / (1. + i as f32), -0.07]
    }
    let ir = Impulse::from_taps(48000, taps).unwrap();
    let mut effect = Convolver::new(&ir);
    let generated = |n: usize| [(n as f32 * 0.095).sin(), (n as f32 * 0.072).cos()];
    for n in 0..12345 {
        let y = effect.tick(generated(n));
        for (c, &v) in y.iter().enumerate() {
            let expected: f32 = indexes
                .iter()
                .filter(|&&k| k <= n)
                .map(|&k| generated(n - k)[c] * ir.samples()[k][c])
                .sum();
            assert!(
                (v - expected).abs() < 1e-5,
                "frame {n}, channel {c} got {v}, expected {expected}"
            )
        }
    }
    effect.reset();
    for _ in 0..4200 {
        assert_eq!(effect.tick([0.; 2]), [0.; 2]);
    }
}
#[test]
fn minimum_phase_gain_matches_log_interpolation() {
    assert!(graphic_kernel(48000, &Correction::None).unwrap().is_none());
    let config = Correction::Graphic {
        points: vec![
            [20., -3.],
            [100., -6.],
            [1000., 0.],
            [5000., -9.],
            [20000., -4.],
        ],
    };
    let ir = graphic_kernel(48000, &config).unwrap().unwrap();
    for hz in [50., 100., 500., 1000., 5000., 15000.] {
        let (mut re, mut im) = (0., 0.);
        for (i, s) in ir.samples().iter().enumerate() {
            let (a, b) = (TAU * i as f64 * hz / 48000.).sin_cos();
            re += b * s[0] as f64;
            im += a * s[0] as f64;
        }
        let value = decibels(re.hypot(im) as f32);
        assert!(
            (value - config.graphic_db(hz as f32)).abs() < 0.08,
            "measured {value} at {hz}"
        )
    }
}

#[test]
fn rejects_duplicate_payload_and_format_chunks_with_valid_riff_lengths() {
    let source = wav(&[0, 64, 0, 192], 16, 2, false);
    assert!(Impulse::decode(&source, 48000).is_ok());
    for chunk in [&source[12..36], &source[36..]] {
        let mut bytes = source.clone();
        bytes.extend(chunk);
        let len = (bytes.len() - 8) as u32;
        bytes[4..8].copy_from_slice(&len.to_le_bytes());
        assert!(Impulse::decode(&bytes, 48000).is_err());
    }
}
