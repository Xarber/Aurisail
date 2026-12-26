// SPDX-License-Identifier: AGPL-3.0-only
use crate::{AudioResult, Frame, Impulse, Meter, Parameters, Processor};
use rtrb::{Consumer, Producer, PushError, RingBuffer};
use std::mem::replace;

pub struct Update(Box<Processor>);
impl Update {
    pub fn prepare(rate: u32, parameters: Parameters, ir: Option<&Impulse>) -> AudioResult<Self> {
        Ok(Self(Box::new(Processor::prepare(rate, parameters, ir)?)))
    }
}
#[derive(Debug, PartialEq, Eq)]
pub enum SendStatus {
    Ready,
    Pending,
    Detached,
}
/// Control-side owner. Replaces a pending update with the latest settings
/// and reclaims retired graphs. Call flush again when Pending is returned.
pub struct Control {
    send: Producer<Update>,
    receive: Consumer<Update>,
    waiting: Option<Update>,
}
impl Control {
    pub fn send(&mut self, update: Update) -> SendStatus {
        self.waiting = Some(update);
        self.flush()
    }
    pub fn flush(&mut self) -> SendStatus {
        while self.receive.pop().is_ok() {}
        if self.send.is_abandoned() {
            return SendStatus::Detached;
        }
        if let Some(update) = self.waiting.take()
            && let Err(PushError::Full(item)) = self.send.push(update)
        {
            self.waiting = Some(item);
            return SendStatus::Pending;
        }
        SendStatus::Ready
    }
}
/// Audio-side owner. Destroy only once the OS callback has stopped.
pub struct Render {
    running: Update,
    receive: Consumer<Update>,
    retire: Producer<Update>,
    waiting: Option<Update>,
    revision: u64,
}
impl Render {
    pub fn rate(&self) -> u32 {
        self.running.0.rate()
    }
    pub fn latency(&self) -> usize {
        self.running.0.latency()
    }
    pub fn revision(&self) -> u64 {
        self.revision
    }
    pub fn reset(&mut self) {
        self.running.0.reset()
    }
    fn accept(&mut self) {
        if let Some(waiting) = self.waiting.take()
            && let Err(PushError::Full(item)) = self.retire.push(waiting)
        {
            self.waiting = Some(item);
            return;
        }
        if let Ok(mut next) = self.receive.pop() {
            next.0.inherit(&mut self.running.0);
            let old = replace(&mut self.running, next);
            if let Err(PushError::Full(item)) = self.retire.push(old) {
                self.waiting = Some(item)
            }
            self.revision = self.revision.wrapping_add(1)
        }
    }
    pub fn process(&mut self, buffer: &mut [Frame]) -> Meter {
        self.accept();
        self.running.0.process(buffer)
    }
}
pub fn stream(initial: Update) -> (Control, Render) {
    let (send, reader) = RingBuffer::<Update>::new(1);
    let (retire, receive) = RingBuffer::<Update>::new(2);
    (
        Control {
            send,
            receive,
            waiting: None,
        },
        Render {
            running: initial,
            receive: reader,
            retire,
            waiting: None,
            revision: 0,
        },
    )
}
