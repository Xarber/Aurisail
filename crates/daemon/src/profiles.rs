// SPDX-License-Identifier: AGPL-3.0-only
use crate::Result;
use aurisail_audio_io::{Endpoint, Role};
use aurisail_dsp::Preset;
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{fs, path::Path, time::Duration};

const STORE: &str = "The output profile database is unavailable. Your controls are still usable.";
const CONFLICT: &str = "This profile changed elsewhere. Load the latest version first.";
const INVALID: &str = "This entry is damaged or incompatible with this output.";
const VERSION: &str = "These profiles need a newer version of Aurisail.";
fn store_err<T>(_: T) -> &'static str {
    STORE
}

#[derive(Debug, Clone, Serialize)]
pub struct Saved {
    pub revision: String,
    pub preset: Preset,
}
pub struct Profiles(Connection);

fn device(endpoint: &Endpoint) -> Result<String> {
    if endpoint.kind != Role::Output {
        return Err("Select an output first.");
    }
    // PipeWire serials identify a live object but can change after server restart.
    let key = if let Some(value) = endpoint.key.strip_prefix("pw-output:") {
        let (_, name) = value
            .split_once('/')
            .filter(|(_, name)| !name.is_empty())
            .ok_or(INVALID)?;
        format!("pw-output:{name}")
    } else {
        endpoint.key.clone()
    };
    Ok(revision(format!("aurisail.output.v1\0{key}").as_bytes()))
}
fn revision(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut buffer = String::with_capacity(64);
    for byte in Sha256::digest(bytes) {
        write!(buffer, "{byte:02x}").expect("writing to a String");
    }
    buffer
}

