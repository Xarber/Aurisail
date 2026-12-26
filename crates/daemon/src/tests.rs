// SPDX-License-Identifier: AGPL-3.0-only
use super::*;
use Request::*;
use aurisail_audio_io::{Endpoint, Reading, Role, Selection};
use aurisail_dsp::{Impulse, Parameters};
use hardware::Running;
use std::sync::atomic::AtomicU32;

#[derive(Clone, Default)]
struct Sim {
    attached: Arc<AtomicBool>,
    updated: Arc<AtomicU32>,
    stops: Arc<AtomicU32>,
    failed: Arc<AtomicBool>,
    analysis: Arc<AtomicBool>,
}
impl Device for Sim {
    fn scan(&self) -> Result<Vec<Endpoint>> {
        Ok(vec![
            Endpoint {
                key: "secret-source".into(),
                label: "App".into(),
                kind: Role::Cable,
                rate: 48000,
            },
            Endpoint {
                key: "secret-device".into(),
                label: "Headphones".into(),
                kind: Role::Output,
                rate: 48000,
            },
            Endpoint {
                key: "other".into(),
                label: "Speakers".into(),
                kind: Role::Output,
                rate: 44100,
            },
        ])
    }
    fn attach(
        &self,
        choice: Selection<'_>,
        settings: Parameters,
        filter: Option<&Impulse>,
    ) -> Result<Box<dyn Running>> {
        assert!(choice.authorized && choice.isolated && settings.enabled && filter.is_none());
        assert_eq!(choice.output.key, "secret-device");
        self.attached.store(true, Ordering::Release);
        self.analysis.store(choice.analysis, Ordering::Release);
        Ok(Box::new(self.clone()))
    }
}
impl Running for Sim {
    fn poll(&mut self) -> Result<Option<Reading>> {
        if self.failed.load(Ordering::Acquire) {
            Err("Lost output")
        } else {
            Ok(Some(Reading::default()))
        }
    }
    fn update(&mut self, p: Parameters, _: Option<&Impulse>) -> Result<bool> {
        assert!(p.enabled);
        self.updated.fetch_add(1, Ordering::Relaxed);
        Ok(true)
    }
    fn reset(&mut self) -> Result<()> {
        Ok(())
    }
    fn revoke(&mut self) -> Result<()> {
        self.analysis.store(false, Ordering::Release);
        Ok(())
    }
    fn stop(&mut self) -> Result<()> {
        self.attached.store(false, Ordering::Release);
        self.stops.fetch_add(1, Ordering::Relaxed);
        Ok(())
    }
}

fn begin(list: u32) -> Request {
    Begin {
        list,
        source: 0,
        output: 1,
        authorized: true,
        isolated: true,
        analysis: true,
        audio: Box::default(),
        filter: Filter::Keep {},
    }
}
fn scan(s: &mut State) -> u32 {
    let reply = s.apply(Scan {}).unwrap();
    let json = serde_json::to_string(&reply).unwrap();
    assert!(!json.contains("secret-") && json.contains("Headphones"));
    match reply {
        Reply::Devices { list, .. } => list,
        _ => panic!(),
    }
}
fn start(s: &mut State, session: u32) {
    let Ok(Reply::Confirm(prompt)) = s.apply(begin(session)) else {
        panic!()
    };
    assert!(matches!(
        s.confirm(prompt.ticket, true),
        Ok(Reply::Ready { rate: 48000, .. })
    ));
    assert!(s.confirm(prompt.ticket, true).is_err());
}
#[test]
fn rejects_stale_identity_permissions_and_expiry() {
    let sim = Sim::default();
    let mut s = State::new(Box::new(sim.clone()), None);
    let expired = scan(&mut s);
    let list = scan(&mut s);
    assert!(s.apply(begin(expired)).is_err());
    for (field, v) in [("source", 1), ("output", 0), ("output", 2)] {
        let req=serde_json::from_value(serde_json::json!({"op":"begin","list":list,"source":0,"output":1,"authorized":true,"isolated":true,"analysis":false,"audio":{},(field):v})).unwrap();
        assert!(s.apply(req).is_err());
    }
    for (authorized, isolated) in [(true, false), (false, true)] {
        assert!(
            s.apply(Begin {
                list,
                source: 0,
                output: 1,
                authorized,
                isolated,
                analysis: false,
                audio: Box::default(),
                filter: Filter::Keep {}
            })
            .is_err()
        );
    }
    let Reply::Confirm(prompt) = s.apply(begin(list)).unwrap() else {
        panic!()
    };
    assert!(
        serde_json::to_string(&Reply::Confirm(Consent {
            source: String::new(),
            output: String::new(),
            ticket: 1,
            rate: 48000,
            cable: false,
            analysis: false
        }))
        .is_err()
    );
    assert!(s.apply(Scan {}).is_err());
    s.apply(Stop { session: list }).unwrap();
    assert!(s.confirm(prompt.ticket, true).is_err());
    let list = scan(&mut s);
    let Reply::Confirm(prompt) = s.apply(begin(list)).unwrap() else {
        panic!()
    };
    s.tick(Instant::now() + Duration::from_secs(100));
    assert!(s.confirm(prompt.ticket, true).is_err());
    assert!(s.apply(begin(list)).is_err());
    assert!(!sim.attached.load(Ordering::Acquire));
}

