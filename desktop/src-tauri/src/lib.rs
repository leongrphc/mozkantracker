pub mod account;
pub mod aggregator;
pub mod cast;
pub mod diagnostics;
pub mod discord_rpc;
pub mod dns;
pub mod iptv;
pub mod live;
pub mod meta;
pub mod models;
pub mod net;
pub mod offline;
pub mod providers;
pub mod proxy;
pub mod secrets;
mod speech;
pub mod tmdb;
pub mod transfer;
pub mod tvpage;
pub mod update_channel;

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{Manager, State};

use aggregator::{Aggregator, ProviderHealth};
use models::{EpisodeItem, MediaItem, ProviderInfo, StreamResult, SubtitleTrack};
use proxy::StreamProxy;

pub struct AppState {
    aggregator: Arc<Aggregator>,
    proxy: StreamProxy,
}

impl AppState {
    /// Routes posters through the local `/img` proxy (adds Referer + caching).
    fn proxify_items(&self, items: Vec<MediaItem>) -> Vec<MediaItem> {
        items.into_iter().map(|i| self.proxify_item(i)).collect()
    }

    fn proxify_item(&self, mut item: MediaItem) -> MediaItem {
        if !item.poster.is_empty() {
            item.poster = self.proxy.proxy_image_url(&item.poster, Some(&item.url));
        }
        item
    }

    fn proxify_subs(&self, subs: &mut [SubtitleTrack], referer: &str) {
        for s in subs {
            s.file = self.proxy.proxy_subtitle_url(&s.file, Some(referer));
        }
    }

    /// Rewrites stream and subtitle URLs so the webview plays them through the
    /// local proxy (CORS, Referer/Origin, HLS rewriting, SRT -> WebVTT).
    async fn proxify_stream(&self, mut res: StreamResult) -> StreamResult {
        self.proxy.set_active_referer(&res.referer).await;
        let top_referer = res.referer.clone();
        for v in &mut res.sources {
            let referer = if v.referer.is_empty() {
                top_referer.clone()
            } else {
                v.referer.clone()
            };
            v.stream_url = self.proxy.proxy_stream_url(&v.stream_url, Some(&referer));
            self.proxify_subs(&mut v.subtitles, &referer);
        }
        res.stream_url = self
            .proxy
            .proxy_stream_url(&res.stream_url, Some(&top_referer));
        self.proxify_subs(&mut res.subtitles, &top_referer);
        res
    }
}

#[tauri::command]
fn get_providers(state: State<'_, AppState>) -> Vec<ProviderInfo> {
    state.aggregator.provider_infos()
}

