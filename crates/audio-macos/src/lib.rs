// SPDX-License-Identifier: AGPL-3.0-only
//! The HAL implementation is compiled with the installed Apple SDK. Only
//! aurisail-audio-io owns the native handle and checked callback context.
#![forbid(unsafe_code)]
pub const BACKEND: &str = "Core Audio";