#[test]
fn pending_settings_order_heartbeat_and_device_loss() {
    let sim = Sim::default();
    let mut s = State::new(Box::new(sim.clone()), None);
    let session = scan(&mut s);
    start(&mut s, session);
    assert!(s.apply(Scan {}).is_err());
    let adjust = |order| Adjust {
        session,
        order,
        audio: Box::default(),
        filter: Filter::Keep {},
    };
    assert!(matches!(
        s.apply(adjust(7)),
        Ok(Reply::Updated { pending: true })
    ));
    assert!(s.apply(adjust(6)).is_err());
    assert!(s.apply(adjust(7)).is_err());
    assert_eq!(sim.updated.load(Ordering::Relaxed), 1);
    assert!(
        s.apply(Adjust {
            session,
            order: 8,
            audio: Box::new(Parameters {
                convolution: 0.1,
                ..Default::default()
            }),
            filter: Filter::Clear {}
        })
        .is_err()
    );
    assert!(
        s.apply(Adjust {
            session,
            order: 9,
            audio: Box::default(),
            filter: Filter::Load {
                wav: "not valid".into()
            }
        })
        .is_err()
    );
    s.tick(Instant::now());
    assert!(matches!(
        s.apply(Inspect { session }),
        Ok(Reply::Status { reading: Some(_) })
    ));
    s.apply(Reset { session }).unwrap();
    assert!(s.apply(RevokeAnalysis { session }).is_ok());
    assert!(!sim.analysis.load(Ordering::Acquire));
    assert!(matches!(
        s.apply(Inspect { session }),
        Ok(Reply::Status { reading: None })
    ));
    s.tick(Instant::now() + Duration::from_secs(21));
    assert!(
        s.apply(Inspect { session })
            .unwrap_err()
            .contains("disconnected")
    );
    let fresh = scan(&mut s);
    start(&mut s, fresh);
    s.apply(Stop { session }).unwrap();
    assert!(sim.attached.load(Ordering::Acquire));
    sim.failed.store(true, Ordering::Release);
    s.tick(Instant::now());
    assert_eq!(
        s.apply(Inspect { session: fresh }).unwrap_err(),
        "Lost output"
    );
    assert_eq!(sim.stops.load(Ordering::Relaxed), 2);
}