#[tauri::command]
async fn set_disabled_providers(
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> Result<(), String> {
    state.aggregator.set_disabled_providers(ids).await;
    Ok(())
}

#[tauri::command]
async fn get_disabled_providers(state: State<'_, AppState>) -> Result<Vec<String>, String> {
    Ok(state.aggregator.disabled_providers().await)
}

#[tauri::command]
async fn check_providers_health(state: State<'_, AppState>) -> Result<Vec<ProviderHealth>, String> {
    Ok(state.aggregator.health_check().await)
}

#[derive(Default)]
pub struct MinimizeToTray(AtomicBool);

#[tauri::command]
fn set_minimize_to_tray(state: State<'_, MinimizeToTray>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
async fn get_popular(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> Result<Vec<MediaItem>, String> {
    let items = state
        .aggregator
        .popular_all(force_refresh.unwrap_or(false))
        .await;
    Ok(state.proxify_items(items))
}

#[tauri::command]
async fn search_media(state: State<'_, AppState>, query: String) -> Result<Vec<MediaItem>, String> {
    let items = state.aggregator.search_all(&query).await;
    Ok(state.proxify_items(items))
}

#[tauri::command]
async fn get_media_details(
    state: State<'_, AppState>,
    item: MediaItem,
) -> Result<Option<MediaItem>, String> {
    Ok(state
        .aggregator
        .details(&item)
        .await
        .map(|d| state.proxify_item(d)))
}

#[tauri::command]
async fn extract_movie_stream(
    state: State<'_, AppState>,
    item: MediaItem,
    force_refresh: Option<bool>,
) -> Result<Option<StreamResult>, String> {
    match state
        .aggregator
        .movie_stream(&item, force_refresh.unwrap_or(false))
        .await
    {
        Some(res) => Ok(Some(state.proxify_stream(res).await)),
        None => Ok(None),
    }
}

#[tauri::command]
async fn extract_episode_stream(
    state: State<'_, AppState>,
    series: MediaItem,
    episode: EpisodeItem,
    force_refresh: Option<bool>,
) -> Result<Option<StreamResult>, String> {
    match state
        .aggregator
        .episode_stream(&series, &episode, force_refresh.unwrap_or(false))
        .await
    {
        Some(res) => Ok(Some(state.proxify_stream(res).await)),
        None => Ok(None),
    }
}

/// Free-to-air Turkish live channels; stream and logo URLs go through the
/// local proxy like everything else (CORS, Referer, HLS rewriting).
#[tauri::command]
async fn live_channels(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> Result<Vec<live::LiveChannel>, String> {
    let list = live::channels(force_refresh.unwrap_or(false)).await?;
    Ok(proxify_channels(&state, list))
}

fn proxify_channels(state: &AppState, list: Vec<live::LiveChannel>) -> Vec<live::LiveChannel> {
    list.into_iter()
        .map(|mut c| {
            let referer = if c.referer.is_empty() {
                None
            } else {
                Some(c.referer.as_str())
            };
            c.url = state.proxy.proxy_stream_url(&c.url, referer);
            if !c.logo.is_empty() {
                c.logo = state.proxy.proxy_image_url(&c.logo, None);
            }
            c
        })
        .collect()
}

/// The user's own IPTV list (M3U address / pasted text, or Xtream Codes
/// login). Credentials only travel from this device to the user's server.
#[tauri::command]
async fn iptv_load(
    state: State<'_, AppState>,
    source: iptv::IptvSource,
    force_refresh: Option<bool>,
) -> Result<iptv::IptvList, String> {
    let mut list = iptv::load(source, force_refresh.unwrap_or(false)).await?;
    list.channels = proxify_channels(&state, std::mem::take(&mut list.channels));
    Ok(list)
}

/// "Now / next" from an XMLTV guide (plain or .gz), cached on disk for a day.
#[tauri::command]
async fn iptv_epg<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    url: String,
    channels: Vec<iptv::EpgQuery>,
    force_refresh: Option<bool>,
) -> Result<std::collections::HashMap<String, Vec<iptv::Programme>>, String> {
    use tauri::Manager;
    let dir = app.path().app_cache_dir().ok();
    iptv::epg(&url, channels, dir, force_refresh.unwrap_or(false)).await
}

/// Device-to-device transfer on the local network (see transfer.rs).
#[tauri::command]
async fn transfer_receive_start() -> Result<transfer::ReceiveInfo, String> {
    transfer::receive_start().await
}

#[tauri::command]
async fn transfer_receive_poll() -> transfer::ReceivePoll {
    transfer::receive_poll().await
}

#[tauri::command]
async fn transfer_receive_stop() {
    transfer::receive_stop().await
}

/// Where exported backups and CSV lists go. On iPhone this is the app's own
/// Documents folder, which Info.ios.plist shows in the Files app
/// (On My iPhone → mozkantracker); elsewhere the Downloads folder.
fn export_dir<R: tauri::Runtime>(app: &tauri::AppHandle<R>) -> Result<std::path::PathBuf, String> {
    #[cfg(target_os = "ios")]
    {
        let _ = app;
        std::env::var_os("HOME")
            .map(|home| std::path::PathBuf::from(home).join("Documents"))
            .ok_or_else(|| "Belgeler klasörü bulunamadı".to_string())
    }
    #[cfg(not(target_os = "ios"))]
    {
        use tauri::Manager;
        app.path()
            .download_dir()
            .or_else(|_| app.path().document_dir())
            .or_else(|_| app.path().app_data_dir())
            .map_err(|e| e.to_string())
    }
}

/// Bare `.json` or `.csv` file name, no folders.
fn valid_export_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains(['/', '\\', ':'])
        && !name.starts_with('.')
        && [".json", ".csv", ".jpg"]
            .iter()
            .any(|ext| name.ends_with(ext))
}

/// Writes a backup (lists, history, followed series) or a CSV list to the
/// export folder and returns the full path. `name` is chosen by the page.
#[tauri::command]
fn save_backup<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    name: String,
    contents: String,
) -> Result<String, String> {
    write_export(&app, name, contents.as_bytes())
}

/// Saves the year summary picture (base64 JPEG) next to the backups.
#[tauri::command]
fn save_picture<R: tauri::Runtime>(
    app: tauri::AppHandle<R>,
    name: String,
    base64: String,
) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64)
        .map_err(|_| "resim okunamadı".to_string())?;
    write_export(&app, name, &bytes)
}

