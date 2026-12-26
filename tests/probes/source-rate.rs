// SPDX-License-Identifier: AGPL-3.0-only
// A deterministic queue simulation, no real audio. The live producer and DAC
// each advance 10 ms a tick. The stretcher reads a variable number of frames.
fn first_failure(speed_percent: i64, input_percent: i64) -> Option<(u32, i64)> {
    let mut buffered = 24_000;
    for tick in 1..=60_000 {
        buffered += 480 * (input_percent - speed_percent) / 100;
        if !(0..=48_000).contains(&buffered) {
            return Some((tick * 10, buffered));
        }
    }
    None
}

#[test]
fn fixed_tap_runs_dry_or_overflows() {
    assert_eq!(first_failure(125, 100), Some((2010, -120)));
    assert_eq!(first_failure(75, 100), Some((2010, 48120)));
}
#[test]
fn actual_rate_control_balances_production() {
    for s in [50, 75, 100, 125, 150, 200] {
        assert_eq!(first_failure(s, s), None);
    }
}
#[test]
fn generated_impulse_has_a_known_processing_delay() {
    let mut delay = [0.0_f32; 96];
    let mut energy = 0.0;
    for n in 0..48_000 {
        let signal = if n == 0 { 0.75 } else { 0.0 };
        let processed = std::mem::replace(&mut delay[n % 96], signal) * 0.5;
        if processed != 0.0 { assert_eq!(n, 96); }
        energy += processed * processed;
    }
    assert_eq!(energy, 0.375 * 0.375);
}
