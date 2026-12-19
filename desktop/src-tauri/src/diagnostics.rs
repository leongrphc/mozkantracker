//! A log file the user can send when something breaks, and the text behind
//! Settings → "Tanılama bilgisini kopyala".
//!
//! Nothing personal goes into that text: the home folder becomes `~`, and
//! anything shaped like a token or key is masked before it leaves the app.

use once_cell::sync::Lazy;
use regex::Regex;
use serde::Serialize;
use tauri::plugin::TauriPlugin;
use tauri::{Manager, Runtime};
use tauri_plugin_log::{RotationStrategy, Target, TargetKind};

/// `<app log dir>/mozkantracker.log`
pub const LOG_FILE: &str = "mozkantracker";
const MAX_LOG_BYTES: u128 = 1_000_000;
const TAIL_LINES: usize = 150;

/// Libraries that are chatty at Info; their warnings still come through.
const QUIET: &[&str] = &[
    "hyper",
    "hyper_util",
    "h2",
    "reqwest",
    "rustls",
    "tokio_rustls",
    "mdns_sd",
    "tao",
    "wry",
    "tracing",
    "axum",
    "html5ever",
    "selectors",
];

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    let mut builder = tauri_plugin_log::Builder::new()
        .clear_targets()
        .target(Target::new(TargetKind::Stdout))
        .target(Target::new(TargetKind::LogDir {
            file_name: Some(LOG_FILE.into()),
        }))
        .level(log::LevelFilter::Info)
        .max_file_size(MAX_LOG_BYTES)
        .rotation_strategy(RotationStrategy::KeepSome(2));
    for module in QUIET {
        builder = builder.level_for(*module, log::LevelFilter::Warn);
    }
    builder.build()
}

static SECRETS: Lazy<Regex> = Lazy::new(|| {
    Regex::new(
        r"(?i)(gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|bearer\s+[A-Za-z0-9._\-]{8,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]+\.[A-Za-z0-9_\-]+)",
    )
    .expect("secret pattern")
});
static SECRET_PARAMS: Lazy<Regex> = Lazy::new(|| {
    Regex::new(r"(?i)\b(api_key|apikey|token|access_token|key|password|pin)=([^&\s]+)")
        .expect("param pattern")
});

/// Masks tokens and keys and replaces the home folder with `~`.
pub fn redact(text: &str, home: Option<&str>) -> String {
    let mut out = SECRETS.replace_all(text, "***").into_owned();
    out = SECRET_PARAMS.replace_all(&out, "$1=***").into_owned();
    if let Some(home) = home.filter(|h| h.len() > 3) {
        out = out.replace(home, "~");
        // Windows paths also appear with forward slashes.
        let forward = home.replace('\\', "/");
        if forward != home {
            out = out.replace(&forward, "~");
        }
    }
    out
}

/// The last `n` lines of a log.
pub fn tail(text: &str, n: usize) -> String {
    let lines: Vec<&str> = text.lines().collect();
    lines[lines.len().saturating_sub(n)..].join("\n")
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    app_version: String,
    tauri_version: String,
    os: String,
    arch: String,
    log_path: String,
    log_tail: String,
}

pub fn collect<R: Runtime>(app: &tauri::AppHandle<R>) -> Diagnostics {
    let home = app
        .path()
        .home_dir()
        .ok()
        .map(|p| p.to_string_lossy().into_owned());
    let home = home.as_deref();
    let path = app
        .path()
        .app_log_dir()
        .map(|dir| dir.join(format!("{LOG_FILE}.log")));
    let (log_path, log_tail) = match &path {
        Ok(path) => {
            let text = std::fs::read(path)
                .map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
                .unwrap_or_else(|e| format!("(günlük okunamadı: {e})"));
            (path.to_string_lossy().into_owned(), tail(&text, TAIL_LINES))
        }
        Err(e) => (String::new(), format!("(günlük klasörü yok: {e})")),
    };
    Diagnostics {
        app_version: app.package_info().version.to_string(),
        tauri_version: tauri::VERSION.to_string(),
        os: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        log_path: redact(&log_path, home),
        log_tail: redact(&log_tail, home),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_tokens_keys_and_the_home_folder() {
        let line = r"GET https://api.example/x?api_key=abc123&page=2 Authorization: Bearer abcdefghijkl ghp_AAAAAAAAAAAAAAAA C:\Users\Ayse\AppData\x C:/Users/Ayse/y";
        let out = redact(line, Some(r"C:\Users\Ayse"));
        assert!(!out.contains("abc123"));
        assert!(!out.contains("abcdefghijkl"));
        assert!(!out.contains("ghp_AAAA"));
        assert!(!out.contains("Ayse"), "{out}");
        assert!(out.contains("page=2"));
        assert!(out.contains(r"~\AppData\x"));
    }

    #[test]
    fn keeps_only_the_last_lines() {
        assert_eq!(tail("a\nb\nc\nd", 2), "c\nd");
        assert_eq!(tail("a", 5), "a");
        assert_eq!(tail("", 5), "");
    }
}