fn write_export<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    name: String,
    contents: &[u8],
) -> Result<String, String> {
    if !valid_export_name(&name) {
        return Err("geçersiz dosya adı".into());
    }
    let dir = export_dir(app)?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(name);
    std::fs::write(&path, contents).map_err(|e| format!("yazılamadı: {e}"))?;
    Ok(path.display().to_string())
}

#[tauri::command]
async fn transfer_send(code: String, payload: String) -> Result<(), String> {
    transfer::send(&code, payload).await
}

/// Genres, cast, director, runtime and plot from the titles' own pages.
#[tauri::command]
async fn media_meta(
    requests: Vec<meta::MetaRequest>,
) -> std::collections::HashMap<String, meta::MediaMeta> {
    meta::fetch_many(requests).await
}

#[tauri::command]
async fn account_request(
    request: account::AccountRequest,
) -> Result<account::AccountReply, String> {
    account::request(request).await
}

#[tauri::command]
async fn tmdb_request(
    app: tauri::AppHandle,
    key: String,
    path: String,
    params: BTreeMap<String, String>,
) -> Result<serde_json::Value, String> {
    tmdb::request(&app, key, path, params).await
}

/// Chromecast: devices on the local network.
#[tauri::command]
async fn cast_discover() -> Result<Vec<cast::CastDevice>, String> {
    cast::discover(3500).await
}

/// Sends a stream (one of the proxy's local URLs) to a Cast device. The URL is
/// turned into the proxy's LAN door address so the TV can open it.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn cast_play(
    state: State<'_, AppState>,
    device: cast::CastDevice,
    url: String,
    title: String,
    poster: Option<String>,
    is_hls: bool,
    is_live: Option<bool>,
    start_at: Option<f64>,
) -> Result<(), String> {
    let lan_url = state.proxy.lan_url(&url).await?;
    let poster = match poster.filter(|p| !p.is_empty()) {
        Some(p) => state.proxy.lan_url(&p).await.unwrap_or_default(),
        None => String::new(),
    };
    cast::play(
        device,
        cast::LoadRequest {
            url: lan_url,
            content_type: if is_hls {
                "application/x-mpegurl".into()
            } else {
                "video/mp4".into()
            },
            title,
            poster,
            is_live: is_live.unwrap_or(false),
            start_at: start_at.unwrap_or(0.0),
        },
    )
    .await
}

/// "play", "pause", "stop" or "seek" (with `seconds`).
#[tauri::command]
async fn cast_command(action: String, seconds: Option<f64>) -> Result<(), String> {
    let cmd = match action.as_str() {
        "play" => cast::Command::Play,
        "pause" => cast::Command::Pause,
        "stop" => cast::Command::Stop,
        "seek" => cast::Command::Seek(seconds.unwrap_or(0.0)),
        other => return Err(format!("bilinmeyen komut: {other}")),
    };
    cast::command(cmd).await
}

#[tauri::command]
async fn cast_status() -> cast::CastStatus {
    cast::status().await
}

