// SPDX-License-Identifier: AGPL-3.0-only
//! A single-purpose same-user socket for a Shortcuts "Run Shell Script" action.
//! Only enabled during an active, explicitly armed session.
use crate::{Action, Result};
use std::{
    fs::{self, DirBuilder, File},
    os::unix::{
        fs::{DirBuilderExt, FileTypeExt, MetadataExt},
        net::UnixDatagram,
    },
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const OFF: &str = "Local transport commands are unavailable. Enable them for active playback.";
const USAGE: &str = "Expected --transport play, pause, toggle, next or previous.";
fn action(word: &str) -> Option<Action> {
    Some(match word {
        "play" => Action::Play,
        "pause" => Action::Pause,
        "toggle" => Action::Toggle,
        "next" => Action::Next,
        "previous" => Action::Previous,
        _ => return None,
    })
}
fn root() -> Result<PathBuf> {
    let path = std::env::home_dir()
        .ok_or(OFF)?
        .join("Library/Caches/io.github.xarber.aurisail.shortcuts");
    if !path.is_absolute() || path.join("control").as_os_str().as_encoded_bytes().len() >= 104 {
        return Err(OFF);
    }
    Ok(path)
}
fn private(dir: &Path) -> bool {
    let Some(parent) = dir.parent() else {
        return false;
    };
    let Ok(owner) = fs::metadata(parent) else {
        return false;
    };
    fs::symlink_metadata(dir)
        .is_ok_and(|s| s.is_dir() && s.mode() & 0o077 == 0 && s.uid() == owner.uid())
}
fn now() -> Result<u128> {
    Ok(SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| OFF)?
        .as_millis())
}
fn deliver(dir: &Path, word: &str, time: u128) -> Result<()> {
    action(word).ok_or(USAGE)?;
    if !private(dir) {
        return Err(OFF);
    }
    let packet = format!("{time}:{word}");
    let peer = UnixDatagram::unbound().map_err(|_| OFF)?;
    peer.set_write_timeout(Some(Duration::from_millis(250)))
        .map_err(|_| OFF)?;
    peer.send_to(packet.as_bytes(), dir.join("control"))
        .map_err(|_| OFF)?;
    Ok(())
}
pub fn send(args: &[String]) -> Result<()> {
    match args {
        [flag, word] if flag == "--transport" => deliver(&root()?, word, now()?),
        _ => Err(USAGE),
    }
}
pub struct Listener {
    path: PathBuf,
    socket: UnixDatagram,
    _exclusive: File,
}
impl Listener {
    pub fn enable() -> Result<Self> {
        Self::open(&root()?)
    }
    fn open(dir: &Path) -> Result<Self> {
        if let Err(e) = DirBuilder::new().mode(0o700).create(dir)
            && e.kind() != std::io::ErrorKind::AlreadyExists
        {
            return Err(OFF);
        }
        if !private(dir) {
            return Err(OFF);
        }
        let exclusive = File::options()
            .write(true)
            .create(true)
            .truncate(false)
            .open(dir.join("owner"))
            .map_err(|_| OFF)?;
        exclusive.try_lock().map_err(|_| OFF)?;
        let path = dir.join("control");
        if let Ok(stat) = fs::symlink_metadata(&path) {
            if !stat.file_type().is_socket() {
                return Err(OFF);
            }
            fs::remove_file(&path).map_err(|_| OFF)?;
        }
        let socket = UnixDatagram::bind(&path).map_err(|_| OFF)?;
        socket.set_nonblocking(true).map_err(|_| OFF)?;
        Ok(Self {
            path,
            socket,
            _exclusive: exclusive,
        })
    }
    pub fn read(&self) -> Option<Action> {
        let mut bytes = [0u8; 40];
        let count = self.socket.recv(&mut bytes).ok()?;
        if count == bytes.len() {
            return None;
        }
        let (when, word) = std::str::from_utf8(&bytes[..count]).ok()?.split_once(':')?;
        let age = now().ok()?.checked_sub(when.parse::<u128>().ok()?)?;
        if age > 1200 {
            return None;
        }
        action(word)
    }
}
impl Drop for Listener {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.path);
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn short_lived_local_commands_only() {
        let dir =
            std::env::temp_dir().join(format!("aur-{}-{}", std::process::id(), now().unwrap()));
        assert!(deliver(&dir, "next", 1).is_err());
        let client = Listener::open(&dir).unwrap();
        assert!(Listener::open(&dir).is_err());
        assert_eq!(client.read(), None);
        assert_eq!(deliver(&dir, "next\nquit", 1), Err(USAGE));
        deliver(&dir, "toggle", 1).unwrap();
        assert_eq!(client.read(), None);
        deliver(&dir, "next", now().unwrap()).unwrap();
        assert_eq!(client.read(), Some(Action::Next));
        drop(client);
        assert!(deliver(&dir, "next", now().unwrap()).is_err());
        fs::write(dir.join("control"), b"occupied").unwrap();
        assert!(Listener::open(&dir).is_err());
        assert_eq!(fs::read(dir.join("control")).unwrap(), b"occupied");
        fs::remove_dir_all(dir).unwrap();
    }
}
