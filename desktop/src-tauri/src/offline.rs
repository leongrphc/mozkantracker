use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures::StreamExt;
use once_cell::sync::Lazy;
use regex::{Captures, Regex};
use serde::{Deserialize, Serialize};
use url::Url;

use crate::net;
use crate::proxy::StreamProxy;

static LOCAL_DOWNLOAD_CLIENT: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(45))
        .no_proxy()
        .build()
        .expect("failed to build local download client")
});

static EXTERNAL_DOWNLOAD_CLIENT: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(45))
        .dns_resolver(Arc::new(crate::dns::DohResolver))
        .build()
        .expect("failed to build external download client")
});

fn download_client_for(url: &str) -> &'static reqwest::Client {
    if url.starts_with("http://127.0.0.1") || url.starts_with("http://localhost") {
        &LOCAL_DOWNLOAD_CLIENT
    } else {
        &EXTERNAL_DOWNLOAD_CLIENT
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineDownloadRequest {
    pub id: String,
    pub title: String,
    pub tmdb_id: Option<u64>,
    pub media_type: Option<String>,
    pub season: Option<u32>,
    pub episode: Option<u32>,
    pub poster: Option<String>,
    pub quality: Option<String>,
    pub stream_url: String,
    pub is_hls: bool,
    pub subtitle_url: Option<String>,
    pub subtitle_vtt: Option<String>,
    pub subtitle_label: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineItem {
    pub id: String,
    pub title: String,
    pub tmdb_id: Option<u64>,
    pub media_type: Option<String>,
    pub season: Option<u32>,
    pub episode: Option<u32>,
    pub poster: Option<String>,
    pub quality: Option<String>,
    pub is_hls: bool,
    pub has_subtitle: bool,
    pub subtitle_label: Option<String>,
    pub bytes: u64,
    pub created_at: u64,
    pub status: String,
    pub progress: u8,
    pub done_segments: usize,
    pub total_segments: usize,
    pub error: Option<String>,
    #[serde(default)]
    pub play_url: Option<String>,
    #[serde(default)]
    pub subtitle_url: Option<String>,
    #[serde(default)]
    pub poster_url: Option<String>,
    #[serde(default)]
    pub can_retry: bool,
}

struct ActiveJob {
    item: OfflineItem,
    req: OfflineDownloadRequest,
    cancel: Arc<AtomicBool>,
}

pub struct OfflineManager {
    dir: PathBuf,
    active: Arc<Mutex<HashMap<String, ActiveJob>>>,
}

impl OfflineManager {
    pub fn new(dir: PathBuf) -> Self {
        let _ = std::fs::create_dir_all(&dir);
        Self {
            dir,
            active: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub fn list(&self, proxy: &StreamProxy) -> Vec<OfflineItem> {
        let mut by_id: HashMap<String, OfflineItem> = HashMap::new();

        if let Ok(entries) = std::fs::read_dir(&self.dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let meta_path = path.join("meta.json");
                let Ok(raw) = std::fs::read_to_string(&meta_path) else {
                    continue;
                };
                let Ok(mut item) = serde_json::from_str::<OfflineItem>(&raw) else {
                    continue;
                };
                let main_file = if item.is_hls {
                    "playlist.m3u8"
                } else {
                    "video.mp4"
                };
                item.play_url = Some(proxy.offline_url(&item.id, main_file));
                item.subtitle_url = item
                    .has_subtitle
                    .then(|| proxy.offline_url(&item.id, "sub.vtt"));
                item.poster_url = path
                    .join("poster.jpg")
                    .exists()
                    .then(|| proxy.offline_url(&item.id, "poster.jpg"));
                by_id.insert(item.id.clone(), item);
            }
        }

        if let Ok(guard) = self.active.lock() {
            for (id, job) in guard.iter() {
                let mut item = job.item.clone();
                item.can_retry = item.status == "error";
                by_id.insert(id.clone(), item);
            }
        }

        let mut items: Vec<OfflineItem> = by_id.into_values().collect();
        // En yeni indirme en üstte.
        items.sort_by_key(|i| std::cmp::Reverse(i.created_at));
        items
    }

    pub fn cancel(&self, id: &str) {
        let clean = sanitize_id(id);
        if let Ok(mut guard) = self.active.lock() {
            if let Some(job) = guard.get_mut(&clean) {
                job.cancel.store(true, Ordering::Relaxed);
                job.item.status = "cancelled".into();
            }
        }
    }

    pub fn delete(&self, id: &str) -> Result<(), String> {
        let clean = sanitize_id(id);
        self.cancel(&clean);
        if let Ok(mut guard) = self.active.lock() {
            guard.remove(&clean);
        }
        let target = self.dir.join(&clean);
        if target.exists() {
            std::fs::remove_dir_all(&target).map_err(|e| format!("silinemedi: {e}"))?;
        }
        Ok(())
    }

    pub fn retry(&self, id: &str) -> Result<OfflineItem, String> {
        let clean = sanitize_id(id);
        let req = {
            let guard = self.active.lock().map_err(|_| "kilit hatası".to_string())?;
            let job = guard
                .get(&clean)
                .ok_or_else(|| "Tekrar denenecek indirme kaydı bulunamadı.".to_string())?;
            if job.item.status == "downloading" {
                return Err("Bu içerik zaten indiriliyor.".into());
            }
            job.req.clone()
        };
        self.start(req)
    }

    pub fn start(&self, req: OfflineDownloadRequest) -> Result<OfflineItem, String> {
        let id = sanitize_id(&req.id);
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        {
            let guard = self.active.lock().map_err(|_| "kilit hatası".to_string())?;
            if let Some(existing) = guard.get(&id) {
                if existing.item.status == "downloading" {
                    return Err("Bu içerik zaten indiriliyor.".into());
                }
            }
        }

        let cancel = Arc::new(AtomicBool::new(false));
        let item = OfflineItem {
            id: id.clone(),
            title: req.title.clone(),
            tmdb_id: req.tmdb_id,
            media_type: req.media_type.clone(),
            season: req.season,
            episode: req.episode,
            poster: req.poster.clone(),
            quality: req.quality.clone(),
            is_hls: req.is_hls,
            has_subtitle: false,
            subtitle_label: req.subtitle_label.clone(),
            bytes: 0,
            created_at: now,
            status: "downloading".into(),
            progress: 0,
            done_segments: 0,
            total_segments: 0,
            error: None,
            play_url: None,
            subtitle_url: None,
            poster_url: None,
            can_retry: false,
        };

        {
            let mut guard = self.active.lock().map_err(|_| "kilit hatası".to_string())?;
            guard.insert(
                id.clone(),
                ActiveJob {
                    item: item.clone(),
                    req: req.clone(),
                    cancel: Arc::clone(&cancel),
                },
            );
        }

        let item_dir = self.dir.join(&id);
        let active_ref = Arc::clone(&self.active);
        let req_clone = req;

        tauri::async_runtime::spawn(async move {
            let res = run_download(&id, &item_dir, req_clone, &active_ref, &cancel).await;
            match res {
                Ok(()) => {
                    if let Ok(mut guard) = active_ref.lock() {
                        guard.remove(&id);
                    }
                }
                Err(err) => {
                    if cancel.load(Ordering::Relaxed) {
                        let _ = std::fs::remove_dir_all(&item_dir);
                        if let Ok(mut guard) = active_ref.lock() {
                            guard.remove(&id);
                        }
                    } else if let Ok(mut guard) = active_ref.lock() {
                        if let Some(job) = guard.get_mut(&id) {
                            job.item.status = "error".into();
                            job.item.error = Some(err);
                        }
                    }
                }
            }
        });

        Ok(item)
    }
}

pub fn is_retryable_status(status: reqwest::StatusCode) -> bool {
    matches!(status.as_u16(), 408 | 425 | 429 | 500 | 502 | 503 | 504)
}

pub fn retry_delay_ms(attempt: u32, retry_after_secs: Option<u64>) -> u64 {
    const SCHEDULE: [u64; 5] = [1000, 2000, 4000, 8000, 12000];
    let base = SCHEDULE.get(attempt as usize).copied().unwrap_or(15_000);
    match retry_after_secs {
        Some(sec) => base.max(sec.saturating_mul(1000)).clamp(1000, 30_000),
        None => base,
    }
}

async fn sleep_cancelable(ms: u64, cancel: &AtomicBool) -> bool {
    let mut rem = ms;
    while rem > 0 {
        if cancel.load(Ordering::Relaxed) {
            return false;
        }
        let step = rem.min(200);
        tokio::time::sleep(Duration::from_millis(step)).await;
        rem -= step;
    }
    !cancel.load(Ordering::Relaxed)
}

async fn fetch_response_with_retry(
    url: &str,
    cancel: &AtomicBool,
    throttled: &AtomicBool,
    throttle_lock: &tokio::sync::Mutex<()>,
    max_attempts: u32,
) -> Result<reqwest::Response, String> {
    let client = download_client_for(url);
    for attempt in 0..max_attempts {
        if cancel.load(Ordering::Relaxed) {
            return Err("İptal edildi.".into());
        }
        let resp_res = if throttled.load(Ordering::Relaxed) {
            let _guard = throttle_lock.lock().await;
            let res = client.get(url).send().await;
            if !sleep_cancelable(350, cancel).await {
                return Err("İptal edildi.".into());
            }
            res
        } else {
            client.get(url).send().await
        };

        match resp_res {
            Ok(resp) if resp.status().is_success() => return Ok(resp),
            Ok(resp) => {
                let status = resp.status();
                let retry_after = resp
                    .headers()
                    .get(reqwest::header::RETRY_AFTER)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.trim().parse::<u64>().ok());
                if is_retryable_status(status) && attempt + 1 < max_attempts {
                    if status.as_u16() == 503 || status.as_u16() == 429 {
                        throttled.store(true, Ordering::Relaxed);
                    }
                    let wait = retry_delay_ms(attempt, retry_after);
                    if !sleep_cancelable(wait, cancel).await {
                        return Err("İptal edildi.".into());
                    }
                    continue;
                }
                return Err(format!("HTTP {status}"));
            }
            Err(e) => {
                if attempt + 1 < max_attempts {
                    throttled.store(true, Ordering::Relaxed);
                    let wait = retry_delay_ms(attempt, None);
                    if !sleep_cancelable(wait, cancel).await {
                        return Err("İptal edildi.".into());
                    }
                    continue;
                }
                return Err(e.to_string());
            }
        }
    }
    Err("İndirme denemeleri tükendi.".into())
}

async fn fetch_bytes_with_retry(
    url: &str,
    label: &str,
    cancel: &AtomicBool,
    throttled: &AtomicBool,
    throttle_lock: &tokio::sync::Mutex<()>,
) -> Result<axum::body::Bytes, String> {
    let max_attempts = 6u32;
    for attempt in 0..max_attempts {
        let resp = match fetch_response_with_retry(url, cancel, throttled, throttle_lock, 2).await {
            Ok(r) => r,
            Err(e) if attempt + 1 < max_attempts && !cancel.load(Ordering::Relaxed) => {
                throttled.store(true, Ordering::Relaxed);
                let wait = retry_delay_ms(attempt, None);
                if !sleep_cancelable(wait, cancel).await {
                    return Err("İptal edildi.".into());
                }
                let _ = e;
                continue;
            }
            Err(e) => return Err(format!("{label}: {e}")),
        };
        match resp.bytes().await {
            Ok(data) => return Ok(data),
            Err(e) if attempt + 1 < max_attempts && !cancel.load(Ordering::Relaxed) => {
                throttled.store(true, Ordering::Relaxed);
                let wait = retry_delay_ms(attempt, None);
                if !sleep_cancelable(wait, cancel).await {
                    return Err("İptal edildi.".into());
                }
                let _ = e;
            }
            Err(e) => return Err(format!("{label}: {e}")),
        }
    }
    Err(format!("{label}: indirilemedi."))
}

async fn run_download(
    id: &str,
    item_dir: &std::path::Path,
    req: OfflineDownloadRequest,
    active: &Arc<Mutex<HashMap<String, ActiveJob>>>,
    cancel: &Arc<AtomicBool>,
) -> Result<(), String> {
    tokio::fs::create_dir_all(item_dir)
        .await
        .map_err(|e| format!("klasör oluşturulamadı: {e}"))?;

    let throttled = Arc::new(AtomicBool::new(false));
    let throttle_lock = Arc::new(tokio::sync::Mutex::new(()));
    let poster_client = net::client();

    // Poster (en iyi çaba)
    if let Some(poster) = req.poster.as_deref().filter(|p| p.starts_with("http")) {
        if let Ok(resp) = poster_client.get(poster).send().await {
            if resp.status().is_success() {
                if let Ok(bytes) = resp.bytes().await {
                    let _ = tokio::fs::write(item_dir.join("poster.jpg"), &bytes).await;
                }
            }
        }
    }

    // Altyazı indir veya kaydet
    let mut has_subtitle = false;
    if let Some(vtt) = req.subtitle_vtt.as_deref().filter(|v| !v.trim().is_empty()) {
        if tokio::fs::write(item_dir.join("sub.vtt"), vtt)
            .await
            .is_ok()
        {
            has_subtitle = true;
        }
    } else if let Some(sub_url) = req
        .subtitle_url
        .as_deref()
        .filter(|u| u.starts_with("http"))
    {
        if let Ok(resp) = download_client_for(sub_url).get(sub_url).send().await {
            if resp.status().is_success() {
                if let Ok(text) = resp.text().await {
                    if !text.trim().is_empty()
                        && tokio::fs::write(item_dir.join("sub.vtt"), &text)
                            .await
                            .is_ok()
                    {
                        has_subtitle = true;
                    }
                }
            }
        }
    }

    if cancel.load(Ordering::Relaxed) {
        return Err("İptal edildi.".into());
    }

    let first_resp =
        fetch_response_with_retry(&req.stream_url, cancel, &throttled, &throttle_lock, 3)
            .await
            .map_err(|e| format!("akış açılamadı: {e}"))?;

    let resp_ct = first_resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_ascii_lowercase();
    let is_hls = req.is_hls || req.stream_url.contains(".m3u8") || resp_ct.contains("mpegurl");
    let mut total_bytes = 0u64;

    if is_hls {
        let mut playlist_url = Url::parse(&req.stream_url).map_err(|e| e.to_string())?;
        let mut playlist_text = first_resp
            .text()
            .await
            .map_err(|e| format!("playlist okunamadı: {e}"))?;

        if !playlist_text.contains("#EXTM3U") {
            return Err("Geçerli bir HLS akış listesi (#EXTM3U) alınamadı.".into());
        }

        if playlist_text.contains("#EXT-X-STREAM-INF") {
            if let Some(best_rel) = pick_best_variant_uri(&playlist_text) {
                playlist_url = playlist_url
                    .join(&best_rel)
                    .map_err(|e| format!("alt liste adresi geçersiz: {e}"))?;
                let sub_resp = fetch_response_with_retry(
                    playlist_url.as_str(),
                    cancel,
                    &throttled,
                    &throttle_lock,
                    3,
                )
                .await
                .map_err(|e| format!("kalite akışı indirilemedi: {e}"))?;
                playlist_text = sub_resp
                    .text()
                    .await
                    .map_err(|e| format!("kalite listesi okunamadı: {e}"))?;
            }
        }

        let (rewritten, assets) = parse_media_playlist_assets(&playlist_text, &playlist_url);
        if assets.is_empty() {
            return Err("HLS listesinde indirilebilir segment bulunamadı.".into());
        }

        let total_segments = assets.len();
        update_job(active, id, |item| {
            item.total_segments = total_segments;
            item.has_subtitle = has_subtitle;
        });

        let mut results = futures::stream::iter(assets.into_iter().map(|(local_name, remote)| {
            let dir = item_dir.to_path_buf();
            let c_flag = Arc::clone(cancel);
            let th_flag = Arc::clone(&throttled);
            let th_lock = Arc::clone(&throttle_lock);
            async move {
                if c_flag.load(Ordering::Relaxed) {
                    return Err("İptal edildi.".to_string());
                }
                let target_path = dir.join(&local_name);
                if let Ok(meta) = tokio::fs::metadata(&target_path).await {
                    if meta.len() > 0 {
                        return Ok::<u64, String>(meta.len());
                    }
                }
                let data =
                    fetch_bytes_with_retry(&remote, &local_name, &c_flag, &th_flag, &th_lock)
                        .await?;
                let len = data.len() as u64;
                tokio::fs::write(&target_path, &data)
                    .await
                    .map_err(|e| format!("{local_name} yazılamadı: {e}"))?;
                Ok::<u64, String>(len)
            }
        }))
        .buffer_unordered(3);

        let mut done = 0usize;
        while let Some(res) = results.next().await {
            if cancel.load(Ordering::Relaxed) {
                return Err("İptal edildi.".into());
            }
            let seg_bytes = res?;
            done += 1;
            total_bytes += seg_bytes;
            let pct = ((done as f64 / total_segments as f64) * 99.0)
                .round()
                .clamp(0.0, 99.0) as u8;
            update_job(active, id, |item| {
                item.done_segments = done;
                item.bytes = total_bytes;
                item.progress = pct;
            });
        }

        tokio::fs::write(item_dir.join("playlist.m3u8"), &rewritten)
            .await
            .map_err(|e| format!("playlist yazılamadı: {e}"))?;
    } else {
        use tokio::io::AsyncWriteExt;
        let content_len = first_resp.content_length().unwrap_or(0);
        let mut out_file = tokio::fs::File::create(item_dir.join("video.mp4"))
            .await
            .map_err(|e| format!("video dosyası açılamadı: {e}"))?;
        let mut stream = first_resp.bytes_stream();
        while let Some(chunk) = stream.next().await {
            if cancel.load(Ordering::Relaxed) {
                return Err("İptal edildi.".into());
            }
            let bytes = chunk.map_err(|e| format!("akış kesildi: {e}"))?;
            out_file
                .write_all(&bytes)
                .await
                .map_err(|e| format!("video yazılamadı: {e}"))?;
            total_bytes += bytes.len() as u64;
            let pct = if content_len > 0 {
                ((total_bytes as f64 / content_len as f64) * 99.0)
                    .round()
                    .clamp(0.0, 99.0) as u8
            } else {
                0
            };
            update_job(active, id, |item| {
                item.bytes = total_bytes;
                item.progress = pct;
                item.has_subtitle = has_subtitle;
            });
        }
        out_file
            .flush()
            .await
            .map_err(|e| format!("dosya tamamlanamadı: {e}"))?;
    }

    let mut final_item = {
        let guard = active.lock().map_err(|_| "kilit hatası".to_string())?;
        guard
            .get(id)
            .map(|j| j.item.clone())
            .ok_or_else(|| "indirme kaydı bulunamadı".to_string())?
    };
    final_item.is_hls = is_hls;
    final_item.has_subtitle = has_subtitle;
    final_item.bytes = total_bytes;
    final_item.progress = 100;
    final_item.status = "done".into();
    final_item.error = None;

    let meta_json = serde_json::to_string_pretty(&final_item).map_err(|e| e.to_string())?;
    tokio::fs::write(item_dir.join("meta.json"), meta_json)
        .await
        .map_err(|e| format!("kayıt yazılamadı: {e}"))?;

    Ok(())
}

fn update_job<F>(active: &Arc<Mutex<HashMap<String, ActiveJob>>>, id: &str, f: F)
where
    F: FnOnce(&mut OfflineItem),
{
    if let Ok(mut guard) = active.lock() {
        if let Some(job) = guard.get_mut(id) {
            f(&mut job.item);
        }
    }
}

pub fn sanitize_id(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "dl".into()
    } else {
        cleaned.chars().take(64).collect()
    }
}

pub fn pick_best_variant_uri(master_playlist: &str) -> Option<String> {
    static BW_RE: Lazy<Regex> = Lazy::new(|| Regex::new(r"BANDWIDTH=(\d+)").unwrap());
    let mut best_bw = 0u64;
    let mut best_uri: Option<String> = None;
    let mut pending_bw: Option<u64> = None;

    for line in master_playlist.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.starts_with("#EXT-X-STREAM-INF") {
            let bw = BW_RE
                .captures(trimmed)
                .and_then(|c| c[1].parse::<u64>().ok())
                .unwrap_or(1);
            pending_bw = Some(bw);
        } else if !trimmed.starts_with('#') {
            if let Some(bw) = pending_bw.take() {
                if bw >= best_bw {
                    best_bw = bw;
                    best_uri = Some(trimmed.to_string());
                }
            } else if best_uri.is_none() {
                best_uri = Some(trimmed.to_string());
            }
        }
    }
    best_uri
}

