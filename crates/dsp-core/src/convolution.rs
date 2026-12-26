// SPDX-License-Identifier: AGPL-3.0-only
//! A causal head plus two frequency-domain tails. No allocation during rendering.
use crate::{AudioResult, Correction, Frame, Impulse, check_rate, clean};
use rustfft::{Fft, FftPlanner, num_complex::Complex32 as C};
use std::f32::consts::PI;
use std::sync::Arc;

pub fn graphic_kernel(rate: u32, correction: &Correction) -> AudioResult<Option<Impulse>> {
    check_rate(rate)?;
    correction.validate(rate)?;
    if !matches!(correction, Correction::Graphic { .. }) {
        return Ok(None);
    }
    // Real cepstrum of a symmetric log magnitude spectrum. Keep the
    // causal part to obtain a minimum-phase approximation with no pre-roll.
    let n = if rate > 96000 {
        32768
    } else if rate > 48000 {
        16384
    } else {
        8192
    };
    let mut fft = FftPlanner::<f32>::new();
    let forward = fft.plan_fft_forward(n);
    let inverse = fft.plan_fft_inverse(n);
    let mut spec: Vec<_> = (0..n)
        .map(|i| {
            let hz = i.min(n - i) as f32 * rate as f32 / n as f32;
            C::new(
                correction.graphic_db(hz) * std::f32::consts::LN_10 / 20.,
                0.,
            )
        })
        .collect();
    inverse.process(&mut spec);
    for (i, c) in spec.iter_mut().enumerate() {
        c.im = 0.;
        c.re *= if i == 0 || i == n / 2 {
            1.
        } else if i < n / 2 {
            2.
        } else {
            0.
        } / n as f32;
    }
    forward.process(&mut spec);
    for c in &mut spec {
        *c = c.exp()
    }
    inverse.process(&mut spec);
    let taps = spec[..n / 2]
        .iter()
        .enumerate()
        .map(|(i, c)| {
            let taper = (i as f32 / (n / 2) as f32 * 4. - 3.).max(0.);
            let window = 0.5 + 0.5 * (PI * taper).cos();
            [c.re * window / (n as f32); 2]
        })
        .collect();
    Ok(Some(Impulse::from_taps(rate, taps)?))
}

