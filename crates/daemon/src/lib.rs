// SPDX-License-Identifier: AGPL-3.0-only
//! A private control thread. This crate never opens a listening socket.
#![forbid(unsafe_code)]
mod hardware;
mod profiles;
mod protocol;
mod session;
pub type Result<T> = std::result::Result<T, &'static str>;
use hardware::{Device, System};
pub use profiles::Saved;
pub use protocol::{Choice, Consent, Filter, Reply, Request};
use session::State;
use std::{
    path::PathBuf,
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
        mpsc::{self, RecvTimeoutError, SyncSender},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};

enum Task {
    Command(Request),
    Confirm(u32, bool),
    Release,
}
struct Job {
    task: Task,
    deadline: Instant,
    sender: SyncSender<Result<Reply>>,
}
const TIMEOUT: &str = "The audio control thread did not respond in time.";
const BUSY: &str = "The audio control queue is busy. Please retry.";
const STOPPED: &str = "The audio service is off.";

pub struct Desk {
    thread: Option<JoinHandle<()>>,
    sender: Option<SyncSender<Job>>,
    closing: Arc<AtomicBool>,
}
impl Desk {
    pub fn spawn(local_data: Option<PathBuf>) -> Result<Self> {
        Self::start(local_data, System)
    }
    fn start(local_data: Option<PathBuf>, driver: impl Device + Send + 'static) -> Result<Self> {
        let (sender, receiver) = mpsc::sync_channel::<Job>(6);
        let closing = Arc::new(AtomicBool::new(false));
        let flag = closing.clone();
        let thread = thread::Builder::new()
            .name("aurisail-local".into())
            .spawn(move || {
                let mut state = State::new(Box::new(driver), local_data);
                loop {
                    let next = receiver.recv_timeout(state.interval());
                    if flag.load(Ordering::Acquire) {
                        break;
                    }
                    state.tick(Instant::now());
                    let job = match next {
                        Err(RecvTimeoutError::Disconnected) => break,
                        Err(RecvTimeoutError::Timeout) => continue,
                        Ok(job) => job,
                    };
                    if Instant::now() >= job.deadline
                        && !matches!(
                            job.task,
                            Task::Command(Request::Stop { .. }) | Task::Release
                        )
                    {
                        let _ = job.sender.send(Err(TIMEOUT));
                        continue;
                    }
                    let reply = match job.task {
                        Task::Command(cmd) => state.apply(cmd),
                        Task::Confirm(ticket, ok) => state.confirm(ticket, ok),
                        Task::Release => state.shutdown().map(|()| Reply::Done),
                    };
                    let opens = matches!(reply, Ok(Reply::Ready { .. } | Reply::Confirm(_)));
                    if job.sender.send(reply).is_err() && opens {
                        let _ = state.shutdown();
                    }
                }
            })
            .map_err(|_| STOPPED)?;
        Ok(Self {
            thread: Some(thread),
            sender: Some(sender),
            closing,
        })
    }
    fn call(&self, task: Task) -> Result<Reply> {
        let (sender, reply) = mpsc::sync_channel(0);
        let timeout = if matches!(task, Task::Confirm(..)) {
            Duration::from_secs(30)
        } else {
            Duration::from_secs(10)
        };
        let job = Job {
            sender,
            task,
            deadline: Instant::now() + timeout,
        };
        self.sender
            .as_ref()
            .ok_or(STOPPED)?
            .try_send(job)
            .map_err(|e| match e {
                mpsc::TrySendError::Full(_) => BUSY,
                mpsc::TrySendError::Disconnected(_) => STOPPED,
            })?;
        reply.recv_timeout(timeout).map_err(|_| TIMEOUT)?
    }
    /// Run off the UI thread. Only the local, trusted host may present a native
    /// prompt and supply this callback. No webview command can approve a ticket.
    pub fn dispatch(
        &self,
        command: Request,
        approve: impl FnOnce(&Consent) -> bool,
    ) -> Result<Reply> {
        match self.call(Task::Command(command))? {
            Reply::Confirm(prompt) => {
                let allowed = approve(&prompt);
                self.call(Task::Confirm(prompt.ticket, allowed))
            }
            reply => Ok(reply),
        }
    }
    /// Release all state when the local controller window reloads or closes.
    pub fn release(&self) -> Result<()> {
        self.call(Task::Release).map(|_| ())
    }
}
impl Drop for Desk {
    fn drop(&mut self) {
        self.closing.store(true, Ordering::Release);
        self.sender.take();
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}
#[cfg(test)]
mod tests;