#[test]
fn local_native_confirmation_cannot_be_forged_and_does_not_block_control() {
    for raw in [
        r#"{"op":"confirm","ticket":1,"allow":true}"#,
        r#"{"op":"scan","audio":[]}"#,
        r#"{"op":"inspect","session":1,"source":"all"}"#,
    ] {
        assert!(serde_json::from_str::<Request>(raw).is_err(), "{raw}");
    }
    let sim = Sim::default();
    {
        let desk = Desk::start(None, sim.clone()).unwrap();
        let Reply::Devices { list, .. } = desk.dispatch(Scan {}, |_| panic!()).unwrap() else {
            panic!()
        };
        assert!(
            desk.dispatch(begin(list), |prompt| {
                assert!(prompt.disclosure().contains("Headphones"));
                assert!(desk.dispatch(Scan {}, |_| panic!()).is_err());
                false
            })
            .is_err()
        );
        assert!(!sim.attached.load(Ordering::Acquire));
        assert!(
            desk.dispatch(begin(list), |_| {
                desk.release().unwrap();
                true
            })
            .is_err()
        );
        let Reply::Devices { list, .. } = desk.dispatch(Scan {}, |_| panic!()).unwrap() else {
            panic!()
        };
        assert!(matches!(
            desk.dispatch(begin(list), |_| true),
            Ok(Reply::Ready { .. })
        ));
        assert!(sim.attached.load(Ordering::Acquire));
    }
    assert_eq!(sim.stops.load(Ordering::Relaxed), 1);
    assert!(!sim.attached.load(Ordering::Acquire));
}

#[test]
fn filters_only_accept_a_bounded_impulse_and_clear_after_use() {
    use base64::prelude::{BASE64_STANDARD, Engine as _};
    let mut wav=Vec::from(b"RIFF\x26\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x80\xbb\0\0\0\x77\x01\0\x02\0\x10\0data\x02\0\0\0\xff\x3f" as &[u8]);
    let params = Parameters {
        convolution: 0.5,
        ..Default::default()
    };
    let impulse = Filter::Load {
        wav: BASE64_STANDARD.encode(&wav),
    }
    .apply(None, 48000, &params)
    .unwrap()
    .unwrap();
    assert_eq!(impulse.samples().len(), 1);
    let cloned = Filter::Keep {}
        .apply(Some(&impulse), 48000, &params)
        .unwrap()
        .unwrap();
    assert!(cloned.same_filter(&impulse));
    assert!(
        Filter::Clear {}
            .apply(Some(&impulse), 48000, &Parameters::default())
            .unwrap()
            .is_none()
    );
    wav[0] = 0;
    assert!(
        Filter::Load {
            wav: BASE64_STANDARD.encode(&wav)
        }
        .apply(None, 48000, &params)
        .is_err()
    );
    assert!(
        Filter::Load {
            wav: "x".repeat(2_796_205)
        }
        .apply(None, 48000, &params)
        .is_err()
    );
    assert!(serde_json::from_str::<Filter>(r#"{"mode":"keep","wav":"ignored"}"#).is_err());
}

#[test]
fn app_can_recall_link_and_clear_only_a_selected_output() {
    let root = std::env::temp_dir().join(format!(
        "aurisail-session-{}-{:x}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&root).unwrap();
    let mut s = State::new(Box::new(Sim::default()), Some(root.clone()));
    let list = scan(&mut s);
    assert!(s.apply(Recall { list, output: 0 }).is_err());
    assert!(matches!(
        s.apply(Recall { list, output: 1 }),
        Ok(Reply::Profile { saved: None })
    ));
    let save=serde_json::from_value(serde_json::json!({"op":"save","list":list,"output":1,"preset":{"name":"Quiet","schema":1,"settings":{"gain":-2}}})).unwrap();
    let Reply::Profile { saved: Some(saved) } = s.apply(save).unwrap() else {
        panic!()
    };
    assert!(matches!(
        s.apply(Recall { list, output: 2 }),
        Ok(Reply::Profile { saved: None })
    ));
    assert!(matches!(
        s.apply(Recall { list, output: 1 }),
        Ok(Reply::Profile { saved: Some(_) })
    ));
    assert!(
        s.apply(Forget {
            list,
            output: 1,
            expected: String::new()
        })
        .is_err()
    );
    s.apply(Forget {
        list,
        output: 1,
        expected: saved.revision,
    })
    .unwrap();
    assert!(matches!(
        s.apply(Recall { list, output: 1 }),
        Ok(Reply::Profile { saved: None })
    ));
    std::fs::remove_dir_all(&root).unwrap();
}
