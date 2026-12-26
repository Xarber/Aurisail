// SPDX-License-Identifier: AGPL-3.0-only
//! Trusted local desktop command types. These are never part of the LAN protocol.
use crate::{Result, profiles::Saved};
use aurisail_audio_io::{Reading, Role};
use aurisail_dsp::{Impulse, Parameters, Preset};
use base64::prelude::{BASE64_STANDARD, Engine as _};
use serde::{Deserialize, Serialize};

#[derive(Deserialize, Debug)]
#[serde(tag = "mode", rename_all = "camelCase", deny_unknown_fields)]
pub enum Filter {
    Keep {},
    Clear {},
    Load { wav: String },
}
impl Default for Filter {
    fn default() -> Self {
        Self::Keep {}
    }
}
impl Filter {
    pub(crate) fn apply(
        self,
        old: Option<&Impulse>,
        rate: u32,
        settings: &Parameters,
    ) -> Result<Option<Impulse>> {
        let ir = match self {
            Self::Keep {} => old.cloned(),
            Self::Clear {} => None,
            Self::Load { wav } => {
                if wav.len() > 2_796_204 {
                    return Err("Impulse files are limited to 2 MiB.");
                }
                let bytes = BASE64_STANDARD
                    .decode(wav)
                    .map_err(|_| "Invalid impulse transfer.")?;
                Some(Impulse::decode(&bytes, rate)?)
            }
        };
        if ir.is_none() && settings.convolution > 0.0 {
            return Err("Choose an impulse first.");
        }
        Ok(ir)
    }
}

#[derive(Deserialize, Debug)]
#[serde(tag = "op", rename_all = "camelCase", deny_unknown_fields)]
pub enum Request {
    Scan {},
    Recall {
        list: u32,
        output: usize,
    },
    Save {
        list: u32,
        output: usize,
        expected: Option<String>,
        preset: Box<Preset>,
    },
    Forget {
        list: u32,
        output: usize,
        expected: String,
    },
    Begin {
        list: u32,
        source: usize,
        output: usize,
        authorized: bool,
        isolated: bool,
        analysis: bool,
        audio: Box<Parameters>,
        #[serde(default)]
        filter: Filter,
    },
    Adjust {
        session: u32,
        order: u32,
        audio: Box<Parameters>,
        #[serde(default)]
        filter: Filter,
    },
    Inspect {
        session: u32,
    },
    RevokeAnalysis {
        session: u32,
    },
    Reset {
        session: u32,
    },
    Stop {
        session: u32,
    },
}
#[derive(Serialize, Debug)]
pub struct Choice {
    pub index: usize,
    pub kind: Role,
    pub label: String,
    pub rate: u32,
}

#[derive(Debug)]
pub struct Consent {
    pub(crate) ticket: u32,
    pub source: String,
    pub output: String,
    pub cable: bool,
    pub analysis: bool,
    pub rate: u32,
}
impl Consent {
    pub fn disclosure(&self) -> String {
        let mode = if self.cable {
            "Confirm only one authorized application uses this isolated virtual endpoint. Restore any manual routing when finished."
        } else {
            "Only this application’s playback is requested. Its direct output may be temporarily muted."
        };
        let analysis = if self.analysis {
            "Local visual analysis is on."
        } else {
            "Visual analysis is off."
        };
        format!(
            "From  {}\nTo  {} · {} Hz\n\n{}\n{} No playback audio will be saved or sent. Use only material you have permission to process. Start at low volume.",
            self.source, self.output, self.rate, mode, analysis
        )
    }
}

#[derive(Serialize, Debug)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Reply {
    Devices {
        list: u32,
        backend: &'static str,
        choices: Vec<Choice>,
    },
    Profile {
        saved: Option<Box<Saved>>,
    },
    Ready {
        session: u32,
        rate: u32,
    },
    Status {
        reading: Option<Box<Reading>>,
    },
    Updated {
        pending: bool,
    },
    Done,
    #[serde(skip)]
    Confirm(Consent),
}
