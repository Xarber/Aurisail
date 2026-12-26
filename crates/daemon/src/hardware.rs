// SPDX-License-Identifier: AGPL-3.0-only
use crate::Result;
use aurisail_audio_io::{Endpoint, Reading, Route, Selection, endpoints};
use aurisail_dsp::{Impulse, Parameters, SendStatus};

/// Platform objects and all their callbacks belong to one controller thread.
pub(crate) trait Device {
    fn scan(&self) -> Result<Vec<Endpoint>>;
    fn attach(
        &self,
        choice: Selection<'_>,
        settings: Parameters,
        filter: Option<&Impulse>,
    ) -> Result<Box<dyn Running>>;
}
pub(crate) trait Running {
    fn poll(&mut self) -> Result<Option<Reading>>;
    fn update(&mut self, audio: Parameters, filter: Option<&Impulse>) -> Result<bool>;
    fn revoke(&mut self) -> Result<()>;
    fn reset(&mut self) -> Result<()>;
    fn stop(&mut self) -> Result<()>;
}
pub(crate) struct System;
impl Device for System {
    fn scan(&self) -> Result<Vec<Endpoint>> {
        endpoints().map_err(|e| e.0)
    }
    fn attach(
        &self,
        choice: Selection<'_>,
        settings: Parameters,
        filter: Option<&Impulse>,
    ) -> Result<Box<dyn Running>> {
        Ok(Box::new(
            Route::open(choice, settings, filter).map_err(|e| e.0)?,
        ))
    }
}
impl Running for Route {
    fn poll(&mut self) -> Result<Option<Reading>> {
        Route::poll(self).map_err(|e| e.0)
    }
    fn update(&mut self, audio: Parameters, filter: Option<&Impulse>) -> Result<bool> {
        Ok(Route::update(self, audio, filter).map_err(|e| e.0)? == SendStatus::Pending)
    }
    fn revoke(&mut self) -> Result<()> {
        self.analysis(false).map_err(|e| e.0)
    }
    fn reset(&mut self) -> Result<()> {
        Route::reset(self).map_err(|e| e.0)
    }
    fn stop(&mut self) -> Result<()> {
        Route::stop(self).map_err(|e| e.0)
    }
}