pub fn parse_media_playlist_assets(
    playlist: &str,
    base_url: &Url,
) -> (String, Vec<(String, String)>) {
    static URI_ATTR: Lazy<Regex> = Lazy::new(|| Regex::new(r#"URI="([^"]+)""#).unwrap());

    let mut out = String::with_capacity(playlist.len());
    let mut assets: Vec<(String, String)> = Vec::new();
    let mut seg_idx = 0usize;
    let mut aux_idx = 0usize;

    for line in playlist.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            out.push('\n');
            continue;
        }
        if trimmed.starts_with("#EXT-X-MAP") || trimmed.starts_with("#EXT-X-KEY") {
            let prefix = if trimmed.starts_with("#EXT-X-MAP") {
                "init"
            } else {
                "key"
            };
            let ext = if prefix == "init" { "mp4" } else { "bin" };
            let replaced = URI_ATTR.replace(trimmed, |caps: &Captures<'_>| {
                if let Ok(resolved) = base_url.join(&caps[1]) {
                    let local_name = format!("{prefix}_{aux_idx}.{ext}");
                    aux_idx += 1;
                    assets.push((local_name.clone(), resolved.to_string()));
                    format!(r#"URI="{local_name}""#)
                } else {
                    caps[0].to_string()
                }
            });
            out.push_str(&replaced);
            out.push('\n');
        } else if trimmed.starts_with('#') {
            out.push_str(trimmed);
            out.push('\n');
        } else if let Ok(resolved) = base_url.join(trimmed) {
            let path_lower = resolved.path().to_ascii_lowercase();
            let ext = if path_lower.ends_with(".m4s") {
                "m4s"
            } else if path_lower.ends_with(".mp4") {
                "mp4"
            } else if path_lower.ends_with(".aac") {
                "aac"
            } else {
                "ts"
            };
            let local_name = format!("seg_{seg_idx:05}.{ext}");
            seg_idx += 1;
            assets.push((local_name.clone(), resolved.to_string()));
            out.push_str(&local_name);
            out.push('\n');
        }
    }

    (out, assets)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_ids_safely() {
        assert_eq!(sanitize_id("../bad/id:1"), "___bad_id_1");
        assert_eq!(sanitize_id("movie-550_en"), "movie-550_en");
        assert_eq!(sanitize_id(""), "dl");
    }

    #[test]
    fn picks_highest_bandwidth_variant() {
        let master = "#EXTM3U\n\
            #EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n\
            low/index.m3u8\n\
            #EXT-X-STREAM-INF:BANDWIDTH=4500000,RESOLUTION=1920x1080\n\
            high/index.m3u8\n\
            #EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n\
            mid/index.m3u8\n";
        assert_eq!(
            pick_best_variant_uri(master).as_deref(),
            Some("high/index.m3u8")
        );
    }

    #[test]
    fn rewrites_media_playlist_and_extracts_segments() {
        let base = Url::parse("https://cdn.example.com/hls/1080/index.m3u8").unwrap();
        let body = "#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXT-X-MAP:URI=\"init.mp4\"\n#EXTINF:6.0,\nseg0.ts?token=abc\n#EXTINF:6.0,\n/abs/seg1.m4s\n#EXT-X-ENDLIST\n";
        let (rewritten, assets) = parse_media_playlist_assets(body, &base);
        assert!(rewritten.contains(r#"URI="init_0.mp4""#));
        assert!(rewritten.contains("seg_00000.ts"));
        assert!(rewritten.contains("seg_00001.m4s"));
        assert_eq!(assets.len(), 3);
        assert_eq!(assets[0].1, "https://cdn.example.com/hls/1080/init.mp4");
        assert_eq!(
            assets[1].1,
            "https://cdn.example.com/hls/1080/seg0.ts?token=abc"
        );
        assert_eq!(assets[2].1, "https://cdn.example.com/abs/seg1.m4s");
    }

    #[test]
    fn start_does_not_panic_outside_tokio_runtime() {
        let dir =
            std::env::temp_dir().join(format!("mozkantracker-offline-test-{}", std::process::id()));
        let mgr = OfflineManager::new(dir.clone());
        let handle = std::thread::spawn(move || {
            let item = mgr
                .start(OfflineDownloadRequest {
                    id: "test-panic-check".into(),
                    title: "Test".into(),
                    tmdb_id: None,
                    media_type: None,
                    season: None,
                    episode: None,
                    poster: None,
                    quality: None,
                    stream_url: "http://127.0.0.1:9/nonexistent.m3u8".into(),
                    is_hls: true,
                    subtitle_url: None,
                    subtitle_vtt: None,
                    subtitle_label: None,
                })
                .expect("start should not fail or panic");
            assert_eq!(item.id, "test-panic-check");
            mgr.cancel("test-panic-check");
        });
        handle.join().expect("thread should not panic");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn retryable_status_and_backoff_schedule() {
        assert!(is_retryable_status(
            reqwest::StatusCode::SERVICE_UNAVAILABLE
        ));
        assert!(is_retryable_status(reqwest::StatusCode::TOO_MANY_REQUESTS));
        assert!(!is_retryable_status(reqwest::StatusCode::NOT_FOUND));
        assert_eq!(retry_delay_ms(0, None), 1000);
        assert_eq!(retry_delay_ms(2, None), 4000);
        assert_eq!(retry_delay_ms(0, Some(5)), 5000);
    }

    #[tokio::test]
    async fn hls_download_retries_503_and_resumes_existing_segments() {
        use axum::{routing::get, Router};
        use std::sync::atomic::AtomicUsize;

        let seg0_hits = Arc::new(AtomicUsize::new(0));
        let seg1_hits = Arc::new(AtomicUsize::new(0));
        let s0_c = Arc::clone(&seg0_hits);
        let s1_c = Arc::clone(&seg1_hits);

        let app = Router::new()
            .route(
                "/index.m3u8",
                get(|| async {
                    "#EXTM3U\n#EXTINF:4.0,\nseg0.ts\n#EXTINF:4.0,\nseg1.ts\n#EXT-X-ENDLIST\n"
                }),
            )
            .route(
                "/seg0.ts",
                get(move || {
                    let hits = Arc::clone(&s0_c);
                    async move {
                        hits.fetch_add(1, Ordering::Relaxed);
                        b"SEG0_REMOTE".as_slice()
                    }
                }),
            )
            .route(
                "/seg1.ts",
                get(move || {
                    let hits = Arc::clone(&s1_c);
                    async move {
                        let n = hits.fetch_add(1, Ordering::Relaxed);
                        if n < 2 {
                            (axum::http::StatusCode::SERVICE_UNAVAILABLE, "busy").into_response()
                        } else {
                            b"SEG1_OK".as_slice().into_response()
                        }
                    }
                }),
            );

        use axum::response::IntoResponse;
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let dir =
            std::env::temp_dir().join(format!("mozkantracker-retry-test-{}", std::process::id()));
        let item_dir = dir.join("job1");
        std::fs::create_dir_all(&item_dir).unwrap();
        // Pre-populate seg_00000.ts to test resume skip
        std::fs::write(item_dir.join("seg_00000.ts"), b"CACHED0").unwrap();

        let mgr = OfflineManager::new(dir.clone());
        let cancel = Arc::new(AtomicBool::new(false));
        let req = OfflineDownloadRequest {
            id: "job1".into(),
            title: "Gibi".into(),
            tmdb_id: Some(1),
            media_type: Some("tv".into()),
            season: Some(1),
            episode: Some(5),
            poster: None,
            quality: Some("720p".into()),
            stream_url: format!("http://{addr}/index.m3u8"),
            is_hls: true,
            subtitle_url: None,
            subtitle_vtt: None,
            subtitle_label: None,
        };
        {
            let mut guard = mgr.active.lock().unwrap();
            guard.insert(
                "job1".into(),
                ActiveJob {
                    item: OfflineItem {
                        id: "job1".into(),
                        title: "Gibi".into(),
                        tmdb_id: Some(1),
                        media_type: Some("tv".into()),
                        season: Some(1),
                        episode: Some(5),
                        poster: None,
                        quality: Some("720p".into()),
                        is_hls: true,
                        has_subtitle: false,
                        subtitle_label: None,
                        bytes: 0,
                        created_at: 1,
                        status: "downloading".into(),
                        progress: 0,
                        done_segments: 0,
                        total_segments: 0,
                        error: None,
                        play_url: None,
                        subtitle_url: None,
                        poster_url: None,
                        can_retry: false,
                    },
                    req: req.clone(),
                    cancel: Arc::clone(&cancel),
                },
            );
        }

        run_download("job1", &item_dir, req, &mgr.active, &cancel)
            .await
            .expect("retry should recover after 503");

        assert_eq!(seg0_hits.load(Ordering::Relaxed), 0);
        assert_eq!(seg1_hits.load(Ordering::Relaxed), 3);
        assert_eq!(
            std::fs::read(item_dir.join("seg_00000.ts")).unwrap(),
            b"CACHED0"
        );
        assert_eq!(
            std::fs::read(item_dir.join("seg_00001.ts")).unwrap(),
            b"SEG1_OK"
        );
        let meta = std::fs::read_to_string(item_dir.join("meta.json")).unwrap();
        assert!(meta.contains(r#""status": "done""#));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
