//! Beta update channel. The stable channel is the updater's configured
//! endpoint (`releases/latest/download/latest.json`, which GitHub never
//! points at a prerelease). Beta builds are prereleases, so their
//! latest.json is also copied to the fixed `updater-beta` release by
//! release.yml; beta users check there and get stable releases too.
//!
//! The update is registered in the webview's resource table exactly like
//! the updater plugin's own `check`, so the frontend wraps it in the
//! plugin's `Update` class and installs it with the usual
//! `downloadAndInstall` (same signature check, same installer).

use serde::Serialize;
use tauri::ResourceId;

pub const BETA_ENDPOINT: &str =
    "https://github.com/leongrphc/mozkantracker/releases/download/updater-beta/latest.json";

/// Same shape as the updater plugin's `Metadata`, which its JS `Update` takes.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateMetadata {
    rid: ResourceId,
    current_version: String,
    version: String,
    date: Option<String>,
    body: Option<String>,
    raw_json: serde_json::Value,
}

#[cfg(desktop)]
pub async fn check_beta<R: tauri::Runtime>(
    webview: tauri::Webview<R>,
) -> Result<Option<UpdateMetadata>, String> {
    use tauri::Manager;
    use tauri_plugin_updater::UpdaterExt;

    let url = url::Url::parse(BETA_ENDPOINT).map_err(|e| e.to_string())?;
    let updater = webview
        .updater_builder()
        .endpoints(vec![url])
        .and_then(|b| b.build())
        .map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    let date = update
        .raw_json
        .get("pub_date")
        .and_then(|d| d.as_str())
        .map(str::to_string);
    Ok(Some(UpdateMetadata {
        current_version: update.current_version.clone(),
        version: update.version.clone(),
        date,
        body: update.body.clone(),
        raw_json: update.raw_json.clone(),
        rid: webview.resources_table().add(update),
    }))
}