struct Channel {
    filters: Vec<C>,
    history: Vec<C>,
    overlap: Vec<f32>,
}
struct Tail {
    chunk: Vec<Frame>,
    next: Vec<Frame>,
    cursor: usize,
    head: usize,
    partitions: usize,
    valid: usize,
    channels: [Channel; 2],
    temp: Vec<C>,
    scratch: Vec<C>,
    forward: Arc<dyn Fft<f32>>,
    inverse: Arc<dyn Fft<f32>>,
}
impl Tail {
    fn new(kernel: &[Frame], block: usize, planner: &mut FftPlanner<f32>) -> Self {
        let n = block * 2;
        let forward = planner.plan_fft_forward(n);
        let inverse = planner.plan_fft_inverse(n);
        let mut temp = vec![C::default(); n];
        let partitions = kernel.len().div_ceil(block);
        let mut scratch = vec![
            C::default();
            forward
                .get_inplace_scratch_len()
                .max(inverse.get_inplace_scratch_len())
        ];
        let channels = std::array::from_fn(|ch| {
            let len = partitions * (block + 1);
            let mut filters = Vec::with_capacity(len);
            for part in kernel.chunks(block) {
                temp.fill(C::default());
                for (to, from) in temp.iter_mut().zip(part) {
                    to.re = from[ch] / n as f32
                }
                forward.process_with_scratch(&mut temp, &mut scratch);
                filters.extend_from_slice(&temp[..=block]);
            }
            Channel {
                filters,
                history: vec![C::default(); len],
                overlap: vec![0.; block],
            }
        });
        Self {
            cursor: 0,
            head: 0,
            partitions,
            valid: 0,
            channels,
            forward,
            inverse,
            temp,
            scratch,
            chunk: vec![[0.; 2]; block],
            next: vec![[0.; 2]; block],
        }
    }
    fn reset(&mut self) {
        self.head = 0;
        self.valid = 0;
        self.cursor = 0;
        self.chunk.fill([0.; 2]);
        self.next.fill([0.; 2]);
        for c in &mut self.channels {
            // Old spectra remain inaccessible until individually replaced.
            c.overlap.fill(0.)
        }
    }
    fn tick(&mut self, sample: Frame) -> Frame {
        let output = self.next[self.cursor];
        self.chunk[self.cursor] = sample;
        self.cursor += 1;
        if self.cursor == self.chunk.len() {
            self.cursor = 0;
            self.process_block();
        }
        output
    }
    fn process_block(&mut self) {
        let block = self.chunk.len();
        let bins = block + 1;
        self.valid = (self.valid + 1).min(self.partitions);
        let temp = &mut self.temp;
        for (index, ch) in self.channels.iter_mut().enumerate() {
            temp.fill(C::default());
            for (to, from) in temp.iter_mut().zip(&self.chunk) {
                to.re = from[index]
            }
            self.forward.process_with_scratch(temp, &mut self.scratch);
            let start = self.head * bins;
            ch.history[start..start + bins].copy_from_slice(&temp[..bins]);
            temp.fill(C::default());
            let mut current = self.head;
            for filter in ch.filters.chunks_exact(bins).take(self.valid) {
                let offset = current * bins;
                let segment = &ch.history[offset..offset + bins];
                for ((dst, x), h) in temp[..bins].iter_mut().zip(segment).zip(filter) {
                    *dst += *x * *h;
                }
                current = if current == 0 {
                    self.partitions - 1
                } else {
                    current - 1
                };
            }
            for k in 1..block {
                temp[2 * block - k] = temp[k].conj()
            }
            self.inverse.process_with_scratch(temp, &mut self.scratch);
            for k in 0..block {
                self.next[k][index] = temp[k].re + ch.overlap[k];
                ch.overlap[k] = temp[k + block].re;
            }
        }
        self.head = (self.head + 1) % self.partitions;
    }
}
const HEAD: usize = 128;
const LONG: usize = 1024;
pub struct Convolver {
    impulse: Impulse,
    direct: Box<[Frame]>,
    cursor: usize,
    tails: Vec<Tail>,
}
impl Convolver {
    pub fn new(impulse: &Impulse) -> Self {
        let taps = impulse.samples();
        let mut planner = FftPlanner::new();
        let mut tails = Vec::with_capacity(2);
        if taps.len() > HEAD {
            tails.push(Tail::new(
                &taps[HEAD..LONG.min(taps.len())],
                HEAD,
                &mut planner,
            ))
        }
        if taps.len() > LONG {
            tails.push(Tail::new(&taps[LONG..], LONG, &mut planner))
        }
        Self {
            impulse: impulse.clone(),
            direct: vec![[0.; 2]; 2 * HEAD].into_boxed_slice(),
            cursor: 0,
            tails,
        }
    }
    pub fn impulse(&self) -> &Impulse {
        &self.impulse
    }
    pub fn reset(&mut self) {
        self.cursor = 0;
        self.direct.fill([0.; 2]);
        for tail in &mut self.tails {
            tail.reset()
        }
    }
    pub fn tick(&mut self, frame: Frame) -> Frame {
        let x = frame.map(clean);
        self.cursor = (self.cursor + HEAD - 1) % HEAD;
        self.direct[self.cursor] = x;
        self.direct[self.cursor + HEAD] = x;
        let mut result = [0.; 2];
        let direct = &self.direct[self.cursor..self.cursor + HEAD];
        for (s, k) in direct.iter().zip(self.impulse.samples()) {
            result[0] += s[0] * k[0];
            result[1] += s[1] * k[1];
        }
        for tail in &mut self.tails {
            let part = tail.tick(x);
            result[0] += part[0];
            result[1] += part[1];
        }
        result.map(clean)
    }
}