fn read(db: &Connection, key: &str) -> Result<Option<Vec<u8>>> {
    db.query_row(
        "SELECT CASE WHEN length(body) <= 131072 THEN body END FROM profiles WHERE device=?1",
        [key],
        |row| row.get::<_, Vec<u8>>(0),
    )
    .optional()
    .map_err(store_err)
}
impl Profiles {
    pub fn open(root: &Path) -> Result<Self> {
        let dir = root.join("audio");
        let mut builder = fs::DirBuilder::new();
        #[cfg(unix)]
        {
            use std::os::unix::fs::DirBuilderExt;
            builder.mode(0o700);
        }
        builder.recursive(true).create(&dir).map_err(store_err)?;
        if dir.is_symlink() || !dir.is_dir() {
            return Err(STORE);
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if fs::metadata(&dir).map_err(store_err)?.permissions().mode() & 0o077 != 0 {
                return Err(STORE);
            }
        }
        // Resolve OS aliases above the app directory (e.g. /var on macOS).
        // Keep the profile directory and database under SQLite's no-follow rule.
        let path = root
            .canonicalize()
            .map_err(store_err)?
            .join("audio")
            .join("profiles.sqlite3");
        let flags = OpenFlags::SQLITE_OPEN_CREATE
            | OpenFlags::SQLITE_OPEN_READ_WRITE
            | OpenFlags::SQLITE_OPEN_NOFOLLOW
            | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        Self::init(Connection::open_with_flags(path, flags).map_err(store_err)?)
    }
    fn init(mut db: Connection) -> Result<Self> {
        db.busy_timeout(Duration::from_millis(250))
            .map_err(store_err)?;
        db.execute_batch(
            "PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON; PRAGMA synchronous=FULL;",
        )
        .map_err(store_err)?;
        let tx = db
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(store_err)?;
        let version: i64 = tx
            .query_row("PRAGMA user_version", [], |row| row.get(0))
            .map_err(store_err)?;
        match version {
            0 => {
                let tables: i64 = tx
                    .query_row(
                        "SELECT COUNT(*) FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'",
                        [],
                        |row| row.get(0),
                    )
                    .map_err(store_err)?;
                if tables != 0 {
                    return Err(STORE);
                }
                tx.execute_batch(
                    "CREATE TABLE profiles(
                      device TEXT PRIMARY KEY NOT NULL CHECK(length(device)=64),
                      body BLOB NOT NULL CHECK(length(body) BETWEEN 1 AND 131072)
                   ) STRICT;
                   PRAGMA user_version=1;",
                )
                .map_err(store_err)?;
            }
            1 => {
                tx.prepare("SELECT device,body FROM profiles LIMIT 0")
                    .map_err(store_err)?;
            }
            _ => return Err(VERSION),
        }
        tx.commit().map_err(store_err)?;
        Ok(Self(db))
    }
    pub fn get(&self, endpoint: &Endpoint) -> Result<Option<Saved>> {
        let Some(data) = read(&self.0, &device(endpoint)?)? else {
            return Ok(None);
        };
        let preset = Preset::read(&data, endpoint.rate).map_err(|_| INVALID)?;
        if preset.settings.enabled || preset.settings.convolution != 0.0 {
            return Err(INVALID);
        }
        Ok(Some(Saved {
            revision: revision(&data),
            preset,
        }))
    }
    pub fn change(
        &mut self,
        endpoint: &Endpoint,
        expected: Option<String>,
        preset: Option<Preset>,
    ) -> Result<Option<Saved>> {
        let key = device(endpoint)?;
        let prepared = if let Some(mut preset) = preset {
            preset.settings.enabled = false;
            preset.settings.convolution = 0.;
            let bytes = preset.export(endpoint.rate)?;
            if bytes.len() > 131072 {
                return Err("Profile is too large.");
            }
            Some((
                Saved {
                    revision: revision(&bytes),
                    preset,
                },
                bytes,
            ))
        } else {
            None
        };
        let tx = self
            .0
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(store_err)?;
        let found = read(&tx, &key)?;
        if found.as_deref().map(revision) != expected {
            return Err(CONFLICT);
        }
        let result = match prepared {
            Some((saved, bytes)) => {
                if found.is_none() {
                    let count: i64 = tx
                        .query_row("SELECT COUNT(*) FROM profiles", [], |r| r.get(0))
                        .map_err(store_err)?;
                    if count >= 64 {
                        return Err("Remove an unused profile before adding another.");
                    }
                }
                tx.execute(
                    "INSERT INTO profiles(device,body) VALUES(?1,?2)
                     ON CONFLICT(device) DO UPDATE SET body=excluded.body",
                    (&key, &bytes),
                )
                .map_err(store_err)?;
                Some(saved)
            }
            None => {
                if found.is_none() {
                    return Err(CONFLICT);
                }
                tx.execute("DELETE FROM profiles WHERE device=?1", [&key])
                    .map_err(store_err)?;
                None
            }
        };
        tx.commit().map_err(store_err)?;
        Ok(result)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    use aurisail_dsp::Parameters;

    fn output(key: &str) -> Endpoint {
        Endpoint {
            key: key.into(),
            label: "Private headphones".into(),
            kind: Role::Output,
            rate: 48000,
        }
    }
    fn preset() -> Preset {
        Preset {
            schema: 1,
            name: "Library".into(),
            settings: Parameters {
                enabled: true,
                convolution: 1.,
                bass: 2.,
                ..Default::default()
            },
        }
    }
    #[test]
    fn protected_local_restart_and_conflict() {
        let root = std::env::temp_dir().join(format!(
            "aurisail-store-{}-{:x}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let a = output("pw-output:1/alsa:private-identity");
        let alias = output("pw-output:44/alsa:private-identity");
        let b = output("pw-output:1/alsa:other");
        {
            let mut first = Profiles::open(&root).unwrap();
            assert!(first.get(&a).unwrap().is_none());
            let saved = first.change(&a, None, Some(preset())).unwrap().unwrap();
            assert!(!saved.preset.settings.enabled);
            assert_eq!(saved.preset.settings.convolution, 0.);
            let mut second = Profiles::open(&root).unwrap();
            assert_eq!(
                second.get(&alias).unwrap().unwrap().revision,
                saved.revision
            );
            assert!(second.get(&b).unwrap().is_none());
            assert_eq!(
                second.change(&a, None, Some(preset())).unwrap_err(),
                CONFLICT
            );
            let mut edited = preset();
            edited.name = "Quiet".into();
            second
                .change(&a, Some(saved.revision.clone()), Some(edited))
                .unwrap();
            assert_eq!(
                first.change(&a, Some(saved.revision), None).unwrap_err(),
                CONFLICT
            );
        }
        let disk = fs::read(root.join("audio/profiles.sqlite3")).unwrap();
        let contents = String::from_utf8_lossy(&disk);
        assert!(!contents.contains("private-identity") && !contents.contains(&a.label));
        {
            let mut third = Profiles::open(&root).unwrap();
            let saved = third.get(&a).unwrap().unwrap();
            assert_eq!(saved.preset.name, "Quiet");
            third.change(&a, Some(saved.revision), None).unwrap();
            assert!(third.get(&a).unwrap().is_none());
        }
        fs::remove_dir_all(&root).unwrap();
    }
    #[test]
    fn unknown_database_and_corruption_are_not_migrated_or_applied() {
        for ddl in ["PRAGMA user_version=2", "CREATE TABLE other(id)"] {
            let db = Connection::open_in_memory().unwrap();
            db.execute_batch(ddl).unwrap();
            assert!(Profiles::init(db).is_err());
        }
        let mut db = Profiles::init(Connection::open_in_memory().unwrap()).unwrap();
        let mut out = output("out:1");
        db.0.execute(
            "INSERT INTO profiles VALUES(?1,X'FF')",
            [device(&out).unwrap()],
        )
        .unwrap();
        assert_eq!(db.get(&out).unwrap_err(), INVALID);
        out.kind = Role::Application;
        assert!(db.change(&out, None, Some(preset())).is_err());
        let mut bad = preset();
        bad.settings.gain = 99.;
        assert!(db.change(&output("out:2"), None, Some(bad)).is_err());
    }
}