/// TV page: opens the LAN door and returns the address to open on the TV.
#[tauri::command]
async fn tv_page_start(state: State<'_, AppState>, code: String) -> Result<String, String> {
    if code.len() < 4 || !code.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("geçersiz TV kodu".into());
    }
    tvpage::set_code(Some(&code)).await;
    let (base, _) = state.proxy.lan_door().await?;
    Ok(format!("{base}/tv/{code}"))
}

/// TV page off: its address stops working.
#[tauri::command]
async fn tv_page_stop() {
    tvpage::set_code(None).await
}

#[tauri::command]
async fn tv_page_clients() -> Vec<tvpage::TvClient> {
    tvpage::clients().await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn tv_page_play(
    state: State<'_, AppState>,
    target: String,
    url: String,
    title: String,
    poster: Option<String>,
    is_hls: bool,
    is_live: Option<bool>,
    start_at: Option<f64>,
) -> Result<(), String> {
    let lan_url = state.proxy.lan_url(&url).await?;
    let poster = match poster.filter(|p| !p.is_empty()) {
        Some(p) => state.proxy.lan_url(&p).await.unwrap_or_default(),
        None => String::new(),
    };
    tvpage::play(tvpage::TvMedia {
        url: lan_url,
        title,
        poster,
        is_hls,
        is_live: is_live.unwrap_or(false),
        start_at: start_at.unwrap_or(0.0),
        target,
    })
    .await;
    Ok(())
}

#[tauri::command]
async fn tv_page_command(action: String, seconds: Option<f64>) {
    tvpage::command(&action, seconds.unwrap_or(0.0)).await
}

#[tauri::command]
async fn tv_page_session() -> serde_json::Value {
    tvpage::session().await
}

/// Where releases are published; the update check reads the newest one.
const RELEASES_API: &str = "https://api.github.com/repos/leongrphc/mozkantracker/releases/latest";

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ReleaseAsset {
    name: String,
    url: String,
    size: u64,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LatestRelease {
    version: String,
    notes: String,
    page_url: String,
    assets: Vec<ReleaseAsset>,
}

/// The newest published GitHub release. Android uses it to find the APK to
/// install; desktop updates go through the signed Tauri updater instead.
#[tauri::command]
async fn latest_release() -> Result<LatestRelease, String> {
    let resp = net::client()
        .get(RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .header("User-Agent", "mozkantracker-Updater")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("GitHub {}", resp.status()));
    }
    let json: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let text = |key: &str| json[key].as_str().unwrap_or_default().to_string();
    let assets = json["assets"]
        .as_array()
        .map(|list| {
            list.iter()
                .map(|a| ReleaseAsset {
                    name: a["name"].as_str().unwrap_or_default().to_string(),
                    url: a["browser_download_url"]
                        .as_str()
                        .unwrap_or_default()
                        .to_string(),
                    size: a["size"].as_u64().unwrap_or_default(),
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(LatestRelease {
        version: text("tag_name").trim_start_matches('v').to_string(),
        notes: text("body"),
        page_url: text("html_url"),
        assets,
    })
}

#[tauri::command]
async fn discord_set_activity(
    client_id: String,
    details: String,
    state_text: String,
    start_ts: Option<i64>,
    end_ts: Option<i64>,
) -> Result<(), String> {
    let _ = tauri::async_runtime::spawn_blocking(move || {
        discord_rpc::set_activity(&client_id, &details, &state_text, start_ts, end_ts);
    })
    .await;
    Ok(())
}

#[tauri::command]
async fn discord_clear_activity() -> Result<(), String> {
    let _ = tauri::async_runtime::spawn_blocking(discord_rpc::clear_activity).await;
    Ok(())
}

#[tauri::command]
async fn offline_list(
    state: State<'_, AppState>,
    offline: State<'_, Arc<offline::OfflineManager>>,
) -> Result<Vec<offline::OfflineItem>, String> {
    Ok(offline.list(&state.proxy))
}

#[tauri::command]
async fn offline_start(
    offline: State<'_, Arc<offline::OfflineManager>>,
    req: offline::OfflineDownloadRequest,
) -> Result<offline::OfflineItem, String> {
    offline.start(req)
}

#[tauri::command]
async fn offline_cancel(
    offline: State<'_, Arc<offline::OfflineManager>>,
    id: String,
) -> Result<(), String> {
    offline.cancel(&id);
    Ok(())
}

#[tauri::command]
async fn offline_delete(
    offline: State<'_, Arc<offline::OfflineManager>>,
    id: String,
) -> Result<(), String> {
    offline.delete(&id)
}

#[tauri::command]
async fn offline_retry(
    offline: State<'_, Arc<offline::OfflineManager>>,
    id: String,
) -> Result<offline::OfflineItem, String> {
    offline.retry(&id)
}

#[tauri::command]
fn open_external_player(player: String, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Geçersiz akış adresi.".into());
    }
    if player != "vlc" && player != "mpv" {
        return Err("Desteklenmeyen oynatıcı.".into());
    }

    #[cfg(target_os = "windows")]
    {
        let mut candidates = vec![format!("{player}.exe")];
        if player == "vlc" {
            candidates.push(r"C:\Program Files\VideoLAN\VLC\vlc.exe".into());
            candidates.push(r"C:\Program Files (x86)\VideoLAN\VLC\vlc.exe".into());
        } else {
            candidates.push(r"C:\Program Files\mpv\mpv.exe".into());
        }
        for bin in &candidates {
            if std::process::Command::new(bin).arg(trimmed).spawn().is_ok() {
                return Ok(());
            }
        }
        Err(format!("{player} bulunamadı. Kurulu olduğundan emin olun."))
    }

    #[cfg(target_os = "macos")]
    {
        let app_name = if player == "vlc" { "VLC" } else { "mpv" };
        if std::process::Command::new("open")
            .args(["-a", app_name, trimmed])
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
        return std::process::Command::new(&player)
            .arg(trimmed)
            .spawn()
            .map(|_| ())
            .map_err(|_| format!("{player} bulunamadı. Kurulu olduğundan emin olun."));
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new(&player)
            .arg(trimmed)
            .spawn()
            .map(|_| ())
            .map_err(|_| format!("{player} bulunamadı. Kurulu olduğundan emin olun."))
    }
}

/// The registered panic shortcut ("F9"), shown in the UI; `None` on mobile or
/// when no shortcut could be registered.
#[derive(Default)]
pub struct PanicShortcut(std::sync::Mutex<Option<String>>);

#[tauri::command]
fn panic_shortcut(state: State<'_, PanicShortcut>) -> Option<String> {
    state.0.lock().ok().and_then(|s| s.clone())
}

/// Replaces the panic shortcut ("Ctrl+Shift+H", "F9"); an empty string turns
/// it off. Returns the shortcut now in use. On failure the old one stays.
#[tauri::command]
fn set_panic_shortcut(
    app: tauri::AppHandle,
    state: State<'_, PanicShortcut>,
    shortcut: String,
) -> Result<Option<String>, String> {
    #[cfg(desktop)]
    {
        panic_key::replace(&app, &state, &shortcut)
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, state, shortcut);
        Err("Panik tuşu yalnızca masaüstünde var".into())
    }
}

/// Checks the beta channel; see update_channel.rs.
#[tauri::command]
async fn check_beta_update(
    webview: tauri::Webview,
) -> Result<Option<update_channel::UpdateMetadata>, String> {
    #[cfg(desktop)]
    {
        update_channel::check_beta(webview).await
    }
    #[cfg(not(desktop))]
    {
        let _ = webview;
        Err("Beta kanalı yalnızca masaüstünde var".into())
    }
}

#[tauri::command]
fn diagnostics_report(app: tauri::AppHandle) -> diagnostics::Diagnostics {
    diagnostics::collect(&app)
}

#[tauri::command]
fn secret_available() -> bool {
    secrets::available()
}

#[tauri::command]
fn secret_get(account: String) -> Result<Option<String>, String> {
    secrets::get(&account)
}

#[tauri::command]
fn secret_set(account: String, value: String) -> Result<(), String> {
    secrets::set(&account, &value)
}

#[tauri::command]
fn secret_delete(account: String) -> Result<(), String> {
    secrets::delete(&account)
}

/// Panic key: hides the whole app at once and brings it back on the next press.
/// The webview gets a `panic` event first so it can pause and later resume.
#[cfg(desktop)]
mod panic_key {
    use tauri::{AppHandle, Emitter, Manager, Runtime};
    use tauri_plugin_global_shortcut::{
        Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
    };

    /// F9 first: one key, rarely used by other programs. Ctrl+Shift+F9 if F9 is taken.
    fn candidates() -> [Shortcut; 2] {
        [
            Shortcut::new(None, Code::F9),
            Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::F9),
        ]
    }

    pub fn plugin<R: Runtime>() -> tauri::plugin::TauriPlugin<R> {
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(|app, _shortcut, event| {
                if event.state() == ShortcutState::Pressed {
                    toggle(app);
                }
            })
            .build()
    }

    pub fn register<R: Runtime>(app: &AppHandle<R>) {
        let shortcuts = app.global_shortcut();
        for shortcut in candidates() {
            match shortcuts.register(shortcut) {
                Ok(()) => {
                    if let Ok(mut slot) = app.state::<super::PanicShortcut>().0.lock() {
                        *slot = Some(shortcut.to_string());
                    }
                    return;
                }
                Err(err) => log::warn!("panik kısayolu {shortcut} kaydedilemedi: {err}"),
            }
        }
    }

    pub fn replace<R: Runtime>(
        app: &AppHandle<R>,
        state: &super::PanicShortcut,
        wanted: &str,
    ) -> Result<Option<String>, String> {
        let shortcuts = app.global_shortcut();
        let mut slot = state
            .0
            .lock()
            .map_err(|_| "panik tuşu ayarı kilitli".to_string())?;
        let old: Option<Shortcut> = slot.as_deref().and_then(|s| s.parse().ok());
        let wanted = wanted.trim();
        let new: Option<Shortcut> = if wanted.is_empty() {
            None
        } else {
            Some(
                wanted
                    .parse::<Shortcut>()
                    .map_err(|e| format!("“{wanted}” geçerli bir kısayol değil: {e}"))?,
            )
        };
        if old == new {
            return Ok(slot.clone());
        }
        if let Some(previous) = old {
            let _ = shortcuts.unregister(previous);
        }
        if let Some(next) = new {
            if let Err(err) = shortcuts.register(next) {
                if let Some(previous) = old {
                    let _ = shortcuts.register(previous);
                }
                return Err(format!(
                    "“{wanted}” kullanılamıyor, başka bir program almış olabilir ({err})"
                ));
            }
        }
        *slot = new.map(|s| s.to_string());
        Ok(slot.clone())
    }

    fn toggle<R: Runtime>(app: &AppHandle<R>) {
        let Some(window) = app.get_webview_window("main") else {
            return;
        };
        let visible = window.is_visible().unwrap_or(true);
        if visible {
            // Pause first so the sound stops with the picture.
            let _ = window.emit("panic", true);
            let _ = window.hide();
        } else {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
            let _ = window.emit("panic", false);
        }
    }
}

#[cfg(desktop)]
fn toggle_main_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_visible().unwrap_or(true) {
        let _ = window.hide();
    } else {
        show_main_window(app);
    }
}

/// Pencereyi gizliyse gösterir, küçültülmüşse geri açar ve öne getirir.
#[cfg(desktop)]
fn show_main_window<R: tauri::Runtime>(app: &tauri::AppHandle<R>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

#[cfg(desktop)]
fn setup_tray<R: tauri::Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let toggle_item = MenuItem::with_id(app, "toggle", "Göster / Gizle", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Çıkış", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle_item, &quit_item])?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("mozkantracker")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let proxy = tauri::async_runtime::block_on(StreamProxy::start())
        .expect("yerel akış proxy'si başlatılamadı");

    let builder = tauri::Builder::default();
    // Eklentiler eklendiği sırayla çalışır: tek kopya denetimi ilk sırada olmalı ki
    // ikinci açılış başka bir şey başlatmadan kapanıp çalışan pencereyi öne getirsin.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
        show_main_window(app);
    }));
    let builder = builder
        .plugin(diagnostics::plugin())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(panic_key::plugin())
        // Boyut, konum ve büyütülmüş olma hatırlanır. Görünürlük hatırlanmaz: tepsiye
        // gizliyken çıkılırsa uygulama bir sonraki açılışta görünmez başlardı. Tam ekran
        // da hatırlanmaz: oynatıcıda tam ekranken kapatınca ana ekran tam ekran açılırdı.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        );
    #[cfg(target_os = "ios")]
    let builder = builder.plugin(tauri_plugin_haptics::init());

    builder
        .manage(PanicShortcut::default())
        .manage(MinimizeToTray::default())
        .manage(AppState {
            aggregator: Arc::new(Aggregator::new()),
            proxy,
        })
        .setup(|app| {
            let offline_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("mozkantracker"))
                .join("offline");
            let app_state = app.state::<AppState>();
            tauri::async_runtime::block_on(app_state.proxy.set_offline_dir(offline_dir.clone()));
            app.manage(Arc::new(offline::OfflineManager::new(offline_dir)));

            #[cfg(desktop)]
            {
                panic_key::register(app.handle());
                if let Err(err) = setup_tray(app) {
                    log::warn!("sistem tepsisi başlatılamadı: {err}");
                }
                if let Some(window) = app.get_webview_window("main") {
                    let handle = app.handle().clone();
                    window.on_window_event(move |event| {
                        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                            if handle.state::<MinimizeToTray>().0.load(Ordering::Relaxed) {
                                api.prevent_close();
                                if let Some(win) = handle.get_webview_window("main") {
                                    let _ = win.hide();
                                }
                            }
                        }
                    });
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            diagnostics_report,
            check_beta_update,
            secret_available,
            secret_get,
            secret_set,
            secret_delete,
            get_providers,
            set_disabled_providers,
            get_disabled_providers,
            check_providers_health,
            set_minimize_to_tray,
            get_popular,
            search_media,
            get_media_details,
            extract_movie_stream,
            extract_episode_stream,
            latest_release,
            discord_set_activity,
            discord_clear_activity,
            offline_list,
            offline_start,
            offline_cancel,
            offline_delete,
            offline_retry,
            open_external_player,
            panic_shortcut,
            set_panic_shortcut,
            live_channels,
            iptv_load,
            iptv_epg,
            media_meta,
            tmdb_request,
            account_request,
            transfer_receive_start,
            transfer_receive_poll,
            transfer_receive_stop,
            transfer_send,
            save_backup,
            save_picture,
            cast_discover,
            cast_play,
            cast_command,
            cast_status,
            tv_page_start,
            tv_page_stop,
            tv_page_clients,
            tv_page_play,
            tv_page_command,
            tv_page_session
        ])
        .run(tauri::generate_context!())
        .expect("mozkantracker başlatılırken hata oluştu");
}

#[cfg(test)]
mod tests {
    use super::valid_export_name;

    #[test]
    fn export_names_stay_in_the_export_folder() {
        assert!(valid_export_name("mozkantracker-backup-2026-12-19.json"));
        assert!(valid_export_name("mozkantracker-list-2026-12-19.csv"));
        assert!(!valid_export_name(""));
        assert!(!valid_export_name(".json"));
        assert!(!valid_export_name("../x.json"));
        assert!(!valid_export_name("a\\b.json"));
        assert!(!valid_export_name("C:x.json"));
        assert!(valid_export_name("mozkantracker-2026.jpg"));
        assert!(!valid_export_name("backup.exe"));
    }
}
